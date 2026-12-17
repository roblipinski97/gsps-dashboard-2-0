// Institutions as dots: one row per question (inside a country) or per country (across countries).
// Under each row, bands show where the middle 50%, 80% and 95% of institutions fall.
// A chosen institution is joined across rows by a line. The same results can also be drawn as tiles (below).
import { d3, pal, rankColor, svgFlag, withTip, pct, ciText, esc, flagImg, ordinalN } from "../core.js";

function swarm(items, x, r, maxH) {
  // vertical dodge: each dot takes the free spot closest to the row's centre line
  const placed = [], d2 = (2 * r + 1) ** 2;
  for (const it of [...items].sort((a, b) => a.m - b.m)) {
    it.x = x(it.m);
    const near = placed.filter(p => Math.abs(p.x - it.x) < 2 * r + 1);
    let y = 0;
    for (let k = 0; k < 200; k++) {
      y = k === 0 ? 0 : Math.ceil(k / 2) * (r * 0.9) * (k % 2 ? -1 : 1);
      if (near.every(p => (p.x - it.x) ** 2 + (p.y - y) ** 2 >= d2)) break;
    }
    it.y = Math.max(-maxH, Math.min(maxH, y));
    placed.push(it);
  }
  return items;
}

function wrap(text, maxChars, maxLines = 2) {
  const words = String(text).split(/\s+/), lines = [""];
  for (const w of words) {
    const L = lines[lines.length - 1];
    if ((L + " " + w).trim().length > maxChars && L) lines.push(w); else lines[lines.length - 1] = (L + " " + w).trim();
  }
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/.{0,2}$/, "…"); }
  return lines;
}

// rows: [{ key, label, sub?, country? (flag), insts: [{name, m, lo, hi}], national: {m, lo, hi}? }]
export function drawSwarmRows(el, { rows, highlight, onPick, domain, nationalLabel = "Whole public service", colorScope = "row" }) {
  el.innerHTML = "";
  if (!rows.length) { el.innerHTML = `<div class="empty">No institution results to show here.</div>`; return null; }
  const W = Math.max(300, el.clientWidth);
  const maxN = d3.max(rows, r => r.insts.length);
  const r = maxN > 150 ? 3.3 : maxN > 80 ? 3.8 : maxN > 40 ? 4.4 : 5.2;
  const swarmH = Math.min(maxN > 150 ? 40 : 30, Math.max(16, Math.sqrt(maxN) * r * 0.75));
  const rowH = 2 * swarmH + 34;
  const flags = rows.some(d => d.country);
  const m = { t: highlight ? 52 : 34, r: 24, b: 30, l: Math.min(270, Math.max(150, W * 0.27)) };
  const H = m.t + rows.length * rowH + m.b;
  const all = rows.flatMap(d => d.insts.map(i => i.m));
  const dom = domain || [Math.max(0, Math.floor((d3.min(all) - 0.03) * 10) / 10), Math.min(1, Math.ceil((d3.max(all) + 0.03) * 10) / 10)];
  const x = d3.scaleLinear().domain(dom).range([m.l + 10, W - m.r]);
  const P = pal();
  const allCol = rankColor(all);
  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H).attr("role", "img")
    .attr("aria-label", `Institution results, ${rows.length} rows`);

  const ticks = x.ticks(W < 640 ? 4 : 8);
  svg.append("g").selectAll("line").data(ticks).join("line").attr("x1", x).attr("x2", x).attr("y1", m.t - 8).attr("y2", H - m.b + 4).attr("stroke", "var(--line-2)");
  svg.append("g").selectAll("text").data(ticks).join("text").attr("x", x).attr("y", m.t - 14).attr("text-anchor", "middle")
    .attr("font-size", 11).attr("fill", "var(--ink-3)").text(d => pct(d));
  svg.append("text").attr("x", x.range()[0]).attr("y", H - 8).attr("font-size", 12).attr("font-weight", 600).attr("fill", P.seq[1]).attr("filter", null)
    .text("← " + P.lowLabel).attr("fill", "var(--ink-2)");
  svg.append("text").attr("x", x.range()[1]).attr("y", H - 8).attr("text-anchor", "end").attr("font-size", 12).attr("font-weight", 600).attr("fill", "var(--ink-2)")
    .text(P.highLabel + " →");

  const hlPoints = [];
  rows.forEach((row, i) => {
    const cy = m.t + i * rowH + swarmH + 6;
    const G = svg.append("g").attr("class", "srow");
    if (i > 0) G.append("line").attr("x1", 0).attr("x2", W).attr("y1", cy - swarmH - 12).attr("y2", cy - swarmH - 12).attr("stroke", "var(--line)");
    // label
    const lx = flags ? 26 : 0;
    if (row.country) svgFlag(G.append("g").attr("transform", `translate(10,${cy})`), row.country, 9);
    const lines = wrap(row.label, Math.floor((m.l - lx - 10) / 6.6));
    const t = G.append("text").attr("x", lx).attr("y", cy - (lines.length - 1) * 7 - (row.sub ? 6 : 0)).attr("font-size", 12).attr("font-weight", 600).attr("fill", "var(--ink)");
    lines.forEach((l, k) => t.append("tspan").attr("x", lx).attr("dy", k ? 14 : 4).text(l));
    if (row.sub) G.append("text").attr("x", lx).attr("y", cy + (lines.length) * 7 + 8).attr("font-size", 11).attr("fill", "var(--ink-3)").text(row.sub);
    t.append("title").text(row.full || row.label);

    // bands: 95%, 80%, 50% of institutions
    const vals = row.insts.map(d => d.m).sort(d3.ascending);
    const by = cy + swarmH + 6;
    if (vals.length >= 5) {
      [[0.025, 0.975], [0.1, 0.9], [0.25, 0.75]].forEach(([a, b], k) => {
        const x0 = x(d3.quantileSorted(vals, a)), x1 = x(d3.quantileSorted(vals, b));
        G.append("rect").attr("x", x0).attr("y", by - 4).attr("width", Math.max(2, x1 - x0)).attr("height", 8).attr("rx", 4).attr("fill", P.bands[k]);
      });
      G.append("line").attr("x1", x(d3.median(vals))).attr("x2", x(d3.median(vals))).attr("y1", by - 6).attr("y2", by + 6).attr("stroke", "var(--ink)").attr("stroke-width", 1.5);
    }
    // whole-public-service result
    if (row.national) {
      G.append("line").attr("x1", x(row.national.m)).attr("x2", x(row.national.m)).attr("y1", cy - swarmH - 4).attr("y2", cy + swarmH + 2)
        .attr("stroke", "var(--ink)").attr("stroke-width", 1.2).attr("stroke-dasharray", null).attr("opacity", 0.55);
    }
    // dots
    const col = colorScope === "all" ? allCol : rankColor(vals);
    const pts = swarm(row.insts.map(d => ({ ...d })), x, r, swarmH);
    const ranked = [...row.insts].sort((a, b) => b.m - a.m);
    const dots = G.selectAll("circle.inst").data(pts).join("circle").attr("class", "inst")
      .attr("cx", d => d.x).attr("cy", d => cy + d.y).attr("r", r).attr("fill", d => col(d.m))
      .attr("stroke", "var(--panel)").attr("stroke-width", 1).style("cursor", "pointer");
    withTip(dots, d => `<div class="tt-head">${d.country ? flagImg(d.country) : ""}${esc(d.label || d.name)}</div>${d.en ? `<div class="tt-muted">${esc(d.en)}</div>` : ""}
      <div class="tt-muted">${esc(row.full || row.label)}</div><div class="tt-val">${pct(d.m)}</div>
      <div class="tt-muted">95% CI ${ciText(d)}</div>
      <div class="tt-muted">${ordinalN(ranked.findIndex(x => x.name === d.name) + 1)} highest of ${ranked.length}${row.national ? `; ${nationalLabel.toLowerCase()} ${pct(row.national.m)}` : ""}</div>
      <div class="tt-q">Click to follow this institution across the rows.</div>`)
      .on("click", (ev, d) => onPick && onPick(d.name));
    if (highlight) {
      const h = pts.find(d => d.name === highlight);
      if (h) hlPoints.push({ x: h.x, y: cy + h.y, d: h, row });
    }
  });

  if (hlPoints.length) {
    const line = d3.line().x(d => d.x).y(d => d.y).curve(d3.curveBumpY);
    svg.append("path").attr("d", line(hlPoints)).attr("fill", "none").attr("stroke", "var(--ink)").attr("stroke-width", 1.4);
    const hg = svg.selectAll("g.hl").data(hlPoints).join("g").attr("class", "hl").attr("transform", d => `translate(${d.x},${d.y})`);
    hg.append("circle").attr("r", r + 3.5).attr("fill", d => (colorScope === "all" ? allCol : rankColor(d.row.insts.map(i => i.m)))(d.d.m)).attr("stroke", "var(--ink)").attr("stroke-width", 2);
    hg.append("text").attr("x", r + 8).attr("dy", "0.32em").attr("font-size", 12).attr("font-weight", 700).attr("fill", "var(--ink)")
      .attr("paint-order", "stroke").attr("stroke", "var(--panel)").attr("stroke-width", 3).text(d => pct(d.d.m));
    const top = hlPoints[0];
    svg.append("text").attr("x", Math.min(W - m.r, Math.max(m.l + 10, top.x))).attr("y", 14)
      .attr("text-anchor", top.x > W - 200 ? "end" : top.x < m.l + 100 ? "start" : "middle")
      .attr("font-size", 12).attr("font-weight", 700).attr("fill", "var(--ink)").text(top.d.label || highlight);
  }
  return svg.node();
}

// Share of the variation between institutions that lies within countries (unweighted)
export function withinShare(rows) {
  const all = rows.flatMap(r => r.insts.map(i => i.m));
  const g = d3.mean(all);
  const tot = d3.sum(all, v => (v - g) ** 2);
  const between = d3.sum(rows, r => r.insts.length * (d3.mean(r.insts, i => i.m) - g) ** 2);
  return tot > 0 ? 1 - between / tot : null;
}

/* --------------------------------------------------------- tiles */
// The same results as tiles: one row per question, one column per institution (sorted from the lowest to the
// highest average share), coloured as in the dot view. Several segments (one per country) can be stacked.
// segments: [{ key, title?, country?, sub?, rows: [{ key, label, full, insts: [{ name, label, en, m, lo, hi }], national, color }] }]
export function drawTileSegments(el, { segments, highlight, highlightRow, onPick, colLabels = true }) {
  el.innerHTML = "";
  segments = segments.filter(s => s.rows.length && s.rows.some(r => r.insts.length));
  if (!segments.length) { el.innerHTML = `<div class="empty">No institution results to show here.</div>`; return null; }
  const W = Math.max(300, el.clientWidth);
  const m = { r: 8, l: Math.min(250, Math.max(140, W * 0.24)) };
  const th = 15, gap = 1;
  const svg = d3.select(el).append("svg").attr("width", W).attr("role", "img").attr("aria-label", `Institution results as tiles, ${segments.length} segment(s)`);
  const fit = (t, px) => { const n = Math.floor(px / 6.4); t = String(t); return t.length > n ? t.slice(0, Math.max(1, n - 1)) + "…" : t; };
  let y = 4;
  segments.forEach((seg, si) => {
    const G = svg.append("g").attr("class", "tseg");
    // columns: institutions, from the lowest to the highest average across the rows
    const byName = new Map();
    seg.rows.forEach(r => r.insts.forEach(i => { const e = byName.get(i.name) || { ...i, vals: [] }; e.vals.push(i.m); byName.set(i.name, e); }));
    const cols = [...byName.values()].map(e => ({ ...e, avg: d3.mean(e.vals) })).sort((a, b) => a.avg - b.avg);
    const tw = Math.max(2, Math.min(30, (W - m.l - m.r) / cols.length));
    const colX = new Map(cols.map((c, i) => [c.name, m.l + i * tw]));
    // header (country segments)
    if (seg.title) {
      if (si > 0) G.append("line").attr("x1", 0).attr("x2", W).attr("y1", y + 6).attr("y2", y + 6).attr("stroke", "var(--line)");
      y += 18;
      if (seg.country) svgFlag(G.append("g").attr("transform", `translate(9,${y + 2})`), seg.country, 8);
      G.append("text").attr("x", seg.country ? 24 : 0).attr("y", y).attr("dy", "0.35em").attr("font-size", 13).attr("font-weight", 700).attr("fill", "var(--ink)").text(seg.title);
      if (seg.sub) G.append("text").attr("x", W - m.r).attr("y", y).attr("dy", "0.35em").attr("text-anchor", "end").attr("font-size", 12).attr("fill", "var(--ink-3)").text(seg.sub);
      y += 16;
    }
    // institution names above the columns, when there is room
    const showNames = colLabels && tw >= 10;
    if (showNames) {
      const maxLen = d3.max(cols, c => Math.min(22, String(c.name).length));
      const hH = Math.min(120, maxLen * 6.2 + 8);
      G.append("g").selectAll("text").data(cols).join("text")
        .attr("transform", c => `translate(${colX.get(c.name) + tw / 2},${y + hH - 4}) rotate(-90)`).attr("dy", "0.32em")
        .attr("font-size", Math.min(11, tw * 0.8)).attr("fill", c => (c.name === highlight ? "var(--ink)" : "var(--ink-2)")).attr("font-weight", c => (c.name === highlight ? 700 : 400))
        .text(c => fit(c.name, 22 * 6.4));
      y += hH;
    } else if (highlight && byName.has(highlight)) {
      const c = byName.get(highlight), x = colX.get(highlight) + tw / 2;
      G.append("text").attr("x", Math.min(W - m.r, Math.max(m.l, x))).attr("y", y + 6).attr("text-anchor", x > W - 160 ? "end" : x < m.l + 120 ? "start" : "middle")
        .attr("font-size", 12).attr("font-weight", 700).attr("fill", "var(--ink)").text(c.label || c.name);
      y += 16;
    }
    const top = y;
    seg.rows.forEach((row, ri) => {
      const ry = top + ri * (th + gap);
      const isHl = highlightRow != null && row.key === highlightRow;
      const R = G.append("g").attr("class", "trow");
      R.append("text").attr("x", m.l - 8).attr("y", ry + th / 2).attr("dy", "0.33em").attr("text-anchor", "end").attr("font-size", 12)
        .attr("font-weight", isHl ? 700 : 400).attr("fill", "var(--ink)").text(fit(row.label, m.l - 14)).append("title").text(row.full || row.label);
      const have = new Set(row.insts.map(i => i.name));
      R.selectAll("rect.none").data(cols.filter(c => !have.has(c.name))).join("rect").attr("class", "none")
        .attr("x", c => colX.get(c.name) + 0.5).attr("y", ry).attr("width", Math.max(1, tw - 1)).attr("height", th).attr("fill", "var(--cell-empty)");
      const ranked = [...row.insts].sort((a, b) => b.m - a.m);
      const col = row.color || rankColor(row.insts.map(i => i.m));
      const cells = R.selectAll("rect.t").data(row.insts).join("rect").attr("class", "t")
        .attr("x", d => colX.get(d.name) + 0.5).attr("y", ry).attr("width", Math.max(1, tw - 1)).attr("height", th)
        .attr("fill", d => col(d.m)).style("cursor", "pointer");
      withTip(cells, d => `<div class="tt-head">${d.country ? flagImg(d.country) : ""}${esc(d.label || d.name)}</div>${d.en ? `<div class="tt-muted">${esc(d.en)}</div>` : ""}
        <div class="tt-muted">${esc(row.full || row.label)}</div><div class="tt-val">${pct(d.m)}</div><div class="tt-muted">95% CI ${ciText(d)}</div>
        <div class="tt-muted">${ordinalN(ranked.indexOf(d) + 1)} highest of ${ranked.length}${row.national ? `; whole public service ${pct(row.national.m)}` : ""}</div>
        <div class="tt-q">Click to follow this institution on every question.</div>`)
        .on("click", (ev, d) => onPick && onPick(d.name));
      if (isHl) R.append("rect").attr("x", m.l - 1).attr("y", ry - 1).attr("width", cols.length * tw + 1).attr("height", th + 2)
        .attr("fill", "none").attr("stroke", "var(--ink)").attr("stroke-width", 1.5).style("pointer-events", "none");
    });
    y = top + seg.rows.length * (th + gap);
    if (highlight && byName.has(highlight)) {
      G.append("rect").attr("x", colX.get(highlight) - 1).attr("y", top - 2).attr("width", tw + 1).attr("height", y - top + 3)
        .attr("fill", "none").attr("stroke", "var(--ink)").attr("stroke-width", 2).attr("rx", 1).style("pointer-events", "none");
    }
    y += 10;
  });
  svg.attr("height", y + 4);
  return svg.node();
}

// Segments for the tile view across countries: one per country (alphabetical), a row per comparable question.
// Colours rank all institutions on a question across countries, as in the dot view across countries.
export function tileSegmentsAcross(meta, H, instInfo) {
  const color = new Map(meta.harmonised.map(h => [h.id, rankColor((H.inst.get(h.id) || []).map(r => r.m))]));
  const byCountry = d3.group(meta.harmonised.flatMap(h => (H.inst.get(h.id) || []).map(r => ({ h, r }))), x => x.r.country.iso3);
  return [...byCountry].map(([iso, list]) => {
    const c = meta.byIso.get(iso);
    const rows = d3.groups(list, x => x.h.id).map(([hid, xs]) => {
      const h = meta.hById.get(hid);
      return { key: hid, label: h.short, full: h.label, color: color.get(hid), national: (H.all.get(hid) || []).find(r => r.country === c),
        insts: xs.map(({ r }) => { const i = instInfo(c, r.cat); return { ...i, name: `${iso}|${r.cat}`, country: c, m: r.m, lo: r.lo, hi: r.hi }; }) };
    }).filter(r => r.insts.length >= 3).sort((a, b) => meta.harmonised.findIndex(h => h.id === a.key) - meta.harmonised.findIndex(h => h.id === b.key));
    const nInst = new Set(rows.flatMap(r => r.insts.map(i => i.name))).size;
    return { key: iso, title: c.name, country: c, sub: `${nInst} institutions · ${rows.length} questions`, rows };
  }).filter(s => s.rows.length).sort((a, b) => a.title.localeCompare(b.title));
}
