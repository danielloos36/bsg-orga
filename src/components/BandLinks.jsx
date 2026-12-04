import { useState } from 'react'
import { BAND_LINKS } from '../lib/links'
import { Bag, Globe, Instagram } from './Icons'

const ITEMS = [
  { key: 'website', label: 'Website', icon: Globe },
  { key: 'shop', label: 'Shop', icon: Bag },
  { key: 'instagram', label: 'Instagram', icon: Instagram },
]

function Item({ item, className }) {
  const href = BAND_LINKS[item.key]
  const I = item.icon
  if (!href) {
    return <span className={className + ' is-soon'} title="Kommt bald"><I width={18} height={18} /> {item.label} <small>bald</small></span>
  }
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className}>
      <I width={18} height={18} /> {item.label}
    </a>
  )
}

/** Dezente Links zu Website, Shop und Instagram: in der Sidebar als Zeile, am Handy als Menü hinter einem Icon */
export default function BandLinks({ variant = 'sidebar' }) {
  const [open, setOpen] = useState(false)

  if (variant === 'sidebar') {
    return <div className="band-links">{ITEMS.map((it) => <Item key={it.key} item={it} className="band-link" />)}</div>
  }

  return (
    <div className="band-links-menu">
      <button className="icon-btn" onClick={() => setOpen((o) => !o)} aria-label="Band-Links" aria-expanded={open}>
        <Globe />
      </button>
      {open && (
        <>
          <div className="bell-backdrop" onClick={() => setOpen(false)} />
          <div className="links-panel" onClick={() => setOpen(false)}>
            {ITEMS.map((it) => <Item key={it.key} item={it} className="links-item" />)}
          </div>
        </>
      )}
    </div>
  )
}
