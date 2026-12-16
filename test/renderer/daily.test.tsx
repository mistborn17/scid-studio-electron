import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { cg } from './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, activeTab } from '../../src/renderer/src/store'
import * as L from '../../src/renderer/src/lib/daily'
import * as Dy from '../../src/renderer/src/dailyActions'
import { DailyEditor } from '../../src/renderer/src/components/DailyEditor'

const S = studio as any
const flush = () => new Promise((r) => setTimeout(r, 0))
const at = (s: string) => new Date(s).getTime()

describe('daily training rules', () => {
  it('makes a line drill for each opening side and each endgame', () => {
    const all = L.allDrills()
    const it = all.get('italian:white')!
    expect(it).toMatchObject({ kind: 'line', group: 'opening', color: 'white', title: 'Italian Game' })
    expect(it.moves.slice(0, 3)).toEqual(['e2e4', 'e7e5', 'g1f3'])
    expect(it.notes.length).toBe(it.moves.length + 1)
    expect(it.notes[0]).toContain('f7')
    expect(all.get('italian:black')!.color).toBe('black')
    expect(all.get('kqk')).toMatchObject({ kind: 'mate', limit: 10, color: 'white', moves: [] })
    expect(all.get('kbnk')!.limit).toBe(33)
    // Endgames with a line to play are line drills for the side the lesson practises.
    expect(all.get('square')).toMatchObject({ kind: 'line', color: 'black' })
    expect(all.get('lucena')!.moves[0]).toBe('c1d1')
    expect([...all.values()].filter((d) => d.group === 'endgame').length).toBe(12)
  })

  it('plans the due drills first, then a new opening and a new endgame', () => {
    const now = at('2026-12-14T10:00:00')
    const data = L.emptyDaily()
    expect(L.makePlan(data, now)).toEqual(['italian:white', 'kqk'])
    const cards = [
      { ...L.newCard('krk', now - 5e8), due: now - 1000, reps: 1 },
      { ...L.newCard('italian:white', now - 5e8), due: now + 3600_000, reps: 2 },
      { ...L.newCard('kqk', now), due: now + 5 * 86400_000, reps: 3 },
      // Not something you're learning any more.
      { ...L.newCard('ruy:white', now), due: now - 1 }
    ]
    expect(L.makePlan({ ...data, cards, newPerDay: 3 }, now)).toEqual(['krk', 'italian:white', 'caro:black', 'kbbk', 'kbnk'])
    expect(L.makePlan({ ...data, cards, reviewsPerDay: 1, newPerDay: 0 }, now)).toEqual(['krk'])
    // With no openings chosen, new drills are all endgames.
    expect(L.makePlan({ ...data, courses: [] }, now)).toEqual(['kqk', 'krk'])
  })

  it('keeps one plan a day and counts streaks of finished days', () => {
    const d1 = at('2026-12-12T09:00:00'), d2 = at('2026-12-13T09:00:00'), d3 = at('2026-12-14T09:00:00')
    let data = L.emptyDaily()
    const t = L.today(data, d1)
    expect(L.today(t.data, d1 + 3600_000).data).toBe(t.data)
    const log = (done: boolean): L.DayLog => ({ plan: ['a', 'b'], done: done ? ['b', 'a'] : ['a'], right: 1, wrong: 0 })
    data = { ...data, days: { [L.dayKey(d1)]: log(true), [L.dayKey(d2)]: log(true), [L.dayKey(d3)]: log(false) } }
    // Today isn't finished yet, so the streak runs to yesterday.
    expect(L.streak(data, d3)).toBe(2)
    data.days[L.dayKey(d3)] = log(true)
    expect(L.streak(data, d3)).toBe(3)
    expect(L.streak(data, at('2026-12-16T09:00:00'))).toBe(0)
    data.days['2026-11-01'] = log(true)
    expect(L.bestStreak(data)).toBe(3)
    const cal = L.calendar(data, d3, 2)
    expect(cal.length).toBe(2)
    expect(cal.flat().find((c) => c.key === '2026-12-14')!.part).toBe(1)
    expect(cal.flat().find((c) => c.key === '2026-12-11')!.part).toBeNull()
    expect(cal[0][0].key).toBe('2026-12-07')
    expect(cal.flat().find((c) => c.key === '2026-12-20')!.future).toBe(true)
  })

  it('schedules repeats further apart and reads damaged files safely', () => {
    const c = L.newCard('x', 0)
    const a = L.gradeDrill(c, true, 0)
    expect(a).toMatchObject({ reps: 1, interval: 1 })
    expect(L.gradeDrill(L.gradeDrill(a, true, 0), true, 0).interval).toBe(Math.round(3 * 2.6))
    expect(L.gradeDrill(a, false, 0)).toMatchObject({ reps: 0, lapses: 1 })
    expect(L.readDaily(null)).toEqual(L.emptyDaily())
    expect(L.readDaily({ cards: [{ id: 1 }, L.newCard('ok', 0)], courses: 'x', newPerDay: 99 })).toMatchObject({ cards: [L.newCard('ok', 0)], courses: L.DEFAULT_COURSES, newPerDay: 10 })
    expect(L.arrowOf('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1h1')).toEqual(['e1', 'g1'])
    expect(L.arrowOf('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1', 'e8a8')).toEqual(['e8', 'c8'])
    expect(L.arrowOf('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'a1a8')).toEqual(['a1', 'a8'])
  })
})

/** Plays your moves of the line in front, letting the other side answer, until the line ends or `stop` plies. */
function playLine(wrongAt = -1, stop = Infinity) {
  const d = L.drill(getState().daily.drillId!)!
  let guard = 0
  while (getState().daily.status !== 'over' && getState().daily.ply < stop && guard++ < 200) {
    const s = getState().daily
    if (s.status === 'them') { vi.advanceTimersByTime(Dy.REPLY_DELAY); continue }
    if (s.ply === wrongAt && s.status === 'you') { Dy.dailyMove('a2', 'a3'); continue }
    const u = d.moves[s.ply]
    Dy.dailyMove(u.slice(0, 2), u.slice(2, 4), u[4])
  }
}

describe('daily training', () => {
  it('teaches a new line with arrows, then has you play it from memory', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await Dy.openDaily()
    expect(activeTab()?.kind).toBe('daily')
    expect(S.daily.save).toHaveBeenCalled()
    expect(L.today(getState().daily.data!, Date.now()).log.plan).toEqual(['italian:white', 'kqk'])
    await Dy.startNext()
    expect(getState().daily).toMatchObject({ drillId: 'italian:white', mode: 'learn', status: 'you', hint: 'e2e4' })
    expect(getState().daily.note).toContain('f7')
    playLine()
    expect(getState().daily).toMatchObject({ mode: 'learn', status: 'over', ply: 16 })
    expect(getState().daily.message).toContain('from memory')
    Dy.recall()
    expect(getState().daily).toMatchObject({ mode: 'recall', ply: 0, hint: null })
    // A slip shows the move; the line goes back in today's queue.
    playLine(4)
    await vi.waitFor(() => expect(getState().daily.mode).toBe('result'))
    expect(getState().daily.result).toMatchObject({ ok: false })
    expect(getState().daily.result!.text).toContain('1 slip')
    let log = L.today(getState().daily.data!, Date.now()).log
    expect(log.plan).toEqual(['kqk', 'italian:white'])
    expect(log.done).toEqual([])
    expect(getState().daily.data!.cards[0]).toMatchObject({ id: 'italian:white', lapses: 1 })
    // Again, from memory this time with no slip.
    Dy.startDrill('italian:white')
    expect(getState().daily.mode).toBe('review')
    playLine()
    await vi.waitFor(() => expect(getState().daily.result?.ok).toBe(true))
    expect(getState().daily.result!.text).toContain('Next time: tomorrow')
    log = L.today(getState().daily.data!, Date.now()).log
    expect(log).toMatchObject({ done: ['italian:white'], right: 1, wrong: 1 })
    expect(Dy.nextInPlan()).toBe('kqk')
  })

  it('shows the move on request and counts it as a slip', async () => {
    await Dy.openDaily()
    Dy.startDrill('italian:white')
    Dy.recall()
    Dy.showMove()
    expect(getState().daily).toMatchObject({ status: 'wrong', hint: 'e2e4', mistakes: 1 })
    Dy.dailyMove('e2', 'e4')
    expect(getState().daily).toMatchObject({ ply: 1, status: 'them' })
    Dy.leaveDrill()
    expect(getState().daily).toMatchObject({ drillId: null, mode: 'idle' })
  })

  const withEngine = async () => setState({ settings: { ...(await S.settings.get()), engines: [{ id: 'sf', name: 'Stockfish', path: '/sf' }] } })

  it('plays an endgame out against the engine', async () => {
    await withEngine()
    await Dy.openDaily()
    const replies = ['e5f4', 'f4g3', 'g3h2']
    S.play.move.mockImplementation(async () => replies.shift())
    Dy.startDrill('kqk')
    expect(getState().daily).toMatchObject({ mode: 'mate', status: 'you' })
    expect(getState().daily.message).toContain('Mate in 10 moves')
    for (const m of ['d1a1', 'a1a4', 'e1f1', 'a4h4']) {
      await vi.waitFor(() => expect(getState().daily.status === 'you' || getState().daily.mode === 'result').toBe(true))
      Dy.dailyMove(m.slice(0, 2), m.slice(2, 4))
    }
    await vi.waitFor(() => expect(getState().daily.mode).toBe('result'))
    expect(getState().daily.result).toMatchObject({ ok: true })
    expect(getState().daily.result!.text).toContain('Mate in 4 moves')
    expect(L.today(getState().daily.data!, Date.now()).log.done).toContain('kqk')
  })

  it('counts giving up, a draw or no engine as a miss', async () => {
    await withEngine()
    await Dy.openDaily()
    Dy.startDrill('kqk')
    await Dy.giveUp()
    expect(getState().daily.result).toMatchObject({ ok: false, text: 'Stopped. It comes back tomorrow.' })
    // A missed endgame still counts as done today, so one hard ending can't hold the day.
    expect(L.today(getState().daily.data!, Date.now()).log.done).toContain('kqk')
    // The engine takes the queen: only kings are left, a draw.
    S.play.move.mockResolvedValueOnce('e5d4')
    Dy.startDrill('kqk')
    Dy.dailyMove('d1', 'd4')
    await vi.waitFor(() => expect(getState().daily.mode).toBe('result'))
    expect(getState().daily.result).toMatchObject({ ok: false })
    expect(getState().daily.result!.text).toContain('Neither side can mate')
    // An engine that answers with nonsense.
    S.play.move.mockResolvedValueOnce('a1a1')
    Dy.startDrill('kqk')
    Dy.dailyMove('d1', 'd3')
    await vi.waitFor(() => expect(getState().daily.error).toContain("isn't legal"))
    setState({ settings: { ...getState().settings!, engines: [] } })
    Dy.startDrill('krk')
    Dy.dailyMove('a1', 'a4')
    await flush()
    expect(getState().daily.error).toContain('need an engine')
  })

  it('changes courses and limits and plans again, keeping what is done', async () => {
    await Dy.openDaily()
    await Dy.toggleCourse('italian:white')
    expect(getState().daily.data!.courses).toEqual(['caro:black'])
    expect(L.today(getState().daily.data!, Date.now()).log.plan).toEqual(['caro:black', 'kqk'])
    await Dy.setLimits({ newPerDay: 3 })
    expect(L.today(getState().daily.data!, Date.now()).log.plan).toEqual(['caro:black', 'kqk', 'krk'])
    await Dy.trainMore()
    expect(L.today(getState().daily.data!, Date.now()).log.plan.length).toBeGreaterThan(3)
  })

  it('shows today, the plan and progress, and starts from a click', async () => {
    S.daily.load.mockResolvedValueOnce({ courses: ['ruy:black'], days: {}, cards: [] })
    await Dy.openDaily()
    render(<DailyEditor />)
    expect(screen.getByText('2 to go today')).toBeTruthy()
    expect(screen.getByText('Ruy Lopez (Black)')).toBeTruthy()
    expect(screen.getByText('Day streak')).toBeTruthy()
    fireEvent.click(screen.getByText('Choose'))
    expect(screen.getAllByRole('checkbox').length).toBe(70)
    await act(async () => { fireEvent.click(screen.getByText("Start today's training")) })
    expect(getState().daily.drillId).toBe('ruy:black')
    expect(screen.getByText('Ruy Lopez')).toBeTruthy()
    expect(cg.configs.length).toBeGreaterThan(0)
    act(() => Dy.leaveDrill())
    expect(screen.getByText("Start today's training")).toBeTruthy()
  })
})

describe('flipping the board', () => {
  it('turns trainer boards round with ⌘F or the button, and leaves games alone', async () => {
    const A = await import('../../src/renderer/src/actions')
    await Dy.openDaily()
    Dy.startDrill('italian:white')
    render(<DailyEditor />)
    expect(cg.configs.at(-1)?.orientation ?? cg.sets.at(-1)?.orientation).toBe('white')
    await act(async () => { fireEvent.click(screen.getByLabelText('Flip board')) })
    expect(getState().viewFlip).toBe(true)
    expect(cg.sets.at(-1)?.orientation).toBe('black')
    // The game's own side doesn't change.
    expect(getState().flipped).toBe(false)
    act(() => A.getFlip())
    expect(getState().viewFlip).toBe(false)
    expect(cg.sets.at(-1)?.orientation).toBe('white')
    // In the position editor it turns that board.
    setState({ tabs: [{ kind: 'setup', id: 'setup', preview: false } as any], activeId: 'setup' } as any)
    A.getFlip()
    expect(getState().setup.orientation).toBe('black')
    // In a game it flips the game board.
    A.newGame()
    A.getFlip()
    expect(getState()).toMatchObject({ flipped: true, viewFlip: false })
  })
})
