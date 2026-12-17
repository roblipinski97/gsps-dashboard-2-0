// Cross-country charts for one harmonised item: by region/income (columns), ranked, by group of public servants,
// two items against each other (scatter), and the all-items matrix.
import { d3, pal, hlRing, rankColor, svgFlag, withTip, tip, pct, pts, ciText, esc, flagImg, num, cleanQuestion, inkOn, REGION_ORDER,
  regionIconUrl, themeKey, fmtInd } from "../core.js";
export { REGION_ORDER };
export const INCOME_ORDER = ["Low income", "Lower middle income", "Upper middle income", "High income", "Not classified"];

export function countryTipHtml(r, item, wording) {
  const c = r.country, w = wording?.get(c.iso3);
  const q = w ? cleanQuestion(w.text) : null;
  return `<div class="tt-head">${flagImg(c)}${esc(c.name)}</div>
    <div class="tt-val">${pct(r.m)}</div>
    <div class="tt-muted">95% confidence interval ${ciText(r)}</div>
    <div class="tt-muted">${c.year} survey, ${esc(String(c.mode).toLowerCase())}, ${num(c.respondents || 0)} respondents</div>
    ${q ? `<div class="tt-q">“${esc(q.text)}”${q.note ? `<br>${esc(q.note)}` : ""}</div>` : ""}`;
}

function paddedExtent(vals) {
  const lo = d3.min(vals), hi = d3.max(vals);
  return [Math.max(0, Math.floor((lo - 0.04) * 10) / 10), Math.min(1, Math.ceil((hi + 0.04) * 10) / 10)];
}

// Horizontal dodge so flags in one column don't overlap
function dodge(items, y, r, gap = 2) {
  const placed = [];
  const step = 2 * r + gap;
  for (const it of [...items].sort((a, b) => a.y - b.y)) {
    let best = 0;
    for (let k = 0; k < 40; k++) {
      const off = k === 0 ? 0 : Math.ceil(k / 2) * step * (k % 2 ? 1 : -1) / 1.15;
      const ok = placed.every(p => (p.dx - off) ** 2 + (p.y - it.y) ** 2 >= step * step);
      if (ok) { best = off; break; }
    }
    it.dx = best;
    placed.push(it);
  }
  return items;
}

/* --------------------------------------------------------- columns by region / income */
const SHORT = { "East Asia & Pacific": "E. Asia & Pacific", "Europe & Central Asia": "Europe & C. Asia", "Latin America & Caribbean": "Latin America",
  "Middle East, North Africa, Afghanistan & Pakistan": "Middle East, N. Africa, Afgh. & Pak.", "Sub-Saharan Africa": "Sub-Saharan Africa", "Lower middle income": "Lower middle", "Upper middle income": "Upper middle" };
const ABBR = { "East Asia & Pacific": "EAP", "Europe & Central Asia": "ECA", "Latin America & Caribbean": "LAC", "Middle East, North Africa, Afghanistan & Pakistan": "MENAAP",
  "North America": "N. Am.", "South Asia": "S. Asia", "Sub-Saharan Africa": "SSA", "Low income": "Low", "Lower middle income": "Lower mid.", "Upper middle income": "Upper mid.", "High income": "High" };
export function drawColumns(el, { rows, groupBy = "region", highlight, item, wording, onPick }) {
  el.innerHTML = "";
  el.style.overflowX = "";
  const W = Math.max(320, el.clientWidth), H = W < 640 ? 480 : 570;
  const icons = groupBy !== "income";
  // the names of the columns sit on top (with the region's small globe), the flags under them
  const m = { t: icons ? 92 : 66, r: 16, b: 14, l: 44 };
  const key = groupBy === "income" ? "income" : "region";
  const order = groupBy === "income" ? INCOME_ORDER : REGION_ORDER;
  const groups = order.filter(g => rows.some(r => r.country[key] === g));
  const vals = rows.map(r => r.m);
  const y = d3.scaleLinear().domain(paddedExtent(vals)).range([H - m.b, m.t]);
  const x = d3.scaleBand().domain(groups).range([m.l, W - m.r]).paddingInner(0.12).paddingOuter(0.05);
  const col = rankColor(vals);
  const r = Math.max(8, Math.min(13, x.bandwidth() / 7));
  const avg = d3.mean(vals);

  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H)
    .attr("role", "img").attr("aria-label", `${item.label}: share of public servants by country, grouped by ${groupBy}`);

  // grid + axis
  const ticks = y.ticks(6);
  svg.append("g").selectAll("line").data(ticks).join("line")
    .attr("x1", m.l).attr("x2", W - m.r).attr("y1", y).attr("y2", y).attr("stroke", "var(--line-2)");
  svg.append("g").selectAll("text").data(ticks).join("text")
    .attr("x", m.l - 8).attr("y", y).attr("dy", "0.32em").attr("text-anchor", "end")
    .attr("font-size", 11).attr("fill", "var(--ink-3)").text(d => pct(d));

  // average across countries
  svg.append("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(avg)).attr("y2", y(avg)).attr("stroke", "var(--ink-3)");
  svg.append("text").attr("x", W - m.r).attr("y", y(avg) - 6).attr("text-anchor", "end").attr("font-size", 11).attr("fill", "var(--ink-2)")
    .text(`Average of all ${rows.length} countries: ${pct(avg)}`);

  // gradient along the value axis, shared by every range line
  const sorted = [...vals].sort(d3.ascending);
  const gid = "rg-" + Math.random().toString(36).slice(2, 8);
  const grad = svg.append("defs").append("linearGradient").attr("id", gid).attr("gradientUnits", "userSpaceOnUse")
    .attr("x1", 0).attr("x2", 0).attr("y1", y(sorted[0])).attr("y2", y(sorted[sorted.length - 1]));
  sorted.forEach((v, i) => grad.append("stop").attr("offset", sorted.length > 1 ? i / (sorted.length - 1) : 0).attr("stop-color", col(v)));

  for (let g of groups) {
    const cx = x(g) + x.bandwidth() / 2;
    const gr = rows.filter(d => d.country[key] === g).map(d => ({ ...d, y: y(d.m) }));
    const lo = d3.min(gr, d => d.m), hi = d3.max(gr, d => d.m), mean = d3.mean(gr, d => d.m);
    const G = svg.append("g");
    if (gr.length > 1) {
      G.append("line").attr("x1", cx).attr("x2", cx).attr("y1", y(lo)).attr("y2", y(hi))
        .attr("stroke", `url(#${gid})`).attr("stroke-width", 6).attr("stroke-linecap", "round");
    }
    dodge(gr, y, r);
    const maxLeft = d3.min(gr, d => d.dx) || 0;
    // regional average: a triangle pointing at the line, left of the flags
    const tx = cx + maxLeft - r - 8;
    G.append("path").attr("d", `M${tx},${y(mean)} l-9,-6 v12 z`).attr("fill", "none").attr("stroke", "var(--ink)").attr("stroke-width", 1.5);
    G.append("text").attr("x", tx - 12).attr("y", y(mean)).attr("dy", "0.32em").attr("text-anchor", "end")
      .attr("font-size", 11).attr("fill", "var(--ink)").attr("font-weight", 600).text(pct(mean));

    const flags = G.selectAll("g.flag").data(gr).join("g").attr("class", "flag")
      .attr("transform", d => `translate(${cx + d.dx},${d.y})`);
    flags.each(function (d) {
      const isHl = highlight && d.country.iso3 === highlight;
      svgFlag(d3.select(this), d.country, isHl ? r + 6 : r, { ring: isHl ? hlRing() : "var(--panel)", ringWidth: isHl ? 4 : 2 });
    });
    flags.filter(d => d.country.iso3 === highlight).raise();
    withTip(flags, d => countryTipHtml(d, item, wording)).style("cursor", "pointer")
      .on("click", (ev, d) => onPick && onPick(d.country));

    // labels: the highlighted country (larger, in capitals) and the extremes of the whole chart
    gr.filter(d => d.country.iso3 === highlight || d.m === d3.max(vals) || d.m === d3.min(vals)).forEach(d => {
      const right = d.dx >= 0, isHl = d.country.iso3 === highlight, rr = isHl ? r + 8 : r + 6;
      G.append("text").attr("x", cx + d.dx + (right ? rr : -rr)).attr("y", d.y).attr("dy", "0.32em")
        .attr("text-anchor", right ? "start" : "end").attr("font-size", isHl ? 14 : 12).attr("font-weight", isHl ? 800 : 600)
        .attr("letter-spacing", isHl ? "0.04em" : null).attr("fill", isHl ? hlRing() : "var(--ink)")
        .attr("paint-order", "stroke").attr("stroke", "var(--panel)").attr("stroke-width", 4)
        .text(isHl ? `${d.country.name.toUpperCase()} ${pct(d.m)}` : `${d.country.name} ${pct(d.m)}`);
    });

    // column label on top (short names when the columns are narrow), under the region's small globe
    const full = g;
    if (x.bandwidth() < 72) g = ABBR[g] || g; else if (x.bandwidth() < 120) g = SHORT[g] || g;
    let y0 = 4;
    if (icons) {
      svg.append("image").attr("href", regionIconUrl(full, themeKey() === "dark")).attr("x", cx - 13).attr("y", 2).attr("width", 26).attr("height", 26)
        .append("title").text(full);
      y0 = 32;
    }
    const words = g.split(" "), lines = [];
    let cur = "";
    for (const w of words) { if ((cur + " " + w).trim().length > Math.max(10, x.bandwidth() / 7.2)) { lines.push(cur.trim()); cur = w; } else cur += " " + w; }
    lines.push(cur.trim());
    const nl = Math.min(2, lines.length), ly = y0 + 12 + (2 - nl) * 7;
    const lab = svg.append("text").attr("x", cx).attr("y", ly).attr("text-anchor", "middle")
      .attr("font-size", 12).attr("font-weight", 600).attr("fill", "var(--ink)");
    lines.slice(0, 2).forEach((t, i) => lab.append("tspan").attr("x", cx).attr("dy", i ? 14 : 0).text(t));
    lab.append("title").text(full);
    svg.append("text").attr("x", cx).attr("y", ly + 14 * nl).attr("text-anchor", "middle")
      .attr("font-size", 11).attr("fill", "var(--ink-3)").text(x.bandwidth() < 72 ? `${gr.length}` : `${gr.length} ${gr.length === 1 ? "country" : "countries"}`);
  }
  // a line under the column names
  svg.append("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", m.t - 10).attr("y2", m.t - 10).attr("stroke", "var(--line)");
  return svg.node();
}

/* --------------------------------------------------------- ranked dots with confidence intervals */
export function drawRanked(el, { rows, highlight, item, wording, onPick }) {
  el.innerHTML = "";
  el.style.overflowX = "";
  const W = Math.max(320, el.clientWidth);
  const data = [...rows].sort((a, b) => b.m - a.m);
  const rowH = 28, m = { t: 26, r: 56, b: 10, l: Math.min(190, W * 0.34) };
  const H = m.t + data.length * rowH + m.b;
  const x = d3.scaleLinear().domain([0, 1]).range([m.l, W - m.r]);
  const col = rankColor(rows.map(r => r.m));
  const avg = d3.mean(rows, r => r.m);
  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H).attr("role", "img")
    .attr("aria-label", `${item.label}: countries ranked`);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  svg.append("g").selectAll("line").data(ticks).join("line").attr("x1", x).attr("x2", x).attr("y1", m.t - 6).attr("y2", H - m.b).attr("stroke", "var(--line-2)");
  svg.append("g").selectAll("text").data(ticks).join("text").attr("x", x).attr("y", m.t - 12).attr("text-anchor", "middle")
    .attr("font-size", 11).attr("fill", "var(--ink-3)").text(d => pct(d));
  svg.append("line").attr("x1", x(avg)).attr("x2", x(avg)).attr("y1", m.t - 6).attr("y2", H - m.b).attr("stroke", "var(--ink-3)");

  const row = svg.selectAll("g.row").data(data).join("g").attr("class", "row")
    .attr("transform", (d, i) => `translate(0,${m.t + i * rowH + rowH / 2})`);
  row.filter(d => d.country.iso3 === highlight).append("rect").attr("x", 0).attr("y", -rowH / 2).attr("width", W).attr("height", rowH)
    .attr("fill", "var(--accent-soft)");
  row.each(function (d) { const isHl = d.country.iso3 === highlight; svgFlag(d3.select(this).append("g").attr("transform", "translate(11,0)"), d.country, 9, { ring: isHl ? hlRing() : "var(--panel)", ringWidth: isHl ? 3 : 2 }); });
  row.append("text").attr("x", 28).attr("dy", "0.32em").attr("font-size", 12).attr("fill", "var(--ink)")
    .attr("font-weight", d => (d.country.iso3 === highlight ? 700 : 400)).text(d => d.country.name);
  row.append("line").attr("x1", d => x(d.lo ?? d.m)).attr("x2", d => x(d.hi ?? d.m)).attr("stroke", "var(--ink-4)").attr("stroke-width", 2).attr("stroke-linecap", "round");
  row.append("circle").attr("cx", d => x(d.m)).attr("r", 6).attr("fill", d => col(d.m)).attr("stroke", "var(--panel)").attr("stroke-width", 2);
  row.append("text").attr("x", d => x(d.hi ?? d.m) + 8).attr("dy", "0.32em").attr("font-size", 12).attr("font-weight", 600).attr("fill", "var(--ink)").text(d => pct(d.m));
  row.append("rect").attr("x", 0).attr("y", -rowH / 2).attr("width", W).attr("height", rowH).attr("fill", "transparent");
  withTip(row, d => countryTipHtml(d, item, wording)).style("cursor", "pointer").on("click", (ev, d) => onPick && onPick(d.country));
  svg.append("text").attr("x", x(avg) + 4).attr("y", H - 2).attr("font-size", 11).attr("fill", "var(--ink-2)").text(`Average ${pct(avg)}`);
  return svg.node();
}

/* --------------------------------------------------------- all harmonised items x countries */
// items / countries: the visible ones, in display order. With `editable`, rows and columns can be
// dragged to a new place and hidden with ×; every change is reported through onChange.
function wrapLabel(t, maxChars, maxLines = 2) {
  const words = String(t).split(/\s+/), lines = [""];
  for (const w of words) {
    const L = lines[lines.length - 1];
    if ((L + " " + w).trim().length > maxChars && L) lines.push(w); else lines[lines.length - 1] = (L + " " + w).trim();
  }
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S{0,3}$/, "") + "…"; }
  return lines;
}
function removeButton(g, label, onRemove) {
  const b = g.append("g").attr("class", "rm").attr("role", "button").attr("tabindex", 0).attr("aria-label", label).style("cursor", "pointer");
  b.append("title").text(label);
  b.append("circle").attr("r", 7.5).attr("fill", "var(--panel)").attr("stroke", "var(--line-3)");
  b.append("path").attr("d", "M-3,-3L3,3M3,-3L-3,3").attr("stroke", "var(--ink-3)").attr("stroke-width", 1.6).attr("stroke-linecap", "round");
  b.on("click", ev => { ev.stopPropagation(); onRemove(); })
    .on("keydown", ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); onRemove(); } });
  return b;
}

export function drawMatrix(el, { items, allByItem, countries, selected, highlight, onPick, editable = false, onChange }) {
  el.innerHTML = "";
  el.style.overflowX = "auto";
  if (!items.length || !countries.length) { el.innerHTML = `<div class="empty">Everything is hidden. Add countries or questions back from the lists below, or restore the default view.</div>`; return null; }
  const P = pal();
  const W = Math.max(640, el.clientWidth);
  const lead = editable ? 34 : 0;                       // room for the drag grip and the × of each row
  const labW = 168 + lead;
  const cw = Math.max(30, Math.min(54, (W - labW - 10) / items.length)), ch = 26;
  const heads = items.map(h => ({ h, lines: wrapLabel(h.short, 22, 3) }));
  const labelH = Math.ceil(d3.max(heads, d => d3.max(d.lines, l => l.length)) * 6.1) + 8;
  const brH = 24, rmH = editable ? 22 : 4;
  const headH = brH + labelH + rmH;
  const H = headH + countries.length * ch + 6;
  const totalW = labW + items.length * cw + 8;
  const svg = d3.select(el).append("svg").attr("width", totalW).attr("height", H).attr("role", "img")
    .attr("aria-label", "All comparable questions by country");
  let colOrder = items.map(h => h.id), rowOrder = countries.map(c => c.iso3);
  const colX = id => labW + colOrder.indexOf(id) * cw;
  const rowY = iso => headH + rowOrder.indexOf(iso) * ch;

  // theme brackets over runs of neighbouring questions with the same theme
  const gBr = svg.append("g");
  const drawBrackets = () => {
    gBr.selectAll("*").remove();
    let i = 0;
    while (i < colOrder.length) {
      const t = items.find(h => h.id === colOrder[i]).theme;
      let j = i;
      while (j + 1 < colOrder.length && items.find(h => h.id === colOrder[j + 1]).theme === t) j++;
      const x0 = labW + i * cw, x1 = labW + (j + 1) * cw, w = x1 - x0;
      gBr.append("line").attr("x1", x0 + 3).attr("x2", x1 - 3).attr("y1", brH - 8).attr("y2", brH - 8).attr("stroke", "var(--ink)").attr("stroke-width", 1.5);
      const label = w > t.length * 6.3 ? t : w > t.split(" ")[0].length * 6.6 + 4 ? t.split(" ")[0] : "";
      gBr.append("text").attr("x", x0 + 3).attr("y", brH - 13).attr("font-size", 11).attr("font-weight", 600).attr("fill", "var(--ink)").text(label).append("title").text(t);
      i = j + 1;
    }
  };
  drawBrackets();

  // column heads: label read upwards, centred on the column
  const head = svg.selectAll("g.chead").data(heads).join("g").attr("class", "chead")
    .attr("transform", d => `translate(${colX(d.h.id)},0)`);
  head.append("rect").attr("x", 0).attr("y", brH).attr("width", cw).attr("height", labelH + rmH).attr("fill", "transparent");
  head.each(function (d) {
    const g = d3.select(this), n = d.lines.length;
    const t = g.append("text").attr("transform", `translate(${cw / 2},${brH + labelH}) rotate(-90)`)
      .attr("font-size", 11).attr("fill", d.h.id === selected ? "var(--ink)" : "var(--ink-2)").attr("font-weight", d.h.id === selected ? 700 : 400);
    d.lines.forEach((l, k) => t.append("tspan").attr("x", 0).attr("y", (k - (n - 1) / 2) * 12 + 4).text(l));
    g.append("title").text(`${d.h.label}. Click to compare countries on it${editable ? "; drag to move it" : ""}.`);
    if (editable) removeButton(g.append("g").attr("transform", `translate(${cw / 2},${brH + labelH + 11})`), `Hide “${d.h.short}”`,
      () => onChange && onChange({ type: "hide-item", id: d.h.id }));
  });
  head.style("cursor", editable ? "grab" : "pointer").on("click", (ev, d) => { if (!ev.defaultPrevented && onPick) onPick({ h: d.h.id }); });

  // rows
  const rows = svg.selectAll("g.crow").data(countries).join("g").attr("class", "crow")
    .attr("transform", c => `translate(0,${rowY(c.iso3)})`);
  rows.append("rect").attr("x", 0).attr("width", totalW).attr("height", ch).attr("fill", c => (c.iso3 === highlight ? "var(--accent-soft)" : "transparent"));
  const lab = rows.append("g").attr("class", "rlab").style("cursor", editable ? "grab" : "default");
  lab.append("rect").attr("width", labW).attr("height", ch).attr("fill", "transparent");
  if (editable) {
    lab.append("g").attr("transform", `translate(6,${ch / 2 - 5})`).selectAll("circle").data(d3.range(6)).join("circle")
      .attr("cx", i => (i % 2) * 4).attr("cy", i => Math.floor(i / 2) * 5).attr("r", 1.2).attr("fill", "var(--ink-4)");
    lab.each(function (c) { removeButton(d3.select(this).append("g").attr("transform", `translate(${lead - 10},${ch / 2})`), `Hide ${c.name}`,
      () => onChange && onChange({ type: "hide-country", iso: c.iso3 })); });
    lab.append("title").text(c => `${c.name}: drag to move, × to hide`);
  }
  lab.each(function (c) { svgFlag(d3.select(this).append("g").attr("transform", `translate(${lead + 10},${ch / 2})`), c, 8); });
  lab.append("text").attr("x", lead + 24).attr("y", ch / 2).attr("dy", "0.32em").attr("font-size", 12)
    .attr("font-weight", c => (c.iso3 === highlight ? 700 : 400)).attr("fill", "var(--ink)").text(c => c.name);

  // cells (one group per question in every row, so a column can move as one)
  rows.each(function (c) {
    const row = d3.select(this);
    for (const h of items) {
      const rs = allByItem.get(h.id) || [];
      const r = rs.find(x => x.country.iso3 === c.iso3);
      const g = row.append("g").attr("class", "cell").attr("data-h", h.id).attr("transform", `translate(${colX(h.id)},0)`);
      if (!r) { g.append("rect").attr("x", 1).attr("y", 1).attr("width", cw - 2).attr("height", ch - 2).attr("rx", 3).attr("fill", "var(--cell-empty)"); continue; }
      const fill = rankColor(rs.map(x => x.m))(r.m);
      g.append("rect").attr("x", 1).attr("y", 1).attr("width", cw - 2).attr("height", ch - 2).attr("rx", 3).attr("fill", fill);
      g.append("text").attr("x", cw / 2).attr("y", ch / 2).attr("dy", "0.34em").attr("text-anchor", "middle")
        .attr("font-size", 11).attr("font-weight", 600).attr("fill", inkOn(fill)).text(Math.round(r.m * 100));
      g.datum(r).style("cursor", "pointer");
      withTip(g, d => `<div class="tt-head">${flagImg(d.country)}${esc(d.country.name)}</div><div>${esc(h.label)}</div><div class="tt-val">${pct(d.m)}</div><div class="tt-muted">95% CI ${ciText(d)}. Click to compare all countries on this question.</div>`)
        .on("click", () => onPick && onPick({ h: h.id, c: c.iso3 }));
    }
  });

  // outlines: the chosen question (dark) and the highlighted country (palette's highlight colour)
  const outlines = svg.append("g").style("pointer-events", "none");
  if (selected != null && colOrder.includes(selected)) {
    outlines.append("rect").attr("x", colX(selected) - 1).attr("y", headH - 1).attr("width", cw + 2).attr("height", countries.length * ch + 2)
      .attr("fill", "none").attr("stroke", "var(--ink)").attr("stroke-width", 2.5).attr("rx", 4);
  }
  if (highlight && rowOrder.includes(highlight)) {
    outlines.append("rect").attr("x", 1.5).attr("y", rowY(highlight) - 1).attr("width", totalW - 3).attr("height", ch + 2)
      .attr("fill", "none").attr("stroke", hlRing()).attr("stroke-width", 3).attr("rx", 5);
  }
  if (!editable) return svg.node();

  /* ---- dragging rows and columns */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const notOnButton = ev => !ev.target.closest(".rm") && !ev.button;
  let moved = false, off = 0;
  lab.call(d3.drag().container(svg.node()).filter(notOnButton).clickDistance(4)
    .on("start", function (ev, c) { moved = false; off = ev.y - rowY(c.iso3); })
    .on("drag", function (ev, c) {
      if (!moved) { moved = true; outlines.attr("opacity", 0); d3.select(this.parentNode).raise().attr("opacity", 0.9); lab.style("cursor", "grabbing"); tip.hide(); }
      const y = clamp(ev.y - off, headH - ch / 2, headH + (rowOrder.length - 0.5) * ch);
      d3.select(this.parentNode).attr("transform", `translate(0,${y})`);
      const target = clamp(Math.round((y - headH) / ch), 0, rowOrder.length - 1), cur = rowOrder.indexOf(c.iso3);
      if (target !== cur) {
        rowOrder.splice(cur, 1); rowOrder.splice(target, 0, c.iso3);
        rows.filter(d => d !== c).transition().duration(120).attr("transform", d => `translate(0,${rowY(d.iso3)})`);
      }
    })
    .on("end", function (ev, c) {
      if (!moved) return;
      d3.select(this.parentNode).transition().duration(120).attr("transform", `translate(0,${rowY(c.iso3)})`)
        .on("end", () => onChange && onChange({ type: "order-countries", order: [...rowOrder] }));
    }));

  head.call(d3.drag().container(svg.node()).filter(notOnButton).clickDistance(4)
    .on("start", function (ev, d) { moved = false; off = ev.x - colX(d.h.id); })
    .on("drag", function (ev, d) {
      const id = d.h.id;
      if (!moved) { moved = true; outlines.attr("opacity", 0); gBr.attr("opacity", 0); d3.select(this).raise(); head.style("cursor", "grabbing"); tip.hide(); }
      const x = clamp(ev.x - off, labW - cw / 2, labW + (colOrder.length - 0.5) * cw);
      d3.select(this).attr("transform", `translate(${x},0)`);
      svg.selectAll(`g.cell[data-h="${id}"]`).attr("transform", `translate(${x},0)`).attr("opacity", 0.9);
      const target = clamp(Math.round((x - labW) / cw), 0, colOrder.length - 1), cur = colOrder.indexOf(id);
      if (target !== cur) {
        colOrder.splice(cur, 1); colOrder.splice(target, 0, id);
        head.filter(o => o.h.id !== id).transition().duration(120).attr("transform", o => `translate(${colX(o.h.id)},0)`);
        svg.selectAll("g.cell").filter(function () { return +this.dataset.h !== id; }).transition().duration(120)
          .attr("transform", function () { return `translate(${colX(+this.dataset.h)},0)`; });
      }
    })
    .on("end", function (ev, d) {
      if (!moved) return;
      ev.sourceEvent && ev.sourceEvent.preventDefault();
      d3.select(this).transition().duration(120).attr("transform", `translate(${colX(d.h.id)},0)`)
        .on("end", () => onChange && onChange({ type: "order-items", order: [...colOrder] }));
      svg.selectAll(`g.cell[data-h="${d.h.id}"]`).transition().duration(120).attr("transform", `translate(${colX(d.h.id)},0)`);
    }));
  return svg.node();
}

/* --------------------------------------------------------- how each country asked it */
export function wordingList(el, { item, wording, meta }) {
  const w = wording.get(item.id);
  if (!w) { el.innerHTML = ""; return; }
  const groups = d3.groups([...w.entries()], ([, v]) => cleanQuestion(v.text).text.toLowerCase().replace(/\s+/g, " ").trim())
    .map(([k, list]) => ({ text: cleanQuestion(list[0][1].text), list }))
    .sort((a, b) => b.list.length - a.list.length);
  el.innerHTML = `<p class="panel-sub">Asked in ${groups.length === 1 ? "the same words" : groups.length + " different wordings"} across ${w.size} countries. Translated questions are shown in English.</p>` +
    groups.map(g => `<div style="display:flex;gap:14px;padding:10px 0;border-top:1px solid var(--line-2)">
      <div style="flex:none;display:flex;flex-wrap:wrap;gap:4px;width:150px">${g.list.map(([iso]) => {
        const c = meta.byIso.get(iso); return `<span title="${esc(c.name)}">${flagImg(c, 22)}</span>`; }).join("")}</div>
      <div><div style="font-family:Literata,serif">${esc(g.text.text)}</div>${g.text.note ? `<div class="note" style="margin-top:2px">${esc(g.text.note)}</div>` : ""}</div></div>`).join("");
}

/* --------------------------------------------------------- groups of public servants, country by country */
const CAT_ORDER = { Gender: ["Female", "Male", "Diverse"], Education: ["Below University", "University"], Manager: ["Not manager", "Manager"],
  "Contract status": ["Permanent", "Temporary"], "Capital city location": ["Capital", "Province"] };
// Countries' results for one question by one group, and the colours: named categories keep one colour everywhere;
// age and tenure bands (which differ in a few countries) by position, youngest/shortest lightest.
export function groupView(H, hId, g, { hidden = new Set(), order = [] } = {}) {
  const gr = (H.groups.get(hId) || []).filter(r => !hidden.has(r.country.iso3));
  const byG = d3.group(gr, r => r.group);
  const avail = order.filter(x => [...d3.group(byG.get(x) || [], r => r.country.iso3).values()].filter(rs => rs.length >= 2).length >= 2);
  if (!avail.includes(g)) g = avail[0] || g;
  const all = new Map((H.all.get(hId) || []).map(r => [r.country.iso3, r]));
  const rows = [...d3.group(byG.get(g) || [], r => r.country.iso3)].filter(([, rs]) => rs.length >= 2)
    .map(([iso, rs]) => ({ country: rs[0].country, all: all.get(iso), cats: rs.map((r, idx) => ({ ...r, idx })) }));
  const ordered = ["Age", "Tenure"].includes(g), P = pal();
  const cats = [...new Set(rows.flatMap(r => r.cats.map(c => c.cat)))].sort((a, b) => {
    const o = CAT_ORDER[g] || []; return (o.indexOf(a) + 1 || 99) - (o.indexOf(b) + 1 || 99);
  });
  // by position, as everywhere else: first category, second, third...; age and tenure bands by their place in each country's list
  const colorOf = ordered ? (cat, idx) => P.cat[idx % P.cat.length]
    : cat => P.cat[Math.max(0, cats.indexOf(cat)) % P.cat.length];
  const common = ordered ? (rows.length ? d3.greatest(d3.groups(rows, r => r.cats.map(c => c.cat).join("|")), d => d[1].length)[0].split("|") : []) : cats;
  const legend = (ordered
    ? common.map((c, i) => `<span class="key"><span class="dot" style="background:${colorOf(c, i, common.length)}"></span>${esc(c)}</span>`).join("") + `<span class="key">(other bands coloured by their position)</span>`
    : cats.map(c => `<span class="key"><span class="dot" style="background:${colorOf(c)}"></span>${esc(c)}</span>`).join(""));
  return { g, avail, rows, cats, ordered, colorOf, legend };
}
// rows: [{ country, all: {m}, cats: [{ cat, m, lo, hi, idx }] }]; colorOf(cat, idx, k) gives each category's colour.
// relative = false: shares on 0–100%, sorted by the gap between groups.
// relative = true: each country's average at 0 (a dot coloured by the average), groups as gaps from it, sorted by the average.
export function drawGroupGaps(el, { rows, item, groupLabel, relative, highlight, colorOf, onPick }) {
  el.innerHTML = "";
  if (!rows.length) { el.innerHTML = `<div class="empty">No country has results by this group for this question.</div>`; return null; }
  const data = rows.map(r => {
    const vals = r.cats.map(c => c.m), lo = d3.min(vals), hi = d3.max(vals);
    return { ...r, lo, hi, gap: hi - lo, avg: r.all ? r.all.m : d3.mean(vals) };
  }).sort((a, b) => (relative ? b.avg - a.avg : b.gap - a.gap) || a.country.name.localeCompare(b.country.name));
  const W = Math.max(300, el.clientWidth), rowH = 30;
  const m = { t: relative ? 40 : 30, r: 84, b: 30, l: Math.min(190, Math.max(130, W * 0.2)) };
  const H = m.t + data.length * rowH + m.b;
  let x;
  if (relative) {
    const ext = d3.max(data, d => Math.max(Math.abs(d.lo - d.avg), Math.abs(d.hi - d.avg))) || 0.05;
    const lim = Math.ceil((ext + 0.01) * 20) / 20;
    x = d3.scaleLinear().domain([-lim, lim]).range([m.l + 10, W - m.r]);
  } else x = d3.scaleLinear().domain([0, 1]).range([m.l + 10, W - m.r]);
  const avgCol = rankColor(data.map(d => d.avg));
  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H).attr("role", "img")
    .attr("aria-label", `${item.label} by ${groupLabel}, ${data.length} countries`);
  const ticks = relative ? x.ticks(W < 640 ? 4 : 8) : [0, 0.25, 0.5, 0.75, 1];
  svg.append("g").selectAll("line").data(ticks).join("line").attr("x1", x).attr("x2", x).attr("y1", m.t - 6).attr("y2", H - m.b + 4)
    .attr("stroke", t => (relative && t === 0 ? "var(--ink)" : "var(--line-2)")).attr("stroke-width", t => (relative && t === 0 ? 2 : 1));
  svg.append("g").selectAll("text").data(ticks).join("text").attr("x", x).attr("y", m.t - 12).attr("text-anchor", "middle").attr("font-size", 11).attr("fill", "var(--ink-3)")
    .text(t => (relative ? (t === 0 ? "Country average" : `${t > 0 ? "+" : "−"}${Math.round(Math.abs(t) * 100)} pts`) : pct(t)));
  if (relative) {
    svg.append("text").attr("x", x.range()[0]).attr("y", H - 8).attr("font-size", 12).attr("font-weight", 600).attr("fill", "var(--ink-2)").text("← lower than the country's average");
    svg.append("text").attr("x", x.range()[1]).attr("y", H - 8).attr("text-anchor", "end").attr("font-size", 12).attr("font-weight", 600).attr("fill", "var(--ink-2)").text("higher than the country's average →");
  }
  svg.append("text").attr("x", W - 4).attr("y", m.t - 12).attr("text-anchor", "end").attr("font-size", 11).attr("font-weight", 600).attr("fill", "var(--ink-2)")
    .text(relative ? "Average" : "Gap");
  const pos = v => (relative ? x(v - 0) : x(v));
  const row = svg.selectAll("g.grow").data(data).join("g").attr("class", "grow").attr("transform", (d, i) => `translate(0,${m.t + i * rowH + rowH / 2})`);
  row.filter(d => d.country.iso3 === highlight).append("rect").attr("x", 0).attr("y", -rowH / 2).attr("width", W).attr("height", rowH).attr("fill", "var(--accent-soft)");
  row.each(function (d) { svgFlag(d3.select(this).append("g").attr("transform", "translate(9,0)"), d.country, 8); });
  row.append("text").attr("x", 24).attr("dy", "0.32em").attr("font-size", 12).attr("font-weight", d => (d.country.iso3 === highlight ? 700 : 400)).attr("fill", "var(--ink)")
    .text(d => d.country.name);
  const xv = (d, v) => (relative ? x(v - d.avg) : x(v));
  row.append("line").attr("x1", d => xv(d, d.lo)).attr("x2", d => xv(d, d.hi)).attr("stroke", "var(--line-3)").attr("stroke-width", 2.5).attr("stroke-linecap", "round");
  if (relative) {
    row.append("circle").attr("cx", x(0)).attr("r", 6.5).attr("fill", d => avgCol(d.avg)).attr("stroke", "var(--ink)").attr("stroke-width", 1.5);
  } else {
    row.filter(d => d.all).append("line").attr("x1", d => x(d.avg)).attr("x2", d => x(d.avg)).attr("y1", -8).attr("y2", 8).attr("stroke", "var(--ink)").attr("stroke-width", 1.5).attr("opacity", 0.6);
  }
  row.each(function (d) {
    d3.select(this).selectAll("circle.c").data(d.cats).join("circle").attr("class", "c").attr("cx", c => xv(d, c.m)).attr("r", 5.5)
      .attr("fill", c => colorOf(c.cat, c.idx, d.cats.length)).attr("stroke", "var(--panel)").attr("stroke-width", 1.5);
  });
  row.append("text").attr("x", W - 4).attr("dy", "0.32em").attr("text-anchor", "end").attr("font-size", 12).attr("font-weight", 600).attr("fill", "var(--ink)")
    .text(d => (relative ? pct(d.avg) : `${Math.round(d.gap * 100)} pts`));
  row.append("rect").attr("x", 0).attr("y", -rowH / 2).attr("width", W).attr("height", rowH).attr("fill", "transparent");
  withTip(row, d => `<div class="tt-head">${flagImg(d.country)}${esc(d.country.name)}</div><div class="tt-muted">${esc(item.label)}, by ${esc(groupLabel.toLowerCase())}</div>
    ${d.cats.map(c => `<div><span class="dot" style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${colorOf(c.cat, c.idx, d.cats.length)};margin-right:6px"></span>${esc(c.cat)}: <b>${pct(c.m)}</b> <span class="tt-muted">(${ciText(c)}${d.all ? `; ${pts(c.m - d.avg)} vs the average` : ""})</span></div>`).join("")}
    ${d.all ? `<div class="tt-muted" style="margin-top:4px">All respondents: <b>${pct(d.avg)}</b></div>` : ""}<div class="tt-muted">Gap between groups: ${Math.round(d.gap * 100)} points</div>
    <div class="tt-q">Click to open ${esc(d.country.name)}.</div>`)
    .style("cursor", "pointer").on("click", (ev, d) => onPick && onPick(d.country));
  return svg.node();
}

/* --------------------------------------------------------- two questions against each other */
// points: [{ country, x: {m,lo,hi}, y: {m,lo,hi} }]
export function drawScatter(el, { points, xItem, yItem, highlight, onPick }) {
  el.innerHTML = "";
  if (points.length < 2) { el.innerHTML = `<div class="empty">Fewer than two of the countries shown asked both questions.</div>`; return null; }
  const W = Math.max(300, el.clientWidth);
  const size = Math.min(W, 760);
  const m = { t: 18, r: 24, b: 58, l: 66 };
  const Wp = size, H = Math.round(Math.min(620, size * 0.78));
  const ext = d3.extent(points.flatMap(p => [p.x.m, p.y.m]));
  const dom = [Math.max(0, Math.floor((ext[0] - 0.03) * 10) / 10), Math.min(1, Math.ceil((ext[1] + 0.03) * 10) / 10)];
  const x = d3.scaleLinear().domain(dom).range([m.l, Wp - m.r]);
  const y = d3.scaleLinear().domain(dom).range([H - m.b, m.t]);
  const svg = d3.select(el).append("svg").attr("width", Wp).attr("height", H).attr("role", "img")
    .attr("aria-label", `${yItem.label} against ${xItem.label}, ${points.length} countries`).style("margin", "0 auto");
  const ticks = x.ticks(5);
  svg.append("g").selectAll("line").data(ticks).join("line").attr("x1", x).attr("x2", x).attr("y1", y(dom[0])).attr("y2", y(dom[1])).attr("stroke", "var(--line-2)");
  svg.append("g").selectAll("line").data(ticks).join("line").attr("y1", y).attr("y2", y).attr("x1", x(dom[0])).attr("x2", x(dom[1])).attr("stroke", "var(--line-2)");
  svg.append("g").selectAll("text").data(ticks).join("text").attr("x", x).attr("y", y(dom[0]) + 18).attr("text-anchor", "middle").attr("font-size", 12).attr("fill", "var(--ink-3)").text(t => pct(t));
  svg.append("g").selectAll("text").data(ticks).join("text").attr("x", x(dom[0]) - 8).attr("y", y).attr("dy", "0.32em").attr("text-anchor", "end").attr("font-size", 12).attr("fill", "var(--ink-3)").text(t => pct(t));
  // same share on both questions
  svg.append("line").attr("x1", x(dom[0])).attr("y1", y(dom[0])).attr("x2", x(dom[1])).attr("y2", y(dom[1])).attr("stroke", "var(--ink-3)").attr("stroke-width", 1.2).attr("stroke-dasharray", "5 4");
  svg.append("text").attr("x", (x(dom[0]) + x(dom[1])) / 2).attr("y", H - 14).attr("text-anchor", "middle").attr("font-size", 13).attr("font-weight", 600).attr("fill", "var(--ink)").text(`${xItem.short} →`);
  svg.append("text").attr("transform", `translate(${16},${(y(dom[0]) + y(dom[1])) / 2}) rotate(-90)`).attr("text-anchor", "middle").attr("font-size", 13).attr("font-weight", 600).attr("fill", "var(--ink)").text(`${yItem.short} →`);
  // flags, nudged apart so none hides another
  const sim = d3.forceSimulation(points.map(p => ({ p, x: x(p.x.m), y: y(p.y.m) })))
    .force("x", d3.forceX(d => x(d.p.x.m)).strength(0.9)).force("y", d3.forceY(d => y(d.p.y.m)).strength(0.9))
    .force("c", d3.forceCollide(12)).stop();
  for (let i = 0; i < 160; i++) sim.tick();
  const g = svg.append("g").selectAll("g").data(sim.nodes()).join("g").attr("transform", d => `translate(${d.x},${d.y})`);
  g.each(function (d) { const hl = d.p.country.iso3 === highlight; svgFlag(d3.select(this), d.p.country, hl ? 13 : 10, { ring: hl ? hlRing() : "var(--panel)", ringWidth: hl ? 3.5 : 2 }); });
  g.filter(d => d.p.country.iso3 === highlight).raise();
  // names of the highlighted country and of the extremes, each where it covers no flag and no other name
  const named = [highlight, d3.greatest(points, p => p.x.m).country.iso3, d3.least(points, p => p.x.m).country.iso3,
    d3.greatest(points, p => p.y.m).country.iso3, d3.least(points, p => p.y.m).country.iso3].filter((v, i, a) => v && a.indexOf(v) === i);
  const boxes = [];
  const hits = b => sim.nodes().some(n => n.x + 12 > b.x0 && n.x - 12 < b.x1 && n.y + 12 > b.y0 && n.y - 12 < b.y1) ||
    boxes.some(o => o.x0 < b.x1 && o.x1 > b.x0 && o.y0 < b.y1 && o.y1 > b.y0) || b.x0 < m.l || b.x1 > Wp - 2 || b.y0 < 0 || b.y1 > H - m.b;
  const labels = svg.append("g");
  named.forEach(iso => {
    const n = sim.nodes().find(d => d.p.country.iso3 === iso); if (!n) return;
    const w = n.p.country.name.length * 6.6 + 4, h = 14;
    const spots = [[15, -h / 2], [-15 - w, -h / 2], [-w / 2, -16 - h], [-w / 2, 16], [15, -h - 8], [15, 8], [-15 - w, -h - 8], [-15 - w, 8]];
    for (const [dx, dy] of spots) {
      const b = { x0: n.x + dx, x1: n.x + dx + w, y0: n.y + dy, y1: n.y + dy + h };
      if (hits(b)) continue;
      boxes.push(b);
      labels.append("text").attr("x", b.x0 + 2).attr("y", b.y0 + h / 2).attr("dy", "0.35em").attr("font-size", 12).attr("font-weight", 600).attr("fill", "var(--ink)")
        .attr("paint-order", "stroke").attr("stroke", "var(--panel)").attr("stroke-width", 3).style("pointer-events", "none").text(n.p.country.name);
      break;
    }
  });
  withTip(g, d => `<div class="tt-head">${flagImg(d.p.country)}${esc(d.p.country.name)}</div>
    <div>${esc(xItem.label)}: <b>${pct(d.p.x.m)}</b></div><div>${esc(yItem.label)}: <b>${pct(d.p.y.m)}</b></div>
    <div class="tt-muted">${d.p.y.m > d.p.x.m ? "Above" : "Below"} the line: ${pts(d.p.y.m - d.p.x.m)} on the second question</div><div class="tt-q">Click to open ${esc(d.p.country.name)}.</div>`)
    .style("cursor", "pointer").on("click", (ev, d) => onPick && onPick(d.p.country));
  return svg.node();
}

/* --------------------------------------------------------- a question against a country indicator */
// points: [{ country, x: indicator value, xYear, y: {m, lo, hi} }]; ind: the indicator (data/world.json); log: log scale
export function drawIndicatorScatter(el, { points, ind, item, log = false, highlight, onPick }) {
  el.innerHTML = "";
  const pts2 = points.filter(p => p.x != null && isFinite(p.x) && (!log || p.x > 0));
  if (pts2.length < 2) { el.innerHTML = `<div class="empty">Fewer than two of the countries shown have both this question and “${esc(ind.short)}”.</div>`; return null; }
  const W = Math.max(300, el.clientWidth), Wp = Math.min(W, 880);
  const m = { t: 18, r: 28, b: 58, l: 66 };
  const H = Math.round(Math.min(600, Wp * 0.66));
  const xe = d3.extent(pts2, p => p.x);
  const x = (log ? d3.scaleLog().domain([xe[0] / 1.25, xe[1] * 1.25]) : d3.scaleLinear().domain([xe[0] - (xe[1] - xe[0]) * 0.06, xe[1] + (xe[1] - xe[0]) * 0.06])).range([m.l, Wp - m.r]);
  if (!log) x.nice();
  const ye = d3.extent(pts2, p => p.y.m);
  const y = d3.scaleLinear().domain([Math.max(0, Math.floor((ye[0] - 0.04) * 10) / 10), Math.min(1, Math.ceil((ye[1] + 0.04) * 10) / 10)]).range([H - m.b, m.t]);
  const svg = d3.select(el).append("svg").attr("width", Wp).attr("height", H).attr("role", "img")
    .attr("aria-label", `${item.label} against ${ind.label}, ${pts2.length} countries`).style("margin", "0 auto");
  // ticks: on a log scale, 1-2-5 steps (or powers of ten when the range is wide)
  let xt = x.ticks(log ? 6 : 6);
  if (log) {
    const span = Math.log10(xe[1] / xe[0]);
    xt = xt.filter(t => { const f = t / 10 ** Math.floor(Math.log10(t) + 1e-9); return span > 3 ? Math.abs(f - 1) < 1e-6 : [1, 2, 5].some(k => Math.abs(f - k) < 1e-6); });
  }
  const yt = y.ticks(5);
  svg.append("g").selectAll("line").data(xt).join("line").attr("x1", x).attr("x2", x).attr("y1", m.t).attr("y2", H - m.b).attr("stroke", "var(--line-2)");
  svg.append("g").selectAll("line").data(yt).join("line").attr("y1", y).attr("y2", y).attr("x1", m.l).attr("x2", Wp - m.r).attr("stroke", "var(--line-2)");
  svg.append("g").selectAll("text").data(xt).join("text").attr("x", x).attr("y", H - m.b + 18).attr("text-anchor", "middle").attr("font-size", 12).attr("fill", "var(--ink-3)").text(t => fmtInd(t, ind, { short: true }));
  svg.append("g").selectAll("text").data(yt).join("text").attr("x", m.l - 8).attr("y", y).attr("dy", "0.32em").attr("text-anchor", "end").attr("font-size", 12).attr("fill", "var(--ink-3)").text(t => pct(t));
  svg.append("text").attr("x", (m.l + Wp - m.r) / 2).attr("y", H - 14).attr("text-anchor", "middle").attr("font-size", 13).attr("font-weight", 600).attr("fill", "var(--ink)")
    .text(`${ind.short}${log ? " (log scale)" : ""} →`);
  svg.append("text").attr("transform", `translate(${16},${(y.range()[0] + y.range()[1]) / 2}) rotate(-90)`).attr("text-anchor", "middle").attr("font-size", 13).attr("font-weight", 600).attr("fill", "var(--ink)").text(`${item.short} →`);
  // straight-line fit (on the scale shown)
  const fx = v => (log ? Math.log10(v) : v);
  const xs = pts2.map(p => fx(p.x)), ys = pts2.map(p => p.y.m), mx = d3.mean(xs), my = d3.mean(ys);
  const sxx = d3.sum(xs, v => (v - mx) ** 2), sxy = d3.sum(xs, (v, i) => (v - mx) * (ys[i] - my)), syy = d3.sum(ys, v => (v - my) ** 2);
  const b = sxx ? sxy / sxx : 0, r = sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
  if (pts2.length > 3 && sxx) {
    const [d0, d1] = x.domain(), seg = d3.range(0, 1.0001, 0.05).map(t => { const xv = log ? 10 ** (fx(d0) + t * (fx(d1) - fx(d0))) : d0 + t * (d1 - d0); return [x(xv), y(Math.max(y.domain()[0], Math.min(y.domain()[1], my + b * (fx(xv) - mx))))]; });
    svg.append("path").attr("d", d3.line()(seg)).attr("fill", "none").attr("stroke", "var(--ink-3)").attr("stroke-width", 1.4).attr("stroke-dasharray", "5 4");
  }
  const sim = d3.forceSimulation(pts2.map(p => ({ p, x: x(p.x), y: y(p.y.m) })))
    .force("x", d3.forceX(d => x(d.p.x)).strength(0.9)).force("y", d3.forceY(d => y(d.p.y.m)).strength(0.9))
    .force("c", d3.forceCollide(12)).stop();
  for (let i = 0; i < 160; i++) sim.tick();
  const g = svg.append("g").selectAll("g").data(sim.nodes()).join("g").attr("transform", d => `translate(${d.x},${d.y})`);
  g.each(function (d) { const hl = d.p.country.iso3 === highlight; svgFlag(d3.select(this), d.p.country, hl ? 13 : 10, { ring: hl ? hlRing() : "var(--panel)", ringWidth: hl ? 3.5 : 2 }); });
  g.filter(d => d.p.country.iso3 === highlight).raise();
  // names: the highlighted country and the extremes
  const named = [highlight, d3.greatest(pts2, p => p.x).country.iso3, d3.least(pts2, p => p.x).country.iso3,
    d3.greatest(pts2, p => p.y.m).country.iso3, d3.least(pts2, p => p.y.m).country.iso3].filter((v, i, a) => v && a.indexOf(v) === i);
  const boxes = [];
  const hits = bx => sim.nodes().some(n => n.x + 12 > bx.x0 && n.x - 12 < bx.x1 && n.y + 12 > bx.y0 && n.y - 12 < bx.y1) ||
    boxes.some(o => o.x0 < bx.x1 && o.x1 > bx.x0 && o.y0 < bx.y1 && o.y1 > bx.y0) || bx.x0 < m.l || bx.x1 > Wp - 2 || bx.y0 < 0 || bx.y1 > H - m.b;
  named.forEach(iso => {
    const n = sim.nodes().find(d => d.p.country.iso3 === iso); if (!n) return;
    const isHl = iso === highlight, label = isHl ? n.p.country.name.toUpperCase() : n.p.country.name;
    const w = label.length * (isHl ? 8 : 6.6) + 4, h = 14;
    for (const [dx, dy] of [[15, -h / 2], [-15 - w, -h / 2], [-w / 2, -16 - h], [-w / 2, 16], [15, -h - 8], [15, 8], [-15 - w, -h - 8], [-15 - w, 8]]) {
      const bx = { x0: n.x + dx, x1: n.x + dx + w, y0: n.y + dy, y1: n.y + dy + h };
      if (hits(bx)) continue;
      boxes.push(bx);
      svg.append("text").attr("x", bx.x0 + 2).attr("y", bx.y0 + h / 2).attr("dy", "0.35em").attr("font-size", isHl ? 13 : 12).attr("font-weight", isHl ? 800 : 600)
        .attr("fill", isHl ? hlRing() : "var(--ink)").attr("paint-order", "stroke").attr("stroke", "var(--panel)").attr("stroke-width", 3).style("pointer-events", "none").text(label);
      break;
    }
  });
  withTip(g, d => `<div class="tt-head">${flagImg(d.p.country)}${esc(d.p.country.name)}</div>
    <div>${esc(item.label)}: <b>${pct(d.p.y.m)}</b> <span class="tt-muted">(${d.p.country.year} survey)</span></div>
    <div>${esc(ind.short)}: <b>${fmtInd(d.p.x, ind)}</b> <span class="tt-muted">(${d.p.xYear})</span></div>
    <div class="tt-q">Click to open ${esc(d.p.country.name)}.</div>`)
    .style("cursor", "pointer").on("click", (ev, d) => onPick && onPick(d.p.country));
  return { node: svg.node(), r, n: pts2.length };
}
