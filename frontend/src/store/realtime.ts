import Pusher, { type PresenceChannel } from 'pusher-js';
import { isGunEvent } from '../game/net/gunEvents';
import type { NetTransport } from '../game/net/transport';
import type { RoamHears, RoamSocket } from '../game/roam/RoamSession';

/**
 * The connection to the socket server (Laravel Reverb, Pusher protocol) for the rooms (`store/online.ts`) and the free
 * mode (`store/roam.ts`). Nothing of the page in it but what `pageSocket` says, so the tools use it from Node.
 */

export interface SocketAt {
  host: string;
  port: number;
  tls: boolean;
}

/** The game's own origin: nginx (and vite in development) passes `/app/` on to Reverb. */
export const pageSocket = (): SocketAt => {
  const tls = location.protocol === 'https:';
  return { host: location.hostname, port: Number(location.port || (tls ? 443 : 80)), tls };
};

/** `authorize`: asks the server whether this player may listen to a presence channel (`api.channelAuth`). */
export function openPusher(key: string, at: SocketAt, authorize: (socketId: string, channel: string) => Promise<{ auth: string; channel_data: string }>) {
  return new Pusher(key, {
    cluster: 'local',
    wsHost: at.host,
    wsPort: at.port,
    wssPort: at.port,
    forceTLS: at.tls,
    enabledTransports: ['ws', 'wss'],
    disableStats: true,
    channelAuthorization: {
      endpoint: '/api/broadcasting/auth',
      transport: 'ajax',
      customHandler: (params, callback) => {
        authorize(params.socketId, params.channelName)
          .then((auth) => callback(null, auth))
          .catch((e) => callback(e instanceof Error ? e : new Error(String(e)), null));
      },
    },
  });
}

const STATE_EVENT = 'client-state';
/**
 * a tank's shot or hit (`game/net/gunEvents.ts`: whole numbers, at most one shot per loading time and one hit per
 * shot from a member; every receiver checks what it hears before anything follows)
 */
const GUN_WIRE = 'client-gun';

/** what a client event comes with: the sender's player id, set by the server */
type From = { user_id?: string };

/**
 * Car states as client events on a presence channel: Reverb passes each on to the other members with the sender's
 * player id (`user_id`, set by the server from the channel auth, so nobody can speak for another). This object is all
 * the engine sees of the socket (`NetTransport`): a direct connection would be another one.
 */
export class ChannelRelay implements NetTransport {
  onReceive: ((from: number, data: number[]) => void) | null = null;
  private channel: PresenceChannel | null = null;

  get ready() {
    return !!this.channel?.subscribed;
  }

  send(data: number[]) {
    this.channel?.trigger(isGunEvent(data) ? GUN_WIRE : STATE_EVENT, data);
  }

  /** The channel to use from now on (null: none). */
  use(channel: PresenceChannel | null) {
    this.channel = channel;
    const hear = (data: number[], meta?: From) => {
      const id = Number(meta?.user_id);
      if (id && this.channel === channel) this.onReceive?.(id, data);
    };
    channel?.bind(STATE_EVENT, hear);
    channel?.bind(GUN_WIRE, hear);
  }
}

/** the server's news of a street scene (App\Services\RoamStreet) */
const ROAM_NEWS = ['roam.member', 'roam.left', 'roam.challenge', 'roam.battle'];
/** a subscription the server did not answer as it should is tried again after this long (ms) */
const SUBSCRIBE_AGAIN_MS = 3000;

/** A street scene's channel on a connection of its own (`RoamSession` opens one per stay and closes it). */
export function roamSocket(pusher: Pusher, name: string, hears: RoamHears): RoamSocket {
  const channel = pusher.subscribe(name) as PresenceChannel;
  const states = new ChannelRelay();
  states.use(channel);
  let live = false, closed = false;
  const set = (on: boolean) => {
    if (on === live || closed) return;
    live = on;
    hears.live(on);
  };
  channel.bind('pusher:subscription_succeeded', () => set(true));
  channel.bind('pusher:subscription_error', () => {
    if (closed) return;
    hears.refused();
    // (pusher-js leaves it at that until the connection is made anew)
    setTimeout(() => {
      if (!closed && !live) pusher.subscribe(name);
    }, SUBSCRIBE_AGAIN_MS);
  });
  // (pusher-js connects again by itself and subscribes anew)
  pusher.connection.bind('state_change', (s: { current: string }) => {
    if (s.current !== 'connected') set(false);
  });
  for (const event of ROAM_NEWS) channel.bind(event, (data: unknown) => closed || hears.event(event, data, 0));
  channel.bind('client-say', (data: unknown, meta?: From) => closed || hears.event('client-say', data, Number(meta?.user_id) || 0));
  return {
    states,
    send: (event, data) => live && !!channel.trigger(event, data),
    close() {
      closed = true;
      states.use(null);
      // (closing the connection takes the player off the channel: no unsubscribe before it, see `leaveRoom`)
      pusher.disconnect();
    },
  };
}
