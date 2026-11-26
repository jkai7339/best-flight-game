// Sky Courier — keyboard and mouse input.
// One job: turn keys and pointer drags into stick, rudder and throttle values,
// and surface single-press actions (gear, flaps, camera, pause, mute).

export function createInput(canvas) {
  const keys = new Set();
  const input = {
    elevator: 0, // +1 pulls the nose up
    aileron: 0, // +1 rolls right
    rudder: 0,
    throttle: 0.7,
    brake: false,
    mouseSteer: false,
    mousePitch: 0,
    mouseRoll: 0,
    _pressed: new Set(),

    isDown(code) {
      return keys.has(code);
    },
    // True once, on the frame the key went down.
    wasPressed(code) {
      return this._pressed.has(code);
    },
    endFrame() {
      this._pressed.clear();
    },
  };

  const KEY_ACTIONS = {
    KeyG: 'gear',
    KeyF: 'flaps',
    KeyC: 'camera',
    KeyP: 'pause',
    KeyM: 'mute',
    KeyR: 'restart',
    Escape: 'pause',
  };
  const actions = new Map();

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    keys.add(e.code);
    if (KEY_ACTIONS[e.code]) {
      input._pressed.add(e.code);
      actions.set(KEY_ACTIONS[e.code], true);
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  // Mouse: hold the left button and drag to steer, like a virtual stick.
  // The wheel trims the throttle. Clicking is for menus, handled by the DOM.
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.target !== canvas) return;
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    input.mouseRoll += dx * 0.004;
    input.mousePitch += dy * 0.004;
    input.mouseRoll = Math.max(-1, Math.min(1, input.mouseRoll));
    input.mousePitch = Math.max(-1, Math.min(1, input.mousePitch));
    input.mouseSteer = true;
  });
  const endDrag = () => {
    dragging = false;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    input.throttle = Math.max(0, Math.min(1, input.throttle - Math.sign(e.deltaY) * 0.06));
  }, { passive: false });

  // Recompute the stick every frame from keys + mouse.
  input.poll = (dt) => {
    let elevator = 0;
    let aileron = 0;
    if (keys.has('ArrowUp') || keys.has('KeyS')) elevator += 1;
    if (keys.has('ArrowDown') || keys.has('KeyW')) elevator -= 1;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) aileron -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) aileron += 1;
    if (input.mouseSteer) {
      // The mouse stick decays back to centre when released.
      if (!dragging) {
        input.mousePitch *= 0.92;
        input.mouseRoll *= 0.92;
        if (Math.abs(input.mousePitch) < 0.02) input.mousePitch = 0;
        if (Math.abs(input.mouseRoll) < 0.02) input.mouseRoll = 0;
      }
      elevator += -input.mousePitch;
      aileron += input.mouseRoll;
    }
    input.elevator = Math.max(-1, Math.min(1, elevator));
    input.aileron = Math.max(-1, Math.min(1, aileron));
    input.rudder = (keys.has('KeyQ') ? -1 : 0) + (keys.has('KeyE') ? 1 : 0);
    // Throttle keys: Shift up, Control down (and W/S are pitch, per the card).
    if (keys.has('ShiftLeft') || keys.has('ShiftRight')) {
      input.throttle = Math.min(1, input.throttle + 0.5 * dt);
    }
    if (keys.has('ControlLeft') || keys.has('ControlRight')) {
      input.throttle = Math.max(0, input.throttle - 0.5 * dt);
    }
    input.brake = keys.has('KeyB') || keys.has('Space');
    // Edge-triggered actions, consumed by the caller.
    input.action = (name) => {
      if (actions.get(name)) {
        actions.set(name, false);
        return true;
      }
      return false;
    };
  };

  return input;
}
