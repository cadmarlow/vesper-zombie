const KEY = "vesper-kit";
const KEPT = [
  "health",
  "maxHealth",
  "points",
  "kills",
  "headshots",
  "shots",
  "hits",
  "grenades",
  "perks",
];

/**
 * What a player carries, kept in their own tab: a page that has to be loaded
 * again in the middle of a run gives it back. It belongs to one seat and one
 * run, so nothing travels from a game to the next.
 */
export function keepKit(net, runId, run) {
  if (!net.seat || run.downed) return;
  const { player, weapons, slot, world } = run;
  try {
    net.storage?.setItem(
      KEY,
      JSON.stringify({
        token: net.seat.token,
        run: runId,
        player: Object.fromEntries(KEPT.map((key) => [key, player[key]])),
        weapons,
        slot,
        position: player.position.toArray(),
        used: world.interactions
          .filter((i) => i.supply && i.used)
          .map((i) => i.id),
      }),
    );
  } catch {}
}

export function recallKit(net, runId) {
  try {
    const kit = JSON.parse(net.storage?.getItem(KEY));
    return kit?.token === net.seat?.token && kit.run === runId ? kit : null;
  } catch {
    return null;
  }
}
