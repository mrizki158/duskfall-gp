// The race itself: screens, grid, timing, positions, cups and the ghost.
// A World owns one race at a time plus the menu state around it. The
// renderer reads this object and draws it; main.js feeds it input.
import {
  CARS, CUPS, CUP_POINTS, GRID_CARS, MODES, RACE_LAPS, STEP, TRACKS,
} from './config.js';
import { makeCar, raceProgress, separateCars, stepCar } from './physics.js';
import { driveAI, driveAutopilot, makeDriver } from './ai.js';
import { buildTracks } from './track.js';
import { mulberry32, shuffle } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_SELECT = 'select';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACE = 'race';
export const SCREEN_RESULTS = 'results';

const COUNTDOWN_SECONDS = 2.4;
const FINISH_WAIT_SECONDS = 9;

export class World {
  constructor(seed = 1) {
    this.rng = mulberry32(seed);
    this.tracks = buildTracks(TRACKS);
    this.screen = SCREEN_TITLE;
    this.modeIndex = 0;
    this.carIndex = 0;
    this.trackIndex = 0;
    this.cupIndex = 0;
    this.mode = MODES[0];
    this.carDef = CARS[0];
    this.trackDef = TRACKS[0];
    this.track = this.tracks[this.trackDef.id];
    this.cars = [];
    this.raceMs = 0;
    this.countdownT = 0;
    this.raceTime = 0;
    this.message = '';
    this.messageT = 0;
    this.standings = [];
    this.cup = null;
    this.cupRaceIndex = 0;
    this.ghost = null;
    this.ghostTrace = [];
    this.ghostIndex = 0;
    this.playerBestMs = 0;
    this.demo = false;
    this.autopilot = false;
    this.finishTimer = 0;
    this.hotspots = [];
    this.bestLapMs = 0;
    this.announceLap = 0;
    this.startDemoRace();
  }

  get player() {
    return this.cars[0];
  }

  /** A background race, all cars AI-driven, behind the title screen. */
  startDemoRace() {
    this.demo = true;
    this.trackDef = TRACKS[this.trackIndex % TRACKS.length];
    this.track = this.tracks[this.trackDef.id];
    this.buildGrid(this.rng, true);
    this.screen = SCREEN_TITLE;
    this.raceMs = 0;
    this.raceTime = 0;
    this.countdownT = 0;
  }

  /** Place the grid for a race on the current track. */
  buildGrid(rng, demoRace) {
    const carDefs = demoRace
      ? shuffle(rng, CARS).slice(0, GRID_CARS)
      : [this.carDef, ...shuffle(rng, CARS.filter((c) => c.id !== this.carDef.id)).slice(0, GRID_CARS - 1)];
    // Grid slots: the player's car always takes pole (slot 0) so the
    // player is the car the camera follows; rivals fill the rest shuffled.
    const order = demoRace
      ? shuffle(rng, carDefs.map((_, i) => i))
      : [0, ...shuffle(rng, carDefs.map((_, i) => i).slice(1))];
    this.cars = [];
    this.drivers = [];
    for (let slot = 0; slot < GRID_CARS; slot += 1) {
      const def = carDefs[order[slot]];
      const car = makeCar(def, slot);
      const spot = this.track.gridSlot(slot);
      car.x = spot.x;
      car.y = spot.y;
      car.angle = spot.angle;
      car.sample = spot.index;
      // Progress must start at the grid slot's place on the loop: leaving
      // it at 0 would fake all three checkpoints on the first step and
      // hand every car a phantom lap at the first crossing.
      car.progress = this.track.progressOf(spot.index);
      car.lapStart = 0;
      car.isPlayer = slot === 0 && !demoRace;
      this.cars.push(car);
      this.drivers.push(makeDriver(rng, 0.72 + rng() * 0.28));
    }
    if (this.mode.id === 'trial') {
      this.cars = this.cars.slice(0, 1);
      this.drivers = this.drivers.slice(0, 1);
    }
    this.updatePositions();
  }

  /** Begin a real race from the selection screen. */
  startRace() {
    this.demo = false;
    this.track = this.tracks[this.trackDef.id];
    this.buildGrid(this.rng, false);
    this.raceMs = 0;
    this.raceTime = 0;
    this.countdownT = COUNTDOWN_SECONDS;
    this.finishTimer = 0;
    this.standings = [];
    this.ghostTrace = [];
    this.ghostIndex = 0;
    this.announceLap = 1;
    this.screen = SCREEN_COUNTDOWN;
    this.message = '';
  }

  /** Start the next race of a cup, or the cup's first race. */
  startCupRace() {
    const cup = CUPS[this.cupIndex];
    this.cup = { def: cup, points: {}, raceIndex: this.cupRaceIndex };
    this.trackDef = TRACKS.find((t) => t.id === cup.tracks[this.cupRaceIndex]);
    this.trackIndex = TRACKS.indexOf(this.trackDef);
    this.startRace();
  }

  /** One fixed step of the whole world. */
  step(dt, input, sound) {
    if (this.screen === SCREEN_TITLE || this.screen === SCREEN_SELECT) {
      this.runDemo(dt);
      this.handleMenu(input);
      return;
    }
    if (this.screen === SCREEN_COUNTDOWN) {
      this.countdownT -= dt;
      if (this.countdownT <= 0) {
        this.screen = SCREEN_RACE;
        this.raceMs = 0;
        this.raceTime = 0;
        if (sound) sound.countdown();
      }
      return;
    }
    if (this.screen === SCREEN_RACE) {
      this.raceTime += dt;
      this.raceMs += dt * 1000;
      this.runRace(dt, input, sound);
      return;
    }
    if (this.screen === SCREEN_RESULTS) {
      this.handleMenu(input);
    }
  }

  /** The demo race behind the menus: every car AI-driven, laps loop forever. */
  runDemo(dt) {
    this.raceTime += dt;
    this.raceMs += dt * 1000;
    const leader = Math.max(...this.cars.map((c) => raceProgress(c, this.track)));
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i];
      const control = driveAI(car, this.drivers[i], this.track, leader, this.raceTime);
      stepCar(car, control, this.track, dt, this.raceMs);
      if (car.lap > RACE_LAPS) {
        car.lap = 1;
        car.checkpoints = 0;
        car.lapStart = this.raceMs;
      }
    }
    this.separateAll();
  }

  /** One step of a live race. */
  runRace(dt, input, sound) {
    const leader = Math.max(...this.cars.map((c) => raceProgress(c, this.track)));
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i];
      if (car.finished) continue;
      let control;
      if (car.isPlayer && this.autopilot) {
        control = driveAutopilot(car, this.track, this.raceTime);
      } else if (car.isPlayer) {
        control = {
          steer: input.steerAxis(),
          throttle: input.throttleHeld() ? 1 : 0,
          brake: input.brakeHeld(),
          nitro: input.nitroHeld(),
        };
      } else if (this.demo) {
        control = driveAI(car, this.drivers[i], this.track, leader, this.raceTime);
      } else {
        control = driveAI(car, this.drivers[i], this.track, leader, this.raceTime);
      }
      const before = car.lap;
      const events = stepCar(car, control, this.track, dt, this.raceMs);
      if (events.padHit && car.isPlayer && sound) sound.pickup();
      if (events.lapDone && car.isPlayer) {
        if (car.lap > RACE_LAPS) {
          this.finishCar(car, sound);
        } else {
          this.announceLap = car.lap;
          this.message = car.lap === RACE_LAPS ? 'FINAL LAP' : `LAP ${car.lap}/${RACE_LAPS}`;
          this.messageT = 2.2;
        }
      } else if (events.lapDone && car.lap > RACE_LAPS) {
        this.finishCar(car, sound);
      }
      if (car.isPlayer && control.nitro && car.boosting && sound) sound.boost();
      if (car.isPlayer) {
        const speedRatio = Math.abs(car.speed) / car.def.topSpeed;
        if (sound) {
          sound.setEngine(speedRatio, car.boosting);
          sound.setSkid(car.drifting ? 1 : 0);
        }
        // Record the ghost trace of this attempt for time trial.
        if (this.mode.id === 'trial' && this.ghostTrace.length < 60 * 60 * 8) {
          this.ghostTrace.push({ x: car.x, y: car.y, angle: car.angle });
        }
      }
      if (before !== car.lap && car.isPlayer) this.bestLapMs = car.bestLapMs;
    }
    this.separateAll();
    this.updatePositions();
    if (this.messageT > 0) this.messageT -= dt;
    // The race ends when the player finishes and the wait runs out, or
    // when every car has finished.
    const player = this.player;
    if (player && player.finished) {
      this.finishTimer += dt;
      if (this.finishTimer > FINISH_WAIT_SECONDS || this.cars.every((c) => c.finished)) {
        this.showResults();
      }
    } else if (this.cars.every((c) => c.finished)) {
      this.showResults();
    }
  }

  finishCar(car, sound) {
    car.finished = true;
    car.finishMs = this.raceMs;
    car.totalMs = this.raceMs;
    if (car.isPlayer) {
      this.message = 'FINISH!';
      this.messageT = 3;
      if (sound) sound.finish();
      if (this.mode.id === 'trial' && (!this.playerBestMs || this.raceMs < this.playerBestMs)) {
        this.playerBestMs = this.raceMs;
        this.ghost = this.ghostTrace.slice();
      }
    }
  }

  separateAll() {
    for (let i = 0; i < this.cars.length; i += 1) {
      for (let j = i + 1; j < this.cars.length; j += 1) {
        separateCars(this.cars[i], this.cars[j]);
      }
    }
  }

  updatePositions() {
    const order = this.cars.slice().sort((a, b) => {
      const pa = a.finished ? RACE_LAPS + 2 - a.finishMs / 1e9 : raceProgress(a, this.track);
      const pb = b.finished ? RACE_LAPS + 2 - b.finishMs / 1e9 : raceProgress(b, this.track);
      return pb - pa;
    });
    order.forEach((car, i) => {
      car.position = i + 1;
    });
    this.standings = order;
  }

  /** Build the results table and move to the results screen. */
  showResults() {
    this.updatePositions();
    if (this.mode.id === 'cup' && this.cup) {
      for (const car of this.standings) {
        const pts = CUP_POINTS[car.position - 1] || 0;
        this.cup.points[car.def.id] = (this.cup.points[car.def.id] || 0) + pts;
      }
    }
    this.screen = SCREEN_RESULTS;
  }

  /** Menu keys and clicks, shared by title, select and results. */
  handleMenu(input) {
    if (input.wasPressed('ArrowLeft') || input.wasPressed('KeyA')) this.menuMove(-1, 0);
    if (input.wasPressed('ArrowRight') || input.wasPressed('KeyD')) this.menuMove(1, 0);
    if (input.wasPressed('ArrowUp') || input.wasPressed('KeyW')) this.menuMove(0, -1);
    if (input.wasPressed('ArrowDown') || input.wasPressed('KeyS')) this.menuMove(0, 1);
    if (input.wasPressed('Enter') || input.wasPressed('NumpadEnter')) this.menuConfirm();
    if (input.wasPressed('Escape')) this.menuBack();
    for (const click of input.takeClicks()) this.menuClick(click.x, click.y);
  }

  menuMove(dx, dy) {
    if (this.screen === SCREEN_TITLE) {
      this.modeIndex = (this.modeIndex + dx + dy + MODES.length) % MODES.length;
      this.mode = MODES[this.modeIndex];
    } else if (this.screen === SCREEN_SELECT) {
      if (dx !== 0) this.carIndex = (this.carIndex + dx + CARS.length) % CARS.length;
      if (dy !== 0) this.trackIndex = (this.trackIndex + dy + TRACKS.length) % TRACKS.length;
      this.carDef = CARS[this.carIndex];
      this.trackDef = TRACKS[this.trackIndex];
      this.track = this.tracks[this.trackDef.id];
    }
  }

  menuConfirm() {
    if (this.screen === SCREEN_TITLE) {
      this.screen = SCREEN_SELECT;
    } else if (this.screen === SCREEN_SELECT) {
      if (this.mode.id === 'cup') {
        this.cupIndex = 0;
        this.cupRaceIndex = 0;
        this.startCupRace();
      } else {
        this.startRace();
      }
    } else if (this.screen === SCREEN_RESULTS) {
      if (this.mode.id === 'cup' && this.cup && this.cupRaceIndex < this.cup.def.tracks.length - 1) {
        this.cupRaceIndex += 1;
        this.startCupRace();
      } else {
        this.startDemoRace();
      }
    }
  }

  menuBack() {
    if (this.screen === SCREEN_SELECT) this.screen = SCREEN_TITLE;
    else if (this.screen === SCREEN_RESULTS) this.startDemoRace();
  }

  menuClick(x, y) {
    for (const spot of this.hotspots) {
      if (x >= spot.x && x <= spot.x + spot.w && y >= spot.y && y <= spot.y + spot.h) {
        spot.action();
        return;
      }
    }
  }

  /** The ghost's position for this frame in time trial, or null. */
  ghostPose() {
    if (!this.ghost || this.screen !== SCREEN_RACE) return null;
    const step = Math.floor(this.raceMs / 1000 / STEP / 3);
    return this.ghost[Math.min(step, this.ghost.length - 1)] || null;
  }

  /** Cup points table, best first, for the results screen. */
  cupTable() {
    if (!this.cup) return [];
    return Object.entries(this.cup.points)
      .map(([id, pts]) => ({ def: CARS.find((c) => c.id === id), pts }))
      .sort((a, b) => b.pts - a.pts);
  }

  /** Format milliseconds as M:SS.mmm. */
  static formatMs(ms) {
    if (!ms || ms <= 0) return '--:--.---';
    const total = Math.floor(ms);
    const minutes = Math.floor(total / 60000);
    const seconds = Math.floor((total % 60000) / 1000);
    const millis = total % 1000;
    return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
  }
}

export { CARS, CUPS, MODES, RACE_LAPS, STEP, TRACKS };
