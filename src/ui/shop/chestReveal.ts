import type { ItemId } from '../../contracts';
import { itemDef } from '../../content/items/registry';
import { rarityTier } from '../../drops/rarityTable';
import { itemIconUrl } from '../itemIcon';
import { withRuby } from '../text';
import type { Action, ActionState } from '../../input/actions';
import { ScratchCard } from './scratchCard';
import './chestReveal.css';

type Player = 1 | 2;
type Reward = { item: ItemId; count: number; put: number };
type PendingReveal = { rewards: Reward[]; announce: () => void };
const REVEAL_STEPS = 210;
const SCRATCH_SPEED = 0.9;

export class ChestReveal {
  private readonly players;

  constructor(
    hud: HTMLElement,
    mouseOwner: () => Player,
    private readonly activity: (who: Player, on: boolean) => void,
  ) {
    const make = (who: Player) => {
      const root = document.createElement('section');
      root.className = 'chest-reveal';
      root.dataset.player = String(who);
      root.dataset.testid = `chest-reveal-p${who}`;
      root.hidden = true;
      root.setAttribute('role', 'status');
      hud.append(root);
      return { root, left: 0, card: null as ScratchCard | null, pending: null as PendingReveal | null, queue: [] as PendingReveal[] };
    };
    this.players = { 1: make(1), 2: make(2) };
    let dragging = false;
    const reset = () => { dragging = false; };
    window.addEventListener('blur', reset);
    document.addEventListener('pointerlockchange', reset);
    window.addEventListener('mouseup', reset, true);
    window.addEventListener('mousedown', (event) => {
      const card = this.players[mouseOwner()].card;
      if (event.button !== 0 || !document.pointerLockElement || !card) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      dragging = true;
      card.move(0, 0, true);
    }, true);
    document.addEventListener('mousemove', (event) => {
      if (document.pointerLockElement) this.players[mouseOwner()].card?.moveMouse(event.movementX, event.movementY, dragging);
    });
  }

  active(who: Player): boolean {
    return this.players[who].card !== null;
  }

  controls(who: Player, action: ActionState): void {
    const card = this.players[who].card;
    if (!card) return;
    const held = (key: Action) => action.isHeld(key);
    const x = Number(held('focusRight') || held('moveRight')) - Number(held('focusLeft') || held('moveLeft'));
    const y = Number(held('focusDown') || held('moveBack')) - Number(held('focusUp') || held('moveForward'));
    if (x || y) card.move(x * SCRATCH_SPEED, y * SCRATCH_SPEED, true);
  }

  show(who: Player, rewards: readonly Reward[], announce: () => void): void {
    if (rewards.length === 0) {
      announce();
      return;
    }
    const view = this.players[who];
    const grouped = new Map<ItemId, Reward>();
    for (const reward of rewards) {
      const previous = grouped.get(reward.item);
      if (previous) {
        previous.count += reward.count;
        previous.put += reward.put;
      } else grouped.set(reward.item, { ...reward });
    }
    view.queue.push({ rewards: [...grouped.values()], announce });
    if (!view.card) this.advance(who);
  }

  step(joined: boolean): void {
    for (const who of [1, 2] as const) {
      const view = this.players[who];
      if (who === 2 && !joined) {
        if (view.card) {
          view.card = null;
          this.activity(who, false);
        }
        view.pending?.announce();
        view.pending = null;
        for (const next of view.queue) next.announce();
        view.root.classList.remove('chest-reveal--scratching');
        view.left = 0;
        view.queue.length = 0;
        view.root.hidden = true;
        continue;
      }
      if (view.left > 0 && --view.left === 0) this.advance(who);
    }
  }

  private advance(who: Player): void {
    const view = this.players[who];
    const pending = view.queue.shift();
    view.root.hidden = !pending;
    if (!pending) {
      view.root.replaceChildren();
      return;
    }
    const { rewards, announce } = pending;
    view.left = 0;
    view.pending = pending;
    view.root.classList.add('chest-reveal--scratching');
    const content = document.createElement('div');
    content.className = 'chest-reveal__content chest-scratch';
    const title = document.createElement('p');
    title.className = 'chest-reveal__title';
    title.textContent = 'カードを けずってね！';
    const surface = document.createElement('div');
    surface.className = 'chest-scratch__surface';
    const top = Math.max(...rewards.map(({ item }) => rarityTier(itemDef(item)!.rarity).index));
    surface.style.setProperty('--scratch-color', `var(--rk-rarity-${top})`);
    const progress = document.createElement('progress');
    progress.className = 'chest-scratch__progress';
    progress.setAttribute('aria-label', 'けずった ところ');
    progress.max = 0.8;
    progress.value = 0;
    const help = document.createElement('p');
    help.className = 'chest-reveal__note';
    help.textContent = 'マウス・タッチ・じゅうじボタン で けずる';
    content.append(title, surface, progress, help);
    view.root.replaceChildren(content);
    view.card = new ScratchCard(surface, (value) => {
      progress.value = value;
      if (value < 1) return;
      view.card = null;
      view.pending = null;
      this.activity(who, false);
      this.reveal(who, rewards);
      announce();
    });
    this.activity(who, true);
  }

  private reveal(who: Player, rewards: readonly Reward[]): void {
    const view = this.players[who];
    view.root.classList.remove('chest-reveal--scratching');
    view.left = REVEAL_STEPS;
    const content = document.createElement('div');
    content.className = 'chest-reveal__content';
    const title = document.createElement('p');
    title.className = 'chest-reveal__title';
    title.textContent = 'たからばこから ゲット！';
    const cards = document.createElement('ul');
    cards.className = 'chest-reveal__cards';
    if (rewards.length === 1) cards.classList.add('chest-reveal__cards--single');

    for (const { item, count } of rewards) {
      const def = itemDef(item)!;
      const rarity = rarityTier(def.rarity);
      const card = document.createElement('li');
      card.className = 'chest-reveal__card';
      card.dataset.item = item;
      card.style.setProperty('--reward-color', `var(${rarity.cssVar})`);
      const icon = document.createElement('img');
      icon.src = itemIconUrl(item);
      icon.alt = '';
      const name = document.createElement('span');
      name.innerHTML = withRuby(def.name);
      if (count > 1) name.append(` ×${count}`);
      const stars = document.createElement('span');
      stars.className = 'chest-reveal__stars';
      stars.setAttribute('aria-label', `ほし ${rarity.stars}`);
      stars.textContent = '★'.repeat(rarity.stars);
      card.append(icon, name, stars);
      cards.append(card);
    }

    content.append(title, cards);
    if (rewards.some((reward) => reward.put < reward.count)) {
      const note = document.createElement('p');
      note.className = 'chest-reveal__note';
      note.textContent = 'はいらない ぶんは あしもとへ';
      content.append(note);
    }
    view.root.replaceChildren(content);
  }
}
