/** Pieces several screens share: a rating as a bar, and supplied pixel art shown whole and unsmoothed. */
import type { RatingBar } from '../seasonView';
import { h } from './kit';

const pct = (v: number): string => `${Math.max(0, Math.min(100, (v / 99) * 100)).toFixed(1)}%`;

/** `picture`: the supplied icon for it, where there is one. */
export function ratingBar(r: RatingBar, picture: HTMLElement | null = null): HTMLElement {
  return h('div', { class: `bar ${picture ? 'pictured' : ''}` }, picture,
    h('span', null, r.label),
    h('span', { class: 'n' }, Math.round(r.now), r.gain ? h('span', { class: 'up' }, ` +${r.gain.toFixed(1)}`) : null),
    h('div', { class: 'track' }, r.cap ? h('i', { class: 'cap', style: { left: '0', width: pct(r.cap) } }) : null, h('i', { class: 'now lock', style: { left: '0', width: pct(r.now) } })));
}

/** Where a rating will start and how high it may go: ranges, until the player is confirmed. */
export function rangeBar(label: string, start: readonly [number, number], cap: readonly [number, number], picture: HTMLElement | null = null): HTMLElement {
  const span = ([a, b]: readonly [number, number]): Record<string, string> => ({ left: pct(a), width: pct(Math.max(1, b - a)) });
  return h('div', { class: `bar ${picture ? 'pictured' : ''}` }, picture, h('span', null, label), h('span', { class: 'n' }, start[0] === start[1] ? start[0] : `${start[0]} to ${start[1]}`), h('div', { class: 'track' }, h('i', { class: 'cap', style: span(cap) }), h('i', { class: 'now', style: span(start) })));
}

/** One frame of a supplied atlas at a whole-number scale: [x, y, w, h] in the picture at `url`. */
export function pixel(url: string, [x, y, w, height]: readonly [number, number, number, number], scale = 1): HTMLElement {
  return h('span', { class: 'pix pic', style: { width: `${w * scale}px`, height: `${height * scale}px` } }, h('i', { style: { width: `${w}px`, height: `${height}px`, transform: `scale(${scale})`, 'background-image': `url("${url}")`, 'background-position': `${-x}px ${-y}px` } }));
}
