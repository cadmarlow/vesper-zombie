import * as T from "three";
import { mapDefinition } from "./maps/catalog.js";
import { buildMap, validateWorld } from "./maps/builders.js";
import { weaponModel } from "./weapons.js";
import { createWeaponSync, weaponLoaded } from "./armory/models.js";
import { WEAPONS } from "./content/weapons.js";
import { disposeModel } from "./resources.js";
import { rng } from "./logic.js";
import { Ground } from "./ground.js";
import { sortGround } from "./ground-squares.js";
import { setSurfaceQuality } from "./surfaces.js";
import { Site } from "./site/site.js";

/** One run's level: what is built, what blocks, what can be used. */
export class World {
  /** `site`: the plan and decor kit loaded by prepareMap(). */
  constructor(scene, id, quality, { field = null, site }) {
    const definition = mapDefinition(id),
      { plan } = site;
    Object.assign(this, { scene, id, quality, field, definition, plan });
    this.theme = definition.theme;
    this.root = new T.Group();
    this.root.name = "world";
    scene.add(this.root);
    // Obstacles are the very solids of the plan: opening one opens the other.
    this.obstacles = plan.solids;
    for (const solid of plan.solids) solid.active ??= true;
    this.interactions = [];
    this.doors = [];
    /** Sounds of this frame: `{name, ...}`, see PlaceAudio.play(). */
    this.noises = [];
    /** Earth thrown up in this frame: `{point, power, ...}`. */
    this.bursts = [];
    /** Seconds before the extraction, null if nobody asked for it. */
    this.calling = null;
    /** The nearest machine with current in it: where, and how much. */
    this.hum = { position: new T.Vector3(), level: 0 };
    this.random = rng(definition.seed);
    this.time = 0;
    this.power = false;
    this.powerTime = 0;
    this.powerLevel = 0;
    this.spawn = new T.Vector3(plan.spawn[0], 1.7, plan.spawn[1]);
    this.spawnPoints = plan.anchors.map(({ x, z }) => [x, z]);
    /** Heaps, slabs and holes: how high the ground is under any foot. */
    this.ground = new Ground(plan);
    /** Open graves: whoever wakes up beside one was lying in it. */
    this.pits = plan.pits;
    const { x1, z1, x2, z2 } = plan.bounds;
    this.bounds = {
      x: Math.max(-x1, x2),
      z: Math.max(-z1, z2),
    };
    try {
      this.site = new Site(this, site);
      this.pool = this.site.pool;
      this.detail = buildMap(this, definition);
      validateWorld(this);
      sortGround(this.obstacles);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }
  /** Name of the place a point belongs to, for the camera's caption. */
  sectorAt({ x, z }) {
    return this.plan.roomAt(x, z)?.label ?? null;
  }
  update(dt, time) {
    this.time = time;
    if (this.power) this.powerTime += dt;
    this.powerLevel = this.power ? Math.min(1, this.powerTime / 3.2) : 0;
    this.noises.length = this.bursts.length = 0;
    this.detail.update(dt, time);
    this.site.update(dt, time);
  }
  setPower() {
    if (this.power) return false;
    this.power = true;
    this.powerTime = 0;
    return true;
  }
  setQuality(quality, mobile = false, surfaceQuality = quality) {
    this.quality = quality;
    setSurfaceQuality(this.root, surfaceQuality);
    this.site.setQuality(quality, mobile);
    this.detail.setQuality?.(quality, mobile);
  }
  openDoor(door) {
    door.open = true;
    this.site.openDoor(door.site);
  }
  /** One display per weapon; a stand-in is replaced once its GLB has streamed. */
  boxWeapon(id) {
    this.boxDisplays ??= new Map();
    const cached = this.boxDisplays.get(id);
    if (cached) {
      if (!cached.userData.fallback || !weaponLoaded(WEAPONS[id].look || id))
        return cached;
      cached.removeFromParent();
      disposeModel(cached);
    }
    // Held out against pale boards, a step away from the torch.
    const real = createWeaponSync(WEAPONS[id].look || id, { shade: 0.14 });
    const model = real || weaponModel(id);
    const bounds = new T.Box3().setFromObject(model);
    const center = bounds.getCenter(new T.Vector3());
    const size = bounds.getSize(new T.Vector3());
    const holder = new T.Group();
    model.position.sub(center);
    holder.add(model);
    // Hands hold it: a weapon has its true size, a stand-in about the same.
    if (!real)
      holder.scale.setScalar(1.25 / (Math.max(size.x, size.y, size.z) || 1));
    holder.name = `weapon-${id}`;
    holder.userData.weaponId = id;
    holder.userData.fallback = !real;
    this.boxDisplays.set(id, holder);
    return holder;
  }
  showBoxWeapon(id) {
    const b = this.interactions.find((i) => i.kind === "box");
    if (!b || !WEAPONS[id]) return;
    const display = this.boxWeapon(id);
    if (b.display === display) return;
    b.display?.removeFromParent();
    b.display = display;
    // Where it is held, and when it is seen: src/reliquary.js.
    b.display.visible = false;
    b.root.add(b.display);
  }
  dispose() {
    this.site?.dispose();
    // Render targets (including their depth texture) belong to the old light.
    // Removing its meshes alone does not release the shadow allocation.
    this.moon?.shadow.dispose();
    for (const display of this.boxDisplays?.values() || []) {
      display.removeFromParent();
      disposeModel(display);
    }
    this.boxDisplays?.clear();
    disposeModel(this.root);
    this.scene.remove(this.root);
  }
}
