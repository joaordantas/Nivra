import { ArrowLeft, Bot, BookmarkPlus, History, Plus, RefreshCw, ShieldCheck, Sparkles, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { LumiComposer } from "../components/assistant/LumiComposer";
import { LumiMessage, type LumiConversationMessage } from "../components/assistant/LumiMessage";
import { DEFAULT_SUGGESTIONS, buildLumiSuggestions } from "../components/assistant/lumiSuggestions.js";
import { Button } from "../components/ui/Button";
import { useConfirm } from "../components/ui/ConfirmDialog";
import { Feedback } from "../components/ui/Feedback";
import { IconButton } from "../components/ui/IconButton";
import { PageHeader } from "../components/ui/PageHeader";
import { ApiError, api } from "../services/api";
import type { LumiActionConfirmationResponse, LumiActionProposal, LumiConversation, LumiConversationSummary, LumiHistoryMessage, LumiMemory } from "../types";
import { getCurrentMonthRange } from "../utils/formatters";
import { scrollBehavior } from "../utils/motion";

const MAX_MESSAGE_LENGTH = 2_000;
const MAX_HISTORY_MESSAGES = 6;
const MAX_HISTORY_TOTAL_CHARS = 12_000;
const MEMORY_CATEGORIES: Array<{ value: LumiMemory["category"]; label: string }> = [
  { value: "preference", label: "Preferência" },
  { value: "goal", label: "Objetivo" },
  { value: "personal_context", label: "Contexto pessoal" },
];

interface LumiRequestError {
  message: string;
  retryable: boolean;
  failedMessage: string;
}

let messageSequence = 0;

function newMessage(role: LumiConversationMessage["role"], content: string, proposal?: LumiActionProposal, quickActions?: string[]): LumiConversationMessage {
  messageSequence += 1;
  return { id: `${role}-${messageSequence}`, role, content, proposal, quickActions };
}

/** Messages of a saved conversation, with cards (read-only) and unanswered questions. */
function restoredMessages(conversation: LumiConversation): LumiConversationMessage[] {
  return conversation.messages.map((message) => {
    const restored = newMessage(message.role, message.content);
    if (message.role === "user" && message.status === "failed") restored.failed = true;
    if (message.role === "assistant" && message.proposal) {
      const { status, expires_at: _expiresAt, ...card } = message.proposal;
      restored.proposal = { ...card, type: "action_proposal", tools_used: [], confirmation: null };
      restored.storedStatus = status;
    }
    return restored;
  });
}

function contextualActions(prompt: string, toolsUsed: string[]): string[] {
  const normalized = prompt.toLocaleLowerCase("pt-BR");
  if (normalized.includes("cartão") || normalized.includes("fatura")) return ["Como estão meus cartões?", "Quais faturas vencem primeiro?"];
  if (normalized.includes("categoria") || normalized.includes("alimentação") || normalized.includes("gasto")) return ["Ver maiores gastos", "Comparar com o mês passado", "Ver transações deste mês"];
  if (normalized.includes("projeção") || normalized.includes("mês")) return ["Comparar com o mês passado", "Mostrar movimentações fora do padrão"];
  if (toolsUsed.length > 0) return ["Detalhar este resultado", "Ver este mês"];
  return [];
}

function buildEphemeralHistory(messages: LumiConversationMessage[]): LumiHistoryMessage[] {
  const completeTurns: LumiHistoryMessage[][] = [];
  for (let index = 0; index < messages.length - 1; index += 1) {
    const userMessage = messages[index];
    const assistantMessage = messages[index + 1];
    if (userMessage.role === "user" && assistantMessage.role === "assistant") {
      completeTurns.push([
        { role: "user", content: userMessage.content },
        { role: "assistant", content: assistantMessage.content },
      ]);
      index += 1;
    }
  }

  const selected: LumiHistoryMessage[] = [];
  let totalChars = 0;
  for (let index = completeTurns.length - 1; index >= 0; index -= 1) {
    const turn = completeTurns[index];
    const turnChars = turn.reduce((total, item) => total + item.content.length, 0);
    if (selected.length + turn.length > MAX_HISTORY_MESSAGES) break;
    if (totalChars + turnChars > MAX_HISTORY_TOTAL_CHARS) break;
    selected.unshift(...turn);
    totalChars += turnChars;
  }
  return selected;
}

function friendlyError(error: unknown, failedMessage: string): LumiRequestError & { retryAfter: number } {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return { message: "Sua sessão expirou. Entre novamente para conversar com a Lumi.", retryable: false, failedMessage, retryAfter: 0 };
    }
    if (error.status === 403) {
      return { message: "Não foi possível validar a segurança desta solicitação. Atualize a página e tente novamente.", retryable: false, failedMessage, retryAfter: 0 };
    }
    if (error.status === 429) {
      return {
        message: "Você atingiu o limite temporário da Lumi. Aguarde um pouco antes de enviar outra pergunta.",
        retryable: true,
        failedMessage,
        retryAfter: error.retryAfterSeconds ?? 60,
      };
    }
    if (error.status === 409 || error.status === 410) {
      return { message: "Esta proposta mudou, expirou ou já foi usada. Crie uma nova proposta para continuar.", retryable: false, failedMessage, retryAfter: 0 };
    }
    if (error.status === 503) {
      return { message: "A Lumi está temporariamente indisponível. Você pode tentar esta pergunta novamente em instantes.", retryable: true, failedMessage, retryAfter: 0 };
    }
    if (error.status === 504) {
      return { message: "A análise demorou mais que o esperado. Tente novamente quando quiser.", retryable: true, failedMessage, retryAfter: 0 };
    }
    if (error.status >= 500) {
      return { message: "A Lumi encontrou uma indisponibilidade temporária. Tente novamente em instantes.", retryable: true, failedMessage, retryAfter: 0 };
    }
    return { message: "Não foi possível concluir esta pergunta. Revise a mensagem e tente novamente.", retryable: false, failedMessage, retryAfter: 0 };
  }

  return {
    message: "Não foi possível conectar à Lumi. Verifique sua conexão e tente novamente.",
    retryable: true,
    failedMessage,
    retryAfter: 0,
  };
}

export function LumiPage() {
  const [messages, setMessages] = useState<LumiConversationMessage[]>([]);
  /** Phones only: the list of conversations and memories, over the chat. */
  const [historyOpen, setHistoryOpen] = useState(false);
  const shellRef = useRef<HTMLElement>(null);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [requestError, setRequestError] = useState<LumiRequestError | null>(null);
  const [rateLimitSeconds, setRateLimitSeconds] = useState(0);
  const [actionsEnabled, setActionsEnabled] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<LumiConversationSummary[]>([]);
  const [memories, setMemories] = useState<Array<{ id: string; category: string; content: string }>>([]);
  const [isLoadingConversation, setIsLoadingConversation] = useState(false);
  const [sidebarState, setSidebarState] = useState<"loading" | "ready" | "error">("loading");
  const [sidebarError, setSidebarError] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>(DEFAULT_SUGGESTIONS);
  const [memoryDraft, setMemoryDraft] = useState<{ category: LumiMemory["category"]; content: string } | null>(null);
  const [savingMemory, setSavingMemory] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const { confirm, confirmDialog } = useConfirm();
  const abortControllerRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);
  const nearBottomRef = useRef(true);
  const sendingRef = useRef(false);

  async function loadSidebar() {
    setSidebarState("loading");
    setSidebarError("");
    try {
      const [conversationData, memoryData] = await Promise.all([api.listLumiConversations(), api.listLumiMemories()]);
      if (!mountedRef.current) return;
      setConversations(conversationData);
      setMemories(memoryData);
      setSidebarState("ready");
    } catch {
      if (mountedRef.current) setSidebarState("error");
    }
  }

  useEffect(() => { void loadSidebar(); }, []);

  // On phones the chat covers the screen. Follow the visible area, so the
  // keyboard never hides the text field (iOS does not resize fixed elements).
  useEffect(() => {
    const viewport = window.visualViewport;
    const page = shellRef.current?.parentElement;
    document.body.classList.add("lumi-open");
    function fit() {
      if (!viewport || !page) return;
      page.style.setProperty("--lumi-height", `${viewport.height}px`);
      page.style.setProperty("--lumi-top", `${viewport.offsetTop}px`);
    }
    fit();
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    return () => {
      document.body.classList.remove("lumi-open");
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
    };
  }, []);

  // Questions built from this month's data (attention items, unusual expenses...).
  useEffect(() => {
    const month = getCurrentMonthRange();
    api.getInsights(month.start, month.end)
      .then((insights) => { if (mountedRef.current) setSuggestions(buildLumiSuggestions(insights)); })
      .catch(() => undefined);
  }, []);

  // "Perguntar à Lumi" links pre-fill the question; the user still decides to send it.
  useEffect(() => {
    const question = searchParams.get("pergunta");
    if (!question) return;
    setInput(question.slice(0, MAX_MESSAGE_LENGTH));
    const next = new URLSearchParams(searchParams);
    next.delete("pergunta");
    setSearchParams(next, { replace: true });
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  useEffect(() => {
    // Re-arm on (re)mount: React StrictMode runs this cleanup once in dev.
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (rateLimitSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setRateLimitSeconds((current) => Math.max(0, current - 1));
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [rateLimitSeconds > 0]);

  useEffect(() => {
    if (!nearBottomRef.current) return;
    const container = messagesRef.current;
    if (container) container.scrollTo({ top: container.scrollHeight, behavior: scrollBehavior() });
  }, [messages, isSending, requestError]);

  function handleMessagesScroll() {
    const container = messagesRef.current;
    if (!container) return;
    nearBottomRef.current = container.scrollHeight - container.scrollTop - container.clientHeight < 96;
  }

  async function sendMessage(rawMessage: string, appendUserMessage = true) {
    const message = rawMessage.trim();
    if (!message || message.length > MAX_MESSAGE_LENGTH || sendingRef.current || rateLimitSeconds > 0) return;

    sendingRef.current = true;
    nearBottomRef.current = true;
    if (appendUserMessage) {
      setMessages((current) => [...current, newMessage("user", message)]);
      setInput("");
      if (inputRef.current) inputRef.current.style.height = "auto";
    }
    setRequestError(null);
    setIsSending(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const history = buildEphemeralHistory(messages);
      let activeConversationId = conversationId;
      if (!activeConversationId) {
        const created = await api.createLumiConversation(message);
        activeConversationId = created.id;
        setConversationId(created.id);
        setConversations((current) => [created, ...current]);
      }
      const response = await api.sendLumiMessage(message, history, controller.signal, activeConversationId);
      if (!mountedRef.current) return;
      if (response.type === "action_proposal" && response.execution_enabled) setActionsEnabled(true);
      setMessages((current) => [...current, newMessage(
        "assistant",
        response.message,
        response.type === "action_proposal" ? response : undefined,
        response.type === "message" ? contextualActions(message, response.tools_used).slice(0, 3) : undefined,
      )]);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (!mountedRef.current) return;
      const handled = friendlyError(error, message);
      setRequestError(handled);
      if (handled.retryable) {
        // Mark the unanswered question, so it can be retried from the conversation.
        setMessages((current) => {
          const last = [...current].reverse().find((item) => item.role === "user" && item.content === message);
          return last ? current.map((item) => (item.id === last.id ? { ...item, failed: true } : item)) : current;
        });
      }
      setRateLimitSeconds(handled.retryAfter);
    } finally {
      if (abortControllerRef.current === controller) abortControllerRef.current = null;
      if (!mountedRef.current) return;
      sendingRef.current = false;
      setIsSending(false);
      window.requestAnimationFrame(() => inputRef.current?.focus());
    }
  }

  function submitCurrentMessage() {
    void sendMessage(input);
  }

  async function startNewConversation() {
    if (isSending) return;
    setSidebarError("");
    setHistoryOpen(false);
    try {
      const created = await api.createLumiConversation();
      setConversationId(created.id);
      setConversations((current) => [created, ...current]);
      setMessages([]);
      setRequestError(null);
    } catch {
      setSidebarError("Não foi possível iniciar uma nova conversa. Tente novamente.");
    }
  }

  async function openConversation(item: LumiConversationSummary) {
    if (isSending) return;
    setHistoryOpen(false);
    setIsLoadingConversation(true);
    try {
      const conversation = await api.getLumiConversation(item.id);
      setConversationId(item.id);
      setMessages(restoredMessages(conversation));
      setRequestError(null);
    } catch (error) {
      setRequestError(friendlyError(error, ""));
    } finally {
      setIsLoadingConversation(false);
    }
  }

  async function removeConversation(item: LumiConversationSummary) {
    const ok = await confirm({
      title: "Excluir conversa",
      message: <>Excluir a conversa <strong>{item.title}</strong>? As memórias da Lumi serão mantidas.</>,
      confirmLabel: "Excluir",
    });
    if (!ok) return;
    setSidebarError("");
    try {
      await api.deleteLumiConversation(item.id);
      setConversations((current) => current.filter((conversation) => conversation.id !== item.id));
      if (conversationId === item.id) {
        setConversationId(null);
        setMessages([]);
      }
    } catch {
      setSidebarError("Não foi possível excluir a conversa. Tente novamente.");
    }
  }

  async function removeMemory(memory: { id: string; content: string }) {
    const ok = await confirm({
      title: "Excluir memória",
      message: <>A Lumi vai esquecer: <strong>{memory.content}</strong></>,
      confirmLabel: "Excluir",
    });
    if (!ok) return;
    setSidebarError("");
    try {
      await api.deleteLumiMemory(memory.id);
      setMemories((current) => current.filter((item) => item.id !== memory.id));
    } catch {
      setSidebarError("Não foi possível excluir a memória. Tente novamente.");
    }
  }

  function retryFailedMessage() {
    if (!requestError || !requestError.retryable || rateLimitSeconds > 0) return;
    setMessages((current) => current.map((item) => (item.failed && item.content === requestError.failedMessage ? { ...item, failed: false } : item)));
    void sendMessage(requestError.failedMessage, false);
  }

  function retryMessage(message: LumiConversationMessage) {
    if (isSending || rateLimitSeconds > 0) return;
    setMessages((current) => current.map((item) => (item.id === message.id ? { ...item, failed: false } : item)));
    void sendMessage(message.content, false);
  }

  async function saveMemory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!memoryDraft?.content.trim()) return;
    setSavingMemory(true);
    setSidebarError("");
    try {
      const saved = await api.createLumiMemory(memoryDraft.category, memoryDraft.content.trim());
      setMemories((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
      setMemoryDraft(null);
    } catch (error) {
      setSidebarError(error instanceof Error ? error.message : "Não foi possível salvar a memória.");
    } finally {
      setSavingMemory(false);
    }
  }

  async function clearAllHistory() {
    const ok = await confirm({
      title: "Apagar todas as conversas",
      message: <>Apagar as <strong>{conversations.length}</strong> conversas com a Lumi? As memórias continuam salvas. Isso não pode ser desfeito.</>,
      confirmLabel: "Apagar conversas",
    });
    if (!ok) return;
    setSidebarError("");
    try {
      await api.clearLumiHistory();
      setConversations([]);
      setConversationId(null);
      setMessages([]);
    } catch {
      setSidebarError("Não foi possível apagar as conversas. Tente novamente.");
    }
  }

  async function clearAllMemories() {
    const ok = await confirm({
      title: "Apagar todas as memórias",
      message: <>A Lumi vai esquecer as <strong>{memories.length}</strong> memórias salvas. Isso não pode ser desfeito.</>,
      confirmLabel: "Apagar memórias",
    });
    if (!ok) return;
    setSidebarError("");
    try {
      await api.clearLumiMemories();
      setMemories([]);
    } catch {
      setSidebarError("Não foi possível apagar as memórias. Tente novamente.");
    }
  }

  function applyConfirmation(messageId: string, result: LumiActionConfirmationResponse) {
    setMessages((current) => current.map((message) => {
      if (message.id !== messageId || !message.proposal?.confirmation) return message;
      return {
        ...message,
        content: result.message,
        pendingAction: null,
        proposal: {
          ...message.proposal,
          confirmation: { ...message.proposal.confirmation, status: result.status, expires_at: result.expires_at },
        },
      };
    }));
  }

  async function handleProposalOperation(messageId: string, confirmationId: string, operation: "confirm" | "cancel") {
    setMessages((current) => current.map((message) => message.id === messageId ? { ...message, pendingAction: operation } : message));
    try {
      const result = operation === "confirm"
        ? await api.confirmLumiAction(confirmationId)
        : await api.cancelLumiAction(confirmationId);
      if (mountedRef.current) {
        applyConfirmation(messageId, result);
      }
    } catch (error) {
      if (!mountedRef.current) return;
      setMessages((current) => current.map((message) => message.id === messageId ? { ...message, pendingAction: null } : message));
      setRequestError(friendlyError(error, ""));
    }
  }

  return (
    <div className="lumi-page">
      <PageHeader
        action={<span className="lumi-read-only-badge"><ShieldCheck aria-hidden="true" size={15} />{actionsEnabled ? "Lumi · ações com confirmação" : "Lumi · consultas"}</span>}
        description="Converse sobre suas finanças com dados atuais da Nivra. Ações disponíveis sempre exigem sua confirmação explícita."
        eyebrow="Assistente financeira"
        title="Lumi"
      />

      <section className="lumi-shell" aria-label="Conversa com a Lumi" ref={shellRef}>
        <div className="lumi-mobile-bar">
          <Link aria-label="Voltar para o início" className="icon-button" to="/dashboard"><ArrowLeft aria-hidden="true" size={18} /></Link>
          <span>
            <strong>Lumi</strong>
            <small>{actionsEnabled ? "Ações com confirmação" : "Consultas sobre suas finanças"}</small>
          </span>
          <IconButton aria-expanded={historyOpen} icon={History} label="Conversas e memórias" onClick={() => setHistoryOpen(true)} size={18} />
          <IconButton disabled={isSending} icon={Plus} label="Nova conversa" onClick={() => void startNewConversation()} size={18} />
        </div>
        <aside className={`lumi-conversations${historyOpen ? " is-open" : ""}`} aria-label="Conversas recentes">
          <div className="lumi-history-heading">
            <strong>Conversas e memórias</strong>
            <IconButton icon={X} label="Fechar e voltar ao chat" onClick={() => setHistoryOpen(false)} size={18} />
          </div>
          <div className="lumi-conversations-heading">
            <strong>Conversas</strong>
            <IconButton disabled={isSending} icon={Plus} label="Nova conversa" onClick={() => void startNewConversation()} size={16} />
          </div>
          {sidebarError ? <Feedback onDismiss={() => setSidebarError("")}>{sidebarError}</Feedback> : null}
          {sidebarState === "loading" ? (
            <div aria-label="Carregando conversas" className="lumi-sidebar-loading">{[1, 2, 3].map((item) => <span className="skeleton skeleton-row" key={item} />)}</div>
          ) : sidebarState === "error" ? (
            <Feedback onRetry={() => void loadSidebar()}>Não foi possível carregar suas conversas.</Feedback>
          ) : conversations.length === 0 ? (
            <p className="lumi-sidebar-empty">Nenhuma conversa ainda. Faça uma pergunta para começar.</p>
          ) : null}
          {conversations.map((conversation) => (
            <div className={`lumi-conversation-row${conversation.id === conversationId ? " is-active" : ""}`} key={conversation.id}>
              <button aria-current={conversation.id === conversationId ? "true" : undefined} onClick={() => void openConversation(conversation)} type="button">{conversation.title}</button>
              <IconButton icon={Trash2} label={`Excluir conversa ${conversation.title}`} onClick={() => void removeConversation(conversation)} size={14} tone="danger" />
            </div>
          ))}
          {conversations.length > 1 ? (
            <button className="text-button lumi-clear-all" onClick={() => void clearAllHistory()} type="button">Apagar todas as conversas</button>
          ) : null}
          <div className="lumi-memories-panel">
            <div className="lumi-conversations-heading">
              <strong>Memórias salvas</strong>
              <IconButton icon={BookmarkPlus} label="Salvar uma memória" onClick={() => setMemoryDraft((current) => (current ? null : { category: "preference", content: "" }))} size={16} />
            </div>
            {memoryDraft ? (
              <form className="lumi-memory-form" onSubmit={saveMemory}>
                <select aria-label="Tipo de memória" onChange={(event) => setMemoryDraft({ ...memoryDraft, category: event.target.value as LumiMemory["category"] })} value={memoryDraft.category}>
                  {MEMORY_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
                <textarea aria-label="O que a Lumi deve lembrar" autoFocus maxLength={600} onChange={(event) => setMemoryDraft({ ...memoryDraft, content: event.target.value })} placeholder="Ex.: Prefiro respostas curtas. Estou juntando para uma viagem em julho." rows={3} value={memoryDraft.content} />
                <div>
                  <Button disabled={savingMemory || !memoryDraft.content.trim()} size="sm" type="submit">{savingMemory ? "Salvando…" : "Salvar"}</Button>
                  <Button onClick={() => setMemoryDraft(null)} size="sm" variant="secondary">Cancelar</Button>
                </div>
                <small className="field-hint">Nunca salve senhas ou dados bancários. Você pode apagar a qualquer momento.</small>
              </form>
            ) : memories.length === 0 && sidebarState === "ready" ? (
              <p className="lumi-sidebar-empty">Nenhuma memória. Use + para a Lumi lembrar preferências e objetivos.</p>
            ) : null}
            {memories.map((memory) => (
              <div className="lumi-memory-row" key={memory.id}>
                <span title={memory.content}>{memory.content}</span>
                <IconButton icon={Trash2} label={`Excluir memória: ${memory.content}`} onClick={() => void removeMemory(memory)} size={14} tone="danger" />
              </div>
            ))}
            {memories.length > 1 ? (
              <button className="text-button lumi-clear-all" onClick={() => void clearAllMemories()} type="button">Apagar todas as memórias</button>
            ) : null}
          </div>
        </aside>
        <div
          aria-live="polite"
          aria-relevant="additions text"
          className="lumi-messages"
          onScroll={handleMessagesScroll}
          ref={messagesRef}
          role="log"
        >
          {messages.length === 0 ? (
            <div className="lumi-empty-state">
              <div className="lumi-empty-icon" aria-hidden="true"><Sparkles aria-hidden="true" size={25} /></div>
              <h2>O que você quer entender hoje?</h2>
              <p>
                A Lumi consulta gastos, receitas, evolução financeira, maiores despesas, cartões,
                projeções, recorrências e movimentações fora do padrão.
              </p>
              <span>As conversas ficam salvas para você. Memórias só são salvas quando você adiciona uma.</span>
              <div className="lumi-suggestions" aria-label="Sugestões de perguntas">
                {suggestions.map((suggestion) => (
                  <button
                    disabled={isSending || rateLimitSeconds > 0}
                    key={suggestion}
                    onClick={() => void sendMessage(suggestion)}
                    type="button"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message) => (
              <LumiMessage
                key={message.id}
                message={message}
                onCancelProposal={(messageId, confirmationId) => void handleProposalOperation(messageId, confirmationId, "cancel")}
                onConfirmProposal={(messageId, confirmationId) => void handleProposalOperation(messageId, confirmationId, "confirm")}
                onQuickAction={(prompt) => void sendMessage(prompt)}
                onRetry={retryMessage}
                retryDisabled={isSending || rateLimitSeconds > 0}
              />
            ))
          )}

          {isSending || isLoadingConversation ? (
            <div className="lumi-processing" role="status">
              <span className="lumi-processing-icon" aria-hidden="true"><Bot aria-hidden="true" size={17} /></span>
              <span><i /><i /><i /></span>
              <span>{isLoadingConversation ? "Carregando conversa..." : "Analisando com dados atualizados..."}</span>
            </div>
          ) : null}
        </div>

        {requestError ? (
          <div className="lumi-error-area">
            <Feedback>{requestError.message}</Feedback>
            {requestError.retryable ? (
              <Button
                disabled={isSending || rateLimitSeconds > 0}
                onClick={retryFailedMessage}
                type="button"
                variant="secondary"
              >
                <RefreshCw aria-hidden="true" size={16} />
                {rateLimitSeconds > 0 ? `Tentar em ${rateLimitSeconds}s` : "Tentar novamente"}
              </Button>
            ) : null}
          </div>
        ) : null}

        <LumiComposer
          disabled={isSending || isLoadingConversation}
          inputRef={inputRef}
          maxLength={MAX_MESSAGE_LENGTH}
          onChange={setInput}
          onSubmit={submitCurrentMessage}
          rateLimitSeconds={rateLimitSeconds}
          value={input}
        />
      </section>
      {confirmDialog}
    </div>
  );
}
