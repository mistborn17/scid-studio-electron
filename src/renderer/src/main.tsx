import { createRoot } from 'react-dom/client'
import 'chessground/assets/chessground.base.css'
import 'chessground/assets/chessground.brown.css'
import 'chessground/assets/chessground.cburnett.css'
import './pieces.css'
import './styles.css'
import { App } from './App'

startSounds()

// A failure in the background shows as a message and never leaves the window waiting.
window.addEventListener('unhandledrejection', (e) => {
  const msg = e.reason instanceof Error ? e.reason.message : String(e.reason ?? 'Something went wrong.')
  if (/ResizeObserver loop/.test(msg)) return
  e.preventDefault()
  setState({ busy: null })
  toast(msg, 'error')
})
window.addEventListener('error', (e) => {
  if (/ResizeObserver loop/.test(e.message)) return
  setState({ busy: null })
})
createRoot(document.getElementById('root')!).render(<App />)

// Handy in DevTools: window.__studio.A.newGame(), window.__studio.getState()
import * as A from './actions'
import { getState, setState, toast } from './store'
import * as P from './puzzleActions'
import * as R from './prepActions'
import * as Rep from './repActions'
import * as Pl from './playActions'
import * as Su from './setupActions'
import * as St from './statsActions'
import * as C from './cleanupActions'
import * as Gu from './guessActions'
import * as N from './annotateActions'
import { runCommand } from './commands'
import { startSounds } from './sounds'
import * as Mk from './maskActions'
import * as Tn from './tournamentActions'
import * as Rp from './reportActions'
import * as Cc from './corrActions'
import * as Dy from './dailyActions'
;(window as any).__studio = { A, P, R, Rep, Pl, Su, St, C, Gu, N, getState, setState, runCommand, Mk, Tn, Rp, Cc, Dy }
