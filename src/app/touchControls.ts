/**
 * The controls on the glass, for phones and tablets: a stick that comes up wherever the thumb goes down, and three buttons
 * round the other thumb (temporary, code-drawn: no control art has been supplied). They appear only on a touch screen and
 * only while a game is on the ice. Scenes read `touchState` like a gamepad.
 */
import { stickPlace, stickVector, TOUCH } from './touchModel';

export const touchState = { x: 0, y: 0, shoot: false, pass: false, check: false };

let root: HTMLElement | null = null;
let onPause: (() => void) | null = null;
const listeners: (() => void)[] = [];
/** Lets go of the stick, whoever is holding it. */
let dropStick: () => void = () => undefined;
/** A game is on the ice and wants the controls, if this turns out to be a touch screen. */
let wanted = false;

/** Has this device shown itself to be a touch screen? Set at load, or at the first touch. */
export function isTouch(): boolean {
  return document.body.classList.contains('touch');
}

/** Tell anything that lays the page out (the stage) that touch has been switched on or the controls shown or hidden. */
export function onTouchChange(listener: () => void): void {
  listeners.push(listener);
}

/** A tap you can feel, on phones that have it. */
export function buzz(ms: number): void {
  if (isTouch()) navigator.vibrate?.(ms);
}

const div = (name: string, ...inside: HTMLElement[]): HTMLElement => {
  const el = document.createElement('div');
  el.className = name;
  el.append(...inside);
  return el;
};

function button(id: string, label: string, set: (down: boolean) => void): HTMLElement {
  const el = div('tc-button');
  el.id = id;
  const face = document.createElement('span');
  face.textContent = label;
  el.append(face);
  const press = (down: boolean) => (event: PointerEvent) => {
    event.preventDefault();
    if (down) {
      el.setPointerCapture(event.pointerId);
      buzz(8);
    }
    el.classList.toggle('down', down);
    set(down);
  };
  el.addEventListener('pointerdown', press(true));
  el.addEventListener('pointerup', press(false));
  el.addEventListener('pointercancel', press(false));
  return el;
}

/** The whole of one side of the screen is the stick: it is centred where the thumb lands. */
function stick(): HTMLElement {
  const knob = div('tc-knob');
  const ring = div('tc-stick', knob);
  const zone = div('tc-zone', ring);
  let active = -1;
  let centre = { x: 0, y: 0 };
  const move = (event: PointerEvent): void => {
    if (event.pointerId !== active) return;
    event.preventDefault();
    let [dx, dy] = [event.clientX - centre.x, event.clientY - centre.y];
    const len = Math.hypot(dx, dy) || 1;
    // A thumb that wanders takes the stick with it, so turning back is always a short way.
    if (len > TOUCH.stickRadius * TOUCH.lead) {
      const over = (len - TOUCH.stickRadius * TOUCH.lead) / len;
      centre = { x: centre.x + dx * over, y: centre.y + dy * over };
      [dx, dy] = [event.clientX - centre.x, event.clientY - centre.y];
      place();
    }
    Object.assign(touchState, stickVector(dx, dy));
    const reach = Math.min(1, TOUCH.stickRadius / (Math.hypot(dx, dy) || 1));
    knob.style.transform = `translate(${Math.round(dx * reach)}px, ${Math.round(dy * reach)}px)`;
  };
  const place = (): void => {
    const box = zone.getBoundingClientRect();
    ring.style.left = `${centre.x - box.left}px`;
    ring.style.top = `${centre.y - box.top}px`;
  };
  const rest = (): void => {
    active = -1;
    touchState.x = 0;
    touchState.y = 0;
    zone.classList.remove('held');
    knob.style.transform = '';
    ring.style.left = '';
    ring.style.top = '';
  };
  dropStick = rest;
  const release = (event: PointerEvent): void => {
    if (event.pointerId === active) rest();
  };
  zone.addEventListener('pointerdown', (event) => {
    if (active !== -1) return;
    event.preventDefault();
    active = event.pointerId;
    zone.setPointerCapture(event.pointerId);
    zone.classList.add('held');
    centre = stickPlace({ x: event.clientX, y: event.clientY }, zone.getBoundingClientRect());
    place();
    move(event);
  });
  zone.addEventListener('pointermove', move);
  zone.addEventListener('pointerup', release);
  zone.addEventListener('pointercancel', release);
  return zone;
}

function build(): HTMLElement {
  const el = document.createElement('div');
  el.id = 'touch-controls';
  el.hidden = true;
  const buttons = div('tc-buttons', button('tc-pass', 'Pass', (down) => (touchState.pass = down)), button('tc-check', 'Check', (down) => (touchState.check = down)), button('tc-shoot', 'Shoot', (down) => (touchState.shoot = down)));
  const pause = document.createElement('button');
  pause.id = 'tc-pause';
  pause.type = 'button';
  pause.setAttribute('aria-label', 'Pause');
  pause.addEventListener('click', () => onPause?.());
  el.append(stick(), buttons, pause);
  // No scrolling, zooming or long-press menus while playing.
  el.addEventListener('contextmenu', (event) => event.preventDefault());
  document.body.appendChild(el);
  return el;
}

/** Call once at start-up. Marks the page as a touch screen now or at the first touch. */
export function installTouchControls(): void {
  if (root) return;
  root = build();
  const mark = (): void => {
    if (isTouch()) return;
    document.body.classList.add('touch');
    apply();
  };
  if (navigator.maxTouchPoints > 0 || 'ontouchstart' in window) mark();
  window.addEventListener('touchstart', mark, { passive: true });
}

/** Show the controls for a game on the ice (and say what the pause button does), or put them away. */
export function showTouchControls(show: boolean, pause: (() => void) | null = null): void {
  if (!root) return;
  onPause = pause;
  wanted = show;
  apply();
}

/** Let go of everything: a game that stops with a thumb down must not start again with it down. */
export function releaseTouch(): void {
  dropStick();
  Object.assign(touchState, { x: 0, y: 0, shoot: false, pass: false, check: false });
  root?.querySelectorAll('.down').forEach((el) => el.classList.remove('down'));
}

/** The controls are on screen only on a touch screen, and only while a game wants them. */
function apply(): void {
  if (!root) return;
  const show = wanted && isTouch();
  root.hidden = !show;
  document.body.classList.toggle('touch-playing', show);
  releaseTouch();
  for (const l of listeners) l();
}
