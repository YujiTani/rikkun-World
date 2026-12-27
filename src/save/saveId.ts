// シードから 世界の saveId を 作る 所（ここ 1 か所。WORLD-1 §4.7）
import { GEN_CONFIG } from '../world/gen/config';
import { SAVE_ID } from './backend';

/** ふだんの シード → 'vox-main'、ほかは `vox-seed-N` */
export const saveIdFor = (seed: number): string => (seed === GEN_CONFIG.defaultSeed ? SAVE_ID : `vox-seed-${seed}`);
