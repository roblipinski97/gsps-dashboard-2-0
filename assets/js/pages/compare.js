import { d3, loadMeta, loadHarmonised, loadWording, loadWorld, getJSON, params, setParams, fillSelect, segmented, tabs, pal, legendRamp,
  responsive, shareButton, pageUrl, showError, flagImg, plural, esc, countryMenu, regionMenu, isLocal, fmtInd, yearsText, runLegend, num, onPalette, staffNoun } from "../core.js";
import { drawColumns, drawRanked, drawMatrix, drawGroupGaps, drawScatter, drawIndicatorScatter, groupView, wordingList } from "../charts/crossCountry.js";
import { drawCoverage, drawCoverageScatter } from "../charts/coverage.js";
import { drawSurveyMap } from "../charts/surveyMap.js";
import { GROUPS, GROUP_LABEL } from "../charts/countryCharts.js";

// lower-case the first letter, but not of an acronym (GDP, WGI)
const lcFirst = t => (/^[A-Z]{2}/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));

const $ = id => document.getElementById(id);
const fmtDate = d => (d ? new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "");

try {
  const [meta, H, wording, world] = await Promise.all([loadMeta(), loadHarmonised(), loadWording(), loadWorld()]);
  const surveys = await getJSON("data/surveys.json").catch(() => ({ pending: [], other: [] }));
  const p = params();
  const items = meta.harmonised;
  const inMatrix = meta.countries.filter(c => items.some(h => (H.all.get(h.id) || []).some(r => r.country === c)));
  const inds = world.indicators.filter(i => i.n > 0);

  // Layout chosen by the reader: order of countries and questions, and which are hidden.
  // The full orders keep hidden ones in place, so an item added back returns where it was.
  const defRows = inMatrix.map(c => c.iso3), defCols = items.map(h => h.id);
  const list = k => (p.get(k) || "").split(",").filter(Boolean);
  const fullOrder = (saved, def) => { const s = saved.filter(x => def.includes(x)); return [...new Set([...s, ...def.filter(x => !s.includes(x))])]; };
  const layout = {
    rows: fullOrder(list("ro"), defRows),
    cols: fullOrder(list("co").map(Number), defCols),
    hc: new Set(list("hc").filter(x => meta.byIso.has(x))),
    hh: new Set(list("hh").map(Number).filter(x => defCols.includes(x)))
  };
  const isDefault = () => !layout.hc.size && !layout.hh.size && layout.rows.join() === defRows.join() && layout.cols.join() === defCols.join();

  const VIEWS = ["ranked", "columns", "groups", "scatter", "matrix", ...(isLocal ? [] : ["coverage"])];
  const state = {
    h: items.some(h => String(h.id) === p.get("h")) ? +p.get("h") : (items.find(h => h.label === "Job satisfaction") || items[0]).id,
    by: p.get("by") === "income" ? "income" : "region",
    hl: p.get("hl") || "",
    view: VIEWS.includes(p.get("view")) ? p.get("view") : "ranked",
    g: p.get("g") || "Gender",
    rel: p.get("rel") === "1",
    h2: items.some(h => String(h.id) === p.get("h2")) ? +p.get("h2") : (items.find(h => h.label === "Salary (satisfaction)") || items[1] || items[0]).id,
    reg: p.get("reg") || "",
    sc: p.get("sc") === "ind" ? "ind" : "items",
    ind: inds.some(i => i.code === p.get("ind")) ? p.get("ind") : (inds.find(i => i.code === "GOV_WGI_GE.SC") || inds[0] || {}).code,
    log: p.get("log") === "1" ? true : p.get("log") === "0" ? false : null,     // null: the indicator's own default
    cx: inds.some(i => i.code === p.get("cx")) ? p.get("cx") : (inds.find(i => i.code === "NY.GDP.PCAP.CD") || inds[0] || {}).code,
    cy: inds.some(i => i.code === p.get("cy")) ? p.get("cy") : "",              // second indicator (vertical axis): none to start with
    log2: p.get("log2") === "1" ? true : p.get("log2") === "0" ? false : null,
    cg: ["notgsps", "none"].includes(p.get("cg")) ? p.get("cg") : "",
    cs: p.get("cs") === "1",
    cm: p.get("cm") === "1"
  };
  const inReg = c => !state.reg || c.region === state.reg;
  const logOn = code => (state.log == null ? !!(world.indById.get(code) || {}).log : state.log);
  const log2On = code => (state.log2 == null ? !!(world.indById.get(code) || {}).log : state.log2);

  // controls
  const itemSel = $("item");
  fillSelect(itemSel, items.map(h => ({ value: h.id, label: `${h.label} (${h.n} countries)`, group: h.theme })), state.h);
  itemSel.addEventListener("change", () => { state.h = +itemSel.value; draw(); });

  regionMenu($("region"), [...meta.countries, ...(isLocal ? [] : world.countries)], state.reg, v => { state.reg = v; syncHl(); draw(); });

  segmented($("groupby"), [{ value: "region", label: "Region" }, { value: "income", label: "Income group" }], state.by,
    v => { state.by = v; draw(); });

  // highlight: a country menu with the flags inside it, narrowed to the region chosen
  const hlMenu = countryMenu($("hl"), meta.countries, state.hl, v => { state.hl = v; draw(); }, { none: "None" });
  const syncHl = () => hlMenu.setItems(meta.countries.filter(inReg));
  syncHl();

  tabs($("views"), [
    { value: "ranked", label: "Country ranking" },
    { value: "columns", label: "By region or income group" },
    { value: "groups", label: "By group of public servants" },
    { value: "scatter", label: "Scatter plot" },
    { value: "matrix", label: "All questions at once" },
    ...(isLocal ? [] : [{ value: "coverage", label: "Coverage" }])
  ], state.view, v => { state.view = v; draw(); });

  // by group: which group, and shares or gaps from each country's average
  $("group").addEventListener("change", () => { state.g = $("group").value; draw(); });
  segmented($("rel"), [{ value: "0", label: "Shares" }, { value: "1", label: "Relative to the country average" }], state.rel ? "1" : "0",
    v => { state.rel = v === "1"; draw(); });
  // scatter: another question, or a country indicator
  segmented($("sc-mode"), [{ value: "items", label: "Another question" }, { value: "ind", label: "Country socio-economic indicators" }], state.sc,
    v => { state.sc = v; draw(); });
  fillSelect($("item2"), items.map(h => ({ value: h.id, label: `${h.label} (${h.n} countries)`, group: h.theme })), state.h2);
  $("item2").addEventListener("change", () => { state.h2 = +$("item2").value; draw(); });
  const indOptions = inds.map(i => ({ value: i.code, label: i.label, group: i.group }));
  fillSelect($("ind"), indOptions, state.ind);
  $("ind").addEventListener("change", () => { state.ind = $("ind").value; state.log = null; draw(); });
  fillSelect($("cov-x"), indOptions, state.cx);
  $("cov-x").addEventListener("change", () => { state.cx = $("cov-x").value; state.log = null; draw(); });
  // the second indicator: empty to start with (flags along one line); picking "Nothing" again goes back to that
  fillSelect($("cov-y"), [{ value: "", label: "Nothing: flags along one line" }, ...indOptions], state.cy);
  $("cov-y").addEventListener("change", () => { state.cy = $("cov-y").value; state.log2 = null; draw(); });
  $("log").addEventListener("change", () => { state.log = $("log").checked; draw(); });
  $("log2").addEventListener("change", () => { state.log2 = $("log2").checked; draw(); });
  // coverage
  segmented($("cov-grey"), [{ value: "", label: "Nothing" }, { value: "notgsps", label: "Not in the GSPS" }, { value: "none", label: "No survey at all" }], state.cg,
    v => { state.cg = v; draw(); });
  $("cov-split").checked = state.cs;
  $("cov-split").addEventListener("change", () => { state.cs = $("cov-split").checked; draw(); });
  $("cov-map-on").addEventListener("click", () => { state.cm = !state.cm; draw(); });
  let covMap = null;
  $("cov-in").addEventListener("click", () => covMap && covMap.zoomBy(1.6));
  $("cov-out").addEventListener("click", () => covMap && covMap.zoomBy(1 / 1.6));
  $("cov-reset").addEventListener("click", () => covMap && covMap.reset());

  const restore = document.createElement("button");
  restore.type = "button"; restore.className = "btn-quiet"; restore.textContent = "Restore default";
  restore.addEventListener("click", () => {
    layout.rows = [...defRows]; layout.cols = [...defCols]; layout.hc.clear(); layout.hh.clear(); draw();
  });
  $("tools").appendChild(restore);

  const layoutQuery = () => ({
    hc: [...layout.hc].join(",") || null, hh: [...layout.hh].join(",") || null,
    ro: layout.rows.join() === defRows.join() ? null : layout.rows.join(","),
    co: layout.cols.join() === defCols.join() ? null : layout.cols.join(",")
  });
  const viewQuery = () => ({
    g: state.view === "groups" ? state.g : null, rel: state.view === "groups" && state.rel ? 1 : null,
    h2: state.view === "scatter" && state.sc === "items" ? state.h2 : null,
    sc: state.view === "scatter" && state.sc === "ind" ? "ind" : null,
    ind: state.view === "scatter" && state.sc === "ind" ? state.ind : null,
    cx: state.view === "coverage" ? state.cx : null, cg: state.view === "coverage" ? state.cg || null : null,
    cs: state.view === "coverage" && state.cs ? 1 : null, cm: state.view === "coverage" && state.cm ? 1 : null,
    cy: state.view === "coverage" && state.cy ? state.cy : null,
    log2: state.view === "coverage" && state.cy && state.log2 != null ? (state.log2 ? 1 : 0) : null,
    log: state.log == null ? null : state.log ? 1 : 0, reg: state.reg || null
  });
  shareButton($("tools"), () => ({
    title: "GSPS: " + (state.view === "coverage" ? "coverage" : meta.hById.get(state.h).label), view: "compare",
    query: { h: state.h, by: state.by, hl: state.hl, mode: state.view, ...layoutQuery(), ...viewQuery() },
    height: state.view === "matrix" ? 1000 : state.view === "coverage" && state.cs ? 1100 : state.view === "coverage" && state.cy ? 760 : 660,
    svg: () => $("chart").querySelector("svg"), filename: "gsps-" + (state.view === "coverage" ? "coverage" : meta.hById.get(state.h).short.replace(/\W+/g, "-").toLowerCase())
  }));

  const goCountry = c => { location.href = pageUrl("country.html", { c: c.iso3, h: state.view === "coverage" ? null : state.h }); };

  // reader's changes to the grid
  function onChange(ev) {
    const merge = (full, hidden, visible) => { let i = 0; return full.map(x => (hidden.has(x) ? x : visible[i++])); };
    if (ev.type === "hide-country") layout.hc.add(ev.iso);
    if (ev.type === "hide-item") layout.hh.add(ev.id);
    if (ev.type === "show-country") layout.hc.delete(ev.iso);
    if (ev.type === "show-item") layout.hh.delete(ev.id);
    if (ev.type === "order-countries") layout.rows = merge(layout.rows, new Set([...layout.hc, ...defRows.filter(x => !inReg(meta.byIso.get(x)))]), ev.order);
    if (ev.type === "order-items") layout.cols = merge(layout.cols, layout.hh, ev.order);
    draw();
  }

  function drawTray(showItems) {
    const hc = layout.rows.filter(x => layout.hc.has(x)).map(x => meta.byIso.get(x)).filter(inReg);
    const hh = showItems ? layout.cols.filter(x => layout.hh.has(x)).map(x => meta.hById.get(x)) : [];
    const box = $("tray");
    box.hidden = !hc.length && !hh.length;
    box.innerHTML =
      (hc.length ? `<div class="tray-row"><span class="field-label">Hidden countries</span>${hc.map(c => `<button type="button" class="chip" data-c="${c.iso3}" title="Add ${esc(c.name)} back">${flagImg(c, 16)}${esc(c.name)}<span class="plus" aria-hidden="true">+</span></button>`).join("")}</div>` : "") +
      (hh.length ? `<div class="tray-row"><span class="field-label">Hidden questions</span>${hh.map(h => `<button type="button" class="chip" data-h="${h.id}" title="Add “${esc(h.label)}” back">${esc(h.short)}<span class="plus" aria-hidden="true">+</span></button>`).join("")}</div>` : "");
    box.querySelectorAll("[data-c]").forEach(b => b.addEventListener("click", () => onChange({ type: "show-country", iso: b.dataset.c })));
    box.querySelectorAll("[data-h]").forEach(b => b.addEventListener("click", () => onChange({ type: "show-item", id: +b.dataset.h })));
  }

  const regionWords = () => (state.reg ? ` in ${state.reg}` : "");
  // where the country indicator comes from, and which years it covers among the countries shown
  function indCaption(ind, isos) {
    const yrs = isos.map(iso => { const c = world.byIso.get(iso); return c && c.v[ind.code] ? c.v[ind.code][1] : null; });
    const src = world.sources[ind.source] || { name: ind.source };
    const fetched = world.fetched[ind.source === "V-Dem" ? "V-Dem" : "World Bank"];
    return `<b>${esc(ind.short)}</b>: ${esc(ind.label)}${ind.note ? ` (${esc(ind.note)})` : ""}. Source: ${src.url ? `<a href="${esc(src.url)}" target="_blank" rel="noopener">${esc(src.name)}</a>` : esc(src.name)}` +
      (ind.source === "V-Dem" ? " (V-Dem dataset, version 16)" : "") + `; ${yearsText(yrs)}.` +
      ` Each country's latest value is used, so years can differ between countries` + (fetched ? `; values retrieved from the official source on ${fmtDate(fetched)} and refreshed about once a month when the dashboard is rebuilt.` : ".");
  }

  function setVisible() {
    const v = state.view, sc = v === "scatter";
    $("groupby-field").hidden = v !== "columns";
    $("item-field").hidden = v === "coverage";
    $("item").closest(".field").style.opacity = v === "matrix" ? 0.6 : 1;
    $("group-field").hidden = $("rel-field").hidden = v !== "groups";
    $("sc-mode-field").hidden = !sc;
    $("item2-field").hidden = !(sc && state.sc === "items");
    $("ind-field").hidden = !(sc && state.sc === "ind");
    $("cov-x-field").hidden = v !== "coverage";
    $("cov-y-field").hidden = !(v === "coverage" && !state.cm);
    $("log2-wrap").hidden = !(v === "coverage" && !state.cm && state.cy);
    $("log-label").textContent = v === "coverage" && !state.cm && state.cy ? "Log scale, horizontal" : "Log scale";
    $("cov-x-label").textContent = v === "coverage" && !state.cm && state.cy ? "Place the countries by (horizontal axis)" : "Place the countries by";
    $("log-field").hidden = !((sc && state.sc === "ind") || (v === "coverage" && !state.cm));
    $("cov-tools").hidden = v !== "coverage";
    $("cov-zoom").hidden = !(v === "coverage" && state.cm);
    $("cov-split").closest("label").hidden = state.cm;
    $("cov-split").nextElementSibling.textContent = state.cy ? "One plot per region" : "One row per region";
    $("cov-grey").closest(".grp").hidden = state.cm;
    $("cov-map-on").setAttribute("aria-pressed", state.cm);
    $("cov-map-on").textContent = state.cm ? "Show flags along an indicator" : "Show on a map";
    $("item-label").textContent = sc ? (state.sc === "ind" ? "Question (vertical axis)" : "First question (horizontal axis)") : "Question";
    $("pick").hidden = !(sc && state.sc === "items");
    $("ind-caption").hidden = !((sc && state.sc === "ind") || (v === "coverage" && !state.cm));
    $("wording-panel").style.display = ["ranked", "columns", "groups"].includes(v) ? "" : "none";
    restore.hidden = isDefault() || !["ranked", "columns", "matrix"].includes(v);
  }

  function draw() {
    setParams({ h: state.view === "coverage" ? null : state.h, by: state.by === "region" ? null : state.by, hl: state.hl, view: state.view === "ranked" ? null : state.view,
      ...layoutQuery(), ...viewQuery() });
    setVisible();
    window.dispatchEvent(new Event("gsps:view"));
    const item = meta.hById.get(state.h);
    const el = $("chart");
    el.style.overflowX = "";
    if (state.view === "coverage") return drawCoverageView(el);
    if (state.view === "groups") return drawGroupsView(item, el);
    if (state.view === "scatter") return state.sc === "ind" ? drawIndicatorView(item, el) : drawScatterView(item, el);
    const allRows = (H.all.get(state.h) || []).filter(r => inReg(r.country));
    const rows = allRows.filter(r => !layout.hc.has(r.country.iso3));
    const nHidden = allRows.length - rows.length;
    $("legend").innerHTML = legendRamp(pal().seq, pal().lowLabel, pal().highLabel) +
      `<span class="key" style="margin-left:8px">Colours show where a country sits among the ${state.view === "matrix" ? "countries asked each question" : plural(rows.length, "country", "countries")} shown.</span>`;
    drawTray(state.view === "matrix");

    if (state.view === "matrix") {
      $("title").textContent = "All comparable questions" + regionWords();
      $("subtitle").textContent = `Share of ${staffNoun()} giving the positive answer. Blank cells: the question wasn't asked there. Click a cell to compare countries on that question. Drag a country or a question to move it, or use × to hide it.`;
      const countries = layout.rows.filter(x => !layout.hc.has(x)).map(x => meta.byIso.get(x)).filter(inReg);
      const its = layout.cols.filter(x => !layout.hh.has(x)).map(x => meta.hById.get(x));
      drawMatrix(el, { items: its, allByItem: H.all, countries, selected: state.h, highlight: state.hl, editable: true, onChange,
        onPick: ({ h, c }) => { state.h = h; itemSel.value = h; if (c) { state.hl = c; hlMenu.value = c; } state.view = "columns"; $("views").querySelector('[data-v="columns"]').click(); } });
      $("note").textContent = `Numbers are percentages. The dark outline marks the question chosen above; the ${state.hl ? "red outline the highlighted country" : "highlighted country gets a red outline"}. Only questions comparable across countries appear here.`;
      return;
    }
    $("title").textContent = item.label;
    $("subtitle").innerHTML = `Share of ${staffNoun()}: <strong>${esc(item.short.toLowerCase())}</strong>. ${plural(rows.length, "country", "countries")}${regionWords()}${nHidden ? ` (${nHidden} hidden)` : ""}. Hover over a flag for the details, click it to open that country.`;
    if (!rows.length) { el.innerHTML = `<div class="empty">${allRows.length ? "All the countries asked this question are hidden. Add some back below." : `No country${regionWords()} asked this question.`}</div>`; wordingList($("wording"), { item, wording, meta }); return; }
    if (state.view === "ranked") {
      drawRanked(el, { rows, highlight: state.hl, item, wording: wording.get(state.h), onPick: goCountry });
      $("note").textContent = "Grey lines show 95% confidence intervals. The vertical line is the average of the countries shown (each country counts once).";
    } else {
      drawColumns(el, { rows, groupBy: state.by, highlight: state.hl, item, wording: wording.get(state.h), onPick: goCountry });
      $("note").textContent = "Each flag is one country. The coloured line runs from the lowest to the highest country in each group; the triangle marks the group's average (each country counts once). Surveys were run in different years: hover over a flag to see when.";
    }
    wordingList($("wording"), { item, wording, meta });
  }

  // By group of public servants: one row per country, its groups as dots (or as gaps from its average)
  function drawGroupsView(item, el) {
    const hidden = new Set([...layout.hc, ...meta.countries.filter(c => !inReg(c)).map(c => c.iso3)]);
    const v = groupView(H, state.h, state.g, { hidden, order: GROUPS });
    state.g = v.g;
    fillSelect($("group"), v.avail.map(g => ({ value: g, label: GROUP_LABEL[g] || g })), state.g);
    const label = GROUP_LABEL[state.g] || state.g;
    $("legend").innerHTML = v.legend + (state.rel ? `<span class="key" style="margin-left:10px">Country average:</span>${legendRamp(pal().seq, "lower", "higher")}`
      : `<span class="key" style="margin-left:10px"><span style="display:inline-block;width:2px;height:12px;background:var(--ink);opacity:.6"></span>all respondents</span>`);
    $("title").textContent = `${item.label}, by ${label.toLowerCase()}`;
    $("subtitle").innerHTML = state.rel
      ? `How far each group is from its country's average (all respondents, the centre line), on <strong>${esc(item.short.toLowerCase())}</strong>. The dot on the line is the country's average, coloured by how high it is among the ${plural(v.rows.length, "country", "countries")}; countries are sorted by their average.`
      : `Share of ${staffNoun()}: <strong>${esc(item.short.toLowerCase())}</strong>, by ${esc(label.toLowerCase())}, in ${plural(v.rows.length, "country", "countries")}${regionWords()}. The line spans the gap between the groups; countries are sorted by the size of the gap.`;
    $("tray").hidden = true;
    drawGroupGaps(el, { rows: v.rows, item, groupLabel: label, relative: state.rel, highlight: state.hl, colorOf: v.colorOf, onPick: goCountry });
    $("note").textContent = "Only countries that asked this question and report results by this group. Groups smaller than 10 people are not reported. Hover over a row for the exact shares and confidence intervals. Surveys were run in different years.";
    wordingList($("wording"), { item, wording, meta });
  }

  // Two questions against each other; countries can be left out
  function drawScatterView(item, el) {
    const yItem = meta.hById.get(state.h2);
    $("tray").hidden = true;
    const xs = new Map((H.all.get(state.h) || []).map(r => [r.country.iso3, r])), ys = new Map((H.all.get(state.h2) || []).map(r => [r.country.iso3, r]));
    const both = [...xs.keys()].filter(k => ys.has(k)).map(k => meta.byIso.get(k)).filter(inReg).sort((a, b) => a.name.localeCompare(b.name));
    const points = both.filter(c => !layout.hc.has(c.iso3)).map(c => ({ country: c, x: xs.get(c.iso3), y: ys.get(c.iso3) }));
    const r = points.length > 2 ? corr(points.map(q => q.x.m), points.map(q => q.y.m)) : null;
    $("legend").innerHTML = `<span class="key"><span style="display:inline-block;width:22px;border-top:1.5px dashed var(--ink-3)"></span>same share on both questions</span>`;
    $("title").textContent = `${item.label} and ${yItem.label}`;
    $("subtitle").innerHTML = state.h === state.h2 ? "Pick two different questions." :
      `${plural(points.length, "country", "countries")}${regionWords()} asked both questions${both.length > points.length ? ` (${both.length - points.length} left out below)` : ""}. Countries above the dashed line have a higher share on “${esc(yItem.short.toLowerCase())}” than on “${esc(item.short.toLowerCase())}”.` +
      (r != null ? ` Correlation across these countries: <strong>r = ${r.toFixed(2)}</strong>.` : "");
    drawScatter(el, { points, xItem: item, yItem, highlight: state.hl, onPick: goCountry });
    $("note").textContent = "Each flag is one country, nudged slightly where flags would overlap. Surveys were run in different years and the two questions can have different scales; hover over a flag for the exact shares.";
    $("pick").innerHTML = `<div class="tray-row"><span class="field-label">Countries shown</span>${both.map(c => `<button type="button" class="chip ${layout.hc.has(c.iso3) ? "off" : "on"}" data-c="${c.iso3}" aria-pressed="${!layout.hc.has(c.iso3)}" title="${layout.hc.has(c.iso3) ? "Show" : "Leave out"} ${esc(c.name)}">${flagImg(c, 16)}${esc(c.name)}</button>`).join("")}
      ${both.some(c => layout.hc.has(c.iso3)) ? `<button type="button" class="btn-quiet" id="pick-all">Show all</button>` : ""}</div>`;
    $("pick").querySelectorAll(".chip").forEach(b => b.addEventListener("click", () => onChange({ type: layout.hc.has(b.dataset.c) ? "show-country" : "hide-country", iso: b.dataset.c })));
    const all = $("pick-all"); if (all) all.addEventListener("click", () => { both.forEach(c => layout.hc.delete(c.iso3)); draw(); });
  }

  // A question against a country indicator (GDP, population, WGI, V-Dem, WWBI)
  function drawIndicatorView(item, el) {
    const ind = world.indById.get(state.ind);
    const log = logOn(ind.code);
    $("log").checked = log;
    $("tray").hidden = true;
    const rows = (H.all.get(state.h) || []).filter(r => inReg(r.country));
    const points = rows.map(r => { const w = world.byIso.get(r.country.iso3), v = w && w.v[ind.code]; return { country: r.country, x: v ? v[0] : null, xYear: v ? v[1] : null, y: r }; });
    const missing = points.filter(q => q.x == null || (log && q.x <= 0)).map(q => q.country.name);
    $("legend").innerHTML = `<span class="key"><span style="display:inline-block;width:22px;border-top:1.5px dashed var(--ink-3)"></span>straight-line fit${log ? " (on the log scale)" : ""}</span>`;
    $("title").textContent = `${item.label} and ${lcFirst(ind.short)}`;
    const res = drawIndicatorScatter(el, { points, ind, item, log, highlight: state.hl, onPick: goCountry });
    $("subtitle").innerHTML = `Share of ${staffNoun()}: <strong>${esc(item.short.toLowerCase())}</strong> (vertical axis), against <strong>${esc(ind.label)}</strong> (horizontal axis), in ${plural(res ? res.n : 0, "country", "countries")}${regionWords()}.` +
      (res && res.r != null && res.n > 3 ? ` Correlation across these countries${log ? " (with the indicator on the log scale)" : ""}: <strong>r = ${res.r.toFixed(2)}</strong>.` : "");
    $("note").textContent = `Each flag is one country, nudged slightly where flags would overlap. The survey results are from each country's survey in the GSPS (different years); hover over a flag for the years.` +
      (missing.length ? ` No value of this indicator for ${missing.join(", ")}.` : "");
    $("ind-caption").innerHTML = indCaption(ind, points.map(q => q.country.iso3));
  }

  // Coverage: every country in the world, placed along an indicator or on a map
  async function drawCoverageView(el) {
    $("tray").hidden = true;
    const ind = world.indById.get(state.cx);
    const countries = world.countries.filter(inReg);
    const n = d3.rollup(countries, v => v.length, c => c.s);
    const nIn = n.get("gsps") || 0, nOther = (n.get("other") || 0) + (n.get("pending") || 0), nNone = n.get("none") || 0;
    $("title").textContent = `Which countries have a survey of their public servants${regionWords()}`;
    $("subtitle").innerHTML = `${plural(countries.length, "country", "countries")}${regionWords()}: <strong>${nIn}</strong> in the GSPS, <strong>${nOther}</strong> with another civil service-wide survey known to the GSPS team, and <strong>${nNone}</strong> with no survey known.` +
      (state.cm ? " Hover over a country for its survey; scroll or use the buttons to zoom." : ` Countries placed by ${esc(lcFirst(ind.label))}. Hover over a flag for its survey; click a GSPS country to open it.`);
    if (state.cm) {
      $("legend").innerHTML = runLegend({ other: true }) + `<span class="key"><span class="sq" style="background:var(--land)"></span>No survey known</span>`;
      covMap = await drawSurveyMap(el, { meta, surveys, flags: false, focus: state.reg ? countries.map(c => c.iso3) : null, maxH: 620 });
      $("note").textContent = "Survey names, years and institutions for surveys outside the GSPS come from the GSPS team's search of public sources and may be incomplete. Circles mark small states.";
      return;
    }
    covMap = null;
    const log = logOn(ind.code);
    $("log").checked = log;
    const sw = (cls, label, n) => `<span class="key"><span class="sw ${cls}"></span>${label} (${n})</span>`;
    $("legend").innerHTML = sw("gsps", "In the GSPS", nIn) + (n.get("pending") ? sw("pending", "Being added to the GSPS", n.get("pending")) : "") +
      sw("other", "Another survey known", n.get("other") || 0) + sw("none", "No survey known", nNone);
    const src = "Surveys outside the GSPS come from the GSPS team's search of public sources (2026) and may be incomplete; hover over a flag for how strong the evidence of a survey is. Only countries are shown: the UN member states and Kosovo. Regions and income groups: World Bank classification.";
    const ind2 = state.cy ? world.indById.get(state.cy) : null;
    if (ind2) {
      const log2 = log2On(ind2.code);
      $("log2").checked = log2;
      $("subtitle").innerHTML = `${plural(countries.length, "country", "countries")}${regionWords()}: <strong>${nIn}</strong> in the GSPS, <strong>${nOther}</strong> with another civil service-wide survey known to the GSPS team, and <strong>${nNone}</strong> with no survey known.` +
        ` Countries placed by ${esc(lcFirst(ind.short))} (across) and ${esc(lcFirst(ind2.short))} (up)${state.cs ? ", one plot per region on the same scales" : ""}. Hover over a flag for its survey; click a GSPS country to open it.`;
      const res = drawCoverageScatter(el, { countries, ind, ind2, log, log2, grey: state.cg, split: state.cs, meta, surveys, highlight: state.hl, onPick: goCountry });
      const miss = res ? res.without : 0;
      $("note").textContent = `${miss ? `${miss} ${miss === 1 ? "country has" : "countries have"} no value of one of the two indicators and ${miss === 1 ? "is" : "are"} not shown. ` : ""}Flags are nudged slightly where they would overlap. ` + src;
      $("ind-caption").innerHTML = indCaption(ind, countries.map(c => c.iso3)) + "<br>" + indCaption(ind2, countries.map(c => c.iso3));
      return;
    }
    const res = drawCoverage(el, { countries, ind, log, grey: state.cg, split: state.cs, meta, surveys, highlight: state.hl, onPick: goCountry });
    $("note").textContent = `${res ? `${res.without} ${res.without === 1 ? "country has" : "countries have"} no value of this indicator and ${res.without === 1 ? "sits" : "sit"} on the right, under “no data”. ` : ""}` + src;
    $("ind-caption").innerHTML = indCaption(ind, countries.map(c => c.iso3));
  }

  function corr(xs, ys) {
    const mx = d3.mean(xs), my = d3.mean(ys);
    const sxy = d3.sum(xs, (v, i) => (v - mx) * (ys[i] - my)), sxx = d3.sum(xs, v => (v - mx) ** 2), syy = d3.sum(ys, v => (v - my) ** 2);
    return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
  }

  responsive($("chart"), draw);
  draw();
} catch (err) { showError($("chart"), err); }
