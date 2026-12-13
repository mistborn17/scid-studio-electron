#!/usr/bin/env node
// A tiny UCI engine for tests. It prints a few lines for each search and stops on "stop".
const rl = require('readline').createInterface({ input: process.stdin })
const out = (s) => process.stdout.write(s + '\n')
let searching = false
let fen = ''
rl.on('line', (line) => {
  const cmd = line.trim()
  if (cmd === 'uci') {
    out('id name FakeFish 1')
    out('option name Threads type spin default 1 min 1 max 64')
    out('option name Hash type spin default 16 min 1 max 1024')
    out('option name MultiPV type spin default 1 min 1 max 8')
    out('option name Ponder type check default false')
    out('option name weird line without a type')
    out('uciok')
  } else if (cmd === 'isready') {
    out('readyok')
  } else if (cmd === 'go infinite') {
    searching = true
    out('info string starting')
    out('info depth 1 seldepth 2 multipv 1 score cp 25 nodes 1200 nps 5000 time 3 pv e2e4 e7e5')
    out('info depth 1 multipv 2 score mate 3 nodes 1300 pv d2d4')
    out('info depth 2 multipv 1 score cp 30 lowerbound nodes 1400 pv e2e4')
    out('info depth 2 multipv 1 score cp 31 upperbound pv e2e4')
  } else if (cmd.startsWith('position fen ')) {
    fen = cmd.slice(13)
  } else if (cmd.startsWith('go movetime ')) {
    if (fen === 'die') process.exit(1)
    if (fen === 'mate') { out('info depth 3 score mate 2 pv h5f7'); out('bestmove (none)'); return }
    if (fen === 'odd') { out('info depth x score wdl 1 2 3'); out('bestmove'); return }
    out('info depth 5 multipv 1 score cp 40 pv e2e4')
    out('info depth 6 multipv 2 score cp 10 pv d2d4')
    out('info depth 6 score cp 41 lowerbound pv e2e4')
    out('info depth 7 score cp 42 pv g1f3')
    out('bestmove g1f3')
  } else if (cmd === 'stop') {
    if (searching) { searching = false; out('bestmove e2e4') }
  } else if (cmd === 'quit') {
    process.exit(0)
  }
})
