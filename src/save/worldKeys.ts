// `meta` ストアの 世界ごとの キー（WORLD-1 §4.1）。本体は saveId そのもの
export const infoKey = (saveId: string): string => `world:${saveId}`;
export const thumbKey = (saveId: string): string => `thumb:${saveId}`;
