import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase, unwrap } from '../lib/supabase'
import { useQuery } from '../lib/hooks'
import { fmtMonth, groupBy, startOfToday, todayKey } from '../lib/format'
import EventItem from '../components/EventItem'
import EventForm from '../components/EventForm'
import MonthView from '../components/MonthView'
import { Empty, ErrorBox, Loading, PageHeader, Segmented } from '../components/ui'
import { Plus } from '../components/Icons'

export default function Events() {
  const [params, setParams] = useSearchParams()
  const view = params.get('ansicht') ?? 'liste'
  const setView = (v) => setParams((p) => { p.set('ansicht', v); return p }, { replace: true })
  const [showPast, setShowPast] = useState(false)
  const [selected, setSelected] = useState(todayKey())
  const [creating, setCreating] = useState(false)

  const { data: events, error, reload } = useQuery(async () =>
    unwrap(await supabase.from('events').select('*, event_responses(user_id, status)').order('starts_at')))

  const cutoff = startOfToday().getTime()
  const isPast = (e) => new Date(e.ends_at ?? e.starts_at).getTime() < cutoff
  const visible = (events ?? []).filter((e) => (showPast ? isPast(e) : !isPast(e)))
  if (showPast) visible.reverse()
  const months = groupBy(visible, (e) => fmtMonth(e.starts_at))

  return (
    <div className="stack">
      <PageHeader
        title="Termine"
        action={<button className="btn btn-primary" onClick={() => setCreating(true)}><Plus width={18} height={18} /> Neu</button>}
      />

      <div className="filters">
        <Segmented value={view} onChange={setView} options={[['liste', 'Liste'], ['monat', 'Monat']]} />
        {view === 'liste' && (
          <Segmented value={showPast ? 'past' : 'next'} onChange={(v) => setShowPast(v === 'past')}
            options={[['next', 'Kommende'], ['past', 'Vergangene']]} />
        )}
      </div>

      {error && <ErrorBox error={error} />}
      {!events && !error && <Loading />}

      {events && view === 'monat' && <MonthView events={events} selected={selected} onSelect={setSelected} />}

      {events && view === 'liste' && (
        visible.length === 0
          ? <Empty>{showPast ? 'Noch keine vergangenen Termine.' : 'Keine anstehenden Termine. Zeit, einen Gig klarzumachen!'}</Empty>
          : [...months].map(([month, list]) => (
            <section key={month}>
              <h2 className="month-heading">{month}</h2>
              <div className="list">{list.map((e) => <EventItem key={e.id} event={e} />)}</div>
            </section>
          ))
      )}

      {creating && (
        <EventForm defaultDate={view === 'monat' ? selected : ''} onClose={() => setCreating(false)} onSaved={reload} />
      )}
    </div>
  )
}
