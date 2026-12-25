/** The sheet over a stopped game: carry on, start again, leave, and what the buttons do. Nothing is lost on one tap. */
import { sound } from '../sound';
import { gameRules } from '../session';
import { saveRules } from '../gameRules';
import { isTouch } from '../touchControls';
import { Screen, button, h, segments } from './kit';

export interface PauseChoices {
  resume: () => void;
  /** Pick-Up only: a season game is played once. */
  again: (() => void) | null;
  leave: () => void;
  /** A season game that is left is not recorded. */
  season: boolean;
  /** The first game on this machine opens with the controls instead. */
  first: boolean;
}

const CONTROLS: { touch: readonly [string, string][]; keys: readonly [string, string][] } = {
  touch: [
    ['Left thumb', 'Skate. Put it down anywhere on that side. A light push is an easy pace; pull straight back at speed to stop.'],
    ['Shoot', 'Tap for a wrist shot, hold for a slap shot. Hold it before a pass arrives for a one-timer.'],
    ['Pass', 'To the man with the white ring. Without the puck, switch to the closest man.'],
    ['Check', 'With the puck, a burst of speed. Without it, a tap pokes and holding leans on him. Too long is a penalty.'],
  ],
  keys: [
    ['Arrows or WASD', 'Skate. Pull straight back at speed to stop.'],
    ['Space', 'Shoot: tap for a wrist shot, hold for a slap shot.'],
    ['Z', 'Pass, or switch to the closest man.'],
    ['C', 'A burst with the puck; a poke or a check without it.'],
    ['Esc', 'Pause.'],
    ['Gamepad', 'Left stick, A to shoot, B to pass, Y to check, Start to pause.'],
  ],
};

export class Pause {
  private readonly screen: Screen;
  private page: 'menu' | 'controls';

  constructor(private readonly to: PauseChoices) {
    this.page = to.first ? 'controls' : 'menu';
    this.screen = new Screen('pause', () => this.back());
    this.draw();
  }

  get pad(): Screen['pad'] {
    return this.screen.pad.bind(this.screen);
  }

  close(): void {
    this.screen.close();
  }

  private back(): void {
    if (this.page === 'controls' && !this.to.first) {
      this.page = 'menu';
      this.draw();
    } else this.to.resume();
  }

  private draw(): void {
    const { to } = this;
    if (this.page === 'controls') {
      this.screen.draw({
        body: [],
        sheet: { title: to.first ? 'How to play' : 'Controls', close: () => this.back(), body: [h('div', { class: 'howto' }, CONTROLS[isTouch() ? 'touch' : 'keys'].map(([what, does]) => h('p', null, h('b', null, what), does)))], dock: [button(to.first ? 'Drop the puck' : 'Back', () => this.back(), { id: 'ok', kind: 'go' })] },
      });
      return;
    }
    const full = document.fullscreenEnabled && isTouch();
    this.screen.draw({
      body: [],
      sheet: {
        title: 'Paused',
        close: to.resume,
        body: [
          button('Carry on', to.resume, { id: 'resume', kind: 'go' }),
          h('div', { class: 'row' }, button('Controls', () => { this.page = 'controls'; this.draw(); }, { id: 'controls' }), full ? button(document.fullscreenElement ? 'Leave full screen' : 'Full screen', () => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined).then(() => this.draw()); }, { id: 'full' }) : null),
          h('div', { class: 'setting' }, h('div', { class: 'label' }, 'Sound'), segments('sound', [{ value: true, label: 'On' }, { value: false, label: 'Off' }], gameRules.current.sound, (on) => { gameRules.current = { ...gameRules.current, sound: on }; sound.setOn(on); sound.wake(); saveRules(gameRules.current); this.draw(); })),
          h('div', { class: 'row' }, to.again ? button('Start again', to.again, { id: 'again' }) : null, button(to.season ? 'Leave the game' : 'Quit to the menu', to.leave, { id: 'leave', kind: 'danger' })),
          to.season ? h('p', { class: 'small' }, 'A season game you leave is not recorded: you can play it again from the start.') : null,
        ],
      },
    });
  }
}
