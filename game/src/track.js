// The track: a closed Catmull-Rom loop through the control points, sampled
// into a centreline the physics, the AI and the renderer all share. A car
// knows where it is by its nearest centreline sample; laps are counted at
// the start line, guarded by three checkpoints so cutting a corner cannot
// fake a lap.
import { TRACK_HALF_WIDTH, WORLD } from './config.js';
import { clamp } from './random.js';

/** World-space distance between centreline samples. */
const SAMPLE_STEP = 9;

/** How far ahead of a car's last sample the nearest-sample search looks. */
const SEARCH_AHEAD = 60;
const SEARCH_BEHIND = 24;

/** Catmull-Rom interpolation of four control points at t in [0, 1]. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1
    + (-p0 + p2) * t
    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
    + (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

export class Track {
  constructor(def) {
    this.def = def;
    this.name = def.name;
    this.points = this.buildCentreline(def.points);
    this.length = this.points.length;
    // Length of the loop in world units, for lap distances and the minimap.
    this.loopLength = this.length * SAMPLE_STEP;
    // Checkpoints at a quarter, a half and three quarters of the lap.
    this.checkpoints = [0.25, 0.5, 0.75].map((f) => Math.floor(f * this.length));
    // Boost pads sit on the centreline at the fractions the track defines.
    this.pads = def.boostPads.map((f) => {
      const index = Math.floor(f * this.length) % this.length;
      const p = this.points[index];
      return { x: p.x, y: p.y, index };
    });
    // The start/finish line is sample 0: its position and heading.
    const s = this.points[0];
    this.start = { x: s.x, y: s.y, angle: s.angle };
    this.bounds = this.computeBounds();
  }

  /** Sample the closed Catmull-Rom loop into evenly spaced centreline points. */
  buildCentreline(control) {
    const pts = control.map(([fx, fy]) => ({ x: fx * WORLD.width, y: fy * WORLD.height }));
    const n = pts.length;
    const raw = [];
    const stepsPerSpan = 24;
    for (let i = 0; i < n; i += 1) {
      const p0 = pts[(i - 1 + n) % n];
      const p1 = pts[i];
      const p2 = pts[(i + 1) % n];
      const p3 = pts[(i + 2) % n];
      for (let s = 0; s < stepsPerSpan; s += 1) {
        const t = s / stepsPerSpan;
        raw.push({ x: catmullRom(p0.x, p1.x, p2.x, p3.x, t), y: catmullRom(p0.y, p1.y, p2.y, p3.y, t) });
      }
    }
    // Resample by arc length so samples are evenly spaced.
    const spaced = [raw[0]];
    let acc = 0;
    for (let i = 1; i <= raw.length; i += 1) {
      const a = raw[i - 1];
      const b = raw[i % raw.length];
      acc += Math.hypot(b.x - a.x, b.y - a.y);
      if (acc >= SAMPLE_STEP) {
        spaced.push(b);
        acc = 0;
      }
    }
    for (let i = 0; i < spaced.length; i += 1) {
      const a = spaced[i];
      const b = spaced[(i + 1) % spaced.length];
      spaced[i] = { x: a.x, y: a.y, angle: Math.atan2(b.y - a.y, b.x - a.x) };
    }
    return spaced;
  }

  computeBounds() {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of this.points) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    const pad = TRACK_HALF_WIDTH + 90;
    return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
  }

  /**
   * The centreline sample nearest (x, y), searching a window around
   * `hint` (the car's last sample) so the lookup stays cheap and never
   * jumps across the track. Returns { index, dist, lateral } where
   * lateral is the signed distance off the centreline.
   */
  nearest(x, y, hint) {
    let best = -1;
    let bestD2 = Infinity;
    for (let k = -SEARCH_BEHIND; k <= SEARCH_AHEAD; k += 1) {
      const i = (((hint + k) % this.length) + this.length) % this.length;
      const p = this.points[i];
      const dx = p.x - x;
      const dy = p.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    const p = this.points[best];
    const nx = Math.cos(p.angle + Math.PI / 2);
    const ny = Math.sin(p.angle + Math.PI / 2);
    const lateral = (x - p.x) * nx + (y - p.y) * ny;
    return { index: best, dist: Math.sqrt(bestD2), lateral };
  }

  /** The centreline point `ahead` samples past `index`, with its heading. */
  pointAt(index, ahead) {
    const i = (((index + ahead) % this.length) + this.length) % this.length;
    return this.points[i];
  }

  /** Curvature ahead: the heading change over the next stretch, in radians. */
  curvatureAhead(index, span) {
    const a = this.points[index].angle;
    const b = this.pointAt(index, span).angle;
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  /** Race progress of a sample index, in laps of the centreline. */
  progressOf(index) {
    return index / this.length;
  }

  /** Distance along the loop between two sample indices, going forward. */
  forwardDistance(from, to) {
    let d = to - from;
    if (d < 0) d += this.length;
    return d * SAMPLE_STEP;
  }

  /** Clamp a grid slot's start position: staggered rows behind the line. */
  gridSlot(slot) {
    const row = Math.floor(slot / 2);
    const side = slot % 2 === 0 ? -1 : 1;
    const behind = -26 - row * 34;
    const index = (((Math.round(behind / SAMPLE_STEP)) % this.length) + this.length) % this.length;
    const p = this.points[index];
    const nx = Math.cos(p.angle + Math.PI / 2);
    const ny = Math.sin(p.angle + Math.PI / 2);
    return {
      x: p.x + nx * side * 30,
      y: p.y + ny * side * 30,
      angle: p.angle,
      index,
    };
  }
}

/** Build every track in the config, keyed by id. */
export function buildTracks(defs) {
  const out = {};
  for (const def of defs) out[def.id] = new Track(def);
  return out;
}

/** Total lap length in metres, for the results screen (1 unit = 1 m). */
export function lapLengthMetres(track) {
  return Math.round(track.loopLength);
}

export { clamp };
