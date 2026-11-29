/**
 * The roll total a frame shows (#1289). The engine's total is signed — a
 * natural 1 at -2 totals -1, and a push in a roll-under world subtracts its
 * bonus from the die — but the frame's total is what the player reads, and
 * `FrameResolutionSchema` holds it to a whole number no lower than zero. The
 * margin still carries the real distance and the tier comes from the engine,
 * so flooring the shown total changes no outcome.
 */
export function frameRollTotal(total: number): number {
  return Math.max(0, total);
}
