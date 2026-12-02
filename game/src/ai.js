// The AI drivers: each follows the racing line with its own lookahead,
// braking point and racing-line offset, so the field spreads out and
// stays close instead of forming a train. Rubber-banding keeps the race
// alive: a car far behind the leader gets a little extra pace, a runaway
// leader is reined in, and no race is decided on lap one.
import { clamp } from './random.js';

/** Per-driver character, picked by grid slot from a seeded shuffle. */
export function makeDriver(rng, skill) {
  return {
    skill, // 0..1: higher is faster, smoother, braver on the brakes
    lookahead: 12 + skill * 8,
    lateral: (rng() - 0.5) * 56,
    brakePoint: 0.55 + skill * 0.5,
    wobble: rng() * Math.PI * 2,
  };
}

/**
 * Drive `car` for one step. `leaderProgress` is the race progress of the
 * car in front of the field; `raceTime` is seconds since the lights.
 * Returns the same control shape physics.stepCar takes.
 */
export function driveAI(car, driver, track, leaderProgress, raceTime) {
  const me = (car.lap - 1) + track.progressOf(car.sample);
  // Rubber band: up to +/-7% pace by distance to the leader.
  const gap = leaderProgress - me;
  const band = clamp(gap * 0.8, -0.1, 0.1);
  const pace = clamp(driver.skill * 0.92 + 0.08 + band, 0.7, 1);

  // The aim point is also pulled back toward the driver's line by the
  // car's current lateral error — mirrored, so a car 70 units off its
  // line aims 70 units past it on the other side. Without that feedback
  // a long lookahead understeers the car into the inside wall on long
  // corners, because the chord to a far point cuts inside the curve.
  const target = track.pointAt(car.sample, Math.round(driver.lookahead));
  const wobble = Math.sin(raceTime * 0.7 + driver.wobble) * 12;
  const nx = Math.cos(target.angle + Math.PI / 2);
  const ny = Math.sin(target.angle + Math.PI / 2);
  const pull = (car.lateral - driver.lateral) * 1.0;
  const tx = target.x + nx * (driver.lateral + wobble - pull);
  const ty = target.y + ny * (driver.lateral + wobble - pull);
  const want = Math.atan2(ty - car.y, tx - car.x);
  let steer = 0;
  const diff = want - car.angle;
  const norm = Math.atan2(Math.sin(diff), Math.cos(diff));
  steer = clamp(norm * 3.2, -1, 1);

  // Brake for the corner ahead: the sharper the heading change over the
  // next stretch, the earlier and harder the brake.
  const curve = Math.abs(track.curvatureAhead(car.sample, 22));
  const cornerSpeed = 620 - curve * 700;
  // A braver driver (higher brakePoint) carries more speed into the corner.
  const targetSpeed = Math.max(260, cornerSpeed) * pace * (0.72 + driver.brakePoint * 0.28);
  const speed = Math.abs(car.speed);
  const brake = speed > targetSpeed + 30;
  const throttle = brake ? 0 : pace;

  // Nitro on the straights when the meter is full and the road is straight.
  const nitro = car.nitro > 92 && curve < 0.12 && speed > 300;

  return { steer, throttle, brake, nitro };
}

/**
 * The autopilot that drives the player's car in staged screenshots and
 * in the attract mode: same rules as the AI, but with a perfect line and
 * full pace, so the frame shows a race being raced, not parked.
 */
export function driveAutopilot(car, track, raceTime) {
  const driver = { skill: 1, lookahead: 16, lateral: 0, brakePoint: 1, wobble: 0 };
  return driveAI(car, driver, track, (car.lap - 1) + track.progressOf(car.sample), raceTime);
}
