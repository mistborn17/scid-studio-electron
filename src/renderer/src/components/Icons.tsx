const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

export const Icon = {
  databases: () => (
    <svg width="24" height="24" viewBox="0 0 24 24" {...P}><ellipse cx="12" cy="5.5" rx="7" ry="2.5" /><path d="M5 5.5v13c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-13" /><path d="M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" /></svg>
  ),
  tree: () => (
    <svg width="24" height="24" viewBox="0 0 24 24" {...P}><circle cx="12" cy="4.5" r="2" /><circle cx="5.5" cy="19.5" r="2" /><circle cx="12" cy="19.5" r="2" /><circle cx="18.5" cy="19.5" r="2" /><path d="M12 6.5v11M12 11c-6.5 0-6.5 3-6.5 6.5M12 11c6.5 0 6.5 3 6.5 6.5" /></svg>
  ),
  explorer: () => (
    <svg width="24" height="24" viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5l-2 5-5 2 2-5z" /></svg>
  ),
  learn: () => (
    <svg width="24" height="24" viewBox="0 0 24 24" {...P}><path d="M2 9l10-5 10 5-10 5z" /><path d="M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5" /><path d="M22 9v6" /></svg>
  ),
  heart: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" {...P}><path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" /></svg>
  ),
  books: () => (
    <svg width="24" height="24" viewBox="0 0 24 24" {...P}><path d="M3 5.5c3-1.3 6-1.3 9 .5v14c-3-1.8-6-1.8-9-.5z" /><path d="M21 5.5c-3-1.3-6-1.3-9 .5v14c3-1.8 6-1.8 9-.5z" /></svg>
  ),
  engines: () => (
    <svg width="24" height="24" viewBox="0 0 24 24" {...P}><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M9.5 2.5v3.5M14.5 2.5v3.5M9.5 18v3.5M14.5 18v3.5M2.5 9.5H6M2.5 14.5H6M18 9.5h3.5M18 14.5h3.5" /><path d="M12.8 8.8l-2.3 3.4h3l-2.3 3.4" /></svg>
  ),
  command: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" {...P}><path d="M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3z" /></svg>
  ),
  theme: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" /></svg>
  ),
  search: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" {...P}><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></svg>
  )
}
