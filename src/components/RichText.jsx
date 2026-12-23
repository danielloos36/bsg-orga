import { useAuth } from '../lib/auth'

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const CHECK_RE = /^(\s*)[-*] \[( |x|X)\] ?(.*)$/
const BULLET_RE = /^(\s*)[-*•] (.*)$/
const INDENT_RE = /^(\s*)(.*)$/
const URL_RE = /https?:\/\/[^\s]+/y

/**
 * Formatierung im Text (wie in WhatsApp/Markdown):
 * **fett**, *kursiv*, __unterstrichen__, ~~durchgestrichen~~
 */
const MARKS = [
  ['**', 'strong'],
  ['__', 'u'],
  ['~~', 's'],
  ['*', 'em'],
]

/** Einrückungstiefe aus führenden Leerzeichen (2 Leerzeichen bzw. 1 Tab = 1 Stufe) */
const levelOf = (spaces) => Math.min(6, Math.floor(spaces.replace(/\t/g, '  ').length / 2))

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

/** Hakt in einem Text den Checklisten-Punkt in Zeile `line` ab bzw. wieder an (für Beschreibungen). */
export function toggleChecklistLine(text, line) {
  const lines = text.split('\n')
  const l = lines[line] ?? ''
  if (/^\s*[-*] \[ \]/.test(l)) lines[line] = l.replace('[ ]', '[x]')
  else if (/^\s*[-*] \[[xX]\]/.test(l)) lines[line] = l.replace(/\[[xX]\]/, '[ ]')
  return lines.join('\n')
}

/** Schließendes Zeichen finden: davor kein Leerzeichen, bei * nicht Teil von ** */
function findClose(text, mark, from) {
  let i = text.indexOf(mark, from)
  while (i !== -1) {
    const okBefore = !/\s/.test(text[i - 1])
    const okSingle = mark !== '*' || (text[i + 1] !== '*' && text[i - 1] !== '*')
    if (i > from && okBefore && okSingle) return i
    i = text.indexOf(mark, i + 1)
  }
  return -1
}

/** Zerlegt eine Zeile in Formatierung, Links und Text (rekursiv für verschachtelte Formatierung) */
function parseInline(text, ctx, keyPrefix = '') {
  const out = []
  let buf = ''
  let i = 0
  const flush = () => {
    if (buf) out.push(...mentions(buf, ctx, keyPrefix + out.length))
    buf = ''
  }
  while (i < text.length) {
    URL_RE.lastIndex = i
    const url = URL_RE.exec(text)
    if (url && (i === 0 || /[\s(]/.test(text[i - 1]))) {
      flush()
      out.push(<a key={keyPrefix + 'a' + i} href={url[0]} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>{url[0]}</a>)
      i += url[0].length
      continue
    }
    let matched = false
    for (const [mark, Tag] of MARKS) {
      if (!text.startsWith(mark, i) || /\s/.test(text[i + mark.length] ?? ' ')) continue
      if (mark === '*' && text[i + 1] === '*') continue
      const close = findClose(text, mark, i + mark.length)
      if (close === -1) continue
      flush()
      out.push(<Tag key={keyPrefix + 'f' + i}>{parseInline(text.slice(i + mark.length, close), ctx, keyPrefix + i + '-')}</Tag>)
      i = close + mark.length
      matched = true
      break
    }
    if (!matched) {
      buf += text[i]
      i++
    }
  }
  flush()
  return out
}

/** @Erwähnungen in einfachem Text hervorheben */
function mentions(text, { re, userId, members }, key) {
  if (!re) return [text]
  const parts = []
  let last = 0
  for (const m of text.matchAll(new RegExp(re.source, 'gu'))) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    const me = members.find((x) => x.name === m[1])?.id === userId
    parts.push(<span key={key + 'm' + m.index} className={'mention' + (me ? ' mention-me' : '')}>@{m[1]}</span>)
    last = m.index + m[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

/**
 * Text mit Formatierung, Links, @Erwähnungen, Aufzählungen, Einrückungen und Checklisten („- [ ] …“).
 * onToggle(zeilenIndex) wird beim Antippen eines Kästchens aufgerufen.
 */
export default function RichText({ text, onToggle }) {
  const { members, userId } = useAuth()
  if (!text) return null
  const ctx = { re: mentionRegex(members), userId, members }
  const indent = (spaces) => {
    const l = levelOf(spaces)
    return l ? { paddingLeft: `${l * 1.4}em` } : undefined
  }

  return (
    <div className="rich-text">
      {text.split('\n').map((line, i) => {
        const c = line.match(CHECK_RE)
        if (c) {
          const done = c[2] !== ' '
          return (
            <label key={i} className={'rt-check' + (done ? ' done' : '')} style={indent(c[1])} onClick={(e) => e.stopPropagation()}>
              <input type="checkbox" checked={done} disabled={!onToggle} onChange={() => onToggle?.(i)} />
              <span>{parseInline(c[3], ctx)}</span>
            </label>
          )
        }
        const b = line.match(BULLET_RE)
        if (b) {
          return (
            <div key={i} className={'rt-bullet' + (levelOf(b[1]) ? ' rt-sub' : '')} style={indent(b[1])}>
              <span className="rt-dot" aria-hidden="true" />
              <span>{parseInline(b[2], ctx)}</span>
            </div>
          )
        }
        const [, spaces, rest] = line.match(INDENT_RE)
        if (!rest) return <div key={i} className="rt-empty" />
        return <div key={i} className="rt-line" style={indent(spaces)}>{parseInline(rest, ctx)}</div>
      })}
    </div>
  )
}
