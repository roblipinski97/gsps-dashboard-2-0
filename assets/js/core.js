// Shared helpers for every page: data loading, colours, flags, tooltips, URL state, controls, sharing.
import * as d3 from "./vendor/d3.bundle.js";
export { d3 };
export const feature = d3.feature;

// Site root (this file lives in assets/js/), so pages work in any sub-folder on a server.
export const ROOT = new URL("../../", import.meta.url).href;

/* ---------------------------------------------------------------- central or local governments */

// Chosen with the switch at the top right of every page (set early in assets/header.html, from the address or the
// reader's last choice). Local governments read the same files from data/local/; the world indicators and the
// panels (several waves of one survey) exist for central governments only.
export const GOV = document.documentElement.dataset.gov === "local" ? "local" : "central";
export const isLocal = GOV === "local";
const dataPath = p => (isLocal && /^data\/(?!local\/|world\.json|panel\/)/.test(p) ? p.replace(/^data\//, "data/local/") : p);
export function setGov(g) {
  try { localStorage.setItem("gsps-gov", g); } catch (e) { /* private mode */ }
  const q = new URLSearchParams(location.search);
  if (g === "local") q.set("gov", "local"); else q.delete("gov");
  // a country or institution chosen on one level may not exist on the other: the page picks its own default
  if (g === "local") ["inst", "ro", "co", "hc", "hh", "q", "h", "h2"].forEach(k => q.delete(k));
  location.href = location.pathname + (q.toString() ? "?" + q : "") + location.hash;
}
// "governments" in the page texts
export const staffNoun = () => (isLocal ? "local government employees" : "public servants");
export const govNoun = (plural = true) => (isLocal ? (plural ? "local governments" : "local government") : (plural ? "governments" : "government"));

/* ---------------------------------------------------------------- data */

const cache = new Map();
// Some confidence intervals in the baseline run past 0% or 100%; show them within the possible range
const clamp01 = v => (v == null ? null : Math.max(0, Math.min(1, v)));
export function getJSON(path) {
  path = dataPath(path);
  if (!cache.has(path)) {
    cache.set(path, fetch(ROOT + path).then(r => {
      if (!r.ok) throw new Error(`Could not load ${path} (${r.status})`);
      return r.json();
    }));
  }
  return cache.get(path);
}

export async function loadMeta() {
  const m = await getJSON("data/meta.json");
  if (!m._ready) {
    m.countries.forEach((c, i) => { c.idx = i; c.groups = [].concat(c.groups || []); });
    m.byIso = new Map(m.countries.map(c => [c.iso3, c]));
    m.byName = new Map(m.countries.map(c => [c.id, c]));
    m.hById = new Map(m.harmonised.map(h => [h.id, h]));
    m._ready = true;
  }
  return m;
}

// Harmonised items: rows by item, split into All / demographic groups / institutions
export async function loadHarmonised() {
  const [m, x] = await Promise.all([loadMeta(), getJSON("data/harmonised.json")]);
  if (x._idx) return x._idx;
  const all = new Map(), groups = new Map(), inst = new Map();
  const push = (map, k, r) => { if (!map.has(k)) map.set(k, []); map.get(k).push(r); };
  for (let i = 0; i < x.h.length; i++) {
    const group = m.group_order[x.g[i]];
    const r = { h: x.h[i], country: m.countries[x.c[i]], group, cat: x.k[i], m: x.m[i], lo: clamp01(x.lo[i]), hi: clamp01(x.hi[i]) };
    if (group === "All") push(all, r.h, r);
    else if (group === "Institution") push(inst, r.h, r);
    else if (group !== "Region") push(groups, r.h, r);
  }
  x._idx = { all, groups, inst };
  return x._idx;
}

export async function loadWording() {
  const [m, w] = await Promise.all([loadMeta(), getJSON("data/wording.json")]);
  if (w._idx) return w._idx;
  const idx = new Map();
  for (let i = 0; i < w.h.length; i++) {
    if (!idx.has(w.h[i])) idx.set(w.h[i], new Map());
    idx.get(w.h[i]).set(m.countries[w.c[i]].iso3, { var: w.var[i], text: w.text[i], scale: w.scale[i] });
  }
  w._idx = idx;
  return idx;
}

// Everything for one country: questions, categories and results
// year: another wave of a survey that ran several times (data/country/<ISO3>_<year>.json), else the GSPS survey
export async function loadCountry(iso3, year = null) {
  const m = await loadMeta();
  const raw = await getJSON(`data/country/${iso3}${year ? "_" + year : ""}.json`);
  if (raw._idx) return raw._idx;
  const Q = raw.questions, n = Q.var.length;
  const questions = d3.range(n).map(i => ({
    id: i, var: Q.var[i], indicator: Q.indicator[i], topic: Q.topic[i], text: Q.text[i],
    scale: Q.scale[i], h: Q.h[i], section: Q.section[i], canon: Q.canon ? Q.canon[i] : null
  }));
  // pos: a category's place within its group (female 0, male 1; youngest age band 0, ...): it sets the category's colour
  const seen = new Map();
  const cats = raw.cats.group.map((g, i) => {
    const pos = seen.get(g) || 0; seen.set(g, pos + 1);
    return { id: i, group: g, name: raw.cats.name[i], pos };
  });
  const byQ = new Map(questions.map(q => [q.id, []]));
  const R = raw.rows;
  for (let i = 0; i < R.q.length; i++) {
    const c = cats[R.k[i]];
    byQ.get(R.q[i]).push({ q: R.q[i], group: c.group, cat: c.name, pos: c.pos, m: R.m[i], lo: clamp01(R.lo[i]), hi: clamp01(R.hi[i]) });
  }
  questions.forEach(q => {
    const rows = byQ.get(q.id);
    q.all = rows.find(r => r.group === "All") || null;
    q.rows = rows;
  });
  const topics = [...new Set(questions.map(q => q.topic))];
  const out = { country: m.byName.get(raw.country) || m.byIso.get(iso3), questions, cats, topics, year };
  raw._idx = out;
  return out;
}

/* ---------------------------------------------------------------- colours */

export const PALETTES = {
  bt: {
    name: "Blue–turquoise", short: "Turquoise",
    seq: d3.quantize(d3.interpolateRgbBasis(["#D3EFE9", "#94D8CE", "#5EC5C2", "#3B9FAF", "#2E7AA0", "#2B5A87", "#2C384D"]), 10),
    accent: "#2C5683", accent2: "#1E9E92",
    bands: ["#E3F4F1", "#BFE6DF", "#8ED3C9"],      // 95%, 80%, 50% of institutions
    cat: ["#1C6E7D", "#6FCFC4", "#2B4A78", "#3FA6B1", "#B5E5DD"],   // categories by position: 1st, 2nd, 3rd... (dark and light turquoise, then blues)
    ord: ["#6FB7C9", "#3E93AE", "#24708F", "#18506B", "#0E3349"],
    all: "#8A93A3", hl: "#D7263D",               // highlighted country: a red outside the scale
    run: { nat: "#2C5683", gsps: "#5EC5C2", other: "#DDAA2C" },   // who ran the survey; other civil service-wide surveys
    lowLabel: "Lower share", highLabel: "Higher share"
  },
  rb: {
    name: "Red–blue", short: "Red–blue",
    seq: ["#A50026", "#D73027", "#F46D43", "#FDAE61", "#FEE090", "#ABD9E9", "#74ADD1", "#4575B4", "#313695", "#4B0082"],
    accent: "#4575B4", accent2: "#D73027",
    bands: ["#FEEBDD", "#FDCB9F", "#F89A5E"],
    cat: ["#C23A2B", "#3F72B5", "#F59A5B", "#86B9DA", "#7E1B33"],
    ord: ["#F08A5D", "#E0613A", "#C23B22", "#97230F", "#6B1306"],
    all: "#8A93A3", hl: "#1A9850", hlRing: "#111827",
    run: { nat: "#313695", gsps: "#74ADD1", other: "#DDAA2C" },
    lowLabel: "Lower share", highLabel: "Higher share"
  }
};
// On the dark background the same scales run the other way in lightness (low = close to the
// background, high = bright), and the darkest steps are lifted so every mark stays visible.
const DARK = {
  bt: {
    seq: d3.quantize(d3.interpolateRgbBasis(["#22394A", "#21566A", "#23768A", "#3596A0", "#5DB5B0", "#93D2C7", "#D3F0E8"]), 10),
    accent: "#6F9BD6", accent2: "#38C2B2",
    bands: ["#1F333A", "#24494F", "#2C6668"],
    cat: ["#2E9DA6", "#9BE3D9", "#6C95D8", "#1F7882", "#D3F0E8"],
    ord: ["#26516A", "#2F7391", "#4796B4", "#73B8D1", "#AEDAEA"],
    all: "#9AA3B1", hl: "#FF4D5E",
    run: { nat: "#6F9BD6", gsps: "#38C2B2", other: "#E9C24A" }
  },
  rb: {
    seq: ["#C42343", "#E04A35", "#F46D43", "#FDAE61", "#FEE090", "#ABD9E9", "#74ADD1", "#5288CC", "#6670D6", "#9560DA"],
    accent: "#6F9BE0", accent2: "#EE5A4A",
    bands: ["#3A2722", "#5A3526", "#87492C"],
    cat: ["#E0523F", "#5B8FDB", "#F7A66E", "#9CC8E6", "#B23A50"],
    ord: ["#7A2A18", "#A63A20", "#D0502E", "#EE7A50", "#F7A880"],
    all: "#9AA3B1", hl: "#34C474", hlRing: "#F3F4F6",
    run: { nat: "#7A86E8", gsps: "#ABD9E9", other: "#E9C24A" }
  }
};
export const paletteKey = () => (document.documentElement.dataset.palette === "rb" ? "rb" : "bt");
export const themeKey = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
export const paletteFor = k => (themeKey() === "dark" ? { ...PALETTES[k], ...DARK[k] } : PALETTES[k]);
export const pal = () => paletteFor(paletteKey());
// the outline of a highlighted country's flag: red, or near-black/white in the red-blue scheme (where red is a value)
export const hlRing = () => pal().hlRing || pal().hl;
// Light by default; the reader's choice is remembered in this browser.
// Who ran a country's survey: its national government or the GSPS consortium
export const runColor = c => (c && c.run_by && c.run_by !== "GSPS consortium" ? pal().run.nat : pal().run.gsps);
export function runLegend({ other = false } = {}) {
  const P = pal().run, dot = col => `<span class="dot" style="background:${col}"></span>`;
  return `<span class="key key-lead">Survey run by</span><span class="key">${dot(P.gsps)}GSPS consortium</span><span class="key">${dot(P.nat)}National government</span>` +
    (other ? `<span class="key">${dot(P.other)}Civil service-wide survey run (not included)</span>` : "");
}
// The survey behind a country's results, as in the GSPS 2.0 update map (for tooltips and cards)
export function surveyHtml(c, { links = false } = {}) {
  const s = c.survey || {};
  const by = !c.run_by || c.run_by === "GSPS consortium" ? "the GSPS consortium" : c.run_by === "National government" ? "the national government" : `the ${String(c.run_by).toLowerCase()}`;
  const name = s.en || s.orig;
  const facts = [c.year && `Year <b>${c.year}</b>`, c.respondents && `respondents <b>${num(c.respondents)}</b>`, c.response_rate && `response rate <b>${esc(c.response_rate)}</b>`].filter(Boolean);
  return `<div class="tt-run"><span class="dot" style="background:${runColor(c)}"></span>Survey run by ${by}</div>` +
    (name ? `<div class="tt-name">${esc(name)}</div>${s.orig && s.en && s.orig !== s.en ? `<div class="tt-orig">${esc(s.orig)}</div>` : ""}` : "") +
    (s.inst ? `<div class="tt-muted">${esc(s.inst)}${s.link ? (links ? ` · <a href="${esc(s.link)}" target="_blank" rel="noopener">link</a>` : " · link") : ""}</div>` : "") +
    (facts.length ? `<div class="tt-muted">${facts.join(" · ")}</div>` : "");
}
export function setTheme(t, { remember = true } = {}) {
  document.documentElement.dataset.theme = t === "dark" ? "dark" : "light";
  if (remember) { try { localStorage.setItem("gsps-theme", t); } catch (e) { /* private mode */ } }
  setParams({ theme: null });
  window.dispatchEvent(new CustomEvent("gsps:palette", { detail: paletteKey() }));
}
export function setPalette(k) {
  document.documentElement.dataset.palette = k;
  try { localStorage.setItem("gsps-palette", k); } catch (e) { /* private mode */ }
  setParams({ palette: null });
  window.dispatchEvent(new CustomEvent("gsps:palette", { detail: k }));
}
export function onPalette(cb) { window.addEventListener("gsps:palette", cb); }

// Colour by position among the values shown (deciles), so the scale always spans the full palette
export function rankColor(values) {
  const v = values.filter(x => x != null && isFinite(x));
  const s = d3.scaleQuantile().domain(v.length ? v : [0, 1]).range(pal().seq);
  return x => (x == null ? "var(--empty)" : s(x));
}
export function ordinal(n) {
  const o = pal().ord;
  if (n >= o.length) return o;
  return d3.range(n).map(i => o[Math.round(i * (o.length - 1) / Math.max(1, n - 1))]);
}
// Colour for the categories of one group, by position: the first category of every group (female,
// not a manager, permanent, the youngest band...) has the same colour, the second the next one, and so on.
export const catColor = i => pal().cat[Math.max(0, i) % pal().cat.length];
export function groupColors(group, cats) {
  return new Map(cats.map((c, i) => [c, catColor(i)]));
}
// Text colour on a filled cell: near-black on light fills; on darker fills a light grey
// that gets lighter, close to white, as the fill gets darker.
export function inkOn(fill) {
  const L = d3.lab(fill).l;
  if (L >= 62) return "#1F2633";
  return d3.lab(86 + (62 - L) / 62 * 14, 0, 0).formatHex();
}

/* ---------------------------------------------------------------- formats */

export const pct = (v, d = 0) => (v == null ? "–" : `${(v * 100).toFixed(d)}%`);
export const pts = v => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v * 100).toFixed(1)} pts`;
export const num = d3.format(",");
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : (many || one + "s")}`;
export const ciText = r => (r && r.lo != null && r.hi != null ? `${pct(r.lo)}–${pct(r.hi)}` : "not reported");
export function ordinalN(n) { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
export function cleanQuestion(t) {
  // The baseline keeps the coding note in brackets at the end, e.g. "(1-5 Likert scale; % agreeing)":
  // split it off for display. Brackets inside the note, like "(1)", are allowed.
  const s = String(t || "").trim();
  const close = s.slice(-1), open = close === ")" ? "(" : close === "]" ? "[" : null;
  if (open) {
    let depth = 0;
    for (let i = s.length - 1; i >= 0; i--) {
      if (s[i] === close) depth++;
      else if (s[i] === open && --depth === 0) {
        const note = s.slice(i + 1, -1), text = s.slice(0, i).trim();
        if (text && /scale|answer|select|agree|%|likert|yes|no\b/i.test(note)) return { text, note };
        break;
      }
    }
  }
  return { text: s, note: "" };
}

/* ---------------------------------------------------------------- country indicators (data/world.json) */

// Every country in the world, with its World Bank region and income group, its indicators (GDP, population, WGI,
// V-Dem, WWBI: the latest year for each country) and whether a survey of its public servants is known
export async function loadWorld() {
  const w = await getJSON("data/world.json");
  if (!w._ready) {
    w.byIso = new Map(w.countries.map(c => [c.iso3, c]));
    w.indById = new Map(w.indicators.map(i => [i.code, i]));
    w._ready = true;
  }
  return w;
}
const fmtSI = v => { const a = Math.abs(v); return a >= 1e9 ? `${(v / 1e9).toFixed(a >= 1e10 ? 0 : 1)} bn` : a >= 1e6 ? `${(v / 1e6).toFixed(a >= 1e7 ? 0 : 1)} m` : a >= 1e4 ? `${Math.round(v / 1e3)}k` : num(Math.round(v)); };
/** An indicator value written for people: $12,345, 38 m, 65.3, 9.3%, ... (short: for axis ticks) */
export function fmtInd(v, ind, { short = false } = {}) {
  if (v == null || !isFinite(v)) return "–";
  switch (ind && ind.format) {
    case "usd": return short ? `$${fmtSI(v)}` : `$${num(Math.round(v))}`;
    case "count": return short ? fmtSI(v) : num(Math.round(v));
    case "score": return v.toFixed(short ? 0 : 1);
    case "pct": return `${v.toFixed(short ? 0 : 1)}%`;
    case "share": return `${(v * 100).toFixed(short ? 0 : 1)}%`;
    case "index": return v.toFixed(2);
    case "vdem": return v.toFixed(short ? 1 : 2);
    default: return d3.format(",.3~g")(v);
  }
}
// "World Bank WGI, 2025 data (2024 for 3 countries)": the years behind an indicator among the countries shown
export function yearsText(years) {
  const ys = years.filter(Boolean);
  if (!ys.length) return "";
  const c = d3.rollups(ys, v => v.length, y => y).sort((a, b) => b[1] - a[1]);
  const main = c[0][0], rest = ys.length - c[0][1];
  return rest ? `${main} data for ${ys.length - rest} of ${ys.length} countries (other countries: latest year available, ${d3.min(ys)}–${d3.max(ys)})` : `${main} data`;
}

/* ---------------------------------------------------------------- institution names */

// Institutions known only by an abbreviation get their full name from prep/institution_names.xlsx
export function instInfo(country, name) {
  const x = country && country.inst_names ? country.inst_names[name] : null;
  return { name, full: x ? x.full : null, en: x ? x.en : null, label: x && x.full ? `${name} (${x.full})` : name };
}
export const instLabel = (country, name) => instInfo(country, name).label;

/* ---------------------------------------------------------------- flags */

export const flagUrl = c => (c && c.iso2 ? `${ROOT}assets/flags/${c.iso2}.svg` : null);
export function flagImg(c, size = 20) {
  const u = flagUrl(c);
  return u ? `<img src="${u}" width="${size}" height="${size}" alt="" loading="lazy">` : "";
}
// A round flag in an SVG, with a surface ring. Falls back to initials.
export function svgFlag(sel, c, r, { ring = "var(--panel)", ringWidth = 2 } = {}) {
  const g = sel.append("g").attr("class", "flag-mark");
  g.append("circle").attr("class", "ring").attr("r", r + ringWidth / 2).attr("fill", "var(--panel)").attr("stroke", ring).attr("stroke-width", ringWidth);
  const u = flagUrl(c);
  if (u) g.append("image").attr("href", u).attr("x", -r).attr("y", -r).attr("width", 2 * r).attr("height", 2 * r);
  else {
    g.append("circle").attr("r", r).attr("fill", "var(--line)");
    g.append("text").attr("text-anchor", "middle").attr("dy", "0.35em").attr("font-size", r * 0.8).attr("fill", "var(--ink)").text((c?.iso3 || "?").slice(0, 2));
  }
  return g;
}

/* ---------------------------------------------------------------- tooltip */

let tipEl;
export const tip = {
  show(html, ev) {
    if (!tipEl) { tipEl = document.createElement("div"); tipEl.className = "gsps-tip"; tipEl.setAttribute("role", "status"); document.body.appendChild(tipEl); }
    tipEl.innerHTML = html;
    tipEl.classList.add("on");
    tip.move(ev);
  },
  move(ev) {
    if (!tipEl || !ev) return;
    let x, y;
    if (typeof ev.clientX === "number") { x = ev.clientX; y = ev.clientY; }
    else { const b = (ev.target || ev).getBoundingClientRect(); x = b.right; y = b.top; }
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    let left = x + 14, top = y + 14;
    if (left + w > window.innerWidth - 8) left = x - w - 14;
    if (top + h > window.innerHeight - 8) top = y - h - 14;
    tipEl.style.left = Math.max(8, left) + "px";
    tipEl.style.top = Math.max(8, top) + "px";
  },
  hide() { if (tipEl) tipEl.classList.remove("on"); }
};
// Hover + keyboard focus give the same tooltip
export function withTip(sel, html) {
  sel.attr("tabindex", 0)
    .on("pointerenter focus", function (ev, d) { tip.show(html(d), ev); })
    .on("pointermove", ev => tip.move(ev))
    .on("pointerleave blur", () => tip.hide());
  return sel;
}

/* ---------------------------------------------------------------- URL state */

export const params = () => new URLSearchParams(location.search);
export function setParams(obj) {
  const p = params();
  Object.entries(obj).forEach(([k, v]) => (v == null || v === "" ? p.delete(k) : p.set(k, v)));
  const q = p.toString();
  history.replaceState(null, "", location.pathname + (q ? "?" + q : "") + location.hash);
}
export const pageUrl = (page, obj = {}) => {
  if (isLocal && !("gov" in obj)) obj = { ...obj, gov: "local" };
  const p = new URLSearchParams(Object.entries(obj).filter(([, v]) => v != null && v !== ""));
  return `${ROOT}${page}${[...p].length ? "?" + p : ""}`;
};

/* ---------------------------------------------------------------- controls */

export function fillSelect(sel, options, value) {
  // options: [{value, label, group?}]
  sel.innerHTML = "";
  const groups = d3.groups(options, o => o.group || "");
  for (const [g, opts] of groups) {
    const parent = g ? Object.assign(document.createElement("optgroup"), { label: g }) : sel;
    if (g) sel.appendChild(parent);
    for (const o of opts) parent.appendChild(Object.assign(document.createElement("option"), { value: o.value, textContent: o.label }));
  }
  if (value != null && options.some(o => String(o.value) === String(value))) sel.value = value;
  return sel.value;
}

// The country menu shows the flags inside the list only (a native select can't show pictures). Kept under its old
// name for the pages that use it.
export function countryPicker(field, countries, value, onChange, opts) {
  return countryMenu(field, countries, value, onChange, opts);
}

/* ---------------------------------------------------------------- World Bank regions, menus with pictures */

export const REGION_ORDER = ["East Asia & Pacific", "Europe & Central Asia", "Latin America & Caribbean",
  "Middle East, North Africa, Afghanistan & Pakistan", "North America", "South Asia", "Sub-Saharan Africa", "Other"];
export const REGION_SHORT = { "Middle East, North Africa, Afghanistan & Pakistan": "Middle East, North Africa, Afghanistan & Pakistan" };
// small globes with a World Bank region filled in (from the PIC dashboard): one picture for the light and one for the
// dark background (CSS shows the right one); "all" when no region is chosen
const REGION_CODE = {
  "East Asia & Pacific": "eap", "East Asia and Pacific": "eap", "Europe & Central Asia": "eca", "Europe and Central Asia": "eca",
  "Latin America & Caribbean": "lac", "Latin America and Caribbean": "lac", "Middle East & North Africa": "menaap",
  "Middle East, North Africa, Afghanistan & Pakistan": "menaap", "Middle East, North Africa, Afghanistan and Pakistan": "menaap",
  "North America": "nar", "South Asia": "sar", "Sub-Saharan Africa": "ssa"
};
export const regionKey = r => REGION_CODE[r] || "all";
export const regionIconUrl = (r, dark = themeKey() === "dark") => `${ROOT}assets/img/regions/${regionKey(r)}-${dark ? "dark" : "light"}.png`;
export function regionIconHtml(region, size = 24) {
  const k = regionKey(region);
  return `<span class="rg-icon" style="--rg:${size}px" aria-hidden="true">` +
    `<img class="rg-l" alt="" src="${ROOT}assets/img/regions/${k}-light.png"><img class="rg-d" alt="" src="${ROOT}assets/img/regions/${k}-dark.png"></span>`;
}

const CHEV = `<svg class="cm-chev" viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M2 4.5 6 8.5l4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
// A menu built from a button and a list (pictures inside the list), with arrow keys, Enter, Escape and first letters.
// items: [{ v, label, icon (html) }]; returns { value, setItems(items) }.
function pictureMenu(field, items, value, onChange, { label = "", btnIcon = true, cls = "" } = {}) {
  const uid = "pm" + Math.random().toString(36).slice(2, 8);
  field.classList.add("cmenu-wrap");
  if (cls) field.classList.add(cls);
  field.innerHTML = `<button type="button" class="cmenu-btn" aria-haspopup="listbox" aria-expanded="false" aria-controls="${uid}"${label ? ` aria-label="${esc(label)}"` : ""}><span class="pm-ico"></span><span class="cm-name"></span>${CHEV}</button>` +
    `<ul class="cmenu" id="${uid}" role="listbox" tabindex="-1" hidden></ul>`;
  const btn = field.querySelector("button"), list = field.querySelector("ul"), ico = btn.querySelector(".pm-ico"), name = btn.querySelector(".cm-name");
  let cur = value, hi = -1;
  const sync = () => {
    const o = items.find(x => x.v === cur) || items[0];
    if (o && o.v !== cur) cur = o.v;
    ico.innerHTML = o && btnIcon ? (o.btnIcon ?? o.icon ?? "") : "";
    ico.style.display = ico.innerHTML ? "" : "none";
    name.textContent = o ? o.label : "";
  };
  const render = () => {
    list.innerHTML = items.map((o, i) => `<li role="option" id="${uid}-${i}" data-i="${i}" aria-selected="${o.v === cur}"${i === hi ? ' class="hi"' : ""}>${o.icon || ""}<span>${esc(o.label)}</span></li>`).join("");
    if (hi >= 0) { const el = list.children[hi]; if (el) { el.scrollIntoView({ block: "nearest" }); list.setAttribute("aria-activedescendant", el.id); } }
  };
  const open = () => { hi = Math.max(0, items.findIndex(o => o.v === cur)); list.hidden = false; btn.setAttribute("aria-expanded", "true"); render(); list.focus(); };
  const close = (focus = true) => { list.hidden = true; btn.setAttribute("aria-expanded", "false"); if (focus) btn.focus(); };
  const choose = i => { close(); const o = items[i]; if (o && o.v !== cur) { cur = o.v; sync(); onChange(o.v); } };
  btn.addEventListener("click", () => (list.hidden ? open() : close()));
  btn.addEventListener("keydown", e => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); open(); } });
  list.addEventListener("click", e => { const li = e.target.closest("li"); if (li) choose(+li.dataset.i); });
  list.addEventListener("keydown", e => {
    const n = items.length;
    if (e.key === "ArrowDown") { e.preventDefault(); hi = Math.min(n - 1, hi + 1); render(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); hi = Math.max(0, hi - 1); render(); }
    else if (e.key === "Home") { e.preventDefault(); hi = 0; render(); }
    else if (e.key === "End") { e.preventDefault(); hi = n - 1; render(); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(hi); }
    else if (e.key === "Escape" || e.key === "Tab") { close(e.key === "Escape"); }
    else if (/^[a-z]$/i.test(e.key)) {
      const L = items.map(o => (o.label || " ")[0].toLowerCase()), k = e.key.toLowerCase();
      const j = L.findIndex((x, i) => i > hi && x === k), j0 = L.indexOf(k);
      hi = j >= 0 ? j : j0 >= 0 ? j0 : hi; render();
    }
  });
  document.addEventListener("click", e => { if (!field.contains(e.target) && !list.hidden) close(false); });
  sync();
  return {
    get value() { return cur; },
    set value(v) { cur = v; sync(); },
    setItems(next) { items = next; hi = -1; sync(); if (!list.hidden) render(); },
    btn
  };
}

/** Country menu: the button shows the chosen country's name only (its flag is in the panel below); the list shows
 * flags and names. `none` adds a first entry with no country ("None", "All countries"). setItems() narrows the list. */
export function countryMenu(field, countries, value, onChange, { none = null, placeholder = "Choose a country", flagInButton = false } = {}) {
  const toItems = cs => [...(none ? [{ v: "", label: none, icon: `<span class="pm-none" aria-hidden="true"></span>` }] : []),
    ...cs.map(c => ({ v: c.iso3, label: c.name, icon: flagImg(c, 18), btnIcon: flagInButton ? flagImg(c, 20) : "" }))];
  const m = pictureMenu(field, toItems(countries), value ?? (none ? "" : countries[0] && countries[0].iso3), onChange, { label: "Country", cls: "cmenu-country" });
  return {
    get value() { return m.value; }, set value(v) { m.value = v; },
    setItems(cs) { m.setItems(toItems(cs)); }, el: m.btn
  };
}

/** Region menu: "All regions" and the World Bank regions present among `countries`, each with its small globe. */
export function regionMenu(field, countries, value, onChange, { all = "All regions" } = {}) {
  const regs = REGION_ORDER.filter(r => countries.some(c => c.region === r));
  const items = [{ v: "", label: all, icon: regionIconHtml("", 24) }, ...regs.map(r => ({ v: r, label: r, icon: regionIconHtml(r, 24) }))];
  return pictureMenu(field, items, regs.includes(value) ? value : "", onChange, { label: "Region", cls: "rmenu" });
}

export function segmented(el, items, value, onChange) {
  el.classList.add("seg");
  el.setAttribute("role", "group");
  el.innerHTML = items.map(i => `<button type="button" data-v="${esc(i.value)}" aria-pressed="${i.value === value}">${esc(i.label)}</button>`).join("");
  el.querySelectorAll("button").forEach(b => b.addEventListener("click", () => {
    el.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b));
    onChange(b.dataset.v);
  }));
}

export function tabs(el, items, value, onChange) {
  el.classList.add("tabs");
  el.setAttribute("role", "tablist");
  el.innerHTML = items.map(i => `<button type="button" role="tab" data-v="${esc(i.value)}" aria-selected="${i.value === value}">${esc(i.label)}</button>`).join("");
  el.querySelectorAll("button").forEach(b => b.addEventListener("click", () => {
    el.querySelectorAll("button").forEach(x => x.setAttribute("aria-selected", x === b));
    onChange(b.dataset.v);
  }));
}

export function legendRamp(colors, lo, hi) {
  return `<span class="key">${esc(lo)}</span><span class="ramp">${colors.map(c => `<i style="background:${c}"></i>`).join("")}</span><span class="key">${esc(hi)}</span>`;
}

// Re-render on resize (debounced) and on palette change
export function responsive(el, draw) {
  let w = 0, t;
  const ro = new ResizeObserver(() => {
    const nw = Math.round(el.clientWidth);
    if (nw && Math.abs(nw - w) > 4) { w = nw; clearTimeout(t); t = setTimeout(draw, 60); }
  });
  ro.observe(el);
  onPalette(draw);
}

/* ---------------------------------------------------------------- sharing */

async function inlineImages(svg) {
  const imgs = [...svg.querySelectorAll("image")];
  await Promise.all(imgs.map(async im => {
    const href = im.getAttribute("href");
    if (!href || href.startsWith("data:")) return;
    try {
      const txt = await (await fetch(href)).text();
      im.setAttribute("href", "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(txt))));
    } catch (e) { /* leave as link */ }
  }));
}

export async function downloadSvg(svgNode, filename) {
  const clone = svgNode.cloneNode(true);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("font-family", "Public Sans, Segoe UI, sans-serif");
  // colours set with CSS variables (var(--ink)...) only work inside the page: write the actual colours
  const src = [svgNode, ...svgNode.querySelectorAll("*")], dst = [clone, ...clone.querySelectorAll("*")];
  src.forEach((el, i) => {
    const cs = getComputedStyle(el), d = dst[i];
    for (const prop of ["fill", "stroke"]) if ((el.getAttribute(prop) || "").includes("var(")) d.setAttribute(prop, cs[prop]);
    if (el.tagName === "text" && !el.getAttribute("fill")) d.setAttribute("fill", cs.fill);
  });
  const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  const panel = getComputedStyle(document.documentElement).getPropertyValue("--panel").trim() || "#fff";
  bg.setAttribute("width", "100%"); bg.setAttribute("height", "100%"); bg.setAttribute("fill", panel);
  clone.insertBefore(bg, clone.firstChild);
  await inlineImages(clone);
  const blob = new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: filename + ".svg" });
  document.body.appendChild(a); a.click(); a.remove();
}

let dialog;
export function openShare({ title, view, query = {}, height = 620, svg, filename = "gsps-chart" }) {
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.className = "gsps-dialog";
    document.body.appendChild(dialog);
  }
  const q = { view, ...query, palette: paletteKey(), gov: isLocal ? "local" : null };
  const embedUrl = pageUrl("embed.html", q);
  const code = `<iframe src="${embedUrl}" title="${esc(title)}" width="100%" height="${height}" style="border:0" loading="lazy"></iframe>`;
  dialog.innerHTML = `
    <h3>Share this chart</h3>
    <div class="field-label">Link to this view</div>
    <div class="row"><input readonly value="${esc(location.href)}"><button class="btn-quiet" data-copy="0">Copy</button></div>
    <div class="field-label">Embed it in another page</div>
    <div class="row"><textarea readonly rows="3">${esc(code)}</textarea><button class="btn-quiet" data-copy="1">Copy</button></div>
    <div class="row" style="justify-content:space-between">
      ${svg ? `<button class="btn-quiet" data-dl>Download image (SVG)</button>` : "<span></span>"}
      <button class="btn-quiet" data-close>Close</button>
    </div>`;
  const fields = dialog.querySelectorAll("input, textarea");
  dialog.querySelectorAll("[data-copy]").forEach(b => b.addEventListener("click", async () => {
    const f = fields[+b.dataset.copy];
    try { await navigator.clipboard.writeText(f.value); } catch (e) { f.select(); document.execCommand("copy"); }
    b.textContent = "Copied";
  }));
  dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
  const dl = dialog.querySelector("[data-dl]");
  if (dl) dl.addEventListener("click", () => downloadSvg(typeof svg === "function" ? svg() : svg, filename));
  dialog.showModal();
}

export function shareButton(container, getOpts) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "btn-quiet"; b.textContent = "Share or embed";
  b.addEventListener("click", () => openShare(getOpts()));
  container.appendChild(b);
  return b;
}

export function showError(el, err) {
  console.error(err);
  el.innerHTML = `<div class="empty">The data didn't load: ${esc(err.message)}. If you opened the file directly from your computer, run <code>quarto preview</code> instead (browsers block data files opened from disk).</div>`;
}
