import { BrandMark } from "./BrandMark";

/** Full-screen loading state with the brand, used while a page or the session loads. */
export function RouteLoading({ label = "Carregando..." }: { label?: string }) {
  return (
    <div className="route-loading" role="status">
      <div className="route-loading-brand">
        <span className="product-mark"><BrandMark size={23} /></span>
        <span className="route-loading-spinner" aria-hidden="true" />
        <span className="route-loading-label">{label}</span>
      </div>
    </div>
  );
}

/** Smaller loading state inside the app layout, where the menu is already on screen. */
export function PageLoading() {
  return (
    <div className="page-loading" role="status">
      <span className="route-loading-spinner" aria-hidden="true" />
      <span className="sr-only">Carregando a página...</span>
    </div>
  );
}
