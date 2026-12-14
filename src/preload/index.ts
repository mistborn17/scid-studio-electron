import { contextBridge, ipcRenderer } from 'electron'

const inv = (ch: string) => (...args: unknown[]) => ipcRenderer.invoke(ch, ...args)
const on = (ch: string) => (cb: (...args: any[]) => void) => {
  const fn = (_e: unknown, ...args: any[]) => cb(...args)
  ipcRenderer.on(ch, fn)
  return () => { ipcRenderer.removeListener(ch, fn) }
}

const api = {
  platform: process.platform,
  scid: {
    version: inv('scid:version'),
    status: inv('scid:status'),
    bases: inv('scid:bases'),
    open: inv('scid:open'),
    create: inv('scid:create'),
    close: inv('scid:close'),
    list: inv('scid:list'),
    filterText: inv('scid:filterText'),
    game: inv('scid:game'),
    save: inv('scid:save'),
    importFile: inv('scid:importFile'),
    importText: inv('scid:importText'),
    tree: inv('scid:tree'),
    setDeleted: inv('scid:setDeleted'),
    setFlag: inv('scid:setFlag'),
    novelty: inv('scid:novelty'),
    ecoStats: inv('scid:ecoStats'),
    gameFlags: inv('scid:gameFlags'),
    customFlags: inv('scid:customFlags'),
    setCustomFlag: inv('scid:setCustomFlag'),
    cleanupInfo: inv('scid:cleanupInfo'),
    duplicates: inv('scid:duplicates'),
    players: inv('scid:players'),
    renamePlayer: inv('scid:renamePlayer'),
    classify: inv('scid:classify'),
    eco: inv('scid:eco'),
    compact: inv('scid:compact'),
    export: inv('scid:export')
  },
  dialog: {
    openBase: inv('dialog:openBase'),
    openPgn: inv('dialog:openPgn'),
    createBase: inv('dialog:createBase'),
    chooseEngine: inv('dialog:chooseEngine'),
    chooseBook: inv('dialog:chooseBook'),
    openMask: inv('dialog:openMask'),
    saveMask: inv('dialog:saveMask'),
    savePgn: inv('game:savePgn'),
    exportGame: inv('game:export'),
    saveReport: inv('report:save')
  },
  app: {
    samples: inv('app:samples'),
    revealFile: inv('app:revealFile'),
    pendingOpen: inv('app:pendingOpen'),
    openExternal: inv('app:openExternal')
  },
  settings: { get: inv('settings:get'), set: inv('settings:set'), importScidvspc: inv('settings:importScidvspc') },
  cc: { servers: inv('cc:servers'), saveServer: inv('cc:saveServer'), removeServer: inv('cc:removeServer'), games: inv('cc:games'), move: inv('cc:move'), mail: inv('cc:mail') },
  book: { lookup: inv('book:lookup') },
  eco: { book: inv('eco:book') },
  lichess: {
    explorer: inv('lichess:explorer'),
    setToken: inv('lichess:setToken'),
    hasToken: inv('lichess:hasToken'),
    account: inv('lichess:account'),
    games: inv('lichess:games'),
    sync: inv('lichess:sync'),
    defaultSyncBase: inv('lichess:defaultSyncBase'),
    tablebase: inv('lichess:tablebase'),
    wikibook: inv('lichess:wikibook'),
    onSynced: on('lichess:synced')
  },
  review: { evaluate: inv('review:eval'), stop: inv('review:stop'), workers: inv('review:workers') },
  play: { move: inv('play:move'), stop: inv('play:stop') },
  match: { move: inv('match:move'), stop: inv('match:stop') },
  repertoire: { load: inv('repertoire:load'), save: inv('repertoire:save') },
  daily: { load: inv('daily:load'), save: inv('daily:save') },
  mask: { load: inv('mask:load'), save: inv('mask:save') },
  puzzles: {
    status: inv('puzzles:status'),
    download: inv('puzzles:download'),
    cancel: inv('puzzles:cancel'),
    pick: inv('puzzles:pick'),
    online: inv('puzzles:online'),
    addMine: inv('puzzles:addMine'),
    removeMine: inv('puzzles:removeMine'),
    onProgress: on('puzzles:progress')
  },
  engine: {
    detect: inv('engine:detect'),
    analyse: inv('engine:analyse'),
    stop: inv('engine:stop'),
    quit: inv('engine:quit'),
    onUpdate: on('engine:update'),
    onStopped: on('engine:stopped')
  },
  onCommand: on('command'),
  onOpenPath: on('open-path'),
  onLog: on('log')
}

contextBridge.exposeInMainWorld('studio', api)
export type StudioApi = typeof api
