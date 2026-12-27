import { randomInt } from 'node:crypto'
import { z } from 'zod'
import { game } from '../config/game'
import type { Player, RoamWorld } from '../generated/prisma/client'
import type { Transaction } from './database'
import { fail, invalid } from './http'
import type { Relay } from './realtime'
import { expireRooms, openRoom } from './rooms'
import { floorMs, type Route } from './route'
import {
  type Battle, type Challenge, type Racer, type Seat,
  battle, challenge, holds, publicBattle, publicChallenge, publicSeat, running, withDriver,
} from './street-state'

const rules = game.roam
const showFor = 60_000
const keepFor = 600_000
const clockSlack = 2000
const tries = 3
export type Choice = Pick<Seat, 'car_id' | 'time_of_day' | 'color' | 'accepts'>

function shuffled<T>(list: T[]) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    const tmp = list[j]
    list[j] = list[i]
    list[i] = tmp
  }
  return list
}

/** One transaction holds the world row from load through save. State and notifications
 * refer to the same revision. Call publish only after the transaction commits. */
export class Street {
  private events: { event: string, payload: object }[] = []
  private evictions: bigint[] = []
  private expiredRooms: { code: string }[] = []
  private challenges: Challenge[] = []
  private battles: Battle[] = []
  private members = new Map<number, Seat>()
  private channel: string
  closed = false

  constructor(private tx: Transaction, readonly world: RoamWorld, readonly now: number) {
    this.channel = 'presence-roam.' + world.code
  }

  static async load(tx: Transaction, code: string, now: number, target?: bigint) {
    const [row] = await tx.$queryRaw<RoamWorld[]>`SELECT * FROM roam_worlds WHERE code = ${code} FOR UPDATE`
    if (!row) return
    const recent = { updated_at: { gte: new Date(now - showFor) } }
    const extra = target ? [{ id: target }] : []
    // The transaction has one pg connection. Load sibling collections in sequence.
    const members = await tx.roamMember.findMany({
      where: { roam_world_id: row.id }, include: withDriver, orderBy: { slot: 'asc' },
    })
    const battles = await tx.roamBattle.findMany({
      where: { roam_world_id: row.id, OR: [{ status: 'racing' }, recent, ...extra] }, orderBy: { id: 'asc' },
    })
    const challenges = await tx.roamChallenge.findMany({
      where: { roam_world_id: row.id, OR: [{ status: 'open' }, recent, ...extra] }, orderBy: { id: 'asc' },
    })
    const street = new Street(tx, row, now)
    try {
      street.battles = battles.map(battle)
      street.challenges = challenges.map(challenge)
      for (const m of members) street.members.set(Number(m.player_id), m)
    } catch (err) {
      // A damaged temporary scene cannot prevent other drivers from entering the city.
      // Never treat an unavailable database as a corrupted scene.
      if (!(err instanceof z.ZodError)) throw err
      console.warn('Closing an invalid temporary street scene.')
      await street.clear()
    }
    return street
  }

  get size() { return this.members.size }
  member(id: number) { return this.members.get(id) }

  async settle(keep?: number) {
    if (this.closed) return
    if (!this.size) return this.clear()
    for (const [id, m] of this.members) {
      if (id !== keep && m.seen_at.getTime() < this.now - rules.silent_ms) await this.unseat(id)
      if (this.closed) return
    }
    for (const c of this.challenges) {
      if (c.status === 'open' && c.expires_at_ms <= this.now) await this.decide(c, true)
    }
    for (const b of this.battles) {
      if (b.status === 'racing' && b.ends_at_ms <= this.now) await this.close(b)
    }
    const old = { roam_world_id: this.world.id, updated_at: { lt: new Date(this.now - keepFor) } }
    await this.tx.roamChallenge.deleteMany({ where: { ...old, status: { not: 'open' } } })
    await this.tx.roamBattle.deleteMany({ where: { ...old, status: { not: 'racing' } } })
  }

  private async clear() {
    await this.tx.roamWorld.delete({ where: { id: this.world.id } })
    this.closed = true
    this.events = []
  }

  private news(event: string, data: object) {
    this.world.rev++
    this.events.push({ event, payload: { rev: this.world.rev, ...structuredClone(data) } })
  }

  async save() {
    if (!this.closed && this.events.length) {
      await this.tx.roamWorld.update({ where: { id: this.world.id }, data: { rev: this.world.rev } })
    }
  }

  publish(relay: Relay) {
    for (const { code } of this.expiredRooms) relay.evict('presence-room.' + code)
    for (const { event, payload } of this.events) relay.publish(this.channel, event, payload)
    for (const id of this.evictions) relay.evict(this.channel, id)
    if (this.closed) relay.evict(this.channel)
  }

  seenBy(me: number) {
    const { code, city, rev } = this.world
    const recent = (row: { updated_at: Date | null }) => (row.updated_at?.getTime() ?? 0) >= this.now - showFor
    return {
      code, city, rev, channel: this.channel, me,
      members: [...this.members.values()].sort((a, b) => a.slot - b.slot).map(publicSeat),
      challenges: this.challenges.filter(c => c.status === 'open' ||
        (recent(c) && (Number(c.from_player_id) === me || c.asked.some(a => a.id === me))))
        .map(c => publicChallenge(c, me)),
      battles: this.battles.filter(b => b.status === 'racing' ||
        (recent(b) && b.racers.some(r => r.id === me))).map(publicBattle),
    }
  }

  async seat(player: Player, choice: Choice) {
    const id = Number(player.id)
    const old = this.member(id)
    if (old) await this.dropOut(id)
    let slot = 0
    const taken = new Set([...this.members.values()].map(s => s.slot))
    while (taken.has(slot)) slot++
    const data = { ...choice, seen_at: new Date(this.now), since_ms: BigInt(this.now), x: null, z: null }
    const seat = old
      ? await this.tx.roamMember.update({ where: { id: old.id }, data, include: withDriver })
      : await this.tx.roamMember.create({ data: {
          ...data, player_id: player.id, roam_world_id: this.world.id, slot, created_at: new Date(this.now),
        }, include: withDriver })
    this.members.set(id, seat)
    this.news('roam.member', { member: publicSeat(seat) })
    return this.seenBy(id)
  }

  async unseat(id: number) {
    const seat = this.member(id)
    if (!seat) return
    await this.tx.roamMember.delete({ where: { id: seat.id } })
    this.members.delete(id)
    this.evictions.push(seat.player_id)
    await this.dropOut(id)
    if (!this.size) return this.clear()
    this.news('roam.left', { id })
  }

  async alter(id: number, choice: Partial<Choice>) {
    const seat = this.member(id)!
    if (choice.car_id && choice.car_id !== seat.car_id && choice.color === undefined) choice.color = null
    const changed = (key: keyof Choice) => choice[key] !== undefined && choice[key] !== seat[key]
    const different = changed('color') || changed('car_id')
    if (different && this.racing(id)) fail(409, '対戦中は乗り物を変えられません')
    if (different || changed('accepts') || changed('time_of_day')) {
      const updated = await this.tx.roamMember.update({ where: { id: seat.id }, data: choice, include: withDriver })
      this.members.set(id, updated)
      this.news('roam.member', { member: publicSeat(updated) })
    }
  }

  async beat(id: number, x?: number | null, z?: number | null) {
    const round = (v: number) => Math.sign(v) * 10 * Math.round(Math.abs(v) / 10)
    const seat = this.member(id)!
    const place = x != null && z != null ? { x: round(x), z: round(z) } : {}
    await this.tx.roamMember.update({ where: { id: seat.id }, data: { seen_at: new Date(this.now), ...place } })
    Object.assign(seat, place)
  }

  private async dropOut(id: number) {
    for (const c of this.challenges) {
      if (c.status !== 'open') continue
      if (Number(c.from_player_id) === id) await this.end(c, 'withdrawn')
      else if (holds(c, id)) {
        const answer = c.asked.find(a => a.id === id)!
        answer.accept = false
        answer.at = null
        await this.decide(c)
      }
    }
    const b = this.racing(id)
    if (b) await this.out(b, id)
  }

  async ask(from: number, to: number[], time: string, route: Route | null, track_id: string | null) {
    if (to.includes(from)) fail(422, '自分に対戦は申し込めません')
    if (this.racing(from)) fail(409, '対戦中は申し込めません')
    if (this.challenges.some(c => c.status === 'open' && Number(c.from_player_id) === from)) {
      fail(409, 'すでに対戦を申し込んでいます')
    }
    if (this.challenges.some(c => holds(c, from))) fail(409, '届いている対戦依頼に先に返事をしてください')
    for (const id of to) {
      const other = this.member(id)
      if (!other) fail(409, 'その相手はもうこの街にいません')
      const { name } = other.player
      if (!other.accepts) fail(409, name + ' は対戦依頼を受け付けていません')
      if (this.racing(id)) fail(409, name + ' は対戦中です')
      if (this.challenges.some(c => holds(c, id))) fail(409, name + ' は別の対戦依頼に対応しています')
      this.checkCooldown(from, id, name)
    }
    const row = await this.tx.roamChallenge.create({ data: {
      roam_world_id: this.world.id, from_player_id: BigInt(from), kind: route ? 'sprint' : 'course',
      asked: to.map(id => ({ id, accept: null, at: null })), route: route ?? undefined, track_id, time_of_day: time,
      expires_at_ms: BigInt(this.now + rules.ask_ms), created_at: new Date(this.now), updated_at: new Date(this.now),
    } })
    const current = challenge(row)
    this.challenges.push(current)
    this.news('roam.challenge', { challenge: publicChallenge(current) })
  }

  private checkCooldown(from: number, to: number, name: string) {
    const recent = this.challenges.filter(c => Number(c.from_player_id) === from &&
      (c.updated_at?.getTime() ?? 0) >= this.now - rules.cooldown_ms)
    const answers = recent.flatMap(c => c.asked).filter(a => a.id === to && a.accept === false)
    const declined = Math.max(...answers.map(a => a.at ?? 0))
    const unanswered = recent.filter(c => c.asked.some(a => a.id === to && a.accept === null))
    const tried = unanswered.at(-tries)?.updated_at?.getTime() ?? 0
    const left = (t: number) => Math.ceil((t + rules.cooldown_ms - this.now) / 1000)
    const remaining = left(declined) > 0 ? left(declined) : left(tried)
    const why = left(declined) > 0 ? '断られたばかりです' : '続けて申し込んでいます'
    if (remaining > 0) fail(409, name + ' には' + why + '。あと' + remaining + '秒で申し込めます')
  }

  async answer(me: number, id: bigint, accept: boolean) {
    const c = this.challenges.find(c => c.id === id)
    const answer = c?.asked.find(a => a.id === me)
    if (!c || !answer) fail(404, 'この対戦依頼は見つかりません')
    if (c.status !== 'open') fail(409, 'この対戦依頼はもう終わっています')
    if (answer.accept !== null) fail(409, 'もう返事をしています')
    answer.accept = accept
    answer.at = this.now
    await this.decide(c)
  }

  async withdraw(me: number, id: bigint) {
    const c = this.challenges.find(c => c.id === id && Number(c.from_player_id) === me)
    if (!c) fail(404, 'この対戦依頼は見つかりません')
    if (c.status !== 'open') fail(409, 'この対戦依頼はもう終わっています')
    await this.end(c, 'withdrawn')
  }

  private async decide(c: Challenge, expired = false) {
    const pending = c.asked.some(a => a.accept === null)
    if (pending && !expired) return this.end(c, 'open')
    const host = this.member(Number(c.from_player_id))
    const yes = c.asked.filter(a => a.accept && this.member(a.id)).map(a => this.member(a.id)!)
    if (!host || !yes.length) return this.end(c, pending ? 'expired' : 'refused')
    if (c.kind === 'course' && c.track_id) {
      this.expiredRooms.push(...await expireRooms(this.tx, this.now))
      c.room_code = (await openRoom(this.tx, host.player_id, {
        track_id: c.track_id, time_of_day: c.time_of_day, car_id: host.car_id, color: host.color,
      })).code
      return this.end(c, 'accepted')
    }
    if (!c.route) return this.end(c, 'expired')
    const racers = shuffled([host, ...yes]).map(m => ({
      id: Number(m.player_id), name: m.player.name, car_id: m.car_id, color: m.color, slot: m.slot,
      finish_ms: null, retired: false, place: null,
    }))
    const start = this.now + rules.start_delay_ms
    const b = battle(await this.tx.roamBattle.create({ data: {
      roam_world_id: this.world.id, seed: randomInt(1, 2 ** 31), racers,
      time_of_day: c.time_of_day, route: c.route, start_at_ms: BigInt(start),
      ends_at_ms: BigInt(start + 60_000 + Math.floor(c.route.length_m * 1000 / rules.slowest_mps)),
      created_at: new Date(this.now), updated_at: new Date(this.now),
    } }))
    this.battles.push(b)
    c.battle_id = b.id
    await this.end(c, 'accepted')
    this.news('roam.battle', { battle: publicBattle(b) })
  }

  private async end(c: Challenge, status: string) {
    c.status = status
    c.updated_at = new Date(this.now)
    const { asked, room_code, battle_id, updated_at } = c
    await this.tx.roamChallenge.update({ where: { id: c.id }, data: { status, asked, room_code, battle_id, updated_at } })
    this.news('roam.challenge', { challenge: publicChallenge(c) })
  }

  private racing(id: number) {
    return this.battles.find(b => b.status === 'racing' && b.racers.some(r => r.id === id && running(r)))
  }

  private race(me: number, id: bigint): [Battle, Racer] {
    const b = this.battles.find(b => b.id === id)
    const racer = b?.racers.find(r => r.id === me)
    if (!b || !racer) fail(404, 'この対戦は見つかりません')
    return [b, racer]
  }

  async finish(me: number, id: bigint, time: number) {
    const [b, r] = this.race(me, id)
    if (r.finish_ms !== null) return
    if (b.status !== 'racing' || r.retired) fail(409, 'この対戦はもう終わっています')
    if (time < floorMs(r.car_id, b.route.length_m) || time > this.now - Number(b.start_at_ms) + clockSlack) {
      invalid('time_ms', 'このタイムは受け付けられません')
    }
    if (b.racers.every(r => r.finish_ms === null)) {
      b.ends_at_ms = BigInt(Math.min(Number(b.ends_at_ms), this.now + Math.max(rules.close_ms, Math.floor(time / 2))))
    }
    r.finish_ms = time
    await this.check(b)
  }

  async retire(me: number, id: bigint) {
    const [b, racer] = this.race(me, id)
    if (b.status === 'racing' && running(racer)) await this.out(b, me)
  }

  private async out(b: Battle, id: number) {
    if (this.now < b.start_at_ms) b.racers = b.racers.filter(r => r.id !== id)
    else b.racers.find(r => r.id === id)!.retired = true
    await this.check(b)
  }

  private async check(b: Battle) {
    const left = b.racers.filter(running).length
    if (!left || (left === 1 && b.racers.every(r => r.finish_ms === null))) await this.close(b)
    else await this.record(b)
  }

  private async record(b: Battle) {
    b.updated_at = new Date(this.now)
    const { status, racers, ends_at_ms, updated_at } = b
    await this.tx.roamBattle.update({ where: { id: b.id }, data: { status, racers, ends_at_ms, updated_at } })
    this.news('roam.battle', { battle: publicBattle(b) })
  }

  private async close(b: Battle) {
    const times = b.racers.flatMap(r => r.finish_ms === null ? [] : [r.finish_ms])
    const left = b.racers.filter(running)
    for (const racer of b.racers) {
      const finish = racer.finish_ms
      if (finish !== null) racer.place = 1 + times.filter(time => time < finish).length
      else if (!times.length && left.length === 1 && left[0] === racer && b.racers.length > 1) racer.place = 1
      else if (this.now >= b.start_at_ms) racer.retired = true
    }
    const winners = b.racers.filter(r => r.place === 1).map(r => BigInt(r.id))
    b.status = winners.length ? 'finished' : 'void'
    await this.record(b)
    if (!winners.length) return
    const others = b.racers.filter(r => r.place !== 1).map(r => BigInt(r.id))
    await this.tx.player.updateMany({ where: { id: { in: winners } }, data: { battle_wins: { increment: 1 } } })
    await this.tx.player.updateMany({ where: { id: { in: others } }, data: { battle_losses: { increment: 1 } } })
    for (const seat of this.members.values()) {
      if (winners.includes(seat.player_id)) seat.player.battle_wins++
      else if (others.includes(seat.player_id)) seat.player.battle_losses++
      else continue
      this.news('roam.member', { member: publicSeat(seat) })
    }
  }
}
