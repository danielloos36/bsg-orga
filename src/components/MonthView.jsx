import { useState } from 'react'
import { dayKey, fmtMonth, groupBy, parseDay, todayKey } from '../lib/format'
import EventItem from './EventItem'
import { Empty } from './ui'
import { Left, Right } from './Icons'

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']

export default function MonthView({ events, selected, onSelect }) {
  const [cursor, setCursor] = useState(() => {
    const d = selected ? parseDay(selected) : new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })

  const offset = (cursor.getDay() + 6) % 7 // Montag = 0
  const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate()
  const cells = Math.ceil((offset + daysInMonth) / 7) * 7
  const days = Array.from({ length: cells }, (_, i) => new Date(cursor.getFullYear(), cursor.getMonth(), i - offset + 1))
  const byDay = groupBy(events, (e) => dayKey(new Date(e.starts_at)))
  const today = todayKey()
  const shift = (n) => setCursor((c) => new Date(c.getFullYear(), c.getMonth() + n, 1))
  const selectedEvents = byDay.get(selected) ?? []

  return (
    <div>
      <div className="month-head">
        <button className="icon-btn" onClick={() => shift(-1)} aria-label="Vorheriger Monat"><Left /></button>
        <button className="month-title" onClick={() => { const d = new Date(); setCursor(new Date(d.getFullYear(), d.getMonth(), 1)); onSelect(today) }}>
          {fmtMonth(cursor)}
        </button>
        <button className="icon-btn" onClick={() => shift(1)} aria-label="Nächster Monat"><Right /></button>
      </div>
      <div className="month-grid">
        {WEEKDAYS.map((w) => <div key={w} className="month-dow">{w}</div>)}
        {days.map((d) => {
          const k = dayKey(d)
          const evs = byDay.get(k) ?? []
          const cls = ['month-day',
            d.getMonth() !== cursor.getMonth() && 'other',
            k === today && 'today',
            k === selected && 'selected'].filter(Boolean).join(' ')
          return (
            <button key={k} className={cls} onClick={() => onSelect(k)}>
              <span className="month-num">{d.getDate()}</span>
              <span className="month-dots">
                {evs.slice(0, 3).map((e) => <span key={e.id} className={`dot type-${e.type}`} />)}
              </span>
              <span className="month-labels">
                {evs.slice(0, 2).map((e) => <span key={e.id} className={`month-label type-${e.type}`}>{e.title}</span>)}
              </span>
            </button>
          )
        })}
      </div>
      <div className="list mt">
        {selectedEvents.length === 0
          ? <Empty>Keine Termine an diesem Tag.</Empty>
          : selectedEvents.map((e) => <EventItem key={e.id} event={e} />)}
      </div>
    </div>
  )
}
