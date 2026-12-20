// Quick tour: the "Tour" button in the menu opens a small window that goes through what is on the screen, a few
// steps at a time: each page, and each tab of a page, has its own 3-5 steps (the general ones, such as the menu and
// the colours, only on the Home page, so nothing is repeated). Move with the buttons or the arrow keys, close with
// x or Esc. A dot on the button marks a page or tab whose tour hasn't been opened yet in this browser.
// A step: { sel: the element to outline (none: the window stands in the middle of the page), title, text }.
// A step whose element is not on the page (hidden, or not in this view) is skipped.
import { isLocal } from "./core.js";

const $1 = s => document.querySelector(s);
const shown = el => !!el && el.getClientRects().length > 0 && el.getBoundingClientRect().height > 2;
const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const pressed = sel => ($1(`${sel} [aria-selected="true"], ${sel} [aria-pressed="true"]`) || {}).dataset || {};

/* ---------------------------------------------------------------------------------------------- what is on the screen */

const PAGES = { "": "home", "index.html": "home", "compare.html": "compare", "country.html": "country", "institutions.html": "institutions",
  "questions.html": "questions", "ask.html": "ask", "about.html": "about" };
const page = () => PAGES[location.pathname.split("/").pop()] || "home";
// the page, and its tab and sub-tab where it has them
export function tourKey() {
  const p = page();
  if (p === "compare") {
    const v = pressed("#views").v || "ranked";
    if (v === "scatter") return `compare:scatter:${pressed("#sc-mode").v || "items"}`;
    if (v === "coverage") return `compare:coverage:${$1("#cov-map-on[aria-pressed='true']") ? "map" : "flags"}`;
    return `compare:${v}`;
  }
  if (p === "institutions") return `institutions:${pressed("#mode").v || "inside"}`;
  if (p === "country") return `country${$1("#trend-panel:not([hidden])") ? ":panel" : ""}`;
  return p;
}

/* ---------------------------------------------------------------------------------------------- the steps */

const COMMON_COMPARE = [
  { sel: "#item-field", title: "The question", text: "Only questions asked in a comparable way in several countries are listed, grouped by theme. The number in brackets is how many countries asked it." },
  { sel: ".f-region", title: "One region at a time", text: "Choose a World Bank region to keep only its countries in the chart, or All regions for every country." }
];
const STEPS = {
  home: [
    { sel: ".gov-switch", title: "Central or local governments", text: "Most surveys are of public servants in national (central) government. A few countries have also surveyed local governments: switch here, and every page shows that set of surveys instead." },
    { sel: ".scrolly-frame", title: "The data in one picture", text: "Scroll down: the map turns into the countries, sized by how many people answered, then their regions, institutions, and finally how satisfied public servants are with their pay and their job." },
    { sel: ".hero-actions .jump", title: "Straight to a country", text: "Pick a country to open its results." },
    { sel: ".navbar .navbar-nav", title: "The pages", text: "Compare countries puts countries side by side; Country results shows everything about one survey; Institutions compares ministries and agencies; Questions searches every question; Ask the data answers questions typed in plain words." },
    { sel: ".palette-switch", title: "Colours and this tour", text: "A light or dark background and two colour schemes, remembered as you move between pages. Each page and tab has its own short tour under this button." }
  ],
  "compare:ranked": [...COMMON_COMPARE,
    { sel: "#chart", title: "Countries from highest to lowest", text: "Each row is a country: the dot is the share of public servants giving the positive answer, the grey line its 95% confidence interval. The vertical line is the average of the countries shown." },
    { sel: "#hl-field", title: "Follow one country", text: "A highlighted country is marked in every view of this page, and kept when you switch tabs." }],
  "compare:columns": [...COMMON_COMPARE,
    { sel: "#chart", title: "Countries by region or income group", text: "Each flag is a country, in a column for its region or income group (named at the top). The coloured line runs from the lowest to the highest country, the triangle marks the group's average. Hover over a flag for the survey and the exact share." },
    { sel: "#groupby", title: "Regions or income groups", text: "Switch the columns between World Bank regions and income groups." },
    { sel: "#hl-field", title: "Spot one country", text: "The highlighted country gets a larger flag with a red ring and its name in capitals." }],
  "compare:groups": [
    { sel: "#group-field", title: "Which group", text: "Compare women and men, age groups, managers, contract types and more, in every country that reports them." },
    { sel: "#chart", title: "Gaps inside each country", text: "One row per country: each dot is a group, the line spans the gap between them. Countries are sorted from the largest gap to the smallest." },
    { sel: "#rel-field", title: "Shares or differences", text: "Show the shares themselves, or how far each group is from its country's average." }],
  "compare:scatter:items": [
    { sel: "#sc-mode", title: "Two questions, or a question and the country", text: "Plot one question against another, or against facts about the countries: income, population, governance, democracy and the size of the public sector." },
    { sel: "#item2-field", title: "The second question", text: "The first question is on the horizontal axis, this one on the vertical axis." },
    { sel: "#chart", title: "Each flag is one country", text: "Above the dashed line, a country does better on the second question than on the first. The correlation across the countries is in the text above the chart." },
    { sel: "#pick", title: "Leave countries out", text: "Click a country to take it out of the chart, and again to bring it back." }],
  "compare:scatter:ind": [
    { sel: "#sc-mode", title: "The question against the country", text: "The share of public servants on the chosen question (vertical axis) against a fact about each country (horizontal axis)." },
    { sel: "#ind-field", title: "Country indicators", text: "GDP per capita, population, the six Worldwide Governance Indicators, V-Dem measures of democracy and impartial administration, and the World Bank's Worldwide Bureaucracy Indicators (wage bill, public employment)." },
    { sel: "#log-field", title: "Log scale", text: "Spreads out countries bunched at the low end, as with population or GDP." },
    { sel: "#ind-caption", title: "Where the numbers come from", text: "The official source of the indicator and the year of the data: always the latest year available for each country, so years can differ." }],
  "compare:matrix": [
    { sel: "#chart", title: "Every comparable question at once", text: "Rows are countries, columns are questions; each cell is a percentage, coloured by where the country sits on that question. Blank cells: the question wasn't asked there." },
    { sel: "#chart svg .crow", title: "Rearrange it", text: "Drag a country or a question to move it, or use × to hide it. Hidden ones wait in the lists under the grid; Restore default puts everything back." },
    { sel: "#tools", title: "Share it as you arranged it", text: "The link and the embed code keep your order and the hidden rows and columns." }],
  "compare:coverage:flags": [
    { sel: "#cov-x-field", title: "Every country in the world", text: "All countries (the UN member states and Kosovo), placed along this indicator: GDP per capita to start with, or population, governance and the other country indicators." },
    { sel: "#cov-y-field", title: "Two indicators at once", text: "Pick a second indicator to turn the flags into a scatter plot; choose “Nothing” to go back to one line of flags." },
    { sel: "#chart", title: "Who has a survey", text: "Large flags with a thin dark ring: countries in the GSPS. Smaller flags with a red ring: a civil service-wide survey is known but not in the GSPS. The smallest, faint flags: no survey known. Hover over a flag for its survey and how strong the evidence of it is." },
    { sel: "#cov-tools", title: "Look at the gaps", text: "Grey out the countries outside the GSPS, or those with no survey at all; split the countries by region (one row, or one small plot, each); or switch to a map." }],
  "compare:coverage:map": [
    { sel: "#chart", title: "The same on a map", text: "Countries coloured by their survey: in the GSPS (run by the GSPS consortium or by the national government), another survey known, or none. Scroll or use the buttons to zoom; hover for the survey." },
    { sel: ".f-region", title: "Zoom to a region", text: "Choosing a region zooms the map to it." },
    { sel: "#cov-tools", title: "Back to the flags", text: "Switch back to the flags along an indicator." }],
  country: [
    { sel: ".toolbar", title: "Pick a survey", text: "Narrow the list of countries to a World Bank region, then choose the country, the topic and the question." },
    { sel: "#head", title: "The survey", text: "Its name (and its name in the original language), when and how it was run and how many people answered. Where a survey ran several times, pick another year here." },
    { sel: "#glyphs", title: "Each group of public servants", text: "Each block of figures is one group: the coloured figures are the share giving the positive answer. The box under it gives the share and how far it is from all respondents." },
    { sel: "#gap-panel", title: "Where the groups differ most", text: "Every question of the survey, sorted by the gap between groups. Click a row to show that question above." }],
  "country:panel": [
    { sel: "#head", title: "The survey and its waves", text: "This survey ran several times: pick a year here to see that wave's results on the whole page." },
    { sel: "#trend-panel", title: "Over time", text: "How the answers moved from one wave to the next. Add up to five questions to compare them." },
    { sel: "#trend-others", title: "Other countries", text: "With one comparable question, the flags of the other countries that asked it appear at their survey's year and share." },
    { sel: "#glyphs", title: "Each group of public servants", text: "Each block of figures is one group: the coloured figures are the share giving the positive answer." }],
  "institutions:inside": [
    { sel: "#tb-inside", title: "One country's institutions", text: "Choose a country (with its region), which questions to show, and find one institution by name." },
    { sel: "#chart", title: "Each dot is an institution", text: "One row per question. The bands hold the middle 50%, 80% and 95% of institutions; pick an institution and a line follows it from row to row." }],
  "institutions:across": [
    { sel: "#tb-across", title: "Across countries", text: "One comparable question: one row per country, each dot an institution." },
    { sel: "#chart", title: "How much lies within countries", text: "Wide rows mean institutions of the same government differ a lot; the text above says how much of all the variation is within countries." }],
  questions: [
    { sel: "#q", title: "Search every question", text: "Type a word or two: promotion, harassment, training. The search covers question texts, topics and countries." },
    { sel: ".toolbar .f-country, .toolbar .f-region", title: "Narrow it down", text: "Keep one region or one country, or only the questions comparable across countries." },
    { sel: "#results", title: "Results", text: "The share of all respondents giving the positive answer, with links to the country's results and to the comparison across countries." }],
  ask: [
    { sel: "#ask-form, .ask-form", title: "Ask in plain words", text: "For example: “Do women and men differ in job satisfaction?” The answer uses only figures from the data, with a chart and links." },
    { sel: ".chips", title: "Or start from an example", text: "Click one of these to see the kind of questions it understands." }],
  about: [
    { sel: ".download-card", title: "Download the data", text: "Every result in the dashboard, as one file." },
    { sel: "#countries, #ct", title: "Countries and surveys", text: "Who ran each survey, when, and how many people answered. Click a column heading to sort." }]
};

/* ---------------------------------------------------------------------------------------------- remembering what was seen */

const SEEN = "gsps-tour-seen";
const seen = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN) || "[]")); } catch (e) { return new Set(); } };
const markSeen = k => { try { const s = seen(); s.add(k); localStorage.setItem(SEEN, JSON.stringify([...s])); } catch (e) { /* no storage */ } };
const stepsFor = k => (STEPS[k] || STEPS[k.split(":").slice(0, 2).join(":")] || STEPS[page()] || STEPS.home);

// the dot on the Tour button: on while the tour of what is on the screen hasn't been opened
export function watchTour(btn) {
  const upd = () => btn.classList.toggle("is-new", !seen().has(tourKey()));
  upd();
  document.addEventListener("click", () => setTimeout(upd, 60), true);
  window.addEventListener("gsps:view", upd);
}

/* ---------------------------------------------------------------------------------------------- the window */

let S = null;

export function startTour(button) {
  if (S) return;
  const key = tourKey();
  markSeen(key);
  if (button) button.classList.remove("is-new");
  let steps = stepsFor(key);
  if (isLocal && page() === "home") steps = steps.map(s => s.sel === ".gov-switch" ? { ...s, title: "Local governments", text: "You are looking at surveys of local governments. Switch back to central governments here: every page then shows the national surveys." } : s);

  const dim = document.createElement("div"); dim.className = "tour-dim";
  const spot = document.createElement("div"); spot.className = "tour-spot";
  const pop = document.createElement("div"); pop.className = "tour-pop";
  pop.setAttribute("role", "dialog"); pop.setAttribute("aria-modal", "false"); pop.setAttribute("aria-labelledby", "tour-title");
  document.body.append(dim, spot, pop);

  S = { steps, i: -1, el: null, dim, spot, pop, button, raf: 0 };
  const onKey = ev => {
    if (!S) return;
    if (ev.key === "Escape") { ev.preventDefault(); close(); return; }
    const typing = ev.target.closest && ev.target.closest("input, textarea, select, [contenteditable]") && !pop.contains(ev.target);
    if (typing) return;
    if (ev.key === "ArrowRight") { ev.preventDefault(); go(S.i + 1, 1); }
    if (ev.key === "ArrowLeft") { ev.preventDefault(); go(S.i - 1, -1); }
  };
  const onMove = () => { if (S && !S.raf) S.raf = requestAnimationFrame(() => { S.raf = 0; place(); }); };
  S.off = () => { removeEventListener("keydown", onKey, true); removeEventListener("scroll", onMove); removeEventListener("resize", onMove); };
  addEventListener("keydown", onKey, true);
  addEventListener("scroll", onMove, { passive: true });
  addEventListener("resize", onMove);
  dim.addEventListener("click", close);
  // only the steps whose part of the page is there now
  S.steps = steps.filter(st => target(st) !== undefined);
  if (!S.steps.length) S.steps = [{ title: "This page", text: "Hover over any chart for the details; most charts have a Share or embed button to send or download them." }];
  go(0, 1);
}

function target(step) {
  if (!step.sel) return null;
  for (const s of step.sel.split(/,\s*/)) {
    const el = [...document.querySelectorAll(s)].find(shown);
    if (el) return el;
  }
  return undefined;
}

function go(i, dir) {
  if (!S) return;
  const { steps } = S;
  while (i >= 0 && i < steps.length) {
    const el = target(steps[i]);
    if (el !== undefined) { show(i, el); return; }
    i += dir;
  }
  if (i >= steps.length) close();
}

function show(i, el) {
  const st = S.steps[i];
  S.i = i; S.el = el;
  const n = S.steps.length, last = i === n - 1;
  S.pop.innerHTML =
    `<div class="tour-top"><span class="tour-count">${i + 1} of ${n}</span>` +
    `<button type="button" class="tour-x" aria-label="Close the tour" title="Close the tour">×</button></div>` +
    `<h3 id="tour-title">${st.title}</h3><p>${st.text}</p>` +
    `<div class="tour-nav"><button type="button" class="btn-quiet tour-prev"${i === 0 ? " disabled" : ""}>← Back</button>` +
    `<span class="tour-dots" aria-hidden="true">${S.steps.map((s, k) => `<i${k === i ? ' class="on"' : ""}></i>`).join("")}</span>` +
    `<button type="button" class="btn-solid tour-next">${last ? "Done" : "Next →"}</button></div>`;
  S.pop.querySelector(".tour-x").addEventListener("click", close);
  S.pop.querySelector(".tour-prev").addEventListener("click", () => go(S.i - 1, -1));
  S.pop.querySelector(".tour-next").addEventListener("click", () => (last ? close() : go(S.i + 1, 1)));
  S.dim.classList.toggle("on", !el);
  S.spot.classList.toggle("on", !!el);
  if (el && !el.closest("#quarto-header, .navbar")) scrollTo(el.getBoundingClientRect());
  place();
  setTimeout(place, reduce ? 0 : 420);
  S.pop.querySelector(".tour-next").focus({ preventScroll: true });
}

// bring the element into view under the menu, with room for the window under it when it is short
function scrollTo(r) {
  const navH = (document.getElementById("quarto-header") || {}).offsetHeight || 64;
  const room = innerHeight - navH, popH = Math.min(S.pop.offsetHeight || 220, 320), h = r.bottom - r.top;
  const y = h + popH + 40 < room ? r.top - navH - Math.max(16, (room - h - popH - 24) / 2) : r.top - navH - 16;
  if (Math.abs(y) < 8) return;
  window.scrollTo({ top: Math.max(0, scrollY + y), behavior: reduce ? "auto" : "smooth" });
}

function place() {
  if (!S) return;
  const pop = S.pop, el = S.el, M = 12, W = pop.offsetWidth, H = pop.offsetHeight;
  if (!el) {
    pop.style.left = `${Math.round((innerWidth - W) / 2)}px`;
    pop.style.top = `${Math.round(Math.max(M, (innerHeight - H) / 2))}px`;
    return;
  }
  const r = el.getBoundingClientRect(), pad = 6;
  const top = Math.max(r.top - pad, 2), bottom = Math.min(r.bottom + pad, innerHeight - 2);
  const left = Math.max(r.left - pad, 2), right = Math.min(r.right + pad, innerWidth - 2);
  Object.assign(S.spot.style, { top: `${top}px`, left: `${left}px`, width: `${Math.max(0, right - left)}px`, height: `${Math.max(0, bottom - top)}px` });
  let y, x = Math.min(Math.max(M, left), innerWidth - W - M);
  if (bottom + M + H <= innerHeight - M) y = bottom + M;
  else if (top - M - H >= M) y = top - M - H;
  else { y = innerHeight - H - M; x = innerWidth - W - M; }
  pop.style.left = `${Math.round(x)}px`;
  pop.style.top = `${Math.round(Math.max(M, y))}px`;
}

function close() {
  if (!S) return;
  const s = S;
  S = null;
  s.off();
  if (s.raf) cancelAnimationFrame(s.raf);
  s.dim.remove(); s.spot.remove(); s.pop.remove();
  if (s.button) s.button.focus({ preventScroll: true });
}
