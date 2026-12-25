/**
 * The off-ice screens, made for a thumb first (Decision 114): page elements over the game, laid out by ui.css for a phone
 * held either way, a tablet and a desktop. The scenes own what is on them; this holds the pieces they are built from and
 * makes every screen work the same with touch, mouse, arrow keys and a gamepad.
 */
import './ui.css';
import { Edge } from '../padInput';
import type { PadState } from '../padInput';
import { sound } from '../sound';
import { pickNext } from './nav';
import type { Way } from './nav';

type Child = Node | string | number | false | null | undefined;
type Props = Partial<Record<string, unknown>> & { class?: string; style?: Partial<Record<string, string>> };

/** One element. `on...` props are listeners, `style` is a map (custom properties too), the rest are attributes. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
    else if (key === 'style') for (const [k, v] of Object.entries(value as Record<string, string>)) el.style.setProperty(k, v);
    else if (key === 'class') el.className = String(value);
    else if (key === 'value') (el as unknown as HTMLInputElement).value = String(value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const c of children.flat()) if (c !== false && c !== null && c !== undefined) el.append(typeof c === 'number' ? String(c) : c);
  return el;
}

export interface ButtonOptions {
  /** Kept across a redraw, so the highlight stays where it was. */
  id?: string;
  kind?: 'go' | 'plain' | 'quiet' | 'danger';
  note?: string;
  on?: boolean;
  off?: boolean;
  class?: string;
  /** Say nothing: the thing it does makes its own sound. */
  mute?: boolean;
}

export function button(label: Child | Child[], act: () => void, o: ButtonOptions = {}): HTMLButtonElement {
  return h('button', { type: 'button', class: `b ${o.kind ?? 'plain'} ${o.on ? 'on' : ''} ${o.class ?? ''}`, 'data-id': o.id, 'aria-pressed': o.on === undefined ? undefined : String(o.on), disabled: o.off, onClick: () => {
    if (!o.mute) sound.confirm();
    act();
  } }, h('span', { class: 'b-label' }, ...(Array.isArray(label) ? label : [label])), o.note ? h('span', { class: 'b-note' }, o.note) : null);
}

/** A row of choices, one of them on: tap the one you want instead of stepping through them. */
export function segments<T>(id: string, choices: readonly { value: T; label: string }[], now: T, pick: (v: T) => void): HTMLElement {
  return h('div', { class: 'segs', role: 'group' }, choices.map((c, i) => button(c.label, () => pick(c.value), { id: `${id}.${i}`, on: c.value === now, class: 'seg' })));
}

export interface Tab { id: string; label: string }
export function tabs(list: readonly Tab[], now: string, pick: (id: string) => void): HTMLElement {
  return h('nav', { class: 'tabs' }, list.map((t) => button(t.label, () => pick(t.id), { id: `tab.${t.id}`, on: t.id === now, class: 'tab' })));
}

export interface ScreenParts {
  /** Left out on the title. */
  head?: { title: string; sub?: string; back?: string };
  body: (Child | Child[])[];
  /** Where there is room for two columns: the first piece of the body on the left, staying put, the second on the right with the dock's buttons gone into the first. */
  split?: boolean;
  /** Buttons that stay under the thumb while the body scrolls. */
  dock?: Child[];
  /** A sheet over the screen: a question, or the detail of something. */
  sheet?: { title: string; body: Child[]; dock?: Child[]; close: () => void } | null;
  /** The data-id of what to highlight first for keys and pads. */
  first?: string;
}

const FOCUSABLE = 'button:not([disabled]), input, [tabindex="0"]';

/** One off-ice screen for as long as its scene is up. */
export class Screen {
  readonly root: HTMLDivElement;
  private readonly edges: Record<Way | 'action' | 'back', Edge> = { up: new Edge(), down: new Edge(), left: new Edge(), right: new Edge(), action: new Edge(), back: new Edge() };
  private parts: ScreenParts | null = null;
  private sheetWas = false;
  private repeat = { way: null as Way | null, at: 0 };

  /** `back` is Escape, B, and the arrow in the corner. */
  constructor(name: string, private readonly back: () => void) {
    this.root = h('div', { id: 'ui', class: `screen ${name}` });
    document.body.append(this.root);
    document.body.classList.add('ui');
    window.addEventListener('keydown', this.onKey, { capture: true });
    // A finger or a mouse puts the highlight away; a key or a pad brings it back.
    window.addEventListener('pointerdown', this.onPointer, { capture: true });
  }

  private readonly onPointer = (): void => this.root.classList.remove('keys');

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const typing = document.activeElement instanceof HTMLInputElement;
    const way = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', ...(typing ? {} : { w: 'up', s: 'down', a: 'left', d: 'right' }) } as Record<string, Way>)[e.key];
    if (way && !(typing && (way === 'left' || way === 'right'))) {
      e.preventDefault();
      e.stopPropagation();
      this.go(way);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (typing) (document.activeElement as HTMLInputElement).blur();
      this.leave();
    } else if (e.key === 'Enter' && typing) {
      (document.activeElement as HTMLInputElement).blur();
    } else if ((e.key === 'Enter' || e.key === ' ') && !typing && !(document.activeElement instanceof HTMLButtonElement && this.root.contains(document.activeElement))) {
      // Nothing is highlighted yet: the first press shows what would be pressed.
      e.preventDefault();
      this.focus(this.starting());
    }
  };

  /** Escape: out of the sheet if there is one, else out of the screen. */
  leave(): void {
    if (this.letters) this.spelt();
    else if (this.parts?.sheet) this.parts.sheet.close();
    else this.back();
  }

  private where(): HTMLElement {
    return this.letters ?? this.root.querySelector<HTMLElement>('.sheet') ?? this.root;
  }

  /** A gamepad has no letters: pressing A on a text box brings some up. */
  private spell(input: HTMLInputElement): void {
    const type = (value: string): void => {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      shown.textContent = input.value || ' ';
    };
    const shown = h('div', { class: 'spelt' }, input.value || ' ');
    const digits = input.inputMode === 'numeric';
    // The first letter of a word is a capital; the rest are not.
    const add = (c: string): void => type(input.value + (/(^|[ -])$/.test(input.value) ? c : c.toLowerCase()));
    const keys = digits ? [...'1234567890'] : [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ'-"];
    const done = (): void => {
      this.letters?.parentElement?.remove();
      this.letters = null;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      this.focus(this.byId(input.dataset.id ?? '') ?? this.starting());
    };
    this.letters = h('section', { class: 'sheet' }, h('div', { class: 'sheet-body' }, shown, h('div', { class: 'keys-grid' }, keys.map((c, i) => button(c, () => add(c), { id: `key${i}`, mute: true }))), h('div', { class: 'row' }, digits ? null : button('Space', () => type(`${input.value} `), { mute: true }), button('Rub out', () => type(input.value.slice(0, -1)), { mute: true }), button('Done', done, { kind: 'go' }))));
    this.spelt = done;
    this.root.append(h('div', { class: 'shade' }, this.letters));
    this.focus(this.byId('key0'));
  }
  private letters: HTMLElement | null = null;
  private spelt: () => void = () => undefined;

  /** The first thing of a kind that is on show: a layout may keep a second copy of a button for another shape of screen. */
  private find(selector: string): HTMLElement | null {
    return [...this.where().querySelectorAll<HTMLElement>(selector)].find((el) => el.offsetParent !== null) ?? null;
  }

  private byId(id: string): HTMLElement | null {
    return this.find(`[data-id="${CSS.escape(id)}"]:not([disabled])`);
  }

  private starting(): HTMLElement | null {
    const first = this.parts?.first;
    return (first && !this.parts?.sheet ? this.byId(first) : null) ?? this.find('button.go:not([disabled])') ?? this.find(FOCUSABLE);
  }

  private focus(el: HTMLElement | null): void {
    if (!el) return;
    this.root.classList.add('keys');
    el.focus({ preventScroll: true });
    // Leaving a text box can redraw the screen under us: then it is the new copy that is wanted.
    const on = el.isConnected ? el : this.byId(el.dataset.id ?? '');
    if (on !== el) on?.focus({ preventScroll: true });
    on?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  private go(way: Way): void {
    const all = [...this.where().querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    const now = document.activeElement instanceof HTMLElement ? all.indexOf(document.activeElement) : -1;
    if (now < 0) {
      this.focus(this.starting());
      return;
    }
    const next = pickNext(all.map((el) => el.getBoundingClientRect()), now, way);
    if (next < 0) return;
    sound.blip();
    this.focus(all[next] ?? null);
  }

  /** Call every frame with the gamepad. */
  pad(p: PadState, now = performance.now()): void {
    const ways: Record<Way, boolean> = { up: p.y < -0.5, down: p.y > 0.5, left: p.x < -0.5, right: p.x > 0.5 };
    let held: Way | null = null;
    for (const way of ['up', 'down', 'left', 'right'] as const) {
      if (this.edges[way].pressed(ways[way])) {
        this.go(way);
        this.repeat = { way, at: now + 420 };
      }
      if (ways[way]) held = way;
    }
    // Held down, it runs on.
    if (held && held === this.repeat.way && now > this.repeat.at) {
      this.go(held);
      this.repeat.at = now + 110;
    }
    if (this.edges.action.pressed(p.action || p.start)) {
      const el = document.activeElement;
      if (el instanceof HTMLButtonElement && this.root.contains(el)) el.click();
      else if (el instanceof HTMLInputElement && this.root.contains(el)) this.spell(el);
      else this.focus(this.starting());
    }
    if (this.edges.back.pressed(p.back)) this.leave();
  }

  /** Draw the screen from scratch, keeping how far each part was scrolled and what was highlighted. */
  draw(parts: ScreenParts): void {
    this.parts = parts;
    const scrolls = new Map([...this.root.querySelectorAll<HTMLElement>('[data-scroll]')].map((el) => [el.dataset.scroll, [el.scrollLeft, el.scrollTop]] as const));
    const active = document.activeElement instanceof HTMLElement && this.root.contains(document.activeElement) ? document.activeElement.dataset.id : undefined;
    const s = parts.sheet;
    this.root.replaceChildren(
      ...(parts.head ? [h('header', { class: 'head' }, h('button', { type: 'button', class: 'back', 'aria-label': parts.head.back ?? 'Back', 'data-id': 'back', onClick: () => { sound.blip(); this.back(); } }, parts.head.back ?? 'Back'), h('h1', null, parts.head.title), parts.head.sub ? h('p', { class: 'sub' }, parts.head.sub) : null)] : []),
      h('main', { class: `body ${parts.split ? 'split' : ''}`, 'data-scroll': 'body' }, ...parts.body),
      ...(parts.dock?.some(Boolean) ? [h('footer', { class: `dock ${parts.split ? 'only-tall' : ''}` }, ...parts.dock)] : []),
      ...(s ? [h('div', { class: `shade ${this.sheetWas ? '' : 'enter'}`, onClick: (e: Event) => { if (e.target === e.currentTarget) s.close(); } }, h('section', { class: 'sheet', role: 'dialog', 'aria-label': s.title }, h('header', { class: 'sheet-head' }, h('h2', null, s.title), h('button', { type: 'button', class: 'close', 'aria-label': 'Close', 'data-id': 'sheet.close', onClick: () => { sound.blip(); s.close(); } }, 'Close')), h('div', { class: 'sheet-body', 'data-scroll': 'sheet' }, ...s.body), s.dock ? h('footer', { class: 'dock' }, ...s.dock) : null))] : []),
    );
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-scroll]')) {
      const was = scrolls.get(el.dataset.scroll);
      if (was && !(el.dataset.scroll === 'sheet' && !this.sheetWas)) [el.scrollLeft, el.scrollTop] = was;
    }
    this.sheetWas = Boolean(s);
    if (active && this.root.classList.contains('keys')) {
      this.focus(this.byId(active) ?? this.starting());
    }
  }

  /** Back to the top: a new step or tab starts at its beginning. */
  top(): void {
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-scroll]')) el.scrollTop = 0;
  }

  close(): void {
    window.removeEventListener('keydown', this.onKey, { capture: true });
    window.removeEventListener('pointerdown', this.onPointer, { capture: true });
    this.root.remove();
    document.body.classList.remove('ui');
  }
}

export const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
/** Black or white, whichever reads on this colour. */
export const inkOn = (c: number): string => (0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255) > 150 ? '#0b1030' : '#ffffff');
/** A team's colour as custom properties, for anything inside to use. */
export const teamStyle = (colour: number): Record<string, string> => ({ '--t': hex(colour), '--ti': inkOn(colour) });
