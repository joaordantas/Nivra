import { AlertTriangle, ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarRange, CheckCircle2, CircleDollarSign, CreditCard, Info, ListOrdered, Plus, ReceiptText, Repeat2, ScanSearch, TrendingDown } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { useAuth } from "../app/providers";
import { useLumiAvailability } from "../components/assistant/useLumiAvailability";
import { EvolutionChart } from "../components/finance/EvolutionChart";
import { CategoryBreakdown } from "../components/finance/CategoryBreakdown";
import { MOVEMENTS_CHANGED_EVENT } from "../utils/events";
import { MovementRow, movementKey, movementsFromPage } from "../components/finance/MovementRow";
import type { Movement } from "../components/finance/MovementRow";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { CountUpCurrency } from "../components/ui/CountUpCurrency";
import { EmptyState } from "../components/ui/EmptyState";
import { Feedback } from "../components/ui/Feedback";
import { PageHeader } from "../components/ui/PageHeader";
import { api } from "../services/api";
import type { Account, FinancialInsights, InsightSeverity, ProfitSummary } from "../types";
import { formatCurrency, formatDate, formatDateTime, formatMonth, getCurrentMonthRange, todayISO } from "../utils/formatters";
import { monthResult } from "../utils/monthResult.js";
import { usePageTitle } from "../hooks/usePageTitle";

const frequencyLabels = {
  weekly: "Semanal",
  fortnightly: "Quinzenal",
  monthly: "Mensal",
  approximately_monthly: "Aproximadamente mensal",
  annual: "Anual",
} as const;

const NEW_TRANSACTION_HREF = "/transactions?new=1#new-transaction";

function greetingFor(hour: number) {
  return hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
}

export function DashboardPage() {
  usePageTitle("Início");
  const { user } = useAuth();
  const lumi = useLumiAvailability();
  const period = useMemo(getCurrentMonthRange, []);
  const [profit, setProfit] = useState<ProfitSummary | null>(null);
  const [recent, setRecent] = useState<Movement[] | null>(null);
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [insights, setInsights] = useState<FinancialInsights | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!user) return;
    async function loadDashboard() {
      try {
        setLoading(true);
        setError("");
        setProfit(null);
        setRecent(null);
        setAccounts(null);
        setInsights(null);

        const [profitResult, recentResult, accountResult, insightResult] = await Promise.allSettled([
          api.getProfit(period.start, period.end),
          // Only the 5 rows shown, already dated up to today.
          api.getMovementPage({ endDate: todayISO(), limit: 5, offset: 0 }),
          api.getAccounts(),
          api.getInsights(period.start, period.monthEnd),
        ]);

        if (profitResult.status === "fulfilled") setProfit(profitResult.value);
        if (recentResult.status === "fulfilled") setRecent(movementsFromPage(recentResult.value.items));
        if (accountResult.status === "fulfilled") setAccounts(accountResult.value);
        if (insightResult.status === "fulfilled") setInsights(insightResult.value);

        if ([profitResult, recentResult, accountResult, insightResult].some((result) => result.status === "rejected")) {
          setError("Não foi possível carregar parte do seu resumo financeiro.");
        }
      } catch {
        setError("Não foi possível carregar seu resumo financeiro.");
      } finally {
        setLoading(false);
      }
    }

    void loadDashboard();
  }, [period.end, period.monthEnd, period.start, user, attempt]);

  // A quick add from the phone's "+" updates the summary behind the sheet.
  useEffect(() => {
    const refresh = () => setAttempt((current) => current + 1);
    window.addEventListener(MOVEMENTS_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(MOVEMENTS_CHANGED_EVENT, refresh);
  }, []);

  const firstName = user?.usuario.trim().split(/\s+/)[0] ?? "";
  const greeting = greetingFor(new Date().getHours());
  const totalBalance = accounts?.reduce((total, account) => total + account.saldo_atual, 0) ?? 0;
  const bankAccounts = accounts?.filter((account) => account.origem === "open_finance") ?? [];
  const bankSyncDates = bankAccounts
    .map((account) => account.ultima_sincronizacao_em)
    .filter((value): value is string => Boolean(value))
    .sort();
  const latestBankSync = bankSyncDates[bankSyncDates.length - 1];
  const result = profit ? monthResult(profit.lucro) : null;
  const insightIcon = (severity: InsightSeverity) => {
    if (severity === "danger" || severity === "warning") return <AlertTriangle aria-hidden="true" size={20} />;
    if (severity === "positive") return <CheckCircle2 aria-hidden="true" size={20} />;
    return <Info aria-hidden="true" size={20} />;
  };

  const balanceCaption = accounts === null
    ? "Não foi possível carregar este valor."
    : accounts.length === 0
      ? "Adicione uma conta e importe o extrato do seu banco em Contas."
      : `Somado entre ${accounts.length} ${accounts.length === 1 ? "conta" : "contas"}${bankAccounts.length ? ` · ${bankAccounts.length} ${bankAccounts.length === 1 ? "saldo bancário" : "saldos bancários"}${latestBankSync ? ` atualizados em ${formatDateTime(latestBankSync)}` : ""}` : ""}`;

  return (
    <div className="page-stack">
      <PageHeader
        action={<Button to={NEW_TRANSACTION_HREF}><Plus aria-hidden="true" size={18} />Nova transação</Button>}
        description="Veja o que importa nas suas finanças agora."
        eyebrow={period.label}
        title={firstName ? `${greeting}, ${firstName}` : greeting}
      />

      {error ? <Feedback onRetry={loading ? undefined : () => setAttempt((current) => current + 1)}>{error}</Feedback> : null}

      <Card className="balance-card">
        <div>
          <span className="card-label">Saldo registrado</span>
          {loading ? <span className="skeleton skeleton-value" /> : (accounts === null ? <strong>—</strong> : <CountUpCurrency value={totalBalance} />)}
          <small>{loading ? <span className="skeleton skeleton-line" /> : accounts === null ? "Não foi possível carregar este valor." : balanceCaption}</small>
        </div>
        <span className="balance-icon"><CircleDollarSign aria-hidden="true" size={26} /></span>
      </Card>

      <section aria-label="Resumo do mês" className="summary-grid">
        <Card className="summary-card">
          <span className="summary-icon income"><ArrowDownLeft aria-hidden="true" size={18} /></span>
          <span>Entradas</span>
          {loading ? <span className="skeleton skeleton-line" /> : <strong>{profit === null ? "—" : formatCurrency(profit.entrada)}</strong>}
        </Card>
        <Card className="summary-card">
          <span className="summary-icon expense"><ArrowUpRight aria-hidden="true" size={18} /></span>
          <span>Gastos</span>
          {loading ? <span className="skeleton skeleton-line" /> : <strong>{profit === null ? "—" : formatCurrency(profit.saida)}</strong>}
          {!loading && insights?.comparison.expense_change_percent !== null && insights?.comparison.expense_change_percent !== undefined ? (
            <small>{Math.abs(insights.comparison.expense_change_percent).toFixed(0)}% {insights.comparison.expense_change_percent >= 0 ? "acima" : "abaixo"} do período anterior</small>
          ) : null}
        </Card>
        <Card className={`summary-card${profit && profit.lucro < 0 ? " summary-card-deficit" : ""}`}>
          <span className={`summary-icon ${profit && profit.lucro < 0 ? "expense" : "savings"}`}>
            {profit && profit.lucro < 0 ? <TrendingDown aria-hidden="true" size={18} /> : <CircleDollarSign aria-hidden="true" size={18} />}
          </span>
          <span>{result?.label ?? "Resultado do mês"}</span>
          {loading ? <span className="skeleton skeleton-line" /> : <strong className={result?.tone}>{result?.value ?? "—"}</strong>}
          {!loading && profit && profit.lucro < 0 ? <small>Os gastos passaram as entradas neste mês.</small> : null}
        </Card>
      </section>

      <Card className="attention-card">
        <div className="card-heading">
          <div>
            <span className="section-kicker">Sua atenção</span>
            <h2>O que merece atenção</h2>
          </div>
        </div>
        {loading ? (
          <div className="attention-list" aria-label="Analisando suas finanças">
            {[1, 2].map((item) => <span className="skeleton skeleton-row" key={item} />)}
          </div>
        ) : insights === null ? (
          <p className="section-unavailable">Os alertas estão temporariamente indisponíveis. Seu resumo financeiro continua acima.</p>
        ) : insights.attention.length === 0 ? (
          <div className="insight-empty">
            <strong>Nada pedindo atenção agora</strong>
            <p>Quando um gasto, cartão ou orçamento sair do esperado, o aviso aparece aqui.</p>
          </div>
        ) : (
          <div className="attention-list">
            {insights.attention.map((item) => (
              <div className={`attention-item attention-${item.severity}`} key={item.code}>
                <span>{insightIcon(item.severity)}</span>
                <div>
                  <strong>{item.title}</strong>
                  <p>{item.description}</p>
                  <span className="attention-actions">
                    {item.action_path && item.action_label ? <Link className="attention-action" to={item.action_path}>{item.action_label}<ArrowRight aria-hidden="true" size={14} /></Link> : null}
                    {lumi.status === "enabled" ? (
                      <Link className="attention-action" to={`/lumi?pergunta=${encodeURIComponent(`Me explique: ${item.title}`)}`}>Perguntar à Lumi</Link>
                    ) : null}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="attention-note">
          Análises automáticas por regras claras.
          {lumi.status === "enabled" ? <> Quer entender melhor? <Link to="/lumi">Pergunte à Lumi</Link>.</> : null}
        </p>
      </Card>

      <section aria-label="Transações recentes e gastos por categoria" className="insight-detail-grid">
        <Card className="recent-card">
          <div className="card-heading card-heading-row">
            <div>
              <span className="section-kicker">Transações</span>
              <h2>Transações recentes</h2>
            </div>
            <Link className="text-link" to="/transactions">Ver todas <ArrowRight aria-hidden="true" size={16} /></Link>
          </div>

          {loading ? (
            <div className="transaction-list" aria-label="Carregando transações">
              {[1, 2, 3].map((item) => <span className="skeleton skeleton-row" key={item} />)}
            </div>
          ) : recent === null ? (
            <p className="section-unavailable">Não foi possível carregar as transações recentes.</p>
          ) : recent.length === 0 ? (
            <EmptyState
              action={(
                <div className="empty-state-actions">
                  <Button size="sm" to={NEW_TRANSACTION_HREF}><Plus aria-hidden="true" size={16} />Adicionar transação</Button>
                  <Button size="sm" to="/accounts" variant="secondary">Importar extrato</Button>
                </div>
              )}
              description="Adicione sua primeira transação ou importe o extrato do seu banco em Contas para começar a acompanhar suas finanças."
              icon={ReceiptText}
              title="Nenhuma transação ainda"
            />
          ) : (
            <div className="transaction-list">
              {recent.map((movement) => <MovementRow key={movementKey(movement)} movement={movement} />)}
            </div>
          )}
        </Card>
        <CategoryBreakdown insights={insights} loading={loading} />
      </section>

      <section aria-label="Projeção e maiores gastos" className="insight-detail-grid">
        <Card className="insight-overview-card">
          <div className="card-heading card-heading-row">
            <div>
              <span className="section-kicker">Projeção mensal</span>
              <h2>Como o mês deve terminar</h2>
            </div>
            <span className="insight-overview-icon"><CalendarRange aria-hidden="true" size={20} /></span>
          </div>
          {loading ? (
            <div aria-label="Calculando projeção" className="insight-overview-loading">
              <span className="skeleton skeleton-line" />
              <span className="skeleton skeleton-row" />
            </div>
          ) : insights === null ? (
            <p className="section-unavailable">A projeção está temporariamente indisponível.</p>
          ) : (
            <>
              <strong className={insights.monthly_projection.projected.savings < 0 ? "insight-main-value danger" : "insight-main-value"}>
                {formatCurrency(insights.monthly_projection.projected.savings)}
              </strong>
              <span className="insight-main-label">resultado projetado</span>
              <dl className="insight-breakdown">
                <div><dt>Resultado realizado</dt><dd>{formatCurrency(insights.monthly_projection.realized.savings)}</dd></div>
                <div><dt>Receitas futuras conhecidas</dt><dd className="amount-income">+ {formatCurrency(insights.monthly_projection.known_future.income)}</dd></div>
                <div><dt>Despesas futuras conhecidas</dt><dd className="amount-expense">− {formatCurrency(insights.monthly_projection.known_future.expenses)}</dd></div>
              </dl>
              <p className="insight-overview-note">Baseado apenas no que já está registrado.</p>
            </>
          )}
        </Card>
        <Card className="insight-detail-card">
          <div className="card-heading card-heading-row">
            <div>
              <span className="section-kicker">Maiores despesas</span>
              <h2>Onde saiu mais dinheiro</h2>
            </div>
            <span className="insight-overview-icon"><ListOrdered aria-hidden="true" size={20} /></span>
          </div>
          {loading ? (
            <div aria-label="Identificando maiores despesas" className="insight-overview-loading">
              {[1, 2, 3].map((item) => <span className="skeleton skeleton-row" key={item} />)}
            </div>
          ) : insights === null ? (
            <p className="section-unavailable">As maiores despesas estão temporariamente indisponíveis.</p>
          ) : insights.largest_expenses.length === 0 ? (
            <div className="insight-empty">
              <strong>Nenhuma despesa neste período</strong>
              <p>Quando houver gastos, os maiores aparecerão aqui automaticamente.</p>
            </div>
          ) : (
            <div className="largest-expense-list">
              {insights.largest_expenses.slice(0, 3).map((expense, index) => (
                <div className="largest-expense-row" key={`${expense.source}-${expense.id}`}>
                  <span className="largest-expense-rank">{index + 1}</span>
                  <span>
                    <strong>{expense.description}</strong>
                    <small>{expense.category} · {expense.percentage.toFixed(0)}% dos gastos</small>
                  </span>
                  <strong>{formatCurrency(expense.amount)}</strong>
                </div>
              ))}
              <Link className="text-link insight-overview-link" to="/transactions?tipo=saida&periodo=mes">Ver despesas do mês <ArrowRight aria-hidden="true" size={16} /></Link>
            </div>
          )}
        </Card>
      </section>

      <section aria-label="Evolução e recorrências" className="insight-detail-grid" id="recurrences">
        <EvolutionChart />

        <Card className="insight-detail-card">
          <div className="card-heading card-heading-row">
            <div>
              <span className="section-kicker">Recorrências</span>
              <h2>Despesas que costumam se repetir</h2>
            </div>
            <span className="insight-overview-icon"><Repeat2 aria-hidden="true" size={20} /></span>
          </div>
          {loading ? (
            <div aria-label="Identificando recorrências" className="insight-overview-loading">
              {[1, 2, 3].map((item) => <span className="skeleton skeleton-row" key={item} />)}
            </div>
          ) : insights === null ? (
            <p className="section-unavailable">As recorrências estão temporariamente indisponíveis.</p>
          ) : insights.recurring_expenses.length === 0 ? (
            <div className="insight-empty">
              <strong>Ainda não há padrões confiáveis</strong>
              <p>São necessárias pelo menos três ocorrências regulares para identificar uma recorrência.</p>
            </div>
          ) : (
            <div className="financial-pattern-list">
              {insights.recurring_expenses.slice(0, 3).map((recurrence) => (
                <div className="financial-pattern-row" key={recurrence.pattern_id}>
                  <span>
                    <strong>{recurrence.description}</strong>
                    <small>{frequencyLabels[recurrence.frequency]} · {recurrence.occurrence_count} ocorrências{recurrence.next_occurrence ? ` · próxima em ${formatDate(recurrence.next_occurrence)}` : ""}</small>
                  </span>
                  <span className="financial-pattern-amount">
                    <strong>{formatCurrency(recurrence.typical_amount)}</strong>
                    <small>{recurrence.confidence === "high" ? "Alta confiança" : "Provável"}</small>
                    {(recurrence.frequency === "monthly" || recurrence.frequency === "approximately_monthly") && !recurrence.sources.includes("card") ? (
                      <Link className="text-link pattern-action" to={`/transactions?recorrente=1&descricao=${encodeURIComponent(recurrence.description)}&valor=${recurrence.typical_amount}`}>Tornar recorrente</Link>
                    ) : null}
                  </span>
                </div>
              ))}
              <p className="insight-overview-note">Padrões calculados pelo histórico; datas futuras são estimativas.</p>
            </div>
          )}
        </Card>
      </section>

      <section aria-label="Cartões e gastos fora do padrão" className="insight-detail-grid">
        <Card className="insight-overview-card">
          <div className="card-heading card-heading-row">
            <div>
              <span className="section-kicker">Cartões</span>
              <h2>Limite comprometido</h2>
            </div>
            <span className="insight-overview-icon"><CreditCard aria-hidden="true" size={20} /></span>
          </div>
          {loading ? (
            <div aria-label="Calculando comprometimento dos cartões" className="insight-overview-loading">
              <span className="skeleton skeleton-line" />
              <span className="skeleton skeleton-row" />
            </div>
          ) : insights === null ? (
            <p className="section-unavailable">O comprometimento dos cartões está temporariamente indisponível.</p>
          ) : insights.card_commitment.active_cards === 0 ? (
            <div className="insight-empty">
              <strong>Nenhum cartão ativo</strong>
              <p>Adicione um cartão para acompanhar limite e faturas.</p>
              <Link className="text-link" to="/cards">Ir para cartões <ArrowRight aria-hidden="true" size={16} /></Link>
            </div>
          ) : (
            <>
              <strong className="insight-main-value">{formatCurrency(insights.card_commitment.total_committed)}</strong>
              <span className="insight-main-label">de {formatCurrency(insights.card_commitment.total_limit)}</span>
              <div
                aria-label={`${(insights.card_commitment.committed_percent ?? 0).toFixed(0)}% do limite comprometido`}
                aria-valuemax={100}
                aria-valuemin={0}
                aria-valuenow={Math.min(100, Math.max(0, insights.card_commitment.committed_percent ?? 0))}
                className="card-commitment-progress"
                role="progressbar"
              >
                <i style={{ width: `${Math.min(100, Math.max(0, insights.card_commitment.committed_percent ?? 0))}%` }} />
              </div>
              <div className="card-commitment-meta">
                <span>{insights.card_commitment.committed_percent?.toFixed(0) ?? "—"}% comprometido</span>
                <span>{formatCurrency(insights.card_commitment.total_available)} disponível</span>
              </div>
              <Link className="text-link insight-overview-link" to="/cards">Ver {insights.card_commitment.active_cards === 1 ? "cartão" : `${insights.card_commitment.active_cards} cartões`} <ArrowRight aria-hidden="true" size={16} /></Link>
            </>
          )}
        </Card>
        <Card className="insight-detail-card">
          <div className="card-heading card-heading-row">
            <div>
              <span className="section-kicker">Fora do padrão</span>
              <h2>Gastos que se destacaram</h2>
            </div>
            <span className="insight-overview-icon"><ScanSearch aria-hidden="true" size={20} /></span>
          </div>
          {loading ? (
            <div aria-label="Analisando gastos fora do padrão" className="insight-overview-loading">
              {[1, 2].map((item) => <span className="skeleton skeleton-row" key={item} />)}
            </div>
          ) : insights === null ? (
            <p className="section-unavailable">A análise de gastos está temporariamente indisponível.</p>
          ) : insights.unusual_expenses.length === 0 ? (
            <div className="insight-empty">
              <strong>Nenhum gasto relevante fora do padrão</strong>
              <p>A comparação usa somente o histórico anterior de cada transação.</p>
            </div>
          ) : (
            <div className="financial-pattern-list">
              {insights.unusual_expenses.slice(0, 3).map((expense) => (
                <div className="financial-pattern-row" key={`${expense.source}-${expense.id}`}>
                  <span>
                    <strong>{expense.description}</strong>
                    <small>{expense.reason}</small>
                  </span>
                  <span className="financial-pattern-amount">
                    <strong>{formatCurrency(expense.amount)}</strong>
                    <small>{expense.category}</small>
                  </span>
                </div>
              ))}
              <Link className="text-link insight-overview-link" to="/transactions?tipo=saida&periodo=mes">Ver despesas do mês <ArrowRight aria-hidden="true" size={16} /></Link>
            </div>
          )}
        </Card>
      </section>
    </div>
  );
}
