import { Pause, Pencil, Play, Plus, Repeat2, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import { api } from "../../services/api";
import type { Account, Category, Recurrence, RecurrencePayload } from "../../types";
import { formatCurrency, formatDate, todayISO } from "../../utils/formatters";
import { normalizeAmount } from "../../utils/movementFilters.js";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { useConfirm } from "../ui/ConfirmDialog";
import { EmptyState } from "../ui/EmptyState";
import { Feedback } from "../ui/Feedback";
import { IconButton } from "../ui/IconButton";
import { Modal } from "../ui/Modal";
import { scrollBehavior } from "../../utils/motion";

export interface RecurrenceDraft {
  tipo: "entrada" | "saida";
  valor: string;
  descricao: string;
  categoriaId: number | null;
  contaId: number | null;
  dataInicio: string;
  diaDoMes: number;
  dataFim: string;
}

export function emptyRecurrenceDraft(accounts: Account[], overrides: Partial<RecurrenceDraft> = {}): RecurrenceDraft {
  const today = todayISO();
  const account = accounts.find((item) => item.principal) ?? accounts[0];
  return {
    tipo: "saida",
    valor: "",
    descricao: "",
    categoriaId: null,
    contaId: account?.id ?? null,
    dataInicio: today,
    diaDoMes: Number(today.slice(8, 10)),
    dataFim: "",
    ...overrides,
  };
}

function draftFrom(recurrence: Recurrence): RecurrenceDraft {
  return {
    tipo: recurrence.tipo,
    valor: recurrence.valor.toFixed(2).replace(".", ","),
    descricao: recurrence.descricao,
    categoriaId: recurrence.categoria_id,
    contaId: recurrence.conta_id,
    dataInicio: recurrence.data_inicio,
    diaDoMes: recurrence.dia_do_mes,
    dataFim: recurrence.data_fim ?? "",
  };
}

function payloadFrom(draft: RecurrenceDraft): RecurrencePayload {
  return {
    tipo: draft.tipo,
    valor: normalizeAmount(draft.valor),
    categoria_id: draft.categoriaId,
    conta_id: Number(draft.contaId),
    descricao: draft.descricao.trim(),
    dia_do_mes: draft.diaDoMes,
    data_fim: draft.dataFim || null,
  };
}

interface RecurrenceSectionProps {
  accounts: Account[];
  categories: Category[];
  /** Opens the form pre-filled (e.g. "Transformar em recorrente" on the Dashboard). */
  prefill?: Partial<RecurrenceDraft> | null;
  onPrefillUsed?: () => void;
  /** Called after any change, so the history shows the new occurrences. */
  onChanged: () => void;
  /** Bump to reload the list (e.g. after "Repetir todo mês" in the main form). */
  refreshKey?: number;
}

export function RecurrenceSection({ accounts, categories, onChanged, onPrefillUsed, prefill, refreshKey = 0 }: RecurrenceSectionProps) {
  const { confirm, confirmDialog } = useConfirm();
  const [items, setItems] = useState<Recurrence[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [editing, setEditing] = useState<{ id: number | null; draft: RecurrenceDraft } | null>(null);
  const [modalError, setModalError] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  async function load() {
    try {
      setLoading(true);
      setItems(await api.getRecurrences());
      setError("");
      setLoadFailed(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar as recorrências.");
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [refreshKey]);

  useEffect(() => {
    if (!prefill || accounts.length === 0) return;
    setModalError("");
    setEditing({ id: null, draft: emptyRecurrenceDraft(accounts, prefill) });
    onPrefillUsed?.();
    window.requestAnimationFrame(() => document.getElementById("recurrences")?.scrollIntoView({ behavior: scrollBehavior(), block: "start" }));
  }, [prefill, accounts.length]);

  function update<K extends keyof RecurrenceDraft>(field: K, value: RecurrenceDraft[K]) {
    setEditing((current) => (current ? { ...current, draft: { ...current.draft, [field]: value } } : current));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    try {
      setSaving(true);
      setModalError("");
      const payload = payloadFrom(editing.draft);
      if (editing.id === null) await api.createRecurrence({ ...payload, data_inicio: editing.draft.dataInicio });
      else await api.updateRecurrence(editing.id, payload);
      setEditing(null);
      await load();
      onChanged();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Não foi possível salvar a recorrência.");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(recurrence: Recurrence) {
    if (recurrence.ativa) {
      const ok = await confirm({
        title: "Pausar recorrência",
        message: <>Pausar <strong>{recurrence.descricao}</strong>? As próximas vezes que ainda não aconteceram serão removidas; as passadas continuam no histórico.</>,
        confirmLabel: "Pausar",
      });
      if (!ok) return;
    }
    try {
      setBusyId(recurrence.id);
      await api.setRecurrenceActive(recurrence.id, !recurrence.ativa);
      await load();
      onChanged();
    } catch (err) {
      setLoadFailed(false);
      setError(err instanceof Error ? err.message : "Não foi possível alterar a recorrência.");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(recurrence: Recurrence) {
    const ok = await confirm({
      title: "Excluir recorrência",
      message: <>Excluir <strong>{recurrence.descricao}</strong>? As próximas vezes serão removidas. As {recurrence.ocorrencias_registradas} já registradas continuam no histórico como transações comuns.</>,
      confirmLabel: "Excluir",
    });
    if (!ok) return;
    try {
      setBusyId(recurrence.id);
      await api.deleteRecurrence(recurrence.id);
      await load();
      onChanged();
    } catch (err) {
      setLoadFailed(false);
      setError(err instanceof Error ? err.message : "Não foi possível excluir a recorrência.");
    } finally {
      setBusyId(null);
    }
  }

  const draft = editing?.draft;
  const canSave = Boolean(draft && Number(normalizeAmount(draft.valor)) > 0 && draft.descricao.trim() && draft.contaId && draft.diaDoMes >= 1 && draft.diaDoMes <= 31);

  return (
    <Card as="section" className="recurrence-card" id="recurrences">
      <div className="card-heading card-heading-row">
        <div><span className="section-kicker">Recorrentes</span><h2>Contas e receitas fixas</h2></div>
        <Button disabled={accounts.length === 0} onClick={() => { setModalError(""); setEditing({ id: null, draft: emptyRecurrenceDraft(accounts) }); }} size="sm" variant="secondary"><Plus aria-hidden="true" size={16} />Nova recorrência</Button>
      </div>
      {error ? <Feedback onDismiss={loadFailed ? undefined : () => setError("")} onRetry={loadFailed ? () => void load() : undefined}>{error}</Feedback> : null}
      {loading && items.length === 0 ? (
        <div className="transaction-list">{[1, 2].map((item) => <span className="skeleton skeleton-row" key={item} />)}</div>
      ) : loadFailed && items.length === 0 ? null : items.length === 0 ? (
        <EmptyState
          description="Aluguel, assinaturas, salário: cadastre uma vez e a Nivra registra todo mês. As próximas só contam no saldo quando a data chegar."
          icon={Repeat2}
          title="Nenhuma recorrência"
        />
      ) : (
        <ul className="recurrence-list">
          {items.map((recurrence) => (
            <li className={recurrence.ativa ? "" : "is-paused"} key={recurrence.id}>
              <span className="recurrence-info">
                <strong>{recurrence.descricao}</strong>
                <small>
                  Todo dia {recurrence.dia_do_mes} · {recurrence.categoria} · {recurrence.conta}
                  {recurrence.ativa && recurrence.proxima_data ? ` · próxima em ${formatDate(recurrence.proxima_data)}` : ""}
                  {!recurrence.ativa ? " · pausada" : recurrence.encerrada ? " · encerrada" : ""}
                </small>
              </span>
              <strong className={recurrence.tipo === "entrada" ? "amount-income" : "amount-expense"}>{recurrence.tipo === "entrada" ? "+" : "−"} {formatCurrency(recurrence.valor)}</strong>
              <span className="movement-actions">
                <IconButton disabled={busyId === recurrence.id} icon={Pencil} label={`Editar ${recurrence.descricao}`} onClick={() => { setModalError(""); setEditing({ id: recurrence.id, draft: draftFrom(recurrence) }); }} size={15} />
                <IconButton disabled={busyId === recurrence.id} icon={recurrence.ativa ? Pause : Play} label={`${recurrence.ativa ? "Pausar" : "Retomar"} ${recurrence.descricao}`} onClick={() => void toggle(recurrence)} size={15} />
                <IconButton disabled={busyId === recurrence.id} icon={Trash2} label={`Excluir ${recurrence.descricao}`} onClick={() => void remove(recurrence)} size={15} tone="danger" />
              </span>
            </li>
          ))}
        </ul>
      )}

      {editing && draft ? (
        <Modal error={modalError} onClose={() => setEditing(null)} title={editing.id === null ? "Nova recorrência" : "Editar recorrência"}>
          <form className="form-grid" onSubmit={save}>
            <div aria-label="Tipo" className="segmented-control" role="group">
              <button aria-pressed={draft.tipo === "saida"} className={draft.tipo === "saida" ? "is-active" : ""} onClick={() => update("tipo", "saida")} type="button">Despesa</button>
              <button aria-pressed={draft.tipo === "entrada"} className={draft.tipo === "entrada" ? "is-active" : ""} onClick={() => update("tipo", "entrada")} type="button">Receita</button>
            </div>
            <label className="amount-field"><span>Valor</span><div><span>R$</span><input inputMode="decimal" onChange={(event) => update("valor", event.target.value.replace(/[^\d.,]/g, ""))} placeholder="0,00" required value={draft.valor} /></div></label>
            <label>Descrição<input maxLength={120} onChange={(event) => update("descricao", event.target.value)} placeholder="Ex.: Aluguel, Streaming, Salário" required value={draft.descricao} /></label>
            <label>Categoria
              <select onChange={(event) => update("categoriaId", event.target.value ? Number(event.target.value) : null)} value={draft.categoriaId ?? ""}>
                <option value="">Sem categoria</option>
                {categories.map((category) => <option key={category.id} value={category.id}>{category.nome}</option>)}
              </select>
            </label>
            <label>Conta
              <select onChange={(event) => update("contaId", Number(event.target.value))} required value={draft.contaId ?? ""}>
                {accounts.map((account) => <option key={account.id} value={account.id}>{account.nome}</option>)}
              </select>
            </label>
            <div className="recurrence-dates">
              <label>Dia do mês<input inputMode="numeric" max={31} min={1} onChange={(event) => update("diaDoMes", Number(event.target.value))} required type="number" value={draft.diaDoMes} /></label>
              {editing.id === null ? (
                <label>Começa em<input onChange={(event) => { update("dataInicio", event.target.value); if (event.target.value) update("diaDoMes", Number(event.target.value.slice(8, 10))); }} required type="date" value={draft.dataInicio} /></label>
              ) : null}
              <label>Termina em <span className="field-optional">(opcional)</span><input min={draft.dataInicio} onChange={(event) => update("dataFim", event.target.value)} type="date" value={draft.dataFim} /></label>
            </div>
            <small className="field-hint">
              {draft.diaDoMes > 28 ? "Em meses mais curtos, cai no último dia. " : ""}
              {editing.id === null
                ? "A Nivra registra as próximas até o fim do mês que vem; elas só contam no saldo quando a data chegar."
                : "As mudanças valem para as próximas vezes; as já registradas e as que você editou à mão ficam como estão."}
            </small>
            <Button disabled={saving || !canSave} type="submit">{saving ? "Salvando…" : editing.id === null ? "Criar recorrência" : "Salvar alterações"}</Button>
          </form>
        </Modal>
      ) : null}
      {confirmDialog}
    </Card>
  );
}
