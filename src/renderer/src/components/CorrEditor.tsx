import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { Board } from './Board'
import { MoveList } from './PlayEditor'
import { CcGame, timeText, opponentOf } from '../lib/corr'
import * as C from '../corrActions'

const GROUPS: [string, (g: CcGame) => boolean][] = [
  ['Your move', (g) => g.result === '*' && !g.ending && g.myTurn],
  ['Their move', (g) => g.result === '*' && !g.ending && !g.myTurn],
  ['Finished', (g) => g.result !== '*' || !!g.ending],
]

/** Correspondence chess: games from Xfcc servers such as ICCF's, and games played by email. */
export function CorrEditor() {
  const c = useStore((s) => s.corr)
  const email = useStore((s) => s.settings?.ccEmail)
  const games = useMemo(() => C.allGames(), [c.xfcc, email])
  const g = games.find((x) => x.key === c.selected) ?? null
  return (
    <div className="corr">
      <div className="corr-head">
        <h2>Correspondence chess</h2>
        <div className="form-actions">
          <button className="primary" disabled={c.loading || !c.servers.length} onClick={() => void C.syncGames()} title={c.servers.length ? 'Fetch your games from every server' : 'Add a server first'}>{c.loading ? 'Getting games…' : 'Get my games'}</button>
          <button className={c.view === 'servers' ? 'on' : ''} onClick={() => C.setCorr({ view: c.view === 'servers' ? 'games' : 'servers' })}>Servers</button>
          <button className={c.view === 'email' ? 'on' : ''} onClick={() => C.setCorr({ view: c.view === 'email' ? 'games' : 'email' })}>New email game</button>
        </div>
        {c.info && <span className="dim" role="status">{c.info}</span>}
        {c.error && <span className="error" role="alert">{c.error}</span>}
      </div>
      <div className="corr-body">
        <nav className="corr-list" aria-label="Correspondence games">
          {!games.length && <div className="empty-hint">No games yet. Add an Xfcc server, such as your ICCF account, or start a game by email.</div>}
          {GROUPS.map(([label, f]) => {
            const rows = games.filter(f)
            return rows.length > 0 && (
              <section key={label}>
                <h3>{label} <span className="dim">{rows.length}</span></h3>
                {rows.map((x) => (
                  <button key={x.key} className={'corr-game' + (x.key === c.selected ? ' sel' : '')} onClick={() => C.selectGame(x.key)}>
                    <span className="grow"><span className={'turn-dot ' + x.myColor} /> {opponentOf(x)}</span>
                    <span className="dim small">{x.event || (x.source === 'email' ? 'Email game' : '')} · {x.source === 'email' ? 'Email' : x.serverName}</span>
                    <span className="dim small">{x.result !== '*' ? x.result : x.ending || (x.myTime ? `${timeText(x.myTime)} left` : `${Math.ceil(x.plies / 2)} move${Math.ceil(x.plies / 2) === 1 ? '' : 's'}`)}</span>
                  </button>
                ))}
              </section>
            )
          })}
        </nav>
        {c.view === 'servers' ? <Servers /> : c.view === 'email' ? <NewEmail /> : g && c.model && c.node ? <GameView g={g} /> : <div className="corr-empty dim">Pick a game on the left.</div>}
      </div>
    </div>
  )
}

function GameView({ g }: { g: CcGame }) {
  const c = useStore((s) => s.corr)
  const node = c.node!
  const moves = useMemo(() => c.model!.path(node), [c.model, node, c.rev])
  const [reply, setReply] = useState('')
  const live = g.result === '*' && !g.ending
  const canMove = live && g.myTurn && !c.draft
  return (
    <div className="corr-game-view">
      <div className="board-col"><div className="board-square">
        <Board fen={node.fen} lastMove={node.uci || undefined} check={node.check} orientation={g.myColor} resetKey={c.rev} movableColor={canMove ? g.myColor : 'none'} onMove={C.ccMove} />
      </div></div>
      <div className="puzzle-side">
        <div className="play-players">
          <div className="play-player"><span className="turn-dot white" /><span className="grow">{g.white}</span>{g.source === 'xfcc' && g.myColor === 'white' ? <span className="dim">{timeText(g.myTime)}</span> : g.source === 'xfcc' && <span className="dim">{timeText(g.opponentTime)}</span>}</div>
          <div className="play-player"><span className="turn-dot black" /><span className="grow">{g.black}</span>{g.source === 'xfcc' && g.myColor === 'black' ? <span className="dim">{timeText(g.myTime)}</span> : g.source === 'xfcc' && <span className="dim">{timeText(g.opponentTime)}</span>}</div>
        </div>
        <div className={'puzzle-msg' + (live && g.myTurn ? ' good' : '')} role="status">
          {!live ? `Finished: ${g.result !== '*' ? g.result : ''} ${g.ending}`.trim()
            : c.draft ? 'Your move is ready. Send it when you’re sure.'
              : g.myTurn ? 'Your move. Make it on the board.' : `Waiting for ${opponentOf(g)}.`}
        </div>
        {g.drawOffered && live && <div className="puzzle-msg">{opponentOf(g)} offers a draw.</div>}
        {g.message && <blockquote className="corr-message">{g.message}</blockquote>}
        {moves.length > 0 && <MoveList moves={moves} />}
        {live && g.myTurn && (
          <div className="corr-send">
            <textarea aria-label="Note to your opponent" placeholder="A note to your opponent (optional)" rows={2} value={c.note} onChange={(e) => C.setCorr({ note: e.target.value })} />
            <label className="check"><input type="checkbox" checked={c.offerDraw} disabled={!c.draft} onChange={(e) => C.setCorr({ offerDraw: e.target.checked })} /> Offer a draw with this move</label>
            {g.drawOffered && <label className="check"><input type="checkbox" checked={c.acceptDraw} onChange={(e) => C.setCorr({ acceptDraw: e.target.checked })} /> Accept their draw offer</label>}
            <label className="check"><input type="checkbox" checked={c.resign} onChange={(e) => C.setCorr({ resign: e.target.checked })} /> Resign</label>
            <div className="form-actions">
              <button className="primary" disabled={c.sending || (!c.draft && !c.resign && !c.acceptDraw)} onClick={() => { if (!c.resign || confirm('Resign this game?')) void C.sendMove() }}>
                {c.sending ? 'Sending…' : c.resign ? 'Resign' : c.acceptDraw ? 'Accept the draw' : g.source === 'email' ? 'Send by email' : 'Send move'}
              </button>
              <button disabled={!c.draft} onClick={C.takeBack}>Take back</button>
            </div>
          </div>
        )}
        {g.source === 'email' && live && !g.myTurn && (
          <div className="corr-send">
            <textarea aria-label="Their reply" placeholder="Paste their email, or just their move, like 12...Nf6" rows={4} value={reply} onChange={(e) => setReply(e.target.value)} />
            <div className="form-actions"><button className="primary" disabled={!reply.trim()} onClick={() => void C.pasteReply(reply).then((ok) => ok && setReply(''))}>Add their move</button></div>
          </div>
        )}
        <div className="form-actions">
          <button onClick={C.analyseGame} title="Open a copy in a game tab, with the engine, tree and books">Analyse</button>
          {g.source === 'email' && (
            <>
              <select aria-label="Result" value={g.result} onChange={(e) => void C.setEmailResult(e.target.value as '1-0')}>
                <option value="*">Going on</option><option value="1-0">White won</option><option value="0-1">Black won</option><option value="1/2-1/2">Drawn</option>
              </select>
              <button onClick={() => { if (confirm(`Remove the game with ${opponentOf(g)}?`)) void C.removeEmailGame() }}>Remove</button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function Servers() {
  const c = useStore((s) => s.corr)
  const blank = { id: undefined as string | undefined, name: '', uri: '', user: '', password: '' }
  const [f, setF] = useState(blank)
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p })
  const editing = c.servers.find((s) => s.id === f.id)
  return (
    <div className="corr-form">
      <h3>Xfcc servers</h3>
      <p className="dim">Xfcc is how ICCF and other correspondence servers let a program fetch your games and send your moves. Your server gives you its address, and you sign in with the same user name and password as on its website. The password stays on this computer, sealed by the system’s keychain.</p>
      <ul className="corr-servers">
        {c.servers.map((s) => (
          <li key={s.id}>
            <span className="grow"><b>{s.name}</b> <span className="dim small">{s.user} at {s.uri}</span>{c.serverErrors[s.id] && <span className="error small"> {c.serverErrors[s.id]}</span>}</span>
            <button onClick={() => setF({ id: s.id, name: s.name, uri: s.uri, user: s.user, password: '' })}>Edit</button>
            <button onClick={() => { if (confirm(`Remove ${s.name}?`)) void C.removeServer(s.id) }}>Remove</button>
          </li>
        ))}
      </ul>
      <div className="corr-fields">
        <label>Name <input aria-label="Server name" placeholder="ICCF" value={f.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label>Address <input aria-label="Server address" placeholder="https://…/xfccbasic.asmx" value={f.uri} onChange={(e) => set({ uri: e.target.value })} /></label>
        <label>User name <input aria-label="User name" value={f.user} onChange={(e) => set({ user: e.target.value })} /></label>
        <label>Password <input aria-label="Password" type="password" placeholder={editing?.hasPassword ? 'Leave blank to keep it' : ''} value={f.password} onChange={(e) => set({ password: e.target.value })} /></label>
      </div>
      <div className="form-actions">
        <button className="primary" disabled={!f.name.trim() || !f.uri.trim() || !f.user.trim()} onClick={() => void C.saveServer({ ...f, password: f.password || undefined }).then((ok) => ok && setF(blank))}>{editing ? 'Save changes' : 'Add server'}</button>
        {editing && <button onClick={() => setF(blank)}>Cancel</button>}
      </div>
    </div>
  )
}

function NewEmail() {
  const me = useStore((s) => s.settings?.lichessSync?.username ?? '')
  const [f, setF] = useState({ me, opponent: '', email: '', color: 'white' as 'white' | 'black', event: '' })
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p })
  return (
    <div className="corr-form">
      <h3>New game by email</h3>
      <p className="dim">Each move goes out from your own mail program with the whole game attached as PGN. When their answer comes, paste it here and Scid Studio adds their move.</p>
      <div className="corr-fields">
        <label>Your name <input aria-label="Your name" value={f.me} onChange={(e) => set({ me: e.target.value })} /></label>
        <label>Opponent <input aria-label="Opponent" value={f.opponent} onChange={(e) => set({ opponent: e.target.value })} /></label>
        <label>Their email <input aria-label="Their email" type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} /></label>
        <label>You play <select aria-label="You play" value={f.color} onChange={(e) => set({ color: e.target.value as 'white' })}><option value="white">White</option><option value="black">Black</option></select></label>
        <label>Event <input aria-label="Event" placeholder="Friendly game" value={f.event} onChange={(e) => set({ event: e.target.value })} /></label>
      </div>
      <div className="form-actions">
        <button className="primary" disabled={!f.opponent.trim() || !f.email.trim()} onClick={() => void C.startEmailGame(f)}>Start the game</button>
      </div>
    </div>
  )
}
