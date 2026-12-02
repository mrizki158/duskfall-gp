// Everything on screen: the track, the cars, the smoke and sparks, the HUD
// and the menus. The renderer keeps a pre-painted track layer per track
// (ground, ribbon, curbs, start line) and draws the moving parts on top.
// The logical canvas is 1280x800; it scales to the window.
import {
  CARS, CUPS, CUP_POINTS, FONT, MODES, PALETTE, RACE_LAPS, TRACK_HALF_WIDTH, TRACKS,
} from './config.js';
import { kmh } from './physics.js';
import { SCREEN_COUNTDOWN, SCREEN_RACE, SCREEN_RESULTS, SCREEN_SELECT, SCREEN_TITLE, World } from './world.js';
import { clamp } from './random.js';

export const VIEW = { width: 1280, height: 800 };

const SKID_MAX = 700;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.trackLayer = null;
    this.trackLayerId = '';
    this.skids = [];
    this.particles = [];
    this.cameraMode = 'follow';
    // Deterministic pseudo-random for effects, so a staged screenshot
    // renders the same frame every time. Reset by stageShot.
    this._fxSeed = 12345;
  }

  /** Deterministic [0, 1) draw for effects; replaces Math.random here. */
  drand() {
    this._fxSeed = (this._fxSeed * 1103515245 + 12345) % 2147483648;
    return this._fxSeed / 2147483648;
  }

  resetFxSeed() {
    this._fxSeed = 12345;
  }

  /** Repaint the static track layer when the track changes. */
  ensureTrackLayer(world) {
    const id = world.track.def.id;
    if (this.trackLayerId === id && this.trackLayer) return;
    this.trackLayerId = id;
    this.skids = [];
    const track = world.track;
    const def = track.def;
    const layer = document.createElement('canvas');
    layer.width = 2600;
    layer.height = 1800;
    const g = layer.getContext('2d');
    // Ground.
    g.fillStyle = def.ground;
    g.fillRect(0, 0, 2600, 1800);
    // Ground texture: seeded speckles and darker patches.
    let seed = 1234567;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let i = 0; i < 900; i += 1) {
      g.fillStyle = rnd() > 0.5 ? def.groundDark : def.ground;
      g.globalAlpha = 0.25 + rnd() * 0.3;
      const r = 12 + rnd() * 42;
      g.beginPath();
      g.arc(rnd() * 2600, rnd() * 1800, r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    // Ribbon: wide border, then asphalt, then edge lines.
    const path = new Path2D();
    track.points.forEach((p, i) => {
      if (i === 0) path.moveTo(p.x, p.y);
      else path.lineTo(p.x, p.y);
    });
    path.closePath();
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.strokeStyle = def.edge;
    g.lineWidth = TRACK_HALF_WIDTH * 2 + 14;
    g.stroke(path);
    // Curbs: red/white dashes along both edges.
    g.setLineDash([34, 34]);
    g.strokeStyle = def.curbA;
    g.lineWidth = 10;
    g.stroke(path);
    g.setLineDash([34, 34]);
    g.lineDashOffset = 34;
    g.strokeStyle = def.curbB;
    g.stroke(path);
    g.setLineDash([]);
    g.strokeStyle = def.asphalt;
    g.lineWidth = TRACK_HALF_WIDTH * 2 - 8;
    g.stroke(path);
    // Centre dashed line.
    g.setLineDash([26, 30]);
    g.strokeStyle = 'rgba(245, 242, 232, 0.55)';
    g.lineWidth = 4;
    g.stroke(path);
    g.setLineDash([]);
    // Start/finish: a checkered band across the ribbon at sample 0.
    const s = track.points[0];
    const nx = Math.cos(s.angle + Math.PI / 2);
    const ny = Math.sin(s.angle + Math.PI / 2);
    const rows = 2;
    const cols = 8;
    const cell = (TRACK_HALF_WIDTH * 2) / cols;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        g.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f2e8';
        const cx = s.x + nx * (-TRACK_HALF_WIDTH + c * cell) - Math.cos(s.angle) * (r - 0.5) * 14;
        const cy = s.y + ny * (-TRACK_HALF_WIDTH + c * cell) - Math.sin(s.angle) * (r - 0.5) * 14;
        g.save();
        g.translate(cx, cy);
        g.rotate(s.angle);
        g.fillRect(-7, -cell / 2, 14, cell);
        g.restore();
      }
    }
    // Boost pads: chevrons on the ribbon.
    for (const pad of track.pads) {
      const p = track.points[pad.index];
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.angle);
      g.fillStyle = '#37e0c8';
      for (let k = -1; k <= 1; k += 1) {
        g.beginPath();
        g.moveTo(-16 + k * 14, -26);
        g.lineTo(2 + k * 14, 0);
        g.lineTo(-16 + k * 14, 26);
        g.lineTo(-4 + k * 14, 0);
        g.closePath();
        g.fill();
      }
      g.restore();
    }
    // Corner name plates, placed beside the track at the named corners.
    g.font = `700 26px ${FONT}`;
    g.textAlign = 'center';
    def.corners.forEach((name, i) => {
      const idx = Math.floor(((i + 0.5) / def.corners.length) * track.length);
      const p = track.points[idx];
      const ox = Math.cos(p.angle + Math.PI / 2) * (TRACK_HALF_WIDTH + 70);
      const oy = Math.sin(p.angle + Math.PI / 2) * (TRACK_HALF_WIDTH + 70);
      g.fillStyle = 'rgba(10, 12, 20, 0.55)';
      const w = g.measureText(name).width + 24;
      g.fillRect(p.x + ox - w / 2, p.y + oy - 18, w, 34);
      g.fillStyle = '#f5f2e8';
      g.fillText(name, p.x + ox, p.y + oy + 8);
    });
    this.trackLayer = layer;
  }

  /** Per-frame effects from car state: skid marks, smoke and sparks. */
  updateFx(world, dt) {
    for (const car of world.cars) {
      const fx = Math.cos(car.angle);
      const fy = Math.sin(car.angle);
      const nx = Math.cos(car.angle + Math.PI / 2);
      const ny = Math.sin(car.angle + Math.PI / 2);
      // Rear axle, both wheels.
      const rx = car.x - fx * 18;
      const ry = car.y - fy * 18;
      const lx = rx + nx * 10;
      const ly = ry + ny * 10;
      const rx2 = rx - nx * 10;
      const ry2 = ry - ny * 10;
      if (!car._fx) car._fx = { lx, ly, rx: rx2, ry: ry2 };
      if (car.drifting && Math.abs(car.speed) > 200) {
        this.addSkid(car._fx.lx, car._fx.ly, lx, ly, 2.2);
        this.addSkid(car._fx.rx, car._fx.ry, rx2, ry2, 2.2);
        if (this.drand() < 0.6) this.addSmoke(rx, ry, '#cfd3da');
      }
      if (car.scraping && this.drand() < 0.5) {
        this.addSparks(car.x + nx * Math.sign(car.lateral) * 14, car.y + ny * Math.sign(car.lateral) * 14);
      }
      if (car.boosting && this.drand() < 0.7) {
        this.addSmoke(car.x - fx * 26, car.y - fy * 26, '#37e0c8');
      }
      car._fx = { lx, ly, rx: rx2, ry: ry2 };
    }
  }

  /** Add a skid segment between two rear-wheel positions. */
  addSkid(x1, y1, x2, y2, life) {
    this.skids.push({ x1, y1, x2, y2, life });
    if (this.skids.length > SKID_MAX) this.skids.splice(0, this.skids.length - SKID_MAX);
  }

  addSmoke(x, y, color) {
    this.particles.push({ x, y, vx: (this.drand() - 0.5) * 30, vy: (this.drand() - 0.5) * 30, life: 0.7, max: 0.7, size: 14, color });
    if (this.particles.length > 240) this.particles.splice(0, this.particles.length - 240);
  }

  addSparks(x, y) {
    for (let i = 0; i < 6; i += 1) {
      this.particles.push({
        x, y,
        vx: (this.drand() - 0.5) * 260,
        vy: (this.drand() - 0.5) * 260,
        life: 0.35, max: 0.35, size: 3, color: '#ffd75e',
      });
    }
  }

  /** Camera transform for this frame: follow, chase or whole-track overview. */
  camera(world) {
    const mode = this.cameraMode;
    if (mode === 'overview') {
      const b = world.track.bounds;
      const scale = Math.min(VIEW.width / (b.maxX - b.minX), VIEW.height / (b.maxY - b.minY));
      return {
        scale,
        x: (b.minX + b.maxX) / 2,
        y: (b.minY + b.maxY) / 2,
      };
    }
    const player = world.player;
    const zoom = mode === 'chase' ? 0.95 : 0.8;
    const ahead = 90;
    return {
      scale: zoom,
      x: player ? player.x + Math.cos(player.angle) * ahead : 1300,
      y: player ? player.y + Math.sin(player.angle) * ahead : 900,
    };
  }

  draw(world, dt) {
    const ctx = this.ctx;
    const def = world.track.def;
    this.ensureTrackLayer(world);
    ctx.save();
    ctx.fillStyle = def.sky;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const cam = this.camera(world);
    ctx.translate(VIEW.width / 2, VIEW.height / 2);
    ctx.scale(cam.scale, cam.scale);
    ctx.translate(-cam.x, -cam.y);
    ctx.drawImage(this.trackLayer, 0, 0);
    this.drawSkids(ctx, dt);
    this.drawPadsGlow(ctx, world);
    // Ghost first, under the cars.
    const ghost = world.ghostPose ? world.ghostPose() : null;
    if (ghost) this.drawCar(ctx, ghost.x, ghost.y, ghost.angle, '#ffffff', 0.45, 'wedge', 0);
    for (const car of world.cars) {
      this.drawCar(ctx, car.x, car.y, car.angle, car.def.color, 1, car.def.shape, car.position);
      if (car.isPlayer) this.drawPlayerMarker(ctx, car);
    }
    this.drawParticles(ctx, dt);
    ctx.restore();

    if (world.screen === SCREEN_TITLE) this.drawTitle(world);
    else if (world.screen === SCREEN_SELECT) this.drawSelect(world);
    else if (world.screen === SCREEN_COUNTDOWN) this.drawRaceHud(world);
    else if (world.screen === SCREEN_RACE) this.drawRaceHud(world);
    else if (world.screen === SCREEN_RESULTS) this.drawResults(world);
    if (world.screen === SCREEN_COUNTDOWN) this.drawCountdown(world);
    if (world.messageT > 0 && (world.screen === SCREEN_RACE || world.screen === SCREEN_COUNTDOWN)) {
      this.drawCentreMessage(world.message, Math.min(1, world.messageT));
    }
  }

  drawSkids(ctx, dt) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const s of this.skids) {
      s.life -= dt;
      if (s.life <= 0) continue;
      ctx.strokeStyle = `rgba(20, 20, 24, ${Math.min(0.55, s.life)})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
    this.skids = this.skids.filter((s) => s.life > 0);
    ctx.restore();
  }

  drawPadsGlow(ctx, world) {
    const t = world.raceTime;
    ctx.save();
    for (const pad of world.track.pads) {
      const pulse = 0.35 + 0.2 * Math.sin(t * 4 + pad.index);
      ctx.fillStyle = `rgba(55, 224, 200, ${pulse})`;
      ctx.beginPath();
      ctx.arc(pad.x, pad.y, 34, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawCar(ctx, x, y, angle, color, alpha, shape, position) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = color;
    ctx.beginPath();
    if (shape === 'wedge') {
      ctx.moveTo(24, 0);
      ctx.lineTo(12, -11);
      ctx.lineTo(-20, -11);
      ctx.lineTo(-22, 0);
      ctx.lineTo(-20, 11);
      ctx.lineTo(12, 11);
      ctx.closePath();
    } else if (shape === 'long') {
      ctx.moveTo(26, -8);
      ctx.lineTo(26, 8);
      ctx.lineTo(-24, 10);
      ctx.lineTo(-24, -10);
      ctx.closePath();
    } else {
      ctx.roundRect(-22, -11, 44, 22, 6);
    }
    ctx.fill();
    ctx.shadowColor = 'transparent';
    // Cabin and stripe.
    ctx.fillStyle = 'rgba(10, 14, 22, 0.85)';
    ctx.beginPath();
    if (shape === 'wedge') {
      ctx.moveTo(8, 0);
      ctx.lineTo(0, -7);
      ctx.lineTo(-10, -7);
      ctx.lineTo(-12, 0);
      ctx.lineTo(-10, 7);
      ctx.lineTo(0, 7);
      ctx.closePath();
    } else {
      ctx.roundRect(-8, -8, 16, 16, 4);
    }
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(-22, -2, 44, 4);
    // Headlights and tail.
    ctx.fillStyle = '#fff8d0';
    ctx.fillRect(20, -9, 3, 4);
    ctx.fillRect(20, 5, 3, 4);
    ctx.fillStyle = '#e5484d';
    ctx.fillRect(-23, -9, 3, 4);
    ctx.fillRect(-23, 5, 3, 4);
    // Position number on the roof.
    if (position > 0) {
      ctx.fillStyle = 'rgba(10, 12, 20, 0.9)';
      ctx.beginPath();
      ctx.arc(2, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 11px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(position), 2, 0.5);
    }
    ctx.restore();
  }

  drawPlayerMarker(ctx, car) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-26, -15, 52, 30, 8);
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('YOU', car.x, car.y - 34);
    ctx.restore();
  }

  drawParticles(ctx, dt) {
    ctx.save();
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.globalAlpha = Math.max(0, p.life / p.max) * 0.7;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - p.life / p.max), 0, Math.PI * 2);
      ctx.fill();
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    ctx.restore();
  }

  panel(ctx, x, y, w, h) {
    ctx.save();
    ctx.fillStyle = PALETTE.hudPanel;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.restore();
  }

  text(ctx, str, x, y, size, color, weight = 700, align = 'left') {
    ctx.save();
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(str, x, y);
    ctx.restore();
  }

  /** The in-race HUD: lap, position, times, speed, nitro and minimap. */
  drawRaceHud(world) {
    const ctx = this.ctx;
    const player = world.player;
    const track = world.track;
    // Top-left: lap and position.
    this.panel(ctx, 16, 14, 250, 64);
    this.text(ctx, `LAP ${Math.min(player.lap, RACE_LAPS)}/${RACE_LAPS}`, 30, 42, 26, PALETTE.hudText);
    this.text(ctx, `P${player.position} / ${world.cars.length}`, 150, 42, 26, PALETTE.hudAccent);
    this.text(ctx, world.mode.id === 'cup' ? world.cup.def.name : world.trackDef.name, 30, 66, 13, PALETTE.hudMuted);
    // Top-centre: race time and best lap.
    this.panel(ctx, VIEW.width / 2 - 150, 14, 300, 64);
    this.text(ctx, World.formatMs(world.raceMs), VIEW.width / 2, 42, 26, PALETTE.hudText, 700, 'center');
    const best = player.bestLapMs || world.playerBestMs;
    this.text(ctx, `BEST ${World.formatMs(best)}`, VIEW.width / 2, 66, 13, PALETTE.hudMuted, 600, 'center');
    // Top-right: standings, top 4.
    this.panel(ctx, VIEW.width - 236, 14, 220, 20 + world.standings.length * 20);
    this.text(ctx, 'STANDINGS', VIEW.width - 222, 34, 13, PALETTE.hudMuted);
    world.standings.forEach((car, i) => {
      const y = 56 + i * 20;
      ctx.fillStyle = car.def.color;
      ctx.fillRect(VIEW.width - 222, y - 10, 12, 12);
      this.text(ctx, `P${i + 1}`, VIEW.width - 204, y + 2, 13, car.isPlayer ? PALETTE.hudAccent : PALETTE.hudText, 700);
      this.text(ctx, car.def.name, VIEW.width - 170, y + 2, 13, car.isPlayer ? PALETTE.hudAccent : PALETTE.hudText, 600);
      const gap = car.finished ? World.formatMs(car.finishMs) : `+${(raceGap(world, car) / 1000).toFixed(1)}s`;
      this.text(ctx, gap, VIEW.width - 30, y + 2, 12, PALETTE.hudMuted, 600, 'right');
    });
    // Bottom-right: big speed readout.
    const speed = kmh(player);
    this.panel(ctx, VIEW.width - 210, VIEW.height - 96, 194, 82);
    this.text(ctx, String(speed), VIEW.width - 66, VIEW.height - 34, 52, PALETTE.hudText, 800, 'right');
    this.text(ctx, 'km/h', VIEW.width - 24, VIEW.height - 34, 16, PALETTE.hudMuted, 600, 'right');
    this.text(ctx, player.boosting ? 'NITRO!' : 'SPEED', VIEW.width - 196, VIEW.height - 66, 13, player.boosting ? '#37e0c8' : PALETTE.hudMuted);
    // Bottom-centre: nitro meter.
    this.panel(ctx, VIEW.width / 2 - 130, VIEW.height - 56, 260, 42);
    this.text(ctx, 'NITRO [SPACE]', VIEW.width / 2 - 116, VIEW.height - 28, 13, PALETTE.hudMuted);
    ctx.fillStyle = '#22242e';
    ctx.fillRect(VIEW.width / 2 - 116, VIEW.height - 24, 232, 10);
    ctx.fillStyle = player.nitro > 25 ? '#37e0c8' : '#e5484d';
    ctx.fillRect(VIEW.width / 2 - 116, VIEW.height - 24, 232 * (player.nitro / 100), 10);
    this.drawMinimap(world);
    // Controls hint, first seconds only.
    if (world.raceTime < 6 && world.screen === SCREEN_RACE) {
      this.text(ctx, 'Arrows / WASD drive · SPACE nitro · R restart · M mute', VIEW.width / 2, VIEW.height - 66, 14, 'rgba(245,242,232,0.85)', 600, 'center');
    }
  }

  /** The minimap: the whole track, every car as a dot, the player white. */
  drawMinimap(world) {
    const ctx = this.ctx;
    const track = world.track;
    const w = 220;
    const h = 150;
    const x0 = 16;
    const y0 = VIEW.height - h - 14;
    this.panel(ctx, x0, y0, w, h);
    const b = track.bounds;
    const scale = Math.min((w - 24) / (b.maxX - b.minX), (h - 24) / (b.maxY - b.minY));
    const ox = x0 + 12 + ((w - 24) - (b.maxX - b.minX) * scale) / 2 - b.minX * scale;
    const oy = y0 + 12 + ((h - 24) - (b.maxY - b.minY) * scale) / 2 - b.minY * scale;
    ctx.save();
    ctx.strokeStyle = 'rgba(245,242,232,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    track.points.forEach((p, i) => {
      const px = ox + p.x * scale;
      const py = oy + p.y * scale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
    // Finish line tick.
    const s = track.points[0];
    ctx.fillStyle = '#ffcf3d';
    ctx.fillRect(ox + s.x * scale - 4, oy + s.y * scale - 4, 8, 8);
    for (const car of world.cars) {
      ctx.fillStyle = car.isPlayer ? '#ffffff' : car.def.color;
      ctx.beginPath();
      ctx.arc(ox + car.x * scale, oy + car.y * scale, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    this.text(ctx, track.name, x0 + 12, y0 + h - 8, 12, PALETTE.hudMuted, 700);
  }

  drawCountdown(world) {
    const ctx = this.ctx;
    const t = COUNTDOWN_TOTAL - world.countdownT;
    const lights = Math.floor(t / 0.7);
    ctx.save();
    ctx.fillStyle = 'rgba(8, 10, 18, 0.45)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    for (let i = 0; i < 3; i += 1) {
      const x = VIEW.width / 2 - 90 + i * 90;
      const lit = i < lights;
      ctx.fillStyle = lit ? '#e5484d' : '#3a3f4a';
      ctx.beginPath();
      ctx.arc(x, 300, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245,242,232,0.6)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    const label = lights >= 3 ? 'GO!' : String(3 - lights);
    this.text(ctx, label, VIEW.width / 2, 440, 84, lights >= 3 ? '#3da35d' : PALETTE.hudText, 800, 'center');
    this.text(ctx, `${world.trackDef.name} · ${RACE_LAPS} LAPS · ${world.cars.length} CARS`, VIEW.width / 2, 500, 20, PALETTE.hudMuted, 600, 'center');
    ctx.restore();
  }

  drawCentreMessage(message, alpha) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `800 64px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = PALETTE.message;
    ctx.fillText(message, VIEW.width / 2, 260);
    ctx.restore();
  }

  drawTitle(world) {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(8, 10, 18, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    this.text(ctx, 'DUSKFALL GP', VIEW.width / 2, 210, 96, '#ffcf3d', 800, 'center');
    this.text(ctx, '6 TRACKS · 8 CARS · 3 CUPS · NITRO · DRIFT · GHOSTS', VIEW.width / 2, 258, 20, PALETTE.hudText, 700, 'center');
    this.text(ctx, 'An original top-down racer — no licences, no copies, just corners.', VIEW.width / 2, 292, 16, PALETTE.hudMuted, 600, 'center');
    world.hotspots = [];
    MODES.forEach((mode, i) => {
      const y = 350 + i * 74;
      const selected = i === world.modeIndex;
      ctx.fillStyle = selected ? '#ffcf3d' : 'rgba(10, 12, 20, 0.72)';
      ctx.beginPath();
      ctx.roundRect(VIEW.width / 2 - 260, y, 520, 60, 12);
      ctx.fill();
      this.text(ctx, mode.name, VIEW.width / 2 - 240, y + 26, 24, selected ? '#14141c' : PALETTE.hudText, 800);
      this.text(ctx, mode.blurb, VIEW.width / 2 - 240, y + 48, 14, selected ? '#3a3a44' : PALETTE.hudMuted, 600);
      world.hotspots.push({
        x: VIEW.width / 2 - 260, y, w: 520, h: 60,
        action: () => {
          world.modeIndex = i;
          world.mode = MODES[i];
          world.menuConfirm();
        },
      });
    });
    this.text(ctx, 'ENTER select · ARROWS choose · SPACE nitro · M mute', VIEW.width / 2, 620, 15, PALETTE.hudMuted, 600, 'center');
    this.text(ctx, 'A demo race runs behind this menu — every car is AI-driven.', VIEW.width / 2, 648, 14, PALETTE.hudMuted, 600, 'center');
    ctx.restore();
  }

  drawSelect(world) {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(8, 10, 18, 0.62)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    this.text(ctx, 'PICK YOUR CAR', 60, 90, 34, PALETTE.hudText, 800);
    this.text(ctx, `${world.mode.name} · ${world.trackDef.name}`, 60, 122, 17, PALETTE.hudMuted, 600);
    world.hotspots = [];
    // Car cards: two rows of four.
    CARS.forEach((car, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x = 60 + col * 300;
      const y = 150 + row * 150;
      const selected = i === world.carIndex;
      ctx.fillStyle = selected ? '#ffcf3d' : 'rgba(10, 12, 20, 0.78)';
      ctx.beginPath();
      ctx.roundRect(x, y, 280, 132, 12);
      ctx.fill();
      // The car, drawn big on its card.
      ctx.save();
      ctx.translate(x + 70, y + 66);
      ctx.scale(2.1, 2.1);
      ctx.rotate(0);
      this.drawCarShapeOnly(ctx, car);
      ctx.restore();
      const fg = selected ? '#14141c' : PALETTE.hudText;
      const mg = selected ? '#3a3a44' : PALETTE.hudMuted;
      this.text(ctx, car.name, x + 130, y + 42, 24, fg, 800);
      this.text(ctx, car.blurb, x + 130, y + 66, 13, mg, 600);
      this.text(ctx, `TOP ${Math.round(car.topSpeed * 0.42)} km/h · GRIP ${car.grip.toFixed(1)}`, x + 130, y + 92, 13, mg, 600);
      this.text(ctx, `DRIFT ${car.drift.toFixed(2)}`, x + 130, y + 112, 13, mg, 600);
      world.hotspots.push({
        x, y, w: 280, h: 132,
        action: () => {
          world.carIndex = i;
          world.carDef = CARS[i];
        },
      });
    });
    // Track cards: six across the bottom.
    this.text(ctx, 'PICK YOUR TRACK', 60, 490, 26, PALETTE.hudText, 800);
    TRACKS.forEach((track, i) => {
      const x = 60 + i * 200;
      const y = 510;
      const selected = i === world.trackIndex;
      ctx.fillStyle = selected ? '#ffcf3d' : 'rgba(10, 12, 20, 0.78)';
      ctx.beginPath();
      ctx.roundRect(x, y, 188, 96, 12);
      ctx.fill();
      const fg = selected ? '#14141c' : PALETTE.hudText;
      const mg = selected ? '#3a3a44' : PALETTE.hudMuted;
      this.text(ctx, track.name, x + 14, y + 28, 16, fg, 800);
      this.text(ctx, track.place, x + 14, y + 50, 13, mg, 600);
      this.text(ctx, `${track.time} · ${track.corners.length} NAMED CORNERS`, x + 14, y + 72, 11, mg, 600);
      this.text(ctx, track.blurb, x + 14, y + 90, 11, mg, 600);
      world.hotspots.push({
        x, y, w: 188, h: 96,
        action: () => {
          world.trackIndex = i;
          world.trackDef = TRACKS[i];
          world.track = world.tracks[TRACKS[i].id];
        },
      });
    });
    // Start button.
    ctx.fillStyle = '#3da35d';
    ctx.beginPath();
    ctx.roundRect(VIEW.width / 2 - 160, 640, 320, 64, 12);
    ctx.fill();
    this.text(ctx, 'START RACE  ▶', VIEW.width / 2, 682, 26, '#ffffff', 800, 'center');
    world.hotspots.push({
      x: VIEW.width / 2 - 160, y: 640, w: 320, h: 64,
      action: () => world.menuConfirm(),
    });
    this.text(ctx, 'ARROWS move · ENTER starts · ESC back', VIEW.width / 2, 740, 14, PALETTE.hudMuted, 600, 'center');
    ctx.restore();
  }

  /** Draw just a car body (no number, no marker) for the select cards. */
  drawCarShapeOnly(ctx, car) {
    ctx.fillStyle = car.color;
    ctx.beginPath();
    if (car.shape === 'wedge') {
      ctx.moveTo(24, 0);
      ctx.lineTo(12, -11);
      ctx.lineTo(-20, -11);
      ctx.lineTo(-22, 0);
      ctx.lineTo(-20, 11);
      ctx.lineTo(12, 11);
      ctx.closePath();
    } else if (car.shape === 'long') {
      ctx.moveTo(26, -8);
      ctx.lineTo(26, 8);
      ctx.lineTo(-24, 10);
      ctx.lineTo(-24, -10);
      ctx.closePath();
    } else {
      ctx.roundRect(-22, -11, 44, 22, 6);
    }
    ctx.fill();
    // A dark outline so a pale car still reads on a pale card.
    ctx.strokeStyle = 'rgba(10, 12, 20, 0.9)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(10, 14, 22, 0.85)';
    ctx.beginPath();
    ctx.roundRect(-8, -8, 16, 16, 4);
    ctx.fill();
  }

  drawResults(world) {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(8, 10, 18, 0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const player = world.player;
    const playerWon = player && player.position === 1;
    this.text(ctx, playerWon ? 'YOU WIN!' : `P${player.position} — RACE OVER`, VIEW.width / 2, 110, 56, playerWon ? '#ffcf3d' : PALETTE.hudText, 800, 'center');
    this.text(ctx, `${world.trackDef.name} · ${RACE_LAPS} LAPS · ${Math.round(world.track.loopLength)} m PER LAP`, VIEW.width / 2, 148, 17, PALETTE.hudMuted, 600, 'center');
    // Standings table.
    const x0 = VIEW.width / 2 - 330;
    this.panel(ctx, x0, 180, 660, 60 + world.standings.length * 34);
    this.text(ctx, 'POS', x0 + 20, 214, 14, PALETTE.hudMuted);
    this.text(ctx, 'DRIVER', x0 + 90, 214, 14, PALETTE.hudMuted);
    this.text(ctx, 'BEST LAP', x0 + 360, 214, 14, PALETTE.hudMuted);
    this.text(ctx, 'TOTAL', x0 + 500, 214, 14, PALETTE.hudMuted);
    world.standings.forEach((car, i) => {
      const y = 226 + i * 34;
      const fg = car.isPlayer ? PALETTE.hudAccent : PALETTE.hudText;
      ctx.fillStyle = car.def.color;
      ctx.fillRect(x0 + 20, y - 2, 14, 14);
      this.text(ctx, `P${i + 1}`, x0 + 48, y + 12, 16, fg, 800);
      this.text(ctx, `${car.def.name}${car.isPlayer ? '  (YOU)' : ''}`, x0 + 90, y + 12, 16, fg, 700);
      this.text(ctx, World.formatMs(car.bestLapMs), x0 + 360, y + 12, 16, fg, 600);
      this.text(ctx, car.finished ? World.formatMs(car.finishMs) : 'DNF', x0 + 500, y + 12, 16, fg, 600);
      if (world.mode.id === 'cup') {
        this.text(ctx, `+${CUP_POINTS[i] || 0} PTS`, x0 + 600, y + 12, 14, PALETTE.hudMuted, 600);
      }
    });
    // Cup table, when racing a cup.
    if (world.mode.id === 'cup' && world.cup) {
      const table = world.cupTable();
      const y0 = 260 + world.standings.length * 34;
      this.text(ctx, `${world.cup.def.name} — POINTS AFTER RACE ${world.cup.raceIndex + 1}`, VIEW.width / 2, y0, 18, PALETTE.hudText, 800, 'center');
      table.slice(0, 4).forEach((row, i) => {
        this.text(ctx, `${i + 1}. ${row.def.name} — ${row.pts} PTS`, VIEW.width / 2, y0 + 28 + i * 24, 16, PALETTE.hudText, 600, 'center');
      });
    }
    // Buttons.
    world.hotspots = [];
    const again = world.mode.id === 'cup' && world.cup && world.cupRaceIndex < world.cup.def.tracks.length - 1;
    const label = again ? 'NEXT RACE  ▶' : 'RACE AGAIN  ▶';
    ctx.fillStyle = '#3da35d';
    ctx.beginPath();
    ctx.roundRect(VIEW.width / 2 - 260, 660, 240, 56, 12);
    ctx.fill();
    this.text(ctx, label, VIEW.width / 2 - 140, 696, 20, '#ffffff', 800, 'center');
    world.hotspots.push({
      x: VIEW.width / 2 - 260, y: 660, w: 240, h: 56,
      action: () => world.menuConfirm(),
    });
    ctx.fillStyle = 'rgba(10, 12, 20, 0.78)';
    ctx.beginPath();
    ctx.roundRect(VIEW.width / 2 + 20, 660, 240, 56, 12);
    ctx.fill();
    this.text(ctx, 'MAIN MENU', VIEW.width / 2 + 140, 696, 20, PALETTE.hudText, 800, 'center');
    world.hotspots.push({
      x: VIEW.width / 2 + 20, y: 660, w: 240, h: 56,
      action: () => world.menuBack(),
    });
    ctx.restore();
  }
}

/** Gap from the leader in ms, for the standings panel. */
function raceGap(world, car) {
  const leader = world.standings[0];
  if (!leader || car === leader) return 0;
  const lp = (leader.lap - 1) + world.track.progressOf(leader.sample);
  const cp = (car.lap - 1) + world.track.progressOf(car.sample);
  const dist = (lp - cp) * world.track.loopLength;
  const speed = Math.max(120, Math.abs(leader.speed));
  return (dist / speed) * 1000;
}

const COUNTDOWN_TOTAL = 2.4;
