// Charts for one country: person-icon panels by group, gaps across questions, institutions, regional map,
// and the country's position among the others on the comparable questions.
import { d3, pal, rankColor, withTip, pct, pts, ciText, esc, catColor, getJSON, feature, legendRamp, svgFlag, flagImg, ordinalN, isLocal } from "../core.js";
export { feature };

/* --------------------------------------------------------- person icons */
// A small bust; three hair variants so a block of icons reads as a crowd, not a pattern.
const HEAD = "M8,1.6 a3.9,3.9 0 1,0 0.01,0 z";
const BODY = "M1.6,18 C1.6,12.6 4.4,10.4 8,10.4 C11.6,10.4 14.4,12.6 14.4,18 Z";
const HAIR = [
  "",
  "M4.3,4.4 C4.6,1.4 11.4,1.4 11.7,4.4 C10.4,3.2 8.6,2.9 7.2,3.6 C6.2,4 5.1,4.1 4.3,4.4 Z",          // short
  "M3.9,6.2 C3.4,0.6 12.6,0.6 12.1,6.2 L12.6,9.6 C11.6,9.2 11.6,7.4 11.6,5.6 C10,4.4 6,4.4 4.4,5.6 C4.4,7.4 4.4,9.2 3.4,9.6 Z", // long
  "M8,-1.2 a1.9,1.9 0 1,0 0.01,0 z M4.4,4 C4.8,1.6 11.2,1.6 11.6,4 C10,3 6,3 4.4,4 Z"                 // bun
];
const variant = i => [0, 1, 2, 1, 3, 0, 2, 1, 3, 2, 0, 1, 3, 2, 1, 0, 2, 3, 1, 2][i % 20];

// line: an outline (head and body), so that empty figures stand out from the page
function person(g, i, fill, hairFill, line) {
  const out = sel => (line ? sel.attr("stroke", line).attr("stroke-width", 0.8).attr("vector-effect", "non-scaling-stroke") : sel);
  out(g.append("path").attr("d", BODY).attr("fill", fill));
  out(g.append("path").attr("d", HEAD).attr("fill", fill));
  const v = HAIR[variant(i)];
  if (v) g.append("path").attr("d", v).attr("fill", hairFill);
}

// Groups in the order they are shown; age and tenure (several bands each) go in their own row at the bottom.
export const GROUPS_TOP = ["Gender", "Education", "Manager", "Contract status", "Capital city location"];
export const GROUPS_BOTTOM = ["Age", "Tenure"];
export const GROUPS = [...GROUPS_TOP, ...GROUPS_BOTTOM];
export const GROUP_LABEL = { "Capital city location": "Capital or province", Manager: "Managers", "Contract status": "Contract" };

// One panel: for each category a block of n people (50, or 100 when there are few groups), 10 per row,
// filled from the bottom to the share answering positively (each person = 100/n %). Each category has the
// colour of its place in the group (the first category of every group the same colour, and so on);
// all respondents are grey.
export function drawGlyphPanel(el, { group, rows, all, showAll = true, n = 50 }) {
  el.innerHTML = "";
  const cats = showAll && all ? [{ ...all, cat: "All respondents", isAll: true }, ...rows] : rows;
  const W = Math.max(140, el.clientWidth);
  const k = cats.length, colW = W / k;
  const cols = 10, nRows = Math.ceil(n / cols);
  const s = Math.min(0.95, Math.max(0.4, (colW - 14) / (cols * 16 + (cols - 1) * 1.8)));   // icon scale
  const iw = 16 * s, ih = 18 * s, gx = 1.8 * s, gy = 2.2 * s;
  const gridW = cols * iw + (cols - 1) * gx, gridH = nRows * ih + (nRows - 1) * gy;
  const labH = (k === 1 && cats[0].isAll) ? 4 : 30, boxH = 46;
  const H = labH + gridH + 10 + boxH;
  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H).attr("role", "img")
    .attr("aria-label", `${group}: ${cats.map(c => `${c.cat} ${pct(c.m)}`).join(", ")}`);
  const P = pal();
  const maxM = d3.max(rows, r => r.m);
  const uid = Math.random().toString(36).slice(2, 7);

  cats.forEach((c, ci) => {
    const x0 = ci * colW + (colW - gridW) / 2;
    const G = svg.append("g").attr("transform", `translate(${x0},0)`).style("cursor", "default");
    // label (up to two lines)
    const words = String(c.cat).split(" "), lines = [""];
    words.forEach(w => { const L = lines[lines.length - 1]; if ((L + " " + w).trim().length * 6.3 > colW - 4 && L) lines.push(w); else lines[lines.length - 1] = (L + " " + w).trim(); });
    if (c.isAll && k === 1) lines.length = 0;
    const t = G.append("text").attr("x", gridW / 2).attr("y", lines.length > 1 ? 10 : 20).attr("text-anchor", "middle")
      .attr("font-size", 12).attr("font-weight", c.isAll ? 400 : 600).attr("fill", c.isAll ? "var(--ink-2)" : "var(--ink)");
    lines.slice(0, 2).forEach((l, i) => t.append("tspan").attr("x", gridW / 2).attr("dy", i ? 13 : 0).text(l));

    const filled = Math.max(0, Math.min(n, c.m * n));
    const fill = c.isAll ? P.all : catColor(c.pos ?? ci), dark = d3.color(fill).darker(0.9), edge = d3.color(fill).darker(0.6).formatHex();
    for (let i = 0; i < n; i++) {
      const row = nRows - 1 - Math.floor(i / cols), col = i % cols;          // fill from the bottom row up
      const g = G.append("g").attr("transform", `translate(${col * (iw + gx)},${labH + row * (ih + gy)}) scale(${s})`);
      const v = (i * 7 + Math.floor(i / cols) * 3) % 20;
      person(g, v, "var(--empty)", "var(--empty)", "var(--icon-line)");
      const f = Math.max(0, Math.min(1, filled - i));
      if (f > 0) {
        const id = `c${uid}-${ci}-${i}`;
        if (f < 1) g.append("clipPath").attr("id", id).append("rect").attr("x", 0).attr("y", -2).attr("width", 16 * f).attr("height", 22);
        person(g.append("g").attr("clip-path", f < 1 ? `url(#${id})` : null), v, fill, dark, edge);
      }
    }
    // value box
    const by = labH + gridH + 10, bw = Math.min(colW - 8, 100);
    const isTop = !c.isAll && c.m === maxM && rows.length > 1;
    G.append("rect").attr("x", (gridW - bw) / 2).attr("y", by).attr("width", bw).attr("height", boxH).attr("rx", 6)
      .attr("fill", isTop ? "var(--accent-soft)" : "var(--panel)").attr("stroke", isTop ? "var(--ink-3)" : "var(--line)");
    G.append("text").attr("x", gridW / 2).attr("y", by + 20).attr("text-anchor", "middle").attr("font-size", 16).attr("font-weight", 700)
      .attr("fill", "var(--ink)").text(pct(c.m));
    if (!c.isAll && all) {
      const d = c.m - all.m;
      G.append("text").attr("x", gridW / 2).attr("y", by + 36).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", "var(--ink-2)")
        .text(`${d > 0.0005 ? "▲" : d < -0.0005 ? "▼" : "="} ${Math.abs(d * 100).toFixed(1)} pts`);
    } else {
      G.append("text").attr("x", gridW / 2).attr("y", by + 36).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", "var(--ink-3)").text("reference");
    }
    G.append("rect").attr("class", "hit").attr("x", -4).attr("y", 0).attr("width", gridW + 8).attr("height", H).attr("fill", "transparent").datum(c);
    withTip(G.select("rect.hit"), d => `<div class="tt-head">${esc(group === "All" ? "All respondents" : `${group}: ${d.cat}`)}</div>
      <div class="tt-val">${pct(d.m, 1)}</div><div class="tt-muted">95% confidence interval ${ciText(d)}</div>
      ${!d.isAll && all ? `<div class="tt-muted">${pts(d.m - all.m)} compared with all respondents</div>` : ""}
      <div class="tt-q">${Math.round(d.m * n * 10) / 10} of every ${n} people in this group</div>`);
  });
  return svg.node();
}

// All panels for one question: All, gender, education, managers, contract, capital (at most 3 panels a row),
// then age and tenure in a row of their own. Returns the number of people per block.
export function drawGlyphGrid(box, q) {
  box.innerHTML = "";
  box.className = "glyph-rows";
  const top = GROUPS_TOP.filter(g => q.rows.some(r => r.group === g));
  const bottom = GROUPS_BOTTOM.filter(g => q.rows.some(r => r.group === g));
  const first = [...(q.all ? ["All"] : []), ...top];
  const n = first.length + bottom.length <= 3 ? 100 : 50;
  const lines = [];
  const nLines = Math.ceil(first.length / 3);
  for (let i = 0, per = Math.ceil(first.length / Math.max(1, nLines)); i < first.length; i += per) lines.push(first.slice(i, i + per));
  if (bottom.length) lines.push(bottom);
  const todo = [];
  lines.forEach(gs => {
    const line = document.createElement("div");
    line.className = "glyph-row";
    gs.forEach(g => {
      const rows = g === "All" ? [] : q.rows.filter(r => r.group === g);
      const k = Math.max(1, rows.length);
      const div = document.createElement("div");
      div.className = "glyph-panel";
      div.style.flex = `${k} 1 0`;
      div.style.minWidth = `min(${Math.min(560, 120 * k + 30)}px, 100%)`;
      div.innerHTML = `<h3>${g === "All" ? "All respondents" : esc(GROUP_LABEL[g] || g)}</h3><div class="chart"></div>`;
      line.appendChild(div);
      todo.push([div.querySelector(".chart"), g === "All" ? { group: "All", rows: [], all: q.all, showAll: true, n } : { group: g, rows, all: q.all, showAll: false, n }]);
    });
    box.appendChild(line);
  });
  todo.forEach(([el, args]) => drawGlyphPanel(el, args));
  if (!top.length && !bottom.length) box.insertAdjacentHTML("beforeend", `<div class="empty">No breakdown by group for this question.</div>`);
  return n;
}

/* --------------------------------------------------------- institutions on one question */
// One bar per institution, from the lowest share to the highest; dashed line = whole public service.
export function drawInstBars(el, { insts, national, label, onPick }) {
  el.innerHTML = "";
  if (insts.length < 3) { el.innerHTML = `<div class="empty">No results by institution for this question.</div>`; return null; }
  const data = [...insts].sort((a, b) => a.m - b.m);
  const W = Math.max(320, el.clientWidth);
  const inner = W - 50 - 14;
  const showNames = inner / data.length >= 13;
  const m = { t: 34, r: 14, b: showNames ? 112 : 26, l: 50 };
  const H = m.t + 250 + m.b;
  const x = d3.scaleBand().domain(data.map(d => d.name)).range([m.l, W - m.r]).paddingInner(data.length > 60 ? 0.12 : 0.22).paddingOuter(0.1);
  const y = d3.scaleLinear().domain([0, 1]).range([H - m.b, m.t]);
  const col = rankColor(data.map(d => d.m));
  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", `${label}: ${data.length} institutions`);
  [0, 0.25, 0.5, 0.75, 1].forEach(t => {
    svg.append("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(t)).attr("y2", y(t)).attr("stroke", "var(--line-2)");
    svg.append("text").attr("x", m.l - 8).attr("y", y(t)).attr("dy", "0.32em").attr("text-anchor", "end").attr("font-size", 11).attr("fill", "var(--ink-3)").text(pct(t));
  });
  const ranked = [...data].sort((a, b) => b.m - a.m);
  const bars = svg.append("g").selectAll("rect").data(data).join("rect")
    .attr("x", d => x(d.name)).attr("width", x.bandwidth()).attr("y", d => y(d.m)).attr("height", d => y(0) - y(d.m))
    .attr("rx", Math.min(2, x.bandwidth() / 3)).attr("fill", d => col(d.m)).style("cursor", onPick ? "pointer" : "default");
  withTip(bars, d => `<div class="tt-head">${esc(d.label || d.name)}</div>${d.en ? `<div class="tt-muted">${esc(d.en)}</div>` : ""}
    <div class="tt-val">${pct(d.m)}</div><div class="tt-muted">95% CI ${ciText(d)}</div>
    <div class="tt-muted">${ordinalN(ranked.indexOf(d) + 1)} highest of ${data.length}${national ? `; whole public service ${pct(national.m)}` : ""}</div>
    ${onPick ? `<div class="tt-q">Click to see this institution on every question.</div>` : ""}`)
    .on("click", (ev, d) => onPick && onPick(d));
  bars.on("pointerenter.hl", function () { d3.select(this).attr("stroke", "var(--ink)").attr("stroke-width", 1.5); })
    .on("pointerleave.hl", function () { d3.select(this).attr("stroke", null); });
  if (national) {
    svg.append("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(national.m)).attr("y2", y(national.m))
      .attr("stroke", "var(--ink)").attr("stroke-width", 1.2).attr("stroke-dasharray", "5 4").style("pointer-events", "none");
    svg.append("text").attr("x", m.l + 6).attr("y", y(national.m) - 6).attr("font-size", 12).attr("font-weight", 600).attr("fill", "var(--ink)")
      .attr("paint-order", "stroke").attr("stroke", "var(--panel)").attr("stroke-width", 3).text(`Whole public service ${pct(national.m)}`);
  }
  // lowest and highest named above their bars
  const tag = (d, anchor) => svg.append("text").attr("x", anchor === "start" ? x(d.name) : x(d.name) + x.bandwidth()).attr("y", y(d.m) - 6)
    .attr("text-anchor", anchor).attr("font-size", 12).attr("fill", "var(--ink-2)").attr("paint-order", "stroke").attr("stroke", "var(--panel)").attr("stroke-width", 3)
    .text(`${short(d.name, 26)} ${pct(d.m)}`);
  tag(data[0], "start"); tag(data[data.length - 1], "end");
  if (showNames) {
    svg.append("g").selectAll("text").data(data).join("text")
      .attr("transform", d => `translate(${x(d.name) + x.bandwidth() / 2},${H - m.b + 8}) rotate(-60)`).attr("text-anchor", "end").attr("dy", "0.32em")
      .attr("font-size", 11).attr("fill", "var(--ink-2)").text(d => short(d.name, 20));
  }
  return svg.node();
}
const short = (t, n) => (String(t).length > n ? String(t).slice(0, n - 1) + "…" : String(t));

/* --------------------------------------------------------- the country among the others */
// One row per comparable question: the other countries as dots, this country as its flag.
export function drawStanding(el, { lines, country, selectedH, onPick }) {
  el.innerHTML = "";
  const W = Math.max(300, el.clientWidth), rowH = 34;
  const m = { t: 24, r: 110, b: 6, l: Math.min(260, W * 0.33) };
  const H = m.t + lines.length * rowH + m.b;
  const x = d3.scaleLinear().domain([0, 1]).range([m.l, W - m.r]);
  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", `${country.name} compared with other countries`);
  [0, 0.25, 0.5, 0.75, 1].forEach(t => {
    svg.append("line").attr("x1", x(t)).attr("x2", x(t)).attr("y1", m.t - 6).attr("y2", H - m.b).attr("stroke", "var(--line-2)");
    svg.append("text").attr("x", x(t)).attr("y", m.t - 10).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", "var(--ink-3)").text(pct(t));
  });
  lines.forEach((L, i) => {
    const y = m.t + i * rowH + rowH / 2;
    const g = svg.append("g").attr("transform", `translate(0,${y})`);
    const sel = L.h.id === selectedH;
    if (sel) g.append("rect").attr("x", 0).attr("y", -rowH / 2).attr("width", W).attr("height", rowH).attr("fill", "var(--accent-soft)");
    g.append("text").attr("x", m.l - 12).attr("dy", "0.32em").attr("text-anchor", "end").attr("font-size", 12).attr("font-weight", sel ? 700 : 400).attr("fill", "var(--ink)").text(L.h.short);
    const col = rankColor(L.rows.map(r => r.m));
    g.append("line").attr("x1", x(d3.min(L.rows, r => r.m))).attr("x2", x(d3.max(L.rows, r => r.m))).attr("stroke", "var(--line)").attr("stroke-width", 4).attr("stroke-linecap", "round");
    g.selectAll("circle").data(L.rows.filter(r => r.country !== country)).join("circle").attr("cx", r => x(r.m)).attr("r", 4.5)
      .attr("fill", r => col(r.m)).attr("stroke", "var(--panel)").attr("stroke-width", 1.5).call(s => withTip(s, r => `<div class="tt-head">${flagImg(r.country)}${esc(r.country.name)}</div><div>${esc(L.h.label)}: <b>${pct(r.m)}</b></div>`));
    const f = g.append("g").attr("transform", `translate(${x(L.me.m)},0)`);
    svgFlag(f, country, 10, { ring: "var(--ink)", ringWidth: 2 });
    withTip(f, () => `<div class="tt-head">${flagImg(country)}${esc(country.name)}</div><div>${esc(L.h.label)}</div><div class="tt-val">${pct(L.me.m)}</div><div class="tt-muted">95% CI ${ciText(L.me)}; ${ordinalN(L.rank)} of ${L.rows.length} countries</div>${onPick ? `<div class="tt-q">Click to show this question above.</div>` : ""}`);
    if (onPick) f.style("cursor", "pointer").on("click", () => onPick(L.h));
    g.append("text").attr("x", W - m.r + 12).attr("dy", "0.32em").attr("font-size", 12).attr("fill", "var(--ink)").attr("font-weight", 600).text(pct(L.me.m));
    g.append("text").attr("x", W - m.r + 50).attr("dy", "0.32em").attr("font-size", 12).attr("fill", "var(--ink-3)").text(`${ordinalN(L.rank)} of ${L.rows.length}`);
  });
  return svg.node();
}

/* --------------------------------------------------------- gaps across questions */
export function drawGaps(el, { questions, group, selectedId, onPick }) {
  el.innerHTML = "";
  const data = questions.map(q => {
    const rs = q.rows.filter(r => r.group === group);
    if (rs.length < 2) return null;
    const lo = d3.min(rs, r => r.m), hi = d3.max(rs, r => r.m);
    return { q, rs, lo, hi, gap: hi - lo };
  }).filter(Boolean).sort((a, b) => b.gap - a.gap);
  if (!data.length) { el.innerHTML = `<div class="empty">No breakdown by ${esc(group.toLowerCase())} for these questions.</div>`; return null; }
  const cats = [...new Set(data.flatMap(d => d.rs.map(r => r.cat)))];
  const order = new Map(data[0].q.rows.filter(r => r.group === group).map((r, i) => [r.cat, i]));
  cats.sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99));
  const pos = new Map(data.flatMap(d => d.rs.map(r => [r.cat, r.pos])));
  const colors = new Map(cats.map((c, i) => [c, catColor(pos.get(c) ?? i)]));
  const W = Math.max(300, el.clientWidth), rowH = 26;
  const m = { t: 28, r: 70, b: 8, l: Math.min(300, W * 0.38) };
  const H = m.t + data.length * rowH + m.b;
  const x = d3.scaleLinear().domain([0, 1]).range([m.l, W - m.r]);
  const legend = document.createElement("div");
  legend.className = "legend";
  legend.innerHTML = cats.map(c => `<span class="key"><span class="dot" style="background:${colors.get(c)}"></span>${esc(c)}</span>`).join("");
  el.appendChild(legend);
  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", `Differences by ${group}`);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  svg.append("g").selectAll("line").data(ticks).join("line").attr("x1", x).attr("x2", x).attr("y1", m.t - 6).attr("y2", H - m.b).attr("stroke", "var(--line-2)");
  svg.append("g").selectAll("text").data(ticks).join("text").attr("x", x).attr("y", m.t - 12).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", "var(--ink-3)").text(d => pct(d));
  svg.append("text").attr("x", W - 4).attr("y", m.t - 12).attr("text-anchor", "end").attr("font-size", 11).attr("font-weight", 600).attr("fill", "var(--ink-2)").text("Gap");
  const row = svg.selectAll("g.r").data(data).join("g").attr("class", "r").attr("transform", (d, i) => `translate(0,${m.t + i * rowH + rowH / 2})`);
  row.filter(d => d.q.id === selectedId).append("rect").attr("x", 0).attr("y", -rowH / 2).attr("width", W).attr("height", rowH).attr("fill", "var(--accent-soft)");
  row.append("text").attr("x", m.l - 10).attr("dy", "0.32em").attr("text-anchor", "end").attr("font-size", 12).attr("fill", "var(--ink)")
    .text(d => { const t = d.q.indicator; const max = Math.floor((m.l - 14) / 6.2); return t.length > max ? t.slice(0, max - 1) + "…" : t; });
  row.append("line").attr("x1", d => x(d.lo)).attr("x2", d => x(d.hi)).attr("stroke", "var(--line-3)").attr("stroke-width", 2).attr("stroke-linecap", "round");
  row.each(function (d) {
    d3.select(this).selectAll("circle").data(d.rs).join("circle").attr("cx", r => x(r.m)).attr("r", 5.5)
      .attr("fill", r => colors.get(r.cat)).attr("stroke", "var(--panel)").attr("stroke-width", 2);
  });
  row.append("text").attr("x", W - 4).attr("dy", "0.32em").attr("text-anchor", "end").attr("font-size", 12).attr("font-weight", 600).attr("fill", "var(--ink)")
    .text(d => `${(d.gap * 100).toFixed(0)} pts`);
  row.append("rect").attr("x", 0).attr("y", -rowH / 2).attr("width", W).attr("height", rowH).attr("fill", "transparent");
  withTip(row, d => `<div class="tt-head">${esc(d.q.indicator)}</div>${d.rs.map(r => `<div><span class="dot" style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${colors.get(r.cat)};margin-right:6px"></span>${esc(r.cat)}: <strong>${pct(r.m)}</strong> <span class="tt-muted">(${ciText(r)})</span></div>`).join("")}
    <div class="tt-q">${esc(d.q.text)}</div><div class="tt-muted" style="margin-top:4px">Click to show this question above.</div>`)
    .style("cursor", "pointer").on("click", (ev, d) => onPick && onPick(d.q));
  return svg.node();
}

/* --------------------------------------------------------- regional map */
export async function drawRegionMap(el, { country, rows, label }) {
  el.innerHTML = "";
  const topo = await getJSON(isLocal ? "assets/geo/regions_local.json" : "assets/geo/regions.json");
  const obj = topo.objects[Object.keys(topo.objects)[0]];
  const feats = feature(topo, obj).features.filter(f => f.properties.country === country.id);
  if (!feats.length) { el.innerHTML = `<div class="empty">There's no map of ${esc(country.name)}'s regions yet. The results are in the table below.</div>`; return null; }
  const byName = new Map(rows.map(r => [`${r.cat}, ${country.id}`, r]));
  const col = rankColor(rows.map(r => r.m));
  const W = Math.max(300, el.clientWidth), H = Math.min(520, Math.max(320, W * 0.62));
  const proj = d3.geoMercator().fitExtent([[8, 8], [W - 8, H - 8]], { type: "FeatureCollection", features: feats });
  const path = d3.geoPath(proj);
  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", `${label} by region`);
  const p = svg.selectAll("path").data(feats).join("path").attr("d", path)
    .attr("fill", f => { const r = byName.get(f.properties.name); return r ? col(r.m) : "var(--empty)"; })
    .attr("stroke", "var(--panel)").attr("stroke-width", 0.8);
  withTip(p, f => { const r = byName.get(f.properties.name); const nm = f.properties.name.replace(/, [^,]+$/, "");
    return `<div class="tt-head">${esc(nm)}</div>${r ? `<div class="tt-val">${pct(r.m)}</div><div class="tt-muted">95% CI ${ciText(r)}</div>` : `<div class="tt-muted">No result for this region</div>`}`; });
  p.on("pointerenter.hl", function () { d3.select(this).attr("stroke", "var(--ink)").attr("stroke-width", 1.5).raise(); })
   .on("pointerleave.hl", function () { d3.select(this).attr("stroke", "var(--panel)").attr("stroke-width", 0.8); });
  const unmatched = rows.filter(r => !feats.some(f => f.properties.name === `${r.cat}, ${country.id}`));
  return { node: svg.node(), unmatched, legend: legendRamp(pal().seq, pal().lowLabel, pal().highLabel) };
}

/* --------------------------------------------------------- one survey over time (several waves) */
// series: [{ item: {indicator, text, y:[years], m, lo, hi}, color }]; others: [{ country, year, m }] (other countries that
// asked the same comparable question, at their survey's year); year: the wave shown on the page
export function drawTrend(el, { series, others = [], year, country, onYear }) {
  el.innerHTML = "";
  if (!series.length) { el.innerHTML = `<div class="empty">Add a question to see how its answers moved from one wave to the next.</div>`; return null; }
  const W = Math.max(320, el.clientWidth), H = W < 640 ? 320 : 380;
  const m = { t: 16, r: 24, b: 34, l: 50 };
  const yrs = series.flatMap(s => s.item.y).concat(others.map(o => o.year));
  const x = d3.scaleLinear().domain([d3.min(yrs) - 0.6, d3.max(yrs) + 0.6]).range([m.l, W - m.r]);
  const vals = series.flatMap(s => [...s.item.lo.filter(v => v != null), ...s.item.hi.filter(v => v != null), ...s.item.m]).concat(others.map(o => o.m));
  const y = d3.scaleLinear().domain([Math.max(0, Math.floor((d3.min(vals) - 0.04) * 10) / 10), Math.min(1, Math.ceil((d3.max(vals) + 0.04) * 10) / 10)]).range([H - m.b, m.t]);
  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H).attr("role", "img")
    .attr("aria-label", `${country.name}: ${series.map(s => s.item.indicator).join(", ")} by year`);
  const yt = y.ticks(5);
  svg.append("g").selectAll("line").data(yt).join("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y).attr("y2", y).attr("stroke", "var(--line-2)");
  svg.append("g").selectAll("text").data(yt).join("text").attr("x", m.l - 8).attr("y", y).attr("dy", "0.32em").attr("text-anchor", "end").attr("font-size", 12).attr("fill", "var(--ink-3)").text(v => pct(v));
  const allYears = [...new Set(yrs)].sort(d3.ascending);
  const step = Math.max(1, Math.ceil(allYears.length / Math.max(4, (W - m.l - m.r) / 46)));
  svg.append("g").selectAll("text").data(allYears.filter((v, i) => i % step === 0 || v === year)).join("text").attr("x", x).attr("y", H - m.b + 18).attr("text-anchor", "middle")
    .attr("font-size", 12).attr("fill", v => (v === year ? "var(--ink)" : "var(--ink-3)")).attr("font-weight", v => (v === year ? 700 : 400)).text(v => v);
  // the wave shown on the page
  if (year != null) {
    svg.append("line").attr("x1", x(year)).attr("x2", x(year)).attr("y1", m.t).attr("y2", H - m.b).attr("stroke", "var(--ink-3)").attr("stroke-dasharray", "3 3");
  }
  series.forEach(s => {
    const pts = s.item.y.map((yr, i) => ({ yr, m: s.item.m[i], lo: s.item.lo[i], hi: s.item.hi[i] }));
    const band = pts.filter(d => d.lo != null && d.hi != null);
    if (band.length > 1) svg.append("path").attr("d", d3.area().x(d => x(d.yr)).y0(d => y(d.lo)).y1(d => y(d.hi))(band)).attr("fill", s.color).attr("opacity", 0.14);
    svg.append("path").attr("d", d3.line().x(d => x(d.yr)).y(d => y(d.m))(pts)).attr("fill", "none").attr("stroke", s.color).attr("stroke-width", 2.4).attr("stroke-linejoin", "round");
    const dots = svg.append("g").selectAll("circle").data(pts).join("circle").attr("cx", d => x(d.yr)).attr("cy", d => y(d.m)).attr("r", d => (d.yr === year ? 6 : 4.2))
      .attr("fill", s.color).attr("stroke", "var(--panel)").attr("stroke-width", 1.5).style("cursor", onYear ? "pointer" : "default");
    withTip(dots, d => `<div class="tt-head">${esc(s.item.indicator)}, ${d.yr}</div><div class="tt-val">${pct(d.m)}</div>` +
      `<div class="tt-muted">95% confidence interval ${ciText(d)}</div>${onYear && d.yr !== year ? `<div class="tt-q">Click to show the ${d.yr} results on the whole page.</div>` : ""}`)
      .on("click", (ev, d) => { if (onYear && d.yr !== year) onYear(d.yr); });
    // the value of the last wave, at the end of the line
    const last = pts[pts.length - 1];
    if (series.length <= 3) svg.append("text").attr("x", x(last.yr) + 8).attr("y", y(last.m)).attr("dy", "0.32em").attr("font-size", 12).attr("font-weight", 700).attr("fill", s.color)
      .attr("paint-order", "stroke").attr("stroke", "var(--panel)").attr("stroke-width", 3).text(pct(last.m));
  });
  // other countries: small flags at their survey's year and share, nudged apart
  if (others.length) {
    const sim = d3.forceSimulation(others.map(o => ({ o, x: x(o.year), y: y(o.m) })))
      .force("x", d3.forceX(d => x(d.o.year)).strength(0.6)).force("y", d3.forceY(d => y(d.o.m)).strength(1))
      .force("c", d3.forceCollide(8.5)).stop();
    for (let i = 0; i < 120; i++) sim.tick();
    const g = svg.append("g").selectAll("g").data(sim.nodes()).join("g").attr("transform", d => `translate(${d.x},${d.y})`).attr("opacity", 0.92);
    g.each(function (d) { svgFlag(d3.select(this), d.o.country, 7.5, { ringWidth: 1.5 }); });
    withTip(g, d => `<div class="tt-head">${flagImg(d.o.country)}${esc(d.o.country.name)}</div><div class="tt-val">${pct(d.o.m)}</div>` +
      `<div class="tt-muted">${d.o.year} survey${d.o.country.survey && d.o.country.survey.en ? `: ${esc(d.o.country.survey.en)}` : ""}</div>`);
  }
  return svg.node();
}
