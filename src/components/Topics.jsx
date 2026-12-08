import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { supabase, save } from '../lib/supabase'
import { TOPIC_COLORS } from '../lib/topics'
import { Modal } from './ui'
import { Plus, Trash } from './Icons'

/** Kleines farbiges Etikett für ein Thema */
export function TopicBadge({ topic }) {
  if (!topic) return null
  return <span className={'topic-badge topic-' + topic.color}>{topic.name}</span>
}

/** Neues Thema anlegen. Gibt das neue Thema zurück oder null. */
async function createTopic(name, position) {
  return save(supabase.from('topics').insert({ name: name.trim(), position }).select().single())
}

/**
 * Auswahl der Themen einer Aufgabe (mehrere möglich), inkl. „+ Neues Thema“.
 * onCreated(thema) wird nach dem Anlegen aufgerufen, damit die Liste neu laden kann.
 */
export function TopicPicker({ topics, value, onChange, onCreated }) {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')

  const toggle = (t) => onChange(value.includes(t.id) ? value.filter((id) => id !== t.id) : [...value, t.id], t)

  async function add() {
    if (!name.trim()) return setAdding(false)
    const t = await createTopic(name, topics.length + 1)
    if (!t) return
    setName('')
    setAdding(false)
    onCreated?.(t)
    onChange([...value, t.id], t)
  }

  return (
    <div className="chip-row topic-picker">
      {topics.map((t) => (
        <button type="button" key={t.id} className={'chip topic-chip topic-' + t.color + (value.includes(t.id) ? ' active' : '')}
          onClick={() => toggle(t)} aria-pressed={value.includes(t.id)}>
          {t.name}
        </button>
      ))}
      {adding ? (
        <span className="topic-add">
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="Name des Themas"
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); add() }
              if (e.key === 'Escape') { e.preventDefault(); setAdding(false) }
            }} />
          <button type="button" className="btn btn-small btn-primary" onClick={add}>OK</button>
        </span>
      ) : (
        <button type="button" className="chip chip-add" onClick={() => setAdding(true)}><Plus width={14} height={14} /> Neues Thema</button>
      )}
    </div>
  )
}

/** Themen verwalten: umbenennen, Farbe, automatisch zuständige Person, löschen */
export function TopicManager({ topics, onClose, onChanged }) {
  const { members } = useAuth()
  const [name, setName] = useState('')

  async function patch(t, changes) {
    if (await save(supabase.from('topics').update(changes).eq('id', t.id))) onChanged()
  }

  async function rename(t, value) {
    const v = value.trim()
    if (!v || v === t.name) return
    await patch(t, { name: v })
  }

  async function remove(t) {
    if (!confirm(`Thema „${t.name}“ löschen? Die Aufgaben bleiben erhalten, sie verlieren nur dieses Thema.`)) return
    if (await save(supabase.from('topics').delete().eq('id', t.id))) onChanged()
  }

  async function add(e) {
    e.preventDefault()
    if (!name.trim()) return
    if (await createTopic(name, topics.length + 1)) {
      setName('')
      onChanged()
    }
  }

  return (
    <Modal title="Themen verwalten" onClose={onClose}>
      <p className="muted small">
        Themen bündeln Aufgaben, z.B. Bereiche wie Booking oder Projekte wie eine Session.
        Ist eine Person eingetragen, wird sie automatisch zuständig, wenn man das Thema bei einer neuen Aufgabe auswählt.
      </p>
      <div className="topic-list">
        {topics.map((t) => (
          <div key={t.id} className="topic-row">
            <input defaultValue={t.name} aria-label="Name" onBlur={(e) => rename(t, e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />
            <select value={t.color} aria-label="Farbe" className={'topic-color topic-' + t.color} onChange={(e) => patch(t, { color: e.target.value })}>
              {Object.entries(TOPIC_COLORS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <select value={t.default_assignee_id ?? ''} aria-label="Automatisch zuständig" onChange={(e) => patch(t, { default_assignee_id: e.target.value || null })}>
              <option value="">Niemand automatisch</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <button className="icon-btn danger" onClick={() => remove(t)} aria-label={`${t.name} löschen`}><Trash width={16} height={16} /></button>
          </div>
        ))}
      </div>
      <form onSubmit={add} className="topic-new">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Neues Thema, z.B. Session April" />
        <button className="btn btn-primary btn-small" disabled={!name.trim()}><Plus width={16} height={16} /> Hinzufügen</button>
      </form>
    </Modal>
  )
}
