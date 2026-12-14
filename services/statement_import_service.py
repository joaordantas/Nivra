"""Bank statement import (OFX and CSV), the free alternative to live banks.

Parsing uses only the standard library. Imported rows go into the same tables
as Open Finance (a "local" connection linked to one Nivra account), so they get
the same reconciliation, recategorisation and history treatment. They never
change the account balance: a file connection has no bank balance.
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import re
import unicodedata
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation

from database.connection import get_connection
from services.open_finance_reconciliation_service import detectar_candidatos_conciliacao_service


MAX_FILE_BYTES = 2 * 1024 * 1024
MAX_ROWS = 5000
FILE_PROVIDER = "arquivo"


class StatementImportError(ValueError):
    pass


@dataclass(frozen=True)
class StatementRow:
    external_id: str
    date: date
    amount: Decimal  # signed: negative = money out
    description: str
    # Keys this same line had in older Nivra versions (checked so a re-import
    # of an already imported file still adds nothing).
    legacy_ids: tuple[str, ...] = ()


# How a statement line counts in reports (stored in metadata_provider):
#   interna         -> transfer between the user's own money (RDB): never income/expense
#   estorno         -> refund: reduces spending, never income
#   pagamento_fatura-> card bill: neutral when the card purchases are already in the Nivra
#   normal          -> ordinary income or expense
def classificar_linha(description: str, amount: Decimal) -> str:
    text = _normalize(description)
    if text.startswith(("aplicacao rdb", "resgate rdb")):
        return "interna"
    if amount > 0 and text.startswith(("estorno", "reembolso")):
        return "estorno"
    if text.startswith("pagamento de fatura"):
        return "pagamento_fatura"
    return "normal"


def _decode(content: bytes) -> str:
    if len(content) > MAX_FILE_BYTES:
        raise StatementImportError("O arquivo passa de 2 MB. Exporte um período menor.")
    for encoding in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            return content.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise StatementImportError("Não foi possível ler o arquivo.")


def _clean_text(value: str) -> str:
    text = " ".join(str(value or "").split())
    return text[:255] or "Lançamento do extrato"


def _bank_id_key(identifier: str, amount: Decimal) -> str:
    """Key for a line that carries the bank's own id (CSV Identificador, OFX FITID)."""
    return f"id-{identifier.strip()}-{amount}"[:80]


def _hash_id(*parts: object) -> str:
    return "csv-" + hashlib.sha256("|".join(str(part) for part in parts).encode("utf-8")).hexdigest()[:40]


# --- OFX --------------------------------------------------------------------

_OFX_TX = re.compile(r"<STMTTRN>(.*?)(?:</STMTTRN>|(?=<STMTTRN>)|(?=</BANKTRANLIST>))", re.S | re.I)


def _ofx_field(block: str, name: str) -> str | None:
    match = re.search(rf"<{name}>([^<\r\n]*)", block, re.I)
    return match.group(1).strip() if match else None


def _ofx_date(value: str | None) -> date:
    digits = re.sub(r"\D", "", value or "")[:8]
    try:
        return datetime.strptime(digits, "%Y%m%d").date()
    except ValueError as exc:
        raise StatementImportError("O OFX tem uma data inválida.") from exc


def _ofx_amount(value: str | None) -> Decimal:
    raw = (value or "").strip().replace(" ", "")
    if "," in raw and "." not in raw:
        raw = raw.replace(",", ".")
    try:
        amount = Decimal(raw).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError) as exc:
        raise StatementImportError("O OFX tem um valor inválido.") from exc
    if not amount.is_finite():
        raise StatementImportError("O OFX tem um valor inválido.")
    return amount


def parse_ofx(text: str) -> list[StatementRow]:
    """Reads OFX 1.x (SGML, tags without closing) and 2.x (XML)."""
    if "<OFX" not in text.upper():
        raise StatementImportError("O arquivo não parece ser um OFX.")
    rows: list[StatementRow] = []
    for block in _OFX_TX.findall(text):
        amount = _ofx_amount(_ofx_field(block, "TRNAMT"))
        day = _ofx_date(_ofx_field(block, "DTPOSTED"))
        description = _ofx_field(block, "MEMO") or _ofx_field(block, "NAME") or ""
        fitid = _ofx_field(block, "FITID")
        if fitid:
            # Same key as the CSV's Identificador column (the bank uses one id for
            # both files), so the CSV and the OFX of one period never add a line
            # twice. The amount is in the key because a refund repeats the id of
            # its purchase.
            rows.append(StatementRow(
                _bank_id_key(fitid, amount), day, amount, _clean_text(description),
                legacy_ids=(f"ofx-{fitid}"[:80],),
            ))
            continue
        rows.append(StatementRow(_hash_id(day, amount, description), day, amount, _clean_text(description)))
    return rows


# --- CSV --------------------------------------------------------------------

def _normalize(value: str) -> str:
    text = unicodedata.normalize("NFKD", str(value).casefold())
    return "".join(char for char in text if not unicodedata.combining(char)).strip()


IDENTIFIER_HEADERS = {"identificador", "id", "identificador da transacao"}
DATE_HEADERS = {"data", "date", "data lancamento", "data do lancamento", "data movimento"}
AMOUNT_HEADERS = {"valor", "amount", "valor (r$)", "valor r$", "quantia"}
DESCRIPTION_HEADERS = {"descricao", "description", "historico", "lancamento", "memo", "titulo"}


def _csv_amount(value: str) -> Decimal:
    raw = str(value).strip().replace("R$", "").replace(" ", "")
    negative = raw.startswith("(") and raw.endswith(")")
    raw = raw.strip("()")
    if "," in raw:
        raw = raw.replace(".", "").replace(",", ".")
    try:
        amount = Decimal(raw).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError) as exc:
        raise StatementImportError(f"Valor inválido no CSV: {value!r}.") from exc
    return -amount if negative else amount


def _csv_date(value: str) -> date:
    raw = str(value).strip()[:10]
    for pattern in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%d/%m/%y"):
        try:
            return datetime.strptime(raw, pattern).date()
        except ValueError:
            continue
    raise StatementImportError(f"Data inválida no CSV: {value!r}. Use DD/MM/AAAA.")


def parse_csv(text: str) -> list[StatementRow]:
    sample = text[:4096]
    delimiter = ";" if sample.count(";") >= sample.count(",") else ","
    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    try:
        header = next(reader)
    except StopIteration as exc:
        raise StatementImportError("O CSV está vazio.") from exc
    normalized = [_normalize(cell) for cell in header]

    def find(options: set[str]) -> int | None:
        return next((index for index, name in enumerate(normalized) if name in options), None)

    date_col, amount_col, description_col = find(DATE_HEADERS), find(AMOUNT_HEADERS), find(DESCRIPTION_HEADERS)
    identifier_col = find(IDENTIFIER_HEADERS)
    if date_col is None or amount_col is None:
        raise StatementImportError("O CSV precisa das colunas Data e Valor (Descrição é opcional).")
    rows: list[StatementRow] = []
    seen: dict[str, int] = {}
    for line in reader:
        if not any(cell.strip() for cell in line):
            continue
        if len(line) <= max(date_col, amount_col):
            raise StatementImportError("Há uma linha do CSV com colunas faltando.")
        day = _csv_date(line[date_col])
        amount = _csv_amount(line[amount_col])
        description = _clean_text(line[description_col] if description_col is not None and description_col < len(line) else "")
        identifier = line[identifier_col].strip() if identifier_col is not None and identifier_col < len(line) else ""
        if identifier:
            # The bank's id repeats on refunds (same id as the purchase), so the
            # key is id + signed amount: stable across re-imports, unique per line.
            rows.append(StatementRow(_bank_id_key(identifier, amount), day, amount, description))
            continue
        base = _hash_id(day, amount, description)
        # Two identical lines on the same day are two real purchases: keep both.
        seen[base] = seen.get(base, 0) + 1
        rows.append(StatementRow(base if seen[base] == 1 else f"{base}-{seen[base]}"[:80], day, amount, description))
    return rows


def parse_statement(filename: str, content: bytes) -> list[StatementRow]:
    text = _decode(content)
    name = (filename or "").lower()
    rows = parse_ofx(text) if name.endswith((".ofx", ".qfx")) or "<OFX" in text[:2000].upper() else parse_csv(text)
    rows = [row for row in rows if row.amount != 0]
    if not rows:
        raise StatementImportError("Nenhum lançamento encontrado no arquivo.")
    if len(rows) > MAX_ROWS:
        raise StatementImportError(f"O arquivo tem mais de {MAX_ROWS} lançamentos. Exporte um período menor.")
    return rows


def _file_connection(conn, usuario_id: int, conta_nivra_id: int, account_name: str) -> int:
    """One 'local' connection + external account per Nivra account."""
    item_id = f"arquivo-{usuario_id}-{conta_nivra_id}"
    row = conn.execute(
        "SELECT id FROM conexoes_bancarias WHERE provider = ? AND external_item_id = ?",
        (FILE_PROVIDER, item_id),
    ).fetchone()
    if row is None:
        row = conn.execute(
            """
            INSERT INTO conexoes_bancarias (
                usuario_id, provider, external_item_id, client_user_ref, instituicao_nome, status, ambiente
            ) VALUES (?, ?, ?, ?, ?, 'active', 'local') RETURNING id
            """,
            (usuario_id, FILE_PROVIDER, item_id, f"nivra-user-{usuario_id}", f"Extrato importado · {account_name}"[:160]),
        ).fetchone()
    conexao_id = int(row[0])
    external = conn.execute(
        "SELECT id FROM contas_bancarias_externas WHERE conexao_id = ? AND external_account_id = ?",
        (conexao_id, "arquivo"),
    ).fetchone()
    if external is None:
        external = conn.execute(
            """
            INSERT INTO contas_bancarias_externas (conexao_id, external_account_id, conta_nivra_id, nome, tipo, moeda)
            VALUES (?, 'arquivo', ?, ?, 'BANK', 'BRL') RETURNING id
            """,
            (conexao_id, conta_nivra_id, account_name[:160]),
        ).fetchone()
    return int(external[0])


def _ids_ja_importados(conn, usuario_id: int) -> set[str]:
    """Keys already imported for this user in ANY account (rule: unique per user)."""
    rows = conn.execute(
        """
        SELECT tb.external_transaction_id
        FROM transacoes_bancarias tb
        JOIN contas_bancarias_externas ce ON ce.id = tb.conta_bancaria_externa_id
        JOIN conexoes_bancarias cb ON cb.id = ce.conexao_id
        WHERE cb.usuario_id = ? AND cb.provider = ?
        """,
        (usuario_id, FILE_PROVIDER),
    ).fetchall()
    return {str(row[0]) for row in rows}


def _usuario_tem_compras_cartao(conn, usuario_id: int) -> bool:
    row = conn.execute("SELECT COUNT(*) FROM compras_cartao WHERE usuario_id = ?", (usuario_id,)).fetchone()
    return int(row[0]) > 0


def _possiveis_duplicatas(conn, usuario_id: int, rows: list[StatementRow], limite: int = 50) -> list[dict]:
    """Lines that look like something already in the account (manual or bank), same
    amount and direction within one day. Only dates/amounts/origin are returned:
    the statement's descriptions may name third parties."""
    if not rows:
        return []
    start = (min(row.date for row in rows) - timedelta(days=1)).isoformat()
    end = (max(row.date for row in rows) + timedelta(days=1)).isoformat()
    existing: list[tuple[date, Decimal, str, str]] = []
    for day, valor, tipo in conn.execute(
        "SELECT data, valor, tipo FROM transacoes WHERE usuario_id = ? AND data BETWEEN ? AND ?",
        (usuario_id, start, end),
    ).fetchall():
        existing.append((date.fromisoformat(str(day)[:10]), Decimal(str(valor)), str(tipo), "manual"))
    for day, valor, direcao in conn.execute(
        """
        SELECT tb.data, tb.valor, tb.direcao
        FROM transacoes_bancarias tb
        JOIN contas_bancarias_externas ce ON ce.id = tb.conta_bancaria_externa_id
        JOIN conexoes_bancarias cb ON cb.id = ce.conexao_id
        WHERE cb.usuario_id = ? AND tb.removida_em IS NULL AND tb.data BETWEEN ? AND ?
        """,
        (usuario_id, start, end),
    ).fetchall():
        existing.append((date.fromisoformat(str(day)[:10]), Decimal(str(valor)), str(direcao), "banco"))
    found: list[dict] = []
    for row in rows:
        direction = "entrada" if row.amount > 0 else "saida"
        for day, valor, tipo, origem in existing:
            if tipo == direction and valor == abs(row.amount) and abs((day - row.date).days) <= 1:
                found.append({"data": row.date.isoformat(), "valor": float(abs(row.amount)), "tipo": direction, "existente_em": day.isoformat(), "origem_existente": origem})
                break
        if len(found) >= limite:
            break
    return found


def _resumo(rows: list[StatementRow], new_rows: list[StatementRow], neutral_bill: bool) -> dict:
    """Totals per month as they will count in the Nivra (decimal, never float math)."""
    months: dict[str, dict[str, Decimal]] = {}
    kinds: dict[str, int] = {"normal": 0, "interna": 0, "estorno": 0, "pagamento_fatura": 0}
    for row in new_rows:
        kind = classificar_linha(row.description, row.amount)
        kinds[kind] += 1
        bucket = months.setdefault(row.date.strftime("%Y-%m"), {
            "entradas": Decimal("0"), "gastos": Decimal("0"), "estornos": Decimal("0"),
            "transferencias_internas": Decimal("0"), "pagamentos_fatura": Decimal("0"),
        })
        if kind == "interna":
            bucket["transferencias_internas"] += abs(row.amount)
        elif kind == "estorno":
            bucket["estornos"] += row.amount
            bucket["gastos"] -= row.amount
        elif kind == "pagamento_fatura" and neutral_bill:
            bucket["pagamentos_fatura"] += abs(row.amount)
        elif row.amount > 0:
            bucket["entradas"] += row.amount
        else:
            bucket["gastos"] += -row.amount
    return {
        "por_tipo": kinds,
        "por_mes": [
            {"mes": month, **{key: float(value) for key, value in values.items()},
             "resultado": float(values["entradas"] - values["gastos"])}
            for month, values in sorted(months.items())
        ],
        "soma_liquida_arquivo": float(sum((row.amount for row in rows), Decimal("0"))),
    }


def _saldo_real_mesmo_dia(conn, usuario_id: int, conta_id: int, new_rows: list[StatementRow]) -> dict | None:
    """When the account follows its statement, lines dated on the very day of the
    real balance the user typed are not counted (the balance is read as the end
    of that day). If that balance was noted earlier in the day, it goes stale
    without any sign, so the import says so."""
    row = conn.execute(
        "SELECT data_referencia FROM saldo_extrato_contas WHERE conta_id = ? AND usuario_id = ?",
        (conta_id, usuario_id),
    ).fetchone()
    if row is None or row[0] is None:
        return None
    reference = row[0] if isinstance(row[0], date) else date.fromisoformat(str(row[0])[:10])
    same_day = sum(1 for item in new_rows if item.date == reference)
    if not same_day:
        return None
    return {"data_referencia": reference.isoformat(), "lancamentos": same_day}


def importar_extrato_service(
    usuario_id: int,
    conta_nivra_id: int,
    filename: str,
    content: bytes,
    *,
    confirmar: bool,
) -> dict:
    """Preview (confirmar=False) or import. Re-importing the same file adds nothing."""
    rows = parse_statement(filename, content)
    conn = get_connection()
    try:
        account = conn.execute(
            """
            SELECT c.id, c.nome, ce.id, cb.provider
            FROM contas c
            LEFT JOIN contas_bancarias_externas ce ON ce.conta_nivra_id = c.id
            LEFT JOIN conexoes_bancarias cb ON cb.id = ce.conexao_id
            WHERE c.id = ? AND c.usuario_id = ? AND c.ativo = ?
            """,
            (conta_nivra_id, usuario_id, True),
        ).fetchone()
        if account is None:
            raise StatementImportError("Conta não encontrada.")
        if account[2] is not None and account[3] != FILE_PROVIDER:
            raise StatementImportError("Esta conta já está ligada a um banco conectado. Importe em outra conta.")
        existing = _ids_ja_importados(conn, usuario_id)
        seen_in_file: set[str] = set()
        new_rows: list[StatementRow] = []
        repeated_in_file = 0
        for row in rows:
            if row.external_id in seen_in_file:
                repeated_in_file += 1
                continue
            seen_in_file.add(row.external_id)
            if row.external_id not in existing and not existing.intersection(row.legacy_ids):
                new_rows.append(row)
        neutral_bill = _usuario_tem_compras_cartao(conn, usuario_id)
        summary = {
            "conta_id": conta_nivra_id,
            "conta": str(account[1]),
            "lancamentos": len(rows),
            "novos": len(new_rows),
            "duplicados": len(rows) - len(new_rows) - repeated_in_file,
            "repetidos_no_arquivo": repeated_in_file,
            "entradas": float(sum((row.amount for row in new_rows if row.amount > 0), Decimal("0"))),
            "saidas": float(sum((-row.amount for row in new_rows if row.amount < 0), Decimal("0"))),
            "data_inicial": min(row.date for row in rows).isoformat(),
            "data_final": max(row.date for row in rows).isoformat(),
            "fatura_neutra": neutral_bill,
            **_resumo(rows, new_rows, neutral_bill),
            "possiveis_duplicatas": _possiveis_duplicatas(conn, usuario_id, new_rows),
            "saldo_real_mesmo_dia": _saldo_real_mesmo_dia(conn, usuario_id, conta_nivra_id, new_rows),
            "importado": False,
        }
        if not confirmar or not new_rows:
            conn.rollback()
            return summary
        external_id = _file_connection(conn, usuario_id, conta_nivra_id, str(account[1]))
        placeholder = "CAST(? AS JSONB)" if conn.dialect_name == "postgresql" else "?"
        for row in new_rows:
            kind = classificar_linha(row.description, row.amount)
            neutral = kind == "interna" or (kind == "pagamento_fatura" and neutral_bill)
            metadata = {"source": "arquivo", "tipo_extrato": kind, "neutral": neutral, "abate_gasto": kind == "estorno"}
            if kind == "interna":
                metadata["nivra_category_key"] = "transfers"
            conn.execute(
                f"""
                INSERT INTO transacoes_bancarias (
                    conta_bancaria_externa_id, external_transaction_id, descricao, valor, data, direcao, metadata_provider
                ) VALUES (?, ?, ?, ?, ?, ?, {placeholder})
                ON CONFLICT (conta_bancaria_externa_id, external_transaction_id) DO NOTHING
                """,
                (external_id, row.external_id, row.description, abs(row.amount), row.date,
                 "entrada" if row.amount > 0 else "saida", json.dumps(metadata)),
            )
        conn.execute(
            "UPDATE conexoes_bancarias SET ultima_sincronizacao_em = CURRENT_TIMESTAMP, atualizada_em = CURRENT_TIMESTAMP WHERE external_item_id = ? AND provider = ?",
            (f"arquivo-{usuario_id}-{conta_nivra_id}", FILE_PROVIDER),
        )
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    detectar_candidatos_conciliacao_service(usuario_id)
    return {**summary, "importado": True}
