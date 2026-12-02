// Keyboard, mouse and touch input. The game is driven with arrows or
// WASD, Space for nitro, Enter to confirm, Esc to go back, M to mute and
// R to restart a race. Pointer clicks are reported as normalised canvas
// coordinates so menus can use them as buttons.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set();
    this.clicks = [];
    this.canvas = canvas;
    this.touch = { steer: 0, throttle: false, brake: false, nitro: false };
    window.addEventListener('keydown', (event) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
        event.preventDefault();
      }
      if (!event.repeat) this.pressed.add(event.code);
      this.keys.add(event.code);
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
    });
    canvas.addEventListener('pointerdown', (event) => {
      const rect = canvas.getBoundingClientRect();
      this.clicks.push({
        x: (event.clientX - rect.left) * (canvas.width / rect.width),
        y: (event.clientY - rect.top) * (canvas.height / rect.height),
      });
    });
  }

  /** -1 (left) .. 1 (right) from arrows, WASD or touch steering. */
  steerAxis() {
    let steer = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) steer -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) steer += 1;
    return steer + this.touch.steer;
  }

  throttleHeld() {
    return this.keys.has('ArrowUp') || this.keys.has('KeyW') || this.touch.throttle;
  }

  brakeHeld() {
    return this.keys.has('ArrowDown') || this.keys.has('KeyS') || this.touch.brake;
  }

  nitroHeld() {
    return this.keys.has('Space') || this.keys.has('ShiftLeft') || this.touch.nitro;
  }

  /** True once for a key pressed since the last frame; then consumed. */
  wasPressed(code) {
    if (this.pressed.has(code)) {
      this.pressed.delete(code);
      return true;
    }
    return false;
  }

  /** Clicks since the last frame, in canvas pixels; then consumed. */
  takeClicks() {
    const out = this.clicks;
    this.clicks = [];
    return out;
  }

  /** End-of-frame housekeeping: clear one-shot presses. */
  endFrame() {
    this.pressed.clear();
  }
}
