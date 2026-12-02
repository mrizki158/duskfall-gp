// Every tuning number, colour, car and track of Duskfall GP in one place.
// The playfield is a world of 2600x1800 units; the camera scales it to the
// window, so no rule below depends on the screen size.

export const WORLD = { width: 2600, height: 1800 };

/** The simulation's fixed step, in seconds: 60 updates a second. */
export const STEP = 1 / 60;

/** A race is this many laps on every track. */
export const RACE_LAPS = 3;

/** Cars on the grid: the player plus this many AI rivals. */
export const GRID_CARS = 8;

/** Track ribbon half-width, in world units. */
export const TRACK_HALF_WIDTH = 62;

/** Pixels per second shown as 100 km/h on the speedometer. */
export const KMH_PER_PX = 0.42;

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** The three race modes on the title screen. */
export const MODES = [
  { id: 'cup', name: 'CUP', blurb: '3 races, points decide the champion' },
  { id: 'quick', name: 'QUICK RACE', blurb: 'One race, 8 cars, 3 laps' },
  { id: 'trial', name: 'TIME TRIAL', blurb: 'You alone against your ghost' },
];

/**
 * The eight cars. Each plays differently: top speed, acceleration, grip
 * (how sharply it turns) and drift (how long it holds a slide). The
 * silhouette field tells the renderer which body shape to draw, so cars
 * are told apart by shape as well as by colour.
 */
export const CARS = [
  { id: 'comet', name: 'COMET', color: '#ffcf3d', accent: '#1c1c22', topSpeed: 620, accel: 430, grip: 2.9, drift: 0.55, shape: 'wedge', blurb: 'Balanced all-rounder' },
  { id: 'falcon', name: 'FALCON', color: '#e5484d', accent: '#ffffff', topSpeed: 660, accel: 390, grip: 2.6, drift: 0.45, shape: 'long', blurb: 'Fastest on the straights' },
  { id: 'badger', name: 'BADGER', color: '#3da35d', accent: '#10231a', topSpeed: 590, accel: 500, grip: 3.1, drift: 0.7, shape: 'box', blurb: 'Rocket off the line' },
  { id: 'heron', name: 'HERON', color: '#4fc3f7', accent: '#0b2233', topSpeed: 610, accel: 440, grip: 3.4, drift: 0.5, shape: 'wedge', blurb: 'Corners on rails' },
  { id: 'wasp', name: 'WASP', color: '#ff8a3d', accent: '#2b1503', topSpeed: 640, accel: 420, grip: 2.7, drift: 0.85, shape: 'long', blurb: 'Drift king, loose rear' },
  { id: 'orchid', name: 'ORCHID', color: '#b678e8', accent: '#241031', topSpeed: 600, accel: 460, grip: 3.2, drift: 0.6, shape: 'box', blurb: 'Kind through chicanes' },
  { id: 'shark', name: 'SHARK', color: '#8b93a3', accent: '#101318', topSpeed: 650, accel: 400, grip: 2.8, drift: 0.4, shape: 'wedge', blurb: 'Heavy, planted, quick' },
  { id: 'ember', name: 'EMBER', color: '#ff5d8f', accent: '#2b0716', topSpeed: 615, accel: 450, grip: 3.0, drift: 0.75, shape: 'long', blurb: 'Slides, then bites' },
];

/**
 * The six tracks. Control points are fractions of the world (0..1), run
 * through a Catmull-Rom spline; each track has its own time of day, so
 * the same ribbon reads differently at sunset, at night and at dawn.
 * boostPads are fractions along the centreline (0..1) where a nitro pad
 * sits; corners lists the named corners shown on the track card.
 */
export const TRACKS = [
  {
    id: 'sunset-oval', name: 'SUNSET OVAL', place: 'Duskfall Coast',
    sky: '#2b1e4f', ground: '#3f6b4f', groundDark: '#355c43', asphalt: '#3a3f4a',
    edge: '#e8e4d8', curbA: '#e5484d', curbB: '#f5f2e8', time: 'SUNSET',
    points: [[0.16, 0.30], [0.30, 0.14], [0.62, 0.12], [0.84, 0.26], [0.86, 0.62], [0.66, 0.84], [0.32, 0.84], [0.13, 0.60]],
    boostPads: [0.22, 0.72], corners: ['Coast Bend', 'Lighthouse Turn'],
    blurb: 'Slipstream heaven',
  },
  {
    id: 'corkscrew-pass', name: 'CORKSCREW PASS', place: 'Ember Ridge',
    sky: '#3d1a12', ground: '#6b4a2f', groundDark: '#5d3f28', asphalt: '#41454f',
    edge: '#f0e6cc', curbA: '#ffcf3d', curbB: '#22242c', time: 'DUSK',
    points: [[0.14, 0.72], [0.22, 0.30], [0.38, 0.16], [0.52, 0.38], [0.44, 0.62], [0.60, 0.78], [0.78, 0.66], [0.86, 0.34], [0.68, 0.16], [0.84, 0.70], [0.52, 0.88], [0.28, 0.88]],
    boostPads: [0.18, 0.55, 0.9], corners: ['Corkscrew', 'Ridge Hairpin', 'Ember Esses'],
    blurb: 'S-curves that punish late braking',
  },
  {
    id: 'harbor-street', name: 'HARBOR STREET', place: 'Port Vela',
    sky: '#12283d', ground: '#5d6066', groundDark: '#4c4f55', asphalt: '#33373f',
    edge: '#ffd75e', curbA: '#e5484d', curbB: '#f5f2e8', time: 'DAY',
    points: [[0.14, 0.22], [0.44, 0.18], [0.72, 0.18], [0.86, 0.30], [0.86, 0.68], [0.70, 0.82], [0.42, 0.82], [0.16, 0.80], [0.16, 0.52]],
    boostPads: [0.3, 0.8], corners: ['Customs 90', 'Crane Square', 'Ferry Hairpin'],
    blurb: 'Ninety-degree walls, zero runoff',
  },
  {
    id: 'neon-docks', name: 'NEON DOCKS', place: 'Port Vela at night',
    sky: '#0b0b1e', ground: '#23233a', groundDark: '#1b1b2e', asphalt: '#2e2e42',
    edge: '#37e0c8', curbA: '#ff5d8f', curbB: '#37e0c8', time: 'NIGHT',
    points: [[0.12, 0.62], [0.20, 0.24], [0.42, 0.14], [0.66, 0.24], [0.58, 0.48], [0.74, 0.52], [0.86, 0.72], [0.62, 0.86], [0.34, 0.80], [0.22, 0.84]],
    boostPads: [0.25, 0.5, 0.75], corners: ['Glow Chicane', 'Container S', 'Neon Hairpin'],
    blurb: 'Tight chicanes under neon',
  },
  {
    id: 'meadow-ring', name: 'MEADOW RING', place: 'Green Hollow',
    sky: '#7ec8e3', ground: '#69a84f', groundDark: '#5b9445', asphalt: '#3f434c',
    edge: '#ffffff', curbA: '#e5484d', curbB: '#ffffff', time: 'MORNING',
    points: [[0.18, 0.50], [0.30, 0.20], [0.58, 0.14], [0.82, 0.30], [0.84, 0.66], [0.62, 0.86], [0.30, 0.82], [0.14, 0.68]],
    boostPads: [0.4, 0.85], corners: ['Hollow Dip', 'Oak Hairpin'],
    blurb: 'Fast, flowing, deceptively quick',
  },
  {
    id: 'grand-loop', name: 'GRAND LOOP', place: 'Duskfall City',
    sky: '#472b5e', ground: '#4a4a55', groundDark: '#3f3f49', asphalt: '#383c46',
    edge: '#e8e4d8', curbA: '#ffcf3d', curbB: '#e5484d', time: 'SUNSET',
    points: [[0.10, 0.55], [0.18, 0.22], [0.38, 0.12], [0.60, 0.18], [0.72, 0.36], [0.62, 0.55], [0.78, 0.62], [0.88, 0.78], [0.58, 0.88], [0.32, 0.82], [0.22, 0.70]],
    boostPads: [0.15, 0.45, 0.7, 0.92], corners: ['City Gate', 'The Loop', 'Station Hairpin', 'Grand Straight'],
    blurb: 'Everything, once',
  },
];

/** The three cups: each is two tracks, raced back to back for points. */
export const CUPS = [
  { id: 'dusk-cup', name: 'DUSK CUP', tracks: ['sunset-oval', 'corkscrew-pass'] },
  { id: 'harbor-cup', name: 'HARBOR CUP', tracks: ['harbor-street', 'neon-docks'] },
  { id: 'grand-cup', name: 'GRAND CUP', tracks: ['meadow-ring', 'grand-loop'] },
];

/** Points for places 1..8 in a cup race. */
export const CUP_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

/** Nitro: how much boost a full meter gives, and how a pad refills it. */
export const NITRO = { max: 100, padGain: 45, drainPerSecond: 55, boostAccel: 320 };

export const PALETTE = {
  hudPanel: 'rgba(10, 12, 20, 0.72)',
  hudText: '#f5f2e8',
  hudMuted: '#a8aeb8',
  hudAccent: '#ffcf3d',
  message: '#ffcf3d',
  danger: '#e5484d',
  ok: '#3da35d',
};
