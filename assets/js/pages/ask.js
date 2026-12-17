// "Ask the data": answers typed questions from the GSPS data, in the browser.
// It recognises countries, comparable questions, groups (women/men, age, ...) and words like "highest".
// It never makes up numbers: every figure comes from the data files. If an AI endpoint is set in
// assets/assistant-config.json, the reader can also send the question and the matching data to it.
import { d3, loadMeta, loadHarmonised, getJSON, pal, rankColor, svgFlag, withTip, esc, pct, pts, ciText, flagImg,
  pageUrl, plural, ordinalN, showError, instLabel } from "../core.js";

const $ = id => document.getElementById(id);
const fold = s => " " + String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9%\s'-]/g, " ").replace(/\s+/g, " ").trim() + " ";
const has = (q, w) => q.includes(" " + w + " ");

const ITEM_WORDS = {
  "Salary (satisfaction)": ["pay", "salary", "salaries", "wage", "wages", "paid", "remuneration", "earnings"],
  "Salary (equity: similar pay for similar jobs)": ["equal pay", "similar pay", "pay equity", "fair pay", "equity", "similar jobs"],
  "Salary (performance-based)": ["performance pay", "pay for performance", "performance based", "bonus", "bonuses", "linked to performance"],
  "Salary (lack of competitiveness with private sector)": ["private sector", "competitive", "competitiveness", "private"],
  "Salary (sufficiency to maintain household)": ["household", "enough to live", "make ends meet", "support their family", "sufficient", "afford"],
  "Recruitment (public job advertisement)": ["advertised", "advertisement", "job ad", "vacancy", "vacancies"],
  "Recruitment (interview)": ["interview", "interviews", "interviewed"],
  "Recruitment (written exam)": ["exam", "exams", "examination", "written test", "test"],
  "Performance incentives (promotions)": ["promotion", "promotions", "promoted", "career", "careers"],
  "Job stability (difficult to dismiss public servants)": ["dismiss", "dismissal", "fire", "fired", "firing", "job security", "stability"],
  "Performance evaluation (performance evaluated)": ["evaluation", "evaluated", "appraisal", "appraised", "performance review", "assessed"],
  "Leadership (communication of mission)": ["leader", "leaders", "leadership", "mission"],
  "Recognition at work (feeling valued)": ["valued", "recognition", "recognised", "recognized", "appreciated"],
  "Work resources (sufficient to do job)": ["resources", "equipment", "tools"],
  "Work conditions": ["working conditions", "work conditions", "conditions", "work environment"],
  "Job satisfaction": ["job satisfaction", "satisfied with their job", "like their job", "enjoy", "happy", "satisfied", "satisfaction", "content"],
  "Work motivation - willing to do extra work": ["extra work", "extra effort", "extra hours", "motivation", "motivated", "go the extra mile"],
  "Organizational commitment (recommends organization)": ["recommend", "recommends", "commitment", "committed", "loyal"],
  "Job characteristics (interesting job)": ["interesting", "interest", "boring"],
  "Public service motivation (self sacrifice)": ["sacrifice", "public service motivation", "psm", "society"],
  "Self-assessed performance (contribution to organizational success)": ["contribution", "contribute", "contributes", "success"],
  "Trust (colleagues)": ["trust", "colleagues", "coworkers", "co-workers"]
};
const GENERIC = new Set(["satisfied", "satisfaction", "happy", "content", "enjoy"]);
const GROUP_WORDS = {
  Gender: ["women", "men", "woman", "man", "female", "male", "females", "males", "gender", "sex"],
  Age: ["young", "younger", "older", "old", "age", "ages", "youth"],
  Tenure: ["tenure", "experience", "experienced", "years of service", "newcomers", "new staff", "seniority"],
  Manager: ["manager", "managers", "managerial", "supervisors", "non-managers"],
  Education: ["education", "university", "degree", "graduates", "educated"],
  "Contract status": ["temporary", "permanent", "contract", "contracts"],
  "Capital city location": ["capital", "province", "provinces"],
  Institution: ["institution", "institutions", "ministry", "ministries", "agency", "agencies", "organisations", "organizations", "departments"]
};
const EXTRA_COUNTRY = { "uk": "GBR", "britain": "GBR", "great britain": "GBR", "england": "GBR", "british": "GBR", "usa": "USA", "america": "USA", "american": "USA", "united states of america": "USA",
  "colombian": "COL", "chilean": "CHL", "brazilian": "BRA", "canadian": "CAN", "nigerian": "NGA", "ghanaian": "GHA", "ethiopian": "ETH", "romanian": "ROU", "ukrainian": "UKR",
  "estonian": "EST", "lithuanian": "LTU", "slovak": "SVK", "croatian": "HRV", "albanian": "ALB", "kosovar": "XKX", "armenian": "ARM", "dutch": "NLD", "norwegian": "NOR",
  "australian": "AUS", "austrian": "AUT", "liberian": "LBR", "guatemalan": "GTM", "indonesian": "IDN", "filipino": "PHL", "uruguayan": "URY" };

try {
  const [meta, H] = await Promise.all([loadMeta(), loadHarmonised()]);
  let config = {};
  try { config = await getJSON("assets/assistant-config.json"); } catch (e) { config = {}; }

  const aliases = [];
  meta.countries.forEach(c => { aliases.push([fold(c.name).trim(), c]); aliases.push([fold(c.id).trim(), c]); aliases.push([c.iso3.toLowerCase(), c]); });
  Object.entries(EXTRA_COUNTRY).forEach(([a, iso]) => { const c = meta.byIso.get(iso); if (c) aliases.push([a, c]); });
  aliases.sort((a, b) => b[0].length - a[0].length);
  const itemByLabel = new Map(meta.harmonised.map(h => [h.label, h]));

  function parse(text) {
    let q = fold(text);
    const countries = [];
    for (const [a, c] of aliases) {
      if (a.length < 3 && a !== "uk") continue;
      if (has(q, a) && !countries.includes(c)) { countries.push(c); q = q.replace(" " + a + " ", " # "); }
    }
    if (/\b(US|U\.S\.)\b/.test(text) && !countries.some(c => c.iso3 === "USA")) countries.push(meta.byIso.get("USA"));
    // comparable question
    const scores = [];
    for (const [label, words] of Object.entries(ITEM_WORDS)) {
      const h = itemByLabel.get(label); if (!h) continue;
      let s = 0;
      for (const w of words) if (has(q, w)) s += (GENERIC.has(w) ? 0.5 : 1) * w.split(" ").length;
      if (s) scores.push({ h, s });
    }
    if (scores.some(x => x.h.label === "Salary (satisfaction)") && /satisf|happy|content|like/.test(q)) scores.find(x => x.h.label === "Salary (satisfaction)").s += 1;
    scores.sort((a, b) => b.s - a.s);
    const item = scores[0]?.h || null;
    // group
    let group = null;
    for (const [g, words] of Object.entries(GROUP_WORDS)) {
      if (g === "Manager" && item && item.label.startsWith("Leadership")) continue;
      if (words.some(w => has(q, w))) { group = g; break; }
    }
    const dir = /\b(lowest|least|worst|fewest|bottom|smallest|less)\b/.test(q) ? "min" : /\b(highest|most|best|top|greatest|largest|biggest|more|happiest)\b/.test(q) ? "max" : null;
    const coverage = /which countries (asked|ask|have)|where (was|were|is) .* asked|who asked|asked about/.test(q);
    return { countries, item, group, dir, coverage, alt: scores.slice(1, 3).map(x => x.h) };
  }

  /* ---------------------------------------------- small chart: bars with flags */
  function bars(rows, { label = r => r.country.name, flag = r => r.country, value = r => r.m, highlight = new Set(), text = v => pct(v) } = {}) {
    const div = document.createElement("div");
    div.className = "chart";
    const W = Math.min(820, $("log").clientWidth - 40), rowH = 26, m = { l: 170, r: 150, t: 4 };
    const svg = d3.select(div).append("svg").attr("width", W).attr("height", m.t + rows.length * rowH);
    const x = d3.scaleLinear().domain([0, 1]).range([m.l, W - m.r]);
    const col = rankColor(rows.map(value));
    rows.forEach((r, i) => {
      const g = svg.append("g").attr("transform", `translate(0,${m.t + i * rowH + rowH / 2})`);
      if (flag(r)) svgFlag(g.append("g").attr("transform", "translate(10,0)"), flag(r), 8);
      g.append("text").attr("x", 24).attr("dy", "0.32em").attr("font-size", 12).attr("fill", "var(--ink)").attr("font-weight", highlight.has(r) ? 700 : 400)
        .text(label(r).length > 24 ? label(r).slice(0, 23) + "…" : label(r));
      g.append("rect").attr("x", m.l).attr("y", -6).attr("width", Math.max(2, x(value(r)) - m.l)).attr("height", 12).attr("rx", 3).attr("fill", col(value(r)));
      g.append("text").attr("x", x(value(r)) + 6).attr("dy", "0.32em").attr("font-size", 12).attr("font-weight", 600).attr("fill", "var(--ink)").text(text(value(r), r));
    });
    return div;
  }

  /* ---------------------------------------------- answers */
  function answer(text) {
    const P = parse(text);
    const out = { html: "", chart: null, links: [], facts: [] };
    const { countries, item, group, dir } = P;
    const say = s => { out.html += `<p>${s}</p>`; out.facts.push(s.replace(/<[^>]+>/g, "")); };

    if (!item && !countries.length) {
      say(`I can answer questions about the ${meta.harmonised.length} topics asked in a comparable way across countries, for example pay, promotions, recruitment exams, leadership or job satisfaction, and about any of the ${meta.countries.length} countries. Try one of the examples above.`);
      return out;
    }
    if (!item && countries.length) {
      const c = countries[0];
      const lines = meta.harmonised.map(h => {
        const rows = H.all.get(h.id) || [], me = rows.find(r => r.country === c);
        return me && rows.length >= 4 ? { h, me, rows, rank: rows.filter(r => r.m > me.m).length + 1 } : null;
      }).filter(Boolean).map(l => ({ ...l, pctile: l.rows.filter(r => r.m < l.me.m).length / (l.rows.length - 1) })).sort((a, b) => b.pctile - a.pctile);
      say(`${flagImg(c)} <b>${esc(c.name)}</b>: ${c.year} survey, ${esc(String(c.mode).toLowerCase())}, ${d3.format(",")(c.respondents || 0)} respondents, ${c.questions} questions.`);
      if (lines.length) {
        const above = lines.filter(l => l.me.m > d3.median(l.rows, r => r.m)).length;
        say(`On ${plural(lines.length, "question")} that can be compared with other countries, it is above the middle country on ${above}. Its best relative position is on “${esc(lines[0].h.short.toLowerCase())}” (${pct(lines[0].me.m)}, ${ordinalN(lines[0].rank)} of ${lines[0].rows.length}); its weakest on “${esc(lines.at(-1).h.short.toLowerCase())}” (${pct(lines.at(-1).me.m)}, ${ordinalN(lines.at(-1).rank)} of ${lines.at(-1).rows.length}).`);
        out.chart = bars(lines.slice(0, 10), { label: l => l.h.short, flag: () => null, value: l => l.me.m });
      }
      out.links.push([`All of ${c.name}'s results`, pageUrl("country.html", { c: c.iso3 })]);
      return out;
    }

    const rows = [...(H.all.get(item.id) || [])].sort((a, b) => b.m - a.m);
    out.links.push([`Compare all countries on “${item.label}”`, pageUrl("compare.html", { h: item.id, hl: countries[0]?.iso3 })]);
    if (P.coverage) {
      say(`“${esc(item.label)}” was asked in a comparable way in <b>${rows.length} countries</b>: ${rows.map(r => esc(r.country.name)).sort().join(", ")}.`);
      return out;
    }

    if (group === "Institution") {
      const inst = H.inst.get(item.id) || [];
      if (countries.length) {
        const c = countries[0], rs = inst.filter(r => r.country === c).sort((a, b) => b.m - a.m);
        if (!rs.length) { say(`${esc(c.name)} has no results by institution for “${esc(item.label)}”.`); return out; }
        say(`In ${esc(c.name)}, the share of public servants who answered positively on “${esc(item.short.toLowerCase())}” ranges from <b>${pct(rs.at(-1).m)}</b> in ${esc(instLabel(c, rs.at(-1).cat))} to <b>${pct(rs[0].m)}</b> in ${esc(instLabel(c, rs[0].cat))}, across ${plural(rs.length, "institution")}.`);
        out.chart = bars([...rs.slice(0, 5), ...rs.slice(-5)].filter((r, i, a) => a.indexOf(r) === i), { label: r => instLabel(c, r.cat), flag: () => null });
        out.links.push([`${c.name}'s institutions`, pageUrl("institutions.html", { c: c.iso3 })]);
      } else {
        const by = d3.groups(inst, r => r.country.iso3).map(([, rs]) => ({ country: rs[0].country, n: rs.length, d: d3.max(rs, r => r.m) - d3.min(rs, r => r.m) })).filter(x => x.n >= 5).sort((a, b) => b.d - a.d);
        say(`On “${esc(item.short.toLowerCase())}”, institutions differ most in <b>${esc(by[0].country.name)}</b> (a spread of ${Math.round(by[0].d * 100)} points across ${by[0].n} institutions) and least in ${esc(by.at(-1).country.name)} (${Math.round(by.at(-1).d * 100)} points).`);
        out.chart = bars(by, { value: x => x.d, text: v => `${Math.round(v * 100)} pts` });
        out.html += `<p class="note">Bars show the gap between the highest and lowest institution, in percentage points.</p>`;
        out.links.push(["Compare institutions across countries", pageUrl("institutions.html", { mode: "across", h: item.id })]);
      }
      return out;
    }

    if (group) {
      const grp = (H.groups.get(item.id) || []).filter(r => r.group === group);
      if (countries.length) {
        const c = countries[0], rs = grp.filter(r => r.country === c);
        if (!rs.length) { say(`${esc(c.name)}'s results for “${esc(item.label)}” aren't broken down by ${esc(group.toLowerCase())}.`); return out; }
        const all = rows.find(r => r.country === c);
        say(`In ${esc(c.name)}, ${rs.map(r => `${esc(r.cat)}: <b>${pct(r.m)}</b> <span class="note">(${ciText(r)})</span>`).join("; ")}${all ? `; all respondents ${pct(all.m)}` : ""}.`);
        const hi = d3.greatest(rs, r => r.m), lo = d3.least(rs, r => r.m);
        const clear = hi.lo != null && lo.hi != null && hi.lo > lo.hi;
        say(clear ? `The difference between ${esc(hi.cat)} and ${esc(lo.cat)} (${Math.round((hi.m - lo.m) * 100)} points) is larger than the margin of error.` : `The differences are within the margin of error, so they may not be real differences.`);
        out.chart = bars(rs, { label: r => r.cat, flag: () => null });
        out.links.push([`${c.name} by group`, pageUrl("country.html", { c: c.iso3, h: item.id })]);
      } else {
        const byC = d3.groups(grp, r => r.country.iso3).map(([, rs]) => {
          const hi = d3.greatest(rs, r => r.m), lo = d3.least(rs, r => r.m);
          return { country: rs[0].country, hi, lo, d: hi.m - lo.m, rs };
        }).sort((a, b) => b.d - a.d);
        if (!byC.length) { say(`No country has results for “${esc(item.label)}” by ${esc(group.toLowerCase())}.`); return out; }
        if (group === "Gender") {
          const gap = byC.map(x => ({ ...x, f: x.rs.find(r => r.cat === "Female"), m: x.rs.find(r => r.cat === "Male") })).filter(x => x.f && x.m);
          const higherF = gap.filter(x => x.f.m > x.m.m).length;
          say(`On “${esc(item.short.toLowerCase())}”, women answer more positively than men in ${higherF} of ${gap.length} countries.`);
          const top = gap.sort((a, b) => Math.abs(b.f.m - b.m.m) - Math.abs(a.f.m - a.m.m))[0];
          say(`The largest gap is in <b>${esc(top.country.name)}</b>: ${pct(top.f.m)} of women and ${pct(top.m.m)} of men.`);
          out.chart = bars(gap.map(x => ({ country: x.country, m: Math.abs(x.f.m - x.m.m), women: x.f.m > x.m.m })).sort((a, b) => b.m - a.m),
            { text: (v, r) => `${(v * 100).toFixed(0)} pts, ${r.women ? "women" : "men"} higher` });
          out.html += `<p class="note">Bars show the size of the gap between women and men, in percentage points.</p>`;
        } else {
          say(`On “${esc(item.short.toLowerCase())}”, ${esc(group.toLowerCase())} groups differ most in <b>${esc(byC[0].country.name)}</b> (${esc(byC[0].hi.cat)} ${pct(byC[0].hi.m)} against ${esc(byC[0].lo.cat)} ${pct(byC[0].lo.m)}).`);
          out.chart = bars(byC.map(x => ({ country: x.country, m: x.d })), { text: v => `${Math.round(v * 100)} pts` });
          out.html += `<p class="note">Bars show the gap between the highest and lowest group, in percentage points.</p>`;
        }
      }
      return out;
    }

    if (countries.length >= 2) {
      const rs = countries.map(c => rows.find(r => r.country === c)).filter(Boolean).sort((a, b) => b.m - a.m);
      const missing = countries.filter(c => !rows.some(r => r.country === c));
      if (rs.length) say(rs.map(r => `${esc(r.country.name)}: <b>${pct(r.m)}</b> (${ordinalN(rows.indexOf(r) + 1)} of ${rows.length})`).join("; ") + ".");
      if (missing.length) say(`${missing.map(c => esc(c.name)).join(" and ")} didn't ask this in a comparable way.`);
      out.chart = rs.length ? bars(rs) : null;
      return out;
    }
    if (countries.length === 1) {
      const c = countries[0], r = rows.find(x => x.country === c);
      if (!r) { say(`${esc(c.name)} didn't ask about “${esc(item.label)}” in a way that can be compared. It was asked in ${rows.length} countries.`); out.links.push([`Search ${c.name}'s questions`, pageUrl("questions.html", { c: c.iso3, q: item.short.split(" ")[0] })]); return out; }
      const rank = rows.indexOf(r) + 1;
      say(`In ${flagImg(c)} <b>${esc(c.name)}</b>, ${pct(r.m)} of public servants: ${esc(item.short.toLowerCase())} <span class="note">(95% CI ${ciText(r)}, ${c.year} survey)</span>. That is ${ordinalN(rank)} of the ${rows.length} countries asked; the average is ${pct(d3.mean(rows, x => x.m))}.`);
      out.chart = bars(rows, { highlight: new Set([r]) });
      out.links.push([`${c.name} by group`, pageUrl("country.html", { c: c.iso3, h: item.id })]);
      return out;
    }
    const list = dir === "min" ? [...rows].reverse() : rows;
    say(`${dir === "min" ? "Lowest" : "Highest"} on “${esc(item.short.toLowerCase())}”: <b>${esc(list[0].country.name)}</b> (${pct(list[0].m)}), then ${list.slice(1, 3).map(r => `${esc(r.country.name)} (${pct(r.m)})`).join(" and ")}. ${dir === "min" ? "Highest" : "Lowest"}: ${esc(list.at(-1).country.name)} (${pct(list.at(-1).m)}). ${rows.length} countries asked this.`);
    out.chart = bars(list);
    if (P.alt.length) out.html += `<p class="note">I read your question as “${esc(item.label)}”. Did you mean ${P.alt.map(h => `<a href="#" data-ask="${esc(h.short)}">${esc(h.label)}</a>`).join(" or ")}?</p>`;
    return out;
  }

  /* ---------------------------------------------- the conversation */
  const examples = [
    "Where are public servants most satisfied with their pay?",
    "Do women and men differ in job satisfaction?",
    "Compare Chile, Colombia and Uruguay on promotions",
    "How do institutions in Brazil differ on job satisfaction?",
    "Which countries asked about written exams?",
    "Tell me about Ghana"
  ];
  $("chips").innerHTML = examples.map(e => `<button type="button">${esc(e)}</button>`).join("");
  $("chips").querySelectorAll("button").forEach(b => b.addEventListener("click", () => ask(b.textContent)));

  async function ask(text) {
    text = text.trim(); if (!text) return;
    $("log").insertAdjacentHTML("beforeend", `<div class="msg-q">${esc(text)}</div>`);
    const a = answer(text);
    const box = document.createElement("div");
    box.className = "msg-a";
    box.innerHTML = a.html;
    if (a.chart) box.appendChild(a.chart);
    if (a.links.length) box.insertAdjacentHTML("beforeend", `<div class="links">${a.links.map(([t, u]) => `<a class="btn-quiet" href="${u}">${esc(t)}</a>`).join("")}</div>`);
    if (config.endpoint && a.facts.length) {
      const b = document.createElement("button");
      b.className = "btn-quiet"; b.textContent = `Ask ${config.name || "the AI assistant"} to explain`;
      b.addEventListener("click", async () => {
        b.disabled = true; b.textContent = "Asking…";
        try {
          const r = await fetch(config.endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: text, facts: a.facts }) });
          const j = await r.json();
          box.insertAdjacentHTML("beforeend", `<p style="margin-top:10px"><strong>${esc(config.name || "AI assistant")}:</strong> ${esc(j.answer || "")}</p><p class="note">Written by an AI model from the figures above. Check against the data before quoting.</p>`);
          b.remove();
        } catch (e) { b.textContent = "The assistant didn't answer"; }
      });
      box.appendChild(b);
    }
    $("log").appendChild(box);
    box.querySelectorAll("[data-ask]").forEach(l => l.addEventListener("click", ev => { ev.preventDefault(); ask(l.dataset.ask); }));
    box.scrollIntoView({ behavior: "smooth", block: "start" });
    $("input").value = "";
  }
  $("form").addEventListener("submit", ev => { ev.preventDefault(); ask($("input").value); });
  const q0 = new URLSearchParams(location.search).get("q");
  if (q0) ask(q0);
} catch (err) { showError($("log"), err); }
