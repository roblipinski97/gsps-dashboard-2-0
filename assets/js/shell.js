// Adds the light/dark switch, the colour-scheme switch and the guided tour to the navbar on every page, and the
// central/local governments switch at the top right of the page.
import { PALETTES, paletteKey, paletteFor, setPalette, themeKey, setTheme, onPalette, GOV, setGov, ROOT } from "./core.js";
import { mountBackground, motionOn, setMotion } from "./bg.js";

const SUN = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="4.3" fill="currentColor"/><path d="M12 2.6v2.3M12 19.1v2.3M2.6 12h2.3M19.1 12h2.3M5.4 5.4l1.6 1.6M17 17l1.6 1.6M5.4 18.6 7 17M17 7l1.6-1.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
const PAUSE = `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>`;
const PLAY = `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M7 4.8v14.4L19 12Z" fill="currentColor"/></svg>`;
const MOON = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M20.4 14.7A8.6 8.6 0 0 1 9.3 3.6a8.6 8.6 0 1 0 11.1 11.1Z" fill="currentColor"/></svg>`;

function swapLogo() {
  document.querySelectorAll(".navbar-brand img, img.navbar-logo").forEach(img => {
    const src = img.getAttribute("src") || "";
    const want = themeKey() === "dark" ? src.replace(/logo\.png$/, "logo-dark.png") : src.replace(/logo-dark\.png$/, "logo.png");
    if (want !== src) img.setAttribute("src", want);
  });
}

function mount() {
  const nav = document.querySelector("#navbarCollapse") || document.querySelector(".navbar .container-fluid, .navbar");
  if (!nav || nav.querySelector(".palette-switch")) return;
  const box = document.createElement("div");
  box.className = "palette-switch";
  const swatch = k => { const p = paletteFor(k); return [p.seq[0], p.seq[3], p.seq[6], p.seq[9]].map(c => `<i style="background:${c}"></i>`).join(""); };
  box.innerHTML =
    `<div class="theme-switch" role="group" aria-label="Light or dark background">` +
      `<button type="button" data-t="light" title="Light background" aria-label="Light background" aria-pressed="${themeKey() === "light"}">${SUN}</button>` +
      `<button type="button" data-t="dark" title="Dark background" aria-label="Dark background" aria-pressed="${themeKey() === "dark"}">${MOON}</button>` +
    `</div>` +
    `<span class="lbl">Colours</span>` + Object.entries(PALETTES).map(([k, p]) =>
      `<button type="button" class="pal" data-k="${k}" aria-pressed="${k === paletteKey()}" title="${p.name} colours"><span class="swatch">${swatch(k)}</span>${p.short}</button>`).join("");
  box.querySelectorAll("button.pal").forEach(b => b.addEventListener("click", () => {
    setPalette(b.dataset.k);
    box.querySelectorAll("button.pal").forEach(x => x.setAttribute("aria-pressed", x === b));
  }));
  box.querySelectorAll(".theme-switch button").forEach(b => b.addEventListener("click", () => {
    setTheme(b.dataset.t);
    box.querySelectorAll(".theme-switch button").forEach(x => x.setAttribute("aria-pressed", x === b));
  }));
  onPalette(() => {
    swapLogo();
    box.querySelectorAll("button.pal").forEach(b => { b.querySelector(".swatch").innerHTML = swatch(b.dataset.k); });
  });
  // the guided tour of the page (tour.js, loaded when first asked for); a dot on the button until the reader has
  // seen the tour of what is on the screen (each page and tab has its own few steps)
  const tb = document.createElement("button");
  tb.type = "button"; tb.className = "tour-btn";
  tb.title = "Quick tour of this page"; tb.setAttribute("aria-label", "Quick tour of this page");
  tb.innerHTML = `<span class="q" aria-hidden="true">?</span><span class="lbl">Tour</span>`;
  tb.addEventListener("click", () => import("./tour.js").then(m => m.startTour(tb)).catch(e => console.error(e)));
  box.prepend(tb);
  // the moving background (bg.js): a button to pause it or play it again
  const mb = document.createElement("button");
  mb.type = "button"; mb.className = "motion-btn";
  const setMb = () => {
    const on = motionOn();
    mb.innerHTML = on ? PAUSE : PLAY;
    mb.title = on ? "Pause the moving background" : "Play the moving background";
    mb.setAttribute("aria-label", mb.title);
    mb.setAttribute("aria-pressed", String(!on));
  };
  setMb();
  mb.addEventListener("click", () => { setMotion(!motionOn()); setMb(); });
  box.querySelector(".theme-switch").after(mb);
  nav.appendChild(box);
  swapLogo();
  import("./tour.js").then(m => m.watchTour(tb)).catch(() => {});
  mountGov();
}

// Central or local governments: two buttons at the top right of the page, as in the Power BI dashboard
function mountGov() {
  if (/embed\.html$/.test(location.pathname) || document.querySelector(".gov-switch")) return;
  const host = document.querySelector(".hero-inner, .gsps-intro");
  if (!host) return;
  const el = document.createElement("div");
  el.className = "gov-switch no-print";
  el.setAttribute("role", "group");
  el.setAttribute("aria-label", "Central or local governments");
  const b = (g, label) => `<button type="button" data-g="${g}" aria-pressed="${GOV === g}" title="${GOV === g ? "Showing " : "Show "}${label.toLowerCase()}">` +
    `<span class="gov-ico gov-${g}" aria-hidden="true"></span><span>${label}</span></button>`;
  el.innerHTML = b("central", "Central governments") + b("local", "Local governments");
  el.querySelectorAll("button").forEach(x => x.addEventListener("click", () => { if (x.dataset.g !== GOV) setGov(x.dataset.g); }));
  host.classList.add("has-gov");
  host.prepend(el);
}
function mountAll() { mount(); mountBackground(); }
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountAll); else mountAll();

// Printing (e.g. a country's results) always uses the light background
let printedDark = false;
window.addEventListener("beforeprint", () => { if (themeKey() === "dark") { printedDark = true; setTheme("light", { remember: false }); } });
window.addEventListener("afterprint", () => { if (printedDark) { printedDark = false; setTheme("dark", { remember: false }); } });
