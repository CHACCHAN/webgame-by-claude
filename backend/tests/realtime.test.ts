import { createHmac } from 'node:crypto'
import { afterEach, expect, test } from 'bun:test'
import { serve } from '../src/server'
import { harness, isolatedDatabase } from './support'

const db = await isolatedDatabase()
const env = { REALTIME_KEY: 'test-key', REALTIME_SECRET: 'test-signing-key' }
const channel = 'presence-room.ABCD'
const endpoint = '/broadcasting/auth'
const clients: WebSocket[] = []

async function fixture() {
  const h = harness(db, env)
  const a = await h.guest('A'), b = await h.guest('B'), c = await h.guest('C')
  const room = await db.room.create({ data: {
    host_player_id: a.id, code: 'ABCD', track_id: 'oboro-downhill',
    seats: { create: [a, b].map(({ id }, slot) => ({ player_id: id, slot, car_id: 's15' })) },
  } })
  return { ...h, a, b, c, room }
}

function socket(port: number) {
  const ws = new WebSocket('ws://127.0.0.1:' + port + '/app/' + env.REALTIME_KEY + '?protocol=7')
  clients.push(ws)
  const messages: any[] = []
  let waiting: (() => void) | undefined
  ws.onmessage = e => {
    messages.push(JSON.parse(String(e.data)))
    waiting?.()
  }
  const read = async (event: string) => {
    if (!messages.length) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('Missing ' + event)), 3000)
        waiting = () => { clearTimeout(timer); waiting = undefined; resolve() }
      })
    }
    const result = messages.shift()
    expect(result.event).toBe(event)
    return result
  }
  function send(event: string, data: unknown, extra: object = {}) {
    ws.send(JSON.stringify({ event, data, channel, ...extra }))
  }
  async function auth(client: Awaited<ReturnType<typeof fixture>>, token: string) {
    const socket_id = JSON.parse((await read('pusher:connection_established')).data).socket_id
    return client.json(200, 'POST', endpoint, { socket_id, channel_name: channel }, token)
  }
  return { ws, read, send, auth }
}

afterEach(() => { for (const ws of clients.splice(0)) ws.close() })

test('channel authorization signs the exact presence data and is limited to members', async () => {
  const { a, c, json } = await fixture()
  const query = { channel_name: channel, socket_id: '123.456' }
  const { auth, channel_data } = await json(200, 'POST', endpoint, query, a.token)
  const signature = createHmac('sha256', env.REALTIME_SECRET).update('123.456:' + channel + ':' + channel_data).digest('hex')
  expect(auth).toBe(env.REALTIME_KEY + ':' + signature)
  expect(JSON.parse(channel_data)).toEqual({ user_id: String(a.id), user_info: { name: 'A', car_id: 's15', slot: 0 } })
  await json(401, 'POST', endpoint, query)
  await json(403, 'POST', endpoint, query, c.token)
  await json(403, 'POST', endpoint, { ...query, channel_name: 'other' }, a.token)
  await json(422, 'POST', endpoint, { ...query, socket_id: 'not.a.number' }, a.token)
})

test('real sockets send presence and client packets only to peers with the verified sender', async () => {
  const h = await fixture()
  const server = serve(h.services, '127.0.0.1', 0)
  const port = server.port!
  try {
    expect((await fetch('http://127.0.0.1:' + port + '/api/health')).status).toBe(200)
    const a = socket(port)
    const one = await a.auth(h, h.a.token)
    a.send('pusher:subscribe', { channel, ...one, auth: 'invalid' })
    await a.read('pusher:error')
    a.send('pusher:subscribe', { channel, ...one })
    expect((await a.read('pusher_internal:subscription_succeeded')).data.presence.count).toBe(1)
    const b = socket(port)
    await b.read('pusher:connection_established')
    b.send('pusher:subscribe', { channel, ...one })
    await b.read('pusher:error')
    const second = socket(port)
    second.send('pusher:subscribe', { channel, ...await second.auth(h, h.b.token) })
    expect((await second.read('pusher_internal:subscription_succeeded')).data.presence.count).toBe(2)
    expect((await a.read('pusher_internal:member_added')).data.user_id).toBe(String(h.b.id))
    b.send('client-state', [8])
    a.send('room.updated', { room: {} })
    a.send('client-state', [null, 'invalid'])
    a.send('client-state', [9], { channel: 'presence-room.ELSE' })
    a.send('client-say', [4])
    for (const [event, data] of [
      ['client-state', [1, 23, -78]], ['client-load', [82]], ['client-gun', [71, 1, 3]],
      ['client-browse', { car: 'supra', livery: '#f2c514' }],
    ] as const) {
      a.send(event, data, { user_id: '123' })
      expect(await second.read(event)).toEqual({ event, channel, data, user_id: String(h.a.id) })
    }
    a.send('pusher:ping', {})
    await a.read('pusher:pong')
    h.services.relay.publish(channel, 'room.updated', { room: { code: 'ABCD' } })
    await a.read('room.updated')
    await second.read('room.updated')
    h.services.relay.evict(channel, BigInt(h.b.id))
    expect((await a.read('pusher_internal:member_removed')).data.user_id).toBe(String(h.b.id))
    second.send('client-state', [1])
    second.send('pusher:ping', {})
    await second.read('pusher:pong')
    a.send('pusher:ping', {})
    await a.read('pusher:pong')
  } finally {
    await server.stop(true)
  }
})

test('the relay counts messages per socket and starts a fresh interval after a second', () => {
  const { relay } = harness(db, env).services
  const { websocket } = relay
  const receive = websocket.message!
  expect(websocket.maxPayloadLength).toBe(10_000)
  expect(websocket.backpressureLimit).toBe(256 * 1024)
  expect(websocket.closeOnBackpressureLimit).toBe(true)

  // Test the two sides of the boundary with local peers and no network traffic.
  const peer = () => {
    const data = relay.connect()
    const replies: string[] = []
    const socket = {
      data,
      sendText: (text: string) => replies.push(JSON.parse(text).event),
      close: (code: number, reason: string) => replies.push(`${code} ${reason}`),
    } as unknown as Parameters<typeof receive>[0]
    return { data, replies, ping: () => receive(socket, '{"event":"pusher:ping"}') }
  }
  const first = peer(), second = peer()
  first.data.count = 179
  first.ping()
  first.ping()
  second.ping()
  expect(first.replies).toEqual(['pusher:pong', '1008 Message limit'])
  expect(second.replies).toEqual(['pusher:pong'])
  second.data.count = 180
  second.data.window -= 1000
  second.ping()
  expect(second.data.count).toBe(1)
  expect(second.replies).toEqual(['pusher:pong', 'pusher:pong'])
})
