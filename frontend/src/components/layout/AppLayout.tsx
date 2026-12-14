import { Moon, Sun, X } from "lucide-react";
import { BrandMark } from "./BrandMark";
import { Outlet, useLocation } from "react-router-dom";
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";

import { MobileNavigation } from "./MobileNavigation";
import { PageLoading } from "./RouteLoading";
import { Sidebar } from "./Sidebar";
import { useTheme } from "../../app/providers";
import { useAuth } from "../../app/providers";
import { ApiError, api } from "../../services/api";
import {
  NotificationBell,
  NotificationCenterProvider,
} from "../notifications/NotificationCenter";
import { OnboardingChecklist } from "../onboarding/OnboardingChecklist";

const NotificationPanel = lazy(() => import("../notifications/NotificationPanel").then(
  (module) => ({ default: module.NotificationPanel }),
));

/** The signed-in shell. `children` replaces the routed page (used for the in-app 404). */
export function AppLayout({ children }: { children?: ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  const { authNotice, user } = useAuth();
  const { pathname } = useLocation();
  const [registrationNotice, setRegistrationNotice] = useState(authNotice);
  const [verificationMessage, setVerificationMessage] = useState("");
  const [verificationError, setVerificationError] = useState(false);
  const [sendingVerification, setSendingVerification] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const verificationRequestInFlight = useRef(false);
  const [bannerHidden, setBannerHidden] = useState(() => {
    try {
      return window.sessionStorage.getItem("nivra:verification-banner-hidden") === "1";
    } catch {
      return false;
    }
  });

  function hideBanner() {
    setBannerHidden(true);
    try {
      window.sessionStorage.setItem("nivra:verification-banner-hidden", "1");
    } catch {
      // Hidden until the page reloads.
    }
  }

  // Recurring transactions: create this period's occurrences once per day and session.
  // Idempotent on the server; failures are silent (the next visit retries).
  useEffect(() => {
    if (!user) return;
    const key = `nivra:recurrences-materialized:${user.id}`;
    const today = new Date().toDateString();
    try {
      if (window.sessionStorage.getItem(key) === today) return;
      window.sessionStorage.setItem(key, today);
    } catch {
      // Storage blocked: still run once for this mount.
    }
    void api.materializeRecurrences().catch(() => undefined);
  }, [user?.id]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setTimeout(
      () => setCooldownSeconds((current) => Math.max(0, current - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [cooldownSeconds]);

  async function resendVerification() {
    if (verificationRequestInFlight.current || cooldownSeconds > 0) return;
    verificationRequestInFlight.current = true;
    setSendingVerification(true);
    setVerificationMessage("");
    setVerificationError(false);
    try {
      setVerificationMessage((await api.resendVerification()).message);
      setRegistrationNotice("");
      setCooldownSeconds(60);
    } catch (error) {
      setVerificationError(true);
      if (error instanceof ApiError && error.status === 429 && error.retryAfterSeconds) {
        setCooldownSeconds(error.retryAfterSeconds);
      }
      setVerificationMessage(error instanceof Error ? error.message : "Não foi possível enviar agora.");
    } finally {
      verificationRequestInFlight.current = false;
      setSendingVerification(false);
    }
  }

  return (
    <NotificationCenterProvider>
      <div className="app-shell">
        <a className="skip-link" href="#main-content">Ir para o conteúdo</a>
        <Sidebar />
        <div className="app-body">
          <header className="mobile-header">
            <div className="mobile-brand">
              <span className="product-mark product-mark-sm"><BrandMark size={16} /></span>
              <strong>Nivra</strong>
            </div>
            <div className="mobile-header-actions">
              <NotificationBell variant="mobile" />
              <button aria-label={theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"} className="icon-button mobile-theme-button" onClick={toggleTheme} type="button">
                {theme === "dark" ? <Sun aria-hidden="true" size={18} /> : <Moon aria-hidden="true" size={18} />}
              </button>
            </div>
          </header>
          {user && !user.email_verificado && !bannerHidden ? (
            <aside className="verification-banner" role={verificationError ? "alert" : "status"}>
              <span><strong>Confirme seu e-mail.</strong> {registrationNotice || "Isso protege a recuperação da sua conta."}</span>
              <button disabled={sendingVerification || cooldownSeconds > 0} onClick={resendVerification} type="button">
                {sendingVerification ? "Enviando..." : cooldownSeconds > 0 ? `Tentar novamente em ${cooldownSeconds}s` : "Reenviar e-mail"}
              </button>
              {verificationMessage ? <small className={verificationError ? "verification-error" : "verification-success"}>{verificationMessage}</small> : null}
              <button aria-label="Ocultar aviso de confirmação de e-mail" className="verification-dismiss" onClick={hideBanner} type="button"><X aria-hidden="true" size={16} /></button>
            </aside>
          ) : null}
          <main className="main-content" id="main-content" tabIndex={-1}>
            {user && pathname === "/dashboard" ? <OnboardingChecklist userId={user.id} /> : null}
            <Suspense fallback={<PageLoading />}>{children ?? <Outlet />}</Suspense>
          </main>
        </div>
        <MobileNavigation />
        <Suspense fallback={null}><NotificationPanel /></Suspense>
      </div>
    </NotificationCenterProvider>
  );
}
