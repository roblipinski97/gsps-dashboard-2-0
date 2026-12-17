// Landing page: a dotted world map that turns into countries, institutions and answers as the reader scrolls.
import { d3, loadMeta, loadHarmonised, getJSON, pal, onPalette, svgFlag, withTip, pct, num, esc, flagUrl, flagImg,
  pageUrl, fillSelect, rankColor, plural, params, setParams, runColor, runLegend, surveyHtml, countryMenu, isLocal, staffNoun } from "../core.js";
import { drawSurveyMap } from "../charts/surveyMap.js";

const $ = id => document.getElementById(id);
const W = 960, HGT = 560;
const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const DUR = reduce ? 0 : 950;

const [meta, H, world] = await Promise.all([loadMeta(), loadHarmonised(), getJSON("assets/geo/world-dots.json")]);
const C = meta.countries;
const T = meta.totals;
const instTotal = d3.sum(C, c => c.inst_n);
const years = d3.extent(C, c => c.year);

// hero
$("lede").innerHTML = isLocal
  ? `Responses from <b>${num(T.respondents)}</b> employees of local governments in <b>${T.countries}</b> countries about their job attitudes, motivation, work conditions and more.`
  : `Responses from <b>${num(T.respondents)}</b> public servants in <b>${T.countries}</b> governments about their job attitudes, motivation, work conditions and more.`;
countryMenu($("jump"), C, "", v => { if (v) location.href = pageUrl("country.html", { c: v }); }, { none: "Choose…" });

// the two questions used at the end of the story
const findItem = label => meta.harmonised.find(h => h.label === label);
const payItem = findItem("Salary (satisfaction)") || meta.harmonised[0];
const jobItem = findItem("Job satisfaction") || meta.harmonised[1];
const val = (h, c) => (H.all.get(h.id) || []).find(r => r.country === c);

/* ------------------------------------------------------------ positions for every step */
const yOff = (HGT - world.h) / 2;
const nodes = C.map(c => {
  const cen = world.centroids[c.map] || [W / 2, world.h / 2];
  return { c, cx: cen[0], cy: cen[1] + yOff, pay: val(payItem, c), job: val(jobItem, c) };
});
// Everything below adapts to the number of countries: flags shrink where countries sit close together,
// bubbles and clusters are measured and scaled so that they always fit the frame side by side.
const N = nodes.length;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rScale = d3.scaleSqrt().domain([0, d3.max(C, c => c.respondents || 0)]).range([6, 50]);
const area1 = d3.sum(nodes, n => Math.PI * (rScale(n.c.respondents || 0) + 1.5) ** 2);
const k1 = Math.min(1, Math.sqrt(0.075 * W * HGT / area1));          // bubbles may cover about 7.5% of the frame
nodes.forEach(n => { n.rb = Math.max(6, rScale(n.c.respondents || 0) * k1); });

function settle(ns, { x, y, r, strength = 0.3, iters = 260, init }) {
  const sim = d3.forceSimulation(ns.map((n, i) => ({ n, ...(init ? init(n, i) : { x: x(n), y: y(n) }) })))
    .force("x", d3.forceX(d => x(d.n)).strength(strength))
    .force("y", d3.forceY(d => y(d.n)).strength(strength))
    .force("c", d3.forceCollide(d => r(d.n)).iterations(3)).stop();
  for (let i = 0; i < iters; i++) sim.tick();
  return new Map(sim.nodes().map(d => [d.n.c.iso3, [d.x, d.y]]));
}

// one cluster per region, measured, then set side by side; if they don't fit, everything is scaled down and laid out again
const regions = d3.groups(nodes, n => n.c.region).sort((a, b) => b[1].length - a[1].length).map(d => d[0]);
// region names under the clusters: on two lines ("Latin America / & Caribbean") when one line each would not fit
const textW = t => t.length * 7.3;
const twoLines = d3.sum(regions, r => textW(r) + 26) > 860;
const regLines = r => (twoLines && r.includes(" & ") ? [r.slice(0, r.indexOf(" & ")), r.slice(r.indexOf(" & ") + 1)] : twoLines && r.includes(" ") && r.length > 14 ? [r.slice(0, r.lastIndexOf(" ")), r.slice(r.lastIndexOf(" ") + 1)] : [r]);
const labW = r => d3.max(regLines(r), textW) + 10;
function clusters(radius, cy, maxW = 880, maxH = 380) {
  let s = 1, out;
  for (let pass = 0; pass < 5; pass++) {
    const parts = regions.map(r => {
      const ns = nodes.filter(n => n.c.region === r);
      // start from a spiral, largest first, so the layout is the same on every visit
      const sorted = [...ns].sort((a, b) => radius(b, s) - radius(a, s));
      const p = settle(sorted, { x: () => 0, y: () => 0, r: n => radius(n, s), strength: 0.09, iters: 300,
        init: (n, i) => ({ x: 14 * Math.sqrt(i) * Math.cos(i * 2.39996), y: 14 * Math.sqrt(i) * Math.sin(i * 2.39996) }) });
      const ext = ns.map(n => [p.get(n.c.iso3), radius(n, s)]);
      const x0 = d3.min(ext, ([q, rr]) => q[0] - rr), x1 = d3.max(ext, ([q, rr]) => q[0] + rr);
      const y0 = d3.min(ext, ([q, rr]) => q[1] - rr), y1 = d3.max(ext, ([q, rr]) => q[1] + rr);
      const w = Math.max(x1 - x0, labW(r));
      return { r, ns, p, x0: x0 - (w - (x1 - x0)) / 2, w, y0, h: y1 - y0 };
    });
    const gap = 26, total = d3.sum(parts, d => d.w) + gap * (parts.length - 1), tallest = d3.max(parts, d => d.h);
    out = { parts, total, gap, s };
    if (total <= maxW && tallest <= maxH) break;
    s *= Math.min(maxW / total, maxH / tallest) * 0.97;
  }
  const pos = new Map(), cx = new Map();
  let x = (W - out.total) / 2;
  out.parts.forEach(d => {
    const dx = x - d.x0;
    d.ns.forEach(n => { const q = d.p.get(n.c.iso3); pos.set(n.c.iso3, [q[0] + dx, q[1] + cy]); });
    cx.set(d.r, x + d.w / 2);
    x += d.w + out.gap;
  });
  return { pos, cx, s: out.s };
}

const pos = [], regX = [];
// 0: flags pinned to the map, smaller where many countries are close together (Europe)
nodes.forEach(n => {
  const near = nodes.filter(o => o !== n && Math.hypot(o.cx - n.cx, o.cy - n.cy) < 70).length;
  n.r0 = clamp(9 * Math.sqrt(12 / Math.max(12, near)), 6.5, 9);
});
pos[0] = settle(nodes, { x: n => n.cx, y: n => n.cy, r: n => n.r0 + 1.5, strength: 0.7 });
// 1: bubbles sized by respondents, near home
pos[1] = settle(nodes, { x: n => n.cx, y: n => n.cy, r: n => n.rb + 1.5, strength: 0.2 });
// 2: bubbles grouped by region
const L2 = clusters((n, s) => Math.max(n.rb * s, 6) + 1.5, 270);
pos[2] = L2.pos; regX[2] = L2.cx;
nodes.forEach(n => { n.rb2 = Math.max(6, n.rb * L2.s); });
// 3: each country's institutions as a cluster of small dots, by region
const DOT0 = 2.1, SP0 = 2.35;
const instR = (n, s) => Math.max(10 * s, Math.sqrt(n.c.inst_n) * SP0 * s * 1.25 + 4 * s);
const L3 = clusters((n, s) => instR(n, s) + 9 * Math.max(s, 0.7), 290);
pos[3] = L3.pos; regX[3] = L3.cx;
const s3 = L3.s, DOT = Math.max(1.3, DOT0 * s3), SP = SP0 * s3, flag3 = clamp(9 * s3, 6, 9);
nodes.forEach(n => { n.ri = instR(n, s3); });
// 4 and 5: flags a little smaller when there are many countries
const r45 = clamp(14 * Math.sqrt(30 / N), 8, 14);
// 4: salary satisfaction along one line
const payN = nodes.filter(n => n.pay);
const xPay = d3.scaleLinear().domain(d3.extent(payN, n => n.pay.m)).nice().range([110, 860]);
pos[4] = settle(payN, { x: n => xPay(n.pay.m), y: () => 280, r: () => r45, strength: 0.5 });
// 5: salary vs job satisfaction
const both = nodes.filter(n => n.pay && n.job);
const ext = d3.extent(both.flatMap(n => [n.pay.m, n.job.m]));
const dom = [Math.max(0, Math.floor(ext[0] * 10) / 10), Math.min(1, Math.ceil(ext[1] * 10) / 10)];
const sx = d3.scaleLinear().domain(dom).range([230, 820]);
const sy = d3.scaleLinear().domain(dom).range([500, 40]);
pos[5] = settle(both, { x: n => sx(n.pay.m), y: n => sy(n.job.m), r: () => r45 - 0.5, strength: 0.9 });

/* ------------------------------------------------------------ text of the steps, from the data */
const byResp = [...C].sort((a, b) => (b.respondents || 0) - (a.respondents || 0));
const regionCounts = regions.map(r => `${r} (${nodes.filter(n => n.c.region === r).length})`);
const payHi = d3.greatest(payN, n => n.pay.m), payLo = d3.least(payN, n => n.pay.m);
const jobBeats = both.filter(n => n.job.m > n.pay.m).length;
const steps = [
  isLocal ? { h: `Local governments in ${T.countries} countries`, p: `Since ${years[0]}, local governments in ${T.countries} countries have asked their employees what their work is like, with the Global Survey's questions or comparable surveys of their own. <b>Scroll to see who answered.</b>` }
    : { h: `${T.countries} governments`, p: `Since ${years[0]}, ${T.countries} governments have asked their public servants what their work is like, with the Global Survey's questions or comparable surveys of their own. <b>Scroll to see who answered.</b>` },
  { h: `${num(T.respondents)} public servants`, p: `Each circle is one country, sized by how many people answered. The biggest surveys were in ${byResp[0].name} (${num(byResp[0].respondents)}) and ${byResp[1].name} (${num(byResp[1].respondents)}); the smallest in ${byResp.at(-1).name} (${num(byResp.at(-1).respondents)}).` },
  { h: `${regions.length} regions`, p: `By World Bank region: ${regionCounts.join(", ")}.` },
  { h: `${num(instTotal)} institutions`, p: `Each small dot is a ministry, agency or other institution with its own results. Results often differ more between institutions of one government than between countries. <a href="institutions.html">See how they compare</a>.` },
  { h: "Are they happy with their pay?", p: `Asked whether they are satisfied with their salary, public servants answer very differently: from <b>${pct(payLo.pay.m)}</b> in ${payLo.c.name} to <b>${pct(payHi.pay.m)}</b> in ${payHi.c.name}.` },
  { h: "And with their job?", p: `${jobBeats === both.length ? `In <b>all ${both.length}</b> countries` : `In <b>${jobBeats} of the ${both.length}</b> countries`} that asked both questions, more public servants are satisfied with their job than with their pay. Countries above the line are happier with the job. <a href="compare.html">Compare countries on any question</a>.` }
];
// the text of each step sits next to the chart; empty steps underneath set how far to scroll
$("cards").innerHTML = steps.map((s, i) => `<div class="step-card" data-i="${i}"><h3>${esc(s.h)}</h3><p>${s.p}</p></div>`).join("");
$("steps").innerHTML = steps.map((s, i) => `<div class="step" data-i="${i}"></div>`).join("");
$("dots").innerHTML = steps.map((s, i) => `<button type="button" data-i="${i}" aria-label="Step ${i + 1}: ${esc(s.h)}"></button>`).join("");

/* ------------------------------------------------------------ drawing */
let current = 0, svg, L = {};
function build() {
  const P = pal();
  $("stage").innerHTML = "";
  svg = d3.select($("stage")).append("svg").attr("viewBox", `0 0 ${W} ${HGT}`).attr("role", "img")
    .attr("aria-label", "Map of the countries in the Global Survey of Public Servants");
  // countries coloured by who ran the survey: the national government or the GSPS consortium
  const byMap = new Map(C.map(c => [c.map, c]));
  L.dots = svg.append("g").selectAll("circle").data(world.dots).join("circle")
    .attr("cx", d => d[0]).attr("cy", d => d[1] + yOff).attr("r", world.step * 0.36)
    .attr("fill", d => (byMap.has(world.names[d[2]]) ? runColor(byMap.get(world.names[d[2]])) : "var(--land)"));
  $("map-legend").innerHTML = runLegend();
  L.axes = svg.append("g").attr("opacity", 0);
  L.labels = svg.append("g").attr("opacity", 0);
  regions.forEach(r => {
    const ns = nodes.filter(n => n.c.region === r), lines = regLines(r);
    const g = L.labels.append("g").attr("class", "reglab").attr("data-r", r).attr("text-anchor", "middle");
    lines.forEach((l, i) => g.append("text").attr("y", i * 15).attr("font-size", 13).attr("font-weight", 600).attr("fill", "var(--ink)").text(l));
    g.append("text").attr("y", lines.length * 15 + 1).attr("font-size", 12).attr("fill", "var(--ink-3)").text(plural(ns.length, "country", "countries"));
  });
  L.leaders = svg.append("g").selectAll("line").data(nodes).join("line").attr("stroke", "var(--ink-2)").attr("stroke-width", 0.8);
  L.inst = svg.append("g");
  nodes.forEach(n => {
    n.instDots = d3.range(n.c.inst_n).map(i => {
      const a = i * 2.39996, rr = SP * Math.sqrt(i + 0.5) * 1.25;
      return { n, dx: rr * Math.cos(a), dy: rr * Math.sin(a) };
    });
  });
  L.instDots = L.inst.selectAll("circle").data(nodes.flatMap(n => n.instDots)).join("circle").attr("r", DOT).attr("fill", P.accent);
  L.nodes = svg.append("g").selectAll("g.node").data(nodes).join("g").attr("class", "node");
  L.bubbles = L.nodes.append("circle").attr("fill", P.accent).attr("fill-opacity", 0.16).attr("stroke", P.accent).attr("stroke-width", 1.2);
  L.flags = L.nodes.append("g");
  L.flags.each(function (n) { svgFlag(d3.select(this), n.c, 12, { ring: runColor(n.c), ringWidth: 3 }); });
  withTip(L.nodes, n => `<div class="tt-head">${flagImg(n.c)}${esc(n.c.name)}</div>${surveyHtml(n.c)}
      ${n.c.inst_n ? `<div class="tt-muted">Results for ${plural(n.c.inst_n, "institution")}</div>` : ""}
      ${current >= 4 && n.pay ? `<div>Satisfied with salary: <b>${pct(n.pay.m)}</b></div>` : ""}
      ${current === 5 && n.job ? `<div>Satisfied with job: <b>${pct(n.job.m)}</b></div>` : ""}
      <div class="tt-q">Click to open ${esc(n.c.name)}</div>`)
    .style("cursor", "pointer").on("click", (ev, n) => { location.href = pageUrl("country.html", { c: n.c.iso3, h: current === 5 ? jobItem.id : current === 4 ? payItem.id : null }); });
  L.nodes.on("pointerenter.grow", function (ev, n) {
    d3.select(this).raise().select("g").interrupt().transition().duration(120).attr("transform", `translate(0,${n.fy}) scale(${Math.max(n.fs * 1.5, 13 / 12)})`);
  }).on("pointerleave.grow", function (ev, n) {
    d3.select(this).select("g").transition().duration(160).attr("transform", `translate(0,${n.fy}) scale(${n.fs})`);
  });
  drawAxes();
  go(current, true);
}

function drawAxes() {
  const g = L.axes;
  g.append("g").attr("class", "ax4");
  const a4 = g.select(".ax4");
  xPay.ticks(6).forEach(t => {
    a4.append("line").attr("x1", xPay(t)).attr("x2", xPay(t)).attr("y1", 330).attr("y2", 338).attr("stroke", "var(--ink-4)");
    a4.append("text").attr("x", xPay(t)).attr("y", 354).attr("text-anchor", "middle").attr("font-size", 12).attr("fill", "var(--ink-3)").text(pct(t));
  });
  a4.append("line").attr("x1", xPay.range()[0]).attr("x2", xPay.range()[1]).attr("y1", 330).attr("y2", 330).attr("stroke", "var(--ink-4)");
  a4.append("text").attr("x", (xPay.range()[0] + xPay.range()[1]) / 2).attr("y", 380).attr("text-anchor", "middle").attr("font-size", 13).attr("font-weight", 600).attr("fill", "var(--ink)")
    .text(`Share of ${staffNoun()} satisfied with their salary`);
  [payLo, payHi].forEach(n => a4.append("text").attr("x", xPay(n.pay.m)).attr("y", 250).attr("text-anchor", "middle").attr("font-size", 12).attr("font-weight", 600).attr("fill", "var(--ink)").text(`${n.c.name} ${pct(n.pay.m)}`));

  const a5 = g.append("g").attr("class", "ax5");
  const tk = sx.ticks(5);
  tk.forEach(t => {
    a5.append("line").attr("x1", sx(t)).attr("x2", sx(t)).attr("y1", sy(dom[0])).attr("y2", sy(dom[1])).attr("stroke", "var(--line-2)");
    a5.append("line").attr("y1", sy(t)).attr("y2", sy(t)).attr("x1", sx(dom[0])).attr("x2", sx(dom[1])).attr("stroke", "var(--line-2)");
    a5.append("text").attr("x", sx(t)).attr("y", sy(dom[0]) + 18).attr("text-anchor", "middle").attr("font-size", 12).attr("fill", "var(--ink-3)").text(pct(t));
    a5.append("text").attr("x", sx(dom[0]) - 8).attr("y", sy(t)).attr("dy", "0.32em").attr("text-anchor", "end").attr("font-size", 12).attr("fill", "var(--ink-3)").text(pct(t));
  });
  a5.append("line").attr("x1", sx(dom[0])).attr("y1", sy(dom[0])).attr("x2", sx(dom[1])).attr("y2", sy(dom[1])).attr("stroke", "var(--ink-2)").attr("stroke-width", 1.2);
  const ang = Math.atan2(sy(dom[1]) - sy(dom[0]), sx(dom[1]) - sx(dom[0])) * 180 / Math.PI;
  const lp = dom[0] + 0.55 * (dom[1] - dom[0]);
  a5.append("text").attr("transform", `translate(${sx(lp) + 8},${sy(lp) + 8}) rotate(${ang})`).attr("dy", "0.9em").attr("font-size", 12).attr("fill", "var(--ink-2)").text("Equally satisfied with both");
  a5.append("text").attr("x", (sx(dom[0]) + sx(dom[1])) / 2).attr("y", sy(dom[0]) + 42).attr("text-anchor", "middle").attr("font-size", 13).attr("font-weight", 600).attr("fill", "var(--ink)").text("Satisfied with their salary");
  a5.append("text").attr("transform", `translate(${sx(dom[0]) - 48},${(sy(dom[0]) + sy(dom[1])) / 2}) rotate(-90)`).attr("text-anchor", "middle").attr("font-size", 13).attr("font-weight", 600).attr("fill", "var(--ink)").text("Satisfied with their job");
}

function go(k, instant) {
  current = k;
  const t = svg.transition().duration(instant ? 0 : DUR).ease(d3.easeCubicInOut);
  const p = pos[k];
  const flagR = n => (k === 0 ? n.r0 : k === 1 ? clamp(n.rb * 0.62, 6, 12) : k === 2 ? clamp(n.rb2 * 0.62, 6, 12) : k === 3 ? flag3 : r45 - 1);
  const at = n => p.get(n.c.iso3) || pos[Math.min(k, 3)].get(n.c.iso3) || [n.cx, n.cy];
  const shown = n => (k < 4 ? true : p.has(n.c.iso3));

  L.dots.transition(t).attr("opacity", k === 0 ? 1 : k === 1 ? 0.28 : 0);
  // the survey-type colours (map, flag rings, legend) belong to the map steps
  $("map-legend").classList.toggle("off", k > 1);
  L.flags.selectAll("circle.ring").transition(t).attr("stroke", n => (k <= 1 ? runColor(n.c) : "var(--panel)")).attr("stroke-width", k <= 1 ? 3 : 2);
  L.leaders.transition(t)
    .attr("x1", n => n.cx).attr("y1", n => n.cy).attr("x2", n => pos[0].get(n.c.iso3)[0]).attr("y2", n => pos[0].get(n.c.iso3)[1])
    .attr("opacity", n => (k === 0 && Math.hypot(n.cx - pos[0].get(n.c.iso3)[0], n.cy - pos[0].get(n.c.iso3)[1]) > 4 ? 0.7 : 0));
  L.nodes.style("pointer-events", n => (shown(n) ? null : "none"));
  L.nodes.transition(t).attr("transform", n => `translate(${at(n)[0]},${at(n)[1]})`).attr("opacity", n => (shown(n) ? 1 : 0));
  L.bubbles.transition(t).attr("r", n => (k === 1 ? n.rb : k === 2 ? n.rb2 : 0));
  nodes.forEach(n => { n.fy = k === 3 ? -(n.ri + 3) : 0; n.fs = flagR(n) / 12; });
  L.flags.transition(t).attr("transform", n => `translate(0,${n.fy}) scale(${n.fs})`);
  L.instDots.transition(t)
    .attr("cx", d => { const c = (pos[3].get(d.n.c.iso3)); return k === 3 ? c[0] + d.dx : at(d.n)[0]; })
    .attr("cy", d => { const c = (pos[3].get(d.n.c.iso3)); return k === 3 ? c[1] + d.dy : at(d.n)[1]; })
    .attr("opacity", k === 3 ? 0.85 : 0);
  // region labels sit under each cluster
  L.labels.transition(t).attr("opacity", k === 2 || k === 3 ? 1 : 0);
  regions.forEach(r => {
    const ns = nodes.filter(n => n.c.region === r);
    const bottom = d3.max(ns, n => (pos[k === 3 ? 3 : 2].get(n.c.iso3)[1] + (k === 3 ? n.ri : n.rb2)));
    const x = regX[k === 3 ? 3 : 2].get(r);
    L.labels.select(`g.reglab[data-r="${r}"]`).transition(t).attr("transform", `translate(${x},${bottom + 22})`);
  });
  L.axes.transition(t).attr("opacity", k >= 4 ? 1 : 0);
  L.axes.select(".ax4").transition(t).attr("opacity", k === 4 ? 1 : 0);
  L.axes.select(".ax5").transition(t).attr("opacity", k === 5 ? 1 : 0);
}

build();
onPalette(build);

// steps: whichever empty step is in the middle of the screen sets the text and the chart
function activate(k) {
  document.querySelectorAll(".step-card").forEach(el => el.classList.toggle("is-active", +el.dataset.i === k));
  document.querySelectorAll("#dots button").forEach(el => (+el.dataset.i === k ? el.setAttribute("aria-current", "step") : el.removeAttribute("aria-current")));
  if (k !== current) go(k);
}
const obs = new IntersectionObserver(entries => {
  entries.forEach(e => { if (e.isIntersecting) activate(+e.target.dataset.i); });
}, { rootMargin: "-45% 0px -45% 0px" });
document.querySelectorAll(".step").forEach(s => obs.observe(s));
activate(0);
// the dots jump to a step
$("dots").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  const r = document.querySelector(`.step[data-i="${b.dataset.i}"]`).getBoundingClientRect();
  window.scrollTo({ top: scrollY + r.top + r.height / 2 - innerHeight / 2, behavior: reduce ? "auto" : "smooth" });
});

/* ------------------------------------------------------------ test: other civil service-wide surveys */
let svMap = null, surveys = null;
async function drawSv() {
  surveys = surveys || await getJSON("data/surveys.json");
  svMap = await drawSurveyMap($("sv-map"), { meta, surveys, flags: $("sv-flags").checked });
  const n = svMap.counts;
  $("sv-legend").innerHTML = runLegend({ other: true });
  $("sv-sub").innerHTML = `The ${n.data} countries in the GSPS${n.pending ? ` (and ${n.pending} more whose surveys are being added)` : ""}, by who ran the survey, and ${n.other} other countries where some form of civil service-wide survey is known to run but at present could not be included in the GSPS dataset.<br>Hover over a country for its survey; click it to keep the card open and follow the link. Scroll or use the buttons to zoom.`;
  $("sv-note").textContent = `Test version. Survey names, years, institutions and links for surveys outside the GSPS come from the GSPS team's search of public sources (2026) and may be incomplete.${n.also ? ` For ${n.also} countries in the GSPS, other surveys found are listed under the GSPS survey.` : ""} Circles mark small states.`;
}
async function setView(v, push = true) {
  const on = v === "surveys";
  $("sv-toggle").setAttribute("aria-pressed", on);
  $("view-data").setAttribute("aria-pressed", !on);
  $("surveys").hidden = !on;
  $("scrolly").hidden = on;
  if (push) setParams({ view: on ? "surveys" : null });
  if (on) await drawSv();
}
// the map of other surveys is about central governments only
if (isLocal) $("sv-toggle").hidden = true;
$("sv-toggle").addEventListener("click", () => setView("surveys"));
$("view-data").addEventListener("click", () => setView(null));
$("sv-in").addEventListener("click", () => svMap && svMap.zoomBy(1.6));
$("sv-out").addEventListener("click", () => svMap && svMap.zoomBy(1 / 1.6));
$("sv-reset").addEventListener("click", () => svMap && svMap.reset());
$("sv-flags").addEventListener("change", () => svMap && svMap.showFlags($("sv-flags").checked));
onPalette(() => { if (!$("surveys").hidden) drawSv(); });
let svW = 0;
new ResizeObserver(() => { const w = $("sv-map").clientWidth; if (!$("surveys").hidden && w && Math.abs(w - svW) > 40) { svW = w; drawSv(); } }).observe($("surveys"));
if (params().get("view") === "surveys" && !isLocal) setView("surveys", false);

/* ------------------------------------------------------------ did you know? */
const facts = [];
const items = [...meta.harmonised].sort((a, b) => b.n - a.n);
for (const h of items.slice(0, 4)) {
  const rs = H.all.get(h.id) || [];
  const hi = d3.greatest(rs, r => r.m), lo = d3.least(rs, r => r.m);
  facts.push({ flags: [lo.country, hi.country],
    text: `${h.short}: from ${pct(lo.m)} of public servants in ${lo.country.name} to ${pct(hi.m)} in ${hi.country.name}.`,
    href: pageUrl("compare.html", { h: h.id }), link: `Compare all ${h.n} countries` });
}
const gaps = [];
for (const h of meta.harmonised) {
  const byC = d3.group((H.groups.get(h.id) || []).filter(r => r.group === "Gender"), r => r.country.iso3);
  for (const [, rs] of byC) {
    const f = rs.find(r => r.cat === "Female"), m = rs.find(r => r.cat === "Male");
    if (!f || !m) continue;
    const separate = f.lo != null && m.lo != null && (f.lo > m.hi || m.lo > f.hi);
    if (separate) gaps.push({ h, f, m, d: Math.abs(f.m - m.m) });
  }
}
gaps.sort((a, b) => b.d - a.d);
const seen = new Set();
for (const g of gaps) {
  if (seen.has(g.f.country.iso3) || seen.size >= 2) continue;
  seen.add(g.f.country.iso3);
  facts.push({ flags: [g.f.country], text: `${g.h.short}: ${pct(g.f.m)} of women and ${pct(g.m.m)} of men in ${g.f.country.name}'s public service.`,
    href: pageUrl("country.html", { c: g.f.country.iso3, h: g.h.id }), link: `See ${g.f.country.name} by group` });
}
const spreads = [];
for (const h of meta.harmonised) {
  for (const [, rs] of d3.group(H.inst.get(h.id) || [], r => r.country.iso3)) {
    if (rs.length < 15) continue;
    const lo = d3.least(rs, r => r.m), hi = d3.greatest(rs, r => r.m);
    spreads.push({ h, c: rs[0].country, lo, hi, n: rs.length, d: hi.m - lo.m });
  }
}
spreads.sort((a, b) => b.d - a.d);
spreads.slice(0, 2).forEach(s => facts.push({ flags: [s.c],
  text: `${s.h.short}: from ${pct(s.lo.m)} to ${pct(s.hi.m)} across ${s.n} institutions in ${s.c.name}.`,
  href: pageUrl("institutions.html", { mode: "across", h: s.h.id }), link: "Compare institutions" }));
const pj = both.map(n => ({ n, d: n.job.m - n.pay.m })).sort((a, b) => b.d - a.d)[0];
if (pj) facts.push({ flags: [pj.n.c], text: `In ${pj.n.c.name}, ${pct(pj.n.job.m)} of public servants are satisfied with their job, but only ${pct(pj.n.pay.m)} with their salary.`,
  href: pageUrl("country.html", { c: pj.n.c.iso3, h: payItem.id }), link: `See ${pj.n.c.name}` });
// interleave so consecutive facts differ in kind
const order = d3.shuffle(d3.range(facts.length));
let fi = 0, timer;
function showFact(i) {
  fi = (i + facts.length) % facts.length;
  const f = facts[order[fi]];
  $("fact").innerHTML = `<div class="flags">${f.flags.map(c => flagImg(c, 46)).join("")}</div><div><p>${esc(f.text)}</p><a href="${f.href}">${esc(f.link)}</a></div>`;
}
const restart = () => { clearInterval(timer); if (!reduce) timer = setInterval(() => showFact(fi + 1), 9000); };
$("fact-prev").addEventListener("click", () => { showFact(fi - 1); restart(); });
$("fact-next").addEventListener("click", () => { showFact(fi + 1); restart(); });
$("facts").addEventListener("pointerenter", () => clearInterval(timer));
$("facts").addEventListener("pointerleave", restart);
showFact(0); restart();
