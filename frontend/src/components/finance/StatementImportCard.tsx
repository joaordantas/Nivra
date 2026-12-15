import { FileUp, HelpCircle, Trash2, UploadCloud } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { DragEvent } from "react";
import { Link } from "react-router-dom";

import { useAuth } from "../../app/providers";
import { api } from "../../services/api";
import type { Account, OpenFinanceConnection, StatementImportResult } from "../../types";
import { formatCurrency, formatDate } from "../../utils/formatters";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { useConfirm } from "../ui/ConfirmDialog";
import { Feedback } from "../ui/Feedback";
import { IconButton } from "../ui/IconButton";
import { Modal } from "../ui/Modal";

const MAX_BYTES = 2 * 1024 * 1024;
const ACCEPTED = /\.(ofx|qfx|csv)$/i;

/** Where each bank usually offers the statement file. Menu names change with app updates. */
const BANK_GUIDES: Array<{ bank: string; steps: string[] }> = [
  { bank: "Nubank", steps: ["No app, abra a sua conta e vá ao histórico/extrato.", "Procure a opção de exportar ou pedir o extrato e escolha o formato CSV.", "O Nubank costuma enviar o arquivo por e-mail: baixe o anexo e traga aqui."] },
  { bank: "Inter", steps: ["No app ou no site, abra o extrato da conta.", "Escolha o período e a opção de exportar.", "Prefira OFX; se não houver, use CSV."] },
  { bank: "Itaú, Bradesco, Santander, Banco do Brasil ou Caixa", steps: ["Entre pelo site do banco no computador (o app nem sempre exporta arquivo).", "Abra o extrato da conta corrente e escolha o período.", "Procure por \"Salvar\", \"Exportar\" ou \"Money/OFX\" e baixe em OFX."] },
  { bank: "Outro banco", steps: ["Abra o extrato da conta no app ou no site.", "Procure por \"Exportar\", \"Baixar\" ou \"Salvar extrato\".", "Escolha OFX (melhor) ou CSV. PDF não funciona."] },
];

function rememberedAccountKey(userId: number) {
  return `nivra:import-account:${userId}`;
}

interface StatementImportCardProps {
  accounts: Account[];
  onImported: () => Promise<void> | void;
}

/** Free alternative to a live bank: import the OFX/CSV statement the bank app exports. */
export function sameDayNotice({ data_referencia, lancamentos }: { data_referencia: string; lancamentos: number }) {
  const day = formatDate(data_referencia, { year: "always" });
  const what = lancamentos === 1 ? "1 lançamento novo é" : `${lancamentos} lançamentos novos são`;
  return `${what} de ${day}, o mesmo dia do saldo real que você informou, e não muda${lancamentos === 1 ? "" : "m"} o saldo. Se você anotou o saldo antes deles, atualize o saldo real da conta.`;
}

export function StatementImportCard({ accounts, onImported }: StatementImportCardProps) {
  const { confirm, confirmDialog } = useConfirm();
  const { user } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const available = accounts.filter((account) => account.ativo && account.origem !== "open_finance");
  const [accountId, setAccountId] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<StatementImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  /** Result of a finished import, shown in a dialog so it cannot be missed. */
  const [done, setDone] = useState<{ title: string; text: string; sameDay: string } | null>(null);
  const [imports, setImports] = useState<OpenFinanceConnection[]>([]);

  async function loadImports() {
    try {
      setImports((await api.getOpenFinanceConnections(true)).filter((connection) => connection.provider === "arquivo"));
    } catch {
      // The list is secondary; importing still works.
    }
  }

  useEffect(() => { void loadImports(); }, []);
  // Start on the account used in the last import (per person, this browser only).
  useEffect(() => {
    if (accountId || !available[0]) return;
    let remembered = 0;
    try {
      remembered = user ? Number(window.localStorage.getItem(rememberedAccountKey(user.id))) || 0 : 0;
    } catch {
      remembered = 0;
    }
    setAccountId(available.some((account) => account.id === remembered) ? remembered : available[0].id);
  }, [available.length, user?.id]);

  function rememberAccount(id: number) {
    if (!user) return;
    try {
      window.localStorage.setItem(rememberedAccountKey(user.id), String(id));
    } catch {
      // Storage blocked: the first account is picked next time.
    }
  }

  function dropFile(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDragging(false);
    const dropped = event.dataTransfer.files?.[0] ?? null;
    if (dropped && !ACCEPTED.test(dropped.name)) {
      setPreview(null);
      setMessage("");
      setError("Use um arquivo OFX ou CSV exportado pelo banco. PDF e imagens não funcionam.");
      return;
    }
    chooseFile(dropped);
  }

  function chooseFile(chosen: File | null) {
    setPreview(null);
    setMessage("");
    setError("");
    if (chosen && chosen.size > MAX_BYTES) {
      setError("O arquivo passa de 2 MB. Exporte um período menor no app do banco.");
      setFile(null);
      return;
    }
    setFile(chosen);
  }

  async function run(confirmImport: boolean) {
    if (!file || !accountId) return;
    try {
      setBusy(true);
      setError("");
      const result = await api.importStatement(accountId, file, confirmImport);
      if (confirmImport) {
        rememberAccount(accountId);
        setPreview(null);
        setFile(null);
        if (fileRef.current) fileRef.current.value = "";
        setMessage("");
        setDone({
          title: result.novos ? "Extrato importado" : "Nada novo para importar",
          text: result.novos
            ? `${result.novos} ${result.novos === 1 ? "lançamento importado" : "lançamentos importados"} em ${result.conta}.${result.duplicados ? ` Já existiam e foram ignorados: ${result.duplicados}.` : ""}`
            : "Todos os lançamentos deste arquivo já tinham sido importados.",
          sameDay: result.importado && result.saldo_real_mesmo_dia ? sameDayNotice(result.saldo_real_mesmo_dia) : "",
        });
        await Promise.all([loadImports(), onImported()]);
      } else {
        setPreview(result);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível ler o extrato.");
    } finally {
      setBusy(false);
    }
  }

  async function removeImport(connection: OpenFinanceConnection) {
    const count = connection.contas?.reduce((total, account) => total + account.quantidade_transacoes, 0) ?? 0;
    const ok = await confirm({
      title: "Apagar extrato importado",
      message: <>Apagar os <strong>{count}</strong> lançamentos importados em <strong>{connection.instituicao_nome.replace("Extrato importado · ", "")}</strong>? Conciliações com eles são desfeitas; suas transações manuais continuam. Não pode ser desfeito.</>,
      confirmLabel: "Apagar extrato",
    });
    if (!ok) return;
    try {
      await api.disconnectOpenFinance(connection.id, true);
      setMessage("Extrato apagado.");
      await Promise.all([loadImports(), onImported()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível apagar o extrato.");
    }
  }

  return (
    <Card as="section" className="statement-import-card" aria-labelledby="statement-import-title">
      <div className="card-heading">
        <span className="section-kicker">Gratuito</span>
        <h2 id="statement-import-title">Importar extrato (OFX ou CSV)</h2>
        <p className="field-hint">Exporte o extrato no app do seu banco e traga para a Nivra. Os lançamentos passam pela mesma revisão de correspondências. O saldo da conta só segue o extrato se você ativar "Saldo pelo extrato" ao editar a conta.</p>
      </div>
      {error && !preview ? <Feedback onDismiss={() => setError("")}>{error}</Feedback> : null}
      {message ? <Feedback onDismiss={() => setMessage("")} tone="success">{message}</Feedback> : null}
      {available.length === 0 ? (
        <p className="field-hint">Crie uma conta manual para importar um extrato.</p>
      ) : (
        <div className="statement-import-form">
          <label>Conta
            <select onChange={(event) => { setAccountId(Number(event.target.value)); setPreview(null); }} value={accountId}>
              {available.map((account) => <option key={account.id} value={account.id}>{account.nome}</option>)}
            </select>
          </label>
          <label
            className={`statement-dropzone${dragging ? " is-dragging" : ""}${file ? " has-file" : ""}`}
            onDragLeave={() => setDragging(false)}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDrop={dropFile}
          >
            <UploadCloud aria-hidden="true" size={22} />
            <span>
              <strong>{file ? file.name : "Escolher o arquivo do extrato"}</strong>
              <small>{file ? "Toque para trocar o arquivo" : "ou arraste até aqui · OFX ou CSV, até 2 MB"}</small>
            </span>
            <input accept=".ofx,.qfx,.csv,text/csv" aria-label="Arquivo do extrato" className="sr-only" onChange={(event) => chooseFile(event.target.files?.[0] ?? null)} ref={fileRef} type="file" />
          </label>
          <Button disabled={!file || busy} onClick={() => void run(false)} variant="secondary"><FileUp aria-hidden="true" size={16} />{busy && !preview ? "Lendo…" : "Ver prévia"}</Button>
        </div>
      )}
      <details className="statement-guide">
        <summary><HelpCircle aria-hidden="true" size={16} />Como baixar o extrato do seu banco</summary>
        <div className="statement-guide-body">
          {BANK_GUIDES.map((guide) => (
            <section key={guide.bank}>
              <h3>{guide.bank}</h3>
              <ol>{guide.steps.map((step) => <li key={step}>{step}</li>)}</ol>
            </section>
          ))}
          <p className="field-hint">Os nomes dos menus mudam com as atualizações dos apps. Se não achar, procure "extrato" na ajuda do banco. Importar o mesmo período de novo não duplica nada: a Nivra ignora o que já foi importado.</p>
        </div>
      </details>
      {preview ? (
        <div aria-live="polite" className="statement-preview">
          <strong>{preview.lancamentos} lançamentos de {formatDate(preview.data_inicial, { year: "always" })} a {formatDate(preview.data_final, { year: "always" })}</strong>
          <span>{preview.novos} novos · {preview.duplicados} já importados</span>
          {preview.por_tipo ? <span>{preview.por_tipo.interna} transferências internas (RDB) e {preview.por_tipo.estorno} estornos/reembolsos não contam como renda</span> : null}
          {preview.saldo_real_mesmo_dia ? <span className="amount-expense">{sameDayNotice(preview.saldo_real_mesmo_dia)}</span> : null}
          {preview.possiveis_duplicatas?.length ? <span className="amount-expense">{preview.possiveis_duplicatas.length} parecem já registrados na Nivra (mesmo valor e data). Eles aparecerão na revisão de correspondências.</span> : null}
          <span><b className="amount-income">Entradas {formatCurrency(preview.entradas)}</b> · <b className="amount-expense">Saídas {formatCurrency(preview.saidas)}</b></span>
          {error ? <Feedback onDismiss={() => setError("")}>{error}</Feedback> : null}
          {busy ? <span role="status">Importando os lançamentos. Aguarde o aviso de confirmação antes de sair desta tela.</span> : null}
          <div>
            <Button disabled={busy || preview.novos === 0} onClick={() => void run(true)}>{busy ? "Importando…" : `Importar ${preview.novos} em ${preview.conta}`}</Button>
            <Button onClick={() => setPreview(null)} variant="secondary">Cancelar</Button>
          </div>
        </div>
      ) : null}
      {imports.length > 0 ? (
        <ul aria-label="Extratos importados" className="statement-imports">
          {imports.map((connection) => (
            <li key={connection.id}>
              <span>
                <strong>{connection.instituicao_nome.replace("Extrato importado · ", "")}</strong>
                <small>{connection.contas?.reduce((total, account) => total + account.quantidade_transacoes, 0) ?? 0} lançamentos importados</small>
              </span>
              <Link className="text-link" to="/transactions?origem=open_finance">Ver</Link>
              <IconButton icon={Trash2} label={`Apagar extrato de ${connection.instituicao_nome}`} onClick={() => void removeImport(connection)} size={15} tone="danger" />
            </li>
          ))}
        </ul>
      ) : null}
      {done ? (
        <Modal onClose={() => setDone(null)} size="sm" title={done.title}>
          <div className="import-done">
            <Feedback tone="success">{done.text}</Feedback>
            {done.sameDay ? <Feedback tone="info">{done.sameDay}</Feedback> : null}
            <div>
              <Link className="button button-primary" to="/transactions?origem=open_finance">Ver lançamentos</Link>
              <Button autoFocus onClick={() => setDone(null)} variant="secondary">Fechar</Button>
            </div>
          </div>
        </Modal>
      ) : null}
      {confirmDialog}
    </Card>
  );
}
