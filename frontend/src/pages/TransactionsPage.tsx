import { Bookmark, CheckSquare, Download, FilterX, Plus, ReceiptText, Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { useAuth } from "../app/providers";
import { MovementForm } from "../components/finance/MovementForm";
import { MOVEMENTS_CHANGED_EVENT } from "../utils/events";
import { MovementRow, canBulkRecategorize, movementFromTransaction, movementFromTransfer, movementKey, movementTitle } from "../components/finance/MovementRow";
import type { Movement } from "../components/finance/MovementRow";
import { ReconciliationReview } from "../components/finance/ReconciliationReview";
import { RecurrenceSection } from "../components/finance/RecurrenceSection";
import type { RecurrenceDraft } from "../components/finance/RecurrenceSection";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { useConfirm } from "../components/ui/ConfirmDialog";
import { EmptyState } from "../components/ui/EmptyState";
import { Feedback } from "../components/ui/Feedback";
import { Modal } from "../components/ui/Modal";
import { PageHeader } from "../components/ui/PageHeader";
import { useFlash } from "../components/ui/useFlash";
import { api } from "../services/api";
import type { FormEvent } from "react";
import type { Account, Category, MovementFormValues, SimilarBankTransactions, Transaction, TransactionSummary, Transfer } from "../types";
import { QUICK_RANGES, matchQuickRange, quickRange } from "../utils/dateRanges.js";
import { formatCurrency, todayISO } from "../utils/formatters";
import { keyForAttempt } from "../utils/idempotency.js";
import { EMPTY_FILTERS, filtersFromParams, filtersToParams, hasActiveFilters, normalizeAmount, readSavedFilters, removeSavedFilter, saveFilter } from "../utils/movementFilters.js";
import type { MovementFilters, OriginFilter, SavedFilter, TypeFilter } from "../utils/movementFilters.js";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { usePageTitle } from "../hooks/usePageTitle";
import { scrollBehavior } from "../utils/motion";

const PAGE_SIZE = 25;
/** URL keys that are not filters (they open the form) and survive filter changes. */
const TRANSIENT_PARAMS = ["new", "forma"];

/** "Transformar em recorrente" links: ?recorrente=1&descricao=&valor=&recorrencia_categoria=. Read once. */
function recurrencePrefill(params: URLSearchParams): Partial<RecurrenceDraft> | null {
  if (params.get("recorrente") !== "1") return null;
  const valor = Number(params.get("valor"));
  return {
    descricao: (params.get("descricao") ?? "").slice(0, 120),
    valor: Number.isFinite(valor) && valor > 0 ? valor.toFixed(2).replace(".", ",") : "",
    categoriaId: Number(params.get("recorrencia_categoria")) || null,
    tipo: params.get("tipo_recorrencia") === "entrada" ? "entrada" : "saida",
  };
}

function initialForm(accounts: Account[], forma: MovementFormValues["forma"] = "avista"): MovementFormValues {
  const defaultAccount = accounts.find((account) => account.principal) ?? accounts[0];
  const secondAccount = accounts.find((account) => account.id !== defaultAccount?.id);
  return {
    tipo: "saida",
    valor: 0,
    descricao: "",
    data: todayISO(),
    categoriaId: null,
    contaId: defaultAccount?.id ?? null,
    contaOrigemId: defaultAccount?.id ?? 0,
    contaDestinoId: secondAccount?.id ?? 0,
    forma,
    quantidadeParcelas: 2,
  };
}

function movementFormValues(movement: Movement): MovementFormValues {
  if (movement.kind === "transfer") {
    return {
      tipo: "transferencia",
      valor: movement.valor,
      descricao: movement.descricao,
      data: movement.data,
      categoriaId: null,
      contaId: null,
      contaOrigemId: movement.contaOrigemId,
      contaDestinoId: movement.contaDestinoId,
      forma: "avista",
      quantidadeParcelas: 2,
    };
  }
  return {
    tipo: movement.tipo,
    valor: movement.valor,
    descricao: movement.descricao,
    data: movement.data,
    categoriaId: movement.categoriaId,
    contaId: movement.contaId,
    contaOrigemId: 0,
    contaDestinoId: 0,
    forma: "avista",
    quantidadeParcelas: 2,
  };
}

function toMovements(transactions: Transaction[], transfers: Transfer[]): Movement[] {
  return [...transactions.map(movementFromTransaction), ...transfers.map(movementFromTransfer)]
    .sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id);
}

export function TransactionsPage() {
  usePageTitle("Transações");
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  // Filters live in the URL (?q, ?tipo, ?conta, ?categoria, ?origem, ?de, ?ate, ?min, ?max; ?periodo=mes on arrival).
  const initialFilters = useMemo(() => filtersFromParams(searchParams, todayISO()), []);
  const { confirm, confirmDialog } = useConfirm();
  const success = useFlash();
  const formRef = useRef<HTMLElement>(null);
  // On phones the full form would push the history a screen and a half down,
  // so it starts folded there; the header button unfolds it.
  const compact = useMediaQuery("(max-width: 760px)");
  const [formOpen, setFormOpen] = useState(() => searchParams.get("new") === "1");
  const showForm = !compact || formOpen;
  const transferAttemptRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formVersion, setFormVersion] = useState(0);
  const [editing, setEditing] = useState<Movement | null>(null);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [modalError, setModalError] = useState("");
  const [filters, setFilters] = useState<MovementFilters>(initialFilters);
  const { search, typeFilter, accountFilter, categoryFilter, originFilter, startDate, endDate, minAmount, maxAmount } = filters;
  const [savedFilters, setSavedFilters] = useState<SavedFilter[]>([]);
  const [savingFilterName, setSavingFilterName] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [recurrenceRefresh, setRecurrenceRefresh] = useState(0);
  const [recategorizing, setRecategorizing] = useState<{ movement: Movement; categoryId: number | null } | null>(null);
  const [similar, setSimilar] = useState<SimilarBankTransactions | null>(null);
  const [applyToSimilar, setApplyToSimilar] = useState(true);
  const [prefill, setPrefill] = useState(() => recurrencePrefill(searchParams));
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [summary, setSummary] = useState<TransactionSummary>({ entradas: 0, saidas: 0, saldo: 0 });
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Map<string, Movement>>(new Map());
  const [bulkCategory, setBulkCategory] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);
  const createAsInstallment = searchParams.get("forma") === "parcelado";

  const movements = useMemo(() => toMovements(transactions, transfers), [transactions, transfers]);
  const hasFilters = hasActiveFilters(filters);
  // Phones keep the search visible and fold the other filters until asked for (or already in use).
  const [filtersOpen, setFiltersOpen] = useState(false);
  const foldFilters = compact && !filtersOpen && !hasFilters;
  const filterQuery = filtersToParams(filters).toString();
  const rangeKey = matchQuickRange(startDate, endDate, todayISO());

  function updateFilters(patch: Partial<MovementFilters>) {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(0);
  }

  function toggleSelected(movement: Movement) {
    setSelected((current) => {
      const next = new Map(current);
      const key = movementKey(movement);
      if (next.has(key)) next.delete(key);
      else next.set(key, movement);
      return next;
    });
  }

  function stopSelecting() {
    setSelecting(false);
    setSelected(new Map());
    setBulkCategory("");
  }

  const selectableOnPage = movements.filter(canBulkRecategorize);
  const allOnPageSelected = selectableOnPage.length > 0 && selectableOnPage.every((movement) => selected.has(movementKey(movement)));

  function toggleAllOnPage() {
    setSelected((current) => {
      const next = new Map(current);
      for (const movement of selectableOnPage) {
        if (allOnPageSelected) next.delete(movementKey(movement));
        else next.set(movementKey(movement), movement);
      }
      return next;
    });
  }

  async function applyBulkCategory() {
    if (selected.size === 0 || bulkCategory === "") return;
    const items = [...selected.values()];
    const categoryId = Number(bulkCategory);
    try {
      setBulkSaving(true);
      const result = await api.bulkChangeCategory({
        transacoes: items.filter((item) => item.kind === "transaction" && item.origem !== "open_finance").map((item) => item.id),
        transacoes_bancarias: items.filter((item) => item.kind === "transaction" && item.origem === "open_finance").map((item) => item.id),
        categoria_id: categoryId,
      });
      stopSelecting();
      setError("");
      success.flash(`Categoria alterada em ${result.atualizadas} ${result.atualizadas === 1 ? "transação" : "transações"}.${result.ignoradas ? ` ${result.ignoradas} não puderam ser alteradas.` : ""}`);
      await load();
    } catch (err) {
      setLoadFailed(false);
      setError(err instanceof Error ? err.message : "Não foi possível mudar as categorias.");
    } finally {
      setBulkSaving(false);
    }
  }

  function movementQuery() {
    return {
      search,
      movementType: typeFilter === "todos" ? undefined : typeFilter,
      accountId: accountFilter || undefined,
      categoryId: categoryFilter || undefined,
      origin: originFilter === "todas" ? undefined : originFilter,
      startDate,
      endDate,
      minAmount: normalizeAmount(minAmount),
      maxAmount: normalizeAmount(maxAmount),
    };
  }

  /** Reference data (accounts, categories) is loaded once, not on every keystroke. */
  async function loadReferences() {
    const [categoryData, accountData] = await Promise.all([api.getCategories(), api.getAccounts()]);
    setCategories(categoryData);
    setAccounts(accountData);
  }

  async function load(targetPage = page) {
    if (!user) return;
    try {
      setLoading(true);
      const movementPage = await api.getMovementPage({
        ...movementQuery(),
        limit: PAGE_SIZE,
        offset: targetPage * PAGE_SIZE,
      });
      // Deleting the last row of the last page: step back instead of showing an empty page.
      if (movementPage.items.length === 0 && targetPage > 0 && movementPage.total > 0) {
        setPage(targetPage - 1);
        return;
      }
      setTransactions(movementPage.items.filter((item) => item.kind === "transaction").map((item) => item.transaction));
      setTransfers(movementPage.items.filter((item) => item.kind === "transfer").map((item) => item.transfer));
      setTotal(movementPage.total);
      setHasMore(movementPage.has_more);
      setSummary(movementPage.summary);
      setLoaded(true);
      setError("");
      setLoadFailed(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar suas transações.");
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }

  async function reloadAll() {
    try {
      await loadReferences();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar contas e categorias.");
      setLoadFailed(true);
    }
    await load();
  }

  useEffect(() => {
    if (!user) return;
    void loadReferences().catch((err) => {
      setError(err instanceof Error ? err.message : "Não foi possível carregar contas e categorias.");
      setLoadFailed(true);
    });
  }, [user?.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(page); }, search || minAmount || maxAmount ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [user?.id, page, filterQuery]);

  // Keep the address in sync, so a link or the back button reopens the same view.
  useEffect(() => {
    const next = filtersToParams(filters);
    for (const key of TRANSIENT_PARAMS) {
      const value = searchParams.get(key);
      if (value) next.set(key, value);
    }
    if (next.toString() !== searchParams.toString()) setSearchParams(next, { replace: true });
  }, [filterQuery]);

  useEffect(() => {
    if (user) setSavedFilters(readSavedFilters(window.localStorage, user.id));
  }, [user?.id]);

  // A quick add from the phone's "+" refreshes the list behind it.
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    const refresh = () => { void loadRef.current(); };
    window.addEventListener(MOVEMENTS_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(MOVEMENTS_CHANGED_EVENT, refresh);
  }, []);

  useEffect(() => {
    if (searchParams.get("new") === "1") {
      window.requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: "start" }));
    }
  }, [searchParams]);

  function scrollToForm() {
    setFormOpen(true);
    // Wait a frame so a folded form has rendered before scrolling to it.
    window.requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
      window.setTimeout(() => formRef.current?.querySelector<HTMLElement>(".movement-form input, .movement-form select, .movement-form button, input, select")?.focus(), 350);
    });
  }

  async function createCategory(name: string) {
    if (!user) throw new Error("Sessão inválida.");
    const category = await api.createCategory(name);
    setCategories((current) => [...current, category].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
    return category;
  }

  async function createMovement(values: MovementFormValues) {
    if (!user) return;
    try {
      setSaving(true);
      success.clear();
      if (values.tipo === "transferencia") {
        const payload = { conta_origem_id: values.contaOrigemId, conta_destino_id: values.contaDestinoId, valor: values.valor, descricao: values.descricao, data: values.data };
        await api.createTransfer({ ...payload, idempotency_key: keyForAttempt(transferAttemptRef, payload) });
        transferAttemptRef.current = null;
      } else if (values.forma === "recorrente") {
        await api.createRecurrence({
          tipo: values.tipo,
          valor: values.valor.toFixed(2),
          categoria_id: values.categoriaId,
          conta_id: Number(values.contaId),
          descricao: values.descricao.trim(),
          dia_do_mes: Number(values.data.slice(8, 10)),
          data_inicio: values.data,
          data_fim: null,
        });
        setRecurrenceRefresh((current) => current + 1);
      } else if (values.forma === "parcelado") {
        await api.createInstallmentPlan({
          descricao: values.descricao,
          valor_total: values.valor,
          quantidade_parcelas: values.quantidadeParcelas,
          data_inicial: values.data,
          tipo: values.tipo,
          categoria_id: values.categoriaId,
          conta_id: values.contaId,
        });
      } else {
        await api.createTransaction({ valor: values.valor, tipo: values.tipo, categoria_id: values.categoriaId, comentario: values.descricao, data: values.data, conta_id: values.contaId });
      }
      setFormVersion((current) => current + 1);
      setError("");
      success.flash(values.tipo === "transferencia" ? "Transferência registrada sem alterar receitas e despesas." : values.forma === "parcelado" ? "Parcelamento criado com todas as parcelas." : values.forma === "recorrente" ? "Recorrência criada. As próximas vezes já aparecem no histórico." : "Transação adicionada com sucesso.");
      await load();
    } catch (err) {
      setLoadFailed(false);
      setError(err instanceof Error ? err.message : "Não foi possível salvar a transação.");
    } finally {
      setSaving(false);
    }
  }

  function openEditor(movement: Movement) {
    success.clear();
    setModalError("");
    setEditing(movement);
  }

  async function updateMovement(values: MovementFormValues) {
    if (!user || !editing) return;
    try {
      setSaving(true);
      if (editing.kind === "transfer") {
        await api.updateTransfer(editing.id, { conta_origem_id: values.contaOrigemId, conta_destino_id: values.contaDestinoId, valor: values.valor, descricao: values.descricao, data: values.data });
      } else if (values.tipo !== "transferencia") {
        await api.updateTransaction(editing.id, { valor: values.valor, tipo: values.tipo, categoria_id: values.categoriaId, comentario: values.descricao, data: values.data, conta_id: values.contaId });
      }
      setEditing(null);
      success.flash("Transação atualizada com sucesso.");
      await load();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Não foi possível atualizar a transação.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteMovement(movement: Movement) {
    if (!user) return;
    const ok = await confirm({
      title: movement.kind === "transfer" ? "Excluir transferência" : "Excluir transação",
      message: <>Excluir <strong>{movementTitle(movement)}</strong> de {formatCurrency(movement.valor)}? Os saldos serão recalculados.</>,
      confirmLabel: "Excluir",
    });
    if (!ok) return;
    try {
      if (movement.kind === "transfer") await api.deleteTransfer(movement.id);
      else await api.deleteTransaction(movement.id);
      setError("");
      success.flash("Transação excluída e saldos recalculados.");
      await load();
    } catch (err) {
      setLoadFailed(false);
      setError(err instanceof Error ? err.message : "Não foi possível excluir a transação.");
    }
  }

  const recategorizingId = recategorizing?.movement.id ?? null;
  useEffect(() => {
    setSimilar(null);
    setApplyToSimilar(true);
    if (recategorizingId === null) return;
    let active = true;
    // Secondary: without it the modal still changes this one line.
    api.getSimilarBankTransactions(recategorizingId)
      .then((result) => { if (active) setSimilar(result); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [recategorizingId]);

  const canApplyToSimilar = Boolean(similar?.chave) && (similar?.quantidade ?? 0) > 1;

  async function saveBankCategory() {
    if (!recategorizing) return;
    try {
      setSaving(true);
      setModalError("");
      const applyAll = canApplyToSimilar && applyToSimilar;
      const result = await api.setBankTransactionCategory(recategorizing.movement.id, recategorizing.categoryId, applyAll);
      setRecategorizing(null);
      success.flash(applyAll && result.semelhantes_atualizados > 1
        ? `Categoria aplicada a ${result.semelhantes_atualizados} lançamentos de ${similar?.chave} e aos próximos extratos.`
        : "Categoria atualizada. Relatórios e orçamentos já consideram a mudança.");
      await load();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Não foi possível mudar a categoria.");
    } finally {
      setSaving(false);
    }
  }

  async function undoReconciliation(movement: Movement) {
    if (movement.kind !== "transaction" || movement.transacaoBancariaId === null) return;
    const ok = await confirm({
      title: "Desfazer conciliação",
      message: <>Separar <strong>{movementTitle(movement)}</strong> do lançamento do banco? Os dois passam a aparecer e contar separadamente.</>,
      confirmLabel: "Desfazer",
    });
    if (!ok) return;
    try {
      await api.undoBankReconciliation(movement.transacaoBancariaId);
      success.flash("Conciliação desfeita. Os dois lançamentos aparecem separados.");
      await load();
    } catch (err) {
      setLoadFailed(false);
      setError(err instanceof Error ? err.message : "Não foi possível desfazer a conciliação.");
    }
  }

  function clearFilters() {
    setFilters(EMPTY_FILTERS);
    setPage(0);
  }

  function applyRange(key: string) {
    if (key === "") {
      updateFilters({ startDate: "", endDate: "" });
      return;
    }
    const range = quickRange(key, todayISO());
    if (range) updateFilters({ startDate: range.start, endDate: range.end });
  }

  function applySavedFilter(saved: SavedFilter) {
    setFilters(filtersFromParams(new URLSearchParams(saved.query), todayISO()));
    setPage(0);
  }

  function storeFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !savingFilterName?.trim()) return;
    setSavedFilters(saveFilter(window.localStorage, user.id, savingFilterName, filterQuery));
    setSavingFilterName(null);
    success.flash("Filtro salvo neste navegador.");
  }

  async function exportCsv() {
    try {
      setExporting(true);
      const blob = await api.exportMovements(movementQuery());
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `nivra-transacoes-${todayISO()}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setLoadFailed(false);
      setError(err instanceof Error ? err.message : "Não foi possível exportar as transações.");
    } finally {
      setExporting(false);
    }
  }

  const firstLoad = loading && !loaded;

  return (
    <div className="page-stack">
      <PageHeader
        action={<Button onClick={scrollToForm}><Plus aria-hidden="true" size={18} />Nova transação</Button>}
        description="Registre, encontre e corrija todas as suas transações."
        eyebrow="Organização financeira"
        title="Transações"
      />
      {error ? <Feedback onDismiss={loadFailed ? undefined : () => setError("")} onRetry={loadFailed ? () => void reloadAll() : undefined}>{error}</Feedback> : null}
      {success.message ? <Feedback onDismiss={success.clear} tone="success">{success.message}</Feedback> : null}

      <section aria-busy={firstLoad} className="summary-grid compact-summary" aria-label="Resumo dos resultados exibidos">
        <Card className="summary-card"><span>Resultado exibido</span>{firstLoad ? <span className="skeleton skeleton-line" /> : <strong className={summary.saldo < 0 ? "amount-expense" : ""}>{formatCurrency(summary.saldo)}</strong>}</Card>
        <Card className="summary-card"><span>Entradas</span>{firstLoad ? <span className="skeleton skeleton-line" /> : <strong className="amount-income">{formatCurrency(summary.entradas)}</strong>}</Card>
        <Card className="summary-card"><span>Gastos</span>{firstLoad ? <span className="skeleton skeleton-line" /> : <strong className="amount-expense">{formatCurrency(summary.saidas)}</strong>}<small className="summary-card-note">Compras no cartão ficam em <Link to="/cards">Cartões</Link> e entram no Início.</small></Card>
      </section>

      <ReconciliationReview onChanged={load} />

      <div className="transactions-layout">
        <section id="new-transaction" ref={formRef}>
          {!showForm ? (
            <Card className="transaction-form-card transaction-form-folded">
              <div className="card-heading"><span className="section-kicker">Registro rápido</span><h2>Nova transação</h2></div>
              <Button aria-expanded={false} aria-controls="new-transaction" onClick={() => setFormOpen(true)} variant="secondary"><Plus aria-hidden="true" size={18} />Registrar transação</Button>
            </Card>
          ) : (
          <Card className="transaction-form-card">
            <div className="card-heading card-heading-row">
              <div><span className="section-kicker">Registro rápido</span><h2>{createAsInstallment ? "Nova transação parcelada" : "Nova transação"}</h2></div>
              {compact ? <Button aria-expanded onClick={() => setFormOpen(false)} size="sm" variant="ghost"><X aria-hidden="true" size={16} />Fechar</Button> : null}
            </div>
            <MovementForm
              accounts={accounts}
              autoFocus={searchParams.get("new") === "1"}
              categories={categories}
              initialValues={initialForm(accounts, createAsInstallment ? "parcelado" : "avista")}
              key={`create-${formVersion}-${createAsInstallment}-${accounts.map((account) => account.id).join("-")}`}
              mode="create"
              onCreateCategory={createCategory}
              onSubmit={createMovement}
              saving={saving}
            />
          </Card>
          )}
        </section>

        <Card as="section" className="transactions-history">
          <div className="card-heading card-heading-row">
            <div><span className="section-kicker">Histórico unificado</span><h2>Suas transações</h2></div>
            <div className="history-heading-actions">
              <span className="count-badge">{firstLoad ? "…" : total}</span>
              {selecting ? (
                <Button onClick={stopSelecting} size="sm" variant="secondary"><X aria-hidden="true" size={16} />Cancelar</Button>
              ) : (
                <Button disabled={total === 0} onClick={() => { success.clear(); setSelecting(true); }} size="sm" variant="secondary"><CheckSquare aria-hidden="true" size={16} />Selecionar</Button>
              )}
              <Button disabled={exporting || total === 0} onClick={() => void exportCsv()} size="sm" variant="secondary"><Download aria-hidden="true" size={16} />{exporting ? "Exportando…" : "Exportar CSV"}</Button>
            </div>
          </div>
          {savedFilters.length > 0 ? (
            <div aria-label="Filtros salvos" className="saved-filters" role="group">
              {savedFilters.map((saved) => (
                <span className={`saved-filter${saved.query === filterQuery ? " is-active" : ""}`} key={saved.name}>
                  <button aria-pressed={saved.query === filterQuery} onClick={() => applySavedFilter(saved)} type="button"><Bookmark aria-hidden="true" size={14} />{saved.name}</button>
                  <button aria-label={`Remover filtro ${saved.name}`} onClick={() => user && setSavedFilters(removeSavedFilter(window.localStorage, user.id, saved.name))} type="button"><X aria-hidden="true" size={13} /></button>
                </span>
              ))}
            </div>
          ) : null}
          <div className={`transaction-filters transaction-filters-full${foldFilters ? " is-folded" : ""}`} id="transaction-filters">
            <label className="search-field"><Search aria-hidden="true" size={17} /><input aria-label="Buscar transações" maxLength={120} onChange={(event) => updateFilters({ search: event.target.value })} placeholder="Buscar descrição, categoria, conta ou valor" value={search} /></label>
            {compact && !hasFilters ? (
              <Button aria-controls="transaction-filters" aria-expanded={filtersOpen} className="filters-toggle" onClick={() => setFiltersOpen((open) => !open)} size="sm" variant="secondary"><SlidersHorizontal aria-hidden="true" size={16} />{filtersOpen ? "Menos filtros" : "Filtros"}</Button>
            ) : null}
            <select aria-label="Filtrar por tipo" onChange={(event) => updateFilters({ typeFilter: event.target.value as TypeFilter })} value={typeFilter}><option value="todos">Todos os tipos</option><option value="saida">Despesas</option><option value="entrada">Receitas</option><option value="transferencia">Transferências</option></select>
            <select aria-label="Filtrar por conta" onChange={(event) => updateFilters({ accountFilter: Number(event.target.value) })} value={accountFilter}><option value={0}>Todas as contas</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.nome}</option>)}</select>
            <select aria-label="Filtrar por categoria" onChange={(event) => updateFilters({ categoryFilter: Number(event.target.value) })} value={categoryFilter}><option value={0}>Todas as categorias</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.nome}</option>)}</select>
            <select aria-label="Filtrar por origem" onChange={(event) => updateFilters({ originFilter: event.target.value as OriginFilter })} value={originFilter}><option value="todas">Todas as origens</option><option value="manual">Manual</option><option value="open_finance">Banco</option><option value="conciliada">Manual + Banco</option></select>
            <select aria-label="Período" onChange={(event) => applyRange(event.target.value)} value={rangeKey === "personalizado" ? "personalizado" : rangeKey}>
              <option value="">Qualquer data</option>
              {QUICK_RANGES.map((range) => <option key={range.key} value={range.key}>{range.label}</option>)}
              {rangeKey === "personalizado" ? <option value="personalizado">Personalizado</option> : null}
            </select>
            <label className="filter-date"><span>De</span><input aria-label="Data inicial" onChange={(event) => updateFilters({ startDate: event.target.value })} type="date" value={startDate} /></label>
            <label className="filter-date"><span>Até</span><input aria-label="Data final" min={startDate || undefined} onChange={(event) => updateFilters({ endDate: event.target.value })} type="date" value={endDate} /></label>
            <label className="filter-date"><span>Valor mín.</span><input aria-label="Valor mínimo" inputMode="decimal" onChange={(event) => updateFilters({ minAmount: event.target.value.replace(/[^\d.,]/g, "") })} placeholder="0,00" value={minAmount} /></label>
            <label className="filter-date"><span>Valor máx.</span><input aria-label="Valor máximo" inputMode="decimal" onChange={(event) => updateFilters({ maxAmount: event.target.value.replace(/[^\d.,]/g, "") })} placeholder="0,00" value={maxAmount} /></label>
          </div>
          {hasFilters ? (
            <div className="filter-actions">
              <button className="text-button clear-filters" onClick={clearFilters} type="button"><FilterX aria-hidden="true" size={15} />Limpar filtros</button>
              {savingFilterName === null ? (
                <button className="text-button" onClick={() => setSavingFilterName("")} type="button"><Bookmark aria-hidden="true" size={15} />Salvar filtro</button>
              ) : (
                <form className="save-filter-form" onSubmit={storeFilter}>
                  <input aria-label="Nome do filtro" autoFocus maxLength={40} onChange={(event) => setSavingFilterName(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") setSavingFilterName(null); }} placeholder="Ex.: Mercado do mês" required value={savingFilterName} />
                  <Button disabled={!savingFilterName.trim()} size="sm" type="submit">Salvar</Button>
                  <Button onClick={() => setSavingFilterName(null)} size="sm" variant="secondary">Cancelar</Button>
                </form>
              )}
            </div>
          ) : null}

          {selecting && movements.length > 0 ? (
            <div aria-label="Ações com as transações selecionadas" className="bulk-bar" role="region">
              <strong aria-live="polite">{selected.size === 0 ? "Marque as transações" : `${selected.size} ${selected.size === 1 ? "selecionada" : "selecionadas"}`}</strong>
              <Button disabled={selectableOnPage.length === 0} onClick={toggleAllOnPage} size="sm" variant="secondary">{allOnPageSelected ? "Desmarcar página" : "Marcar página"}</Button>
              <select aria-label="Nova categoria das selecionadas" onChange={(event) => setBulkCategory(event.target.value)} value={bulkCategory}>
                <option value="">Escolha a categoria</option>
                {categories.map((category) => <option key={category.id} value={category.id}>{category.nome}</option>)}
              </select>
              <Button disabled={selected.size === 0 || bulkCategory === "" || bulkSaving} onClick={() => void applyBulkCategory()} size="sm">{bulkSaving ? "Aplicando…" : "Aplicar categoria"}</Button>
            </div>
          ) : null}
          {firstLoad ? (
            <div className="transaction-list">{[1, 2, 3, 4].map((item) => <span className="skeleton skeleton-row" key={item} />)}</div>
          ) : loadFailed && !loaded ? null : movements.length === 0 ? (
            <EmptyState
              action={!hasFilters ? <Button onClick={scrollToForm} size="sm"><Plus aria-hidden="true" size={16} />Adicionar transação</Button> : <Button onClick={clearFilters} size="sm" variant="secondary"><FilterX aria-hidden="true" size={16} />Limpar filtros</Button>}
              description={!hasFilters ? "Suas transações aparecerão aqui. Você pode registrar uma agora ou importar o extrato do seu banco em Contas." : "Ajuste ou limpe os filtros para ver outros resultados."}
              icon={ReceiptText}
              title={!hasFilters ? "Nenhuma transação registrada" : "Nenhum resultado encontrado"}
            />
          ) : (
            // Old rows stay visible (dimmed) while a new filter loads.
            <div aria-busy={loading} className={`transaction-list${loading ? " is-refreshing" : ""}`}>
              {movements.map((movement) => (
                <MovementRow
                  key={movementKey(movement)}
                  movement={movement}
                  onToggleSelect={selecting ? toggleSelected : undefined}
                  selected={selected.has(movementKey(movement))}
                  onChangeCategory={(item) => { setModalError(""); setRecategorizing({ movement: item, categoryId: item.kind === "transaction" ? item.categoriaId : null }); }}
                  onDelete={(item) => void deleteMovement(item)}
                  onEdit={openEditor}
                  onUndoReconciliation={(item) => void undoReconciliation(item)}
                />
              ))}
            </div>
          )}
          {loaded && total > 0 ? (
            <nav aria-label="Paginação das movimentações" className="pagination-controls">
              <span>Página {page + 1} de {Math.max(1, Math.ceil(total / PAGE_SIZE))} · {total} {total === 1 ? "resultado" : "resultados"}</span>
              <div>
                <Button disabled={page === 0 || loading} onClick={() => setPage((current) => Math.max(0, current - 1))} size="sm" variant="secondary">Anterior</Button>
                <Button disabled={!hasMore || loading} onClick={() => setPage((current) => current + 1)} size="sm" variant="secondary">Próxima</Button>
              </div>
            </nav>
          ) : null}
        </Card>
      </div>

      <RecurrenceSection
        accounts={accounts}
        categories={categories}
        onChanged={() => void load()}
        onPrefillUsed={() => {
          setPrefill(null);
          const next = new URLSearchParams(searchParams);
          for (const key of ["recorrente", "descricao", "valor", "recorrencia_categoria", "tipo_recorrencia"]) next.delete(key);
          setSearchParams(next, { replace: true });
        }}
        prefill={prefill}
        refreshKey={recurrenceRefresh}
      />

      {recategorizing ? (
        <Modal error={modalError} onClose={() => setRecategorizing(null)} size="sm" title="Mudar categoria">
          <div className="form-grid">
            <p className="field-hint">Vale para <strong>{movementTitle(recategorizing.movement)}</strong> ({formatCurrency(recategorizing.movement.valor)}), vindo do banco. O restante do lançamento continua como o banco informou.</p>
            <label>Categoria
              <select autoFocus onChange={(event) => setRecategorizing({ ...recategorizing, categoryId: event.target.value ? Number(event.target.value) : null })} value={recategorizing.categoryId ?? ""}>
                <option value="">Usar a categoria do banco</option>
                {categories.map((category) => <option key={category.id} value={category.id}>{category.nome}</option>)}
              </select>
            </label>
            {canApplyToSimilar && similar ? (
              <label className="checkbox-field">
                <input checked={applyToSimilar} onChange={(event) => setApplyToSimilar(event.target.checked)} type="checkbox" />
                <span>Aplicar também {similar.quantidade === 2
                  ? <>ao outro {similar.tipo === "entrada" ? "recebimento" : "gasto"}</>
                  : <>aos outros <strong>{similar.quantidade - 1}</strong> {similar.tipo === "entrada" ? "recebimentos" : "gastos"}</>} de <strong>{similar.chave}</strong> e aos próximos extratos</span>
              </label>
            ) : null}
            <Button disabled={saving} onClick={() => void saveBankCategory()}>{saving ? "Salvando…" : "Salvar categoria"}</Button>
          </div>
        </Modal>
      ) : null}

      {editing ? (
        <Modal error={modalError} onClose={() => setEditing(null)} title={editing.kind === "transfer" ? "Editar transferência" : "Editar transação"}>
          <MovementForm accounts={accounts} categories={categories} initialValues={movementFormValues(editing)} key={`${editing.kind}-${editing.id}`} mode="edit" onCreateCategory={createCategory} onSubmit={updateMovement} saving={saving} />
        </Modal>
      ) : null}
      {confirmDialog}
    </div>
  );
}
