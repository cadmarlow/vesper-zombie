/** Small draws shared by the particle code. Never used by the game's rules. */
export const spread = (reach) => (Math.random() - 0.5) * 2 * reach;
export const between = (a, b) => a + Math.random() * (b - a);
export const pick = (list) => list[Math.floor(Math.random() * list.length)];
