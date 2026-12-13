import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeElectron } from './electron-mock'

let env: ReturnType<typeof makeElectron>
beforeEach(() => {
  vi.resetModules()
  env = makeElectron()
  vi.doMock('electron', () => env.electron)
})

const answer = (status: number, text: string) => ({ status, ok: status < 300, text: async () => text })
const soap = (inner: string) => `<?xml version="1.0"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>${inner}</soap:Body></soap:Envelope>`
const GAMES = soap(`<GetMyGamesResponse><GetMyGamesResult>
<XfccGame><id>101</id><white>Kishen</white><black>Ana &amp; Co</black><whiteElo>2100</whiteElo><blackElo>2050</blackElo><event>WS/M/123</event><site>ICCF</site><eventDate>2026-01-02</eventDate><round>1</round>
<timeControl>10/50</timeControl><result>Ongoing</result><myTurn>true</myTurn><hasWhite>true</hasWhite><drawOffered>false</drawOffered><setup>false</setup><fen></fen>
<moves>1.e4 c5</moves><message><![CDATA[Good luck <3]]></message><daysPlayer>30</daysPlayer><hoursPlayer>2</hoursPlayer><minutesPlayer>5</minutesPlayer><variant>chess</variant></XfccGame>
<XfccGame><id>102</id><white>Raj</white><black>Kishen</black><result>WhiteWins</result><myTurn>false</myTurn><hasWhite>false</hasWhite><drawOffered>true</drawOffered><setup>true</setup><fen>8/8/8/8/8/8/8/K6k w - - 0 1</fen><moves></moves><message>&#233;&#x41;</message></XfccGame>
</GetMyGamesResult></GetMyGamesResponse>`)

describe('Xfcc messages', () => {
  it('builds an envelope with escaped fields', async () => {
    const X = await import('../../src/main/xfcc')
    const e = X.envelope('GetMyGames', [['username', 'a<b'], ['password', `"x'&`], ['n', 3], ['b', true]])
    expect(e).toContain('<GetMyGames xmlns="http://www.bennedik.com/webservices/XfccBasic">')
    expect(e).toContain('<username>a&lt;b</username><password>&quot;x&apos;&amp;</password><n>3</n><b>true</b>')
  })

  it('reads the games, times, set-up positions and escapes', async () => {
    const X = await import('../../src/main/xfcc')
    const [a, b] = X.parseGames(GAMES)
    expect(a).toMatchObject({ id: '101', white: 'Kishen', black: 'Ana & Co', event: 'WS/M/123', date: '2026-01-02', result: 'Ongoing', myTurn: true, hasWhite: true, fen: '', moves: '1.e4 c5', message: 'Good luck <3', myTime: { days: 30, hours: 2, minutes: 5 }, opponentTime: null })
    expect(b).toMatchObject({ id: '102', result: 'WhiteWins', myTurn: false, hasWhite: false, drawOffered: true, fen: '8/8/8/8/8/8/8/K6k w - - 0 1', message: 'éA', whiteElo: '' })
    expect(X.parseGames(soap('<x/>'))).toEqual([])
  })

  it('finds a SOAP fault', async () => {
    const X = await import('../../src/main/xfcc')
    expect(X.soapFault(soap('<soap:Fault><faultcode>x</faultcode><faultstring>Bad login</faultstring></soap:Fault>'))).toBe('Bad login')
    expect(X.soapFault('<Fault></Fault>')).toBe('The server answered with an error.')
    expect(X.soapFault(GAMES)).toBeNull()
  })
})

describe('Xfcc calls', () => {
  it('gets the games with a SOAPAction header', async () => {
    const X = await import('../../src/main/xfcc')
    env.electron.net.fetch.mockResolvedValueOnce(answer(200, GAMES))
    const games = await X.getMyGames('https://cc.example/xfcc.asmx', 'me', 'pw')
    expect(games).toHaveLength(2)
    const [url, init] = env.electron.net.fetch.mock.calls[0]
    expect(url).toBe('https://cc.example/xfcc.asmx')
    expect(init.headers.SOAPAction).toBe('"http://www.bennedik.com/webservices/XfccBasic/GetMyGames"')
    expect(init.body).toContain('<username>me</username>')
  })

  it('explains what went wrong', async () => {
    const X = await import('../../src/main/xfcc')
    await expect(X.getMyGames('ftp://x', 'a', 'b')).rejects.toThrow('https://')
    env.electron.net.fetch.mockRejectedValueOnce(new Error('offline'))
    await expect(X.getMyGames('https://cc.example/x', 'a', 'b')).rejects.toThrow("Couldn't reach cc.example: offline")
    env.electron.net.fetch.mockResolvedValueOnce(answer(500, soap('<soap:Fault><faultstring>Server is busy</faultstring></soap:Fault>')))
    await expect(X.getMyGames('https://cc.example/x', 'a', 'b')).rejects.toThrow('Server is busy')
    env.electron.net.fetch.mockResolvedValueOnce(answer(404, 'Not found'))
    await expect(X.getMyGames('https://cc.example/x', 'a', 'b')).rejects.toThrow('The server answered 404')
  })

  it('sends a move and turns the answers into words', async () => {
    const X = await import('../../src/main/xfcc')
    const res = (r: string) => answer(200, soap(`<MakeAMoveResponse><MakeAMoveResult>${r}</MakeAMoveResult></MakeAMoveResponse>`))
    env.electron.net.fetch.mockResolvedValueOnce(res('Success'))
    await X.makeAMove('https://cc.example/x', 'me', 'pw', { gameId: '101', moveCount: 2, move: 'Nf3', offerDraw: true, message: 'Hi' })
    const body = env.electron.net.fetch.mock.calls[0][1].body
    expect(body).toContain('<gameId>101</gameId><resign>false</resign><acceptDraw>false</acceptDraw><movecount>2</movecount><myMove>Nf3</myMove><offerDraw>true</offerDraw><claimDraw>false</claimDraw><myMessage>Hi</myMessage>')
    env.electron.net.fetch.mockResolvedValueOnce(res('NotYourTurn'))
    await expect(X.makeAMove('https://cc.example/x', 'me', 'pw', { gameId: '1', moveCount: 1, move: 'e4' })).rejects.toThrow('It isn’t your move')
    env.electron.net.fetch.mockResolvedValueOnce(res('SomethingNew'))
    await expect(X.makeAMove('https://cc.example/x', 'me', 'pw', { gameId: '1', moveCount: 1, move: 'e4' })).rejects.toThrow('The server answered SomethingNew.')
    env.electron.net.fetch.mockResolvedValueOnce(res(''))
    await expect(X.makeAMove('https://cc.example/x', 'me', 'pw', { gameId: '1', moveCount: 1, move: 'e4' })).rejects.toThrow('The server gave no answer.')
  })
})

describe('Xfcc servers', () => {
  it('saves servers with sealed passwords, keeps a password when left blank, and removes them', async () => {
    const X = await import('../../src/main/xfcc')
    const S = await import('../../src/main/settings')
    expect(X.listServers()).toEqual([])
    const [a] = X.saveServer({ name: ' ICCF ', uri: ' https://cc.example/x ', user: ' me ', password: 'pw' })
    expect(a).toEqual({ id: a.id, name: 'ICCF', uri: 'https://cc.example/x', user: 'me', hasPassword: true })
    expect(S.loadSettings().xfcc![0].pass).toMatch(/^enc:/)
    const [b] = X.saveServer({ id: a.id, name: '', uri: 'https://cc.example/x', user: 'me2' })
    expect(b).toMatchObject({ id: a.id, name: 'cc.example', user: 'me2', hasPassword: true })
    expect(X.saveServer({ name: 'Other', uri: 'https://o.example', user: 'u' })).toHaveLength(2)
    expect(() => X.saveServer({ name: 'x', uri: 'cc.example', user: 'u' })).toThrow('https://')
    expect(() => X.saveServer({ name: 'x', uri: 'https://cc.example', user: ' ' })).toThrow('user name')
    expect(X.removeServer(a.id)).toHaveLength(1)
  })

  it('keeps a plain password without a keychain and treats a broken one as missing', async () => {
    env.electron.safeStorage.isEncryptionAvailable.mockReturnValue(false)
    const X = await import('../../src/main/xfcc')
    const S = await import('../../src/main/settings')
    X.saveServer({ name: 'A', uri: 'https://a.example', user: 'u', password: 'pw' })
    expect(S.loadSettings().xfcc![0].pass).toBe('raw:pw')
    S.saveSettings({ xfcc: [{ id: 'b', name: 'B', uri: 'https://b.example', user: 'u', pass: 'enc:' + Buffer.from('nope').toString('base64') }, { id: 'c', name: 'C', uri: 'https://c.example', user: 'u', pass: '' }] })
    expect(X.listServers().map((s) => s.hasPassword)).toEqual([false, false])
  })

  it('fetches every server and sends moves through the right one', async () => {
    const X = await import('../../src/main/xfcc')
    const [a] = X.saveServer({ name: 'A', uri: 'https://a.example', user: 'u', password: 'pw' })
    const S = await import('../../src/main/settings')
    S.saveSettings({ xfcc: [...S.loadSettings().xfcc!, { id: 'nopass', name: 'B', uri: 'https://b.example', user: 'u', pass: '' }] })
    env.electron.net.fetch.mockResolvedValueOnce(answer(200, GAMES))
    const all = await X.allGames()
    expect(all[0]).toMatchObject({ server: a.id })
    expect(all[0].games).toHaveLength(2)
    expect(all[1]).toEqual({ server: 'nopass', games: [], error: 'Enter your password for B again.' })
    env.electron.net.fetch.mockResolvedValueOnce(answer(200, soap('<MakeAMoveResult>Success</MakeAMoveResult>')))
    await X.sendMove(a.id, { gameId: '101', moveCount: 2, move: 'Nf3' })
    expect(env.electron.net.fetch.mock.calls[1][1].body).toContain('<password>pw</password>')
    await expect(X.sendMove('gone', { gameId: '1', moveCount: 1, move: 'e4' })).rejects.toThrow('no longer set up')
  })
})
