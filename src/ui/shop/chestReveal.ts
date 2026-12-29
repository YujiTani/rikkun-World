import type { ItemId } from '../../contracts';
import { itemDef } from '../../content/items/registry';
import { rarityTier } from '../../drops/rarityTable';
import { itemIconUrl } from '../itemIcon';
import { withRuby } from '../text';
import './chestReveal.css';

type Player = 1 | 2;
type Reward = { item: ItemId; count: number; put: number };
const REVEAL_STEPS = 210;

export class ChestReveal {
  private readonly players;

  constructor(hud: HTMLElement) {
    const make = (who: Player) => {
      const root = document.createElement('section');
      root.className = 'chest-reveal';
      root.dataset.player = String(who);
      root.dataset.testid = `chest-reveal-p${who}`;
      root.hidden = true;
      root.setAttribute('role', 'status');
      hud.append(root);
      return { root, left: 0, queue: [] as Reward[][] };
    };
    this.players = { 1: make(1), 2: make(2) };
  }

  show(who: Player, rewards: readonly Reward[]): void {
    if (rewards.length === 0) return;
    const view = this.players[who];
    const grouped = new Map<ItemId, Reward>();
    for (const reward of rewards) {
      const previous = grouped.get(reward.item);
      if (previous) {
        previous.count += reward.count;
        previous.put += reward.put;
      } else grouped.set(reward.item, { ...reward });
    }
    view.queue.push([...grouped.values()]);
    if (!view.left) this.advance(who);
  }

  step(joined: boolean): void {
    for (const who of [1, 2] as const) {
      const view = this.players[who];
      if (who === 2 && !joined) {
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
    const rewards = view.queue.shift();
    view.root.hidden = !rewards;
    if (!rewards) {
      view.root.replaceChildren();
      return;
    }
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
