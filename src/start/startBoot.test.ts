// WORLD-1 AC14・AC20（画面の 側）: 起動で えらんだ 物を 返す つなぎ目。画面（DOM）は にせ物。
import { describe, expect, it, vi } from 'vitest';
import type { WorldRow, WorldShelf } from '../save/worldTypes';
import { createStartBoot, type BootOptions } from './startBoot';
import type { StartModel } from './startModel';

const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
};
const row: WorldRow = { saveId: 'vox-w-a', seed: 42, name: 'しろ', lastPlayedAt: 1, playSec: 2, dama: 3, strength: 'hard' };

function setup(search: string) {
  const calls: string[] = [];
  const thumbs: Array<() => void> = [];
  const shelf: WorldShelf = {
    list: async () => (calls.push('list'), [row]),
    thumb: () => new Promise((ok) => thumbs.push(() => ok(new Blob(['x'], { type: 'image/jpeg' })))),
    remove: async () => true,
    exportFile: async () => true,
  };
  let model: StartModel;
  let closed = 0;
  const boot = createStartBoot((get) => {
    model = get();
    return { render() {}, shake() {}, close: () => void closed++ };
  });
  const o: BootOptions = {
    search,
    store: null,
    envStartMenu: undefined,
    shelf: Promise.resolve(shelf),
    newSaveId: async () => 'vox-w-new',
    sound: () => {},
    readSeed: () => (search.includes('seed=7') ? 7 : 20261012),
  };
  return { boot, o, calls, thumbs, model: () => model, closed: () => closed };
}
const info = { strength: 'normal', microR: 0, ring: { load: 0 } as never, shadowBuilt: false } as const;

describe('URL で 始める', () => {
  it.each([
    ['?seed=7', 'vox-seed-7'],
    ['?menu=0', 'vox-main'],
    ['?nosave=1&seed=7', 'vox-seed-7'],
  ])('%s → %s（一覧は 読まない）', async (search, saveId) => {
    const t = setup(search);
    t.o.envStartMenu = 'off';
    const plan = await t.boot.run(t.o);
    expect(plan.from).toBe('url');
    expect(plan.world).toBeUndefined();
    t.boot.setInfo(info);
    expect(t.boot.hook.info()).toMatchObject({ from: 'url', saveId, name: '' });
    expect(t.calls).toEqual([]);
  });
});

describe('メニューで 始める', () => {
  it('一覧から えらんだ 世界 → plan.world と info の saveId・name', async () => {
    const t = setup('?menu=1');
    const p = t.boot.run(t.o);
    await flush();
    expect(t.boot.hook.state()).toMatchObject({ shown: true, screen: 'menu', continue: { count: 1 } });
    t.model().press('continue');
    expect(t.boot.hook.state().worlds).toEqual([{ saveId: 'vox-w-a', seed: 42, name: 'しろ', lastPlayedAt: 1, playSec: 2, dama: 3, thumb: false }]);
    t.model().press('world:vox-w-a');
    const plan = await p;
    expect(plan).toMatchObject({ from: 'menu', seed: 42, strength: 'hard', world: { kind: 'continue', saveId: 'vox-w-a', seed: 42, name: 'しろ' } });
    t.boot.setInfo(info);
    expect(t.boot.hook.info()).toMatchObject({ from: 'menu', saveId: 'vox-w-a', name: 'しろ', seed: 42 });
    plan.close();
    expect(t.closed()).toBe(1);
    expect(t.boot.hook.state()).toMatchObject({ shown: false, screen: null });
  });

  it('読めなかった: failed で 一覧へ もどり、もう一度 えらべる', async () => {
    const t = setup('?menu=1');
    const p = t.boot.run(t.o);
    await flush();
    t.model().press('continue');
    t.model().press('world:vox-w-a');
    await p;
    const again = t.boot.failed('vox-w-a');
    expect(t.boot.hook.state()).toMatchObject({ shown: true, screen: 'list' });
    t.model().press('list-back');
    t.model().press('new');
    t.model().press('go');
    expect((await again).world).toMatchObject({ kind: 'new', saveId: 'vox-w-new' });
    expect(t.closed()).toBe(0);
  });
});

describe('後始末', () => {
  it('close の あとに 届いた 絵は URL を 作らない', async () => {
    const made = vi.spyOn(URL, 'createObjectURL');
    const t = setup('?menu=1');
    const p = t.boot.run(t.o);
    await flush();
    t.model().press('continue');
    t.model().press('world:vox-w-a');
    (await p).close();
    for (const give of t.thumbs) give();
    await flush();
    expect(t.thumbs.length).toBeGreaterThan(0);
    expect(made).not.toHaveBeenCalled();
    made.mockRestore();
  });
});
