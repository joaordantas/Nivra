import {
  ArrowRight,
  CreditCard,
  Download,
  FileUp,
  ListChecks,
  Lock,
  Moon,
  ReceiptText,
  Sparkles,
  Sun,
  Target,
  Trash2,
  Wallet,
} from "lucide-react";
import { Link } from "react-router-dom";

import { useTheme } from "../app/providers";
import { BrandMark } from "../components/layout/BrandMark";
import { PublicFooter } from "../components/layout/PublicFooter";
import { Button } from "../components/ui/Button";
import { usePageTitle } from "../hooks/usePageTitle";

const features = [
  { icon: FileUp, title: "Importe o extrato do banco", text: "Traga o arquivo CSV ou OFX que o app do seu banco exporta. Lançamentos repetidos são ignorados." },
  { icon: Sparkles, title: "Categorias automáticas", text: "Mercado, alimentação, assinaturas… A Nivra sugere e aprende com as suas correções." },
  { icon: Wallet, title: "Saldo de cada conta", text: "Veja quanto tem em cada conta e caixinha, com o saldo seguindo o extrato importado." },
  { icon: CreditCard, title: "Cartões e parcelas", text: "Faturas, compras parceladas e o que ainda vai vencer, sem contar nada duas vezes." },
  { icon: ListChecks, title: "Orçamentos por categoria", text: "Defina limites do mês e acompanhe quanto já foi usado antes de estourar." },
  { icon: Target, title: "Metas", text: "Guarde para objetivos com prazo e veja o progresso de cada um." },
];

const faq = [
  { q: "A Nivra é gratuita?", a: "Sim. Você cria a conta e usa todos os recursos sem pagar nada." },
  { q: "Preciso dar a senha do meu banco?", a: "Não. Você exporta o extrato no app do banco e importa o arquivo na Nivra. Nenhuma senha bancária é pedida." },
  { q: "Meus dados ficam com quem?", a: "Só com você. A Nivra não vende dados. Você pode baixar tudo ou excluir a conta quando quiser, direto nas configurações." },
  { q: "Funciona no celular?", a: "Sim. O site se adapta à tela, e você pode adicioná-lo à tela inicial como um app." },
];

export function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  usePageTitle("");

  return (
    <div className="landing">
      <header className="landing-header">
        <Link className="product-brand landing-brand" to="/">
          <span className="product-mark"><BrandMark size={22} /></span>
          <strong>Nivra</strong>
        </Link>
        <nav aria-label="Acesso" className="landing-header-actions">
          <button aria-label={theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"} className="icon-button" onClick={toggleTheme} type="button">
            {theme === "dark" ? <Sun aria-hidden="true" size={18} /> : <Moon aria-hidden="true" size={18} />}
          </button>
          <Button size="sm" to="/login" variant="ghost">Entrar</Button>
          <Button size="sm" to="/signup">Criar conta</Button>
        </nav>
      </header>

      <main>
        <section className="landing-hero" aria-labelledby="landing-title">
          <span className="section-kicker">Controle financeiro pessoal · grátis</span>
          <h1 id="landing-title">Seu dinheiro, <span className="landing-accent">mais claro.</span></h1>
          <p>Contas, transações, cartões, orçamentos e metas em um só lugar. Importe o extrato do seu banco e descubra, em minutos, para onde vai o seu dinheiro.</p>
          <div className="landing-cta">
            <Button to="/signup">Criar conta grátis <ArrowRight aria-hidden="true" size={18} /></Button>
            <Button to="/login" variant="secondary">Já tenho conta</Button>
          </div>
          <div aria-hidden="true" className="landing-preview">
            <div className="landing-preview-card">
              <small>Saldo das contas</small>
              <strong>R$ 4.218,40</strong>
              <span className="amount-income">+ R$ 3.200,00 entradas</span>
              <span className="amount-expense">− R$ 2.481,60 gastos</span>
            </div>
            <div className="landing-preview-card">
              <small>Gastos do mês</small>
              {[["Mercado", 72], ["Alimentação", 48], ["Transporte", 30], ["Assinaturas", 18]].map(([label, width]) => (
                <span className="landing-preview-bar" key={label}>
                  <span>{label}</span>
                  <i style={{ width: `${width}%` }} />
                </span>
              ))}
            </div>
          </div>
          <small className="landing-preview-caption">Valores ilustrativos</small>
        </section>

        <section aria-labelledby="landing-features-title" className="landing-section">
          <h2 id="landing-features-title">Tudo o que você precisa para organizar o mês</h2>
          <div className="landing-features">
            {features.map(({ icon: Icon, title, text }) => (
              <article className="landing-feature" key={title}>
                <span className="landing-feature-icon"><Icon aria-hidden="true" size={20} /></span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="landing-steps-title" className="landing-section">
          <h2 id="landing-steps-title">Comece em três passos</h2>
          <ol className="landing-steps">
            <li><strong>Crie sua conta</strong><span>Só nome, e-mail e senha.</span></li>
            <li><strong>Cadastre suas contas</strong><span>Conta corrente, poupança, carteira ou caixinha.</span></li>
            <li><strong>Importe ou registre</strong><span>Traga o extrato do banco ou anote os gastos à mão.</span></li>
          </ol>
        </section>

        <section aria-labelledby="landing-privacy-title" className="landing-section landing-privacy">
          <h2 id="landing-privacy-title">Seus dados são seus</h2>
          <div className="landing-privacy-grid">
            <p><Lock aria-hidden="true" size={18} /> Sessão protegida, senha guardada só como hash e cada conta isolada das outras.</p>
            <p><Download aria-hidden="true" size={18} /> Baixe todos os seus dados a qualquer momento.</p>
            <p><Trash2 aria-hidden="true" size={18} /> Exclua a conta e tudo o que está nela quando quiser.</p>
            <p><ReceiptText aria-hidden="true" size={18} /> Sem anúncios e sem venda de dados.</p>
          </div>
        </section>

        <section aria-labelledby="landing-faq-title" className="landing-section">
          <h2 id="landing-faq-title">Perguntas frequentes</h2>
          <div className="landing-faq">
            {faq.map(({ q, a }) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="landing-section landing-final">
          <h2>Pronto para ver seu dinheiro com clareza?</h2>
          <Button to="/signup">Criar conta grátis <ArrowRight aria-hidden="true" size={18} /></Button>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
