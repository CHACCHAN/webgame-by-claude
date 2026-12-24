/** Lengths and times as the free mode writes them: 40 m, 850 m, 2.4 km; 約3分. */
export const metres = (m: number) => {
  const v = Math.max(0, m);
  return v >= 995 ? `${(v / 1000).toFixed(v >= 9950 ? 0 : 1)} km` : `${v < 100 ? Math.round(v / 5) * 5 : Math.round(v / 10) * 10} m`;
};
export const about = (seconds: number) => (seconds < 55 ? `約${Math.max(10, Math.round(seconds / 10) * 10)}秒` : `約${Math.max(1, Math.round(seconds / 60))}分`);
