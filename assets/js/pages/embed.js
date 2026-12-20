// One chart, without the site around it, for embedding in other pages (iframe).
import { d3, loadMeta, loadHarmonised, loadWording, loadCountry, loadWorld, getJSON, params, pal, legendRamp, pageUrl, showError, esc, flagImg, cleanQuestion, instInfo, staffNoun } from "../core.js";
import { drawColumns, drawRanked, drawMatrix, drawGroupGaps, drawScatter, drawIndicatorScatter, groupView } from "../charts/crossCountry.js";
import { drawCoverage, drawCoverageScatter } from "../charts/coverage.js";
import { drawSurveyMap } from "../charts/surveyMap.js";
import { drawGlyphGrid, GROUPS, GROUP_LABEL } from "../charts/countryCharts.js";
import { drawSwarmRows, drawTileSegments, tileSegmentsAcross } from "../charts/institutions.js";

const $ = id => document.getElementById(id);
const p = params();
const view = p.get("view") || "compare";

try {
  const meta = await loadMeta();
  const open = (page, q) => { $("full").href = pageUrl(page, q); };
  let draw;
  if (view === "compare") {
    const [H, wording] = await Promise.all([loadHarmonised(), loadWording()]);
    const h = meta.hById.get(+p.get("h")) || meta.harmonised[0], mode = p.get("mode") || "columns";
    open("compare.html", { h: h.id, by: p.get("by"), hl: p.get("hl"), view: mode === "ranked" ? null : mode, hc: p.get("hc"), hh: p.get("hh"), ro: p.get("ro"), co: p.get("co"), g: p.get("g"), rel: p.get("rel"), h2: p.get("h2"),
      sc: p.get("sc"), ind: p.get("ind"), cx: p.get("cx"), cy: p.get("cy"), cg: p.get("cg"), cs: p.get("cs"), cm: p.get("cm"), log: p.get("log"), log2: p.get("log2"), reg: p.get("reg") });
    const reg = p.get("reg") || "";
    const world = (mode === "coverage" || p.get("sc") === "ind") ? await loadWorld() : null;
    const logOf = code => (p.get("log") === "1" ? true : p.get("log") === "0" ? false : !!(world.indById.get(code) || {}).log);
    draw = async () => {
      if (mode === "coverage") {
        const ind = world.indById.get(p.get("cx") || "NY.GDP.PCAP.CD") || world.indicators[0];
        const surveys = await getJSON("data/surveys.json");
        const countries = world.countries.filter(c => !reg || c.region === reg);
        $("title").textContent = "Which countries have a survey of their public servants" + (reg ? ` in ${reg}` : "");
        $("legend").innerHTML = "";
        if (p.get("cm") === "1") { await drawSurveyMap($("chart"), { meta, surveys, focus: reg ? countries.map(c => c.iso3) : null, maxH: 560 }); return; }
        const ind2 = p.get("cy") ? world.indById.get(p.get("cy")) : null;
        const key = "Large flags with a dark ring: in the GSPS; smaller flags with a red ring: another survey known; faint: no survey known.";
        if (ind2) {
          const log2 = p.get("log2") === "1" ? true : p.get("log2") === "0" ? false : !!ind2.log;
          $("subtitle").textContent = `Countries placed by ${ind.label} (across) and ${ind2.label} (up). ${key}`;
          drawCoverageScatter($("chart"), { countries, ind, ind2, log: logOf(ind.code), log2, grey: p.get("cg") || "", split: p.get("cs") === "1", meta, surveys, highlight: p.get("hl"),
            onPick: c => window.open(pageUrl("country.html", { c: c.iso3 }), "_blank") });
          return;
        }
        $("subtitle").textContent = `Countries placed by ${ind.label}. ${key}`;
        drawCoverage($("chart"), { countries, ind, log: logOf(ind.code), grey: p.get("cg") || "", split: p.get("cs") === "1", meta, surveys, highlight: p.get("hl"),
          onPick: c => window.open(pageUrl("country.html", { c: c.iso3 }), "_blank") });
        return;
      }
      if (mode === "scatter" && p.get("sc") === "ind") {
        const ind = world.indById.get(p.get("ind")) || world.indicators[0];
        const rows = (H.all.get(h.id) || []).filter(r => !reg || r.country.region === reg);
        $("title").textContent = `${h.label} and ${ind.short.toLowerCase()}`;
        $("legend").innerHTML = "";
        drawIndicatorScatter($("chart"), { points: rows.map(r => { const w = world.byIso.get(r.country.iso3), v = w && w.v[ind.code]; return { country: r.country, x: v ? v[0] : null, xYear: v ? v[1] : null, y: r }; }),
          ind, item: h, log: logOf(ind.code), highlight: p.get("hl"), onPick: c => window.open(pageUrl("country.html", { c: c.iso3 }), "_blank") });
        return;
      }
      $("legend").innerHTML = legendRamp(pal().seq, pal().lowLabel, pal().highLabel);
      if (mode === "matrix") {
        $("title").textContent = "All comparable questions";
        const list = k => (p.get(k) || "").split(",").filter(Boolean);
        const hc = new Set(list("hc")), hh = new Set(list("hh").map(Number));
        const defC = meta.countries.filter(c => meta.harmonised.some(x => (H.all.get(x.id) || []).some(r => r.country === c)));
        const order = (saved, def, key) => { const s = saved.map(x => def.find(d => key(d) === x)).filter(Boolean); return [...new Set([...s, ...def])]; };
        drawMatrix($("chart"), { items: order(list("co").map(Number), meta.harmonised, x => x.id).filter(x => !hh.has(x.id)), allByItem: H.all,
          countries: order(list("ro"), defC, c => c.iso3).filter(c => !hc.has(c.iso3)), selected: h.id, highlight: p.get("hl") });
        return;
      }
      const hidden = new Set((p.get("hc") || "").split(","));
      if (mode === "groups") {
        const v = groupView(H, h.id, p.get("g") || "Gender", { hidden, order: GROUPS }), rel = p.get("rel") === "1";
        $("title").textContent = `${h.label}, by ${(GROUP_LABEL[v.g] || v.g).toLowerCase()}`;
        $("legend").innerHTML = v.legend + (rel ? `<span class="key" style="margin-left:10px">Country average:</span>${legendRamp(pal().seq, "lower", "higher")}` : "");
        drawGroupGaps($("chart"), { rows: v.rows, item: h, groupLabel: GROUP_LABEL[v.g] || v.g, relative: rel, highlight: p.get("hl"), colorOf: v.colorOf,
          onPick: c => window.open(pageUrl("country.html", { c: c.iso3, h: h.id }), "_blank") });
        return;
      }
      if (mode === "scatter") {
        const y = meta.hById.get(+p.get("h2")) || meta.harmonised[1];
        const xs = new Map((H.all.get(h.id) || []).map(r => [r.country.iso3, r])), ys = new Map((H.all.get(y.id) || []).map(r => [r.country.iso3, r]));
        $("title").textContent = `${h.label} and ${y.label}`;
        $("legend").innerHTML = "";
        drawScatter($("chart"), { points: [...xs.keys()].filter(k => ys.has(k) && !hidden.has(k)).map(k => ({ country: meta.byIso.get(k), x: xs.get(k), y: ys.get(k) })),
          xItem: h, yItem: y, highlight: p.get("hl"), onPick: c => window.open(pageUrl("country.html", { c: c.iso3 }), "_blank") });
        return;
      }
      $("title").textContent = h.label;
      $("subtitle").textContent = `Share of ${staffNoun()}: ${h.short.toLowerCase()}.`;
      const args = { rows: (H.all.get(h.id) || []).filter(r => !hidden.has(r.country.iso3)), groupBy: p.get("by") || "region", highlight: p.get("hl"), item: h, wording: wording.get(h.id),
        onPick: c => window.open(pageUrl("country.html", { c: c.iso3, h: h.id }), "_blank") };
      (mode === "ranked" ? drawRanked : drawColumns)($("chart"), args);
    };
  } else if (view === "country") {
    const data = await loadCountry(p.get("c") || "GBR");
    const q = data.questions.find(x => String(x.var) === p.get("q")) || data.questions[0];
    open("country.html", { c: data.country.iso3, q: q.var });
    $("title").innerHTML = `${flagImg(data.country, 22)} ${esc(data.country.name)}: ${esc(q.indicator)}`;
    $("subtitle").textContent = cleanQuestion(q.text).text;
    draw = () => { drawGlyphGrid($("chart"), q, { country: data.country }); };
  } else if (view === "institutions") {
    const tiles = p.get("plot") === "tiles";
    if (p.get("mode") === "across" && tiles) {
      const H = await loadHarmonised();
      const h = meta.hById.get(+p.get("h")) || meta.harmonised[0];
      open("institutions.html", { mode: "across", h: h.id, inst: p.get("inst"), plot: "tiles" });
      $("title").textContent = "Institutions in each country, on the comparable questions";
      $("legend").innerHTML = legendRamp(pal().seq, pal().lowLabel, pal().highLabel);
      const segs = tileSegmentsAcross(meta, H, instInfo);
      draw = () => drawTileSegments($("chart"), { segments: segs, highlight: p.get("inst"), highlightRow: h.id, colLabels: false });
    } else if (p.get("mode") === "across") {
      const H = await loadHarmonised();
      const h = meta.hById.get(+p.get("h")) || meta.harmonised[0];
      open("institutions.html", { mode: "across", h: h.id, inst: p.get("inst") });
      $("title").textContent = `${h.label}: institutions in each country`;
      draw = () => {
        const rows = d3.groups(H.inst.get(h.id) || [], r => r.country.iso3).map(([iso, rs]) => ({ key: iso, label: meta.byIso.get(iso).name, country: meta.byIso.get(iso),
          insts: rs.map(r => ({ ...instInfo(meta.byIso.get(iso), r.cat), name: `${iso}|${r.cat}`, m: r.m, lo: r.lo, hi: r.hi })), national: (H.all.get(h.id) || []).find(r => r.country.iso3 === iso) })).filter(r => r.insts.length >= 3)
          .sort((a, b) => d3.median(b.insts, i => i.m) - d3.median(a.insts, i => i.m));
        drawSwarmRows($("chart"), { rows, highlight: p.get("inst"), colorScope: "all" });
      };
    } else {
      const data = await loadCountry(p.get("c") || "CHL");
      const set = p.get("set") || "h";
      open("institutions.html", { c: data.country.iso3, set: set === "h" ? null : set, inst: p.get("inst"), plot: tiles ? "tiles" : null });
      $("title").innerHTML = `${flagImg(data.country, 22)} ${esc(data.country.name)}: institutions`;
      if (tiles) $("legend").innerHTML = legendRamp(pal().seq, pal().lowLabel, pal().highLabel);
      draw = () => {
        const qs = data.questions.filter(q => q.rows.filter(r => r.group === "Institution").length >= 3 && (set === "h" ? q.h != null : set === "all" ? true : q.topic === set.slice(2))).slice(0, tiles ? undefined : 12);
        const rows = qs.map(q => ({ key: q.id, label: q.h != null ? meta.hById.get(q.h).short : q.indicator, full: q.h != null ? meta.hById.get(q.h).label : q.indicator,
          insts: q.rows.filter(r => r.group === "Institution").map(r => ({ ...instInfo(data.country, r.cat), m: r.m, lo: r.lo, hi: r.hi })), national: q.all }));
        if (tiles) drawTileSegments($("chart"), { segments: [{ key: data.country.iso3, rows }], highlight: p.get("inst") });
        else drawSwarmRows($("chart"), { rows, highlight: p.get("inst") });
      };
    }
  }
  $("source").textContent = `Source: Global Survey of Public Servants (${meta.source_file.replace(/^Baseline_all_|\.csv$/g, "").replace(/_/g, "-")})`;
  // charts with a country indicator name its source too
  if (view === "compare" && (p.get("mode") === "coverage" || p.get("sc") === "ind")) {
    const world = await loadWorld(), mode = p.get("mode");
    const ind = mode === "coverage" ? (p.get("cm") === "1" ? null : world.indById.get(p.get("cx") || "NY.GDP.PCAP.CD")) : world.indById.get(p.get("ind")) || world.indicators[0];
    const src = ind && world.sources[ind.source];
    if (src) $("source").textContent += `; ${ind.short}: ${src.name}, latest year available`;
  }
  draw();
  let w = 0; new ResizeObserver(() => { const nw = $("chart").clientWidth; if (Math.abs(nw - w) > 20) { w = nw; draw(); } }).observe(document.body);
} catch (err) { showError($("chart"), err); }
