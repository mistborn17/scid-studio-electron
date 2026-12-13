import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, activeTab } from '../../src/renderer/src/store'
import * as Cc from '../../src/renderer/src/corrActions'
import { xfccResult, xfccPgn, fromXfcc, fromEmail, timeText, numbered, newEmailGame, emailMessage, readReply, opponentOf, XfccGame } from '../../src/renderer/src/lib/corr'
import { GameModel } from '../../src/renderer/src/lib/game'
import { runCommand } from '../../src/renderer/src/commands'
import { CorrEditor } from '../../src/renderer/src/components/CorrEditor'

const S = studio as any
const flush = () => act(async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)) })
const xg = (o: Partial<XfccGame> = {}): XfccGame => ({
  id: '101', white: 'Kishen', black: 'Ana Ruiz', whiteElo: '2100', blackElo: '0', event: 'WS/M/123', site: '', date: '2026-01-02T00:00', round: '', timeControl: '10/50',
  result: 'Ongoing', myTurn: true, hasWhite: true, drawOffered: false, fen: '', moves: '1.e4 c5', message: '', myTime: { days: 30, hours: 2, minutes: 0 }, opponentTime: { days: 0, hours: 0, minutes: 9 }, variant: 'chess', ...o
})
const ME = { me: 'Kishen', opponent: 'Ana Ruiz', email: 'ana@example.com', color: 'white' as const, event: 'Friendly game' }
const loadSettings = async () => setState({ settings: await S.settings.get() })

describe('correspondence helpers', () => {
  it('reads Xfcc results', () => {
    expect(xfccResult('WhiteWins')).toEqual({ result: '1-0', ending: '' })
    expect(xfccResult('BlackWinsAdjudicated')).toEqual({ result: '0-1', ending: 'adjudicated' })
    expect(xfccResult('DrawAdjudicated')).toEqual({ result: '1/2-1/2', ending: 'adjudicated' })
    expect(xfccResult('Draw')).toEqual({ result: '1/2-1/2', ending: '' })
    expect(xfccResult('')).toEqual({ result: '*', ending: '' })
    expect(xfccResult('Cancelled')).toEqual({ result: '*', ending: 'cancelled' })
    expect(xfccResult('AdjudicationPending')).toEqual({ result: '*', ending: 'adjudication pending' })
  })

  it('turns an Xfcc game into PGN and a list row', () => {
    const pgn = xfccPgn(xg({ fen: '', variant: 'chess960', site: '', blackElo: '2050', event: 'A "big" one' }), 'ICCF')
    expect(pgn).toContain('[Event "A \\"big\\" one"]')
    expect(pgn).toContain('[Site "ICCF"]')
    expect(pgn).toContain('[Date "2026.01.02"]')
    expect(pgn).toContain('[BlackElo "2050"]')
    expect(pgn).toContain('[Variant "chess960"]')
    expect(pgn).toMatch(/1\.e4 c5 \*\n$/)
    const set = xfccPgn(xg({ fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', moves: '', date: '', whiteElo: '', timeControl: '' }), 'S')
    expect(set).toContain('[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]')
    expect(set).toContain('[Date "????.??.??"]')
    const g = fromXfcc('s1', 'ICCF', xg())
    expect(g).toMatchObject({ key: 'x:s1:101', myColor: 'white', myTurn: true, plies: 2, result: '*' })
    expect(opponentOf(g)).toBe('Ana Ruiz')
    expect(fromXfcc('s1', 'ICCF', xg({ result: 'Cancelled', hasWhite: false })).myTurn).toBe(false)
  })

  it('writes times and numbered moves', () => {
    expect(timeText(null)).toBe('')
    expect(timeText({ days: 1, hours: 3, minutes: 4 })).toBe('1 day 3 h')
    expect(timeText({ days: 2, hours: 0, minutes: 4 })).toBe('2 days')
    expect(timeText({ days: 0, hours: 0, minutes: 4 })).toBe('4 min')
    expect(timeText({ days: 0, hours: 0, minutes: 0 })).toBe('no time')
    const m = GameModel.fromPgn('1. e4 c5')
    const end = m.mainlineEnd()
    expect(numbered(end)).toBe('1...c5')
    expect(numbered(end.parent!)).toBe('1.e4')
  })

  it('starts email games and writes the email', () => {
    const e = newEmailGame({ ...ME, color: 'black', event: ' ' }, 1000)
    expect(e).toMatchObject({ id: 'e' + (1000).toString(36), opponent: 'Ana Ruiz', event: 'Correspondence game', started: 1000 })
    expect(e.pgn).toContain('[White "Ana Ruiz"]')
    expect(e.pgn).toContain('[Black "Kishen"]')
    expect(newEmailGame({ ...ME, me: '', opponent: '' }).opponent).toBe('Opponent')
    const row = fromEmail(e)
    expect(row).toMatchObject({ key: `e:${e.id}`, myColor: 'black', myTurn: false, plies: 0 })
    const m = GameModel.fromPgn(e.pgn)
    const n = m.playSan(m.root, 'e4')!
    const mail = emailMessage({ ...e, pgn: m.toPgn() }, n, ' Your move! ')
    expect(mail.subject).toBe('Correspondence game: 1.e4')
    expect(mail.body).toMatch(/^Your move!\n\nMy move: 1\.e4/)
    expect(mail.body).toContain('1. e4')
    expect(emailMessage(e, null, '').subject).toBe('Correspondence game: the game')
  })

  it('reads the other side’s reply in its many forms', () => {
    const base = GameModel.fromPgn('[White "K"]\n[Black "A"]\n\n1. e4 *').toPgn()
    expect(readReply(base, '  ', 'white')).toEqual({ error: 'Paste their email, or just their move.' })
    expect(readReply(base, 'c5', 'black')).toMatchObject({ error: expect.stringContaining('your move') })
    // Just their move, with chatter and a number.
    const a = readReply(base, 'Thanks!\n1...c5!? and see you', 'white') as any
    expect(a.added).toBe(1)
    expect(a.pgn).toContain('1. e4 c5')
    // Numbered movetext that carries on from ours: only their move is taken.
    const b = readReply(base, 'Hi\n1. e4 c5 2. Nf3 d6', 'white') as any
    expect(b.added).toBe(1)
    // A whole PGN with their result.
    const c = readReply(base, '[Event "x"]\n[Result "0-1"]\n\n1. e4 c5 0-1', 'white') as any
    expect(c.added).toBe(1)
    expect(c.pgn).toContain('[Result "0-1"]')
    expect(readReply(base, '[Event "x"]\n\n1. e4 *', 'white')).toEqual({ error: 'Their game has no new move yet.' })
    expect(readReply(base, '[Event "x"]\n\n1. d4 d5 *', 'white')).toEqual({ error: 'Their game doesn’t match this one: the moves differ.' })
    // Numbered text that doesn't match falls back to the words, and zero means castling's O.
    expect(readReply(base, '1. d4 Nf6', 'white')).toMatchObject({ added: 1 })
    expect(readReply(base, 'hello there', 'white')).toEqual({ error: 'I couldn’t find a legal move in their reply.' })
    const castle = GameModel.fromPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 *').toPgn()
    const o = readReply(castle, 'I play 0-0!', 'black') as any
    expect(o.added).toBe(1)
    expect(o.pgn).toContain('4. O-O')
    expect(readReply(castle, 'I play 0-0', 'white')).toMatchObject({ error: expect.stringContaining('your move') })
  })
})

describe('correspondence window', () => {
  it('opens from the command, fetches Xfcc games and sends a move', async () => {
    S.cc.servers.mockResolvedValue([{ id: 's1', name: 'ICCF', uri: 'https://cc.example/x', user: 'me', hasPassword: true }])
    S.cc.games.mockResolvedValue([{ server: 's1', games: [xg(), xg({ id: '102', myTurn: false, white: 'Raj', black: 'Kishen', hasWhite: false, moves: '1.d4' }), xg({ id: '103', result: 'WhiteWins' })] }])
    await loadSettings()
    runCommand('cc.open')
    await flush()
    expect(activeTab(getState())?.kind).toBe('correspondence')
    render(<CorrEditor />)
    expect(screen.getByText('Your move')).toBeTruthy()
    expect(screen.getByText('Their move')).toBeTruthy()
    expect(screen.getByText('Finished')).toBeTruthy()
    expect(getState().corr.info).toBe('3 games from ICCF; 1 waits for your move.')
    expect(getState().corr.selected).toBe('x:s1:101')
    // Make the move, offer a draw and send it.
    act(() => Cc.ccMove('g1', 'f3'))
    expect(getState().corr.draft?.san).toBe('Nf3')
    act(() => Cc.ccMove('b1', 'c3'))
    expect(getState().corr.draft?.san).toBe('Nf3')
    fireEvent.change(screen.getByLabelText('Note to your opponent'), { target: { value: ' Hello ' } })
    fireEvent.click(screen.getByText('Offer a draw with this move'))
    fireEvent.click(screen.getByText('Send move'))
    await flush()
    expect(S.cc.move).toHaveBeenCalledWith('s1', { gameId: '101', moveCount: 2, move: 'Nf3', offerDraw: true, acceptDraw: false, resign: false, message: 'Hello' })
    expect(getState().corr.info).toBe('Sent 2.Nf3 with a draw offer to ICCF.')
    // The other games.
    fireEvent.click(screen.getByText('Raj'))
    expect(screen.getByText('Waiting for Raj.')).toBeTruthy()
    fireEvent.click(screen.getAllByText('Ana Ruiz').at(-1)!)
    expect(screen.getByText(/^Finished: 1-0/)).toBeTruthy()
  })

  it('answers a draw offer, resigns, and shows server errors', async () => {
    S.cc.servers.mockResolvedValue([{ id: 's1', name: 'ICCF', uri: 'u', user: 'me', hasPassword: true }, { id: 's2', name: 'Other', uri: 'u', user: 'me', hasPassword: false }])
    S.cc.games.mockResolvedValue([{ server: 's1', games: [xg({ drawOffered: true, message: 'Draw?' })] }, { server: 's2', games: [], error: 'Enter your password for Other again.' }])
    await Cc.openCorrespondence()
    render(<CorrEditor />)
    expect(getState().corr.info).toBe('1 game from 2 servers; 1 waits for your move.')
    expect(screen.getByText('Ana Ruiz offers a draw.')).toBeTruthy()
    expect(screen.getByText('Draw?')).toBeTruthy()
    fireEvent.click(screen.getByText('Accept their draw offer'))
    expect(screen.getByText('Accept the draw')).toBeTruthy()
    fireEvent.click(screen.getByText('Accept the draw'))
    await flush()
    expect(S.cc.move).toHaveBeenLastCalledWith('s1', expect.objectContaining({ moveCount: 2, move: '', acceptDraw: true }))
    expect(getState().corr.info).toBe('Accepted the draw to ICCF.')
    Cc.setCorr({ resign: true })
    await Cc.sendMove()
    expect(getState().corr.info).toBe('Resigned to ICCF.')
    // Nothing to send.
    await Cc.sendMove()
    expect(getState().corr.error).toBe('Make your move on the board first.')
    S.cc.move.mockRejectedValueOnce(new Error('It isn’t your move'))
    act(() => Cc.ccMove('g1', 'f3'))
    await act(() => Cc.sendMove())
    expect(getState().corr.error).toBe('It isn’t your move')
    act(() => Cc.takeBack())
    expect(getState().corr.draft).toBeNull()
    act(() => Cc.takeBack())
    fireEvent.click(screen.getByText('Servers'))
    expect(screen.getByText('Enter your password for Other again.')).toBeTruthy()
    S.cc.games.mockRejectedValueOnce(new Error('offline'))
    await act(() => Cc.syncGames())
    expect(getState().corr.error).toBe('offline')
  })

  it('adds, edits and removes servers', async () => {
    await Cc.openCorrespondence()
    render(<CorrEditor />)
    expect(screen.getByText(/No games yet/)).toBeTruthy()
    fireEvent.click(screen.getByText('Servers'))
    fireEvent.change(screen.getByLabelText('Server name'), { target: { value: 'ICCF' } })
    fireEvent.change(screen.getByLabelText('Server address'), { target: { value: 'https://cc.example/x' } })
    fireEvent.change(screen.getByLabelText('User name'), { target: { value: 'me' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'pw' } })
    fireEvent.click(screen.getByText('Add server'))
    await flush()
    expect(S.cc.saveServer).toHaveBeenCalledWith({ id: undefined, name: 'ICCF', uri: 'https://cc.example/x', user: 'me', password: 'pw' })
    expect(S.cc.games).toHaveBeenCalled()
    fireEvent.click(screen.getByText('Servers'))
    fireEvent.click(screen.getByText('Servers'))
    fireEvent.click(screen.getByText('Edit'))
    expect((screen.getByLabelText('Password') as HTMLInputElement).placeholder).toBe('Leave blank to keep it')
    fireEvent.click(screen.getByText('Cancel'))
    fireEvent.click(screen.getByText('Edit'))
    fireEvent.click(screen.getByText('Save changes'))
    await flush()
    expect(S.cc.saveServer).toHaveBeenLastCalledWith(expect.objectContaining({ id: 's1', password: undefined }))
    S.cc.saveServer.mockRejectedValueOnce(new Error('The server address has to start with https://'))
    expect(await Cc.saveServer({ name: 'x', uri: 'x', user: 'u' })).toBe(false)
    expect(getState().corr.error).toContain('https://')
    setState({ corr: { ...getState().corr, view: 'servers', xfcc: [fromXfcc('s1', 'ICCF', xg())], selected: 'x:s1:101' } })
    fireEvent.click(screen.getByText('Remove'))
    await flush()
    expect(S.cc.removeServer).toHaveBeenCalledWith('s1')
    expect(getState().corr.xfcc).toEqual([])
    expect(getState().corr.selected).toBeNull()
  })

  it('plays a game by email', async () => {
    await loadSettings()
    await Cc.openCorrespondence()
    render(<CorrEditor />)
    fireEvent.click(screen.getByText('New email game'))
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Kishen' } })
    fireEvent.change(screen.getByLabelText('Opponent'), { target: { value: 'Ana Ruiz' } })
    fireEvent.change(screen.getByLabelText('Their email'), { target: { value: 'not an address' } })
    fireEvent.change(screen.getByLabelText('Event'), { target: { value: 'Friendly game' } })
    fireEvent.click(screen.getByText('Start the game'))
    await flush()
    expect(getState().corr.error).toBe('Enter your opponent’s email address.')
    fireEvent.change(screen.getByLabelText('Their email'), { target: { value: 'ana@example.com' } })
    fireEvent.click(screen.getByText('Start the game'))
    await flush()
    expect(getState().corr.info).toBe('Make your first move, then send it.')
    act(() => Cc.ccMove('e2', 'e4'))
    fireEvent.change(screen.getByLabelText('Note to your opponent'), { target: { value: 'Good luck' } })
    fireEvent.click(screen.getByText('Send by email'))
    await flush()
    expect(S.cc.mail).toHaveBeenCalledWith('ana@example.com', 'Friendly game: 1.e4', expect.stringContaining('Good luck'))
    expect(getState().corr.info).toContain('ready to send to Ana Ruiz')
    expect(getState().settings!.ccEmail![0].pgn).toContain('1. e4')
    // Their reply.
    fireEvent.change(screen.getByLabelText('Their reply'), { target: { value: 'nonsense' } })
    fireEvent.click(screen.getByText('Add their move'))
    await flush()
    expect(getState().corr.error).toContain('legal move')
    fireEvent.change(screen.getByLabelText('Their reply'), { target: { value: '1...e5' } })
    fireEvent.click(screen.getByText('Add their move'))
    await flush()
    expect(getState().corr.info).toBe('Added 1 move from Ana Ruiz.')
    expect(screen.getByText('Your move. Make it on the board.')).toBeTruthy()
    // Resign by email, then mark the result and remove it.
    fireEvent.click(screen.getByText('Resign'))
    fireEvent.click(screen.getAllByText('Resign').at(-1)!)
    await flush()
    expect(getState().settings!.ccEmail![0].pgn).toContain('[Result "0-1"]')
    expect(S.cc.mail).toHaveBeenLastCalledWith('ana@example.com', 'Friendly game: the game', expect.stringContaining('I resign.'))
    await act(() => Cc.setEmailResult('*'))
    fireEvent.change(screen.getByLabelText('Result'), { target: { value: '1/2-1/2' } })
    await flush()
    expect(getState().settings!.ccEmail![0].pgn).toContain('[Result "1/2-1/2"]')
    // Analyse opens a game tab.
    fireEvent.click(screen.getByText('Analyse'))
    expect(activeTab(getState())?.kind).toBe('game')
    setState({ tabs: getState().tabs.filter((t) => t.kind === 'correspondence'), activeTab: getState().tabs.find((t) => t.kind === 'correspondence')!.id })
    fireEvent.click(screen.getByText('Remove'))
    await flush()
    expect(getState().settings!.ccEmail).toEqual([])
    expect(screen.getByText(/No games yet/)).toBeTruthy()
  })

  it('waits for a black email game’s first move and keeps a draft through a sync', async () => {
    await loadSettings()
    await Cc.startEmailGame({ ...ME, color: 'black' })
    expect(getState().corr.info).toBe('Wait for Ana Ruiz’s first move, then paste their email here.')
    expect(await Cc.pasteReply('1. d4')).toBe(true)
    // Not an email game, or nothing selected: these do nothing.
    setState({ corr: { ...getState().corr, selected: null } })
    expect(await Cc.pasteReply('x')).toBe(false)
    await Cc.setEmailResult('1-0')
    await Cc.removeEmailGame()
    Cc.analyseGame()
    Cc.ccMove('e7', 'e5')
    Cc.selectGame('missing')
    await Cc.sendMove()
    // A draft survives a sync when the game hasn't moved on.
    S.cc.games.mockResolvedValue([{ server: 's1', games: [xg()] }])
    setState({ corr: { ...getState().corr, servers: [{ id: 's1', name: 'ICCF', uri: 'u', user: 'me', hasPassword: true }] } })
    Cc.selectGame('x:s1:101')
    await Cc.syncGames()
    Cc.selectGame('x:s1:101')
    Cc.ccMove('g1', 'f3')
    const draft = getState().corr.draft
    await Cc.syncGames()
    expect(getState().corr.draft).toBe(draft)
    // An illegal move puts the board back.
    Cc.takeBack()
    const rev = getState().corr.rev
    Cc.ccMove('e1', 'e5')
    expect(getState().corr.rev).toBe(rev + 1)
    S.cc.servers.mockRejectedValueOnce(new Error('broken'))
    await Cc.openCorrespondence()
    expect(getState().corr.error).toBe('broken')
  })

  it('shows its title and icon on the tab', async () => {
    const { App } = await import('../../src/renderer/src/App')
    vi.spyOn(S.settings, 'get')
    render(<App />)
    await flush()
    await act(() => Cc.openCorrespondence())
    expect(screen.getAllByText('Correspondence').length).toBeGreaterThan(0)
    expect(screen.getByText('Correspondence chess', { selector: 'h2' })).toBeTruthy()
  })
})
