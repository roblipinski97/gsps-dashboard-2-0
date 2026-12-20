// Country results: the country's survey in short, every question by group of public servants, the gaps between
// groups, its institutions and regions, and its position among the other countries on the comparable questions.
// The written parts are worked out from the data, so they stay right when the baseline changes.
import { d3, loadMeta, loadCountry, loadHarmonised, getJSON, params, setParams, fillSelect, countryMenu, regionMenu, segmented, tabs, shareButton,
  pageUrl, showError, flagUrl, esc, num, pct, ciText, cleanQuestion, onPalette, plural, ordinalN, instInfo, instLabel, legendRamp, pal, isLocal } from "../core.js";
import { drawGlyphGrid, drawGaps, drawRegionMap, drawInstBars, drawStanding, drawTrend, GROUPS, GROUP_LABEL } from "../charts/countryCharts.js";
import { drawGlobe } from "../charts/globe.js";

const $ = id => document.getElementById(id);
const ALL_TOPICS = "__all";
const groupWord = g => ({ "Capital city location": "capital or province", "Contract status": "contract", Manager: "managers" }[g] || g.toLowerCase());

try {
  const [meta, H] = await Promise.all([loadMeta(), loadHarmonised()]);
  const p = params();
  const state = {
    c: meta.byIso.has(p.get("c")) ? p.get("c") : (meta.byIso.has("GBR") ? "GBR" : meta.countries[0].iso3),
    q: p.get("q"), h: p.get("h"), topic: p.get("topic"), ind: p.get("ind"),
    gap: p.get("gap") || "Gender", scope: p.get("scope") === "all" ? "all" : "topic",
    reg: "", y: +p.get("y") || null,                                     // region of the country menu; wave of a panel survey
    tq: (p.get("tq") || "").split(",").filter(Boolean), to: p.get("to") === "1"   // questions over time; other countries on it
  };
  let data, summary, panel = null;

  // region (all regions to start with), then the country: flags inside the menu only
  const cMenu = countryMenu($("country"), meta.countries, state.c, async v => { state.c = v; state.q = null; state.y = null; state.tq = []; await loadAndDraw(); });
  regionMenu($("region"), meta.countries, state.reg, async v => {
    state.reg = v;
    const list = meta.countries.filter(c => !v || c.region === v);
    cMenu.setItems(list);
    if (!list.some(c => c.iso3 === state.c)) { state.c = list[0].iso3; cMenu.value = state.c; state.q = null; state.y = null; state.tq = []; await loadAndDraw(); }
  });
  $("topic").addEventListener("change", () => { state.topic = $("topic").value; state.q = null; fillQuestions(); drawQuestion(); drawGapPanel(); });
  $("question").addEventListener("change", () => { state.q = $("question").value; drawQuestion(); drawGapPanel(); });
  segmented($("gap-scope"), [{ value: "topic", label: "This topic" }, { value: "all", label: "All questions" }], state.scope, v => { state.scope = v; drawGapPanel(); });

  shareButton($("tools"), () => ({
    title: `GSPS: ${data.country.name}, ${currentQ().indicator}`, view: "country",
    query: { c: state.c, q: currentQ().var }, height: 640,
    svg: () => composeGlyphSvg(), filename: `gsps-${state.c}-${currentQ().var}`.toLowerCase()
  }));

  const currentQ = () => data.questions.find(q => String(q.var) === String(state.q)) || data.questions[0];

  const inTopic = q => state.topic === ALL_TOPICS || q.topic === state.topic;
  function fillQuestions() {
    const qs = data.questions.filter(inTopic);
    const dup = d3.rollup(qs, v => v.length, q => q.indicator);
    fillSelect($("question"), qs.map(q => ({ value: q.var, label: dup.get(q.indicator) > 1 ? `${q.indicator} (${q.var})` : q.indicator,
      group: state.topic === ALL_TOPICS ? q.topic : undefined })), state.q);
    state.q = $("question").value;
  }

  // show another question in the panels above (from the gaps, the findings or the comparison with other countries)
  function showQuestion(q, gap) {
    state.q = q.var; if (state.topic !== ALL_TOPICS) state.topic = q.topic; if (gap) state.gap = gap;
    $("topic").value = state.topic; fillQuestions(); drawQuestion(); drawGapPanel();
    window.scrollTo({ top: $("qtext").getBoundingClientRect().top + scrollY - 90, behavior: "smooth" });
  }

  async function loadAndDraw(keep = null) {
    $("glyphs").innerHTML = `<div class="empty">Loading…</div>`;
    const c0 = meta.byIso.get(state.c);
    panel = c0.panel && c0.panel.length > 1 ? await getJSON(`data/panel/${c0.iso3}.json`).catch(() => null) : null;
    if (!panel || !panel.waves.some(w => w.year === state.y)) state.y = c0.year;
    data = await loadCountry(state.c, state.y !== c0.year ? state.y : null);
    summary = summarise(data);
    // another wave of the same survey: keep the question (same question across waves), else the same short label
    let q = keep ? (keep.canon && data.questions.find(x => x.canon === keep.canon)) || data.questions.find(x => x.indicator === keep.indicator && x.topic === keep.topic) : null;
    if (!q) q = data.questions.find(x => String(x.var) === String(state.q));
    if (!q && state.ind) q = data.questions.find(x => x.indicator === state.ind && (!state.topic || x.topic === state.topic));
    if (!q && state.h != null) q = data.questions.find(x => String(x.h) === String(state.h));
    if (!q) q = data.questions.find(x => x.h != null && x.rows.some(r => GROUPS.includes(r.group))) || data.questions[0];
    state.q = q.var; state.topic = q.topic; state.h = null; state.ind = null;
    document.title = `${data.country.name}: country results – Global Survey of Public Servants`;
    $("trend-panel").hidden = !panel;
    fillSelect($("topic"), [{ value: ALL_TOPICS, label: `All topics (${data.questions.length} questions)` }, ...data.topics.map(t => ({ value: t, label: t }))], state.topic);
    fillQuestions();
    drawHead();
    drawQuestion();
    drawGapPanel();
  }

  // Everything written about the country, worked out once per country
  function summarise(d) {
    const c = d.country;
    // the comparison with other countries uses the survey in the GSPS (not another wave of it)
    const lines = d.year ? [] : meta.harmonised.map(h => {
      const rows = H.all.get(h.id) || [];
      const me = rows.find(r => r.country === c);
      if (!me || rows.length < 4) return null;
      return { h, rows, me, rank: rows.filter(r => r.m > me.m).length + 1, pctile: rows.filter(r => r.m < me.m).length / (rows.length - 1) };
    }).filter(Boolean).sort((a, b) => b.pctile - a.pctile);
    const above = lines.filter(L => L.me.m > d3.median(L.rows, r => r.m)).length;
    // group differences where the 95% confidence intervals don't overlap
    const gaps = [];
    for (const q of d.questions) for (const g of GROUPS) {
      const rs = q.rows.filter(r => r.group === g);
      if (rs.length < 2) continue;
      const hi = d3.greatest(rs, r => r.m), lo = d3.least(rs, r => r.m);
      if (hi.lo != null && lo.hi != null && hi.lo <= lo.hi) continue;
      gaps.push({ q, g, hi, lo, d: hi.m - lo.m });
    }
    gaps.sort((a, b) => b.d - a.d);
    const topGaps = [], used = new Set();
    for (const x of gaps) { if (used.has(x.q.id)) continue; used.add(x.q.id); topGaps.push(x); if (topGaps.length >= 5) break; }
    const byGroup = [...d3.rollup(gaps, v => v.length, x => x.g)].sort((a, b) => b[1] - a[1]);
    // institutions: questions on which they differ most (range of the middle 80%, so a few extreme ones don't decide)
    const instQ = d.questions.map(q => {
      const rs = q.rows.filter(r => r.group === "Institution");
      if (rs.length < 5) return null;
      const v = rs.map(r => r.m).sort(d3.ascending);
      return { q, lo: d3.least(rs, r => r.m), hi: d3.greatest(rs, r => r.m), p10: d3.quantileSorted(v, 0.1), p90: d3.quantileSorted(v, 0.9) };
    }).filter(Boolean).sort((a, b) => (b.p90 - b.p10) - (a.p90 - a.p10));
    const hasInst = d.questions.some(q => q.rows.filter(r => r.group === "Institution").length >= 3);
    return { lines, above, topGaps, nGaps: gaps.length, byGroup, instQ, hasInst };
  }

  // the facts of the survey shown: the GSPS survey, or another wave of it
  function facts() {
    const c = data.country, w = panel && data.year ? panel.waves.find(x => x.year === data.year) : null;
    return w ? { year: w.year, mode: w.mode || c.mode, respondents: w.respondents, response_rate: w.response_rate, institutions: w.institutions,
      questions: data.questions.length, source: w.source } : { year: c.year, mode: c.mode, respondents: c.respondents, response_rate: c.response_rate,
      institutions: c.institutions ?? c.inst_n, questions: c.questions, source: c.source };
  }

  function drawHead() {
    const c = data.country, f = facts(), s = c.survey || {};
    // the survey's name in English (the country is in the menu above), its original name under it
    const name = s.en || s.orig || (isLocal ? "Survey of Local Government Employees" : "Survey of Public Servants");
    const orig = s.en && s.orig && s.orig !== s.en ? s.orig : "";
    const years = panel ? panel.waves.map(w => w.year).sort((a, b) => b - a) : null;
    const yearHtml = years ? `<select class="year-pick" id="year-pick" aria-label="Survey year: pick a wave">${years.map(y => `<option value="${y}"${y === f.year ? " selected" : ""}>${y}${y === c.year ? " (in the GSPS)" : ""}</option>`).join("")}</select>` : f.year;
    $("head").innerHTML = `${flagUrl(c) ? `<img class="big-flag" src="${flagUrl(c)}" alt="">` : ""}
      <div class="head-text"><div class="print-only note" style="margin:0">${esc(c.name)}</div>
      <div class="title-row"><h2 class="survey-name">${esc(name)}</h2><div class="panel-tools head-links no-print" id="links"></div></div>${orig ? `<div class="survey-orig">(${esc(orig)})</div>` : ""}
      <dl class="facts" style="margin-top:8px">
        <div><dt>Survey year${years ? ` <span class="year-note">· ${years.length} waves</span>` : ""}</dt><dd>${yearHtml}</dd></div>
        <div><dt>How it was run</dt><dd>${esc(f.mode || "–")}</dd></div>
        <div><dt>Respondents</dt><dd>${f.respondents ? num(f.respondents) : "–"}</dd></div>
        <div><dt>Response rate</dt><dd>${esc(f.response_rate || "–")}</dd></div>
        <div><dt>Institutions</dt><dd>${+f.institutions ? num(+f.institutions) : "–"}</dd></div>
        <div><dt>Questions</dt><dd>${num(f.questions)}</dd></div>
      </dl></div>`;
    const yp = $("year-pick");
    if (yp) yp.addEventListener("change", async () => { const keep = currentQ(); state.y = +yp.value; await loadAndDraw(keep); });
    $("links").innerHTML = (c.inst_n && !data.year ? `<a class="btn-quiet" href="${pageUrl("institutions.html", { c: c.iso3 })}">Institutions</a>` : "") +
      (c.other_level ? `<a class="btn-quiet" href="${pageUrl("country.html", { c: c.iso3, gov: isLocal ? "central" : "local" })}">${isLocal ? "Central government" : "Local governments"}</a>` : "") +
      (f.source ? `<a class="btn-quiet" href="${esc(f.source)}" target="_blank" rel="noopener">Survey report</a>` : "") +
      `<button class="btn-quiet" type="button" id="print">Print or save as PDF</button>`;
    $("print").addEventListener("click", () => window.print());
    // another wave: its own breakdowns, not those of the GSPS wave
    const waveGroups = data.year ? new Set(data.questions.flatMap(q => q.rows.map(r => r.group))) : null;
    const instN = data.year ? new Set(data.questions.flatMap(q => q.rows.filter(r => r.group === "Institution").map(r => r.cat))).size : c.inst_n;
    const groups = (waveGroups ? GROUPS.filter(g => waveGroups.has(g)) : c.groups.filter(g => GROUPS.includes(g))).map(groupWord);
    const { lines, above } = summary;
    $("lead").innerHTML = `${f.respondents ? num(f.respondents) : "The"} ${isLocal ? "local government employees" : "public servants"} in ${esc(c.name)} answered ${num(f.questions)} questions in ${f.year}.
      ${groups.length ? `Results are broken down by ${groups.join(", ")}` : "Results are available for all respondents only"}${instN ? `, and for ${plural(instN, "institution")}` : ""}.
      ${data.year ? `This is the ${f.year} wave of the survey; the comparisons with other countries use its ${c.year} wave, the one in the GSPS.` : lines.length ? `On ${plural(lines.length, "question")} that can be compared with other countries, ${esc(c.name)} is above the middle country on ${above}.` : "None of its questions can yet be compared directly with other countries."}`;
    drawCountryGlobe();
  }

  // the country on a globe, on the right of the box: as tall as the text beside it (from 170 to 340 pixels)
  let globeFor = null;
  function drawCountryGlobe(force = false) {
    const box = $("globe"), main = $("profile-main");
    if (!box || getComputedStyle(box).display === "none") return;
    const narrow = window.matchMedia("(max-width: 760px)").matches;
    const size = Math.round(narrow ? Math.min(220, box.clientWidth) : Math.max(170, Math.min(340, main.offsetHeight)));
    // redrawn for another country, or when the box changed size clearly (not for a few pixels, so the globe
    // and the text beside it can't keep resizing each other)
    if (!force && globeFor && globeFor.iso === data.country.iso3 && Math.abs(globeFor.size - size) < 16) return;
    globeFor = { iso: data.country.iso3, size };
    box.style.width = narrow ? "" : size + "px";
    drawGlobe(box, data.country.iso3, { size, label: `${data.country.name} on a globe` }).catch(e => console.error(e));
  }
  new ResizeObserver(() => { if (data) drawCountryGlobe(); }).observe($("profile-main"));

  function drawQuestion() {
    setParams({ c: state.c, q: state.q, h: null, topic: null, ind: null, gap: state.gap === "Gender" ? null : state.gap, scope: state.scope === "topic" ? null : state.scope,
      y: data.year || null, tq: state.tq.length ? state.tq.join(",") : null, to: state.to ? 1 : null });
    const q = currentQ(), cq = cleanQuestion(q.text);
    $("qtext").innerHTML = `${esc(cq.text)}<small>${esc(q.indicator)}${cq.note ? ` · ${esc(cq.note)}` : q.scale ? ` · scale ${esc(q.scale)}` : ""}</small>`;
    const hItem = q.h != null ? meta.hById.get(q.h) : null;
    $("qlinks").innerHTML = hItem ? `Comparable across countries: <a href="${pageUrl("compare.html", { h: q.h, hl: state.c })}">see ${esc(hItem.label)} in all ${hItem.n} countries</a>` : "Asked in this country only, or in a way that can't be compared directly with other countries.";
    const n = drawGlyphGrid($("glyphs"), q, { country: data.country });
    $("glyph-note").textContent = `Each figure stands for ${100 / n}% of the public servants in that group, so a block of ${n} is everyone. The box under it gives the exact share and how far it is from all respondents. Hover for 95% confidence intervals. Groups smaller than 10 people are not reported.`;
    drawInstPanel(q);
    drawRegions(q);
    drawStandingPanel(q);
    drawTrendPanel(q);
  }

  // Over time: surveys with several waves (the US FEVS). Up to five questions; with one comparable question, the
  // other countries that asked it appear as flags at their survey's year.
  function drawTrendPanel(q) {
    if (!panel) return;
    const byId = new Map(panel.items.map(it => [it.id, it]));
    const usable = panel.items.filter(it => it.y.length > 1);
    // the questions shown: chosen by the reader, else the question shown above (when it is in the panel)
    const auto = !state.tq.length;
    const ids = (auto ? [q.canon] : state.tq).filter(id => id && byId.has(id)).slice(0, 5);
    const series = ids.map((id, i) => ({ item: byId.get(id), color: pal().cat[i % pal().cat.length] }));
    const one = series.length === 1 ? series[0].item : null;
    const hItem = one && one.h != null ? meta.hById.get(one.h) : null;
    const others = hItem && state.to ? (H.all.get(hItem.id) || []).filter(r => r.country.iso3 !== data.country.iso3).map(r => ({ country: r.country, year: r.country.year, m: r.m })) : [];
    // the menu to add a question: every question with two waves or more, by topic
    const topics = d3.groups(usable.filter(it => !ids.includes(it.id)), it => it.topic || "Other");
    $("trend-add").innerHTML = `<option value="">${ids.length >= 5 ? "Five questions shown: remove one to add another" : "Choose a question…"}</option>` +
      topics.map(([t, its]) => `<optgroup label="${esc(t)}">${its.map(it => `<option value="${esc(it.id)}">${esc(it.indicator)} (${it.y[0]}–${it.y[it.y.length - 1]})</option>`).join("")}</optgroup>`).join("");
    $("trend-add").disabled = ids.length >= 5;
    $("trend-chips").innerHTML = series.map(s => `<span class="chip"><i style="background:${s.color}"></i>${esc(s.item.indicator)}<button type="button" data-id="${esc(s.item.id)}" aria-label="Remove ${esc(s.item.indicator)}" title="Remove">×</button></span>`).join("");
    $("trend-chips").querySelectorAll("button").forEach(b => b.addEventListener("click", () => {
      state.tq = ids.filter(id => id !== b.dataset.id); if (!state.tq.length) state.tq = ["-"]; drawQuestion();
    }));
    $("trend-oth").checked = state.to && !!hItem;
    $("trend-oth").disabled = !hItem;
    $("trend-others").classList.toggle("off", !hItem);
    $("trend-others").title = hItem ? `Flags of the other countries that asked “${hItem.label}”, at their survey's year` : "Only with one question that was asked in a comparable way in other countries";
    const first = panel.waves[0].year, last = panel.waves[panel.waves.length - 1].year;
    $("trend-sub").innerHTML = `${esc(data.country.survey && data.country.survey.en || "The survey")} ran ${panel.waves.length} times between ${first} and ${last}. Share of ${isLocal ? "employees" : "public servants"} giving the positive answer, with 95% confidence intervals; the dashed line is the year shown on this page (click a point to show another year).` +
      (auto && q.canon && byId.has(q.canon) ? " To start with, the question shown above." : "");
    drawTrend($("trend-chart"), { series, others, year: data.year || data.country.year, country: data.country,
      onYear: async yr => { const keep = currentQ(); state.y = yr; await loadAndDraw(keep); } });
    $("trend-note").textContent = (hItem && state.to ? `The flags are the other countries that asked “${hItem.label}”, at the year of their survey in the GSPS. ` : "") +
      "Questions are matched across waves when their wording stayed the same or changed only slightly; a few were asked only in some years. Scales of the other countries' questions can differ.";
  }
  $("trend-add").addEventListener("change", () => {
    const v = $("trend-add").value; if (!v) return;
    const cur = state.tq.filter(x => x !== "-");
    state.tq = (cur.length ? cur : [currentQ().canon].filter(Boolean)).concat(v).filter((x, i, a) => a.indexOf(x) === i).slice(0, 5);
    drawQuestion();
  });
  $("trend-oth").addEventListener("change", () => { state.to = $("trend-oth").checked; drawQuestion(); });

  // One SVG with all panels, for the download
  function composeGlyphSvg() {
    const svgs = [...$("glyphs").querySelectorAll("svg")];
    const ns = "http://www.w3.org/2000/svg", out = document.createElementNS(ns, "svg");
    const title = document.createElementNS(ns, "text");
    title.setAttribute("x", 0); title.setAttribute("y", 16); title.setAttribute("font-size", 15); title.setAttribute("font-weight", 700); title.setAttribute("fill", "var(--ink)");
    title.textContent = `${data.country.name}: ${currentQ().indicator}`;
    out.appendChild(title);
    let y = 32, W = 0;
    svgs.forEach(s => {
      const t = document.createElementNS(ns, "text");
      t.setAttribute("x", 0); t.setAttribute("y", y + 12); t.setAttribute("font-size", 13); t.setAttribute("font-weight", 700); t.setAttribute("fill", "var(--ink)");
      t.textContent = s.closest(".glyph-panel").querySelector("h3").textContent;
      out.appendChild(t);
      const g = document.createElementNS(ns, "g"); g.setAttribute("transform", `translate(0,${y + 20})`);
      g.innerHTML = s.innerHTML; out.appendChild(g);
      y += 20 + (+s.getAttribute("height")) + 18; W = Math.max(W, +s.getAttribute("width"));
    });
    out.setAttribute("width", W); out.setAttribute("height", y); out.setAttribute("viewBox", `0 0 ${W} ${y}`);
    return out;
  }

  function drawGapPanel() {
    const groups = GROUPS.filter(g => data.questions.some(q => q.rows.some(r => r.group === g)));
    if (!groups.includes(state.gap)) state.gap = groups[0];
    tabs($("gap-tabs"), groups.map(g => ({ value: g, label: GROUP_LABEL[g] || g })), state.gap, v => { state.gap = v; drawGapPanel(); });
    const qs = state.scope === "all" ? data.questions : data.questions.filter(inTopic);
    $("gaps-sub").textContent = state.scope === "all" || state.topic === ALL_TOPICS
      ? `All questions in ${data.country.name}, sorted by the gap between the highest and lowest group. Click a row to show it above.`
      : `Questions in the topic “${state.topic}”, sorted by the gap between the highest and lowest group. Click a row to show it above.`;
    if (!groups.length) { $("gaps").innerHTML = `<div class="empty">This survey has no breakdown by group.</div>`; $("gap-notes").innerHTML = ""; return; }
    drawGaps($("gaps"), { questions: qs, group: state.gap, selectedId: currentQ().id, onPick: q => showQuestion(q) });

    // the clearest differences in the whole survey, in words
    const { topGaps, nGaps, byGroup } = summary;
    $("gap-notes").innerHTML = topGaps.length ? `<h3>Clearest differences across all questions</h3>
      <p class="panel-sub">Counting only gaps where the 95% confidence intervals of the two groups don't overlap: ${plural(nGaps, "such difference")} in ${esc(data.country.name)}${byGroup.length > 1 ? `, more of them by ${esc(groupWord(byGroup[0][0]))} (${byGroup[0][1]}) than by any other group` : byGroup.length ? `, all by ${esc(groupWord(byGroup[0][0]))}` : ""}. The largest:</p>
      <ul class="gap-list">${topGaps.map((x, i) => `<li><strong>${esc(x.q.indicator)}</strong>, by ${esc(groupWord(x.g))}: ${esc(x.hi.cat)} ${pct(x.hi.m)}, ${esc(x.lo.cat)} ${pct(x.lo.m)} <span class="note">(${Math.round(x.d * 100)} points)</span>
        <button class="btn-link no-print" type="button" data-i="${i}">Show</button></li>`).join("")}</ul>`
      : `<p class="panel-sub">No clear differences between groups: the gaps are all within the margin of error.</p>`;
    $("gap-notes").querySelectorAll("button[data-i]").forEach(b => b.addEventListener("click", () => { const x = topGaps[+b.dataset.i]; showQuestion(x.q, x.g); }));
  }

  function drawInstPanel(q) {
    const panel = $("inst-panel"), c = data.country;
    if (!summary.hasInst) { panel.hidden = true; return; }
    panel.hidden = false;
    const insts = q.rows.filter(r => r.group === "Institution").map(r => ({ ...instInfo(c, r.cat), m: r.m, lo: r.lo, hi: r.hi }));
    $("inst-sub").textContent = insts.length >= 3
      ? `${q.indicator}: share of public servants in each of ${plural(insts.length, "institution")}, from the lowest to the highest. The dashed line is the whole public service. Click a bar to see that institution on every question.`
      : `${q.indicator}: no results by institution for this question.`;
    $("inst-legend").innerHTML = insts.length >= 3 ? legendRamp(pal().seq, pal().lowLabel, pal().highLabel) : "";
    drawInstBars($("inst-bars"), { insts, national: q.all, label: q.indicator,
      onPick: d => { location.href = pageUrl("institutions.html", { c: c.iso3, inst: d.name }); } });
    const rows = summary.instQ.slice(0, 5);
    $("inst-notes").innerHTML = rows.length ? `<h3>Questions on which ${esc(c.name)}'s institutions differ most</h3>
      <p class="panel-sub">Ranked by the range covered by the middle 80% of institutions, so that a few extreme ones don't decide.</p>
      <table class="gsps-table"><thead><tr><th>Question</th><th class="num">Middle 80% of institutions</th><th>Lowest</th><th>Highest</th></tr></thead><tbody>
      ${rows.map(x => `<tr><td><button class="btn-link" type="button" data-q="${esc(x.q.var)}">${esc(x.q.indicator)}</button></td><td class="num">${pct(x.p10)}–${pct(x.p90)}</td>
        <td>${esc(instLabel(c, x.lo.cat))} <strong>${pct(x.lo.m)}</strong></td><td>${esc(instLabel(c, x.hi.cat))} <strong>${pct(x.hi.m)}</strong></td></tr>`).join("")}
      </tbody></table><p class="note no-print"><a href="${pageUrl("institutions.html", { c: c.iso3 })}">Compare all of ${esc(c.name)}'s institutions</a></p>` : "";
    $("inst-notes").querySelectorAll("button[data-q]").forEach(b => b.addEventListener("click", () => showQuestion(data.questions.find(x => String(x.var) === b.dataset.q))));
  }

  async function drawRegions(q) {
    const rows = q.rows.filter(r => r.group === "Region");
    const panel = $("region-panel");
    if (!rows.length) { panel.hidden = true; return; }
    panel.hidden = false;
    $("region-sub").textContent = `${q.indicator}: share of public servants in each region of ${data.country.name}. Colours show where a region sits among the ${rows.length} regions.`;
    const res = await drawRegionMap($("region-map"), { country: data.country, rows, label: q.indicator });
    $("region-legend").innerHTML = res ? res.legend : "";
    const sorted = [...rows].sort((a, b) => b.m - a.m);
    $("region-table").innerHTML = `<table class="gsps-table"><thead><tr><th>Region</th><th class="num">Share</th><th class="num">95% CI</th></tr></thead><tbody>${
      sorted.map(r => `<tr><td>${esc(r.cat)}</td><td class="num"><span class="inline-track"><span style="width:${r.m * 100}%"></span></span>${pct(r.m)}</td><td class="num">${ciText(r)}</td></tr>`).join("")}</tbody></table>`;
  }

  function drawStandingPanel(q) {
    const { lines } = summary, c = data.country, sp = $("standing-panel");
    if (!lines.length) { sp.hidden = true; return; }
    sp.hidden = false;
    $("standing-sub").textContent = `Each row is a question asked in a comparable way elsewhere: the dots are the other countries, the flag is ${c.name}. Sorted from its strongest to its weakest position.` +
      (lines.length > 1 ? ` Its best relative position is on “${lines[0].h.short.toLowerCase()}” (${ordinalN(lines[0].rank)} of ${lines[0].rows.length}); its weakest on “${lines.at(-1).h.short.toLowerCase()}” (${ordinalN(lines.at(-1).rank)} of ${lines.at(-1).rows.length}).` : "") +
      ` Click a flag to show that question above.`;
    drawStanding($("standing"), { lines, country: c, selectedH: q.h,
      onPick: h => { const x = data.questions.find(y => y.h === h.id); if (x) showQuestion(x); } });
  }

  const redraw = () => { if (data) { drawQuestion(); drawGapPanel(); } };
  let lastW = 0;
  new ResizeObserver(() => { const w = $("glyphs").clientWidth; if (Math.abs(w - lastW) > 30) { lastW = w; redraw(); } }).observe($("glyphs"));
  onPalette(() => { redraw(); if (data) drawCountryGlobe(true); });
  await loadAndDraw();
} catch (err) { showError($("glyphs"), err); }
