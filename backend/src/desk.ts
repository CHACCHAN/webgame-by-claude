import { z } from 'zod'
import { session } from './auth'
import { version } from './catalog'
import { chars, cut } from './config'
import type { Transaction } from './database'
import { deskFacts, type Facts, instructions, reportTool } from './desk-context'
import { completion } from './gateway'
import { ApiError, type Api, type Ctx, type Services, body, fail, hash, limit, send } from './http'
import { clean, fileReport, kinds, severities } from './reports'

const facts = z.record(z.string(), z.unknown()).nullish()
const bounded = (n: number) => z.string().refine(text => chars(text) <= n).transform(text => clean(text, n, true))
const form = z.object({ kind: z.enum(kinds), text: bounded(2000), facts })
const message = z.strictObject({ role: z.enum(['user', 'assistant']), content: bounded(1200) })
const chat = z.object({ messages: z.array(message).min(1).max(16), facts })
const unavailable = 'AI窓口はいま応答できません。フォームから報告・要望を送れます。'
const closed = '窓口は現在受け付けていません。'
const reportsFull = '短い時間に多くの報告が送られました。しばらく時間をおいてからお試しください。'
const acknowledgement = { bug: '不具合の報告', request: 'ご要望', other: 'ご連絡' }

/** Cost and filing quotas must survive an API process restart. Consume related
 * windows in a transaction so a rejection cannot deplete another allowance. */
async function quota(tx: Transaction, key: string, now: number, seconds: number, max: number, error: string) {
  const instant = new Date(now)
  const rows = await tx.$executeRaw`
    INSERT INTO runtime_entries AS e (key, count, expires_at)
    VALUES (${key}, 1, ${new Date(now + seconds * 1000)})
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN e.expires_at <= ${instant} THEN 1 ELSE e.count + 1 END,
      expires_at = CASE WHEN e.expires_at <= ${instant} THEN EXCLUDED.expires_at ELSE e.expires_at END
    WHERE e.count < ${max} OR e.expires_at <= ${instant}`
  if (!rows) fail(429, error)
}

type Report = { kind?: unknown, severity?: unknown, title?: unknown, body?: unknown }

async function keep(c: Ctx, services: Services, details: Facts, report: Report, ai?: { model: string, said: string[] }) {
  const { db, config: { auth, desk } } = services
  const now = services.now?.() ?? Date.now()
  const kind = kinds.find(k => k === report.kind) ?? 'other'
  const account = auth.enabled && c.req.header('X-Touge-Client') && await session(c, db)
  const id = await db.$transaction(async tx => {
    await quota(tx, 'report:' + hash(c.var.ip), now, 3600, desk.reportsPerHour, reportsFull)
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('touge:desk-writer'))`
    try {
      return fileReport(desk, {
        via: ai ? 'ai' : 'form', kind, severity: severities.find(s => s === report.severity) ?? null,
        title: clean(report.title, 80) || '（無題）', body: clean(report.body, 2000, true), version,
        who: account ? { type: 'member', player_id: Number(account.player_id) } : { type: 'guest' },
        facts: details, ...ai,
      }, now)
    } catch {
      fail(503, '報告を保存できませんでした。時間をおいてもう一度お試しください。')
    }
  })
  return { id, kind }
}

function said(messages: z.infer<typeof message>[]) {
  const result: string[] = []
  let remaining = 4000
  for (const item of messages.filter(m => m.role === 'user').slice(-6).reverse()) {
    if (remaining <= 0) break
    const text = cut(item.content, remaining)
    result.unshift(text)
    remaining -= chars(text)
  }
  return result
}

async function answer(services: Services, details: Facts, messages: z.infer<typeof message>[]) {
  const { desk } = services.config
  const until = performance.now() + 24000
  const request = {
    max_tokens: desk.maxTokens, tools: [reportTool],
    messages: [{ role: 'system', content: instructions(details) }, ...messages],
  }
  for (const model of desk.models) {
    const spec = desk.effort && !model.includes('@') ? model + '@' + desk.effort : model
    const result = await completion(services, spec, request, desk.timeout, until)
    if (!result) continue
    const report = result.calls.find(call => call.name === 'file_report')?.args
    const text = clean(result.text, 1200, true)
    if (report || text) return { text, report, model: result.model }
  }
  fail(503, unavailable)
}

export function registerDesk(api: Api, services: Services) {
  const { config: { desk, llm }, db } = services
  let active = 0
  api.post('/desk/report', limit('form', 60), async c => {
    if (!desk.enabled) fail(404, closed)
    const data = await body(c, form)
    if (chars(data.text) < 4) fail(422, '内容を入力してください。')
    const details = deskFacts(data.facts, c.req.header('user-agent'))
    const filed = await keep(c, services, details, { kind: data.kind, body: data.text, title: data.text.split('\n')[0] })
    return send(c, { filed }, 201)
  })

  api.post('/desk/chat', async c => {
    if (!desk.enabled) fail(404, closed)
    const { messages, facts } = await body(c, chat)
    if (messages.some(m => !m.content)) fail(422, '空のメッセージは送れません。')
    if (messages.reduce((total, m) => total + chars(m.content), 0) > 8000) fail(422, '会話が長すぎます。新しい会話を始めてください。')
    if (messages.at(-1)!.role !== 'user') fail(422, '最後のメッセージはプレイヤーのものでなければなりません。')
    if (!llm.enabled || !desk.models.length) fail(503, unavailable)
    const now = services.now?.() ?? Date.now()
    const ip = hash(c.var.ip)
    await db.$transaction(async tx => {
      await quota(tx, 'desk-m:' + ip, now, 60, desk.chatPerMinute, '質問が続いています。1分ほど待ってからもう一度お試しください。')
      await quota(tx, 'desk-d:' + ip, now, 86400, desk.chatPerDay, '本日のAI窓口の利用回数に達しました。報告・要望はフォームから送れます。')
      await quota(tx, 'desk-all', now, 86400, desk.chatTotalPerDay, 'AI窓口が混み合っています。報告・要望はフォームから送れます。')
    })
    if (active >= desk.concurrent) fail(429, '窓口が混み合っています。少し待ってからもう一度お試しください。')
    const details = deskFacts(facts, c.req.header('user-agent'))
    active++
    const result = await answer(services, details, messages).finally(() => { active-- })
    if (!result.report) return send(c, { reply: result.text })
    try {
      const filed = await keep(c, services, details, result.report, { model: result.model, said: said(messages) })
      return send(c, { reply: result.text || acknowledgement[filed.kind] + 'を受け付けました。開発者に伝えます。', filed })
    } catch (err) {
      const full = err instanceof ApiError && err.status === 429
      return send(c, { reply: full
        ? '報告の受け付けが続いたため、いまは記録できませんでした。しばらく時間をおいてからもう一度お送りください。'
        : '報告を記録できませんでした。お手数ですが「フォームで送る」からお送りください。' })
    }
  })
}
