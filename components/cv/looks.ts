// LOOKS: how a CV is dressed, separate from what it says (components/CVEngine.tsx decides that).
//
// A look is four choices: a template (layout), an artwork (which algorithm draws it), a seed
// (which drawing that algorithm makes) and a palette (three colours). evolve() makes new looks
// the way the research does: GENERATE many candidates, EVALUATE each for legibility, then
// SEARCH for the few that differ most from one another.

export type Palette = { a: string; b: string; hi: string };   // a, b: dark ends of the header; hi: highlight on top of them
export type ArtKind = "flow" | "swarm" | "tree" | "tiles";
export type Look = { template: string; art: ArtKind; seed: number; accent: string };   // accent: a named palette, or "a-b-hi" in hex

// `lines` is only the first guess at how much text fits a page; the engine then measures the real sheet.
// rich: badges, artwork, charts and colour. bleed: the header runs to the edges of the first page.
export const TEMPLATES: Record<string, { name: string; hint: string; lines: number; rich: boolean; bleed?: boolean; art: ArtKind }> = {
  signature: { name: "Signature", hint: "Colour tiles, badges and funding bars", lines: 60, rich: true, art: "flow" },
  latent: { name: "Latent", hint: "Dark cover, wide margins", lines: 52, rich: true, bleed: true, art: "swarm" },
  lineage: { name: "Lineage", hint: "A career drawn as one growing tree", lines: 50, rich: true, art: "tree" },
  editorial: { name: "Editorial", hint: "Magazine cover, serif headlines", lines: 58, rich: true, bleed: true, art: "tiles" },
  classic: { name: "Classic", hint: "One column, formal", lines: 60, rich: false, art: "flow" },
  compact: { name: "Compact", hint: "Black and white, for application systems", lines: 72, rich: false, art: "flow" },
};
export const RICH = Object.keys(TEMPLATES).filter((k) => TEMPLATES[k].rich);
// Links saved before these templates existed keep working.
export const OLD_TEMPLATES: Record<string, string> = { modern: "signature", tech: "lineage" };

export const ARTS: Record<ArtKind, { name: string; what: string }> = {
  flow: { name: "Flow field", what: "each strand is one publication, carried by a noise field" },
  swarm: { name: "Swarm", what: "each trail is one publication climbing towards its research pillar" },
  tree: { name: "Lineage", what: "each leaf is one publication, branching by year and research pillar" },
  tiles: { name: "Tiles", what: "each tile is one publication, its motif set by research pillar" },
};

export const PALETTES: Record<string, Palette> = {
  navy: { a: "#1e3a8a", b: "#6d28d9", hi: "#fbbf24" },
  violet: { a: "#3b1a78", b: "#a21a6b", hi: "#f9c6e4" },
  teal: { a: "#0f4a47", b: "#0b6a86", hi: "#fcd34d" },
  coral: { a: "#7c2412", b: "#b3123c", hi: "#fed7aa" },
  slate: { a: "#0f172a", b: "#334155", hi: "#7dd3fc" },
};
const HEX3 = /^[0-9a-f]{6}-[0-9a-f]{6}-[0-9a-f]{6}$/;
export const isAccent = (s: string) => s in PALETTES || HEX3.test(s);
export function paletteOf(accent: string): Palette {
  if (HEX3.test(accent)) { const [a, b, hi] = accent.split("-").map((x) => "#" + x); return { a, b, hi }; }
  return PALETTES[accent] || PALETTES.navy;
}

/* ---------- colour arithmetic ---------- */
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c: number[]) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
export const mix = (x: string, y: string, t: number) => { const p = rgb(x), q = rgb(y); return hex(p.map((v, i) => v + (q[i] - v) * t)); };
function hsl(h: number, s: number, l: number) {
  const f = (n: number) => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return hex([f(0) * 255, f(8) * 255, f(4) * 255]);
}
function hue(h: string) {
  const [r, g, b] = rgb(h), mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  if (!d) return 0;
  return ((mx === r ? (g - b) / d : mx === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360;
}
const lum = (h: string) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** WCAG contrast ratio, 1 to 21. */
export const contrast = (x: string, y: string) => { const p = lum(x), q = lum(y); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); };

/** The eight headline tiles. Navy keeps the colours of the designed PDF; the rest step from a to b. */
export function tileColours(accent: string): string[] {
  if (accent === "navy") return ["#0f766e", "#2563eb", "#4f46e5", "#a85a06", "#7c3aed", "#1d4ed8", "#475569", "#9d174d"];
  const { a, b } = paletteOf(accent);
  return [0, 0.35, 0.7, 1, 1, 0.7, 0.35, 0].map((t) => mix(a, b, t));
}

/** Small seeded random generator (mulberry32): the same seed always gives the same drawing. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* ---------- evolve: 36 candidates, drop the illegible, keep the 6 most different ---------- */
const legible = (p: Palette) =>
  contrast(p.a, "#ffffff") >= 7 && contrast(p.b, "#ffffff") >= 5 && contrast(p.hi, p.a) >= 4.5 && contrast(p.hi, p.b) >= 4.5;

function distance(x: Look, y: Look) {
  const gap = (p: string, q: string) => { const d = Math.abs(hue(p) - hue(q)); return Math.min(d, 360 - d) / 180; };
  const p = paletteOf(x.accent), q = paletteOf(y.accent);
  return (x.template === y.template ? 0 : 1) + (x.art === y.art ? 0 : 0.6) + gap(p.a, q.a) + 0.5 * gap(p.b, q.b);
}

export const GENERATED = 36, SHOWN = 6;
export function evolve(parent: Look, seed: number): { looks: Look[]; rejected: number } {
  const r = rng(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const home = hue(paletteOf(parent.accent).a);
  const pool: Look[] = [];
  let rejected = 0;
  for (let i = 0; i < GENERATED; i++) {
    const child = i % 2 === 0;                                                   // half inherit from the current look, half are newcomers
    const h = child ? (home + (r() - 0.5) * 80 + 360) % 360 : r() * 360;
    const h2 = (h + (r() < 0.5 ? -1 : 1) * (25 + r() * 60) + 360) % 360;
    const p: Palette = { a: hsl(h, 0.45 + r() * 0.4, 0.14 + r() * 0.2), b: hsl(h2, 0.45 + r() * 0.4, 0.24 + r() * 0.2), hi: hsl((h2 + 120 + r() * 120) % 360, 0.85, 0.68 + r() * 0.16) };
    if (!legible(p)) { rejected++; continue; }
    pool.push({
      template: child && r() < 0.5 && TEMPLATES[parent.template].rich ? parent.template : pick(RICH),
      art: child && r() < 0.5 ? parent.art : pick(Object.keys(ARTS) as ArtKind[]),
      seed: Math.floor(r() * 65536),
      accent: [p.a, p.b, p.hi].map((c) => c.slice(1)).join("-"),
    });
  }
  // Farthest-point selection: repeatedly take the candidate least like everything already taken.
  const looks: Look[] = [], taken = [parent];
  while (looks.length < SHOWN && pool.length) {
    let best = 0, far = -1;
    pool.forEach((c, i) => { const d = Math.min(...taken.map((t) => distance(c, t))); if (d > far) { far = d; best = i; } });
    const [won] = pool.splice(best, 1);
    looks.push(won); taken.push(won);
  }
  return { looks, rejected };
}
