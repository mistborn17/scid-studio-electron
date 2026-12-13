#!/usr/bin/env node
// Records how many times each release file was downloaded, and the repo's visits and clones.
//
//   node scripts/track-downloads.mjs           prints the totals now
//   node scripts/track-downloads.mjs stats     also adds today's numbers to stats/*.csv and
//                                              rewrites stats/README.md (the Download stats
//                                              workflow runs this every day)
//
// Every `brew install` and manual download counts as a download of a release file. GitHub keeps
// download counts forever, but visits and clones only for 14 days, so the workflow saves them
// daily. Visits and clones need a token with push access in TRAFFIC_TOKEN (GitHub doesn't
// give them to the workflow's own token); without it only downloads are recorded.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const repo = process.env.GITHUB_REPOSITORY || 'mistborn17/scid-studio-electron'
const outDir = process.argv[2]
const today = new Date().toISOString().slice(0, 10)

async function gh(path, token) {
  const r = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'scid-studio-stats', ...(token ? { Authorization: `Bearer ${token}` } : {}) }
  })
  if (!r.ok) throw new Error(`GitHub answered ${r.status} for ${path}`)
  return r.json()
}

function readCsv(file) {
  if (!existsSync(file)) return []
  const [head, ...lines] = readFileSync(file, 'utf8').trim().split('\n')
  const keys = head.split(',')
  return lines.filter(Boolean).map((l) => Object.fromEntries(l.split(',').map((v, i) => [keys[i], v])))
}

function writeCsv(file, keys, rows) {
  writeFileSync(file, [keys.join(','), ...rows.map((r) => keys.map((k) => r[k] ?? '').join(','))].join('\n') + '\n')
}

const sum = (xs) => xs.reduce((a, b) => a + b, 0)

// Releases come newest first, 100 to a page.
const releases = []
for (let page = 1; ; page++) {
  const batch = await gh(`/releases?per_page=100&page=${page}`, process.env.GITHUB_TOKEN)
  releases.push(...batch)
  if (batch.length < 100) break
}
const assets = releases.flatMap((r) => r.assets.map((a) => ({ date: today, tag: r.tag_name, asset: a.name, downloads: a.download_count })))
const total = sum(assets.map((a) => a.downloads))

let traffic = null
if (process.env.TRAFFIC_TOKEN) {
  try {
    const [views, clones] = await Promise.all([gh('/traffic/views', process.env.TRAFFIC_TOKEN), gh('/traffic/clones', process.env.TRAFFIC_TOKEN)])
    traffic = { views, clones }
  } catch (e) {
    console.warn(`Visits and clones were skipped: ${e.message}`)
  }
}

console.log(`Downloads: ${total}`)
for (const r of releases) {
  const files = r.assets.map((a) => `${a.name} ${a.download_count}`).join(', ')
  console.log(`  ${r.tag_name}: ${sum(r.assets.map((a) => a.download_count))} (${files || 'no files'})`)
}
if (traffic) console.log(`Last 14 days: ${traffic.views.count} visits by ${traffic.views.uniques} people, ${traffic.clones.count} clones by ${traffic.clones.uniques}`)

if (outDir) {
  mkdirSync(outDir, { recursive: true })

  // Downloads: one row per file per day. A second run on the same day replaces that day's rows.
  const dlFile = join(outDir, 'downloads.csv')
  const dl = readCsv(dlFile).filter((r) => r.date !== today).concat(assets)
  writeCsv(dlFile, ['date', 'tag', 'asset', 'downloads'], dl)

  // Visits and clones: one row per day. GitHub's last 14 days replace what was saved for them.
  const trFile = join(outDir, 'traffic.csv')
  const days = new Map(readCsv(trFile).map((r) => [r.date, r]))
  if (traffic) {
    const day = (t) => t.timestamp.slice(0, 10)
    for (const v of traffic.views.views) days.set(day(v), { ...(days.get(day(v)) ?? { date: day(v) }), views: v.count, unique_views: v.uniques })
    for (const c of traffic.clones.clones) days.set(day(c), { ...(days.get(day(c)) ?? { date: day(c) }), clones: c.count, unique_clones: c.uniques })
    writeCsv(trFile, ['date', 'views', 'unique_views', 'clones', 'unique_clones'], [...days.values()].sort((a, b) => a.date.localeCompare(b.date)))
  }

  // The summary page: totals now, and how they changed over the last week and month.
  const totalOn = new Map()
  for (const r of dl) totalOn.set(r.date, (totalOn.get(r.date) ?? 0) + Number(r.downloads))
  const before = (n) => {
    const cut = new Date(Date.now() - n * 86400000).toISOString().slice(0, 10)
    const dates = [...totalOn.keys()].filter((d) => d <= cut).sort()
    return dates.length ? totalOn.get(dates[dates.length - 1]) : 0
  }
  const since = (n) => {
    const cut = new Date(Date.now() - n * 86400000).toISOString().slice(0, 10)
    const rows = [...days.values()].filter((r) => r.date > cut)
    return { views: sum(rows.map((r) => Number(r.views || 0))), clones: sum(rows.map((r) => Number(r.clones || 0))) }
  }
  const month = since(30)
  const lines = [
    '# Download stats',
    '',
    `Updated ${today} by the Download stats workflow. Every \`brew install\` and manual download counts as a download of a release file.`,
    '',
    `- **All downloads:** ${total}`,
    `- **Last 7 days:** ${total - before(7)}`,
    `- **Last 30 days:** ${total - before(30)}`,
    days.size ? `- **Visits and clones, last 30 days:** ${month.views} visits, ${month.clones} clones` : '- **Visits and clones:** not recorded. Add a token with push access as the TRAFFIC_TOKEN secret to record them.',
    '',
    '| Release | Downloads | Files |',
    '|---|---:|---|',
    ...releases.map((r) => `| ${r.tag_name} | ${sum(r.assets.map((a) => a.download_count))} | ${r.assets.map((a) => `${a.name}: ${a.download_count}`).join('<br>')} |`),
    '',
    'The day-by-day numbers are in [downloads.csv](downloads.csv)' + (days.size ? ' and [traffic.csv](traffic.csv).' : '.'),
    ''
  ]
  writeFileSync(join(outDir, 'README.md'), lines.join('\n'))
}
