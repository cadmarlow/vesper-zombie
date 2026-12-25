import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Batch } from "./batch.js";
import {
  GLAZING,
  bulbMaterial,
  decorMaterial,
  flameMaterial,
  glassMaterial,
} from "./material.js";

const GLASS = new Set(Object.keys(GLAZING)),
  LIGHT = new Set(["bulb", "opal", "flame"]);
const lightMaterial = (kind) =>
  kind === "flame" ? flameMaterial() : bulbMaterial(kind === "opal");
// A dead tube is still a pale tube.
const DEAD = new T.Color(0.012, 0.012, 0.011);
const position = new T.Vector3(),
  size = new T.Vector3(),
  turn = new T.Quaternion(),
  euler = new T.Euler(0, 0, 0, "YXZ"),
  shade = new T.Color();

/** Vertex attributes the site shader expects, one value for the whole piece. */
function stamp(geometry, tint, wear = [255, 40, 90, 0]) {
  const count = geometry.attributes.position.count,
    fill = (values) =>
      new T.BufferAttribute(
        Uint8Array.from({ length: count * 4 }, (_, i) => values[i % 4]),
        4,
        true,
      );
  geometry.setAttribute("wear", fill(wear));
  geometry.setAttribute("tint", fill(tint));
  return geometry;
}
/** What a prop hangs by, from the pivot down over `length` metres. */
function tether(length, chain) {
  if (!chain) {
    const rope = new T.CylinderGeometry(0.012, 0.012, length, 7, 6);
    rope.translate(0, -length / 2, 0);
    const { uv } = rope.attributes;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, uv.getX(i) * 0.16, uv.getY(i) * length * 2);
    return stamp(rope, [104, 88, 62, 230], [220, 0, 120, 0]);
  }
  const LINK = 0.062,
    count = Math.max(1, Math.round(length / LINK));
  const links = Array.from({ length: count }, (_, i) => {
    const link = new T.TorusGeometry(0.019, 0.0052, 5, 9);
    link.scale(1, 1.95, 1);
    if (i % 2) link.rotateY(Math.PI / 2);
    link.translate(0, (-(i + 0.5) * length) / count, 0);
    return link;
  });
  const all = mergeGeometries(links);
  links.forEach((link) => link.dispose());
  return stamp(all, [92, 86, 80, 215]);
}

/**
 * Every fixed prop of a level. All copies sharing a surface are one batched
 * mesh: a thousand objects cost some twenty materials, and each copy is still
 * culled on its own by the camera and by the lamp's shadow.
 */
export class DecorSet {
  constructor(parent, kit, mobile = false) {
    this.parent = parent;
    this.kit = kit;
    this.mobile = mobile;
    this.copies = [];
    /** Moving parts: { group, parts, reach }, as src/site/strike.js reads them. */
    this.loose = [];
    this.batches = new Map();
    this.materials = new Map();
  }
  material(kind, loose = false) {
    const key = kind + (loose ? ":loose" : "");
    if (!this.materials.has(key))
      this.materials.set(
        key,
        LIGHT.has(kind)
          ? lightMaterial(kind)
          : GLASS.has(kind)
            ? glassMaterial(kind)
            : decorMaterial(kind, loose),
      );
    return this.materials.get(key);
  }
  /** Records a copy; nothing is uploaded before build(). */
  add({ name, x, y = 0, z, yaw = 0, scale = 1, tilt = null, tone = 1 }) {
    const parts = this.kit.get(name);
    if (!parts) return null;
    euler.set(tilt?.[0] ?? 0, yaw, tilt?.[1] ?? 0);
    const place = new T.Matrix4().compose(
      position.set(x, y, z),
      turn.setFromEuler(euler),
      size.setScalar(scale),
    );
    // A flame nobody lit is not drawn (see light()).
    const copy = { name, place, tone, parts, ids: [], lit: false };
    this.copies.push(copy);
    return copy;
  }
  build() {
    const plans = new Map();
    for (const copy of this.copies)
      if (!copy.lit)
        copy.parts = copy.parts.filter(({ kind }) => kind !== "flame");
    for (const copy of this.copies)
      for (const part of copy.parts) {
        if (!plans.has(part.kind))
          plans.set(part.kind, {
            copies: 0,
            vertices: 0,
            indices: 0,
            parts: new Map(),
          });
        const plan = plans.get(part.kind);
        plan.copies++;
        if (plan.parts.has(part)) continue;
        plan.parts.set(part, -1);
        for (const geometry of [part.geometry, part.light]) {
          plan.vertices += geometry?.attributes.position.count ?? 0;
          plan.indices += geometry?.index.count ?? 0;
        }
      }
    for (const [kind, plan] of plans) {
      const batch = new (this.mobile ? Batch : T.BatchedMesh)(
        plan.copies,
        plan.vertices,
        plan.indices,
        this.material(kind),
      );
      const solid = !GLASS.has(kind) && !LIGHT.has(kind);
      batch.name = "decor-" + kind;
      batch.castShadow = solid && kind !== "paper";
      batch.receiveShadow = solid;
      // Opaque props are drawn front to back: hidden ones cost no shading.
      batch.sortObjects = solid;
      batch.frustumCulled = false;
      for (const part of plan.parts.keys())
        plan.parts.set(
          part,
          batch.addPart?.(part) ?? batch.addGeometry(part.geometry),
        );
      this.batches.set(kind, batch);
      this.parent.add(batch);
    }
    for (const copy of this.copies)
      for (const part of copy.parts) {
        const batch = this.batches.get(part.kind);
        const id = batch.addInstance(plans.get(part.kind).parts.get(part));
        batch.setMatrixAt(id, copy.place);
        batch.setColorAt(
          id,
          LIGHT.has(part.kind) ? DEAD : shade.setScalar(copy.tone),
        );
        copy.ids.push([batch, id, part.kind]);
      }
    // Three.js tells batches apart by these names, and would compile the same
    // shader for each. They all read their own placements (src/gpu/own.js).
    for (const batch of this.batches.values()) {
      batch._matricesTexture.uuid = "batch-places";
      batch._colorsTexture.uuid = "batch-tones";
    }
  }
  /** Says that a lamp of the plan burns in this copy. Before build(). */
  light(copy) {
    copy.lit = true;
    if (copy.isGroup)
      for (const mesh of copy.children)
        if (mesh.userData.flame) mesh.visible = true;
  }
  /**
   * Light sent out by the bulbs of a copy, linear and unbounded. No copy when
   * its file could not be fetched: the map goes on without that prop.
   */
  glow(copy, color, level) {
    if (!copy) return;
    shade.copy(color).multiplyScalar(level);
    shade.r += DEAD.r;
    shade.g += DEAD.g;
    shade.b += DEAD.b;
    if (copy.isGroup) return copy.userData.light?.color.copy(shade);
    for (const [batch, id, kind] of copy.ids)
      if (LIGHT.has(kind)) batch.setColorAt(id, shade);
  }
  /** One prop on its own, out of the batches, that belongs to nobody yet. */
  model(name, drop = 0) {
    const group = new T.Group();
    group.name = name;
    for (const { kind, geometry } of this.kit.get(name) || []) {
      const lit = LIGHT.has(kind);
      let material;
      // Lamps of a moving part burn on their own.
      if (!lit) material = this.material(kind, true);
      else material = group.userData.light ||= lightMaterial(kind);
      const mesh = new T.Mesh(geometry, material);
      mesh.userData.flame = kind === "flame";
      mesh.visible = !mesh.userData.flame;
      mesh.position.y = -drop;
      mesh.castShadow = !lit && !GLASS.has(kind);
      mesh.receiveShadow = !lit;
      group.add(mesh);
    }
    return group;
  }
  /** A prop with a life of its own: a door, a lever, a swinging lamp. */
  part(name, { x = 0, y = 0, z = 0, yaw = 0, drop = 0 } = {}) {
    const group = this.model(name, drop),
      parts = this.kit.get(name) || [];
    group.position.set(x, y, z);
    group.rotation.set(0, yaw, 0, "YXZ");
    if (drop > 0) {
      const chain = !/^(hanged|shroud)/.test(name);
      const line = new T.Mesh(
        tether(drop, chain),
        this.material(chain ? "iron" : "burlap", true),
      );
      line.castShadow = line.receiveShadow = true;
      group.add(line);
    }
    this.parent.add(group);
    // What hangs is drawn below its pivot: a round goes past it.
    if (parts.length && !drop) {
      let reach = 0;
      for (const { geometry } of parts) {
        if (!geometry.boundingSphere) geometry.computeBoundingSphere();
        const { center, radius } = geometry.boundingSphere;
        reach = Math.max(reach, center.length() + radius);
      }
      this.loose.push({ group, parts, reach });
    }
    return group;
  }
}
