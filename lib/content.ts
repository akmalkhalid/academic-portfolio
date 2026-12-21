// This module reads from disk and must only run on the server.
// Importing it from a client component will throw a clear error at build time.
import 'server-only'
import fs from 'fs'
import path from 'path'
import matter from 'gray-matter'
import yaml from 'js-yaml'

const CONTENT_DIR = path.join(process.cwd(), 'content')

// ---- Site config & tags ---------------------------------------------------

export type SiteConfig = {
  authorName: string; authorShortName: string; jobTitle: string
  affiliation: string; email: string; office: string; phone: string
  siteUrl: string
  social: { scholar?: string; orcid?: string; linkedin?: string; github?: string; researchgate?: string }
  heroHeadline: string; heroSubheadline: string
  // Optional headline metrics shown on the home page. All optional — the page
  // falls back to computed counts when these are absent.
  metrics?: { citations?: number; hIndex?: number; i10Index?: number }
  // Auto-updated (build time) from metrics.auto.json — e.g. a live Scopus figure.
  autoMetrics?: { citations: number | null; hIndex: number | null; source: string | null; updated: string | null }
}

export type Tag = { id: string; name: string; color: string; description?: string }

let _config: SiteConfig | null = null
let _tags: Tag[] | null = null

export function getSiteConfig(): SiteConfig {
  if (_config) return _config
  const raw = fs.readFileSync(path.join(CONTENT_DIR, 'site.yml'), 'utf-8')
  const cfg = yaml.load(raw) as SiteConfig
  try {
    const auto = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, 'metrics.auto.json'), 'utf-8'))
    cfg.autoMetrics = { citations: auto.citations ?? null, hIndex: auto.hIndex ?? null, source: auto.source ?? null, updated: auto.updated ?? null }
  } catch { /* no auto metrics yet — fine */ }
  _config = cfg
  return _config
}

export function getTags(): Tag[] {
  if (_tags) return _tags
  const raw = fs.readFileSync(path.join(CONTENT_DIR, 'tags.yml'), 'utf-8')
  _tags = yaml.load(raw) as Tag[]
  return _tags
}

export function tagById(id: string): Tag | undefined {
  return getTags().find((t) => t.id === id)
}

export function expandTags(ids?: string[]): Tag[] {
  if (!ids) return []
  return ids.map((id) => tagById(id)).filter(Boolean) as Tag[]
}

// ---- Markdown loader ------------------------------------------------------

function readMarkdownDir<T>(subdir: string): (T & { _slug: string; _body: string })[] {
  const dir = path.join(CONTENT_DIR, subdir)
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((filename) => {
      const raw = fs.readFileSync(path.join(dir, filename), 'utf-8')
      const { data, content } = matter(raw)
      return { ...(data as T), _slug: filename.replace(/\.md$/, ''), _body: content.trim() }
    })
}

// ---- Publications ---------------------------------------------------------

export type Publication = {
  title: string; authors: string; year: number
  venue: string; venueShort?: string; category: string
  quartile?: string; volume?: string; issue?: string; pages?: string
  // jcr: the journal's best JIF quartile in the JCR edition of the paper's own year ("Q1".."Q4" or "NA").
  // This is what the site shows. `quartile` above is the older Scopus-style value, kept for reference.
  jcr?: string
  doi?: string; externalLink?: string; pdfUrl?: string
  indexing?: string[]; topicTags?: string[]
  isFirstAuthor?: boolean; isCorrespondingAuthor?: boolean
  citationCount?: number; featured?: boolean; demo?: string
  _slug: string; _body: string
}

// Guard against a record being imported twice under two filenames — it happened
// once (the same IEEE Access paper as both 2025-Omar2025 and 2025-Bashaddadh2025,
// differing only in author formatting) and silently inflated every publication
// count on the site.
//
// The test is deliberately strict: same DOI AND same title AND same year. DOI
// alone is NOT safe here — this corpus has already contained a record carrying a
// DOI copy-pasted from a different paper, and a DOI-only rule would have silently
// dropped a real publication from the count. Double-counting is bad; quietly
// losing a paper from a promotion file is worse.
function dropDuplicates(pubs: Publication[]): Publication[] {
  const seen = new Set<string>()
  const out: Publication[] = []
  for (const p of pubs) {
    const doi = (p.doi || '').toLowerCase().replace(/[^a-z0-9]/g, '')
    const title = (p.title || '').toLowerCase().replace(/[^a-z0-9]/g, '')
    if (!doi || doi === 'na' || !title) { out.push(p); continue }
    const key = `${doi}::${title}::${p.year}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(p)
  }
  return out
}

export function getAllPublications(): Publication[] {
  return dropDuplicates(readMarkdownDir<Publication>('publications')).sort((a, b) => b.year - a.year)
}

export function getRecentPublications(limit = 3): Publication[] {
  return getAllPublications().slice(0, limit)
}

// ---- Projects -------------------------------------------------------------

export type Project = {
  title: string; shortDescription: string
  fundingAgency: string; grantCode?: string; amountMyr?: number
  role: string; startDate: string; endDate: string
  status: 'Active' | 'Completed' | 'Pending'
  researchTags?: string[]; teamMembers?: string[]
  externalLink?: string; featured?: boolean
  _slug: string; _body: string
}

export function getAllProjects(): Project[] {
  return readMarkdownDir<Project>('projects').sort(
    (a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime()
  )
}

export function getActiveProjects(): Project[] {
  return getAllProjects().filter((p) => p.status === 'Active')
}

// ---- Courses --------------------------------------------------------------

export type Course = {
  courseCode: string; courseTitle: string; level: string; program?: string
  semestersTaught?: string[]; isCurrentlyTeaching?: boolean
  syllabusLink?: string; topicTags?: string[]
  labs?: { title: string; href: string; blurb?: string; emoji?: string }[]
  _slug: string; _body: string
}

export function getCourses(): Course[] {
  return readMarkdownDir<Course>('courses').sort((a, b) =>
    a.courseCode.localeCompare(b.courseCode)
  )
}

// ---- Students -------------------------------------------------------------

export type Student = {
  studentName: string; thesisTitle: string
  degree: string; status: 'Ongoing' | 'Graduated' | 'Withdrawn'
  startYear: number; completionYear?: number
  role: string; researchTags?: string[]
  currentPosition?: string; studentLink?: string
  showPublicly: boolean
}

export function getStudents(): Student[] {
  const raw = fs.readFileSync(path.join(CONTENT_DIR, 'students/students.yml'), 'utf-8')
  const students = yaml.load(raw) as Student[]
  return students.filter((s) => s.showPublicly)
}

// ---- Research topics (the AI-proposed list behind the topic map on /research) ----
export type ResearchTopic = { id: string; short: string; name: string; summary: string; seeds: string[] }
export function getResearchTopics(): ResearchTopic[] {
  const raw = fs.readFileSync(path.join(CONTENT_DIR, 'research-topics.yml'), 'utf-8')
  return yaml.load(raw) as ResearchTopic[]
}

// ---- Research links (which grants, students and demos go with which topic) ----
export type ResearchLinks = {
  grants: { match: string; topics: string[] }[]
  students: { match: string; topics: string[] }[]
  demos: Record<string, { href: string; label: string }>
}
export function getResearchLinks(): ResearchLinks {
  const raw = fs.readFileSync(path.join(CONTENT_DIR, 'research-links.yml'), 'utf-8')
  return yaml.load(raw) as ResearchLinks
}

// ---- Research slots -------------------------------------------------------

export type ResearchSlot = {
  slotTitle: string; degreeLevel: 'PhD' | 'MSc'
  fundingStatus: string; researchArea: string[]
  applicationDeadline?: string; isOpen: boolean
  description: string; requirements?: string
}

export function getOpenResearchSlots(): ResearchSlot[] {
  const raw = fs.readFileSync(path.join(CONTENT_DIR, 'research-slots/slots.yml'), 'utf-8')
  const slots = yaml.load(raw) as ResearchSlot[]
  return slots.filter((s) => s.isOpen)
}

export function getAllResearchSlots(): ResearchSlot[] {
  const raw = fs.readFileSync(path.join(CONTENT_DIR, 'research-slots/slots.yml'), 'utf-8')
  return yaml.load(raw) as ResearchSlot[]
}

// ---- Toolkit (/toolkit) ---------------------------------------------------
// Tools I recommend in talks and workshops, grouped by research workflow stage.
// Source of truth: content/toolkit.yml (see the notes at the top of that file).

export type ToolkitTool = {
  name: string
  url: string
  /** Tracked partner link. Used only when non-empty and the section allows it. */
  partnerLink?: string
  price: 'Free' | 'Free tier' | 'Open source' | 'Paid' | 'Institutional' | 'Coming soon'
  why: string
  /** Built by me (on this site, or my own book in a store). */
  own?: boolean
  /** Button label override, e.g. "Get it on Kindle". */
  cta?: string
  /** A second place to get it, shown under the description. */
  alsoAt?: { label: string; href: string }
  usedIn?: string[]
}

export type ToolkitSection = {
  id: string
  title: string
  lede?: string
  noPartnerLinks?: boolean
  tools: ToolkitTool[]
}

export type Toolkit = {
  sessions: Record<string, { title: string; href: string }>
  sections: ToolkitSection[]
}

let _toolkit: Toolkit | null = null

// ---- Creator page (content/creations.yml) -----------------------------------

export type CreationKind = { id: string; title: string; lede?: string }
export type Creation = {
  id: string; kind: string; title: string; tagline: string; blurb: string; href: string
  cover?: string; emoji?: string; topics?: string[]; facts?: string[]
  course?: { label: string; href: string }; cta?: string
}
export type Creations = { kinds: CreationKind[]; items: Creation[] }

let _creations: Creations | null = null

export function getCreations(): Creations {
  if (_creations) return _creations
  const raw = fs.readFileSync(path.join(CONTENT_DIR, 'creations.yml'), 'utf-8')
  const data = yaml.load(raw) as Creations
  // Fail the build on a typo rather than silently dropping a card.
  const kinds = new Set(data.kinds.map((k) => k.id))
  const ids = new Set<string>()
  for (const c of data.items) {
    if (!kinds.has(c.kind)) throw new Error(`creations.yml: unknown kind "${c.kind}" on ${c.title}`)
    if (ids.has(c.id)) throw new Error(`creations.yml: duplicate id "${c.id}"`)
    ids.add(c.id)
    for (const f of ['title', 'tagline', 'blurb', 'href'] as const) {
      if (!c[f]) throw new Error(`creations.yml: ${c.id} is missing ${f}`)
    }
  }
  _creations = data
  return _creations
}

export function getToolkit(): Toolkit {
  if (_toolkit) return _toolkit
  const raw = fs.readFileSync(path.join(CONTENT_DIR, 'toolkit.yml'), 'utf-8')
  const data = yaml.load(raw) as Toolkit
  // Fail the build on a typo in usedIn rather than silently dropping a link.
  for (const sec of data.sections) {
    for (const t of sec.tools) {
      for (const k of t.usedIn || []) {
        if (!data.sessions[k]) throw new Error(`toolkit.yml: unknown session "${k}" on ${t.name}`)
      }
      // Partner links are switched off for the whole section when required.
      if (sec.noPartnerLinks) t.partnerLink = ''
    }
  }
  _toolkit = data
  return _toolkit
}
