import { randomInt } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { basename, join } from 'node:path'
import { cut, type Config } from './config'

export const kinds = ['bug', 'request', 'other'] as const
export const severities = ['low', 'medium', 'high'] as const
export type Kind = typeof kinds[number]
const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const stamp = (time: number) => new Date(time).toISOString().slice(0, 19) + 'Z'

export function clean(value: unknown, max: number, lines = false) {
  if (typeof value !== 'string') return ''
  const text = value.replace(/\r\n?|\u2028|\u2029/g, '\n')
    .replace(/\n/g, lines ? '\n' : ' ').replace(/[^\P{C}\n]+/gu, ' ')
    .replace(/[ \t\u3000]{2,}/gu, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n')
  return cut(text.trim(), max).trim()
}

function archives(dir: string) {
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter(s => /^reports-\d{8}-\d{6}(-\d+)?\.jsonl$/.test(s))
    .sort((a, b) => a.slice(0, 23).localeCompare(b.slice(0, 23)) || sequence(a) - sequence(b))
    .map(s => join(dir, s))
}

const sequence = (name: string) => Number(name.slice(23).match(/^-(\d+)/)?.[1] || 0)

/** The HTTP layer holds the PostgreSQL desk writer lock across rotation and append. */
export function fileReport(desk: Config['desk'], report: object, now: number) {
  const id = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('')
  const line = JSON.stringify({ id, at: stamp(now), ...report }) + '\n'
  const path = join(desk.dir, 'reports.jsonl')
  mkdirSync(desk.dir, { recursive: true, mode: 0o770 })
  if (existsSync(path) && statSync(path).size + Buffer.byteLength(line) > desk.maxBytes) {
    const date = stamp(now).replace(/[-:Z]/g, '').replace('T', '-')
    const name = join(desk.dir, 'reports-' + date)
    // Reusing a number freed by rotation makes the newest file sort as the oldest.
    const last = archives(desk.dir).at(-1)
    const next = last?.startsWith(name) ? sequence(basename(last)) + 1 : 0
    const archive = name + (next ? '-' + next : '') + '.jsonl'
    if (existsSync(archive)) throw Error('Desk archive already exists')
    renameSync(path, archive)
    for (const old of archives(desk.dir).slice(0, -desk.keepFiles)) unlinkSync(old)
  }
  appendFileSync(path, line, { mode: 0o660 })
  return id
}

type Row = Record<string, unknown>
function* read(path: string): Generator<Row> {
  if (!existsSync(path)) return
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line) continue
    try {
      const row = JSON.parse(line)
      if (typeof row?.id === 'string') yield row
    } catch { /* Skip an incomplete line. */ }
  }
}

export function reports(dir: string) {
  const done = new Map<string, { at: string, note: string }>()
  for (const row of read(join(dir, 'done.jsonl'))) {
    done.set(clean(row.id, 12), { at: clean(row.at, 24), note: clean(row.note, 400) })
  }
  const rows = []
  for (const path of [...archives(dir), join(dir, 'reports.jsonl')]) {
    for (const r of read(path)) {
      const id = clean(r.id, 12)
      const who = r.who as Row | undefined
      const facts: Record<string, string | boolean | number> = Object.create(null)
      if (r.facts && typeof r.facts === 'object') {
        for (const [key, value] of Object.entries(r.facts)) {
          if (typeof value === 'string') facts[clean(key, 20)] = clean(value, 100)
          else if (typeof value === 'boolean' || Number.isSafeInteger(value)) facts[clean(key, 20)] = value
        }
      }
      rows.push({
        id, at: clean(r.at, 24), via: r.via === 'ai' ? 'ai' : 'form',
        kind: kinds.find(k => k === r.kind) ?? 'other', severity: severities.find(s => s === r.severity) ?? null,
        title: clean(r.title, 120), body: clean(r.body, 4000, true),
        said: Array.isArray(r.said) ? r.said.slice(0, 16).map(s => clean(s, 4000, true)) : [],
        version: clean(r.version, 16), model: clean(r.model, 60),
        who: who?.type === 'member' && Number.isSafeInteger(who.player_id)
          ? { type: 'member', player_id: Number(who.player_id) } : { type: 'guest' },
        facts, done: done.get(id) ?? null,
      })
    }
  }
  return rows
}

export function markDone(dir: string, id: string, note: string) {
  const row = { id, at: stamp(Date.now()), note: clean(note, 400) }
  appendFileSync(join(dir, 'done.jsonl'), JSON.stringify(row) + '\n', { mode: 0o660 })
}
