import { createRoot } from 'react-dom/client'
import 'chessground/assets/chessground.base.css'
import 'chessground/assets/chessground.brown.css'
import 'chessground/assets/chessground.cburnett.css'
import './pieces.css'
import './styles.css'
import { App } from './App'

startSounds()
createRoot(document.getElementById('root')!).render(<App />)

// Handy in DevTools: window.__studio.A.newGame(), window.__studio.getState()
import * as A from './actions'
import { getState, setState } from './store'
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
;(window as any).__studio = { A, P, R, Rep, Pl, Su, St, C, Gu, N, getState, setState, runCommand, Mk, Tn, Rp, Cc }
