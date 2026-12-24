// The CV sheet: one A4-wide document, dressed by a Look. What it says arrives already chosen
// (cv.sections, from the engine); this file only decides how each kind of entry is drawn.
// Every template receives the same markup; components/cv/styles.ts gives each its own layout.
import Art from "./Art";
import { ARTS, TEMPLATES, mix, paletteOf, tileColours, type Look } from "./looks";

/** What an entry looks like when it is more than a line of text. */
export type Rich = { b?: string; s?: string; badge?: string; tone?: string; bar?: number; amt?: string; tags?: string[] };
export type Entry = { sec: string; when: string; text: string; base: number; pillar: string; i: number; cost: number; x?: Rich };
export type Section = { key: string; title: string; items: Entry[] };
export type SheetProps = {
  data: any; today: string; look: Look; sections: Section[]; lead: string; job: string; industry: boolean;
  numbers: boolean; photo: boolean; artwork: boolean; charts: boolean;
};

// White text on each of these passes 4.5:1.
const TONE: Record<string, string> = {
  workshop: "#0f766e", course: "#7c3aed", talk: "#2563eb", keynote: "#a85a06", webinar: "#475569",
  Q1: "#166534", Q2: "#0e7490", Q3: "#a34a08", Q4: "#5b6472", PI: "#15803d", "Co-I": "#475569", PhD: "#2563eb", MSc: "#0f766e",
};
const SHORT = ["education", "employment", "awards", "roles", "service", "membership", "teaching"];   // these sit side by side in pairs
const CARDS = ["focus", "expertise"];

/* ---------- headline numbers, all counted from the record ---------- */
export function headline(d: any, industry: boolean, today: string): [string, string][] {
  const done = (d.cv.training?.rows || []).filter((r: any) => r.date <= today);
  const rm = "RM " + (d.grants.reduce((a: number, g: any) => a + (g.amt || 0), 0) / 1e6).toFixed(2) + "M";
  const q = (k: string) => d.pubs.filter((p: any) => p.q === k).length;
  const n = (v: number) => v.toLocaleString("en-US");
  const orgs = new Set(done.map((r: any) => r.client.replace(/,? via .*$/i, "").trim())).size;
  return industry
    ? [[n(done.length), "Sessions delivered"], [n(orgs), "Host organisations"], [Math.round(done.reduce((a: number, r: any) => a + r.days, 0)) + "+", "Training days"], [n(new Set(done.map((r: any) => r.sector)).size), "Sectors served"],
       [n(d.cv.ip.length), "Registered AI modules"], [n(d.cv.training.development.length), "Courses completed"], [n(d.pubs.length), "Publications"], [rm, "Research funding"]]
    : [[n(d.pubs.length), "Publications"], [n(d.metrics.citations), "Citations"], [n(d.metrics.hIndex), "h-index"], [rm, "Research funding"],
       [`${q("Q1")} / ${q("Q2")}`, "Q1 / Q2 journals"], [n(d.students.length), "Students supervised"], [n(d.grants.length), "Research grants"], [n(done.length), "Sessions delivered"]];
}

/* ---------- the record in two small charts ---------- */
const PCOL: [string, string, string][] = [["gen", "Generate", "#6d4fe0"], ["eva", "Evaluate", "#b86a00"], ["sea", "Search", "#0b8f7c"]];   // checked for colour-blind separation
const SECTOR: Record<string, string> = { academia: "Academia", government: "Government", health: "Healthcare", industry: "Industry", international: "International", schools: "Schools", community: "Community" };

function PubChart({ pubs }: { pubs: any[] }) {
  const years: number[] = []; const lo = Math.min(...pubs.map((p) => p.y)), hi = Math.max(...pubs.map((p) => p.y));
  for (let y = lo; y <= hi; y++) years.push(y);
  const at = (y: number, k?: string) => pubs.filter((p) => p.y === y && (!k || p.p === k)).length;
  const top = Math.max(...years.map((y) => at(y))), W = 330, H = 92, step = W / years.length, bw = Math.min(16, step - 5);
  return (
    <figure>
      <figcaption>Publications by year and research pillar</figcaption>
      <svg viewBox={`0 0 ${W} ${H + 14}`} role="img" aria-label={`Publications per year from ${lo} to ${hi}, ${pubs.length} in total.`}>
        <line x1="0" x2={W} y1={H} y2={H} stroke="#cbd5e1" strokeWidth="1" />
        {years.map((y, i) => {
          let base = H; const x = i * step + (step - bw) / 2;
          return (
            <g key={y}>
              {PCOL.map(([k, name, col]) => { const v = at(y, k); if (!v) return null; const h = (v / top) * (H - 14); base -= h; return <rect key={k} x={x} y={base} width={bw} height={Math.max(1, h - 1.5)} rx="1.5" fill={col}><title>{`${y}, ${name}: ${v}`}</title></rect>; })}
              {at(y) ? <text x={x + bw / 2} y={base - 3} textAnchor="middle">{at(y)}</text> : null}
              <text x={x + bw / 2} y={H + 11} textAnchor="middle" className="ax">{`’${String(y).slice(2)}`}</text>
            </g>
          );
        })}
      </svg>
      <p className="cve-legend">{PCOL.map(([k, name, col]) => <span key={k}><i style={{ background: col }} />{name}</span>)}</p>
    </figure>
  );
}

function Bars({ title, rows, unit }: { title: string; rows: [string, number, string][]; unit: string }) {
  const top = Math.max(...rows.map((r) => r[1]));
  return (
    <figure>
      <figcaption>{title}</figcaption>
      <div className="cve-hbars">{rows.map(([name, v, label]) => (
        <div key={name} title={`${name}: ${label} ${unit}`}><span>{name}</span><span className="track"><i style={{ width: `${Math.max(2, (v / top) * 100)}%` }} /></span><b>{label}</b></div>
      ))}</div>
    </figure>
  );
}

function Charts({ data, today, industry }: { data: any; today: string; industry: boolean }) {
  const tally = (xs: string[]) => Object.entries(xs.reduce((a: Record<string, number>, x) => ({ ...a, [x]: (a[x] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const done = data.cv.training.rows.filter((r: any) => r.date <= today);
  const bySector = tally(done.map((r: any) => SECTOR[r.sector] || r.sector)).map(([k, v]) => [k, v, String(v)] as [string, number, string]);
  const byRole: [string, number, string][] = (["Principal investigator", "Co-investigator"] as const).map((name, i) => {
    const v = data.grants.filter((g: any) => /^princip/i.test(g.role) === (i === 0)).reduce((a: number, g: any) => a + (g.amt || 0), 0);
    return [name, v, "RM " + Math.round(v / 1000) + "k"];
  });
  const byDegree = tally(data.students.map((s: any) => `${s.d} ${s.st.toLowerCase()}`)).map(([k, v]) => [k, v, String(v)] as [string, number, string]);
  return (
    <div className="cve-charts">
      {industry ? <Bars title="Sessions delivered by sector" rows={bySector} unit="sessions" /> : <PubChart pubs={data.pubs} />}
      {industry
        ? <Bars title="Sessions delivered by format" rows={tally(done.map((r: any) => r.kind[0].toUpperCase() + r.kind.slice(1))).map(([k, v]) => [k, v, String(v)])} unit="sessions" />
        : <div className="cve-chart2"><Bars title="Grant funding by role" rows={byRole} unit="" /><Bars title="Postgraduate researchers" rows={byDegree} unit="researchers" /></div>}
    </div>
  );
}

/* ---------- one entry, one section ---------- */
function Item({ e, plain }: { e: Entry; plain: boolean }) {
  const x = e.x;
  if (plain || !x) return <li className={e.when ? "" : "bul"}>{e.when || plain ? <span className="when">{e.when}</span> : null}<div className="tx">{e.text}</div></li>;
  return (
    <li className={(x.tags ? "tagrow " : "") + (e.when ? "" : "bul")} data-pillar={e.pillar || undefined}>
      {e.when ? <span className="when">{e.when}</span> : null}
      <div className="tx">
        {x.badge ? <em className="badge" style={{ background: TONE[x.tone || x.badge] || "#475569" }}>{x.badge}</em> : null}
        {x.b ? <b>{x.b}</b> : null}
        {x.s ? <small>{x.s}</small> : null}
        {x.bar ? <span className="bar"><i style={{ width: `${Math.max(5, x.bar * 100)}%` }} /></span> : null}
        {x.amt ? <span className="amt">{x.amt}</span> : null}
        {x.tags ? <span className="tags">{x.tags.map((t) => <span key={t}>{t}</span>)}</span> : null}
      </div>
    </li>
  );
}

export default function Sheet({ data, today, look, sections, lead, job, industry, numbers, photo, artwork, charts }: SheetProps) {
  const T = TEMPLATES[look.template], rich = T.rich, m = data.cv.meta, pal = paletteOf(look.accent), t = look.template;
  const stats = headline(data, industry, today).slice(0, t === "signature" ? 8 : 4), tiles = tileColours(look.accent);
  const art = rich && artwork;
  const size = ({ signature: [698, 150], latent: [794, 370], lineage: [794, 190], editorial: [348, 370] } as Record<string, [number, number]>)[t] || [1, 1];
  const drawing = art ? <Art kind={look.art} pubs={data.pubs} seed={look.seed} pal={pal} w={size[0]} h={size[1]} cover={t === "latent"} onPaper={t === "lineage"} /> : null;
  const vars = {
    "--a": t === "compact" ? "#111827" : pal.a, "--deep": mix(pal.a, "#05060f", 0.58), "--b": pal.b, "--hi": pal.hi, "--ink": t === "compact" ? "#111827" : mix(pal.a, "#0b1020", 0.35),
    "--c1": tiles[4], "--c2": tiles[0], "--c3": tiles[look.accent === "navy" ? 3 : 2],   // the three cards of Signature
    "--wash": mix(pal.a, "#ffffff", 0.94), "--line": mix(pal.a, "#ffffff", 0.84),
  } as React.CSSProperties;

  // Short sections that follow one another share a row.
  const rows: Section[][] = [];
  for (const s of sections) {
    const last = rows[rows.length - 1];
    if (rich && SHORT.includes(s.key) && last?.length === 1 && SHORT.includes(last[0].key)) last.push(s); else rows.push([s]);
  }
  let no = 0;
  const section = (s: Section, paired: boolean) => (
    <section key={s.key} className={`sec-${s.key}${rich && CARDS.includes(s.key) ? " cards" : ""}${rich && !paired && s.items.length > 3 && !s.items[0].x?.tags ? " wide" : ""}`} style={{ ["--n" as string]: Math.min(3, s.items.length) }}>
      <h3>{t === "signature" ? <i>{String(++no).padStart(2, "0")}</i> : null}<span>{s.title}</span></h3>
      <ul>{s.items.map((e) => <Item key={e.i} e={e} plain={!rich} />)}</ul>
    </section>
  );

  return (
    <div className="s-in" style={vars}>
      <header className={"cve-head" + (art ? " has-art" : "")}>
        {drawing}
        {photo && t !== "compact" ? <img src="/cv/portrait-cv.jpg" alt="" className="cve-photo" /> : null}
        <div className="cve-id">
          <h2>{m.name}, <span>{m.credential}</span></h2>
          <p className="cve-job">{job}</p>
          <p className="cve-aff">{m.affiliation}</p>
          <p className="cve-chipset">{(m.contacts || []).slice(0, rich ? 7 : 3).map((c: any) => <span key={c.label}><b>{c.label}</b> {c.value}</span>)}</p>
        </div>
      </header>
      {numbers ? <div className="cve-stats">{stats.map(([v, l], i) => <div key={l} style={{ ["--tile" as string]: tiles[i] }}><b>{v}</b><span>{l}</span></div>)}</div> : null}
      <p className="cve-lead">{lead}</p>
      {rich && charts ? <Charts data={data} today={today} industry={industry} /> : null}
      <div className="cve-body">
        {rows.map((r) => (r.length > 1 ? <div className="pair" key={r[0].key}>{r.map((s) => section(s, true))}</div> : section(r[0], false)))}
      </div>
      <p className="cve-foot">Built at akmal.app/cv from the live record, {today}.{art ? ` The artwork is generated from ${data.pubs.length} publications: ${ARTS[look.art].what}. Drawing ${look.seed.toString(16).toUpperCase().padStart(4, "0")}.` : ""}</p>
    </div>
  );
}

/** A small picture of a look, for the template and generator buttons. */
export function LookThumb({ look, pubs }: { look: Look; pubs: any[] }) {
  const pal = paletteOf(look.accent), t = look.template, rich = TEMPLATES[t].rich;
  const box = ({ signature: [150, 44], latent: [150, 78], lineage: [150, 46], editorial: [75, 74] } as Record<string, [number, number]>)[t];
  const tiles = tileColours(look.accent);
  return (
    <span className={"lt lt-" + t} aria-hidden="true" style={{ ["--a" as string]: pal.a, ["--b" as string]: pal.b, ["--hi" as string]: pal.hi }}>
      <span className="lt-head">{rich ? <Art kind={look.art} pubs={pubs} seed={look.seed} pal={pal} w={box[0]} h={box[1]} onPaper={t === "lineage"} small /> : null}<i /><i /></span>
      {t === "signature" ? <span className="lt-tiles">{tiles.map((c, i) => <i key={i} style={{ background: c }} />)}</span> : null}
      <span className="lt-lines">{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} />)}</span>
    </span>
  );
}
