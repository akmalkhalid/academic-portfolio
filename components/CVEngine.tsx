"use client";

// CV ENGINE — the one CV page (/cv). It replaces the three separate CVs (Academic, Industry,
// Tailored): they are now three settings of the same engine.
//
// The visitor chooses PARAMETERS and the CV is assembled in the browser:
//     reader     who it is for (full academic record, industry client, panel, grant reviewer, ...)
//     pages      1 to 5, or the full record
//     focus      all three pillars, or one of them
//     sections   switch any section off
//     look       a template, a generated artwork and a palette, plus headline numbers, charts, photo
// The choices are kept in the address (for example /cv/?reader=industry&pages=2&template=latent),
// so a particular CV can be bookmarked or sent to someone.
//
// HOW THE CONTENT IS CHOSEN, in four steps
//   1. POOL     Every line that could appear on a CV becomes one entry: an appointment, a grant,
//               a paper, a student, a training session. Each entry has a base value (a recent
//               first-author Q1 paper is worth more than an old co-authored conference paper)
//               and a cost in printed lines.
//   2. READER   Each reader gives every SECTION a weight. A grant reviewer weights grants at 10
//               and training at 1; an industry client is the other way round.
//   3. SCORE    value = section weight x base value x pillar focus.
//   4. PACK     Sort by value per line and keep adding entries until the page budget is full
//               (the greedy answer to the knapsack problem). "Full record" skips this step.
//               The sheet is then measured at true A4 size and the budget is corrected until
//               the CV fills the pages asked for without spilling onto another.
//
// HOW IT LOOKS is separate from what it says, and lives in components/cv/:
//     looks.ts    templates, palettes and evolve(), which generates new looks
//     Art.tsx     the algorithms that draw the publication list as artwork
//     Sheet.tsx   the sheet itself; the same sections go into every template
//     styles.ts   all CSS, including print
//
// DOWNLOADS: Save as PDF (the browser's print dialog, with print styles that keep only the
// sheet), Word (.doc), Markdown (.md), and the two designed PDFs built on every deploy by
// scripts/generate-cv-pdf.mjs.
//
// DATA: passed in by app/cv/page.tsx, which reads public/assistant/data.json at build time.
// That file is rebuilt from content/ on every deploy (scripts/build-engine.mjs), so the CV
// cannot drift from the rest of the site.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Sheet, { LookThumb, type Entry, type Rich } from "./cv/Sheet";
import { ARTS, GENERATED, OLD_TEMPLATES, PALETTES, TEMPLATES, evolve, isAccent, paletteOf, type ArtKind, type Look } from "./cv/looks";
import { CSS, pageCss } from "./cv/styles";

/* ---------- the three research pillars (same wording as the engine page) ---------- */
const PILLARS: Record<string, { verb: string; name: string; line: string }> = {
  gen: { verb: "Generate", name: "Generative & Agentic AI", line: "Generative models, language models and agent teams propose candidates: levels, quests, puzzles, layouts, schedules." },
  eva: { verb: "Evaluate", name: "Games Informatics & Engagement Modelling", line: "Each candidate is scored by models of how people experience it, such as game refinement theory and the motion in mind model." },
  sea: { verb: "Search", name: "Computational Intelligence & Optimization", line: "Evolutionary, immune and swarm algorithms decide what gets generated next." },
};
const PILLAR_ORDER = ["gen", "eva", "sea"];

/* ---------- every section the engine knows, with its heading ---------- */
const TITLE: Record<string, string> = {
  focus: "Research focus", employment: "Appointments", education: "Education", grants: "Research grants",
  pubs: "Selected publications", supervision: "Postgraduate supervision", training: "Training delivered",
  expertise: "What I teach", awards: "Awards", service: "Professional service", teaching: "Teaching",
  ip: "Registered training modules", roles: "Training appointments", development: "Certifications and courses",
  membership: "Memberships", skills: "Skills",
};
type Preset = { name: string; hint: string; pages: number; order: string[]; weight: Record<string, number>; lead: (d: any) => string };

/* ---------- step 2: the readers. `weight` says how much each section matters to them.
   pages: 0 means the full record. The first two are the former Academic and Industry CVs. ---------- */
const PRESETS: Record<string, Preset> = {
  academic: {
    name: "Academic: full record", hint: "Everything, scholarly order", pages: 0,
    order: ["focus", "employment", "education", "grants", "pubs", "supervision", "teaching", "training", "ip", "awards", "service", "roles", "development", "membership", "skills"],
    weight: { focus: 9, employment: 9, education: 9, grants: 9, pubs: 9, supervision: 8, teaching: 6, training: 5, ip: 5, awards: 7, service: 7, roles: 4, development: 3, membership: 5, skills: 3, expertise: 0 },
    lead: (d) => String(d.cv.profile || "").trim(),
  },
  industry: {
    name: "Industry or training client", hint: "Trainer and consultant first", pages: 2,
    order: ["expertise", "training", "ip", "roles", "employment", "development", "skills", "focus", "grants", "education", "awards", "service", "pubs", "membership"],
    weight: { expertise: 10, training: 9, ip: 9, roles: 8, employment: 8, development: 6, skills: 6, focus: 5, grants: 5, education: 6, awards: 5, service: 4, pubs: 2.5, membership: 5, teaching: 3, supervision: 1 },
    lead: () => `AI researcher, trainer and Professional Technologist (MBOT) who turns generative AI, optimization and simulation into working tools and practical training. Creator of five registered AI training modules at UKM and a frequent invited speaker on AI for research, education and the workplace.`,
  },
  promotion: {
    name: "Promotion or expert panel", hint: "Research record first", pages: 4,
    order: ["focus", "employment", "education", "grants", "pubs", "supervision", "awards", "service", "teaching", "ip", "membership"],
    weight: { focus: 9, employment: 8, education: 7, grants: 9, pubs: 8, supervision: 8, awards: 6, service: 6, teaching: 5, ip: 4, membership: 4, training: 2, roles: 3, skills: 0.5 },
    lead: (d) => `Senior Lecturer at UKM working on generative optimization: generative AI that proposes, models of engagement that evaluate, and metaheuristics that search. ${d.pubs.length} publications, ${d.metrics.citations.toLocaleString()} citations, h-index ${d.metrics.hIndex}. Principal investigator on competitive national and university grants and formerly Assistant Professor at JAIST, Japan.`,
  },
  grant: {
    name: "Grant reviewer", hint: "Track record and capacity to deliver", pages: 2,
    order: ["focus", "grants", "pubs", "supervision", "employment", "awards", "education", "service"],
    weight: { focus: 8, grants: 10, pubs: 8, supervision: 7, employment: 7, awards: 5, education: 6, service: 3, teaching: 1, ip: 2, membership: 3, training: 1, skills: 0.5 },
    lead: (d) => `Principal investigator with a record of funded, delivered projects in computational intelligence and generative AI, including the national programme on large language models for Bahasa Melayu. ${d.grants.length} grants to date, ${d.students.length} postgraduate researchers supervised.`,
  },
  student: {
    name: "Prospective postgraduate", hint: "Topics, supervision and active projects", pages: 1,
    order: ["focus", "supervision", "grants", "pubs", "teaching", "employment", "education"],
    weight: { focus: 10, supervision: 9, grants: 7, pubs: 6, teaching: 6, employment: 5, education: 4, awards: 2, service: 1, ip: 2, membership: 1, skills: 1 },
    lead: () => `I supervise MSc and PhD research where AI generates, evaluates and optimizes: metaheuristics and swarm intelligence, game and engagement modelling, and generative and agentic AI. Current student topics and active grants are listed below.`,
  },
  card: {
    name: "One-page summary", hint: "For a bio pack or a conference chair", pages: 1,
    order: ["focus", "employment", "education", "pubs", "grants", "awards"],
    weight: { focus: 9, employment: 8, education: 7, pubs: 7, grants: 7, awards: 5, supervision: 3, service: 3, teaching: 2, ip: 3, membership: 3, training: 2, skills: 0.5 },
    lead: (d) => `Senior Lecturer in artificial intelligence at Universiti Kebangsaan Malaysia. Research on generative optimization across games, simulation and engagement modelling. ${d.pubs.length} publications, h-index ${d.metrics.hIndex}.`,
  },
};

const CHARS_PER_LINE = 84;   // characters that fit on one line of an entry
const CONTACT = "akmal@ukm.edu.my · akmal.app · ORCID 0000-0002-7909-8869";


/* ---------- step 1: turn the whole record into one pool of scored entries ---------- */
function buildPool(d: any, today: string): Entry[] {
  const cv = d.cv;
  const pool: Entry[] = [];
  const add = (sec: string, when: string, text: string, base: number, pillar = "", x?: Rich, cost = Math.max(1, Math.ceil(text.length / CHARS_PER_LINE))) =>
    pool.push({ sec, when, text, base, pillar, i: pool.length, cost, x });
  const strip = (t: string) => t.replace(/\.\s*$/, "");

  const latest = Math.max(...d.pubs.map((p: any) => +p.y || 0));
  const recency = (y: number) => 1 / (1 + 0.12 * Math.max(0, latest - (+y || latest)));   // newer work counts more
  const isPI = (role: string) => /^princip/i.test(role);

  PILLAR_ORDER.forEach((k) => add("focus", PILLARS[k].verb, `${PILLARS[k].name}. ${PILLARS[k].line}`, 1.2, k, { b: PILLARS[k].name, s: PILLARS[k].line }, 1));   // cost 1: the three are one set of cards, kept or dropped together
  cv.employment.forEach((e: any, i: number) => add("employment", e.period, `${e.role}, ${e.place}`, 1.3 - i * 0.15, "", { b: e.role, s: strip(e.place) }, 1));   // cost 1: a CV without its appointments or degrees is not a CV
  cv.education.forEach((e: any, i: number) => add("education", e.period, `${e.degree}, ${e.place}. ${e.detail}`, 1.2 - i * 0.15, "", { b: e.degree, s: `${e.place}. ${e.detail}` }, 1));

  const topGrant = Math.max(...d.grants.map((g: any) => g.amt || 0), 1);
  // grants: led beats joined, larger beats smaller, active gets a small lift
  [...d.grants].sort((a: any, b: any) => +isPI(b.role) - +isPI(a.role) || b.amt - a.amt).forEach((g: any) =>
    add("grants", `${g.s}–${g.e}`, `${isPI(g.role) ? "PI" : "Co-I"}. ${g.t}. ${g.ag}${g.amt ? ", RM " + g.amt.toLocaleString("en-US") : ""}.`,
      (isPI(g.role) ? 1.5 : 0.8) * (0.6 + Math.log10(Math.max(g.amt, 1e3)) / 6) * (g.st === "Active" ? 1.15 : 1), g.p,
      { b: g.t, s: g.ag, badge: isPI(g.role) ? "PI" : "Co-I", bar: (g.amt || 0) / topGrant, amt: g.amt ? "RM " + g.amt.toLocaleString("en-US") : "" }));

  // publications: recency, selected (s), first author (f), JCR quartile (q), journal over conference (c)
  [...d.pubs].sort((a: any, b: any) => b.y - a.y).forEach((p: any) =>
    add("pubs", String(p.y), `${p.a.length > 3 ? p.a[0] + " et al." : p.a.join(", ")} ${p.t}. ${p.v}.${p.q && p.q !== "Sc" ? " [" + p.q + "]" : ""}`,
      (0.45 + recency(p.y) * 0.6) * (p.s ? 1.7 : 1) * (p.f ? 1.35 : 1) * (({ Q1: 1.5, Q2: 1.25 } as any)[p.q] || 1) * (p.c === "J" ? 1.1 : 0.85), p.p,
      { b: strip(p.t), s: `${p.a.length > 3 ? p.a[0] + " et al." : p.a.join(", ")} · ${p.v}`, badge: p.q && p.q !== "Sc" ? p.q : "" }));

  const main = (s: any) => s.r.startsWith("Main");
  [...d.students].sort((a: any, b: any) => +main(b) - +main(a) || b.y - a.y).forEach((s: any) =>
    add("supervision", `${s.d} ${s.y || ""}`.trim(), `${s.n} (${s.r.replace("-Supervisor", "").replace(" Supervisor", "")} supervisor, ${s.st.toLowerCase()}). ${s.t}.`,
      (main(s) ? 1.3 : 0.85) * (s.st === "Ongoing" ? 1 : 1.1), s.p,
      { b: s.n, s: `${strip(s.t)} · ${main(s) ? "main supervisor" : "co-supervisor"}, ${s.st.toLowerCase()}`, badge: /^ph/i.test(s.d) ? "PhD" : "MSc" }));

  // training: newest first; sessions dated after the build date are marked "scheduled"
  const tr = cv.training || { rows: [], expertise: [], development: [], appointments: [] };
  [...tr.rows].sort((a: any, b: any) => String(b.date).localeCompare(String(a.date))).forEach((r: any, i: number) =>
    add("training", r.when, `${r.title}. ${r.client}${r.audience ? " · " + r.audience : ""}${r.date > today ? " (scheduled)" : ""}`, Math.max(0.5, 1.35 - i * 0.012), "",
      { b: r.title, s: `${r.client}${r.audience ? " · " + r.audience : ""}${r.date > today ? " · scheduled" : ""}`, badge: r.kind[0].toUpperCase() + r.kind.slice(1), tone: r.kind }, 1));   // cost 1: chosen newest first, not shortest first
  tr.expertise.forEach((e: any, i: number) => add("expertise", "", `${e.title}. ${e.text}.`, 1.3 - i * 0.05, "", { b: e.title, s: e.text }, 1));
  tr.appointments.forEach((t: string, i: number) => add("roles", "", t, 1.15 - i * 0.05));
  tr.development.forEach((e: any, i: number) => add("development", e.year, `${e.title}. ${e.provider}`, 1.05 - i * 0.03, "", { b: e.title, s: e.provider }));

  cv.awards.forEach((a: string, i: number) => add("awards", "", a, 1.1 - i * 0.1));
  cv.service.forEach((a: string, i: number) => add("service", "", a, 1.1 - i * 0.08));
  cv.teaching.forEach((t: any, i: number) => add("teaching", t.when, t.text, 1.1 - i * 0.1));
  cv.ip.forEach((t: any, i: number) => add("ip", t.year, `${t.title} (${t.place})`, 1.1 - i * 0.05, "", { b: t.title, s: t.place }));
  cv.membership.forEach((t: string, i: number) => add("membership", "", t, 1 - i * 0.1));
  Object.entries(cv.skills).forEach(([k, v]) => add("skills", k, String(v), 1, "", { tags: String(v).split("·").map((x) => x.trim()) }));
  return pool;
}

/* ---------- steps 3 and 4: score for this reader, then pack greedily by value per line ---------- */
function assemble(d: any, pool: Entry[], presetKey: string, pages: number, focus: string, hidden: string[], linesPerPage: number, scale: number) {
  const preset = PRESETS[presetKey];
  const lead = preset.lead(d);
  const full = pages === 0;
  const budget = full ? Infinity : pages * linesPerPage * scale - (8 + Math.ceil(lead.length / 95));   // the header and lead take space too
  let used = 0;
  const count: Record<string, number> = {};
  const kept: Entry[] = [];

  const scored = pool
    .map((e) => ({ e, value: hidden.includes(e.sec) ? 0 : (preset.weight[e.sec] || 0) * e.base * (focus && e.pillar ? (e.pillar === focus ? 1.7 : 0.6) : 1) }))
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value / b.e.cost - a.value / a.e.cost);

  // A section opens with its best three entries together or not at all: one stray award under a
  // heading of its own says less than the space it takes. After that, entries join one by one.
  const OPEN = 3, HEADING = 2;
  const take = (es: Entry[]) => es.forEach((e) => { used += e.cost; count[e.sec] = (count[e.sec] || 0) + 1; kept.push(e); });
  for (const { e } of scored) {
    if (kept.includes(e)) continue;
    if (!count[e.sec]) {
      const first = scored.filter((x) => x.e.sec === e.sec).slice(0, OPEN).map((x) => x.e);
      if (used + HEADING + first.reduce((a, x) => a + x.cost, 0) > budget) continue;
      used += HEADING; take(first);
      continue;
    }
    if (used + e.cost > budget) continue;                                          // does not fit: try a smaller entry
    if (!full && pages < 3 && e.sec === "pubs" && count.pubs >= pages * 9) continue;        // short CVs must not be all papers
    if (!full && pages < 3 && e.sec === "training" && count.training >= pages * 8) continue; // nor all training rows
    take([e]);
  }

  const order = [...preset.order, ...Object.keys(TITLE).filter((k) => !preset.order.includes(k))].filter((k) => count[k]);
  const total = (k: string) => pool.filter((e) => e.sec === k).length;
  const sections = order.map((k) => {
    const items = kept.filter((e) => e.sec === k).sort((a, b) => a.i - b.i);
    const all = items.length === total(k);
    return { key: k, title: k === "pubs" ? (all ? "Publications" : "Selected publications") : k === "training" && !all ? "Selected training delivered" : TITLE[k], items };
  });
  const leftOut = Object.keys(TITLE).filter((k) => !count[k] && total(k)).map((k) => TITLE[k].toLowerCase().replace(" i ", " I "));
  return { lead, sections, kept: kept.length, pubs: count.pubs || 0, lines: used + 8, leftOut, full };
}
type Built = ReturnType<typeof assemble>;

const jobTitle = (d: any, reader: string) =>
  reader === "industry" && d.cv.industry ? d.cv.industry.title : String(d.cv.meta.title).replace(/\s*\(.*\)/, "");

/* ---------- exports: the same sections as plain Markdown and as a Word-readable document ---------- */
function toMarkdown(d: any, t: Built, reader: string) {
  const m = d.cv.meta;
  let md = `# ${m.name}, ${m.credential}\n${jobTitle(d, reader)} · ${m.affiliation}\n${CONTACT}\n\n${t.lead}\n`;
  for (const s of t.sections) md += `\n## ${s.title}\n` + s.items.map((e) => `- ${e.when ? `**${e.when}** ` : ""}${e.text}`).join("\n") + "\n";
  return md;
}
const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// Word opens an HTML file saved with a .doc name; simple tags and inline styles survive the trip.
function toWordHtml(d: any, t: Built, reader: string, accent: string) {
  const m = d.cv.meta;
  const rows = (s: Built["sections"][number]) => s.items.map((e) =>
    `<tr><td style="width:2.4cm;vertical-align:top;font-weight:bold;color:${accent};font-size:9pt">${escHtml(e.when)}</td><td style="vertical-align:top;font-size:10pt">${escHtml(e.text)}</td></tr>`).join("");
  return `<html><head><meta charset="utf-8"><title>${escHtml(m.name)} CV</title></head><body style="font-family:Calibri,Arial,sans-serif;color:#222">
<h1 style="color:${accent};font-size:20pt;margin:0">${escHtml(m.name)}, ${escHtml(m.credential)}</h1>
<p style="margin:2pt 0;color:#555;font-size:10pt">${escHtml(jobTitle(d, reader))} · ${escHtml(m.affiliation)}</p>
<p style="margin:2pt 0;color:#555;font-size:10pt">${escHtml(CONTACT)}</p>
<p style="font-size:10pt;margin:8pt 0">${escHtml(t.lead)}</p>
${t.sections.map((s) => `<h2 style="color:${accent};font-size:11pt;border-bottom:1px solid #ccc;margin:12pt 0 4pt">${escHtml(s.title.toUpperCase())}</h2><table style="border-collapse:collapse;width:100%">${rows(s)}</table>`).join("\n")}
</body></html>`;
}
function saveFile(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- the length of the printed CV, in A4 pages ----------
   Walks down the laid-out sheet as the printer will: whatever may not be split (an entry, a heading
   with its first entry, the charts) moves whole to the next page when it does not fit on this one.
   Page one has 272 mm of height, or 284 mm when the header bleeds to the top edge. */
const MM = 96 / 25.4;
function pagesUsed(sheet: Element, bleed: boolean) {
  const later = 272 * MM - 6, top = sheet.getBoundingClientRect().top;   // 6 px in hand for rounding
  const blocks = Array.from(sheet.querySelectorAll(".cve-head,.cve-stats,.cve-lead,.cve-charts,h3,li,.cve-foot"), (el) => {
    const r = el.getBoundingClientRect(), first = el.tagName === "H3" ? el.parentElement?.querySelector("li") : null;
    return { from: r.top - top, to: Math.max(r.bottom, first ? first.getBoundingClientRect().bottom : 0) - top };
  }).sort((a, b) => a.from - b.from);
  let start = 0, end = (bleed ? 284 : 272) * MM - 6, moved = 0, page = 1, last = 0;
  for (const b of blocks) {
    if (b.to + moved > end) { moved += end - (b.from + moved); start = end; end += later; page++; }
    last = Math.max(last, b.to + moved);
  }
  return page - 1 + Math.min(1, (last - start) / (end - start));
}
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;   // layout effects do not run on the server
const FIT_STEPS = 8;

export default function CVEngine({ data, today }: { data: any; today: string }) {
  // ---- the parameters ----
  const [reader, setReader] = useState("academic");
  const [pages, setPages] = useState(PRESETS.academic.pages);     // 0 = full record
  const [focus, setFocus] = useState("");
  const [hidden, setHidden] = useState<string[]>([]);
  const [look, setLook] = useState<Look>({ template: "signature", art: "flow", seed: 2026, accent: "navy" });
  const [numbers, setNumbers] = useState(true);
  const [charts, setCharts] = useState(true);
  const [artwork, setArtwork] = useState(true);
  const [photo, setPhoto] = useState(true);
  const [brood, setBrood] = useState<{ looks: Look[]; rejected: number; id: number } | null>(null);   // the last generated looks
  const [copied, setCopied] = useState("");
  const [ready, setReady] = useState(false);
  const T = TEMPLATES[look.template];

  // Read the parameters from the address once, then keep the address in step with them.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const r = q.get("reader"); const rOk = r && PRESETS[r] ? r : "academic";
    setReader(rOk);
    const p = q.get("pages"); setPages(p === "full" ? 0 : p && +p >= 1 && +p <= 5 ? +p : PRESETS[rOk].pages);
    const f = q.get("focus"); if (f && PILLARS[f]) setFocus(f);
    const t = q.get("template") || "", tOk = TEMPLATES[t] ? t : OLD_TEMPLATES[t] || "signature";
    const art = q.get("art") || "", seed = parseInt(q.get("seed") || "", 10), accent = q.get("accent") || "";
    setLook({ template: tOk, art: art in ARTS ? (art as ArtKind) : TEMPLATES[tOk].art, seed: seed >= 0 && seed < 65536 ? seed : 2026, accent: isAccent(accent) ? accent : "navy" });
    const h = q.get("hide"); if (h) setHidden(h.split(",").filter((k) => TITLE[k]));
    if (q.get("numbers") === "0") setNumbers(false);
    if (q.get("charts") === "0") setCharts(false);
    if (q.get("artwork") === "0") setArtwork(false);
    if (q.get("photo") === "0") setPhoto(false);
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const q = new URLSearchParams();
    if (reader !== "academic") q.set("reader", reader);
    if (pages !== PRESETS[reader].pages) q.set("pages", pages === 0 ? "full" : String(pages));
    if (focus) q.set("focus", focus);
    if (look.template !== "signature") q.set("template", look.template);
    if (look.art !== TEMPLATES[look.template].art) q.set("art", look.art);
    if (look.seed !== 2026) q.set("seed", String(look.seed));
    if (look.accent !== "navy") q.set("accent", look.accent);
    if (hidden.length) q.set("hide", hidden.join(","));
    if (!numbers) q.set("numbers", "0");
    if (!charts) q.set("charts", "0");
    if (!artwork) q.set("artwork", "0");
    if (!photo) q.set("photo", "0");
    const s = q.toString();
    history.replaceState(null, "", location.pathname + (s ? "?" + s : ""));
  }, [ready, reader, pages, focus, look, hidden, numbers, charts, artwork, photo]);

  // ---- fitting: lay the sheet out at A4 size out of sight, measure it, correct the budget, repeat ----
  const [fontsIn, setFontsIn] = useState(0);
  useEffect(() => { document.fonts?.ready.then(() => setFontsIn((n) => n + 1)); }, [look.template]);   // text changes width once its font arrives
  const showCharts = charts && T.rich && pages !== 1;   // on a single page the entries need the room
  const key = JSON.stringify([ready, reader, pages, focus, hidden, look.template, numbers, showCharts, artwork, photo, fontsIn]);
  const [fit, setFit] = useState({ key: "", lo: 0.2, hi: 3, step: 0, scale: 1, length: 0 });
  const measure = useRef<HTMLDivElement>(null);
  useBeforePaint(() => {
    const el = measure.current?.firstElementChild;
    if (!ready || !el) return;
    const length = pagesUsed(el, !!T.bleed);
    if (fit.key !== key) { setFit({ key, lo: 0.2, hi: 3, step: pages ? 1 : FIT_STEPS + 1, scale: 1, length }); return; }
    if (fit.step > FIT_STEPS) { if (Math.abs(fit.length - length) > 0.001) setFit({ ...fit, length }); return; }
    // Bisection: too long lowers the ceiling, short enough raises the floor. The last step settles on the floor.
    const lo = length <= pages ? fit.scale : fit.lo, hi = length <= pages ? fit.hi : fit.scale;
    setFit({ key, lo, hi, step: fit.step + 1, scale: fit.step === FIT_STEPS ? lo : (lo + hi) / 2, length });
  }, [ready, key, fit, pages, T.bleed]);

  // ---- the sheet is enlarged to fill a wide column; a narrow one reflows instead (see styles.ts) ----
  const stage = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    if (!stage.current) return;
    const ro = new ResizeObserver(([e]) => { const w = e.contentRect.width; setZoom(w > 640 ? w / (210 * MM) : 1); });
    ro.observe(stage.current);
    return () => ro.disconnect();
  }, []);

  const pool = useMemo(() => buildPool(data, today), [data, today]);
  const cv = useMemo(() => assemble(data, pool, reader, pages, focus, hidden, T.lines, fit.scale), [data, pool, reader, pages, focus, hidden, T.lines, fit.scale]);

  const chooseReader = (k: string) => { setReader(k); setPages(PRESETS[k].pages); };   // each reader starts at a sensible length
  const toggleSection = (k: string) => setHidden((h) => (h.includes(k) ? h.filter((x) => x !== k) : [...h, k]));
  const generate = () => { const id = Date.now(); setBrood({ ...evolve(look, id), id }); };
  const same = (x: Look) => x.template === look.template && x.art === look.art && x.seed === look.seed && x.accent === look.accent;
  const flash = (msg: string) => { setCopied(msg); setTimeout(() => setCopied(""), 2200); };
  const copy = async () => {
    try { await navigator.clipboard.writeText(toMarkdown(data, cv, reader)); flash("Copied"); }
    catch { flash("Copy was blocked"); }
  };
  const fileBase = `Akmal_CV_${reader}${pages ? "_" + pages + "p" : "_full"}`;
  const acc = look.template === "compact" ? "#111827" : paletteOf(look.accent).a;
  const sheet = <Sheet data={data} today={today} look={look} sections={cv.sections} lead={cv.lead} job={jobTitle(data, reader)} industry={reader === "industry"}
    numbers={numbers} photo={photo} artwork={artwork && ready} charts={showCharts} />;
  const sheetClass = `cve-sheet t-${look.template}${T.bleed ? " bleed" : ""}`;

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CSS + pageCss(look.template, data.cv.meta.name) }} />
      <div className="cve">
        {/* ---------------- the look ---------------- */}
        <div className="cve-looks">
          <p className="cve-label">Choose a look</p>
          <div className="lk-row" role="group" aria-label="Template">
            {Object.entries(TEMPLATES).map(([k, t]) => (
              <button key={k} type="button" className="lk" aria-pressed={k === look.template} onClick={() => setLook({ ...look, template: k, art: t.art })}>
                <LookThumb look={{ ...look, template: k, art: t.art }} pubs={data.pubs} />{t.name}<small>{t.hint}</small>
              </button>
            ))}
          </div>
          <div className="lk-evo">
            <button type="button" className="cve-evolve" onClick={generate}>{brood ? "Evolve six more" : "Generate new looks"}</button>
            <p aria-live="polite">{brood
              ? `${GENERATED} looks generated, ${brood.rejected} rejected for weak contrast, the 6 most different shown. Pick one, then evolve again from it.`
              : "Runs my research loop on the design itself: generate candidates, evaluate their legibility, search for the most distinct."}</p>
          </div>
          {brood ? (
            <div className="lk-row" role="group" aria-label="Generated looks">
              {brood.looks.map((x, i) => (
                <button key={brood.id + "-" + i} type="button" className="lk lk-new" style={{ ["--i" as string]: i }} aria-pressed={same(x)} onClick={() => setLook(x)}>
                  <LookThumb look={x} pubs={data.pubs} />{TEMPLATES[x.template].name}<small>{ARTS[x.art].name}</small>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* ---------------- the parameters ---------------- */}
        <div className="cve-ctrl">
          <div>
            <p className="cve-label">Who is reading?</p>
            <div className="cve-presets" role="group" aria-label="Reader">
              {Object.entries(PRESETS).map(([k, p]) => (
                <button key={k} type="button" aria-pressed={k === reader} onClick={() => chooseReader(k)}>{p.name}<small>{p.hint}</small></button>
              ))}
            </div>
          </div>
          <div>
            <p className="cve-label">Length: {pages === 0 ? "full record" : `${pages} page${pages > 1 ? "s" : ""}`}</p>
            <div className="cve-seg" role="group" aria-label="Length">
              {[1, 2, 3, 4, 5, 0].map((n) => (<button key={n} type="button" aria-pressed={pages === n} onClick={() => setPages(n)}>{n === 0 ? "Full" : n}</button>))}
            </div>
          </div>
          <label>
            <p className="cve-label">Research focus</p>
            <select value={focus} onChange={(e) => setFocus(e.target.value)}>
              <option value="">All three pillars</option>
              <option value="gen">Generate: generative and agentic AI</option>
              <option value="eva">Evaluate: games and engagement</option>
              <option value="sea">Search: optimization</option>
            </select>
          </label>
          <div>
            <p className="cve-label">Artwork</p>
            <div className="cve-seg four" role="group" aria-label="Artwork">
              {(Object.keys(ARTS) as ArtKind[]).map((k) => (<button key={k} type="button" disabled={!T.rich || !artwork} aria-pressed={k === look.art} onClick={() => setLook({ ...look, art: k })}>{ARTS[k].name}</button>))}
            </div>
            <div className="cve-row">
              <span className="cve-swatches" role="group" aria-label="Palette">
                {Object.entries(PALETTES).map(([k, c]) => (<button key={k} type="button" aria-pressed={k === look.accent} aria-label={k} title={k} disabled={look.template === "compact"} onClick={() => setLook({ ...look, accent: k })} style={{ background: `linear-gradient(135deg,${c.a} 50%,${c.b} 50%)` }} />))}
              </span>
            </div>
            <div className="cve-row">
              <label className="cve-check"><input type="checkbox" checked={artwork} disabled={!T.rich} onChange={(e) => setArtwork(e.target.checked)} /> Artwork</label>
              <label className="cve-check"><input type="checkbox" checked={numbers} onChange={(e) => setNumbers(e.target.checked)} /> Headline numbers</label>
              <label className="cve-check"><input type="checkbox" checked={photo} disabled={look.template === "compact"} onChange={(e) => setPhoto(e.target.checked)} /> Photo</label>
              <label className="cve-check"><input type="checkbox" checked={charts} disabled={!T.rich || pages === 1} onChange={(e) => setCharts(e.target.checked)} /> Charts (2 pages or more)</label>
            </div>
          </div>
          <div>
            <p className="cve-label">Sections</p>
            <div className="cve-chips" role="group" aria-label="Sections to include">
              {Object.keys(TITLE).filter((k) => (PRESETS[reader].weight[k] || 0) > 0).map((k) => (
                <button key={k} type="button" aria-pressed={!hidden.includes(k)} onClick={() => toggleSection(k)}>{TITLE[k]}</button>
              ))}
            </div>
          </div>
          <div className="cve-fit" aria-live="polite">
            <b>{cv.kept}</b> of {pool.length} entries, <b>{cv.pubs}</b> of {data.pubs.length} publications<br />
            {cv.full ? <>about <b>{Math.ceil(fit.length) || "…"}</b> pages when printed</> : <>measured to fit <b>{pages}</b> A4 page{pages > 1 ? "s" : ""}</>}<br />
            Left out: {cv.leftOut.join(", ") || "nothing"}
          </div>
          <div>
            <p className="cve-label">Download</p>
            <div className="cve-actions">
              <button type="button" onClick={() => window.print()}>Save as PDF</button>
              <button type="button" className="alt" onClick={() => saveFile(fileBase + ".doc", toWordHtml(data, cv, reader, acc), "application/msword")}>Word</button>
              <button type="button" className="alt" onClick={() => saveFile(fileBase + ".md", toMarkdown(data, cv, reader), "text/markdown")}>Markdown</button>
              <button type="button" className="alt" onClick={copy}>{copied || "Copy text"}</button>
            </div>
            <p className="cve-note">“Save as PDF” opens the print dialog: choose <b>Save as PDF</b>, A4, and turn on <b>Background graphics</b> if the colours are missing. Word and Markdown carry the text without the artwork. Ready-made PDFs: <a href="/cv/Akmal_CV_2026_Academic.pdf" download>Academic</a>, <a href="/cv/Akmal_CV_2026_Industry.pdf" download>Industry</a>.</p>
          </div>
        </div>

        {/* ---------------- the sheet (always paper-white, in both site themes) ---------------- */}
        <div className="cve-stage" ref={stage}>
          <div className={sheetClass} id="cv-sheet" data-theme="light" style={{ ["--zoom" as string]: zoom }}>{sheet}</div>
        </div>
        {ready ? <div className={sheetClass + " cve-measure"} ref={measure} aria-hidden="true">{sheet}</div> : null}
      </div>
    </>
  );
}
