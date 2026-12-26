/** 札の右がわの、ボタンの小さな印。コントローラーの 字は いつも PS（機種は 見分けない。位置で 対応） */
import type { PadFace } from '../../input/gamepad/mapping';

/** 面の 名前 → ボタンの 字（札の 絵と、アクションヒントの 肩ボタンの 絵〔ui/duoAimHud.ts〕が 使う 1 か所の 表） */
export const TEXT: Partial<Record<PadFace, string>> = {
  faceTop: '△',
  faceLeft: '□',
  faceRight: '○',
  faceBottom: '×',
  l1: 'L1',
  r1: 'R1',
  l2: 'L2',
  r2: 'R2',
  select: 'SHARE',
  start: 'OPTIONS',
  l3: 'L3',
  r3: 'R3',
};

/** 面の 形（24×24 の 中。どれも 同じ 大きさに 見える 線の 絵） */
const FACE_SHAPES = {
  faceTop: '<path d="M12 4L20.5 18.5H3.5Z"/>',
  faceLeft: '<path d="M5 5h14v14H5z"/>',
  faceRight: '<circle cx="12" cy="12" r="8"/>',
  faceBottom: '<path d="M5.5 5.5l13 13M18.5 5.5l-13 13"/>',
} as const;

export type FaceId = keyof typeof FACE_SHAPES;

/** 形の 中身（白い 線。viewBox 0 0 24 24） */
export function faceShape(face: FaceId): string {
  return `<g fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${FACE_SHAPES[face]}</g>`;
}

const isFace = (f: PadFace): f is FaceId => f in FACE_SHAPES;

const ARM: Partial<Record<PadFace, string>> = {
  dpadUp: 'M9 2h6v7H9z',
  dpadDown: 'M9 15h6v7H9z',
  dpadLeft: 'M2 9h7v6H2z',
  dpadRight: 'M15 9h7v6h-7z',
};

/** 十字の絵。おす場所を黄色にする。まとめて出すときは 4 方向とも黄色 */
function dpadIcon(faces: readonly PadFace[]): string {
  const on = (f: PadFace): boolean => faces.includes(f);
  const arms = (['dpadUp', 'dpadDown', 'dpadLeft', 'dpadRight'] as const)
    .map((f) => `<path d="${ARM[f]}" fill="${on(f) ? '#ffc83d' : '#5a647c'}"/>`)
    .join('');
  return `<svg class="pad-badge-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 9h6v6H9z" fill="#5a647c"/>${arms}</svg>`;
}

/** スティックの絵（たおす） */
function stickIcon(): string {
  return (
    `<svg class="pad-badge-svg" viewBox="0 0 24 24" aria-hidden="true">` +
    `<circle cx="12" cy="12" r="10" fill="#3a4254" stroke="#aeb8d0" stroke-width="1.5"/>` +
    `<circle cx="12" cy="10" r="5" fill="#d5dbe6"/></svg>`
  );
}

export function badgeHtml(faces: readonly PadFace[], stick?: string): string {
  if (stick) return stickIcon();
  const dpad = faces.filter((f) => f in ARM);
  const out: string[] = [];
  if (dpad.length > 0) out.push(dpadIcon(dpad));
  for (const f of faces) {
    const t = TEXT[f];
    if (!t) continue;
    if (isFace(f)) out.push(`<i class="pad-badge pad-b-${f}" role="img" aria-label="${t}"><svg class="pad-face-shape" viewBox="0 0 24 24" aria-hidden="true">${faceShape(f)}</svg></i>`);
    else out.push(`<i class="pad-badge pad-b-key${t.length > 3 ? ' pad-b-long' : ''}">${t}</i>`);
  }
  return out.join('');
}
