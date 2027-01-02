/** #529: からかさの 動きの 数 */
import { describe, expect, it } from 'vitest';
import { STRIKE_POSES, newKarakasaPose, resetPose } from './karakasaPose';

describe('かさ回しの ため', () => {
  it('まわり始めるまで ひねりつづけ、かさは 細く なりつづけ、ふるえる', () => {
    const o = newKarakasaPose();
    const times = { cue: 0.5, hit: 0.5, total: 1.4 };
    let yaw = -1;
    let open = 2;
    let shakes = 0;
    let prevX = 0;
    for (let step = 0; step <= 25; step++) {
      resetPose(o);
      STRIKE_POSES.spin(step / 60, times, o);
      expect(o.open, `open ${step}`).toBeLessThan(open);
      expect(o.yaw, `yaw ${step}`).toBeGreaterThan(yaw - 0.08);
      open = o.open;
      yaw = o.yaw;
      if (o.x * prevX < 0) shakes++;
      if (o.x !== 0) prevX = o.x;
    }
    expect(yaw).toBeGreaterThan(2);
    expect(open).toBeLessThan(0.5);
    expect(shakes).toBeGreaterThan(5);
  });
});
