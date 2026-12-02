// The screenshot scenes behind ?shot=race|drift|select|podium. Each one
// plays the real rules forward from a fresh race for a fixed number of
// steps, steered by the autopilot, so the frame is what a real race looks
// like and the same seed always gives the same frame. Nothing here draws
// anything the game cannot draw while being played.
import { CARS, MODES, STEP, TRACKS } from './config.js';
import { SCREEN_RESULTS } from './world.js';

/** A fake input that never steers: the autopilot drives in shots. */
const IDLE_INPUT = {
  steerAxis: () => 0,
  throttleHeld: () => false,
  brakeHeld: () => false,
  nitroHeld: () => false,
  wasPressed: () => false,
  takeClicks: () => [],
  endFrame: () => {},
};

/** Run the world forward `seconds` of simulated time. */
function fastForward(world, renderer, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    world.step(STEP, IDLE_INPUT, null);
    if (renderer) renderer.updateFx(world, STEP);
    if (world.screen === SCREEN_RESULTS) break;
  }
}

function pickCar(world, id) {
  world.carIndex = CARS.findIndex((c) => c.id === id);
  world.carDef = CARS[world.carIndex];
}

function pickTrack(world, id) {
  world.trackIndex = TRACKS.findIndex((t) => t.id === id);
  world.trackDef = TRACKS[world.trackIndex];
  world.track = world.tracks[id];
}

function pickMode(world, id) {
  world.modeIndex = MODES.findIndex((m) => m.id === id);
  world.mode = MODES[world.modeIndex];
}

/**
 * Set `world` to the named scene. Names: race (cover), drift, select,
 * podium. Returns nothing; the renderer reads world.cameraMode through
 * its own field, set here.
 */
export function stageShot(name, world, renderer) {
  world.autopilot = true;
  renderer.resetFxSeed();
  if (name === 'select') {
    pickMode(world, 'quick');
    pickCar(world, 'comet');
    pickTrack(world, 'sunset-oval');
    world.screen = 'select';
    renderer.cameraMode = 'overview';
    return;
  }
  if (name === 'podium') {
    pickMode(world, 'quick');
    pickCar(world, 'falcon');
    pickTrack(world, 'grand-loop');
    world.startRace();
    fastForward(world, renderer, 400);
    renderer.cameraMode = 'overview';
    return;
  }
  if (name === 'drift') {
    pickMode(world, 'quick');
    pickCar(world, 'wasp');
    pickTrack(world, 'corkscrew-pass');
    world.startRace();
    fastForward(world, renderer, 26);
    renderer.cameraMode = 'chase';
    return;
  }
  // Default: race, the cover shot.
  pickMode(world, 'quick');
  pickCar(world, 'comet');
  pickTrack(world, 'sunset-oval');
  world.startRace();
  fastForward(world, renderer, 24);
  renderer.cameraMode = 'overview';
}
