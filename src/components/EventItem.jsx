import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { EVENT_TYPES, PRIORITY, eventTime, fmtDow, fmtMon } from '../lib/format'
import { MapPin } from './Icons'

export default function EventItem({ event: e }) {
  const { userId } = useAuth()
  const responses = e.event_responses ?? []
  const count = (s) => responses.filter((r) => r.status === s).length
  const mine = responses.find((r) => r.user_id === userId)?.status
  const start = new Date(e.starts_at)
  // Dringlichkeit nur hervorheben, solange der Termin noch bevorsteht
  const prio = e.priority && e.priority !== 'normal' && e.type !== 'deadline' && start > new Date() ? e.priority : null

  return (
    <Link to={`/termine/${e.id}`} className={'item event-item' + (prio && !mine ? ` prio-${prio}` : '')}>
      <div className={`date-block type-${e.type}`}>
        <span className="dow">{fmtDow(start)}</span>
        <span className="day">{start.getDate()}</span>
        <span className="mon">{fmtMon(start)}</span>
      </div>
      <div className="item-body">
        <div className="item-title">{e.title}</div>
        <div className="item-meta">
          <span className={`badge type-${e.type}`}>{EVENT_TYPES[e.type]}</span>
          {prio && <span className={`badge prio-${prio}`}>{PRIORITY[prio].short}</span>}
          <span>{eventTime(e)}</span>
          {e.location && <span className="meta-icon"><MapPin width={14} height={14} /> {e.location}</span>}
        </div>
        {e.type !== 'deadline' && (
          <div className="rsvp-summary">
            <span className="rsvp-yes">✓ {count('yes')}</span>
            <span className="rsvp-maybe">? {count('maybe')}</span>
            <span className="rsvp-no">✗ {count('no')}</span>
            {mine
              ? <span className={`badge rsvp-${mine}`}>Du: {{ yes: 'dabei', maybe: 'vielleicht', no: 'nicht dabei' }[mine]}</span>
              : <span className="badge badge-warn">Antwort fehlt</span>}
          </div>
        )}
      </div>
    </Link>
  )
}
