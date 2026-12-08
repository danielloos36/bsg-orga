import { useEffect, useState } from 'react'
import { supabase, save } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { fmtAgo, fmtDateTime } from '../lib/format'
import RichText, { findMentions } from './RichText'
import CommentEditor from './CommentEditor'
import Reactions from './Reactions'
import { Avatar } from './ui'
import { Edit, Tasks, Trash } from './Icons'

/**
 * Kommentare mit Formatierung, @Erwähnungen und Checklisten. Eigene Kommentare lassen sich bearbeiten.
 * table: 'task_comments' | 'event_comments', column: 'task_id' | 'event_id'
 * onMakeTask(kommentar): optional, zeigt „Aufgabe daraus machen“
 */
export default function CommentThread({ table, column, parentId, comments, reload, onMakeTask, placeholder = 'Kommentar schreiben…' }) {
  const { userId, members, memberName } = useAuth()
  const [editingId, setEditingId] = useState(null)
  const [reactions, setReactions] = useState(null) // null = (noch) keine Reaktionen verfügbar

  const sorted = [...comments].sort((a, b) => a.created_at.localeCompare(b.created_at))
  const reactionCol = table === 'task_comments' ? 'task_comment_id' : 'event_comment_id'
  const idsKey = sorted.map((c) => c.id).join(',')

  // Reaktionen zu allen Kommentaren laden (fehlt die Tabelle noch, bleibt die Funktion einfach aus)
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const ids = idsKey ? idsKey.split(',') : []
      if (!ids.length) return setReactions([])
      const { data, error } = await supabase.from('comment_reactions').select('id, user_id, emoji, created_at, ' + reactionCol).in(reactionCol, ids)
      if (!cancelled) setReactions(error ? null : data.sort((a, b) => a.created_at.localeCompare(b.created_at)))
    })()
    return () => { cancelled = true }
  }, [idsKey, reactionCol])

  async function toggleReaction(c, emoji) {
    const mine = reactions.find((r) => r[reactionCol] === c.id && r.user_id === userId && r.emoji === emoji)
    const before = reactions
    if (mine) {
      setReactions((list) => list.filter((r) => r !== mine))
      const { error } = await supabase.from('comment_reactions').delete().eq('id', mine.id)
      if (error) { setReactions(before); alert('Das hat leider nicht geklappt:\n' + error.message) }
    } else {
      const temp = { id: 'tmp-' + Date.now(), user_id: userId, emoji, created_at: new Date().toISOString(), [reactionCol]: c.id }
      setReactions((list) => [...list, temp])
      const { data, error } = await supabase.from('comment_reactions').insert({ [reactionCol]: c.id, emoji }).select('id, user_id, emoji, created_at, ' + reactionCol).single()
      if (error) { setReactions(before); alert('Das hat leider nicht geklappt:\n' + error.message) }
      else setReactions((list) => list.map((r) => (r === temp ? data : r)))
    }
  }

  async function create(text) {
    const ok = await save(supabase.from(table).insert({ [column]: parentId, body: text, mentions: findMentions(text, members) }))
    if (ok) reload()
    return ok
  }

  async function update(c, text) {
    if (text === c.body) {
      setEditingId(null)
      return true
    }
    const ok = await save(supabase.from(table)
      .update({ body: text, mentions: findMentions(text, members), edited_at: new Date().toISOString() })
      .eq('id', c.id))
    if (ok) {
      setEditingId(null)
      reload()
    }
    return ok
  }

  async function remove(c) {
    if (!confirm('Kommentar löschen?')) return
    if (await save(supabase.from(table).delete().eq('id', c.id))) reload()
  }

  async function toggle(c, line) {
    const { error } = await supabase.rpc('toggle_checklist', { p_table: table, p_id: c.id, p_line: line })
    if (error) alert('Das hat leider nicht geklappt:\n' + error.message)
    reload()
  }

  return (
    <>
      <div className="comments">
        {sorted.map((c) => (
          <div key={c.id} className={'comment' + (c.mentions?.includes(userId) ? ' comment-mentions-me' : '')}>
            <Avatar id={c.author_id} name={memberName(c.author_id)} size={30} />
            <div className="comment-body">
              <div className="comment-head">
                <strong>{memberName(c.author_id)}</strong>
                <span className="muted small">
                  {fmtAgo(c.created_at)}
                  {c.edited_at && <span title={'Bearbeitet ' + fmtDateTime(c.edited_at)}> · bearbeitet</span>}
                </span>
                {editingId !== c.id && (
                  <span className="comment-actions">
                    {onMakeTask && (
                      <button className="icon-btn tiny" onClick={() => onMakeTask(c)} aria-label="Aufgabe daraus machen" title="Aufgabe daraus machen">
                        <Tasks width={15} height={15} />
                      </button>
                    )}
                    {c.author_id === userId && (
                      <>
                        <button className="icon-btn tiny" onClick={() => setEditingId(c.id)} aria-label="Kommentar bearbeiten" title="Bearbeiten">
                          <Edit width={14} height={14} />
                        </button>
                        <button className="icon-btn tiny" onClick={() => remove(c)} aria-label="Kommentar löschen" title="Löschen">
                          <Trash width={14} height={14} />
                        </button>
                      </>
                    )}
                  </span>
                )}
              </div>
              {editingId === c.id ? (
                <CommentEditor initial={c.body} autoFocus submitLabel="Speichern" rows={Math.min(12, c.body.split('\n').length + 1)}
                  onSubmit={(text) => update(c, text)} onCancel={() => setEditingId(null)} />
              ) : (
                <RichText text={c.body} onToggle={(line) => toggle(c, line)} />
              )}
              {reactions && editingId !== c.id && (
                <Reactions reactions={reactions.filter((r) => r[reactionCol] === c.id)} onToggle={(emoji) => toggleReaction(c, emoji)} />
              )}
            </div>
          </div>
        ))}
      </div>

      <CommentEditor onSubmit={create} placeholder={placeholder} />
    </>
  )
}
