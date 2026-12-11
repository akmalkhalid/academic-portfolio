'use client'

// Footer badge after "Masterclass": NEW for 30 days after release (6 Dec 2026), then nothing.
import { s } from '@/lib/style'
import { useMasterclassPhase } from '@/lib/launch'

export default function MasterclassBadge() {
  const phase = useMasterclassPhase()
  if (phase === 'out') return null
  return (
    <span style={s("font-family:'JetBrains Mono',monospace;font-size:11.5px;font-weight:600;letter-spacing:.06em;color:#7a5c14;background:rgba(201,162,74,.18);padding:2px 5px;border-radius:4px;vertical-align:1px")}>
      {phase === 'soon' ? '14 DEC' : 'NEW'}
    </span>
  )
}
