import { d3, loadMeta, loadCountry, loadHarmonised, params, setParams, fillSelect, countryPicker, regionMenu, tabs, segmented, pal, legendRamp,
  responsive, shareButton, showError, esc, pct, pts, ordinalN, plural, flagImg, instInfo, staffNoun } from "../core.js";
import { drawSwarmRows, withinShare, drawTileSegments, tileSegmentsAcross } from "../charts/institutions.js";

const $ = id => document.getElementById(id);
const MAX_ROWS = 12;

try {
  const meta = await loadMeta();
  const H = await loadHarmonised();
  const p = params();
  const withInst = meta.countries.filter(c => c.inst_n >= 3);
  const itemsWithInst = meta.harmonised.filter(h => (H.inst.get(h.id) || []).length >= 10);
  const state = {
    mode: p.get("mode") === "across" ? "across" : "inside",
    c: withInst.some(c => c.iso3 === p.get("c")) ? p.get("c") : (withInst.find(c => c.iso3 === "CHL") || withInst[0]).iso3,
    set: p.get("set") || "h",
    inst: p.get("inst") || "",
    h: itemsWithInst.some(h => String(h.id) === p.get("h")) ? +p.get("h") : (itemsWithInst.find(h => h.label === "Job satisfaction") || itemsWithInst[0] || meta.harmonised[0]).id,
    plot: p.get("plot") === "tiles" ? "tiles" : "dots",
    all: false
  };
  let data, acrossSegs;

  tabs($("mode"), [{ value: "inside", label: "Inside one country" }, { value: "across", label: "Across countries" }], state.mode,
    v => { state.mode = v; state.inst = ""; $("find").value = $("find2").value = ""; draw(); });

  const cMenu = countryPicker($("country"), withInst, state.c, async v => { state.c = v; state.inst = ""; $("find").value = ""; await loadC(); draw(); });
  regionMenu($("region"), withInst, "", async v => {
    const list = withInst.filter(c => !v || c.region === v);
    cMenu.setItems(list);
    if (!list.some(c => c.iso3 === state.c)) { state.c = list[0].iso3; cMenu.value = state.c; state.inst = ""; $("find").value = ""; await loadC(); draw(); }
  });
  $("set").addEventListener("change", () => { state.set = $("set").value; state.all = false; draw(); });
  // the search boxes show "ABBR (Full name)"; the data uses the name as in the baseline
  const byLabel = new Map();
  const labelOf = name => { for (const [l, n] of byLabel) if (n === name) return l; return name; };
  const pick = name => { state.inst = name || ""; $("find").value = $("find2").value = labelOf(state.inst); draw(); };
  $("find").addEventListener("change", () => pick(byLabel.get($("find").value) || $("find").value));
  $("find2").addEventListener("change", () => pick(byLabel.get($("find2").value) || $("find2").value));
  $("clear").addEventListener("click", () => pick(""));
  $("clear2").addEventListener("click", () => pick(""));
  fillSelect($("item"), itemsWithInst.map(h => ({ value: h.id, label: h.label, group: h.theme })), state.h);
  $("item").addEventListener("change", () => { state.h = +$("item").value; draw(); });

  // dots (default) or tiles, in both tabs
  const plotBox = document.createElement("div");
  $("tools").appendChild(plotBox);
  segmented(plotBox, [{ value: "dots", label: "Dots" }, { value: "tiles", label: "Tiles" }], state.plot, v => { state.plot = v; draw(); });
  plotBox.setAttribute("aria-label", "Chart type");
  shareButton($("tools"), () => ({
    title: "GSPS institutions", view: "institutions",
    query: { ...(state.mode === "across" ? { mode: "across", h: state.h, inst: state.inst } : { c: state.c, set: state.set, inst: state.inst }), plot: state.plot === "tiles" ? "tiles" : null },
    height: 760, svg: () => $("chart").querySelector("svg"), filename: "gsps-institutions"
  }));

  async function loadC() {
    data = await loadCountry(state.c);
    const instQs = data.questions.filter(q => q.rows.filter(r => r.group === "Institution").length >= 3);
    const nH = instQs.filter(q => q.h != null).length;
    const topics = [...new Set(instQs.map(q => q.topic))];
    const opts = (nH ? [{ value: "h", label: `Questions comparable across countries (${nH})` }] : [])
      .concat([{ value: "all", label: `All questions (${instQs.length})` }])
      .concat(topics.map(t => ({ value: "t:" + t, label: `${t} (${instQs.filter(q => q.topic === t).length})`, group: "Topics" })));
    fillSelect($("set"), opts, state.set);
    state.set = $("set").value;
    const names = [...new Set(instQs.flatMap(q => q.rows.filter(r => r.group === "Institution").map(r => r.cat)))].sort();
    names.forEach(n => byLabel.set(instInfo(data.country, n).label, n));
    $("inst-list").innerHTML = names.map(n => `<option value="${esc(instInfo(data.country, n).label)}">`).join("");
    data._instQs = instQs;
  }

  function insideRows() {
    const qs = data._instQs.filter(q => (state.set === "h" ? q.h != null : state.set === "all" ? true : q.topic === state.set.slice(2)));
    return qs.map(q => ({
      key: q.id,
      label: q.h != null ? meta.hById.get(q.h).short : q.indicator,
      full: q.h != null ? meta.hById.get(q.h).label : q.indicator,
      insts: q.rows.filter(r => r.group === "Institution").map(r => ({ ...instInfo(data.country, r.cat), m: r.m, lo: r.lo, hi: r.hi })),
      national: q.all
    }));
  }

  function acrossRows() {
    const rows = d3.groups(H.inst.get(state.h) || [], r => r.country.iso3).map(([iso, rs]) => {
      const c = meta.byIso.get(iso);
      const national = (H.all.get(state.h) || []).find(r => r.country.iso3 === iso);
      return { key: iso, label: c.name, country: c, sub: plural(rs.length, "institution"),
        // across countries an institution is keyed by country too ("Institution 1" exists in many countries)
        insts: rs.map(r => { const i = instInfo(c, r.cat); return { ...i, name: `${iso}|${r.cat}`, search: `${i.label}, ${c.name}`, country: c, m: r.m, lo: r.lo, hi: r.hi }; }), national };
    }).filter(r => r.insts.length >= 3);
    rows.sort((a, b) => d3.median(b.insts, i => i.m) - d3.median(a.insts, i => i.m));
    return rows;
  }

  function draw() {
    const across = state.mode === "across";
    $("tb-inside").hidden = across; $("tb-across").hidden = !across;
    setParams({ ...(across ? { mode: "across", h: state.h, c: null, set: null, inst: state.inst } : { mode: null, h: null, c: state.c, set: state.set === "h" ? null : state.set, inst: state.inst }), plot: state.plot === "tiles" ? "tiles" : null });
    if (state.plot === "tiles") return drawTiles(across);
    $("legend").innerHTML = legendRamp(pal().seq, pal().lowLabel, pal().highLabel) +
      `<span class="key" style="margin-left:10px">Bands under each row:</span>` +
      ["95%", "80%", "50%"].map((t, k) => `<span class="key"><span style="display:inline-block;width:22px;height:8px;border-radius:4px;background:${pal().bands[k]}"></span>middle ${t} of institutions</span>`).join("") +
      `<span class="key"><span style="display:inline-block;width:2px;height:12px;background:var(--ink)"></span>median institution</span>` +
      `<span class="key"><span style="display:inline-block;width:1.5px;height:16px;background:var(--ink);opacity:.55"></span>whole public service</span>`;

    let rows;
    if (across) {
      rows = acrossRows();
      const item = meta.hById.get(state.h);
      const ws = withinShare(rows);
      $("title").textContent = item.label;
      $("subtitle").innerHTML = `Share of ${staffNoun()} in each institution: <strong>${esc(item.short.toLowerCase())}</strong>. Countries are sorted by their middle institution.` +
        (ws != null ? ` Across these ${plural(d3.sum(rows, r => r.insts.length), "institution")}, <strong>${Math.round(ws * 100)}%</strong> of the variation is between institutions of the same country, and ${Math.round((1 - ws) * 100)}% between countries.` : "");
      const insts = rows.flatMap(r => r.insts);
      insts.forEach(i => byLabel.set(i.search, i.name));
      $("inst-list2").innerHTML = insts.map(i => i.search).sort().map(l => `<option value="${esc(l)}">`).join("");
      $("note").textContent = "Each dot is one institution with at least 10 respondents. Colours rank all the institutions shown, across countries. Surveys were run in different years.";
    } else {
      const all = insideRows();
      rows = state.all ? all : all.slice(0, MAX_ROWS);
      const c = data.country;
      $("title").innerHTML = `${flagImg(c, 24)} ${esc(c.name)}: ${plural(d3.max(all, r => r.insts.length) || 0, "institution")}`;
      $("subtitle").textContent = (state.set === "h" ? "Questions that can also be compared with other countries." : state.set === "all" ? "All questions with results by institution."
        : `Questions in “${state.set.slice(2)}”.`) + " Pick an institution, or click a dot, to follow it down the rows.";
      $("note").innerHTML = (all.length > rows.length ? `Showing ${rows.length} of ${all.length} questions. <button class="btn-quiet" id="more">Show all</button> ` : "") +
        "Each dot is one institution with at least 10 respondents. Colours rank the institutions within each question.";
      const more = $("more");
      if (more) more.addEventListener("click", () => { state.all = true; draw(); });
    }
    drawSwarmRows($("chart"), { rows, highlight: state.inst, onPick: pick, colorScope: across ? "all" : "row" });
    drawDetail(rows, across);
  }

  // Tiles: inside a country, a row per question and a column per institution; across countries, one block per country
  function drawTiles(across) {
    $("legend").innerHTML = legendRamp(pal().seq, pal().lowLabel, pal().highLabel) +
      `<span class="key" style="margin-left:10px"><span style="display:inline-block;width:14px;height:12px;border-radius:2px;background:var(--cell-empty)"></span>no result for that institution</span>`;
    if (across) {
      if (!acrossSegs) acrossSegs = tileSegmentsAcross(meta, H, instInfo);
      const item = meta.hById.get(state.h);
      const ws = withinShare(acrossRows());
      const nInst = d3.sum(acrossSegs, s => new Set(s.rows.flatMap(r => r.insts.map(i => i.name))).size);
      $("title").textContent = "Institutions in each country, on the comparable questions";
      $("subtitle").innerHTML = `One block per country, in alphabetical order: a row for each comparable question, a column for each institution, from the lowest to the highest average. The question chosen above, <strong>${esc(item.short.toLowerCase())}</strong>, is outlined` +
        (ws != null ? `; on it, ${Math.round(ws * 100)}% of the variation is between institutions of the same country.` : ".");
      const insts = [...new Map(acrossSegs.flatMap(s => s.rows.flatMap(r => r.insts)).map(i => [i.name, i])).values()];
      insts.forEach(i => byLabel.set(`${i.label}, ${i.country.name}`, i.name));
      $("inst-list2").innerHTML = insts.map(i => `${i.label}, ${i.country.name}`).sort().map(l => `<option value="${esc(l)}">`).join("");
      $("note").textContent = `${plural(nInst, "institution")} in ${acrossSegs.length} countries, each with at least 10 respondents. Colours rank all the institutions on each question, across countries. Surveys were run in different years.`;
      drawTileSegments($("chart"), { segments: acrossSegs, highlight: state.inst, highlightRow: state.h, onPick: pick, colLabels: false });
      const seg = state.inst && acrossSegs.find(s => s.key === state.inst.split("|")[0]);
      drawDetail(seg ? seg.rows : [], true);
    } else {
      const rows = insideRows(), c = data.country;
      $("title").innerHTML = `${flagImg(c, 24)} ${esc(c.name)}: ${plural(d3.max(rows, r => r.insts.length) || 0, "institution")}`;
      $("subtitle").textContent = (state.set === "h" ? "Questions that can also be compared with other countries" : state.set === "all" ? "All questions with results by institution" : `Questions in “${state.set.slice(2)}”`) +
        ": a row for each question, a column for each institution, from the lowest to the highest average. Click a tile to pick an institution.";
      $("note").textContent = "Each column is one institution with at least 10 respondents. Colours rank the institutions within each question.";
      drawTileSegments($("chart"), { segments: [{ key: c.iso3, rows }], highlight: state.inst, onPick: pick, colLabels: true });
      drawDetail(rows, false);
    }
  }

  function drawDetail(rows, across) {
    const box = $("detail");
    if (!state.inst) { box.hidden = true; return; }
    const lines = rows.map(r => {
      const it = r.insts.find(i => i.name === state.inst);
      if (!it) return null;
      const sorted = [...r.insts].sort((a, b) => b.m - a.m);
      const rank = sorted.findIndex(i => i.name === state.inst) + 1;
      return { r, it, rank, n: sorted.length };
    }).filter(Boolean);
    if (!lines.length) { box.hidden = true; return; }
    box.hidden = false;
    const info = lines[0].it;
    box.innerHTML = `<h3>${esc(info.label || state.inst)}</h3>${info.en ? `<p class="panel-sub" style="margin-top:-6px">${esc(info.en)}</p>` : ""}
      <p class="panel-sub">How this institution compares with the ${across ? "rest of its country" : "other institutions"} on each question.</p>
      <table class="gsps-table"><thead><tr><th>Question</th><th class="num">Institution</th><th class="num">Whole public service</th><th class="num">Difference</th><th class="num">Rank</th></tr></thead><tbody>
      ${lines.map(({ r, it, rank, n }) => `<tr><td>${esc(r.full || r.label)}</td><td class="num">${pct(it.m)}</td><td class="num">${r.national ? pct(r.national.m) : "–"}</td>
        <td class="num">${r.national ? pts(it.m - r.national.m) : "–"}</td><td class="num">${ordinalN(rank)} of ${n}</td></tr>`).join("")}
      </tbody></table>`;
  }

  responsive($("chart"), draw);
  await loadC();
  draw();
  if (state.inst) $("find").value = $("find2").value = labelOf(state.inst);
} catch (err) { showError($("chart"), err); }
