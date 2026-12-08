import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../lib/auth'

/** Schnell-Reaktionen zur Auswahl */
export const QUICK_EMOJIS = ['👍', '❤️', '😂', '🔥', '🙌', '👀', '✅', '🦐']

/** Kleines Smiley mit Plus (Reaktion hinzufügen) */
function AddReactionIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20.5 12.5a8.5 8.5 0 1 1-9-8.5" />
      <path d="M8.5 14.5s1.2 1.8 3.5 1.8 3.5-1.8 3.5-1.8M9 9.5h.01M15 9.5h.01M19 2v6M16 5h6" />
    </svg>
  )
}

/**
 * Reaktionen unter einem Kommentar.
 * reactions: [{ user_id, emoji }], onToggle(emoji): fügt eigene Reaktion hinzu oder entfernt sie
 */
export default function Reactions({ reactions, onToggle }) {
  const { userId, memberName } = useAuth()
  const [open, setOpen] = useState(false)
  const box = useRef(null)

  // Auswahl schließen bei Klick daneben oder Escape
  useEffect(() => {
    if (!open) return
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !box.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  // Gruppieren: Emoji → Personen, in der Reihenfolge der ersten Reaktion
  const groups = []
  for (const r of reactions) {
    let g = groups.find((x) => x.emoji === r.emoji)
    if (!g) groups.push((g = { emoji: r.emoji, users: [] }))
    g.users.push(r.user_id)
  }

  const pick = (emoji) => {
    setOpen(false)
    onToggle(emoji)
  }

  return (
    <div className="reactions">
      {groups.map((g) => {
        const mine = g.users.includes(userId)
        const names = g.users.map((u) => (u === userId ? 'Du' : memberName(u))).join(', ')
        return (
          <button key={g.emoji} type="button" className={'reaction' + (mine ? ' mine' : '')} onClick={() => onToggle(g.emoji)}
            title={names} aria-label={`${g.emoji} ${g.users.length}: ${names}${mine ? ' (antippen zum Entfernen)' : ''}`} aria-pressed={mine}>
            <span className="reaction-emoji">{g.emoji}</span> {g.users.length}
          </button>
        )
      })}
      <span className="reaction-add" ref={box}>
        <button type="button" className="reaction reaction-plus" onClick={() => setOpen((o) => !o)} aria-label="Reagieren" title="Reagieren" aria-expanded={open}>
          <AddReactionIcon />
        </button>
        {open && (
          <span className="reaction-picker" role="menu">
            {QUICK_EMOJIS.map((e) => {
              const mine = reactions.some((r) => r.emoji === e && r.user_id === userId)
              return (
                <button key={e} type="button" role="menuitem" className={mine ? 'mine' : ''} onClick={() => pick(e)} aria-label={`Mit ${e} reagieren`}>{e}</button>
              )
            })}
          </span>
        )}
      </span>
    </div>
  )
}
