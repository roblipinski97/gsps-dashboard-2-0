// Coverage: every country in the world as a flag, placed along a country indicator (GDP per capita to start with),
// in a beeswarm. Countries in the GSPS have large, solid flags; countries with some other known civil service-wide
// survey smaller flags with an orange ring, a little transparent; countries with no known survey the smallest,
// faint flags. Countries can be greyed out, split into one row per World Bank region, or shown on a map instead
// (drawSurveyMap in surveyMap.js).
import { d3, pal, svgFlag, withTip, esc, flagImg, num, surveyHtml, fmtInd, REGION_ORDER, regionIconUrl, themeKey, hlRing } from "../core.js";

export const COV_ORANGE = "#F08C2E";
export const STATUS = {
  gsps: { r: 11, ring: null, opacity: 1, label: "In the GSPS" },
  pending: { r: 8.5, ring: COV_ORANGE, opacity: 0.85, label: "Survey known, not in the GSPS yet" },
  other: { r: 8.5, ring: COV_ORANGE, opacity: 0.85, label: "Survey known, not in the GSPS" },
  none: { r: 6.5, ring: null, opacity: 0.45, label: "No survey known" }
};

// The card for one country: its survey (or surveys) and the indicator
export function coverageHtml(c, { meta, surveys, ind }) {
  const head = `<div class="tt-head">${flagImg(c)}${esc(c.name)}</div>`;
  const v = ind && c.v[ind.code];
  const stat = ind ? `<div class="tt-muted">${esc(ind.short)}: <b style="color:var(--ink)">${v ? fmtInd(v[0], ind) : "no data"}</b>${v ? ` (${v[1]})` : ""}</div>` : "";
  const others = (surveys.other || []).filter(s => s.iso3 === c.iso3);
  const list = arr => arr.map(s => {
    const name = s.en || s.orig;
    const facts = [s.year && `Year <b>${esc(s.year)}</b>`, s.inst && esc(s.inst)].filter(Boolean);
    return `<div class="sv-item">${name ? `<div class="tt-name">${esc(name)}</div>` : ""}${s.orig && s.en && s.orig !== s.en ? `<div class="tt-orig">${esc(s.orig)}</div>` : ""}${facts.length ? `<div class="tt-muted">${facts.join(" · ")}</div>` : ""}</div>`;
  }).join("");
  if (c.s === "gsps") {
    const mc = meta.byIso.get(c.iso3);
    return head + stat + `<div style="margin-top:6px">${surveyHtml(mc)}</div>` +
      (others.length ? `<div class="sv-also"><div class="tt-run"><span class="dot" style="background:${COV_ORANGE}"></span>Also: other ${others.length > 1 ? "surveys" : "survey"}</div>${list(others)}</div>` : "") +
      `<div class="tt-q">In the GSPS. Click to open its results.</div>`;
  }
  if (c.s === "pending") {
    const s = (surveys.pending || []).find(x => x.iso3 === c.iso3) || {};
    return head + stat + `<div class="tt-run" style="margin-top:6px"><span class="dot" style="background:${COV_ORANGE}"></span>In the GSPS; results not yet in this version of the data</div>${list([s])}`;
  }
  if (c.s === "other") {
    return head + stat + `<div class="tt-run" style="margin-top:6px"><span class="dot" style="background:${COV_ORANGE}"></span>Civil service-wide ${others.length > 1 ? "surveys" : "survey"} known, not in the GSPS</div>${list(others)}`;
  }
  return head + stat + `<div class="tt-muted" style="margin-top:6px">No civil service-wide survey of public servants known.</div>`;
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
  const xe = d3.extent(withV, val);
  if (!withV.length) { el.innerHTML = `<div class="empty">No country has “${esc(ind.short)}”.</div>`; return null; }
  const x = (log ? d3.scaleLog().domain([xe[0] / 1.15, xe[1] * 1.15]) : d3.scaleLinear().domain([Math.min(0, xe[0]), xe[1]]).nice()).range([m.l, W - m.r]);
  // rows: one for everyone, or one per region
  const regs = split ? REGION_ORDER.filter(r => countries.some(c => c.region === r)) : ["all"];
  const rowOf = c => (split ? c.region : "all");
  // flags: placed along x and nudged apart vertically (a force layout, each row on its own), so each row is as tall as its swarm
  const nodes = countries.map(c => {
    const st = STATUS[c.s] || STATUS.none, row = regs.indexOf(rowOf(c));
    const tx = has(c) ? x(val(c)) : W - noW / 2 - 6;
    const jit = ((c.iso3.charCodeAt(0) * 31 + c.iso3.charCodeAt(1) * 7 + c.iso3.charCodeAt(2)) % 97) / 97 - 0.5;   // the same layout every time
    return { c, st, r: c.iso3 === highlight ? st.r + 4 : st.r, tx, ty: row * 5000, x: tx, y: row * 5000 + jit * 6, row };
  });
  // the GSPS countries first, so they settle nearest the centre line
  const order = { gsps: 0, pending: 1, other: 1, none: 2 };
  nodes.sort((a, b) => order[a.c.s] - order[b.c.s] || d3.ascending(a.tx, b.tx));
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
  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H).attr("role", "img")
    .attr("aria-label", `Every country placed by ${ind.label}: countries in the GSPS, with another survey, or without a survey`);
  const defs = svg.append("defs");
  defs.append("filter").attr("id", "cov-desat").append("feColorMatrix").attr("type", "saturate").attr("values", 0);

  // axis
  let xt = x.ticks(log ? 8 : 7);
  if (log) {
    const span = Math.log10(xe[1] / xe[0]);
    xt = xt.filter(t => { const f = t / 10 ** Math.floor(Math.log10(t) + 1e-9); return span > 3 ? Math.abs(f - 1) < 1e-6 : [1, 2, 5].some(k => Math.abs(f - k) < 1e-6); });
  }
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
      const cy = y0[i] + rowH[i] / 2;
      svg.append("image").attr("href", regionIconUrl(r, themeKey() === "dark")).attr("x", 0).attr("y", cy - 13).attr("width", 26).attr("height", 26);
      const words = r.replace("Middle East, North Africa, Afghanistan & Pakistan", "Middle East, North Africa, Afghanistan & Pakistan").split(" ");
      const lines = []; let cur = "";
      for (const w of words) { if ((cur + " " + w).trim().length > 16 && cur) { lines.push(cur); cur = w; } else cur = (cur + " " + w).trim(); }
      lines.push(cur);
      const t = svg.append("text").attr("x", 32).attr("y", cy - (lines.length - 1) * 7).attr("dy", "0.32em").attr("font-size", 12).attr("font-weight", 600).attr("fill", "var(--ink)");
      lines.slice(0, 4).forEach((l, k) => t.append("tspan").attr("x", 32).attr("dy", k ? 14 : 0).text(l));
      const n = countries.filter(c => c.region === r), ng = n.filter(c => c.s === "gsps").length;
      t.append("tspan").attr("x", 32).attr("dy", 15).attr("font-size", 11).attr("font-weight", 400).attr("fill", "var(--ink-3)").text(`${ng} of ${n.length} in the GSPS`);
    });
  }

  const isGrey = c => (grey === "notgsps" && c.s !== "gsps") || (grey === "none" && c.s === "none");
  const draw = [...nodes].sort((a, b) => order[b.c.s] - order[a.c.s]);   // faint ones underneath
  const g = svg.append("g").selectAll("g.cov").data(draw).join("g").attr("class", "cov")
    .attr("transform", d => `translate(${d.x},${d.y})`)
    .attr("opacity", d => (isGrey(d.c) ? Math.min(0.35, d.st.opacity) : d.st.opacity))
    .attr("filter", d => (isGrey(d.c) ? "url(#cov-desat)" : null));
  g.each(function (d) {
    const sel = d3.select(this), hl = d.c.iso3 === highlight;
    const ring = hl ? hlRing() : d.st.ring && !isGrey(d.c) ? d.st.ring : d.c.s === "gsps" ? "var(--panel)" : "none";
    svgFlag(sel, d.c, d.r, { ring, ringWidth: hl ? 3.5 : d.st.ring ? 2.4 : d.c.s === "gsps" ? 1.5 : 0 });
  });
  g.filter(d => d.c.s === "gsps" || d.c.iso3 === highlight).raise();
  withTip(g, d => coverageHtml(d.c, { meta, surveys, ind }))
    .style("cursor", d => (d.c.s === "gsps" ? "pointer" : "default"))
    .on("click", (ev, d) => { if (d.c.s === "gsps" && onPick) onPick(d.c); });
  if (highlight) {
    const h = nodes.find(d => d.c.iso3 === highlight);
    if (h) svg.append("text").attr("x", h.x).attr("y", h.y - h.r - 6).attr("text-anchor", "middle").attr("font-size", 13).attr("font-weight", 800)
      .attr("letter-spacing", "0.04em").attr("fill", hlRing()).attr("paint-order", "stroke").attr("stroke", "var(--panel)").attr("stroke-width", 4)
      .style("pointer-events", "none").text(h.c.name.toUpperCase());
  }
  const counts = d3.rollup(countries, v => v.length, c => c.s);
  return { node: svg.node(), counts, withData: withV.length, without: without.length };
}
