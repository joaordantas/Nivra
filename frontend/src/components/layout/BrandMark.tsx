/**
 * The Nivra mark: an "N" whose last stroke stops short of the top, with a
 * dot above it, like the latest point of a line that keeps rising ("nível",
 * level). Drawn in currentColor so the same file serves light, dark and the
 * coloured tile in .product-mark. Same geometry as public/favicon.svg.
 */
export function BrandMark({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      focusable="false"
      height={size}
      viewBox="0 0 24 24"
      width={size}
      xmlns="http://www.w3.org/2000/svg"
    >
      <path className="brand-mark-stroke" d="M6.25 17.75V6.25l11.5 11.5V11" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.6" />
      <circle className="brand-mark-dot" cx="17.75" cy="6.4" fill="currentColor" r="1.9" />
    </svg>
  );
}
