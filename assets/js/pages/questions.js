import { loadMeta, getJSON, params, setParams, fillSelect, flagUrl, flagImg, esc, pct, pageUrl, showError, num, cleanQuestion, countryMenu, regionMenu } from "../core.js";

const $ = id => document.getElementById(id);
const fold = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const PAGE = 60;

try {
  const [meta, Q] = await Promise.all([loadMeta(), getJSON("data/questions.json")]);
  const rows = Q.c.map((c, i) => {
    const country = meta.countries[c];
    return { i, country, topic: Q.topic[i], indicator: Q.indicator[i], text: Q.text[i], scale: Q.scale[i], h: Q.h[i], m: Q.m[i],
      hay: fold([country.name, Q.topic[i], Q.indicator[i], Q.text[i], Q.h[i] != null ? meta.hById.get(Q.h[i]).label : ""].join(" | ")) };
  });
  const p = params();
  const state = { q: p.get("q") || "", c: meta.byIso.has(p.get("c")) ? p.get("c") : "", reg: p.get("reg") || "", harm: p.get("harm") === "1", shown: PAGE };

  $("q").value = state.q;
  $("harm").checked = state.harm;
  const cMenu = countryMenu($("country"), meta.countries, state.c, v => { state.c = v; state.shown = PAGE; draw(); }, { none: "All countries" });
  const inReg = c => !state.reg || c.region === state.reg;
  regionMenu($("region"), meta.countries, state.reg, v => {
    state.reg = v; cMenu.setItems(meta.countries.filter(inReg));
    if (state.c && !inReg(meta.byIso.get(state.c))) { state.c = ""; cMenu.value = ""; }
    state.shown = PAGE; draw();
  });
  cMenu.setItems(meta.countries.filter(inReg));

  let t;
  $("q").addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { state.q = $("q").value; state.shown = PAGE; draw(); }, 150); });
  $("harm").addEventListener("change", () => { state.harm = $("harm").checked; state.shown = PAGE; draw(); });
  $("more").addEventListener("click", () => { state.shown += PAGE; draw(); });

  const mark = (s, terms) => {
    let out = esc(s);
    for (const t of terms) {
      if (t.length < 2) continue;
      const re = new RegExp(`(${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig");
      out = out.replace(re, "<mark>$1</mark>");
    }
    return out;
  };

  function draw() {
    setParams({ q: state.q, c: state.c, reg: state.reg || null, harm: state.harm ? "1" : null });
    const terms = fold(state.q).split(/\s+/).filter(Boolean);
    const hits = rows.filter(r => (!state.c || r.country.iso3 === state.c) && inReg(r.country) && (!state.harm || r.h != null) && terms.every(t => r.hay.includes(t)));
    const nCountries = new Set(hits.map(r => r.country.iso3)).size;
    $("count").textContent = `${num(hits.length)} question${hits.length === 1 ? "" : "s"} in ${nCountries} countr${nCountries === 1 ? "y" : "ies"}` + (terms.length ? ` matching “${state.q.trim()}”` : "");
    const shown = hits.slice(0, state.shown);
    $("results").innerHTML = hits.length ? `<table class="gsps-table"><thead><tr><th style="width:150px">Country</th><th>Question</th><th class="num" style="width:120px">All respondents</th><th style="width:110px"></th></tr></thead><tbody>${
      shown.map(r => {
        const cq = cleanQuestion(r.text);
        const h = r.h != null ? meta.hById.get(r.h) : null;
        return `<tr><td><span class="with-flag">${flagImg(r.country, 20)}<span>${esc(r.country.name)}</span></span><div class="note" style="margin-top:2px">${esc(r.topic)}</div></td>
          <td><strong>${mark(r.indicator, terms)}</strong><div>${mark(cq.text, terms)}</div>${cq.note ? `<div class="note" style="margin-top:2px">${esc(cq.note)}</div>` : ""}${h ? `<div class="note" style="margin-top:2px;color:var(--ink-2)">Comparable across countries as “${esc(h.label)}”</div>` : ""}</td>
          <td class="num">${r.m != null ? `<span class="inline-track"><span style="width:${r.m * 100}%"></span></span>${pct(r.m)}` : "–"}</td>
          <td><a href="${pageUrl("country.html", { c: r.country.iso3, ind: r.indicator, topic: r.topic })}">Results</a>${h ? ` · <a href="${pageUrl("compare.html", { h: r.h, hl: r.country.iso3 })}">Compare</a>` : ""}</td></tr>`;
      }).join("")}</tbody></table>` : `<div class="empty">No questions match. Try fewer or shorter words, or search all countries.</div>`;
    $("more").hidden = hits.length <= state.shown;
  }
  draw();
} catch (err) { showError($("results"), err); }
