// The country on a globe, as on the Atlas of Economic Complexity country pages: an orthographic view centred on the
// country, white land with thin borders, the country in dark turquoise (or dark blue with the red-blue colours).
// Disputed areas (assets/geo/disputed.json: administered by one country, claimed by another) have dashed outlines;
// they are white like the rest of the land, or grey when the country shown is one of the parties to the dispute.
import { d3, getJSON, feature, paletteKey, themeKey } from "../core.js";

const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let geo = null;
async function loadGeo() {
  if (!geo) {
    const [w, dsp] = await Promise.all([getJSON("assets/geo/world-countries.json"), getJSON("assets/geo/disputed.json").catch(() => ({ features: [] }))]);
    const land = feature(w, w.objects.countries).features.filter(f => f.properties.name !== "Antarctica");
    geo = { land, byIso: new Map(land.filter(f => f.properties.iso3).map(f => [f.properties.iso3, f])), disputed: dsp.features || [] };
  }
  return geo;
}
// the centre of the country's largest piece of land (so that France or the US are centred on the mainland)
function centreOf(f) {
  let g = f.geometry;
  if (g.type === "MultiPolygon") g = g.coordinates.map(c => ({ type: "Polygon", coordinates: c })).sort((a, b) => d3.geoArea(b) - d3.geoArea(a))[0];
  return d3.geoCentroid(g);
}
const colours = () => {
  const dark = themeKey() === "dark", rb = paletteKey() === "rb";
  return dark
    ? { ocean0: "#26333F", ocean1: "#18212B", land: "#3B4755", border: "#66727F", country: rb ? "#7FA6EA" : "#3CC4B5", claimed: "#6E7986", dash: "#C7CFD8", rim: "#56626F" }
    : { ocean0: "#E4EDF0", ocean1: "#B7CAD0", land: "#FFFFFF", border: "#6E7A86", country: rb ? "#2B3A8C" : "#16626F", claimed: "#A3ADB7", dash: "#2F3A46", rim: "#5E6B78" };
};

const state = new WeakMap();   // the rotation each globe shows, so that the next country turns into view from it

/** el: the box (its size sets the globe's); iso3: the country to show */
export async function drawGlobe(el, iso3, { size = null, label = "" } = {}) {
  const { land, byIso, disputed } = await loadGeo();
  const f = byIso.get(iso3);
  const S = Math.max(120, Math.round(size || Math.min(el.clientWidth, el.clientHeight || el.clientWidth)));
  const C = colours();
  const [lon, lat] = f ? centreOf(f) : [0, 20];
  const target = [-lon, -Math.max(-55, Math.min(60, lat)), 0];
  const prev = state.get(el);
  el.innerHTML = "";
  const proj = d3.geoOrthographic().scale(S / 2 - 2).translate([S / 2, S / 2]).clipAngle(90).precision(0.4);
  const path = d3.geoPath(proj);
  const uid = "gl" + Math.random().toString(36).slice(2, 7);
  const svg = d3.select(el).append("svg").attr("width", S).attr("height", S).attr("viewBox", `0 0 ${S} ${S}`)
    .attr("role", "img").attr("aria-label", label || (f ? `${f.properties.name} on a globe` : "Globe"));
  const defs = svg.append("defs");
  const oc = defs.append("radialGradient").attr("id", `${uid}-oc`).attr("cx", "38%").attr("cy", "32%").attr("r", "75%");
  oc.append("stop").attr("offset", "0%").attr("stop-color", C.ocean0);
  oc.append("stop").attr("offset", "100%").attr("stop-color", C.ocean1);
  const sh = defs.append("radialGradient").attr("id", `${uid}-sh`).attr("cx", "36%").attr("cy", "30%").attr("r", "78%");
  sh.append("stop").attr("offset", "0%").attr("stop-color", "#fff").attr("stop-opacity", themeKey() === "dark" ? 0.06 : 0.22);
  sh.append("stop").attr("offset", "62%").attr("stop-color", "#fff").attr("stop-opacity", 0);
  sh.append("stop").attr("offset", "100%").attr("stop-color", "#000").attr("stop-opacity", themeKey() === "dark" ? 0.28 : 0.12);

  const sphere = { type: "Sphere" };
  const gOcean = svg.append("path").attr("fill", `url(#${uid}-oc)`);
  const gLand = svg.append("g");
  const lands = gLand.selectAll("path").data(land).join("path")
    .attr("fill", d => (d === f ? C.country : C.land)).attr("stroke", C.border).attr("stroke-width", 0.5).attr("stroke-linejoin", "round");
  // disputed areas over the countries: white (or grey when the country shown is a party to it), dashed outline
  const mine = d => d.properties.claims.includes(iso3);
  const gDisp = svg.append("g");
  const disp = gDisp.selectAll("path").data(disputed).join("path")
    .attr("fill", d => (mine(d) ? C.claimed : C.land)).attr("stroke", C.dash).attr("stroke-width", 0.7).attr("stroke-dasharray", "2.2 1.6");
  // the country again, outlined, so its edge is crisp; a ring around it when it is too small to see
  const gMe = svg.append("path").attr("fill", "none").attr("stroke", C.country).attr("stroke-width", 0.8);
  const ring = svg.append("circle").attr("fill", "none").attr("stroke", C.country).attr("stroke-width", 1.6).attr("r", 7).attr("opacity", 0);
  svg.append("path").attr("class", "globe-shade").attr("fill", `url(#${uid}-sh)`).style("pointer-events", "none");
  svg.append("path").attr("class", "globe-rim").attr("fill", "none").attr("stroke", C.rim).attr("stroke-width", 0.9);
  const centre = f ? centreOf(f) : null;
  function render(rot) {
    proj.rotate(rot);
    gOcean.attr("d", path(sphere));
    svg.selectAll(".globe-shade, .globe-rim").attr("d", path(sphere));
    lands.attr("d", path);
    disp.attr("d", d => path(d) || "");
    gMe.attr("d", f ? path(f) || "" : "");
    if (f) {
      const a = path.area(f), p = proj(centre);
      ring.attr("opacity", a < 60 && p ? 1 : 0).attr("cx", p ? p[0] : 0).attr("cy", p ? p[1] : 0);
    }
  }
  // turn to the country: from the last country shown, or a short turn on arrival
  const from = prev ? prev.slice() : [target[0] + 35, target[1] - 8, 0];
  while (from[0] - target[0] > 180) from[0] -= 360;
  while (from[0] - target[0] < -180) from[0] += 360;
  state.set(el, target);
  if (reduce) { render(target); return svg.node(); }
  const ip = d3.interpolate(from, target);
  render(from);
  d3.select(el).interrupt().transition().duration(prev ? 1200 : 1500).ease(d3.easeCubicInOut).tween("rotate", () => t => render(ip(t)));
  return svg.node();
}
