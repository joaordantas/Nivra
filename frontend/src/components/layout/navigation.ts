import {
  Bot,
  CalendarRange,
  ChartNoAxesCombined,
  CreditCard,
  LifeBuoy,
  Landmark,
  ListChecks,
  ReceiptText,
  Settings,
  Tags,
  Target,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface NavigationItem {
  label: string;
  path: string;
  icon: LucideIcon;
}

export const primaryNavigation: NavigationItem[] = [
  { label: "Início", path: "/dashboard", icon: ChartNoAxesCombined },
  { label: "Transações", path: "/transactions", icon: ReceiptText },
  { label: "Parcelamentos", path: "/installments", icon: CalendarRange },
  { label: "Contas", path: "/accounts", icon: Landmark },
  { label: "Cartões", path: "/cards", icon: CreditCard },
  { label: "Orçamentos", path: "/budgets", icon: ListChecks },
  { label: "Metas", path: "/goals", icon: Target },
  { label: "Lumi", path: "/lumi", icon: Bot },
];

export const secondaryNavigation: NavigationItem[] = [
  { label: "Categorias", path: "/settings/categories", icon: Tags },
  { label: "Configurações", path: "/settings", icon: Settings },
  { label: "Ajuda", path: "/contact", icon: LifeBuoy },
];

export const mobileNavigation: NavigationItem[] = [
  { label: "Início", path: "/dashboard", icon: ChartNoAxesCombined },
  { label: "Transações", path: "/transactions", icon: ReceiptText },
  { label: "Contas", path: "/accounts", icon: Landmark },
];

export const mobileMoreFinanceNavigation: NavigationItem[] = [
  { label: "Parcelamentos", path: "/installments", icon: CalendarRange },
  { label: "Cartões", path: "/cards", icon: CreditCard },
  { label: "Orçamentos", path: "/budgets", icon: ListChecks },
  { label: "Metas", path: "/goals", icon: Target },
  { label: "Lumi", path: "/lumi", icon: Bot },
];

// Same entries as the desktop sidebar's secondary section.
export const mobileMoreSettingsNavigation: NavigationItem[] = [...secondaryNavigation];


/** Lumi only appears for accounts that have access to it. */
export function visibleItems(items: NavigationItem[], lumiEnabled: boolean): NavigationItem[] {
  return lumiEnabled ? items : items.filter((item) => item.path !== "/lumi");
}
