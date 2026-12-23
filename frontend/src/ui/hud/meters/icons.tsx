import type { ReactNode } from 'react';
import { c, Lamp, type Frame } from './kit';

/**
 * The common symbols of a vehicle's telltales (ISO 2575), as strokes in a box of about ±6 units around (0, 0).
 */
const ICONS = {
  brake: <><circle r={3.3} /><path d="M-4.4,-3.6A5.6,5.6 0 0 0 -4.4,3.6M4.4,-3.6A5.6,5.6 0 0 1 4.4,3.6M0,-1.9V0.5M0,1.7V1.9" /></>,
  beam: <><path d="M0.6,-3.8H1.4A3.8,3.8 0 0 1 1.4,3.8H0.6Z" /><path d="M-1.2,-3H-5.4M-1.2,-1H-5.4M-1.2,1H-5.4M-1.2,3H-5.4" /></>,
  dipped: <><path d="M0.6,-3.8H1.4A3.8,3.8 0 0 1 1.4,3.8H0.6Z" /><path d="M-1.2,-3L-5,-1.6M-1.2,-1L-5,0.4M-1.2,1L-5,2.4M-1.2,3L-5,4.4" /></>,
  lights: <><path d="M-1.6,-3H-2.2A3,3 0 0 0 -2.2,3H-1.6ZM1.6,-3H2.2A3,3 0 0 1 2.2,3H1.6Z" /><path d="M-5.8,-3.4L-7.4,-4M-6.2,0H-8M-5.8,3.4L-7.4,4M5.8,-3.4L7.4,-4M6.2,0H8M5.8,3.4L7.4,4" /></>,
  left: <path d="M1,-4.2L-4.8,0L1,4.2V1.9H5V-1.9H1Z" />,
  right: <path d="M-1,-4.2L4.8,0L-1,4.2V1.9H-5V-1.9H-1Z" />,
  engine: <path d="M-3.4,-1.8H-1V-3.4M-2.4,-3.4H1.8M0.4,-3.4V-1.8H2.6L3.8,-0.6V0.4H5.2V-1.2M5.2,-1.2V3.2M5.2,1.8H3.8V2.6L2.6,3.6H-1.4L-3.4,1.8ZM-5.2,-1.2V2.2M-5.2,0.4H-3.4" />,
  oil: <path d="M-5.4,-1.6L-3,-0.6V2.8H2.6L5.4,-1.2L2,0.4H-3M-1.4,-1.2H0.8M-0.3,-1.2V0.4" />,
  battery: <path d="M-4.6,-2.2H4.6V3.2H-4.6ZM-3,-3.6H-1.4M1.4,-3.6H3M-3.2,0.2H-1.2M1.2,0.2H3.2M2.2,-0.8V1.2" />,
  belt: <><circle cx={-0.6} cy={-3.6} r={1.4} /><path d="M-3.6,4.4L-2.6,-0.4Q-0.6,-2 1.4,-0.4L2.4,4.4M-2.2,-1L3.4,3.4" /></>,
  door: <path d="M-2.4,-4.4H2.4V4.4H-2.4ZM-2.4,-1.6L-5.4,-2.6M2.4,-1.6L5.4,-2.6M-2.4,2L-5.4,1.2M2.4,2L5.4,1.2" />,
  slip: <><path d="M-3,-4H3L4,-0.8H-4ZM-4,-0.8H4V1.2H-4Z" /><path d="M-2.6,1.8Q-4,3 -2.6,4.4M2.6,1.8Q4,3 2.6,4.4" /></>,
  temp: <><path d="M-0.9,1V-3.8A0.9,0.9 0 0 1 0.9,-3.8V1A2,2 0 1 1 -0.9,1ZM0.9,-2.8H2.6M0.9,-0.8H2.6" /><path d="M-5.6,3.4Q-4.6,2.2 -3.6,3.4M3.6,3.4Q4.6,2.2 5.6,3.4" /></>,
  fuel: <path d="M-3.4,4V-3.8H1.2V4M-4.2,4H2M-2.4,-2.2H0.2V-0.2H-2.4ZM1.2,0H2.2V2.6Q3.4,3.8 3.8,2.4V-1.6L2.4,-3" />,
} satisfies Record<string, ReactNode>;
export type IconName = keyof typeof ICONS;

export const Icon = ({ k, x, y, s = 1, color, w = 1.1, fill }: { k: IconName; x: number; y: number; s?: number; color: string; w?: number; fill?: boolean }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} fill={fill ? color : 'none'} stroke={color} strokeWidth={w / Math.sqrt(s)} strokeLinecap="round" strokeLinejoin="round">{ICONS[k]}</g>
);

/** What a telltale stands for in this game; the others only come on at the lamps' check. */
export const telltale: Partial<Record<IconName, (f: Frame) => boolean>> = {
  brake: (f) => f.d.handbrake || f.d.hold,
  beam: (f) => f.d.lamps === 2,
  lights: (f) => f.d.lamps > 0,
  dipped: (f) => f.d.lamps === 1,
  slip: (f) => f.d.spin > 0.25,
};

/** A telltale lit over its dark place on the face. */
export const Telltale = ({ k, x, y, s = 1, tone, still }: { k: IconName; x: number; y: number; s?: number; tone: string; still?: boolean }) => (
  <Lamp x={x - 9 * s} y={y - 7 * s} w={18 * s} h={14 * s} on={telltale[k] ?? (() => false)} still={still}>
    <circle cx={x} cy={y} r={7 * s} fill={c(tone, 0.16)} />
    <Icon k={k} x={x} y={y} s={s} color={c(tone)} fill={k === 'left' || k === 'right'} />
  </Lamp>
);
