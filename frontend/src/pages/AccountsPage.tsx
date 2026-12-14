import { ArrowRight, ArrowRightLeft, Landmark, Pencil, Plus, Power, Star, WalletCards } from "lucide-react";
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";

import { useAuth } from "../app/providers";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { useConfirm } from "../components/ui/ConfirmDialog";
import { EmptyState } from "../components/ui/EmptyState";
import { Feedback } from "../components/ui/Feedback";
import { IconButton } from "../components/ui/IconButton";
import { Modal } from "../components/ui/Modal";
import { PageHeader } from "../components/ui/PageHeader";
import { useFlash } from "../components/ui/useFlash";
import { StatementImportCard } from "../components/finance/StatementImportCard";
import { usePageTitle } from "../hooks/usePageTitle";
import { usePublicInfo } from "../hooks/usePublicInfo";
import { api } from "../services/api";
import type { Account, AccountType, Transfer } from "../types";
import { formatCurrency, formatDate, formatDateTime, todayISO } from "../utils/formatters";
import { keyForAttempt } from "../utils/idempotency.js";

const accountTypeLabels: Record<AccountType, string> = {
  corrente: "Conta corrente",
  poupanca: "Poupança",
  digital: "Conta digital",
  dinheiro: "Dinheiro",
  outro: "Outra",
};

function errorMessage(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

// Live bank connection (and its widget library) only loads where it is enabled.
const OpenFinanceConnectCard = lazy(() => import("../components/finance/OpenFinanceConnectCard").then((module) => ({ default: module.OpenFinanceConnectCard })));

export function AccountsPage() {
  const { user } = useAuth();
  const publicInfo = usePublicInfo();
  usePageTitle("Contas");
  const { confirm, confirmDialog } = useConfirm();
  const success = useFlash();
  const today = todayISO();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [name, setName] = useState("");
  const [accountType, setAccountType] = useState<AccountType>("digital");
  const [initialBalance, setInitialBalance] = useState(0);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [editName, setEditName] = useState("");
  const [editType, setEditType] = useState<AccountType>("digital");
  const [editInitialBalance, setEditInitialBalance] = useState(0);
  const [statementOn, setStatementOn] = useState(false);
  const [statementBalance, setStatementBalance] = useState(0);
  const [statementDate, setStatementDate] = useState(today);
  const [statementBox, setStatementBox] = useState(0);
  const [sourceId, setSourceId] = useState(0);
  const [destinationId, setDestinationId] = useState(0);
  const [transferValue, setTransferValue] = useState(0);
  const [description, setDescription] = useState("");
  const [transferDate, setTransferDate] = useState(today);
  const [loading, setLoading] = useState(true);
  const [savingAccount, setSavingAccount] = useState(false);
  const [savingTransfer, setSavingTransfer] = useState(false);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [modalError, setModalError] = useState("");
  const transferAttemptRef = useRef<{ fingerprint: string; key: string } | null>(null);

  const activeAccounts = useMemo(() => accounts.filter((account) => account.ativo), [accounts]);
  const totalBalance = useMemo(() => activeAccounts.reduce((total, account) => total + account.saldo_atual, 0), [activeAccounts]);

  async function load(preferredSourceId?: number) {
    if (!user) return;
    try {
      setLoading(true);
      const [accountData, transferData] = await Promise.all([api.getAccounts(true), api.getTransfers()]);
      setAccounts(accountData);
      setTransfers(transferData);
      const availableAccounts = accountData.filter((account) => account.ativo);
      const primaryAccount = availableAccounts.find((account) => account.principal);
      const defaultSourceId = primaryAccount?.id ?? availableAccounts[0]?.id ?? 0;
      const requestedSourceId = preferredSourceId ?? sourceId;
      const resolvedSourceId = availableAccounts.some((account) => account.id === requestedSourceId) ? requestedSourceId : defaultSourceId;
      setSourceId(resolvedSourceId);
      setDestinationId((current) => (
        availableAccounts.some((account) => account.id === current && account.id !== resolvedSourceId)
          ? current
          : availableAccounts.find((account) => account.id !== resolvedSourceId)?.id ?? 0
      ));
      setError("");
      setLoadFailed(false);
    } catch (err) {
      setError(errorMessage(err, "Não foi possível carregar suas contas."));
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [user?.id]);

  function showActionError(err: unknown, fallback: string) {
    success.clear();
    setLoadFailed(false);
    setError(errorMessage(err, fallback));
  }

  async function handleCreateAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    try {
      setSavingAccount(true);
      await api.createAccount({ nome: name, tipo: accountType, saldo_inicial: initialBalance });
      setName("");
      setInitialBalance(0);
      setError("");
      success.flash("Conta adicionada com sucesso.");
      await load();
    } catch (err) {
      showActionError(err, "Não foi possível adicionar a conta.");
    } finally {
      setSavingAccount(false);
    }
  }

  function openAccountEditor(account: Account) {
    success.clear();
    setModalError("");
    setEditingAccount(account);
    setEditName(account.nome);
    setEditType(account.tipo);
    setEditInitialBalance(account.saldo_inicial);
    setStatementOn(Boolean(account.saldo_extrato));
    setStatementBalance(account.saldo_extrato?.saldo_referencia ?? account.saldo_atual);
    setStatementDate(account.saldo_extrato?.data_referencia ?? today);
    setStatementBox(account.saldo_extrato?.conta_reserva_id ?? 0);
  }

  function statementChanged(account: Account) {
    const current = account.saldo_extrato;
    if (!statementOn) return Boolean(current);
    return !current
      || current.saldo_referencia !== statementBalance
      || current.data_referencia !== statementDate
      || (current.conta_reserva_id ?? 0) !== statementBox;
  }

  async function handleEditAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !editingAccount) return;
    try {
      setSavingAccount(true);
      await api.updateAccount(editingAccount.id, { nome: editName, tipo: editType, saldo_inicial: editInitialBalance });
      if (editingAccount.origem !== "open_finance" && statementChanged(editingAccount)) {
        await api.setStatementBalance(editingAccount.id, statementOn
          ? { ativo: true, saldo_referencia: statementBalance, data_referencia: statementDate, conta_reserva_id: statementBox || null }
          : { ativo: false });
      }
      setEditingAccount(null);
      success.flash("Conta atualizada e saldo recalculado.");
      await load();
    } catch (err) {
      setModalError(errorMessage(err, "Não foi possível atualizar a conta."));
    } finally {
      setSavingAccount(false);
    }
  }

  async function toggleAccount(account: Account) {
    if (!user) return;
    const deactivating = account.ativo;
    const ok = await confirm({
      title: deactivating ? "Desativar conta" : "Reativar conta",
      message: deactivating
        ? <>Desativar <strong>{account.nome}</strong>? Ela sai do saldo total e dos formulários, mas o histórico fica preservado.</>
        : <>Reativar <strong>{account.nome}</strong>? Ela volta ao saldo total e aos formulários.</>,
      confirmLabel: deactivating ? "Desativar" : "Reativar",
      tone: deactivating ? "danger" : "primary",
    });
    if (!ok) return;
    try {
      await api.updateAccountStatus(account.id, !account.ativo);
      setError("");
      success.flash(deactivating ? "Conta desativada." : "Conta reativada.");
      await load();
    } catch (err) {
      showActionError(err, `Não foi possível ${deactivating ? "desativar" : "reativar"} a conta.`);
    }
  }

  async function setPrimaryAccount(account: Account) {
    if (!user || account.principal) return;
    try {
      await api.setPrimaryAccount(account.id);
      setError("");
      success.flash(`${account.nome} agora é sua conta principal.`);
      await load(account.id);
    } catch (err) {
      showActionError(err, "Não foi possível definir a conta principal.");
    }
  }

  async function handleTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    try {
      setSavingTransfer(true);
      const payload = { conta_origem_id: sourceId, conta_destino_id: destinationId, valor: transferValue, descricao: description, data: transferDate };
      await api.createTransfer({ ...payload, idempotency_key: keyForAttempt(transferAttemptRef, payload) });
      transferAttemptRef.current = null;
      setTransferValue(0);
      setDescription("");
      setError("");
      success.flash("Transferência registrada sem alterar suas receitas ou despesas.");
      await load();
    } catch (err) {
      showActionError(err, "Não foi possível registrar a transferência.");
    } finally {
      setSavingTransfer(false);
    }
  }

  const transferBlocker = transferValue <= 0
    ? "Informe um valor maior que zero."
    : !description.trim()
      ? "Informe uma descrição para identificar a transferência."
      : sourceId === destinationId
        ? "Escolha contas de origem e destino diferentes."
        : "";

  return (
    <div className="page-stack">
      <PageHeader description="Acompanhe onde está seu dinheiro e mova valores entre contas." eyebrow="Patrimônio disponível" title="Contas" />
      {error ? <Feedback onDismiss={loadFailed ? undefined : () => setError("")} onRetry={loadFailed ? () => void load() : undefined}>{error}</Feedback> : null}
      {success.message ? <Feedback onDismiss={success.clear} tone="success">{success.message}</Feedback> : null}

      <Card className="accounts-total-card">
        <span>Saldo total nas contas ativas</span>
        {loading ? <span className="skeleton skeleton-value" /> : <strong>{loadFailed ? "—" : formatCurrency(totalBalance)}</strong>}
        <small>Soma dos saldos atuais das suas contas</small>
      </Card>

      {publicInfo?.conexao_bancaria ? (
        <Suspense fallback={null}><OpenFinanceConnectCard accounts={accounts} onAccountsChanged={() => load()} /></Suspense>
      ) : null}
      <StatementImportCard accounts={accounts} onImported={() => load()} />

      <section className="account-cards" aria-busy={loading} aria-label="Contas financeiras">
        {loading ? [1, 2].map((item) => <span className="surface-card skeleton account-card-skeleton" key={item} />) : null}
        {!loading && !loadFailed && accounts.length === 0 ? (
          <Card className="accounts-empty-card">
            <EmptyState description="Adicione uma conta no formulário abaixo e importe o extrato do seu banco para começar a acompanhar seu saldo." icon={Landmark} title="Você ainda não possui contas" />
          </Card>
        ) : null}
        {!loading && accounts.map((account) => (
          <Card className={`account-card ${account.ativo ? "" : "account-card-inactive"}`.trim()} key={account.id}>
            <span className="account-icon"><WalletCards aria-hidden="true" size={21} /></span>
            <div><small>{accountTypeLabels[account.tipo]}</small><h2>{account.nome}</h2></div>
            <span className="account-badges">
              {account.principal ? <span className="status-badge primary"><Star aria-hidden="true" size={12} />Principal</span> : null}
              {account.origem === "open_finance" ? <span className="status-badge bank"><Landmark aria-hidden="true" size={12} />Banco conectado</span> : null}
              <span className={`status-badge ${account.ativo ? "active" : "inactive"}`}>{account.ativo ? "Ativa" : "Inativa"}</span>
            </span>
            <strong>{formatCurrency(account.saldo_atual)}</strong>
            <span className="account-actions">
              {account.ativo && !account.principal ? <IconButton icon={Star} label={`Definir ${account.nome} como principal`} onClick={() => void setPrimaryAccount(account)} size={15} /> : null}
              <IconButton icon={Pencil} label={`Editar ${account.nome}`} onClick={() => openAccountEditor(account)} size={15} />
              <IconButton icon={Power} label={`${account.ativo ? "Desativar" : "Reativar"} ${account.nome}`} onClick={() => void toggleAccount(account)} size={15} tone={account.ativo ? "danger" : "neutral"} />
            </span>
            {account.percentual_uso > 0 ? <small className="account-usage">{account.percentual_uso.toLocaleString("pt-BR")}% das movimentações dos últimos 90 dias{account.mais_utilizada ? " · mais utilizada" : ""}</small> : null}
            {account.saldo_extrato ? <small className="account-source">Saldo pelo extrato desde {formatDate(account.saldo_extrato.data_referencia)}{account.saldo_extrato.conta_reserva_id ? ` · caixinha: ${accounts.find((item) => item.id === account.saldo_extrato?.conta_reserva_id)?.nome ?? "outra conta"}` : ""}</small> : null}
            {account.origem === "open_finance" ? <small className="account-source">Saldo atualizado pelo banco · {account.instituicao_nome ?? "Open Finance"}{account.ultima_sincronizacao_em ? ` · ${formatDateTime(account.ultima_sincronizacao_em)}` : ""}</small> : null}
          </Card>
        ))}
      </section>

      <div className="accounts-layout">
        <Card as="section" className="account-form-card">
          <div className="card-heading"><span className="section-kicker">Nova conta</span><h2>Onde está seu dinheiro?</h2></div>
          <form className="form-grid" onSubmit={handleCreateAccount}>
            <label>Nome<input maxLength={80} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Nubank" required value={name} /></label>
            <label>Tipo<select onChange={(event) => setAccountType(event.target.value as AccountType)} value={accountType}>{Object.entries(accountTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label>Saldo atual<input onChange={(event) => setInitialBalance(Number(event.target.value))} placeholder="R$ 0,00" step="0.01" type="number" value={initialBalance || ""} /></label>
            <small className="field-hint">Quanto há na conta hoje. Esse valor vira o saldo inicial, e as próximas movimentações são somadas a ele.</small>
            <Button disabled={savingAccount || !name.trim()} type="submit"><Plus aria-hidden="true" size={18} />{savingAccount ? "Salvando..." : "Adicionar conta"}</Button>
          </form>
        </Card>

        <Card as="section" className="transfer-form-card">
          <div className="card-heading"><span className="section-kicker">Entre contas</span><h2>Nova transferência</h2></div>
          {loading ? (
            <div aria-label="Carregando contas" className="insight-overview-loading">{[1, 2, 3].map((item) => <span className="skeleton skeleton-row" key={item} />)}</div>
          ) : activeAccounts.length < 2 ? (
            <div className="inline-empty"><ArrowRightLeft aria-hidden="true" size={20} /><p>Adicione ou reative pelo menos duas contas para fazer uma transferência.</p></div>
          ) : (
            <form className="form-grid" onSubmit={handleTransfer}>
              <div className="transfer-accounts">
                <label>De<select onChange={(event) => setSourceId(Number(event.target.value))} value={sourceId}>{activeAccounts.map((account) => <option disabled={account.id === destinationId} key={account.id} value={account.id}>{account.nome}</option>)}</select></label>
                <ArrowRight aria-hidden="true" size={20} />
                <label>Para<select onChange={(event) => setDestinationId(Number(event.target.value))} value={destinationId}>{activeAccounts.map((account) => <option disabled={account.id === sourceId} key={account.id} value={account.id}>{account.nome}</option>)}</select></label>
              </div>
              <label>Valor<input inputMode="decimal" min="0.01" onChange={(event) => setTransferValue(Number(event.target.value))} placeholder="R$ 0,00" step="0.01" type="number" value={transferValue || ""} /></label>
              <label>Descrição<input maxLength={255} onChange={(event) => setDescription(event.target.value)} placeholder="Ex.: Dinheiro para pagamentos" value={description} /></label>
              <label>Data<input onChange={(event) => setTransferDate(event.target.value)} type="date" value={transferDate} /></label>
              {transferBlocker && (transferValue > 0 || description) ? <small className="field-hint">{transferBlocker}</small> : null}
              <Button disabled={savingTransfer || Boolean(transferBlocker)} type="submit"><ArrowRightLeft aria-hidden="true" size={18} />{savingTransfer ? "Transferindo..." : "Transferir"}</Button>
            </form>
          )}
        </Card>
      </div>

      <Card as="section" className="transfer-history-card">
        <div className="card-heading card-heading-row">
          <div><span className="section-kicker">Histórico</span><h2>Transferências recentes</h2></div>
          {!loading && transfers.length > 5 ? <Link className="text-link" to="/transactions?tipo=transferencia">Ver todas ({transfers.length})</Link> : null}
        </div>
        {loading ? (
          <div aria-label="Carregando transferências" className="insight-overview-loading">{[1, 2, 3].map((item) => <span className="skeleton skeleton-row" key={item} />)}</div>
        ) : loadFailed ? null : transfers.length === 0 ? (
          <EmptyState description="Transferências entre suas contas aparecerão aqui." icon={ArrowRightLeft} title="Nenhuma transferência registrada" />
        ) : (
          <div className="transaction-list">
            {transfers.slice(0, 5).map((transfer) => (
              <div className="transaction-row" key={transfer.id}>
                <span className="transaction-icon transfer"><ArrowRightLeft aria-hidden="true" size={18} /></span>
                <span className="transaction-info"><strong>{transfer.conta_origem} → {transfer.conta_destino}</strong><small>{transfer.descricao || "Transferência"} · {formatDate(transfer.data)}</small></span>
                <strong>{formatCurrency(transfer.valor)}</strong>
              </div>
            ))}
          </div>
        )}
      </Card>

      {editingAccount ? (
        <Modal error={modalError} onClose={() => setEditingAccount(null)} title="Editar conta">
          <form className="form-grid" onSubmit={handleEditAccount}>
            <label>Nome<input autoFocus maxLength={80} onChange={(event) => setEditName(event.target.value)} required value={editName} /></label>
            <label>Tipo<select onChange={(event) => setEditType(event.target.value as AccountType)} value={editType}>{Object.entries(accountTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label>Saldo inicial<input disabled={editingAccount.origem === "open_finance" || statementOn} onChange={(event) => setEditInitialBalance(Number(event.target.value))} step="0.01" type="number" value={editInitialBalance} /></label>
            <small className="field-hint">{editingAccount.origem === "open_finance" ? "O saldo atual é informado pelo banco e atualizado pela sincronização." : statementOn ? "Com o saldo pelo extrato, o saldo inicial não é usado." : "Alterar o saldo inicial recalcula o saldo atual mantendo as movimentações registradas."}</small>
            {editingAccount.origem !== "open_finance" ? (
              <fieldset className="statement-balance-fields">
                <legend>Saldo pelo extrato</legend>
                <label className="checkbox-field">
                  <input checked={statementOn} onChange={(event) => setStatementOn(event.target.checked)} type="checkbox" />
                  <span>Calcular o saldo pelos extratos importados</span>
                </label>
                {statementOn ? (
                  <>
                    <div className="statement-balance-row">
                      <label>Saldo real<input onChange={(event) => setStatementBalance(Number(event.target.value))} required step="0.01" type="number" value={statementBalance} /></label>
                      <label>Em<input max={today} onChange={(event) => setStatementDate(event.target.value)} required type="date" value={statementDate} /></label>
                    </div>
                    <label>Caixinha (aplicações e resgates RDB)
                      <select onChange={(event) => setStatementBox(Number(event.target.value))} value={statementBox}>
                        <option value={0}>Nenhuma</option>
                        {accounts.filter((item) => item.ativo && item.id !== editingAccount.id).map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}
                      </select>
                    </label>
                    <small className="field-hint">Saldo = saldo real na data + lançamentos do extrato depois dela + lançamentos manuais mais novos que o último extrato. O que já está no extrato não conta duas vezes.</small>
                  </>
                ) : null}
              </fieldset>
            ) : null}
            <Button disabled={savingAccount || !editName.trim()} type="submit">{savingAccount ? "Salvando..." : "Salvar alterações"}</Button>
          </form>
        </Modal>
      ) : null}
      {confirmDialog}
    </div>
  );
}
