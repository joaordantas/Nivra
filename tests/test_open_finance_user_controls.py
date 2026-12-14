"""Open Finance round two: statement import, recategorisation, undo, disconnect, item states."""

import unittest
from dataclasses import replace
from datetime import date
from decimal import Decimal

from fastapi.testclient import TestClient

from backend.main import app
from database.connection import get_connection
from repositories.open_finance_connection_repo import criar_ou_obter_conexao_bancaria
from services.open_finance_provider import OpenFinanceItem
from services.open_finance_service import (
    OpenFinanceItemStateError,
    desconectar_conexao_service,
    listar_conexoes_service,
    sincronizar_conexao_service,
)
from services.statement_import_service import StatementImportError, parse_csv, parse_ofx, parse_statement
from tests.auth_support import csrf_headers, register_client
from tests.db_support import remove_test_database, reset_test_database


OFX_SGML = """OFXHEADER:100
DATA:OFXSGML
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261003120000[-3:BRT]<TRNAMT>-54.90<FITID>A1<MEMO>PADARIA BOM PAO
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261005<TRNAMT>3200.00<FITID>A2<NAME>SALARIO EMPRESA
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>
"""

OFX_XML = """<?xml version="1.0"?><OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261010</DTPOSTED><TRNAMT>-120,00</TRNAMT><FITID>X9</FITID><MEMO>Farmácia</MEMO></STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>"""

CSV_PT = "Data;Descrição;Valor\n03/10/2026;Padaria Bom Pão;-54,90\n05/10/2026;Salário;3.200,00\n05/10/2026;Salário;3.200,00\n"


class StatementParsingTests(unittest.TestCase):
    def test_ofx_sgml_xml_and_brazilian_csv(self):
        sgml = parse_ofx(OFX_SGML)
        self.assertEqual([(r.external_id, r.date, r.amount, r.description) for r in sgml], [
            ("id-A1--54.90", date(2026, 10, 3), Decimal("-54.90"), "PADARIA BOM PAO"),
            ("id-A2-3200.00", date(2026, 10, 5), Decimal("3200.00"), "SALARIO EMPRESA"),
        ])
        xml = parse_ofx(OFX_XML)
        self.assertEqual((xml[0].amount, xml[0].description), (Decimal("-120.00"), "Farmácia"))
        rows = parse_csv(CSV_PT)
        self.assertEqual([r.amount for r in rows], [Decimal("-54.90"), Decimal("3200.00"), Decimal("3200.00")])
        self.assertNotEqual(rows[1].external_id, rows[2].external_id, "duas linhas iguais são dois lançamentos")
        self.assertEqual(rows[0].external_id, parse_csv(CSV_PT)[0].external_id, "id estável para reimportar")
        with self.assertRaises(StatementImportError):
            parse_csv("Coluna;Outra\n1;2\n")
        with self.assertRaises(StatementImportError):
            parse_statement("x.csv", b"Data;Valor\n")
        with self.assertRaises(StatementImportError):
            parse_statement("big.ofx", b"x" * (2 * 1024 * 1024 + 1))


class OpenFinanceUserControlTests(unittest.TestCase):
    def setUp(self):
        reset_test_database()
        self.a = TestClient(app)
        self.b = TestClient(app)
        self.user_a = register_client(self.a, "OF A", "of-a@example.com")
        register_client(self.b, "OF B", "of-b@example.com")
        response = self.a.post("/api/accounts", headers=csrf_headers(self.a), json={"nome": "Conta Corrente", "tipo": "corrente", "saldo_inicial": 1000})
        self.account = int(response.json()["id"])
        self.categories = {item["system_key"]: item["id"] for item in self.a.get("/api/categories").json() if item.get("system_key")}

    def tearDown(self):
        self.a.close()
        self.b.close()
        remove_test_database()

    def _import(self, client, content, *, confirmar, nome="extrato.ofx", conta=None):
        return client.post(
            "/api/open-finance/import",
            params={"conta_id": conta or self.account, "nome_arquivo": nome, "confirmar": str(confirmar).lower()},
            headers={**csrf_headers(client), "Content-Type": "application/octet-stream"},
            content=content,
        )

    def _history(self, client=None):
        return (client or self.a).get("/api/transactions/page", params={"limit": 100}).json()["items"]

    def _user_id(self):
        return int(self.a.get("/api/auth/me").json()["id"])

    def test_import_previews_inserts_once_and_never_changes_the_balance(self):
        preview = self._import(self.a, OFX_SGML.encode(), confirmar=False)
        self.assertEqual(preview.status_code, 200, preview.text)
        self.assertEqual((preview.json()["novos"], preview.json()["importado"]), (2, False))
        self.assertEqual(self._history(), [])

        done = self._import(self.a, OFX_SGML.encode(), confirmar=True)
        self.assertEqual(done.json()["importado"], True)
        history = self._history()
        self.assertEqual(sorted(item["transaction"]["comentario"] for item in history), ["PADARIA BOM PAO", "SALARIO EMPRESA"])
        self.assertTrue(all(item["transaction"]["origem"] == "open_finance" for item in history))

        again = self._import(self.a, OFX_SGML.encode(), confirmar=True)
        self.assertEqual((again.json()["novos"], again.json()["duplicados"]), (0, 2))
        self.assertEqual(len(self._history()), 2)

        account = next(item for item in self.a.get("/api/accounts").json() if item["id"] == self.account)
        self.assertEqual(account["origem"], "manual", "arquivo não vira 'banco conectado'")
        self.assertEqual(account["saldo_atual"], 1000.0)

        foreign = self._import(self.b, OFX_SGML.encode(), confirmar=True)
        self.assertEqual(foreign.status_code, 400, "conta de outro usuário")
        self.assertEqual(self._history(self.b), [])

    def test_imported_row_reconciles_then_undo_and_recategorise(self):
        manual = self.a.post("/api/transactions", headers=csrf_headers(self.a), json={
            "valor": 54.90, "tipo": "saida", "categoria_id": self.categories["food"],
            "comentario": "Padaria", "data": "2026-10-03", "conta_id": self.account,
        })
        self.assertEqual(manual.status_code, 201, manual.text)
        self._import(self.a, OFX_SGML.encode(), confirmar=True)
        suggestions = self.a.get("/api/transactions/reconciliation/suggestions").json()
        self.assertEqual(len(suggestions), 1)
        candidate = suggestions[0]["candidatos"][0]
        self.assertIn("mesmo_valor", candidate["motivos"])
        bank_id = suggestions[0]["transacao_bancaria_id"]

        confirmed = self.a.post(f"/api/transactions/bank/{bank_id}/reconciliation/{candidate['transacao_nivra_id']}/confirm", headers=csrf_headers(self.a))
        self.assertEqual(confirmed.status_code, 200, confirmed.text)
        merged = [item["transaction"] for item in self._history() if item["transaction"]["origem"] == "manual"]
        self.assertEqual(merged[0]["transacao_bancaria_id"], bank_id)

        self.assertEqual(self.b.post(f"/api/transactions/bank/{bank_id}/reconciliation/undo", headers=csrf_headers(self.b)).status_code, 404)
        undone = self.a.post(f"/api/transactions/bank/{bank_id}/reconciliation/undo", headers=csrf_headers(self.a))
        self.assertEqual(undone.status_code, 200, undone.text)
        self.assertEqual(len(self._history()), 3, "manual e banco contam separados de novo")
        self.assertEqual(self.a.get("/api/transactions/reconciliation/suggestions").json(), [], "par recusado não volta")

        bank_row = next(item["transaction"] for item in self._history() if item["transaction"]["origem"] == "open_finance" and item["transaction"]["tipo"] == "saida")
        # "PADARIA" is guessed as food by name; it is still not the user's choice.
        self.assertEqual((bank_row["categoria"], bank_row["categoria_ajustada"]), ("Alimentação", False))
        changed =self.a.patch(f"/api/open-finance/bank-transactions/{bank_row['id']}/category", headers=csrf_headers(self.a), json={"categoria_id": self.categories["food"]})
        self.assertEqual(changed.status_code, 200, changed.text)
        bank_row = next(item["transaction"] for item in self._history() if item["transaction"]["id"] == bank_row["id"] and item["transaction"]["origem"] == "open_finance")
        self.assertEqual((bank_row["categoria_id"], bank_row["categoria_ajustada"]), (self.categories["food"], True))
        other_category = next(item["id"] for item in self.b.get("/api/categories").json() if item.get("system_key") == "food")
        self.assertEqual(self.a.patch(f"/api/open-finance/bank-transactions/{bank_row['id']}/category", headers=csrf_headers(self.a), json={"categoria_id": other_category}).status_code, 404)
        self.assertEqual(self.b.patch(f"/api/open-finance/bank-transactions/{bank_row['id']}/category", headers=csrf_headers(self.b), json={"categoria_id": other_category}).status_code, 404)

    def test_disconnect_file_connection_with_data_deletion(self):
        self._import(self.a, CSV_PT.encode(), confirmar=True, nome="extrato.csv")
        connections = self.a.get("/api/open-finance/connections", params={"include": "accounts"}).json()
        self.assertEqual(len(connections), 1)
        connection = connections[0]
        self.assertEqual((connection["provider"], connection["ambiente"], connection["pode_reconectar"]), ("arquivo", "local", False))
        self.assertEqual(connection["contas"][0]["quantidade_transacoes"], 3)

        self.assertEqual(self.b.delete(f"/api/open-finance/connections/{connection['id']}", headers=csrf_headers(self.b)).status_code, 404)
        removed = self.a.delete(f"/api/open-finance/connections/{connection['id']}", params={"apagar_dados": "true"}, headers=csrf_headers(self.a))
        self.assertEqual(removed.status_code, 200, removed.text)
        self.assertEqual(self.a.get("/api/open-finance/connections").json(), [])
        self.assertEqual(self._history(), [])
        self.assertTrue(any(item["id"] == self.account for item in self.a.get("/api/accounts").json()), "conta Nivra continua")

    def test_pluggy_item_states_and_disconnect_call_the_provider(self):
        user_id = self._user_id()
        item_id = "c4a6c2f0-3f8e-4d0a-9b0e-1b2c3d4e5f60"
        row = criar_ou_obter_conexao_bancaria(user_id, "pluggy", item_id, f"nivra-user-{user_id}", 2, "Pluggy Bank", "active", "sandbox")
        connection_id = int(row[0])

        class Provider:
            deleted: list[str] = []
            item = OpenFinanceItem(item_id, f"nivra-user-{user_id}", 2, "Pluggy Bank", "LOGIN_ERROR", "LOGIN_ERROR")

            def get_item(self, requested):
                return self.item

            def delete_item(self, requested):
                self.deleted.append(requested)

        provider = Provider()
        with self.assertRaises(OpenFinanceItemStateError) as caught:
            sincronizar_conexao_service(user_id, connection_id, provider)
        self.assertEqual(caught.exception.detail, "aguardando_login")
        listed = listar_conexoes_service(user_id)[0]
        self.assertEqual((listed["status"], listed["status_detalhe"], listed["pode_reconectar"]), ("error", "aguardando_login", True))
        self.assertNotIn("external_item_id", listed)

        provider.item = replace(provider.item, status="UPDATING", execution_status="UPDATING")
        with self.assertRaises(OpenFinanceItemStateError) as caught:
            sincronizar_conexao_service(user_id, connection_id, provider)
        self.assertEqual(caught.exception.detail, "atualizando")

        result = desconectar_conexao_service(user_id, connection_id, apagar_dados=False, provider=provider)
        self.assertEqual(result, {"conexao_id": connection_id, "dados_apagados": False})
        self.assertEqual(provider.deleted, [item_id])
        listed = listar_conexoes_service(user_id)[0]
        self.assertIsNotNone(listed["desconectada_em"])
        self.assertFalse(listed["pode_reconectar"])


if __name__ == "__main__":
    unittest.main()
