// Runs before the first paint so a dark-theme visitor never sees the light
// page fade to dark. Mirrors ThemeProvider (src/app/providers.tsx): same
// storage key, "system" follows the device. External file because the CSP
// allows only same-origin scripts.
(function () {
  var preference = "system";
  try {
    var saved = window.localStorage.getItem("financas-theme");
    if (saved === "light" || saved === "dark" || saved === "system") preference = saved;
  } catch (error) {
    // Storage blocked: follow the device.
  }
  var theme = preference === "system"
    ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
    : preference;
  var root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;

  // iPhone/iPad Safari zooms the page in when a field gets focus and the
  // keyboard opens, and it stays zoomed afterwards. maximum-scale=1 stops that
  // automatic zoom; iOS still lets people pinch to zoom (it ignores the limit
  // for gestures since iOS 10). Not applied elsewhere: on Android it would
  // block pinch zoom, and Android does not zoom on focus.
  var ua = navigator.userAgent || "";
  var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (isIOS) {
    var viewport = document.querySelector('meta[name="viewport"]');
    if (viewport && !/maximum-scale/.test(viewport.content)) {
      viewport.content += ", maximum-scale=1";
    }
  }
})();
