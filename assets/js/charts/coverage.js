// Coverage: every country in the world (UN member states and Kosovo) as a flag, placed along a country indicator
// (GDP per capita to start with) in a beeswarm, or against a second indicator in a scatter plot. Countries in the
// GSPS have large flags with a thin dark ring; countries with some other known civil service-wide survey smaller
// flags with a red ring, a little transparent; countries with no known survey the smallest, faint flags. Countries
// can be greyed out, split by World Bank region (one row each, or one small scatter plot each), or shown on a map
// instead (drawSurveyMap in surveyMap.js).
import { d3, svgFlag, withTip, esc, flagImg, surveyHtml, fmtInd, REGION_ORDER, regionIconUrl, themeKey, hlRing } from "../core.js";

// rings: CSS variables, so they follow the light or dark background (see .gsps.scss: --cov-gsps, --cov-other)
export const COV_GSPS = "var(--cov-gsps)";
export const COV_OTHER = "var(--cov-other)";
export const COV_ORANGE = COV_OTHER;   // old name, kept for the pages that import it
export const STATUS = {
  gsps: { r: 11, ring: COV_GSPS, ringWidth: 1.3, opacity: 1, label: "In the GSPS" },
  pending: { r: 11, ring: COV_GSPS, ringWidth: 1.3, dash: "2.5 2", opacity: 1, label: "Being added to the GSPS" },
  other: { r: 7.5, ring: COV_OTHER, ringWidth: 1.8, opacity: 0.72, label: "Survey known, not in the GSPS" },
  none: { r: 6, ring: null, ringWidth: 0, opacity: 0.42, label: "No survey known" }
};
const ORDER = { gsps: 0, pending: 0, other: 1, none: 2 };

// How sure the GSPS team is that a survey exists ('Evidence' in the partners spreadsheet)
const EVIDENCE = { High: ["strong", 4], Moderate: ["moderate", 3], Low: ["low", 2], Minimal: ["circumstantial", 1] };
function evidenceHtml(list) {
  const best = list.map(s => EVIDENCE[s && s.ev]).filter(Boolean).sort((a, b) => b[1] - a[1])[0];
  if (!best) return "";
  const pips = [1, 2, 3, 4].map(i => `<i class="${i <= best[1] ? "on" : ""}"></i>`).join("");
  return `<div class="tt-ev">Available evidence of a survey: <b>${best[0]}</b><span class="ev-pips" aria-hidden="true">${pips}</span></div>`;
}

// The card for one country: its survey (or surveys) and the indicator(s)
export function coverageHtml(c, { meta, surveys, ind, ind2 = null }) {
  const head = `<div class="tt-head">${flagImg(c)}${esc(c.name)}</div>`;
  const statOf = i => {
    if (!i) return "";
    const v = c.v[i.code];
    return `<div class="tt-muted">${esc(i.short)}: <b style="color:var(--ink)">${v ? fmtInd(v[0], i) : "no data"}</b>${v ? ` (${v[1]})` : ""}</div>`;
  };
  const stat = statOf(ind) + statOf(ind2);
  const others = (surveys.other || []).filter(s => s.iso3 === c.iso3);
  const list = arr => arr.map(s => {
    const name = s.en || s.orig;
    const facts = [s.year && `Year <b>${esc(s.year)}</b>`, s.inst && esc(s.inst)].filter(Boolean);
    return `<div class="sv-item">${name ? `<div class="tt-name">${esc(name)}</div>` : ""}${s.orig && s.en && s.orig !== s.en ? `<div class="tt-orig">${esc(s.orig)}</div>` : ""}${facts.length ? `<div class="tt-muted">${facts.join(" · ")}</div>` : ""}</div>`;
  }).join("");
  const dot = col => `<span class="dot" style="background:${col}"></span>`;
  if (c.s === "gsps") {
    const mc = meta.byIso.get(c.iso3);
    return head + stat + `<div style="margin-top:6px">${surveyHtml(mc)}</div>` +
      (others.length ? `<div class="sv-also"><div class="tt-run">${dot(COV_OTHER)}Also: other ${others.length > 1 ? "surveys" : "survey"}</div>${list(others)}</div>` : "") +
      `<div class="tt-q">In the GSPS. Click to open its results.</div>`;
  }
  if (c.s === "pending") {
    const s = (surveys.pending || []).find(x => x.iso3 === c.iso3) || {};
    return head + stat + `<div style="margin-top:6px">${evidenceHtml([s])}</div><div class="tt-run">${dot(COV_GSPS)}Being added to the GSPS; results not in this version of the data yet</div>${list([s])}`;
  }
  if (c.s === "other") {
    return head + stat + `<div style="margin-top:6px">${evidenceHtml(others)}</div><div class="tt-run">${dot(COV_OTHER)}Not in the GSPS</div>${list(others)}`;
  }
  return head + stat + `<div class="tt-muted" style="margin-top:6px">No civil service-wide survey of public servants known.</div>`;
}

// One flag in its coverage style (size, ring, transparency); k scales the flag (small multiples)
function flagMarks(svg, nodes, { grey, highlight, k = 1 }) {
  const isGrey = c => (grey === "notgsps" && c.s !== "gsps") || (grey === "none" && c.s === "none");
  const draw = [...nodes].sort((a, b) => ORDER[b.c.s] - ORDER[a.c.s]);   // faint ones underneath
  const g = svg.append("g").selectAll("g.cov").data(draw).join("g").attr("class", "cov")
    .attr("transform", d => `translate(${d.x},${d.y})`)
    .attr("opacity", d => (isGrey(d.c) ? Math.min(0.35, d.st.opacity) : d.st.opacity))
    .attr("filter", d => (isGrey(d.c) ? "url(#cov-desat)" : null));
  g.each(function (d) {
    const sel = d3.select(this), hl = d.c.iso3 === highlight;
    const ring = hl ? hlRing() : d.st.ring && !isGrey(d.c) ? d.st.ring : d.c.s === "gsps" ? "var(--line)" : "none";
    const fm = svgFlag(sel, d.c, d.r, { ring, ringWidth: hl ? 3.5 : d.st.ringWidth * Math.max(0.8, k) || 0 });
    if (d.st.dash && !hl && !isGrey(d.c)) fm.select("circle.ring").attr("stroke-dasharray", d.st.dash);
  });
  g.filter(d => d.c.s === "gsps" || d.c.s === "pending" || d.c.iso3 === highlight).raise();
  return g;
}
function nodeOf(c, k, highlight) {
  const st = STATUS[c.s] || STATUS.none;
  const r = st.r * k;
  return { c, st, r: c.iso3 === highlight ? r + 4 * k : r };
}
function highlightLabel(svg, nodes, highlight) {
  if (!highlight) return;
  const h = nodes.find(d => d.c.iso3 === highlight);
  if (h) svg.append("text").attr("x", h.x).attr("y", h.y - h.r - 6).attr("text-anchor", "middle").attr("font-size", 13).attr("font-weight", 800)
    .attr("letter-spacing", "0.04em").attr("fill", hlRing()).attr("paint-order", "stroke").attr("stroke", "var(--panel)").attr("stroke-width", 4)
    .style("pointer-events", "none").text(h.c.name.toUpperCase());
}
// a scale for one indicator: log (with a little room at both ends) or linear from zero where the values allow
function scaleFor(vals, log) {
  const e = d3.extent(vals);
  return log ? d3.scaleLog().domain([e[0] / 1.15, e[1] * 1.15]) : d3.scaleLinear().domain([Math.min(0, e[0]), e[1]]).nice();
}
// ticks of a log scale: powers of ten when it spans many, else 1-2-5
function ticksOf(s, log, n) {
  let t = s.ticks(n);
  if (log) {
    const [a, b] = s.domain(), span = Math.log10(b / a);
    t = t.filter(v => { const f = v / 10 ** Math.floor(Math.log10(v) + 1e-9); return span > 3 ? Math.abs(f - 1) < 1e-6 : [1, 2, 5].some(k => Math.abs(f - k) < 1e-6); });
  }
  return t;
}
function regionLabel(svg, r, x, cy, countries, { maxChars = 16, size = 26 } = {}) {
  svg.append("image").attr("href", regionIconUrl(r, themeKey() === "dark")).attr("x", x).attr("y", cy - size / 2).attr("width", size).attr("height", size);
  const words = r.split(" "), lines = []; let cur = "";
  for (const w of words) { if ((cur + " " + w).trim().length > maxChars && cur) { lines.push(cur); cur = w; } else cur = (cur + " " + w).trim(); }
  lines.push(cur);
  const tx = x + size + 6;
  const t = svg.append("text").attr("x", tx).attr("y", cy - (lines.length - 1) * 7).attr("dy", "0.32em").attr("font-size", 12).attr("font-weight", 600).attr("fill", "var(--ink)");
  lines.slice(0, 4).forEach((l, k) => t.append("tspan").attr("x", tx).attr("dy", k ? 14 : 0).text(l));
  const n = countries.filter(c => c.region === r), ng = n.filter(c => c.s === "gsps").length;
  t.append("tspan").attr("x", tx).attr("dy", 15).attr("font-size", 11).attr("font-weight", 400).attr("fill", "var(--ink-3)").text(`${ng} of ${n.length} in the GSPS`);
}
function baseSvg(el, W, H, label) {
  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", label);
  svg.append("defs").append("filter").attr("id", "cov-desat").append("feColorMatrix").attr("type", "saturate").attr("values", 0);
  return svg;
}
function wire(g, { meta, surveys, ind, ind2, onPick }) {
  withTip(g, d => coverageHtml(d.c, { meta, surveys, ind, ind2 }))
    .style("cursor", d => (d.c.s === "gsps" ? "pointer" : "default"))
    .on("click", (ev, d) => { if (d.c.s === "gsps" && onPick) onPick(d.c); });
}

// countries: world.countries already filtered (region); ind: indicator; grey: "" | "notgsps" | "none"; split: one row per region
export function drawCoverage(el, { countries, ind, log = false, grey = "", split = false, meta, surveys, highlight, onPick }) {
  el.innerHTML = "";
  el.style.overflowX = "";
  const W = Math.max(340, el.clientWidth);
  const val = c => (c.v[ind.code] ? c.v[ind.code][0] : null);
  const has = c => { const v = val(c); return v != null && isFinite(v) && (!log || v > 0); };
  const withV = countries.filter(has), without = countries.filter(c => !has(c));
  const noW = without.length ? 92 : 0;
  const m = { t: 14, r: 18 + noW, b: 46, l: split ? 150 : 18 };
  if (!withV.length) { el.innerHTML = `<div class="empty">No country has “${esc(ind.short)}”.</div>`; return null; }
  const x = scaleFor(withV.map(val), log).range([m.l, W - m.r]);
  // rows: one for everyone, or one per region
  const regs = split ? REGION_ORDER.filter(r => countries.some(c => c.region === r)) : ["all"];
  const rowOf = c => (split ? c.region : "all");
  // flags: placed along x and nudged apart vertically (a force layout, each row on its own), so each row is as tall as its swarm
  const nodes = countries.map(c => {
    const n = nodeOf(c, 1, highlight), row = regs.indexOf(rowOf(c));
    const tx = has(c) ? x(val(c)) : W - noW / 2 - 6;
    const jit = ((c.iso3.charCodeAt(0) * 31 + c.iso3.charCodeAt(1) * 7 + c.iso3.charCodeAt(2)) % 97) / 97 - 0.5;   // the same layout every time
    return { ...n, tx, ty: row * 5000, x: tx, y: row * 5000 + jit * 6, row };
  });
  // the GSPS countries first, so they settle nearest the centre line
  nodes.sort((a, b) => ORDER[a.c.s] - ORDER[b.c.s] || d3.ascending(a.tx, b.tx));
  const sim = d3.forceSimulation(nodes)
    .force("x", d3.forceX(d => d.tx).strength(1))
    .force("y", d3.forceY(d => d.ty).strength(d => (d.c.s === "gsps" ? 0.09 : 0.05)))
    .force("c", d3.forceCollide(d => d.r + 1.2).iterations(3)).stop();
  for (let i = 0; i < 260; i++) sim.tick();
  const ext = regs.map((r, i) => {
    const ns = nodes.filter(d => d.row === i);
    return ns.length ? [d3.min(ns, d => d.y - d.r), d3.max(ns, d => d.y + d.r)] : [-10, 10];
  });
  const rowH = ext.map(e => Math.max(split ? 86 : 120, e[1] - e[0] + (split ? 18 : 30)));
  const y0 = [m.t]; rowH.forEach((h, i) => y0.push(y0[i] + h));
  nodes.forEach(d => { const e = ext[d.row]; d.y = d.y - (e[0] + e[1]) / 2 + y0[d.row] + rowH[d.row] / 2; });
  const H = y0[regs.length] + m.b;
  const svg = baseSvg(el, W, H, `Every country placed by ${ind.label}: countries in the GSPS, with another survey, or without a survey`);

  // axis
  const xt = ticksOf(x, log, log ? 8 : 7);
  svg.append("g").selectAll("line").data(xt).join("line").attr("x1", x).attr("x2", x).attr("y1", m.t).attr("y2", H - m.b).attr("stroke", "var(--line-2)");
  svg.append("g").selectAll("text").data(xt).join("text").attr("x", x).attr("y", H - m.b + 18).attr("text-anchor", "middle").attr("font-size", 12).attr("fill", "var(--ink-3)").text(t => fmtInd(t, ind, { short: true }));
  svg.append("text").attr("x", (m.l + W - m.r) / 2).attr("y", H - 8).attr("text-anchor", "middle").attr("font-size", 13).attr("font-weight", 600).attr("fill", "var(--ink)")
    .text(`${ind.short}${log ? " (log scale)" : ""} →`);
  if (noW) {
    const nx = W - noW / 2 - 6;
    svg.append("line").attr("x1", W - noW - 4).attr("x2", W - noW - 4).attr("y1", m.t).attr("y2", H - m.b).attr("stroke", "var(--line)").attr("stroke-dasharray", "3 3");
    svg.append("text").attr("x", nx).attr("y", H - m.b + 18).attr("text-anchor", "middle").attr("font-size", 12).attr("fill", "var(--ink-3)").text("no data");
  }
  // region rows
  if (split) {
    regs.forEach((r, i) => {
      if (i) svg.append("line").attr("x1", 0).attr("x2", W).attr("y1", y0[i]).attr("y2", y0[i]).attr("stroke", "var(--line)");
      regionLabel(svg, r, 0, y0[i] + rowH[i] / 2, countries);
    });
  }
  const g = flagMarks(svg, nodes, { grey, highlight });
  wire(g, { meta, surveys, ind, onPick });
  highlightLabel(svg, nodes, highlight);
  const counts = d3.rollup(countries, v => v.length, c => c.s);
  return { node: svg.node(), counts, withData: withV.length, without: without.length };
}

// Two indicators at once: a scatter plot of every country (or one small scatter plot per region, on the same scales)
export function drawCoverageScatter(el, { countries, ind, ind2, log = false, log2 = false, grey = "", split = false, meta, surveys, highlight, onPick }) {
  el.innerHTML = "";
  el.style.overflowX = "";
  const W = Math.max(340, el.clientWidth);
  const vx = c => (c.v[ind.code] ? c.v[ind.code][0] : null), vy = c => (c.v[ind2.code] ? c.v[ind2.code][0] : null);
  const ok = (v, lg) => v != null && isFinite(v) && (!lg || v > 0);
  const pts = countries.filter(c => ok(vx(c), log) && ok(vy(c), log2));
  const without = countries.filter(c => !pts.includes(c));
  if (!pts.length) { el.innerHTML = `<div class="empty">No country has both “${esc(ind.short)}” and “${esc(ind2.short)}”.</div>`; return null; }
  const regs = split ? REGION_ORDER.filter(r => pts.some(c => c.region === r)) : ["all"];
  const cols = split ? (W >= 940 ? 3 : W >= 600 ? 2 : 1) : 1;
  const gapX = 22, gapY = 14, top = 26, bottom = 40;
  const pw = (W - (cols - 1) * gapX) / cols;
  const ph = split ? Math.round(Math.max(230, Math.min(300, pw * 0.74))) : Math.round(Math.max(380, Math.min(600, W * 0.55)));
  const m = { t: split ? 54 : 12, r: 14, b: 26, l: 54 };
  const nRows = Math.ceil(regs.length / cols);
  const H = top + nRows * ph + (nRows - 1) * gapY + bottom;
  const k = split ? 0.74 : 0.92;   // flag size
  const xs = scaleFor(pts.map(vx), log), ys = scaleFor(pts.map(vy), log2);
  const svg = baseSvg(el, W, H, `Every country with both indicators: ${ind.label} against ${ind2.label}`);
  // the vertical axis title, once, top left; the horizontal one at the bottom
  svg.append("text").attr("x", 0).attr("y", 14).attr("font-size", 13).attr("font-weight", 600).attr("fill", "var(--ink)")
    .text(`↑ ${ind2.short}${log2 ? " (log scale)" : ""}`);
  svg.append("text").attr("x", W / 2).attr("y", H - 8).attr("text-anchor", "middle").attr("font-size", 13).attr("font-weight", 600).attr("fill", "var(--ink)")
    .text(`${ind.short}${log ? " (log scale)" : ""} →`);
  const allNodes = [];
  regs.forEach((r, i) => {
    const px = (i % cols) * (pw + gapX), py = top + Math.floor(i / cols) * (ph + gapY);
    const x = xs.copy().range([px + m.l, px + pw - m.r]), y = ys.copy().range([py + ph - m.b, py + m.t]);
    const G = svg.append("g");
    if (split) {
      G.append("rect").attr("x", px).attr("y", py).attr("width", pw).attr("height", ph).attr("rx", 8).attr("fill", "none").attr("stroke", "var(--line)");
      // the region: icon and name (up to two lines) on the left, how many of its countries are in the GSPS on the right
      G.append("image").attr("href", regionIconUrl(r, themeKey() === "dark")).attr("x", px + 8).attr("y", py + 8).attr("width", 22).attr("height", 22);
      const nAll = countries.filter(c => c.region === r), nIn = nAll.filter(c => c.s === "gsps").length;
      const cnt = `${nIn} of ${nAll.length} in the GSPS`, room = Math.max(14, Math.floor((pw - 50 - cnt.length * 6.2 - 12) / 6.6));
      const words = r.split(" "), lines = []; let cur = "";
      for (const w of words) { if ((cur + " " + w).trim().length > room && cur) { lines.push(cur); cur = w; } else cur = (cur + " " + w).trim(); }
      lines.push(cur);
      const t = G.append("text").attr("x", px + 36).attr("y", py + 20).attr("dy", "0.32em").attr("font-size", 12).attr("font-weight", 600).attr("fill", "var(--ink)");
      lines.slice(0, 2).forEach((l, j) => t.append("tspan").attr("x", px + 36).attr("dy", j ? 14 : 0).text(j === 1 && lines.length > 2 ? l + "…" : l));
      G.append("text").attr("x", px + pw - 10).attr("y", py + 20).attr("dy", "0.32em").attr("text-anchor", "end").attr("font-size", 11).attr("fill", "var(--ink-3)").text(cnt);
    }
    const xt = ticksOf(x, log, split ? 4 : 7), yt = ticksOf(y, log2, split ? 4 : 6);
    G.append("g").selectAll("line").data(xt).join("line").attr("x1", x).attr("x2", x).attr("y1", py + m.t).attr("y2", py + ph - m.b).attr("stroke", "var(--line-2)");
    G.append("g").selectAll("line").data(yt).join("line").attr("x1", px + m.l).attr("x2", px + pw - m.r).attr("y1", y).attr("y2", y).attr("stroke", "var(--line-2)");
    G.append("g").selectAll("text").data(xt).join("text").attr("x", x).attr("y", py + ph - m.b + 16).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", "var(--ink-3)").text(t => fmtInd(t, ind, { short: true }));
    G.append("g").selectAll("text").data(yt).join("text").attr("x", px + m.l - 6).attr("y", y).attr("dy", "0.32em").attr("text-anchor", "end").attr("font-size", 11).attr("fill", "var(--ink-3)").text(t => fmtInd(t, ind2, { short: true }));
    // flags at their values, nudged apart a little where they would sit on top of each other
    const nodes = pts.filter(c => !split || c.region === r).map(c => {
      const n = nodeOf(c, k, highlight), tx = x(vx(c)), ty = y(vy(c));
      return { ...n, tx, ty, x: tx, y: ty };
    });
    nodes.sort((a, b) => ORDER[a.c.s] - ORDER[b.c.s]);
    const sim = d3.forceSimulation(nodes).force("x", d3.forceX(d => d.tx).strength(0.6)).force("y", d3.forceY(d => d.ty).strength(0.6))
      .force("c", d3.forceCollide(d => d.r * 0.9 + 0.6).iterations(2)).stop();
    for (let t = 0; t < 120; t++) sim.tick();
    const x0 = px + m.l, x1 = px + pw - m.r, y0 = py + m.t, y1 = py + ph - m.b;
    nodes.forEach(d => { d.x = Math.max(x0 + d.r * 0.5, Math.min(x1 - d.r * 0.5, d.x)); d.y = Math.max(y0 + d.r * 0.5, Math.min(y1 - d.r * 0.5, d.y)); });
    const g = flagMarks(G, nodes, { grey, highlight, k });
    wire(g, { meta, surveys, ind, ind2, onPick });
    allNodes.push(...nodes);
  });
  highlightLabel(svg, allNodes, highlight);
  return { node: svg.node(), shown: pts.length, without: without.length, withoutNames: without.map(c => c.name) };
}
