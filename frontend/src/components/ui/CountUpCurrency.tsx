import { useCountUp } from "../../hooks/useCountUp";
import { formatCurrency } from "../../utils/formatters";

/**
 * A currency figure that eases up to its value. Kept as its own component so
 * the per-frame updates re-render only this <strong>, never the page around it
 * (measured on the dashboard: animating inside the page re-rendered it ~57
 * times and halved the frame rate for 0.7 s).
 */
export function CountUpCurrency({ value, enabled = true, className }: { value: number; enabled?: boolean; className?: string }) {
  const shown = useCountUp(value, { enabled });
  return <strong className={className}>{formatCurrency(Math.round(shown * 100) / 100)}</strong>;
}
