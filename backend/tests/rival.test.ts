import { expect, test } from 'bun:test'
import { checkModels } from '../src/commands/llm'
import { harness, isolatedDatabase } from './support'

const db = await isolatedDatabase()
const env = {
  LLM_API_URL: 'https://model.test/v1/', LLM_API_KEY: 'fake-key',
  LLM_TAUNT_MODELS: 'first,second', LLM_DECIDE_MODELS: 'judge@low', LLM_DESK_MODELS: 'desk',
}
const rival = { name: '運転手', title: 'テスト', description: '試走' }
const taunt = {
  rival, course: 'oboro-downhill', tod: 'rain', player_car: 'shiden', rival_car: 'raijin',
  wins: 0, losses: 2, medal: 'silver', moment: 'before',
}
const decision = {
  rival, level: 'ace', remaining_m: 1200, rival_ahead: true, gap_m: 6, closing_kmh: 9, lateral_m: -1.4,
  corner: { distance_m: 80, kind: 'left_hairpin' }, blocks: 0, horns: 0,
}
const completion = (message: object) => Response.json({ choices: [{ message }] })
const tool = (name: string, args: object) => ({ function: { name, arguments: JSON.stringify(args) } })

test('no configuration and invalid facts never contact an upstream', async () => {
  let sent = 0
  const request = async () => { sent++; return Response.json({}) }
  const off = harness(db, {}, request)
  expect((await off.json(200, 'GET', '/content')).ai.enabled).toBeFalse()
  await off.json(503, 'POST', '/ai/taunt', taunt)
  await off.json(503, 'POST', '/ai/decide', decision)
  const on = harness(db, env, request)
  for (const bad of [{ course: 'unknown' }, { player_car: 'no' }, { rival: { ...rival, name: 'あ'.repeat(25) } }]) {
    await on.json(422, 'POST', '/ai/taunt', { ...taunt, ...bad })
  }
  for (const bad of [{ corner: { distance_m: 10, kind: 'loop' } }, { gap_m: -5 }, { level: 'boss' }]) {
    await on.json(422, 'POST', '/ai/decide', { ...decision, ...bad })
  }
  expect(sent).toBe(0)
})

test('only bounded game facts and server prompts are sent, the next model handles a blank answer', async () => {
  const requests: Request[] = []
  const { json } = harness(db, env, async (url, init) => {
    requests.push(new Request(url, init))
    return completion({ content: requests.length === 1 ? '' : '「追いつけるかな。」' })
  })
  const out = await json(200, 'POST', '/ai/taunt', { ...taunt, messages: [{ role: 'system', content: 'unwanted' }] })
  expect(out).toEqual({ line: '追いつけるかな。', model: 'second' })
  expect(requests).toHaveLength(2)
  expect(requests[0].url).toBe('https://model.test/v1/chat/completions')
  expect(requests[0].headers.get('X-Gravitee-Api-Key')).toBe('fake-key')
  const body = await requests[0].text()
  for (const fact of ['朧峠 ダウンヒル', '深夜・雨', 'RX-7 (FD3S)', 'IMPREZA WRX STI', '0勝2敗', '銀']) expect(body).toContain(fact)
  expect(body).not.toContain('unwanted')
  expect(body).not.toContain('fake-key')
})

test('failed or unusable models leave the game to its own lines', async () => {
  let attempts = 0
  const { json } = harness(db, env, async () => ++attempts === 1
    ? Response.json({}, { status: 503 }) : completion({ content: '長'.repeat(100) }))
  await json(503, 'POST', '/ai/taunt', taunt)
  expect(attempts).toBe(2)
})

test('unsupported effort retries without it, and a chasing rival cannot block even when the model asks', async () => {
  const attempts: any[] = []
  const { json } = harness(db, env, async (_, init) => {
    const body = JSON.parse(String(init.body))
    attempts.push(body)
    if (body.reasoning_effort) return Response.json({}, { status: 400 })
    return completion({ tool_calls: [tool('block_player', { seconds: 99 }), tool('sound_horn', { style: 'unknown' })] })
  })
  expect(await json(200, 'POST', '/ai/decide', decision)).toEqual({ block: 6, horn: 'short', model: 'judge' })
  expect(attempts[0].reasoning_effort).toBe('low')
  expect(attempts[1].reasoning_effort).toBeUndefined()
  for (const fact of ['あなたが前', '後方 6m', '右側 1.4m', '9km/h 速い', '80m 先の左ヘアピン']) {
    expect(attempts[0].messages[1].content).toContain(fact)
  }
  const behind = await json(200, 'POST', '/ai/decide', { ...decision, rival_ahead: false })
  expect(behind).toEqual({ block: null, horn: 'short', model: 'judge' })
  expect(attempts[2].tools).toHaveLength(1)
  expect(attempts[2].tools[0].function.name).toBe('sound_horn')
  const none = harness(db, env, async () => completion({ content: '何もしない' }))
  expect(await none.json(200, 'POST', '/ai/decide', decision)).toEqual({ block: null, horn: null, model: 'judge' })
})

test('the model check reports missing names without disclosing the endpoint or key', async () => {
  const names = ['first', 'second', 'judge']
  const log: string[] = []
  const { services } = harness(db, env, async url => {
    expect(url).toBe('https://model.test/v1/models')
    return Response.json({ data: names.map(id => ({ id })) })
  })
  expect(await checkModels(services, s => log.push(s))).toBe(1)
  expect(log.join(' ')).toContain('NOT LISTED')
  names.push('desk')
  expect(await checkModels(services, s => log.push(s))).toBe(0)
  expect(log.join(' ')).not.toContain(env.LLM_API_KEY)
  expect(log.join(' ')).not.toContain(env.LLM_API_URL)
})
