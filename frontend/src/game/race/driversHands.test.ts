import * as THREE from 'three';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Game, type RaceConfig } from '../Game';
import { RacingLine } from '../ai/RacingLine';
import { COURSES } from '../track/courses';
import { Track } from '../track/Track';
import { PhysicsWorld } from '../vehicle/PhysicsWorld';

// The race's own loop (`Game.step`) with a real course, real physics and a keyboard: no scenery, no renderer.
vi.mock('../render/textures', () => ({ makeSmokeTexture: () => new THREE.Texture() }));
vi.mock('../render/surfaceTextures', () => ({ loadSurfaceTextures: async () => {} }));
vi.mock('../render/props', () => ({ loadProps: async () => {} }));
vi.mock('../render/carAssets', () => ({ loadCarTemplates: async () => {} }));

// (Rapier asks the window for its clock)
const page = Object.assign(new EventTarget(), { performance });
const key = (code: string, down = true) => page.dispatchEvent(Object.assign(new Event(down ? 'keydown' : 'keyup'), { code, key: code }));
const press = (code: string) => (key(code), key(code, false));

describe('what the driver’s hands do before, at and after the green light', () => {
  let game: Game;
  const run = (seconds: number, hz = 60) => {
    for (let k = Math.round(seconds * hz); k > 0; k--) game['step'](1 / hz, 1 / hz);
  };
  /** the lights go out in the next frame */
  const green = () => {
    game['countdownT'] = 1e-6;
    run(1 / 60);
    expect(game.phase).toBe('racing');
  };

  beforeAll(async () => {
    vi.stubGlobal('window', page);
    const renderer = { library: { getLightNodeClass: () => true } };
    game = new Game(renderer as unknown as Game['renderer'], new THREE.Scene(), new THREE.PerspectiveCamera(), { shadows: false, shadowMapSize: 512, vegetation: { tier: 'legacy' } } as Game['quality']);
    Object.assign(game, { survey: () => null, buildWorld: async () => {}, env: { preset: { lampsOn: 1 } }, terrain: { heightAt: () => 0 }, scenery: { group: new THREE.Group() } });
    game.compileScene = async () => {};
    await game.load('oboro-downhill', 'night');
    game.course = COURSES['oboro-downhill'];
    game.track = new Track(game.course.design);
    game.line = new RacingLine(game.track);
    game.physics = new PhysicsWorld(game.track);
  });
  beforeEach(() => {
    for (const code of ['KeyW', 'KeyE', 'KeyR']) key(code, false);
  });
  afterAll(() => {
    game.dispose();
    vi.unstubAllGlobals();
  });

  const start = async (more: Partial<RaceConfig> = {}) => {
    const cfg: RaceConfig = { mode: 'time_attack', carId: 'hayate', ...more };
    await game.prepareRace(cfg);
    game.startRace(cfg);
    expect(game.phase).toBe('countdown');
  };
  const s = () => game['player']!.proj.s;

  it('an R pressed in a menu or on the grid does not put the car back at the green light', async () => {
    // (R sorts the vehicles in the car select)
    press('KeyR');
    await start();
    run(0.5);
    press('KeyR');
    run(0.5);
    const line = s();
    key('KeyW');
    green();
    run(0.7);
    expect(s()).toBeGreaterThan(line);
    // (and it still does what it is for on the road)
    press('KeyR');
    run(1 / 60);
    expect(s()).toBeLessThan(line);
  });

  it('what is pressed while the race is paused is not carried out when it goes on', async () => {
    await start();
    green();
    key('KeyW');
    run(2);
    const there = s();
    game.setPaused(true);
    press('KeyR');
    press('KeyH');
    game.setPaused(false);
    run(1 / 60);
    expect(s()).toBeGreaterThan(there - 0.1);
    expect(game.input.menuPressed('horn')).toBe(false);
  });

  it('the horn sounds on the grid at once, not at the green light', async () => {
    const horn = vi.fn();
    press('KeyH');
    await start();
    game.audio = { horn, beep: () => {}, silenceDriving: () => {}, hush: () => {}, removeAllEngines: () => {} } as unknown as Game['audio'];
    run(0.5);
    expect(horn).not.toHaveBeenCalled();
    press('KeyH');
    run(1 / 60);
    expect(horn).toHaveBeenCalledTimes(1);
    green();
    run(0.5);
    expect(horn).toHaveBeenCalledTimes(1);
    game.audio = null;
  });

  it('a gear change is not lost on a screen faster than the physics', async () => {
    // (at 240 frames a second every other frame has no physics step in it)
    game.autoShift = false;
    await start();
    key('KeyW');
    green();
    const { sim } = game['player']!, gears: number[] = [];
    for (let k = 0; k < 4; k++) {
      run(0.5 + (k % 2) / 240, 240);
      press('KeyE');
      run(2 / 240, 240);
      gears.push(sim.gear);
    }
    expect(gears).toEqual([2, 3, 4, 5]);
    // (and one press stays one gear, however many steps a slow frame has)
    run(0.5);
    press('KeyQ');
    run(1, 15);
    expect(sim.gear).toBe(4);
    game.autoShift = true;
  });

  it('nothing of the race before stands on the screen when it is begun again', async () => {
    await start({ mode: 'rival', rivalLevel: 'rookie' });
    green();
    // round, and off the wrong way
    const { sim, proj } = game['player']!;
    sim.resetOnTrack(400, 0);
    proj.index = -1;
    sim.reset(game.track.pointAt(400), game.track.headingAt(400) + Math.PI, 10);
    run(1.5);
    expect(game.hud).toMatchObject({ wrongWay: true, position: 1 });
    expect(game.hud.gapMeters).toBeGreaterThan(300);
    game.restart();
    run(0.5);
    expect(game.phase).toBe('countdown');
    expect(game.hud).toMatchObject({ wrongWay: false, progress: 0, rivalProgress: 0, ghostProgress: null, position: 1, gapMeters: 0 });
  });

  it('whoever is put down in the town has room there at once: the traffic hears of it with the vehicle in its place', async () => {
    await start();
    const { visual } = game['player']!, putDown = vi.fn(() => expect(visual.root.position).toMatchObject({ x: 3, z: 4 }));
    game.city = { physics: { heightAt: () => 5, surface: () => 5 }, life: { putDown } } as unknown as Game['city'];
    game['placeInCity']({ x: 3, z: 4, heading: 0 });
    game.city = null;
    expect(putDown).toHaveBeenCalledExactlyOnceWith(visual);
  });

  it('a train that R puts some metres further on in the town stands straight there, not bent round the place it came from', async () => {
    await start({ carId: 'e231' });
    const { visual, sim } = game['player']!, at = new THREE.Vector3();
    game.city = { physics: { heightAt: () => 5, surface: () => 5 }, life: { putDown: () => {} } } as unknown as Game['city'];
    for (const [x, z, heading] of [[0, 0, 0], [6, 4, 0.4]]) game['placeInCity']({ x, z, heading }), visual.syncFromSim(sim, 1, 1 / 60);
    game.city = null;
    const aside = visual.rig.train!.cars.map((car) => (car.updateWorldMatrix(true, false), at.setFromMatrixPosition(car.matrixWorld).sub(sim.position), Math.abs(at.x * Math.cos(0.4) - at.z * Math.sin(0.4))));
    expect(aside).toHaveLength(3);
    expect(Math.max(...aside)).toBeLessThan(0.05);
  });
});
