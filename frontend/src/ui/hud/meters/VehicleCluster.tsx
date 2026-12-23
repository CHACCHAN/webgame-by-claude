import { useRef } from 'react';
import type { CarId } from '../../../game/vehicle/carSpecs';
import { CAR_SPECS } from '../../../game/vehicle/carSpecs';
import { kindOf } from '../../../game/vehicle/kinds';
import { Loop, type VehicleHud } from './kit';
import { useLoop, useParts } from './parts';
export { preloadCluster } from './parts';

/**
 * The instruments and the operation panel of one vehicle, modelled on the real one's (docs/METERS.md). It reads the
 * vehicle's part of `game.hud` (`VehicleHud`) and nothing else of the game, so it stands in any mode, with or without
 * a course, a clock or a start grid: give it a vehicle and it runs. The instruments power on when they appear and
 * whenever the vehicle is held on a grid (`drive.hold`). It fills the corner `.hud-br` gives it (theme/hud.css).
 */
export function VehicleCluster({ game, vehicleId, touch }: { game: { hud: VehicleHud }; vehicleId: CarId; touch: boolean }) {
  const parts = useParts(vehicleId);
  const root = useRef<HTMLDivElement>(null);
  const updates = useLoop(game, !!parts, root, true);
  const Cluster = parts?.clusters[vehicleId];
  return (
    <div className={`hud-br vc vc-${kindOf(CAR_SPECS[vehicleId])} m-${vehicleId}`} data-vehicle={vehicleId} ref={root}>
      {Cluster && (
        <Loop.Provider value={updates}>
          <Cluster touch={touch} />
        </Loop.Provider>
      )}
    </div>
  );
}
