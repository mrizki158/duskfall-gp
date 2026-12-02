// Boot and the frame loop. The canvas is a fixed 1280x800 logical surface
// scaled to the window; the simulation runs at a fixed 60 Hz step whatever
// the display's refresh rate. ?shot=race|drift|select|podium stages a
// deterministic screenshot scene instead of the title screen.
import { STEP } from './config.js';
import { Input } from './input.js';
import { Renderer, VIEW } from './render.js';
import { SoundEngine } from './audio.js';
import { World } from './world.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = VIEW.width;
canvas.height = VIEW.height;

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || '1');
const shot = params.get('shot');

const world = new World(seed);
const renderer = new Renderer(canvas);
const input = new Input(canvas);
const sound = new SoundEngine();

if (shot) {
  stageShot(shot, world, renderer);
} else {
  renderer.cameraMode = 'follow';
}

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW.width, window.innerHeight / VIEW.height);
  canvas.style.width = `${Math.floor(VIEW.width * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.height * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

window.addEventListener('keydown', () => sound.unlock(), { once: true });
window.addEventListener('pointerdown', () => sound.unlock(), { once: true });

let last = performance.now();
let accumulator = 0;

// A staged screenshot (?shot=...) freezes the world after staging: the
// frame the browser captures is exactly the staged state, byte-identical
// on every retake, instead of a race that kept running under virtual time.
const frozen = !!shot;

function frame(now) {
  const elapsed = Math.min(0.25, (now - last) / 1000);
  last = now;
  accumulator += elapsed;
  while (accumulator >= STEP) {
    // Global keys: R restarts the race, M mutes, Esc leaves to the menu.
    if (input.wasPressed('KeyR') && (world.screen === 'race' || world.screen === 'countdown')) {
      world.startRace();
    }
    if (input.wasPressed('KeyM')) sound.toggleMute();
    if (!frozen) world.step(STEP, input, sound);
    input.endFrame();
    accumulator -= STEP;
  }
  // Switch the camera with the screen: menus see the whole track.
  if (world.screen === 'title' || world.screen === 'select' || world.screen === 'results') {
    if (!shot) renderer.cameraMode = 'overview';
  } else if (!shot) {
    renderer.cameraMode = 'follow';
  }
  if (!frozen) renderer.updateFx(world, elapsed);
  renderer.draw(world, frozen ? 0 : elapsed);
  const status = document.getElementById('status');
  if (status && world.screen === 'race' && world.player) {
    status.textContent = `Lap ${world.player.lap} of 3, position ${world.player.position} of ${world.cars.length}`;
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
