// The CV's artwork: four small algorithms that draw the real publication list as vector art.
// SVG, so it prints sharply. The drawing depends only on the publications, the seed and the size.
import { useMemo } from "react";
import { mix, rng, type ArtKind, type Palette } from "./looks";

type Pub = { y: number; p: string; q: string };
const PILLAR = ["gen", "eva", "sea"];
const n1 = (v: number) => Math.round(v * 10) / 10;

export default function Art({ kind, pubs, seed, pal, w, h, onPaper = false, cover = false, small = false }: {
  kind: ArtKind; pubs: Pub[]; seed: number; pal: Palette; w: number; h: number;
  onPaper?: boolean;   // drawn on white rather than on the coloured header
  cover?: boolean;     // the text sits over the lower part, so keep the subject in the upper part
  small?: boolean;     // thumbnail: fewer, thicker strokes
}) {
  const shapes = useMemo(() => {
    const r = rng(seed + 1);
    const list = [...pubs].sort((x, y) => x.y - y.y || PILLAR.indexOf(x.p) - PILLAR.indexOf(y.p));
    const y0 = list[0].y, y1 = list[list.length - 1].y;
    const c = onPaper ? [pal.b, mix(pal.a, "#ffffff", 0.18), mix(pal.b, pal.hi, 0.55)] : [pal.hi, mix(pal.b, "#ffffff", 0.62), mix(pal.a, "#ffffff", 0.5)];
    const colour = (p: Pub) => c[Math.max(0, PILLAR.indexOf(p.p))];
    const size = (p: Pub) => (p.q === "Q1" ? 1.6 : p.q === "Q2" ? 1.25 : 0.85);   // better journals draw heavier
    const k = small ? 1.2 : 1;
    const out: JSX.Element[] = [];

    if (kind === "flow") {
      const f = [1, 2, 3].map(() => ({ fx: (0.6 + r() * 1.6) * 6.28 / Math.max(w, 300), fy: (0.6 + r() * 1.6) * 6.28 / Math.max(h * 1.6, 200), ph: r() * 6.28 }));
      const angle = (x: number, y: number) => f.reduce((s, q, i) => s + Math.sin(x * q.fx + y * q.fy * (i - 1 || 0.5) + q.ph) * 0.75, 0);
      const strands = small ? 1 : 3, steps = small ? 12 : 30, d = w / (small ? 22 : 62);
      list.forEach((p, i) => {
        for (let s = 0; s < strands; s++) {
          let x = ((p.y - y0) / (y1 - y0 || 1)) * w * 0.95 + (r() - 0.35) * w * 0.12, y = r() * h;
          let path = `M${n1(x)} ${n1(y)}`;
          for (let j = 0; j < steps; j++) { const t = angle(x, y); x += Math.cos(t) * d; y += Math.sin(t) * d; path += `L${n1(x)} ${n1(y)}`; }
          out.push(<path key={i + "-" + s} d={path} fill="none" stroke={colour(p)} strokeWidth={size(p) * k * (s ? 0.55 : 1)} strokeOpacity={s ? 0.4 : 0.85} strokeLinecap="round" strokeLinejoin="round" />);
        }
      });
    }

    if (kind === "swarm") {
      const peaks = PILLAR.map((_, i) => ({ x: w * (0.2 + 0.3 * i + (r() - 0.5) * 0.16), y: h * (cover ? 0.2 + r() * 0.22 : 0.25 + r() * 0.5) }));
      const reach = cover ? h * 0.42 : Math.max(h * 0.75, w * 0.16);
      peaks.forEach((q, i) => {   // contour rings of the fitness landscape
        for (let m = 1; m <= (small ? 3 : 7); m++) {
          let path = "";
          for (let t = 0; t <= 36; t++) {
            const an = (t / 36) * 6.2832, wob = 1 + 0.12 * Math.sin(an * 3 + i * 2 + seed) + 0.07 * Math.sin(an * 5 + m * 0.4);
            path += `${t ? "L" : "M"}${n1(q.x + Math.cos(an) * reach * (m / (small ? 3 : 7)) * 1.25 * wob)} ${n1(q.y + Math.sin(an) * reach * (m / (small ? 3 : 7)) * wob)}`;
          }
          out.push(<path key={`c${i}-${m}`} d={path + "Z"} fill="none" stroke={c[i]} strokeOpacity={0.38} strokeWidth={0.7 * k} />);
        }
      });
      list.forEach((p, i) => {
        const q = peaks[Math.max(0, PILLAR.indexOf(p.p))], an = r() * 6.2832, far = reach * (0.7 + r() * 0.9), near = reach * (0.06 + 0.5 * (1 - (p.y - y0) / (y1 - y0 || 1)) * r());
        const x0 = q.x + Math.cos(an) * far * 1.3, yy = q.y + Math.sin(an) * far, bend = an + 0.9;
        const x2 = q.x + Math.cos(an + 1.4) * near, y2 = q.y + Math.sin(an + 1.4) * near;
        out.push(<path key={i} d={`M${n1(x0)} ${n1(yy)}Q${n1(q.x + Math.cos(bend) * far * 0.7)} ${n1(q.y + Math.sin(bend) * far * 0.6)} ${n1(x2)} ${n1(y2)}`} fill="none" stroke={colour(p)} strokeOpacity={0.7} strokeWidth={0.8 * k} />);
        out.push(<circle key={"d" + i} cx={n1(x2)} cy={n1(y2)} r={size(p) * (cover ? 2.4 : 1.7) * k} fill={colour(p)} />);
      });
    }

    if (kind === "tree") {
      const X = (y: number) => w * 0.03 + ((y - y0) / (y1 - y0 || 1)) * w * 0.92;
      const mid = cover ? h * 0.3 : h / 2, amp = h * (0.18 + r() * 0.1), order = r() < 0.5 ? [0, 1, 2] : [2, 1, 0];
      const trunk = (i: number, x: number) => { const t = Math.min(1, x / (w * 0.4)), e = t * t * (3 - 2 * t); return mid + (order[i] - 1) * h * (cover ? 0.17 : 0.3) * e + Math.sin(x / w * 7 + seed + i) * amp * 0.16 * e; };
      PILLAR.forEach((_, i) => {
        let path = "";
        for (let x = 0; x <= w * 0.97; x += w / 60) path += `${x ? "L" : "M"}${n1(x)} ${n1(trunk(i, x))}`;
        out.push(<path key={"t" + i} d={path} fill="none" stroke={c[i]} strokeWidth={2.2 * k} strokeLinecap="round" strokeLinejoin="round" />);
      });
      const nth: Record<string, number> = {};
      list.forEach((p, i) => {
        const pi = Math.max(0, PILLAR.indexOf(p.p)), key = p.y + p.p, m = (nth[key] = (nth[key] || 0) + 1);
        const x = X(p.y) + (r() - 0.5) * w * 0.045, from = Math.max(0, x - w * (0.05 + r() * 0.05));
        const side = m % 2 ? -1 : 1, base = trunk(pi, x), y = Math.max(5, Math.min(h - 5, base + side * h * (0.045 + 0.035 * Math.ceil(m / 2) + r() * 0.03)));
        out.push(<path key={i} d={`M${n1(from)} ${n1(trunk(pi, from))}C${n1((from + x) / 2)} ${n1(trunk(pi, (from + x) / 2))} ${n1((from + x) / 2)} ${n1(y)} ${n1(x)} ${n1(y)}`} fill="none" stroke={colour(p)} strokeOpacity={0.6} strokeWidth={0.8 * k} />);
        out.push(<circle key={"l" + i} cx={n1(x)} cy={n1(y)} r={size(p) * 1.9 * k} fill={colour(p)} />);
      });
    }

    if (kind === "tiles") {
      // The largest square tile for which every publication still gets a place.
      let s = Math.sqrt((w * h) / list.length);
      while (Math.floor(w / s + 1e-6) * Math.floor(h / s + 1e-6) < list.length) s *= 0.99;
      const cols = Math.floor(w / s + 1e-6), sx = w / cols, rows = Math.ceil(list.length / cols), sy = h / rows;
      const extra = cols * rows - list.length;
      list.forEach((p, i) => {
        const at = i + extra, x = (at % cols) * sx, y = Math.floor(at / cols) * sy, turn = Math.floor(r() * 4), age = (p.y - y0) / (y1 - y0 || 1);
        const body = p.p === "gen"
          ? <><path d="M0 0A1 1 0 0 1 1 1L0 1Z" fill={c[0]} /><path d="M0 .5A.5 .5 0 0 1 .5 1L0 1Z" fill={pal.a} /></>
          : p.p === "eva"
            ? <><circle cx=".5" cy=".5" r=".42" fill={c[1]} /><circle cx=".5" cy=".5" r={p.q ? ".24" : ".12"} fill={pal.a} /></>
            : <><path d="M0 0L1 0L0 1Z" fill={c[2]} /><path d="M1 1L.5 1L1 .5Z" fill={c[2]} /></>;
        out.push(<g key={i} opacity={n1(0.4 + 0.6 * age)} transform={`translate(${n1(x)} ${n1(y)}) scale(${n1(sx * 10) / 10} ${n1(sy * 10) / 10}) rotate(${turn * 90} .5 .5)`}>{body}</g>);
      });
    }
    return out;
  }, [kind, pubs, seed, pal, w, h, onPaper, cover, small]);
  return <svg className="cve-art" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">{shapes}</svg>;
}
