import { ArrowRight, CheckCircle2, Moon, ShieldCheck, Sparkles, Sun } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";

import { BrandMark } from "../components/layout/BrandMark";
import { api } from "../services/api";
import { Button } from "../components/ui/Button";
import { Feedback } from "../components/ui/Feedback";
import { PasswordInput } from "../components/ui/PasswordInput";
import type { User } from "../types";
import { useTheme } from "../app/providers";
import { browserTimeZone } from "../utils/formatters";

interface AuthViewProps {
  initialTab?: "login" | "cadastro";
  onLogin: (user: User, notice?: string) => void;
}

/** A plain-language hint; the server still enforces the real rule (12+ characters). */
export function passwordStrength(password: string): { label: string; tone: "weak" | "ok" | "strong" } | null {
  if (!password) return null;
  if (password.length < 12) return { label: `Faltam ${12 - password.length} caracteres`, tone: "weak" };
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((pattern) => pattern.test(password)).length;
  if (password.length >= 16 || kinds >= 3) return { label: "Senha forte", tone: "strong" };
  return { label: "Senha boa. Misture letras, números e símbolos para deixá-la mais forte.", tone: "ok" };
}

export function AuthView({ initialTab = "login", onLogin }: AuthViewProps) {
  const { theme, toggleTheme } = useTheme();
  const [tab, setTab] = useState<"login" | "cadastro">(initialTab);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [name, setName] = useState("");
  const [registerEmail, setRegisterEmail] = useState("");
  const [registerPassword, setRegisterPassword] = useState("");
  const [registerConfirm, setRegisterConfirm] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const strength = passwordStrength(registerPassword);
  const confirmMismatch = registerConfirm.length > 0 && registerConfirm !== registerPassword;

  function switchTab(next: "login" | "cadastro") {
    setTab(next);
    setError("");
    setMessage("");
  }

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    setError("");
    try {
      onLogin(await api.login(loginEmail, loginPassword));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível entrar.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (registerConfirm !== registerPassword) {
      setError("As senhas não são iguais. Digite a mesma senha nos dois campos.");
      return;
    }
    if (!acceptedTerms) {
      setError("Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.");
      return;
    }
    setLoading(true);
    setMessage("");
    setError("");
    try {
      const user = await api.register({
        usuario: name,
        email: registerEmail,
        senha: registerPassword,
        tipo_perfil: "Apenas Financeiro",
        fuso_horario: browserTimeZone(),
      });
      const registrationNotice = user.verification_email_sent
        ? "Conta criada. Enviamos um link de verificação para seu e-mail."
        : "Sua conta foi criada, mas não conseguimos enviar o e-mail de verificação agora. Use “Reenviar e-mail” para tentar novamente.";
      setMessage(registrationNotice);
      onLogin(user, registrationNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível criar sua conta.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-intro">
        <div className="product-brand auth-brand">
          <span className="product-mark"><BrandMark size={23} /></span>
          <span><strong>Nivra</strong><small>Seu dinheiro, mais claro</small></span>
        </div>
        <div className="auth-copy">
          <span className="auth-kicker"><Sparkles aria-hidden="true" size={16} /> Clareza sem complicação</span>
          <h1>Cuide melhor do seu dinheiro gastando menos tempo.</h1>
          <p>Registre suas transações e encontre rapidamente o que merece sua atenção.</p>
          <div className="auth-benefits">
            <span><CheckCircle2 aria-hidden="true" size={18} /> Resumo financeiro em poucos segundos</span>
            <span><CheckCircle2 aria-hidden="true" size={18} /> Informações importantes no lugar certo</span>
            <span><ShieldCheck aria-hidden="true" size={18} /> Uma visão organizada para o seu dia a dia</span>
          </div>
        </div>
        <small className="auth-version"><Link to="/">Conheça a Nivra</Link> · versão {__APP_VERSION__}</small>
      </section>

      <section className="auth-form-panel">
        <button aria-label={theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"} className="icon-button auth-theme-button" onClick={toggleTheme} type="button">
          {theme === "dark" ? <Sun aria-hidden="true" size={18} /> : <Moon aria-hidden="true" size={18} />}
        </button>
        <div className="auth-form-wrap">
          <div className="auth-form-heading">
            <h2>{tab === "login" ? "Boas-vindas" : "Crie sua conta"}</h2>
            <p>{tab === "login" ? "Entre para acompanhar suas finanças." : "Comece a organizar sua vida financeira."}</p>
          </div>

          <div aria-label="Acesso à conta" className="auth-tabs" role="tablist">
            <button aria-controls="auth-panel" aria-selected={tab === "login"} className={tab === "login" ? "is-active" : ""} id="auth-tab-login" onClick={() => switchTab("login")} role="tab" type="button">Entrar</button>
            <button aria-controls="auth-panel" aria-selected={tab === "cadastro"} className={tab === "cadastro" ? "is-active" : ""} id="auth-tab-cadastro" onClick={() => switchTab("cadastro")} role="tab" type="button">Criar conta</button>
          </div>

          {error ? <Feedback>{error}</Feedback> : null}
          {message ? <Feedback tone="success">{message}</Feedback> : null}

          <div aria-labelledby={`auth-tab-${tab}`} id="auth-panel" role="tabpanel">
          {tab === "login" ? (
            <form className="form-grid auth-form" onSubmit={handleLogin}>
              <label>E-mail<input autoComplete="email" onChange={(event) => setLoginEmail(event.target.value)} placeholder="voce@exemplo.com" required type="email" value={loginEmail} /></label>
              <label>Senha<PasswordInput autoComplete="current-password" onChange={(event) => setLoginPassword(event.target.value)} placeholder="Sua senha" required value={loginPassword} /></label>
              <Link className="auth-text-link" to="/forgot-password">Esqueci minha senha</Link>
              <Button disabled={loading} type="submit">{loading ? "Entrando..." : <>Entrar <ArrowRight aria-hidden="true" size={18} /></>}</Button>
            </form>
          ) : (
            <form className="form-grid auth-form" onSubmit={handleRegister}>
              <label>Seu nome<input autoComplete="name" maxLength={50} minLength={2} onChange={(event) => setName(event.target.value)} placeholder="Como podemos chamar você?" required value={name} /></label>
              <label>E-mail<input autoComplete="email" onChange={(event) => setRegisterEmail(event.target.value)} placeholder="voce@exemplo.com" required type="email" value={registerEmail} /></label>
              <label>Senha<PasswordInput aria-describedby="password-strength" autoComplete="new-password" minLength={12} onChange={(event) => setRegisterPassword(event.target.value)} placeholder="No mínimo 12 caracteres" required value={registerPassword} />
                <small aria-live="polite" className={`password-strength${strength ? ` is-${strength.tone}` : ""}`} id="password-strength">{strength?.label ?? "Use 12 caracteres ou mais. Uma frase fácil de lembrar funciona bem."}</small>
              </label>
              <label>Confirmar senha<PasswordInput aria-invalid={confirmMismatch} autoComplete="new-password" minLength={12} onChange={(event) => setRegisterConfirm(event.target.value)} placeholder="Digite a senha de novo" required value={registerConfirm} />
                {confirmMismatch ? <small className="password-strength is-weak">As senhas ainda não são iguais.</small> : null}
              </label>
              <label className="checkbox-field auth-terms">
                <input checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.target.checked)} required type="checkbox" />
                <span>Li e aceito os <Link rel="noopener" target="_blank" to="/terms">Termos de Uso<span className="sr-only"> (abre em nova aba)</span></Link> e a <Link rel="noopener" target="_blank" to="/privacy">Política de Privacidade<span className="sr-only"> (abre em nova aba)</span></Link>.</span>
              </label>
              <Button disabled={loading} type="submit">{loading ? "Criando..." : <>Criar minha conta <ArrowRight aria-hidden="true" size={18} /></>}</Button>
            </form>
          )}
          </div>
          {tab === "login" ? <p className="auth-legal-links">Ao entrar, você concorda com os <Link to="/terms">Termos de Uso</Link> e a <Link to="/privacy">Política de Privacidade</Link>.</p> : null}
        </div>
      </section>
    </main>
  );
}
