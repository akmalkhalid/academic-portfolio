'use client'

// Prompt Culinary Masterclass launch, in one place for the React pages.
// The site is a static export, so the phase is worked out in the visitor's browser, not at build time:
// the home tile and footer badge change over on their own at the launch moment, with no rebuild.
// The standalone pages carry the same moment: public/masterclass/index.html (<meta name="launch">),
// public/cookbook/index.html and public/assistant/widget.js (MASTERCLASS_LAUNCH). Change all four together.

import { useEffect, useState } from 'react'

export const MASTERCLASS_LAUNCH = '2026-12-14T00:00:00+08:00'
const NEW_FOR_DAYS = 30

// soon: before launch · new: first 30 days on sale · out: on sale, no badge
export type LaunchPhase = 'soon' | 'new' | 'out'

export function masterclassPhase(now = Date.now()): LaunchPhase {
  const at = Date.parse(MASTERCLASS_LAUNCH)
  if (now < at) return 'soon'
  return now < at + NEW_FOR_DAYS * 864e5 ? 'new' : 'out'
}

// Server render and first paint use 'soon' (matches the static HTML), then the browser corrects it.
// If the page is left open across the launch moment, it flips without a reload.
export function useMasterclassPhase(): LaunchPhase {
  const [phase, setPhase] = useState<LaunchPhase>('soon')
  useEffect(() => {
    const p = masterclassPhase()
    setPhase(p)
    if (p !== 'soon') return
    const ms = Date.parse(MASTERCLASS_LAUNCH) - Date.now()
    if (ms > 2 ** 31 - 1) return
    const t = setTimeout(() => setPhase(masterclassPhase()), ms + 500)
    return () => clearTimeout(t)
  }, [])
  return phase
}
