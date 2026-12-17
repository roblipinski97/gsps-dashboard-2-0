// Test map: countries in the GSPS (coloured by who ran the survey) and countries where some other
// civil service-wide survey is known to run. Zoomable; hover for the survey, click to keep the card open.
import { d3, feature, getJSON, pal, esc, flagImg, svgFlag, withTip, num, runColor, surveyHtml } from "../core.js";

let topo;

// centre of a country's largest piece (mainland France, the contiguous United States...)
function mainCentroid(f, path) {
  if (f.geometry.type !== "MultiPolygon") return path.centroid(f);
  let best = null, area = -1;
  for (const coords of f.geometry.coordinates) {
    const p = { type: "Polygon", coordinates: coords }, a = path.area(p);
    if (a > area) { area = a; best = p; }
  }
  return path.centroid(best);
}

export async function drawSurveyMap(el, { meta, surveys, flags = false, focus = null, maxH = 680 }) {
  topo = topo || await getJSON("assets/geo/world-countries.json");
  const fc = feature(topo, topo.objects.countries);
  fc.features = fc.features.filter(f => f.properties.iso3 !== "ATA");
  const P = pal().run;
  const inData = new Map(meta.countries.map(c => [c.iso3, c]));
  const pending = new Map(surveys.pending.map(s => [s.iso3, s]));
  const other = d3.group(surveys.other, s => s.iso3);
  const kind = iso => (inData.has(iso) ? "data" : pending.has(iso) ? "pending" : other.has(iso) ? "other" : null);
  const colour = iso => {
    const k = kind(iso);
    if (k === "data") return runColor(inData.get(iso));
    if (k === "pending") return pending.get(iso).run_by === "National government" ? P.nat : P.gsps;
    if (k === "other") return P.other;
    return "var(--land)";
  };
  const who = iso => {   // name and flag code for a country
    const k = kind(iso);
    if (k === "data") return inData.get(iso);
    if (k === "pending") return { name: pending.get(iso).name, iso2: pending.get(iso).iso2, iso3: iso };
    if (k === "other") { const s = other.get(iso)[0]; return { name: s.name, iso2: s.iso2, iso3: iso }; }
    return null;
  };

  function html(iso, links) {
    const k = kind(iso), c = who(iso);
    const head = `<div class="tt-head">${flagImg(c)}${esc(c.name)}</div>`;
    const link = (url, label = "link") => (url ? (links ? `<a href="${esc(url)}" target="_blank" rel="noopener">${label}</a>` : label) : "");
    const items = list => list.map(s => {
      const name = s.en || s.orig;
      const facts = [s.year && `Year <b>${esc(s.year)}</b>`, s.inst && esc(s.inst), s.link && link(s.link)].filter(Boolean);
      return `<div class="sv-item">${name ? `<div class="tt-name">${esc(name)}</div>` : ""}${s.orig && s.en && s.orig !== s.en ? `<div class="tt-orig">${esc(s.orig)}</div>` : ""}${facts.length ? `<div class="tt-muted">${facts.join(" · ")}</div>` : ""}</div>`;
    }).join("");
    // countries in the GSPS that also run other civil service-wide surveys: listed under the GSPS survey
    const alsoRun = other.has(iso) ? `<div class="sv-also"><div class="tt-run"><span class="dot" style="background:${P.other}"></span>Other civil service-wide ${other.get(iso).length > 1 ? "surveys" : "survey"}</div>${items(other.get(iso))}</div>` : "";
    if (k === "data") {
      return head + surveyHtml(c, { links }) + (c.inst_n ? `<div class="tt-muted">Results for ${num(c.inst_n)} institutions</div>` : "") + alsoRun +
        (links ? `<div class="tt-q"><a href="country.html?c=${c.iso3}">See ${esc(c.name)}'s results</a></div>` : `<div class="tt-q">In the GSPS. Click to keep this card open.</div>`);
    }
    if (k === "pending") {
      const s = pending.get(iso);
      return head + surveyHtml({ ...c, run_by: s.run_by, survey: s }, { links }) + alsoRun + `<div class="tt-q">In the GSPS; its results are not yet in this version of the data.</div>`;
    }
    const list = other.get(iso);
    return head + `<div class="tt-run"><span class="dot" style="background:${P.other}"></span>Civil service-wide survey run (not included)</div>` +
      items(list) + (links ? "" : `<div class="tt-q">Click to keep this card open${list.some(s => s.link) ? " and follow the link" : ""}.</div>`);
  }

  el.innerHTML = "";
  el.style.position = "relative";
  // the map's height follows its shape at the panel's width
  const W = Math.max(320, el.clientWidth);
  const proj = d3.geoEqualEarth().fitWidth(W - 12, fc);
  const path = d3.geoPath(proj);
  const bb = path.bounds(fc);
  const H = Math.round(Math.min(maxH, (W - 12) * (bb[1][1] - bb[0][1]) / (bb[1][0] - bb[0][0]) + 12));
  proj.fitExtent([[6, 6], [W - 6, H - 6]], fc);
  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H).attr("role", "img")
    .attr("aria-label", "World map of civil service-wide surveys: countries in the GSPS and other countries with a survey");
  svg.style("overflow", "hidden");   // a zoomed map stays inside its box
  svg.append("rect").attr("width", W).attr("height", H).attr("fill", "transparent");
  const g = svg.append("g");
  const shapes = g.selectAll("path").data(fc.features).join("path").attr("d", path)
    .attr("fill", f => colour(f.properties.iso3)).attr("stroke", "var(--panel)").attr("stroke-width", 0.6)
    .attr("vector-effect", "non-scaling-stroke");
  // one mark per country (some have separate small territories under the same code): its largest piece
  const marked = [...d3.group(fc.features.filter(f => kind(f.properties.iso3)), f => f.properties.iso3).values()]
    .map(fs => d3.greatest(fs, f => path.area(f)));
  marked.forEach(f => { [f.cx, f.cy] = mainCentroid(f, path); });
  // small states get a ring so they can be seen and pointed at
  const small = marked.filter(f => path.area(f) < 40);
  const rings = g.append("g").selectAll("circle").data(small).join("circle").attr("cx", f => f.cx).attr("cy", f => f.cy).attr("r", 4.5)
    .attr("fill", f => colour(f.properties.iso3)).attr("stroke", "var(--ink)").attr("stroke-width", 1).attr("vector-effect", "non-scaling-stroke");
  const flagLayer = g.append("g").style("display", flags ? null : "none");
  const flagMarks = flagLayer.selectAll("g").data(marked).join("g").attr("transform", f => `translate(${f.cx},${f.cy})`);
  flagMarks.each(function (f) { svgFlag(d3.select(this), who(f.properties.iso3), 7); });

  const live = [shapes.filter(f => kind(f.properties.iso3)), rings, flagMarks];
  let card = null;
  const closeCard = () => { if (card) { card.remove(); card = null; } };
  live.forEach(sel => {
    withTip(sel, f => html(f.properties.iso3, false)).style("cursor", "pointer")
      .on("click", (ev, f) => {
        ev.stopPropagation(); closeCard();
        const [mx, my] = d3.pointer(ev, el);
        card = document.createElement("div");
        card.className = "sv-card";
        card.innerHTML = `<button type="button" class="sv-close" aria-label="Close">×</button>${html(f.properties.iso3, true)}`;
        el.appendChild(card);
        const w = card.offsetWidth, h = card.offsetHeight;
        card.style.left = `${Math.max(4, Math.min(W - w - 4, mx + 12))}px`;
        card.style.top = `${Math.max(4, Math.min(H - h - 4, my - 20))}px`;
        card.querySelector(".sv-close").addEventListener("click", closeCard);
        d3.select(".gsps-tip").classed("on", false);
      });
  });
  svg.on("click", closeCard);
  shapes.filter(f => kind(f.properties.iso3))
    .on("pointerenter.hl", function () { d3.select(this).attr("stroke", "var(--ink)").attr("stroke-width", 1.2).raise(); })
    .on("pointerleave.hl", function () { d3.select(this).attr("stroke", "var(--panel)").attr("stroke-width", 0.6); });

  const zoom = d3.zoom().scaleExtent([1, 14]).translateExtent([[0, 0], [W, H]])
    .on("zoom", ev => {
      const k = ev.transform.k;
      g.attr("transform", ev.transform);
      rings.attr("r", 4.5 / Math.sqrt(k));
      flagMarks.attr("transform", f => `translate(${f.cx},${f.cy}) scale(${1 / Math.sqrt(k)})`);
      closeCard();
    });
  svg.call(zoom).on("dblclick.zoom", null);
  // zoom to a set of countries (a World Bank region): the box around their largest pieces
  let home = d3.zoomIdentity;
  if (focus && focus.length) {
    const want = new Set(focus);
    // Russia and Greenland would stretch the box over half the world, so they don't set it (unless alone)
    const wide = new Set(["RUS", "GRL"]);
    const pick = focus.filter(i => !wide.has(i)).length ? f => want.has(f.properties.iso3) && !wide.has(f.properties.iso3) : f => want.has(f.properties.iso3);
    // each country's largest piece of land (not France's overseas regions, Alaska or Svalbard)
    const pieces = f => (f.geometry && f.geometry.type === "MultiPolygon"
      ? f.geometry.coordinates.map(c => ({ type: "Feature", properties: f.properties, geometry: { type: "Polygon", coordinates: c } })) : [f]);
    const fs = [...d3.group(fc.features.filter(pick), f => f.properties.iso3).values()].map(v => d3.greatest(v.flatMap(pieces), f => path.area(f)));
    if (fs.length) {
      let bs = fs.map(f => path.bounds(f)).sort((a, b) => a[0][0] + a[1][0] - b[0][0] - b[1][0]);
      // a region split by the map's edge (the Pacific islands east of the date line): keep its larger side
      const cx = bs.map(b => (b[0][0] + b[1][0]) / 2);
      let gap = 0, at = -1;
      for (let i = 1; i < cx.length; i++) if (cx[i] - cx[i - 1] > gap) { gap = cx[i] - cx[i - 1]; at = i; }
      if (gap > 0.3 * W) bs = at >= bs.length - at ? bs.slice(0, at) : bs.slice(at);
      // with many countries, the far-off islands at either end don't set the width
      const q = bs.length >= 10 ? 0.03 : 0;
      const x0 = d3.quantile(bs.map(b => b[0][0]), q), x1 = d3.quantile(bs.map(b => b[1][0]), 1 - q),
        y0 = d3.min(bs, b => b[0][1]), y1 = d3.max(bs, b => b[1][1]);
      shapes.attr("fill-opacity", f => (want.has(f.properties.iso3) ? 1 : 0.35));
      const k = Math.max(1, Math.min(10, 0.9 / Math.max((x1 - x0) / W, (y1 - y0) / H)));
      home = d3.zoomIdentity.translate(W / 2 - k * (x0 + x1) / 2, H / 2 - k * (y0 + y1) / 2).scale(k);
      svg.call(zoom.transform, home);
    }
  }
  const counts = { data: inData.size, pending: [...pending.keys()].filter(i => !inData.has(i)).length,
    other: [...other.keys()].filter(i => !inData.has(i) && !pending.has(i)).length,
    also: [...other.keys()].filter(i => inData.has(i) || pending.has(i)).length };
  return {
    counts,
    zoomBy: f => svg.transition().duration(300).call(zoom.scaleBy, f),
    reset: () => svg.transition().duration(450).call(zoom.transform, home),
    showFlags: on => flagLayer.style("display", on ? null : "none")
  };
}
