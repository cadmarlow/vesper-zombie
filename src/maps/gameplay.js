import { WardMission } from "./ward/gameplay.js";

export function createMapGameplay(context, commands) {
  if (context.run.map === "ward") return new WardMission(context, commands);
  return null;
}
