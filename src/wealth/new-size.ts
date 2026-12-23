// Window sizes whose reading is new and still being tested: every height but 1080 and 1440.
export interface GameSize { width: number; height: number }

export const isNewSize = (game: GameSize) => game.height !== 1080 && game.height !== 1440;

/** The size of the last reading, as kept with the panel's choices; undefined when it isn't one. */
export function savedSize(saved: unknown): GameSize | undefined {
  const { width, height } = (saved ?? {}) as Partial<GameSize>;
  return Number.isInteger(width) && Number.isInteger(height) && width! > 0 && height! > 0 ? { width: width!, height: height! } : undefined;
}
