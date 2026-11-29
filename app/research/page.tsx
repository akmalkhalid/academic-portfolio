// /research — the whole research record on one page: papers, grants, students and the idea
// that ties them together. It replaces three older pages (/research, /publications and
// /generative-optimization); the two retired addresses now forward here.
//
// This file runs at build time only. It reads the content folder, gives every record ONE
// pillar (lib/pillars.ts) and hands plain arrays to ResearchClient, which does the drawing
// and filtering in the browser.
//
// To change what the page shows, edit the content, not this file:
//   content/publications/*.md   one file per paper (jcr: is the quartile shown)
//   content/projects/*.md       one file per grant
//   content/students/students.yml
//   content/research-topics.yml the topics of the topic map (see lib/topic-map.ts)
//   content/research-links.yml  which grants, students and demos go with which topic
import type { Metadata } from 'next'
import { getAllPublications, getAllProjects, getStudents, getResearchTopics, getResearchLinks } from '@/lib/content'
import { codesFromTags, catCode, isPI } from '@/lib/view'
import { pillarOf } from '@/lib/pillars'
import { chicago } from '@/lib/cite'
import { buildLinks } from '@/lib/pub-links'
import { buildTopicMap } from '@/lib/topic-map'
import abstracts from '@/content/abstracts.auto.json'
import ResearchClient from './ResearchClient'

export const metadata: Metadata = {
  title: 'Research and publications — Mohd Nor Akmal Khalid',
  description:
    'Papers, grants, students and the Generative Optimization programme of Dr. Mohd Nor Akmal Khalid (UKM) on one page: generative AI proposes, models of human engagement evaluate, metaheuristic search steers.',
  keywords: [
    'Generative Optimization', 'Generative Optinformatics', 'Optinformatics', 'Evolutionary Computation', 'Metaheuristics',
    'Quality-Diversity', 'Procedural Content Generation', 'Game Refinement Theory', 'Large Language Models', 'Publications',
  ],
}

// "2024-08" -> 2024.58, so a grant can start and end part-way through a year.
const frac = (ym: string) => { const [y, m] = ym.split('-'); return +y + ((+m || 1) - 1) / 12 }

export default function Page() {
  const pubs = getAllPublications()

  // The topic map: which topic each paper belongs to, its key terms and where its dot sits.
  // A paper that shares no words with any topic falls back to the broadest topic of its stage.
  const FALLBACK = { gen: 'generative', eva: 'refinement', sea: 'swarm' } as const
  const slugOf = (p: { _slug: string }) => p._slug.replace(/^md_files_/, '')
  const map = buildTopicMap(getResearchTopics(), pubs.map((p) => ({
    title: p.title || '', year: p.year, abstract: (abstracts as Record<string, string>)[slugOf(p)],
    forced: (p as { topic?: string }).topic, group: pillarOf(p.topicTags), fallback: FALLBACK[pillarOf(p.topicTags)],
  })))

  const papers = pubs.map((p, i) => ({
    ...map.papers[i],                          // tp (topic), alt, kw (key terms), dx, dy
    t: (p.title || '').replace(/\.\s*$/, ''),
    y: p.year,
    pl: pillarOf(p.topicTags),                 // the one pillar this paper counts under
    pills: codesFromTags(p.topicTags),         // all its field tags (shown as small dots)
    q: p.jcr || 'NA',                          // JCR quartile, edition of the paper's own year
    cat: catCode(p.category),
    v: (p.venueShort || p.venue || '—').replace(/[{}]/g, ''),
    au: p.authors || '',
    slug: slugOf(p),
    citation: chicago(p),
    scholar: 'https://scholar.google.com/scholar?q=' + encodeURIComponent(p.title || ''),
  }))
  const { links, counts, citeSource } = buildLinks(pubs)

  // Topic links for grants and students, read from content/research-links.yml.
  // linksFor(title, list) returns the topic indexes of the one entry whose `match` is found in the title.
  const linkFile = getResearchLinks()
  const topicIndex = (id: string) => {
    const k = map.topics.findIndex((t) => t.id === id)
    if (k < 0) throw new Error(`research-links.yml: unknown topic id "${id}"`)
    return k
  }
  const linksFor = (title: string, list: { match: string; topics: string[] }[]) => {
    const hits = list.filter((l) => title.toLowerCase().includes(l.match.toLowerCase()))
    if (hits.length > 1) throw new Error(`research-links.yml: more than one entry matches "${title}"`)
    return hits.length ? hits[0].topics.map(topicIndex) : []
  }
  const unused = (list: { match: string }[], titles: string[], what: string) => list.forEach((l) => {
    if (!titles.some((t) => t.toLowerCase().includes(l.match.toLowerCase()))) console.warn(`research-links.yml: no ${what} title contains "${l.match}"`)
  })

  const grants = getAllProjects().map((g) => {
    const s0 = (g.startDate || '').slice(0, 7), s1 = (g.endDate || '').slice(0, 7)
    return {
      t: g.title, agency: g.fundingAgency, code: g.grantCode || '', amt: g.amountMyr || 0,
      pi: isPI(g.role), s0, s1, y0: frac(s0), y1: frac(s1), status: g.status,
      pl: pillarOf(g.researchTags), pills: codesFromTags(g.researchTags), tps: linksFor(g.title, linkFile.grants),
    }
  }).sort((a, b) => a.y0 - b.y0 || b.amt - a.amt)

  const students = getStudents().map((st) => ({
    name: st.studentName, thesis: st.thesisTitle, degree: st.degree, status: st.status,
    y0: st.startYear, y1: st.completionYear || null, role: st.role, pl: pillarOf(st.researchTags), tps: linksFor(st.thesisTitle, linkFile.students),
  })).sort((a, b) => a.y0 - b.y0)

  unused(linkFile.grants, grants.map((g) => g.t), 'grant'); unused(linkFile.students, students.map((st) => st.thesis), 'thesis')
  const topicDemos = map.topics.map((t) => linkFile.demos?.[t.id] || null)

  // The year range runs from the first paper to the last grant end.
  const yearMin = Math.min(...papers.map((p) => p.y))
  const yearMax = Math.max(...papers.map((p) => p.y), ...grants.map((g) => Math.floor(g.y1)))

  // per pillar: first publication year and number of papers, for the pillar-to-impact rows
  const stats = Object.fromEntries((['gen', 'eva', 'sea'] as const).map((k) => {
    const mine = papers.filter((p) => p.pl === k)
    return [k, { since: Math.min(...mine.map((p) => p.y)), papers: mine.length }]
  })) as Record<'gen' | 'eva' | 'sea', { since: number; papers: number }>

  const now = new Date()   // build date: where the "today" line sits on the timeline

  return (
    <ResearchClient
      papers={papers} grants={grants} students={students}
      links={links} linkCounts={counts} citeUpdated={citeSource.updated}
      stats={stats}
      topics={map.topics} terms={map.terms} near={map.near} mapSize={map.size} mapFit={map.fit} topicDemos={topicDemos}
      years={[yearMin, yearMax]} today={now.getFullYear() + now.getMonth() / 12}
    />
  )
}
