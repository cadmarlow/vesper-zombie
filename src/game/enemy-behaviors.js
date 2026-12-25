import * as T from "three";
import { createBile, flyBile } from "../effects/bile.js";

const SPEED = 7,
  // It falls a little: the throw climbs just enough to land on its target.
  WEIGHT = 1.6;

// Special attacks are optional. Movement and contact damage stay in EnemySystem.
export const ENEMY_BEHAVIORS = {
  melee() {},
  wraith() {},
  spitter({ enemy, distance, blocked, target, local, run, view, contact }) {
    if (contact !== "spit") return;
    enemy.spit = 3.6;
    if (distance >= 17 || distance <= 3 || blocked) return;
    const orb = createBile();
    // The release marker follows the animated mouth, including the variant's scale.
    enemy.model.updateWorldMatrix(true, true);
    const mouth = enemy.model.userData.jaw || enemy.model.userData.head;
    if (mouth) mouth.getWorldPosition(orb.position);
    else orb.position.copy(enemy.model.position).add(new T.Vector3(0, 1.6, 0));
    view.scene.add(orb);
    const aim = local
      ? view.camera.position.clone()
      : new T.Vector3(target.x, target.y, target.z);
    const flight = aim.distanceTo(orb.position) / SPEED;
    const velocity = aim.sub(orb.position).setLength(SPEED);
    velocity.y += (WEIGHT * flight) / 2;
    flyBile(orb, velocity, run.time);
    run.projectiles.push({
      id: run.nextProjectileId++,
      mesh: orb,
      velocity,
      weight: WEIGHT,
      life: 3,
      type: "acid",
    });
  },
};
