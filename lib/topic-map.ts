// lib/topic-map.ts — builds the topic map shown at the top of /research.
//
// The map answers "what is this body of work about?" from the papers' own words, and it is
// built with the same loop the research programme describes:
//
//   1. GENERATE  A generative AI model read every title and abstract and proposed a list of
//                topics, each with a name, a summary and a few "seed" terms. That list is
//                content/research-topics.yml. It is the only hand-kept part.
//   2. EVALUATE  Every paper is turned into a list of weighted terms (TF-IDF: a term counts
//                more if the paper uses it often and few other papers use it at all). The
//                fit between a paper and a topic is the cosine similarity of their terms.
//   3. SEARCH    (a) Assignment: seeded k-means. Start from the seed terms, give each paper
//                    to its best-fitting topic, let each topic re-learn its terms from its
//                    papers, repeat until nothing moves.
//                (b) Layout: simulated annealing. Topics that share vocabulary are pulled
//                    together (topics of the same research stage a little more), topics that
//                    do not are pushed apart, and no two labels may overlap. It runs twice: once for a wide screen and once for a phone.
//   4. The result (topic of each paper, its key terms, the two layouts) goes to the page.
//
// Everything here runs at build time and is deterministic (the random numbers are seeded),
// so the same content always gives the same map. A new paper needs no change in this file.
//
// To steer the result: edit the seeds in research-topics.yml, or add  topic: "<id>"  to a
// paper's front matter to place it by hand.

export type TopicSeed = { id: string; short: string; name: string; summary: string; seeds: string[] }
export type Doc = {
  title: string; abstract?: string; year: number
  group?: string       // a coarse label (here: the research stage); topics take the label most of their papers have
  forced?: string      // topic id set by hand in the paper's front matter
  fallback?: string    // topic id to use when the paper shares no terms with any topic
}

export type Topic = {
  id: string; short: string; name: string; summary: string
  n: number                 // papers in the topic
  group: string             // the label most of its papers carry (sets its colour and its neighbourhood)
  r: number                 // radius of its disc on the map
  wide: [number, number]    // centre on the wide layout
  tall: [number, number]    // centre on the phone layout
  first: number; last: number
}
export type PaperTopic = {
  tp: number                // index of its topic
  alt: number               // index of a second topic it is also close to, or -1
  kw: [number, number][]    // its key terms: [index into terms, weight], strongest first
  ph: number[]              // every shared phrase it uses (indexes into terms), for the cumulative term count
  dx: number; dy: number    // position of its dot, relative to the topic centre
}
export type TopicMap = {
  topics: Topic[]; papers: PaperTopic[]; terms: string[]
  near: [number, number][]                       // pairs of topics that share vocabulary
  fit: number                                    // average paper-to-topic similarity, 0 to 1
  size: { wide: [number, number]; tall: [number, number] }
}

/* ---------- step 2a: text -> terms ---------- */

const STOP = new Set((
  'a an the and or but if then than so of in on at by for from to with without into onto over under between among within across through during before after about above below up down out off ' +
  'is are was were be been being am do does did done have has had having can could may might must shall should will would not no nor only own same such too very just also both each few more most other some any all ' +
  'this that these those it its their there here they them he she his her we our us you your i me my who whom which what when where why how as while because until though although whether ' +
  'paper study studies result results based using used use uses approach approaches proposed propose proposes method methods show shows shown showed new novel one two three first second however thus therefore hence ' +
  'analysis analyzing analysing analyzed case cases via towards toward among well many much per due given et al find finds found provide provides provided present presents presented ' +
  'article research work works aim aims order terms respectively obtained various different several including include includes ' +
  // verbs and filler that open many titles, and words left behind by formulas and links in stored abstracts
  'solving solve solved improved improving improve incorporating exploring leveraging identifying enhancing combining capturing finding characterizing quantifying ascertaining ' +
  'problem problems subject subjects application applications approach namely part http https www w3 org xmlns xlink mml math formula see ' +
  'high recent key main potential possible total typical comprehensive appropriate underlying'
).split(' '))

// Different spellings of one idea are counted as one term.
const MERGE: Record<string, string> = {
  optimizing: 'optimization', optimisation: 'optimization', optimize: 'optimization', optimized: 'optimization', optimising: 'optimization', optimal: 'optimization',
  addictive: 'addiction', evolutionary: 'evolution', simulating: 'simulation', simulated: 'simulation', forecast: 'forecasting',
  series: 'series', species: 'species', motions: 'motion', threats: 'threat', apts: 'apt',
  modelling: 'model', modeling: 'model', gamified: 'gamification', rumor: 'rumors', sport: 'sports', 'immune-based': 'immune',
}
const fold = (w: string) => {
  if (MERGE[w]) return MERGE[w]
  if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y'
  else if (w.length > 4 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1)
  return MERGE[w] || w
}

type Counted = Map<string, { c: number; surface: string }>

// Words and two-word phrases of a text. A phrase is two kept words side by side. It may skip
// one small word only when the result is a phrase the topic list names (`known`), so
// "motion in mind" is the phrase "motion mind" and is shown as "motion in mind".
function termsOf(text: string, weight: number, into: Counted, known: Set<string> | null) {
  const raw = text.replace(/<[^>]*>|https?:\S+/g, ' ').toLowerCase().replace(/[‘’`]/g, "'").split(/[^a-z0-9'-]+/).map((w) => w.replace(/^['-]+|['-]+$/g, '')).filter(Boolean)
  const kept: { key: string; at: number }[] = []
  raw.forEach((w, at) => { if (w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w)) kept.push({ key: fold(w), at }) })
  const add = (key: string, surface: string) => {
    const e = into.get(key)
    if (e) e.c += weight; else into.set(key, { c: weight, surface })
  }
  kept.forEach((t, i) => {
    add(t.key, t.key)
    const next = kept[i + 1]
    if (!next) return
    const key = t.key + ' ' + next.key, gap = next.at - t.at
    if (gap === 1 || (gap === 2 && (!known || known.has(key)))) add(key, raw.slice(t.at, next.at + 1).join(' '))
  })
}

/* ---------- small helpers: sparse vectors and a seeded random number generator ---------- */

type Vec = Map<number, number>
const norm = (v: Vec) => { let s = 0; v.forEach((x) => (s += x * x)); s = Math.sqrt(s) || 1; v.forEach((x, k) => v.set(k, x / s)); return v }
const dot = (a: Vec, b: Vec) => { let s = 0; const [small, big] = a.size < b.size ? [a, b] : [b, a]; small.forEach((x, k) => { const y = big.get(k); if (y) s += x * y }); return s }
const addInto = (target: Vec, v: Vec, scale = 1) => v.forEach((x, k) => target.set(k, (target.get(k) || 0) + x * scale))

function rng(seed: number) {            // mulberry32: the same seed always gives the same sequence
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/* ---------- settings ---------- */

const TITLE_WEIGHT = 3          // a word in the title says more than a word in the abstract
const SEED_PULL = 2             // how strongly a topic stays near its AI-proposed seed terms
const KEY_TERMS = 8             // key terms kept per paper
// phrases built on these words say little about the subject, so they are left out of the term count
const GENERIC = new Set('recent year future direction literature review systematic survey experimental previous real world wide range play important role significant existing current'.split(' '))
const DOT = 5.4                 // spacing of paper dots inside a topic disc
export const WIDE: [number, number] = [760, 430]
export const TALL: [number, number] = [380, 560]

/* ---------- step 3b: layout by simulated annealing ---------- */

// E = how badly the picture disagrees with the data. Lower is better.
//   stress   : distance on the map should grow with how different two topics are
//   overlap  : discs and their labels must not cover each other (very expensive)
function layout(topics: { r: number; label: number }[], apart: number[][], [W, H]: [number, number], seed: number): [number, number][] {
  const n = topics.length, rand = rng(seed)
  const TOP = 8
  const hw = topics.map((t) => Math.max(t.r, t.label / 2) + 5)       // half-width of disc + label
  const hh = topics.map((t) => t.r + 13)                             // half-height (label sits above the disc)
  const clampX = (i: number, x: number) => Math.min(W - hw[i], Math.max(hw[i], x))
  const clampY = (i: number, y: number) => Math.min(H - hh[i] - 2, Math.max(TOP + hh[i], y))
  const scale = 0.7 * Math.sqrt(W * H)
  const pos: [number, number][] = topics.map((_, i) => [clampX(i, rand() * W), clampY(i, rand() * H)])

  const energy = () => {
    let e = 0
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const dx = pos[i][0] - pos[j][0], dy = pos[i][1] - pos[j][1]
      const want = 0.2 + 0.8 * apart[i][j]
      e += (Math.hypot(dx, dy) / scale - want) ** 2 / want            // close pairs matter more than far ones
      const ox = hw[i] + hw[j] - Math.abs(dx), oy = hh[i] + hh[j] - Math.abs(dy)
      if (ox > 0 && oy > 0) e += 40 * (ox * oy) / (scale * scale) + 0.5
    }
    return e
  }

  let cur = energy(), best = cur, bestPos = pos.map((p) => [...p] as [number, number])
  const STEPS = 60000
  for (let step = 0; step < STEPS; step++) {
    const temp = 0.4 * Math.pow(0.0005 / 0.4, step / STEPS)           // cools from 0.4 to 0.0005
    const i = Math.floor(rand() * n), j = Math.floor(rand() * n)
    const old: [number, number][] = [[...pos[i]], [...pos[j]]]
    if (rand() < 0.15 && i !== j) {                                   // sometimes swap two topics
      const a = pos[i]; pos[i] = [clampX(i, pos[j][0]), clampY(i, pos[j][1])]; pos[j] = [clampX(j, a[0]), clampY(j, a[1])]
    } else {                                                          // usually nudge one topic
      const reach = (0.02 + temp) * Math.max(W, H)
      pos[i] = [clampX(i, pos[i][0] + (rand() - 0.5) * reach), clampY(i, pos[i][1] + (rand() - 0.5) * reach)]
    }
    const next = energy()
    if (next <= cur || rand() < Math.exp((cur - next) / temp)) {      // accept worse moves early on, rarely later
      cur = next
      if (cur < best) { best = cur; bestPos = pos.map((p) => [...p] as [number, number]) }
    } else { pos[i] = old[0]; pos[j] = old[1] }
  }
  return bestPos.map(([x, y]) => [Math.round(x), Math.round(y)])
}

/* ---------- the whole pipeline ---------- */

export function buildTopicMap(seeds: TopicSeed[], docs: Doc[]): TopicMap {
  const N = docs.length, K = seeds.length

  // step 2: terms of every paper, then TF-IDF weights
  const seedCounted = seeds.map((t) => { const m: Counted = new Map(); t.seeds.forEach((sd) => termsOf(sd, 1, m, null)); return m })
  const seedKeys = new Set<string>(); seedCounted.forEach((m) => m.forEach((_, key) => seedKeys.add(key)))
  const counted = docs.map((d) => { const m: Counted = new Map(); termsOf(d.title, TITLE_WEIGHT, m, seedKeys); if (d.abstract) termsOf(d.abstract, 1, m, seedKeys); return m })
  const df = new Map<string, number>(), surface = new Map<string, Map<string, number>>()
  counted.forEach((m) => m.forEach((e, key) => {
    df.set(key, (df.get(key) || 0) + 1)
    const sf = surface.get(key) || new Map<string, number>(); sf.set(e.surface, (sf.get(e.surface) || 0) + 1); surface.set(key, sf)
  }))
  // vocabulary: terms shared by at least two papers (or named as a seed), but not by most papers
  const vocab: string[] = [], index = new Map<string, number>()
  df.forEach((n, key) => { if ((n >= 2 || seedKeys.has(key)) && n <= 0.6 * N) { index.set(key, vocab.length); vocab.push(key) } })
  const idf = vocab.map((key) => Math.log(N / (df.get(key) || 1)) + (key.includes(' ') ? 0.6 : 0))   // phrases are more telling than single words
  const vecs: Vec[] = counted.map((m) => {
    const v: Vec = new Map()
    m.forEach((e, key) => { const k = index.get(key); if (k != null) v.set(k, (1 + Math.log(e.c)) * idf[k]) })
    return norm(v)
  })
  const seedVecs: Vec[] = seedCounted.map((m) => { const v: Vec = new Map(); m.forEach((_, key) => { const k = index.get(key); if (k != null) v.set(k, idf[k]) }); return norm(v) })

  // step 3a: seeded k-means
  const idOf = (id?: string) => (id ? seeds.findIndex((t) => t.id === id) : -1)
  const forced = docs.map((d) => idOf(d.forced)), fallback = docs.map((d) => idOf(d.fallback))
  let centroids = seedVecs.map((v) => new Map(v))
  let assign = new Array<number>(N).fill(-1)
  const sims = (i: number) => centroids.map((c) => dot(vecs[i], c))
  for (let round = 0; round < 25; round++) {
    const next = docs.map((_, i) => {
      if (forced[i] >= 0) return forced[i]
      const sv = sims(i), top = Math.max(...sv)
      return top < 0.03 && fallback[i] >= 0 ? fallback[i] : sv.indexOf(top)      // nothing in common: use the fallback
    })
    const moved = next.some((t, i) => t !== assign[i])
    assign = next
    if (!moved) break
    centroids = seedVecs.map((sv, t) => {
      const mean: Vec = new Map(); let n = 0
      assign.forEach((a, i) => { if (a === t) { addInto(mean, vecs[i]); n++ } })
      const c: Vec = new Map(); addInto(c, sv, SEED_PULL); if (n) addInto(c, norm(mean))
      return norm(c)
    })
  }

  // per paper: second-closest topic and key terms
  let fitSum = 0
  const alt = docs.map((_, i) => {
    const sv = sims(i), own = sv[assign[i]]; fitSum += own
    let second = -1; sv.forEach((x, t) => { if (t !== assign[i] && (second < 0 || x > sv[second])) second = t })
    return second >= 0 && sv[second] > 0.12 && sv[second] > 0.7 * own ? second : -1
  })
  const shown = (key: string) => { let bestS = key, bestN = 0; surface.get(key)?.forEach((n, sf) => { if (n > bestN) { bestN = n; bestS = sf } }); return bestS }
  const terms: string[] = [], termIndex = new Map<string, number>()
  const termId = (key: string) => { let k = termIndex.get(key); if (k == null) { k = terms.length; termIndex.set(key, k); terms.push(shown(key)) } return k }
  const kws = vecs.map((v) => {
    const list = [...v.entries()].filter(([k]) => (df.get(vocab[k]) || 0) >= 2).sort((a, b) => b[1] - a[1])
    const picked: [string, number][] = []
    for (const [k, w] of list) {
      const key = vocab[k]
      // skip a single word when a phrase containing it is already in the list ("refinement" after "game refinement")
      if (!key.includes(' ') && picked.some(([p]) => p.split(' ').includes(key))) continue
      picked.push([key, w]); if (picked.length === KEY_TERMS) break
    }
    return picked.map(([key, w]) => [termId(key), +w.toFixed(3)] as [number, number])
  })

  // every phrase a paper shares with at least one other paper (two-word terms only: they name a subject)
  const phrases = counted.map((m) => {
    const list: number[] = []
    m.forEach((_, key) => { if (key.includes(' ') && (df.get(key) || 0) >= 2 && index.has(key) && !key.split(' ').some((w) => GENERIC.has(w))) list.push(termId(key)) })
    return list
  })

  // topic sizes, dot positions (oldest paper in the middle, so a topic grows outward over time)
  const members = seeds.map((_, t) => docs.map((d, i) => ({ d, i })).filter((x) => assign[x.i] === t).sort((a, b) => a.d.year - b.d.year || a.d.title.localeCompare(b.d.title)))
  const offset: [number, number][] = new Array(N)
  members.forEach((list) => list.forEach(({ i }, k) => {
    const rad = DOT * Math.sqrt(k + 0.5), ang = k * 2.399963                    // sunflower spiral
    offset[i] = [+(rad * Math.cos(ang)).toFixed(1), +(rad * Math.sin(ang)).toFixed(1)]
  }))
  const radius = members.map((list) => Math.round(DOT * Math.sqrt(Math.max(1, list.length)) + 8))

  // each topic's group = the label most of its papers carry
  const group = members.map((list) => {
    const votes = new Map<string, number>(); list.forEach(({ d }) => { if (d.group) votes.set(d.group, (votes.get(d.group) || 0) + 1) })
    let top = ''; votes.forEach((n, g) => { if (n > (votes.get(top) || 0)) top = g }); return top
  })

  // step 3b: two layouts from the same topic-to-topic differences.
  // Difference = 1 - shared vocabulary, shortened for two topics of the same group so each stage forms a region.
  const apart = centroids.map((a, i) => centroids.map((b, j) => (1 - dot(a, b)) * (group[i] && group[i] === group[j] ? 0.55 : 1)))
  const vocabApart = centroids.map((a) => centroids.map((b) => 1 - dot(a, b)))
  const boxes = seeds.map((t, k) => ({ r: radius[k], label: t.short.length * 6.3 + 8 }))
  const wide = layout(boxes, apart, WIDE, 20261129)
  const tall = layout(boxes, apart, TALL, 20261130)

  // which topics share vocabulary: each topic's nearest neighbour, if it is close enough
  const near: [number, number][] = []
  for (let a = 0; a < K; a++) {
    let b = -1; for (let j = 0; j < K; j++) if (j !== a && (b < 0 || vocabApart[a][j] < vocabApart[a][b])) b = j
    if (b >= 0 && vocabApart[a][b] < 0.9 && !near.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) near.push([a, b])
  }

  return {
    topics: seeds.map((t, k) => ({
      id: t.id, short: t.short, name: t.name, summary: t.summary, n: members[k].length, group: group[k], r: radius[k], wide: wide[k], tall: tall[k],
      first: members[k].length ? members[k][0].d.year : 0, last: members[k].length ? members[k][members[k].length - 1].d.year : 0,
    })),
    papers: docs.map((_, i) => ({ tp: assign[i], alt: alt[i], kw: kws[i], ph: phrases[i], dx: offset[i][0], dy: offset[i][1] })),
    terms, near, fit: +(fitSum / N).toFixed(3), size: { wide: WIDE, tall: TALL },
  }
}
