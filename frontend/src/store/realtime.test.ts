import type Pusher from 'pusher-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoamSocket } from '../game/roam/RoamSession';
import { ChannelRelay, roamSocket } from './realtime';

type Handler = (data: unknown, meta?: unknown) => void;
class Emitter {
  handlers = new Map<string, Handler[]>();
  bind(name: string, f: Handler) {
    this.handlers.set(name, [...(this.handlers.get(name) ?? []), f]);
    return this;
  }
  emit(name: string, data: unknown = null, meta?: unknown) {
    for (const f of this.handlers.get(name) ?? []) f(data, meta);
  }
}

/** pusher-js as `roamSocket` uses it: every connection has to be made by the test, a channel's subscription too. */
class FakePusher {
  channel = Object.assign(new Emitter(), { subscribed: false, sent: [] as [string, unknown][], trigger: (name: string, data: unknown) => !!this.channel.sent.push([name, data]) });
  connection = Object.assign(new Emitter(), { state: 'connecting' });
  tries = 1;
  subscriptions = 0;
  private to(state: string) {
    this.connection.state = state;
    if (state !== 'connected') this.channel.subscribed = false;
    this.connection.emit('state_change', { current: state });
  }
  subscribe() {
    this.subscriptions++;
    return this.channel;
  }
  connect() {
    this.tries++;
    this.to('connecting');
  }
  disconnect() {
    this.to('disconnected');
  }
  connected() {
    this.to('connected');
    this.channel.subscribed = true;
    this.channel.emit('pusher:subscription_succeeded');
  }
  lost() {
    this.to('connecting');
  }
}

let pusher: FakePusher, socket: RoamSocket, heard: string[];
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  pusher = new FakePusher();
  heard = [];
  socket = roamSocket(pusher as unknown as Pusher, 'presence-roam.ABCDE', {
    live: (on) => heard.push(on ? 'live' : 'lost'),
    refused: () => heard.push('refused'),
    event: (name, data, from) => heard.push(`${name} ${JSON.stringify(data)} ${from}`),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the channel of a street scene', () => {
  it('passes on the server\'s news and the members\' words, and carries the states', () => {
    pusher.connected();
    pusher.channel.emit('roam.left', { rev: 3, id: 7 });
    pusher.channel.emit('client-say', [2], { user_id: '12' });
    // (the sender's id is the server's word: without one it is nobody)
    pusher.channel.emit('client-say', [2]);
    expect(heard).toEqual(['live', 'roam.left {"rev":3,"id":7} 0', 'client-say [2] 12', 'client-say [2] 0']);
    const states: [number, number[]][] = [];
    socket.states.onReceive = (from, data) => states.push([from, data]);
    pusher.channel.emit('client-state', [1, 2, 3], { user_id: '12' });
    pusher.channel.emit('client-state', [1, 2, 3]);
    expect(states).toEqual([[12, [1, 2, 3]]]);
    expect(socket.states.ready).toBe(true);
    socket.states.send([4, 5]);
    expect(socket.send('client-say', [1])).toBe(true);
    expect(pusher.channel.sent).toEqual([['client-state', [4, 5]], ['client-say', [1]]]);
  });

  it('does not wait as long as pusher-js does when the server is away for a moment', () => {
    pusher.connected();
    vi.advanceTimersByTime(60_000);
    expect(pusher.tries).toBe(1);
    pusher.lost();
    expect(heard).toEqual(['live', 'lost']);
    expect(socket.send('client-say', [1])).toBe(false);
    // tries of 4, 6, 9, 13.5, 20 … at most 30 s
    const at: number[] = [];
    for (let t = 100; t <= 120_000; t += 100) {
      const before = pusher.tries;
      vi.advanceTimersByTime(100);
      if (pusher.tries > before) at.push(t / 1000);
    }
    expect(at.map((t, k) => Math.round((t - (at[k - 1] ?? 0)) * 10) / 10)).toEqual([4, 6, 9, 13.5, 20.3, 30, 30]);
    pusher.connected();
    expect(heard).toEqual(['live', 'lost', 'live']);
    // the next loss starts with short waits again
    pusher.lost();
    const tries = pusher.tries;
    vi.advanceTimersByTime(4100);
    expect(pusher.tries).toBe(tries + 1);
  });

  it('gives the first connection the same patience', () => {
    vi.advanceTimersByTime(4100);
    expect(pusher.tries).toBe(2);
    pusher.connected();
    vi.advanceTimersByTime(100_000);
    expect(pusher.tries).toBe(2);
    expect(heard).toEqual(['live']);
  });

  it('asks again when the server does not let it on the channel, and is quiet once closed', () => {
    pusher.connection.emit('state_change', { current: 'connected' });
    pusher.channel.emit('pusher:subscription_error');
    expect(heard).toEqual(['refused']);
    vi.advanceTimersByTime(3100);
    expect(pusher.subscriptions).toBe(2);
    pusher.lost();
    socket.close();
    const { tries, subscriptions } = pusher;
    pusher.channel.emit('pusher:subscription_error');
    pusher.channel.emit('roam.left', { rev: 3, id: 7 });
    vi.advanceTimersByTime(100_000);
    expect([pusher.tries, pusher.subscriptions]).toEqual([tries, subscriptions]);
    expect(heard).toEqual(['refused']);
  });
});

describe('the end of a connection', () => {
  it('comes a tick after the last word, which pusher-js still has to send', () => {
    pusher.connected();
    heard.length = 0;
    const state = () => pusher.connection.state;
    socket.states.send([1]);
    socket.close();
    expect(state()).toBe('connected');
    vi.advanceTimersByTime(1);
    expect(state()).toBe('disconnected');
    // (and nobody is told of a loss, nor does it connect anew)
    vi.advanceTimersByTime(60_000);
    expect([state(), heard]).toEqual(['disconnected', []]);
  });
});

describe('ChannelRelay', () => {
  it('tells a tank\'s shots from the states, and hears one channel at a time', () => {
    const relay = new ChannelRelay(), got: [number, number][] = [], one = new FakePusher().channel, two = new FakePusher().channel;
    relay.onReceive = (from, data) => got.push([from, data.length]);
    expect(relay.ready).toBe(false);
    relay.use(one as never);
    one.subscribed = true;
    expect(relay.ready).toBe(true);
    relay.send([71, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
    relay.send([4, 0]);
    expect(one.sent.map(([name]) => name)).toEqual(['client-gun', 'client-state']);
    one.emit('client-gun', [71, 1], { user_id: '3' });
    relay.use(two as never);
    one.emit('client-state', [1], { user_id: '3' });
    two.emit('client-state', [1, 2, 3], { user_id: '4' });
    relay.use(null);
    two.emit('client-state', [1], { user_id: '4' });
    relay.send([4, 0]);
    expect(got).toEqual([[3, 2], [4, 3]]);
    expect(relay.ready).toBe(false);
  });
});
