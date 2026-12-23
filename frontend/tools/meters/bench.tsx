/**
 * The instruments on a bench: every cluster by itself, fed by hand instead of by the game (Vite's dev server only, it is
 * not in the build):
 *   npx vite --host 127.0.0.1 --port 5181  →  http://127.0.0.1:5181/tools/meters/bench.html?ids=hayate,s15&stage=mid&lit=1&touch=1
 * `window.bench.set({ ids, stage, lit, touch, hud, drive })` changes it, `window.bench.hud(id)` is what a cluster reads.
 */
import { StrictMode, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import '@fontsource/zen-kaku-gothic-new/400.css';
import '@fontsource/zen-kaku-gothic-new/500.css';
import '@fontsource/zen-kaku-gothic-new/700.css';
import '@fontsource-variable/saira/wdth.css';
import '@fontsource/shippori-mincho/700.css';
import '../../src/ui/theme/tokens.css';
import '../../src/ui/theme/instruments.css';
import '../../src/ui/theme/base.css';
import '../../src/ui/theme/hud.css';
import '../../src/ui/theme/meters.css';
import { VehicleCluster } from '../../src/ui/hud/meters/VehicleCluster';
import { TouchControls } from '../../src/ui/hud/TouchControls';
import { VEHICLE_ORDER, type CarId } from '../../src/game/vehicle/carSpecs';
import { benchHud, type Stage } from './states';
import type { HudState } from '../../src/game/Game';

interface View {
  ids: CarId[];
  stage: Stage;
  lit: boolean;
  touch: boolean;
  /** width of a cluster's box (px); default: the race's own */
  width?: number;
  /** the picture behind the clusters */
  ground: string;
  hud: Partial<HudState>;
  drive: Partial<HudState['drive']>;
}
const q = new URLSearchParams(location.search);
const view: View = {
  ids: (q.get('ids')?.split(',') as CarId[]) ?? VEHICLE_ORDER,
  stage: (q.get('stage') as Stage) ?? 'mid',
  lit: q.get('lit') === '1',
  touch: q.get('touch') === '1',
  width: q.get('width') ? Number(q.get('width')) : undefined,
  ground: q.get('ground') ?? 'linear-gradient(160deg, #2a3038, #4a5058 55%, #22262c)',
  hud: {},
  drive: {},
};
const games = new Map<CarId, { hud: HudState }>();
const game = (id: CarId) => {
  let g = games.get(id);
  if (!g) games.set(id, (g = { hud: benchHud(id, view.stage, view.lit) }));
  return g;
};

function Bench() {
  const [, again] = useState(0);
  Object.assign(window, {
    bench: {
      ids: VEHICLE_ORDER,
      /** what a cluster reads, to be moved from outside (nothing is rendered again) */
      hud: (id: CarId) => game(id).hud,
      set(v: Partial<View>) {
        Object.assign(view, v);
        for (const id of view.ids) {
          const h = benchHud(id, view.stage, view.lit);
          Object.assign(h, view.hud);
          Object.assign(h.drive, view.drive);
          game(id).hud = h;
        }
        flushSync(() => again((n) => n + 1));
      },
    },
  });
  return (
    <div className={`bench app${view.touch ? ' touch' : ''}`} style={{ background: view.ground, padding: 24, display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-end', minHeight: '100vh', overflow: 'auto', position: 'static' }}>
      <style>{`html,body,#root{height:auto;overflow:auto} .bench .hud{position:relative;inset:auto} .bench .hud-br{position:relative;inset:auto;margin:0;max-width:none${view.width ? `;width:${view.width}px` : ''}} .bench figcaption{color:#fff;font:12px monospace;margin-top:4px}`}</style>
      {view.ids.map((id) => (
        <figure key={id} style={{ margin: 0 }} data-id={id}>
          <div className="hud"><VehicleCluster game={game(id)} vehicleId={id} touch={view.touch} /></div>
          <figcaption>{id}</figcaption>
        </figure>
      ))}
    </div>
  );
}
void StrictMode;
void TouchControls;
createRoot(document.getElementById('root')!).render(<Bench />);
