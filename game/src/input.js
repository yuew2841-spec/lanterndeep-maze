// Keyboard and mouse, both genuinely used: WASD/arrows walk, Shift sprints,
// Space or left-click chalks a mark, E or right-click fires a compass pulse,
// the mouse leans the lantern toward the cursor, and clicking the parchment
// map pings it. Input is polled each frame; one-shot presses queue as events.

export function createInput(canvas, view) {
  const keys = new Set();
  const pressed = new Set();
  const mouse = { x: view.w / 2, y: view.h / 2, down: false, inside: false };
  const clicks = [];

  const GAME_KEYS = new Set([
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'Space', 'ShiftLeft', 'ShiftRight', 'KeyE', 'KeyP', 'KeyH', 'KeyM', 'KeyR',
    'Enter', 'Escape',
  ]);

  window.addEventListener('keydown', (e) => {
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); mouse.down = false; });

  function toViewCoords(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (view.w / rect.width),
      y: (e.clientY - rect.top) * (view.h / rect.height),
    };
  }

  canvas.addEventListener('mousemove', (e) => {
    const p = toViewCoords(e);
    mouse.x = p.x; mouse.y = p.y; mouse.inside = true;
  });
  canvas.addEventListener('mouseleave', () => { mouse.inside = false; mouse.down = false; });
  canvas.addEventListener('mousedown', (e) => {
    const p = toViewCoords(e);
    mouse.x = p.x; mouse.y = p.y;
    if (e.button === 0) mouse.down = true;
    clicks.push({ x: p.x, y: p.y, button: e.button });
  });
  window.addEventListener('mouseup', (e) => { if (e.button === 0) mouse.down = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    mouse,
    isDown(...codes) { return codes.some((c) => keys.has(c)); },
    // One-shot: true once per physical press.
    wasPressed(...codes) {
      let hit = false;
      for (const c of codes) if (pressed.has(c)) { pressed.delete(c); hit = true; }
      return hit;
    },
    takeClicks() { return clicks.splice(0, clicks.length); },
    endFrame() { pressed.clear(); },
    moveVector() {
      let x = 0, y = 0;
      if (this.isDown('KeyA', 'ArrowLeft')) x -= 1;
      if (this.isDown('KeyD', 'ArrowRight')) x += 1;
      if (this.isDown('KeyW', 'ArrowUp')) y -= 1;
      if (this.isDown('KeyS', 'ArrowDown')) y += 1;
      const len = Math.hypot(x, y);
      return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
    },
  };
}
