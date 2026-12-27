import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import type { ServerWebSocket, WebSocketHandler } from 'bun'
import { z } from 'zod'
import { openCars } from './catalog'
import type { Config } from './config'
import { stringify } from './http'

interface Presence {
  user_id: string
  user_info: { name: string, car_id: string, slot: number }
}
interface Grant { channel: string, member: Presence, expires: number }
interface Peer {
  id: string
  grant?: Grant
  channel?: string
  member?: Presence
  window: number
  count: number
}
type Socket = ServerWebSocket<Peer>

const browse = z.object({
  car: z.string().refine(s => openCars.has(s)).nullable(),
  livery: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
}).strict()

function valid(event: string, data: unknown, city: boolean) {
  if (event === 'client-browse') return !city && browse.safeParse(data).success
  if (!Array.isArray(data) || !data.length || data.length > 128 || !data.every(Number.isSafeInteger)) return false
  if (event === 'client-say') return city && data.length === 1
  if (event === 'client-load') return !city && data.length === 1 && data[0] >= 0 && data[0] <= 100
  return event === 'client-state' || event === 'client-gun'
}

/** The subset of Pusher's presence protocol used by the two game modes.
 * Each connection belongs to one room or street. Only the HTTP authorization
 * step touches PostgreSQL. A connected race can continue during a DB outage. */
export class Relay {
  private peers = new Map<string, Socket>()
  private channels = new Map<string, Set<Socket>>()
  constructor(private config: Config['realtime']) {}

  get enabled() { return this.config.enabled }
  get path() { return '/app/' + this.config.key }

  connect(): Peer {
    return { id: randomInt(1, 1e9) + '.' + randomInt(1, 1e9), window: Date.now(), count: 0 }
  }

  has(channel: string, id: bigint) {
    for (const peer of this.channels.get(channel) ?? []) if (peer.data.member?.user_id === String(id)) return true
    return false
  }

  private signature(socket: string, channel: string, data: string) {
    const signature = createHmac('sha256', this.config.secret).update([socket, channel, data].join(':')).digest('hex')
    return this.config.key + ':' + signature
  }

  authorize(socket: string, channel: string, member: Presence) {
    const peer = this.peers.get(socket)
    if (peer) peer.data.grant = { channel, member, expires: Date.now() + 60_000 }
    const channel_data = stringify(member)
    return { channel_data, auth: this.signature(socket, channel, channel_data) }
  }

  publish(channel: string, event: string, data: unknown, from?: Socket) {
    const peers = this.channels.get(channel)
    if (!peers?.size) return
    const message = stringify({ channel, event, data, user_id: from?.data.member?.user_id })
    for (const peer of peers) if (peer !== from) peer.sendText(message)
  }

  /** Also invalidate an authorization signed just before a kick. */
  evict(channel: string, id?: bigint) {
    for (const peer of this.peers.values()) {
      const { grant, member } = peer.data
      if (grant?.channel === channel && (!id || grant.member.user_id === String(id))) peer.data.grant = undefined
      if (peer.data.channel === channel && (!id || member?.user_id === String(id))) this.leave(peer)
    }
  }

  private join(ws: Socket, message: Record<string, unknown>) {
    const { grant } = ws.data
    const { channel, channel_data, auth } = message
    if (!grant || grant.expires < Date.now() || channel !== grant.channel ||
        channel_data !== stringify(grant.member) || typeof auth !== 'string') return false
    const expected = Buffer.from(this.signature(ws.data.id, grant.channel, channel_data as string))
    if (expected.length !== Buffer.byteLength(auth) || !timingSafeEqual(expected, Buffer.from(auth))) return false
    this.leave(ws)
    ws.data.grant = undefined
    const peers = this.channels.get(grant.channel) ?? new Set<Socket>()
    const { user_id, user_info } = grant.member
    if (!this.has(grant.channel, BigInt(user_id))) {
      this.publish(grant.channel, 'pusher_internal:member_added', { user_id, user_info })
    }
    ws.data.channel = grant.channel
    ws.data.member = grant.member
    peers.add(ws)
    this.channels.set(grant.channel, peers)
    const hash = Object.fromEntries([...peers].map(p => [p.data.member!.user_id, p.data.member!.user_info]))
    const ids = Object.keys(hash)
    ws.sendText(stringify({ event: 'pusher_internal:subscription_succeeded', channel,
      data: { presence: { ids, hash, count: ids.length } },
    }))
    return true
  }

  private leave(ws: Socket) {
    const { channel, member } = ws.data
    if (!channel || !member) return
    const peers = this.channels.get(channel)
    peers?.delete(ws)
    ws.data.channel = undefined
    ws.data.member = undefined
    if (!peers?.size) this.channels.delete(channel)
    else if (!this.has(channel, BigInt(member.user_id))) {
      this.publish(channel, 'pusher_internal:member_removed', { user_id: member.user_id })
    }
  }

  readonly websocket: WebSocketHandler<Peer> = {
    data: {} as Peer,
    maxPayloadLength: 10_000,
    backpressureLimit: 256 * 1024,
    closeOnBackpressureLimit: true,
    idleTimeout: 90,
    open: ws => {
      this.peers.set(ws.data.id, ws)
      ws.sendText(stringify({ event: 'pusher:connection_established',
        data: stringify({ socket_id: ws.data.id, activity_timeout: 30 }),
      }))
    },
    close: ws => {
      this.leave(ws)
      this.peers.delete(ws.data.id)
    },
    message: (ws, raw) => {
      const now = Date.now()
      if (now - ws.data.window >= 1000) {
        ws.data.window = now
        ws.data.count = 0
      }
      // Normal packets arrive at 30 Hz, with short bursts for impacts.
      if (++ws.data.count > 180) return ws.close(1008, 'Message limit')
      if (typeof raw !== 'string') return
      let message
      try { message = JSON.parse(raw) } catch { return }
      if (!message || typeof message.event !== 'string') return
      const { event, channel, data } = message
      if (event === 'pusher:ping') {
        ws.sendText('{"event":"pusher:pong","data":{}}')
      } else if (event === 'pusher:subscribe') {
        if (!data || !this.join(ws, data)) ws.sendText(stringify({
          event: 'pusher:error', data: { code: 4009, message: 'Channel authorization failed.' },
        }))
      } else if (event === 'pusher:unsubscribe') {
        if (data?.channel === ws.data.channel) this.leave(ws)
        ws.data.grant = undefined
      } else if (ws.data.member && channel === ws.data.channel && valid(event, data, channel.startsWith('presence-roam.'))) {
        this.publish(channel, event, data, ws)
      }
    },
  }
}
