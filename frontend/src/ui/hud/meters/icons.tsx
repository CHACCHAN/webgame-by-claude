import type { ReactNode } from 'react';
import { c, Lamp, type Frame } from './kit';

/**
 * The common symbols of a vehicle's telltales (ISO 2575), as strokes in a box of about ±6 units around (0, 0).
 */
const ICONS = {
  brake: <><circle r={3.3} /><path d="M-4.4,-3.6A5.6,5.6 0 0 0 -4.4,3.6M4.4,-3.6A5.6,5.6 0 0 1 4.4,3.6M0,-1.900V0.5M0,1.700V1.900" /></>,
  beam: <><path d="M0.6,-3.800H1.4A3.8,3.8 0 0 1 1.4,3.800H0.600Z" /><path d="M-1.2,-3H-5.400M-1.2,-1H-5.400M-1.2,1H-5.400M-1.2,3H-5.4" /></>,
  dipped: <><path d="M0.6,-3.800H1.4A3.8,3.8 0 0 1 1.4,3.800H0.600Z" /><path d="M-1.2,-3L-5,-1.600M-1.2,-1L-5,0.400M-1.2,1L-5,2.400M-1.2,3L-5,4.4" /></>,
  lights: <><path d="M-1.6,-3H-2.200A3,3 0 0 0 -2.2,3H-1.600ZM1.6,-3H2.200A3,3 0 0 1 2.2,3H1.6Z" /><path d="M-5.8,-3.400L-7.4,-4M-6.2,0H-8M-5.8,3.400L-7.4,4M5.8,-3.400L7.4,-4M6.2,0H8M5.8,3.400L7.4,4" /></>,
  left: <path d="M1,-4.200L-4.8,0L1,4.200V1.900H5V-1.900H1Z" />,
  right: <path d="M-1,-4.200L4.8,0L-1,4.200V1.900H-5V-1.900H-1Z" />,
  engine: <path d="M-3.4,-1.800H-1V-3.400M-2.4,-3.400H1.8M0.4,-3.400V-1.800H2.6L3.8,-0.600V0.400H5.2V-1.200M5.2,-1.200V3.200M5.2,1.800H3.8V2.600L2.6,3.600H-1.4L-3.4,1.800ZM-5.2,-1.200V2.200M-5.2,0.400H-3.4" />,
  oil: <path d="M-5.4,-1.600L-3,-0.600V2.800H2.6L5.4,-1.200L2,0.400H-3M-1.4,-1.200H0.8M-0.3,-1.200V0.4" />,
  battery: <path d="M-4.6,-2.200H4.6V3.200H-4.600ZM-3,-3.600H-1.400M1.4,-3.600H3M-3.2,0.200H-1.200M1.2,0.200H3.2M2.2,-0.800V1.2" />,
  belt: <><circle cx={-0.6} cy={-3.6} r={1.4} /><path d="M-3.6,4.400L-2.6,-0.400Q-0.6,-2 1.4,-0.400L2.4,4.400M-2.2,-1L3.4,3.4" /></>,
  door: <path d="M-2.4,-4.400H2.4V4.400H-2.400ZM-2.4,-1.600L-5.4,-2.600M2.4,-1.600L5.4,-2.600M-2.4,2L-5.4,1.200M2.4,2L5.4,1.2" />,
  slip: <><path d="M-3,-4H3L4,-0.800H-4ZM-4,-0.800H4V1.200H-4Z" /><path d="M-2.6,1.800Q-4,3 -2.6,4.400M2.6,1.800Q4,3 2.6,4.4" /></>,
  temp: <><path d="M-0.9,1V-3.800A0.9,0.9 0 0 1 0.9,-3.800V1A2,2 0 1 1 -0.9,1ZM0.9,-2.800H2.6M0.9,-0.800H2.6" /><path d="M-5.6,3.400Q-4.6,2.200 -3.6,3.400M3.6,3.400Q4.6,2.200 5.6,3.4" /></>,
  fuel: <path d="M-3.4,4V-3.800H1.2V4M-4.2,4H2M-2.4,-2.200H0.200V-0.200H-2.400ZM1.2,0H2.200V2.600Q3.4,3.800 3.8,2.400V-1.600L2.4,-3" />,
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
