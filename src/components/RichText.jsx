import { Fragment } from 'react'
import { useAuth } from '../lib/auth'

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const CHECK_RE = /^(\s*)[-*] \[( |x|X)\] ?(.*)$/
const BULLET_RE = /^(\s*)[-*•] (.*)$/

/** Regex, die @Name für alle Bandmitglieder findet (längste Namen zuerst). */
function mentionRegex(members) {
  const names = members.map((m) => m.name).filter(Boolean).sort((a, b) => b.length - a.length)
  if (!names.length) return null
  return new RegExp(`@(${names.map(escapeRe).join('|')})(?![\\p{L}\\d])`, 'gu')
}

/** IDs aller Mitglieder, die im Text mit @Name erwähnt werden. */
export function findMentions(text, members) {
  const re = mentionRegex(members)
  if (!re) return []
  const ids = new Set()
  for (const m of text.matchAll(re)) {
    const member = members.find((x) => x.name === m[1])
    if (member) ids.add(member.id)
  }
  return [...ids]
}

/** Eine Zeile: Links klickbar, @Erwähnungen hervorgehoben */
function Inline({ text, re, userId, members }) {
  const parts = []
  const tokenRe = re
    ? new RegExp(`(https?:\\/\\/[^\\s]+)|${re.source}`, 'gu')
    : /(https?:\/\/[^\s]+)/gu
  let last = 0
  for (const m of text.matchAll(tokenRe)) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    if (m[1]) {
      parts.push(<a key={m.index} href={m[1]} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>{m[1]}</a>)
    } else {
      const me = members.find((x) => x.name === m[2])?.id === userId
      parts.push(<span key={m.index} className={'mention' + (me ? ' mention-me' : '')}>@{m[2]}</span>)
    }
    last = m.index + m[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

/**
 * Text mit Links, @Erwähnungen, Aufzählungen und Checklisten („- [ ] …“).
 * onToggle(zeilenIndex) wird beim Antippen eines Kästchens aufgerufen.
 */
export default function RichText({ text, onToggle }) {
  const { members, userId } = useAuth()
  if (!text) return null
  const re = mentionRegex(members)
  const lines = text.split('\n')
  const out = []
  let block = []
  const flush = (key) => {
    if (block.length) out.push(<span key={'t' + key} className="prewrap rt-text">{block.map((l, i) => <Fragment key={i}>{i > 0 && '\n'}<Inline text={l} re={re} userId={userId} members={members} /></Fragment>)}</span>)
    block = []
  }
  lines.forEach((line, i) => {
    const c = line.match(CHECK_RE)
    const b = !c && line.match(BULLET_RE)
    if (c) {
      flush(i)
      const done = c[2] !== ' '
      out.push(
        <label key={i} className={'rt-check' + (done ? ' done' : '')} onClick={(e) => e.stopPropagation()}>
          <input type="checkbox" checked={done} disabled={!onToggle} onChange={() => onToggle?.(i)} />
          <span><Inline text={c[3]} re={re} userId={userId} members={members} /></span>
        </label>,
      )
    } else if (b) {
      flush(i)
      out.push(<div key={i} className="rt-bullet"><span>•</span><span><Inline text={b[2]} re={re} userId={userId} members={members} /></span></div>)
    } else {
      block.push(line)
    }
  })
  flush('end')
  return <div className="rich-text">{out}</div>
}
