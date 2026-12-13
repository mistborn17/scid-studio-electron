import { useState } from 'react'

/** A collapsible sidebar section, like VS Code's. */
export function Section({ title, children, collapsed, extra }: { title: string; children: React.ReactNode; collapsed?: boolean; extra?: React.ReactNode }) {
  const [open, setOpen] = useState(!collapsed)
  return (
    <div className="section">
      <div className="section-head" onClick={() => setOpen(!open)}><span className={'chev' + (open ? ' open' : '')}>›</span>{title}{extra && <span className="grow" />}{extra}</div>
      {open && <div className="section-body">{children}</div>}
    </div>
  )
}
