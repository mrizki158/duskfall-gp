// Car physics: arcade handling with a real drift model. A car has a
// heading and a velocity; at speed the velocity lags the heading when the
// driver steers hard, which is the slide you see as skid marks and smoke.
// Off the ribbon the car drags on grass; scraping the edge scrubs speed
// and throws sparks.
import { KMH_PER_PX, NITRO, TRACK_HALF_WIDTH } from './config.js';
import { angleDiff, clamp } from './random.js';

/** Half the car's length and width, in world units (the body is 44x22). */
export const CAR_HALF_LENGTH = 22;
export const CAR_HALF_WIDTH = 11;

/** How far past the ribbon edge the wall bites. */
const WALL_MARGIN = 14;

export function makeCar(def, index) {
  return {
    def,
    index,
    isPlayer: false,
    x: 0,
    y: 0,
    angle: 0,
    speed: 0,
    slideX: 0,
    slideY: 0,
    drifting: false,
    offTrack: false,
    scraping: false,
    nitro: NITRO.max,
    boosting: false,
    sample: 0,
    lateral: 0,
    lap: 1,
    lapStart: 0,
    lastLapMs: 0,
    bestLapMs: 0,
    totalMs: 0,
    checkpoints: 0,
    finished: false,
    finishMs: 0,
    position: 1,
    progress: 0,
    padCooldown: 0,
    steer: 0,
    throttle: 0,
    brake: false,
    skid: 0,
  };
}

/**
 * One fixed step of a car. `control` is { steer (-1..1), throttle (0..1),
 * brake (bool), nitro (bool) }. `track` is the Track. `nowMs` is race time.
 * Returns an event bag: { drifted, scraped, padHit, lapDone }.
 */
export function stepCar(car, control, track, dt, nowMs) {
  const events = { drifted: false, scraped: false, padHit: false, lapDone: false };
  const def = car.def;
  car.steer = control.steer;
  car.throttle = control.throttle;
  car.brake = control.brake;

  // Steering bites less at very low speed and washes out at the top end.
  const speedFactor = clamp(Math.abs(car.speed) / def.topSpeed, 0, 1);
  const steerAuthority = 0.25 + 0.75 * speedFactor;
  const steerRate = def.grip * steerAuthority * (car.speed >= 0 ? 1 : -1);
  car.angle += control.steer * steerRate * dt * clamp(Math.abs(car.speed) / 140 + 0.35, 0.35, 1);

  // Drift: steering hard at speed builds slide; the slide is a sideways
  // velocity that decays, and while it lasts the car leaves skid marks.
  const hardSteer = Math.abs(control.steer) > 0.72 && Math.abs(car.speed) > 260;
  car.drifting = hardSteer;
  if (hardSteer) {
    const side = Math.sign(control.steer);
    const latX = Math.cos(car.angle + Math.PI / 2) * side;
    const latY = Math.sin(car.angle + Math.PI / 2) * side;
    const slideAmount = def.drift * Math.abs(car.speed) * 0.28 * dt;
    car.slideX += latX * slideAmount * 14;
    car.slideY += latY * slideAmount * 14;
    car.skid = 1;
    events.drifted = true;
  } else {
    car.skid = Math.max(0, car.skid - dt * 3);
  }

  // Longitudinal: throttle, braking, drag, and the nitro boost.
  let accel = control.throttle * def.accel;
  if (control.brake) accel -= def.accel * 1.9;
  const near = track.nearest(car.x, car.y, car.sample);
  car.sample = near.index;
  car.lateral = near.lateral;
  const offRibbon = Math.abs(near.lateral) > TRACK_HALF_WIDTH;
  car.offTrack = offRibbon;
  if (offRibbon) accel -= 170;
  car.boosting = false;
  if (control.nitro && car.nitro > 0 && car.speed > 60) {
    accel += NITRO.boostAccel;
    car.nitro = Math.max(0, car.nitro - NITRO.drainPerSecond * dt);
    car.boosting = true;
  }
  car.speed += accel * dt;
  // Drag grows with the square of speed; grass drag is much heavier.
  const drag = 0.00042 * car.speed * Math.abs(car.speed) + (offRibbon ? 0.35 * car.speed : 0);
  car.speed -= drag * dt;
  if (!control.throttle && !control.brake) car.speed -= Math.sign(car.speed) * 90 * dt;
  car.speed = clamp(car.speed, -90, def.topSpeed * (car.boosting ? 1.18 : 1));

  // The wall: past the ribbon edge plus a margin, push back and scrub speed.
  car.scraping = false;
  if (Math.abs(near.lateral) > TRACK_HALF_WIDTH + WALL_MARGIN) {
    const p = track.points[near.index];
    const nx = Math.cos(p.angle + Math.PI / 2);
    const ny = Math.sin(p.angle + Math.PI / 2);
    const over = Math.abs(near.lateral) - (TRACK_HALF_WIDTH + WALL_MARGIN);
    const side = Math.sign(near.lateral);
    car.x -= nx * side * over;
    car.y -= ny * side * over;
    car.speed *= 1 - Math.min(0.3, 0.7 * dt);
    car.scraping = true;
    events.scraped = true;
  }

  // Integrate: forward motion plus the decaying slide.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  car.x += (fx * car.speed + car.slideX) * dt;
  car.y += (fy * car.speed + car.slideY) * dt;
  const decay = Math.exp(-3.2 * dt);
  car.slideX *= decay;
  car.slideY *= decay;

  // Boost pads: crossing one refills nitro and gives a kick.
  if (car.padCooldown <= 0) {
    for (const pad of track.pads) {
      const dx = car.x - pad.x;
      const dy = car.y - pad.y;
      if (dx * dx + dy * dy < 46 * 46) {
        car.nitro = Math.min(NITRO.max, car.nitro + NITRO.padGain);
        car.speed = Math.min(def.topSpeed * 1.18, car.speed + 130);
        car.padCooldown = 1.2;
        events.padHit = true;
        break;
      }
    }
  } else {
    car.padCooldown -= dt;
  }

  // Lap counting: the start line only counts once all three checkpoints
  // were passed since the last crossing, so shortcuts cannot fake a lap.
  const prev = car.progress;
  car.progress = track.progressOf(car.sample);
  const crossed = prev > 0.9 && car.progress < 0.1;
  if (crossed) {
    if (car.checkpoints >= 3) {
      const lapMs = nowMs - car.lapStart;
      car.lastLapMs = lapMs;
      if (car.bestLapMs === 0 || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
      car.lap += 1;
      car.lapStart = nowMs;
      car.checkpoints = 0;
      events.lapDone = true;
    } else {
      car.checkpoints = 0;
    }
  }
  for (const cp of track.checkpoints) {
    const before = Math.floor(prev * track.length);
    const after = Math.floor(car.progress * track.length);
    if (before < cp && after >= cp) car.checkpoints = Math.max(car.checkpoints, track.checkpoints.indexOf(cp) + 1);
  }
  return events;
}

/** Race progress used for positions: laps completed, then centreline. */
export function raceProgress(car, track) {
  return (car.lap - 1) + track.progressOf(car.sample);
}

/** Speed in km/h for the speedometer. */
export function kmh(car) {
  return Math.max(0, Math.round(Math.abs(car.speed) * KMH_PER_PX));
}

/**
 * Resolve a gentle push between two overlapping cars so the field cannot
 * drive through itself. Mutates both cars' positions.
 */
export function separateCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d2 = dx * dx + dy * dy;
  const min = 46;
  if (d2 >= min * min || d2 === 0) return;
  const d = Math.sqrt(d2);
  const push = (min - d) / 2;
  const ux = dx / d;
  const uy = dy / d;
  a.x -= ux * push;
  a.y -= uy * push;
  b.x += ux * push;
  b.y += uy * push;
}
