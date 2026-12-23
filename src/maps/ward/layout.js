import * as T from "three";
import {
  box,
  cylinder,
  mesh,
  plainBoxGeo,
  glow,
  glowSprite,
} from "../../assets.js";
import { finish, plaque } from "./finish.js";
import { fittings } from "./props.js";

export function buildWard(w) {
  const root = w.static,
    s = w.scene;
  w.spawn.set(0, 1.7, 17.1);
  w.viewPitch = -0.075;
  w.viewDistance = 52;
  w.bounds = { x: 14, z: 20 };
  w.spawnPoints = [
    [-5, 10.5],
    [5, 10.5],
    [-5, -3.5],
    [5, -3.5],
    [-11, 1],
    [11, 1],
    [-9, -7],
    [9, -7],
    [-8, 12],
    [8, 12],
    [0, 18],
    [0, -7],
    [-3, -18],
    [3, -18],
    [-4, -13],
    [4, -13],
  ];
  s.background = new T.Color(0x040608);
  s.fog = new T.FogExp2(0x101a1d, 0.042);
  s.environmentIntensity = 0.14;
  w.hemi = new T.HemisphereLight(0x98b9cc, 0x535552, 0.27);
  w.sun = new T.DirectionalLight(0xb9cdd0, 0.13);
  w.sun.position.set(1, 2, -1);
  w.bounce = new T.PointLight(0xffead5, 0, 1.98, 1.6);
  w.root.add(w.hemi, w.sun, w.bounce);
  const { steel, enamel, rust, rubber, sign, terminal, dress, plane } =
    fittings(w);
  const wallMat = finish("plaster", 0xffffff, 3.8, "wall");
  const floor = finish("concrete", 0xb2b5ae, 3.8, "floor", 0.62);
  const ceiling = finish("concrete", 0x99978c, 4.5, "ceiling");
  mesh(plainBoxGeo, floor, root, 0, -0.08, 0, 28, 0.16, 40);
  mesh(plainBoxGeo, ceiling, root, 0, 3.43, 0, 28, 0.16, 40);
  function wall(x, z, width, depth) {
    mesh(plainBoxGeo, wallMat, root, x, 1.675, z, width, 3.35, depth);
    w.obstacle(x, z, width, depth, 3.35, {
      bloodSurface: { minY: 0, maxY: 3.35 },
    });
    for (const [y, h, material] of [
      [0.075, 0.15, rubber],
      [0.89, 0.1, rust],
      [1.47, 0.024, steel],
      [3.3, 0.09, rubber],
    ])
      box(root, material, x, y, z, width + 0.037, h, depth + 0.037);
  }
  function horizontal(x1, x2, z) {
    wall((x1 + x2) * 0.5, z, x2 - x1, 0.24);
  }
  function vertical(x, z1, z2) {
    wall(x, (z1 + z2) * 0.5, 0.24, z2 - z1);
  }
  horizontal(-2.51, 2.51, 20);
  horizontal(-7, 7, -20);
  w.shutters = [];
  for (const side of [-1, 1]) {
    const x = side * 2.4;
    vertical(x, 12, 20);
    vertical(x, -2, 9);
    vertical(x, -9, -5);
    vertical(side * 13, -9, 14);
    vertical(side * 7, -20, -9);
    wall(side * 7.7, 14, 10.6, 0.24);
    wall(side * 7.2, -9, 11.6, 0.24);
    // Pairs of offset openings turn both wards into loops.
    wall(side * 5.35, 3.3, 5.9, 0.24);
    wall(side * 12.23, 3.3, 1.54, 0.24);
    for (const z of [-3.5, 10.5]) {
      mesh(plainBoxGeo, wallMat, root, x, 2.94, z, 0.24, 0.82, 3);
      box(root, rust, x, 2.5, z, 0.38, 0.1, 3.18);
      for (const d of [-1.5, 1.5])
        box(root, rust, x, 1.25, z + d, 0.36, 2.5, 0.122);
      if (z < 0) {
        const shutter = new T.Group();
        shutter.position.set(x, 2.52, z);
        w.root.add(shutter);
        box(shutter, rubber, 0, 1.235, 0, 0.115, 2.47, 2.98);
        for (let k = 0; k < 15; k++)
          box(shutter, steel, 0, 0.087 + k * 0.165, 0, 0.16, 0.152, 2.978);
        box(shutter, rust, 0, 0.072, 0, 0.205, 0.135, 3);
        for (const dir of [-1, 1]) {
          const plate = mesh(
            new T.PlaneGeometry(1.95, 0.36),
            plaque("ISOLEMENT", "#faf3df", "#6d221c"),
            shutter,
            dir * 0.086,
            1.54,
            0,
          );
          plate.rotation.y = (dir * Math.PI) / 2;
        }
        const status = glow(0xdd2b12, 0.05);
        box(root, status, x, 2.55, z, 0.43, 0.042, 0.65);
        w.shutters.push({
          shutter,
          status,
          obstacle: w.obstacle(x, z, 0.17, 3, 2.5, { active: false }),
        });
      }
      const label = side < 0 ? "A   /   SOINS" : "B   /   RADIOLOGIE";
      sign(label, x - side * 0.185, 2.81, z, (-side * Math.PI) / 2, 1.94);
    }
    for (let z of [16.4, 8.4, 0.15, -6.5]) {
      box(root, enamel, x, 1.675, z, 0.44, 3.35, 0.27);
      box(root, rubber, x, 0.085, z, 0.48, 0.17, 0.3);
    }
  }
  for (const z of [16.4, 8.4, 0.15, -6.5])
    box(root, enamel, 0, 3.23, z, 4.8, 0.24, 0.27);
  // Enamel directional boards, hung from the soffit, readable in the beam.
  function overhead(z, text, reverse) {
    box(root, rubber, 0, 2.58, z, 2.76, 0.49, 0.055);
    for (const x of [-1.08, 1.08])
      cylinder(root, steel, x, 2.99, z, 0.013, 0.72);
    sign(text, 0, 2.58, z + 0.03, 0, 2.68);
    sign(reverse, 0, 2.58, z - 0.03, Math.PI, 2.68);
  }
  overhead(
    11.9,
    "←  A   SOINS      RADIOLOGIE   B  →",
    "ACCUEIL    /    SORTIE   ↑",
  );
  for (const side of [-1, 1]) {
    sign("ACCUEIL   ↑", side * 12.18, 2.05, 3.15, Math.PI, 1.18);
    sign(
      side < 0 ? "→  ACCUEIL" : "ACCUEIL  ←",
      side * 5.25,
      2.19,
      3.14,
      Math.PI,
      1.67,
    );
    sign(
      side < 0 ? "←  DISJONCTEUR" : "DISJONCTEUR  →",
      side * 5.25,
      2.19,
      3.46,
      0,
      1.95,
    );
    sign("ACCUEIL", side * 2.62, 2.82, 10.5, (side * Math.PI) / 2, 1.66);
  }
  overhead(-2.32, "←  A        MORGUE  ↑        B  →", "SORTIE   ↑");
  const gate = new T.Group();
  w.root.add(gate);
  gate.position.z = -9;
  for (const side of [-1, 1]) {
    box(gate, steel, side * 0.706, 1.26, 0, 1.41, 2.52, 0.17);
    box(gate, rubber, side * 0.706, 1.72, 0.092, 0.48, 0.62, 0.03);
    for (let j = 0; j < 7; j++)
      box(gate, rust, side * 0.706, 1.48 + j * 0.08, 0.11, 0.5, 0.021, 0.022);
    box(gate, rubber, side * 0.19, 1.12, 0.13, 0.06, 0.47, 0.08);
  }
  box(root, enamel, 0, 2.94, -9, 2.84, 0.82, 0.26);
  sign("CHAMBRE FROIDE", 0, 2.81, -8.84, 0, 2.36);
  w.bulkhead = { gate, obstacle: w.obstacle(0, -9, 2.84, 0.18, 2.55) };
  for (const side of [-1, 1])
    box(root, steel, side * 0.68, 1.28, 19.82, 1.34, 2.56, 0.12);
  sign("ISSUE DE SECOURS", 0, 2.8, 19.8, Math.PI, 2.34);
  for (const side of [-1, 1]) {
    const x = side * 10;
    plane(
      plaque(side < 0 ? "A" : "B", "#ede4c9", "#414f4b", 750),
      x + 0.97,
      1.82,
      -8.866,
      0.93,
      0.93,
    );
    sign("DISJONCTEUR", x, 2.45, -8.668);
    terminal(
      side < 0 ? "A" : "B",
      "CIRCUIT " + (side < 0 ? "A" : "B"),
      x,
      -8.73,
    );
    terminal(
      side < 0 ? "aid1" : "ammo1",
      side < 0 ? "+  SOINS" : "MUNITIONS",
      side * 5,
      13.74,
      Math.PI,
    );
    terminal(
      side < 0 ? "ammo2" : "aid2",
      side < 0 ? "MUNITIONS" : "+  SOINS",
      side * 12.74,
      -2,
      (-side * Math.PI) / 2,
    );
  }
  terminal("key", "BADGE  13", 0, -19.72);
  sign("PERSONNEL AUTORISÉ", 0, 2.23, -19.68);
  terminal("exit", "SORTIE", 0, 19.59, Math.PI);
  dress();
  const bulbs = [];
  function fixture(x, z, power, color = 0xc7e6df, emergency = false) {
    const led = glow(color, 4),
      y = emergency ? 2.45 : 3.11;
    if (emergency) {
      if (x !== 0) cylinder(root, steel, x, 2.935, z, 0.026, 0.83);
      box(root, rubber, x, y, z, 0.47, 0.21, 0.17);
      box(root, led, x, y, z + 0.095, 0.35, 0.112, 0.069);
    } else {
      box(root, steel, x, y + 0.09, z, 0.51, 0.125, 1.68);
      for (let d of [-0.11, 0.11])
        cylinder(root, led, x + d, y, z, 0.029, 1.49).rotation.x = Math.PI / 2;
      for (let d of [-0.77, 0.77])
        box(root, rubber, x, y, z + d, 0.37, 0.09, 0.04);
    }
    const light = new T.PointLight(color, power, emergency ? 6.6 : 8, 1.8);
    light.position.set(x, y - 0.22, z + (emergency ? 0.3 : 0));
    w.root.add(light);
    const bloom = glowSprite(color, emergency ? 1.8 : 3.3);
    bloom.position.copy(light.position);
    bloom.material.opacity = 0.13;
    w.root.add(bloom);
    const bulb = { light, led, bloom, power, emergency, seed: w.random() * 18 };
    bulbs.push(bulb);
    w.lights.push({ light, dynamic: true });
    return bulb;
  }
  fixture(0, 14.7, 6.6);
  const junction = fixture(-0.45, 7.3, 10.8);
  const primaryColor = junction.light.color.clone();
  // Battery lamp housed in the same fixture. Reuse its point light to keep
  // the light count and shader pipeline stable when the mains fail.
  const backup = glow(0xff431b, 0);
  box(root, rubber, -0.45, 3.094, 8.094, 0.32, 0.115, 0.1);
  box(root, backup, -0.45, 3.094, 8.15, 0.269, 0.074, 0.026);
  fixture(0.22, -2, 6.5);
  fixture(0, -8.7, 5.8, 0xff391e, true);
  fixture(0, -16, 12, 0xc0dbf9);
  // A shielded beacon above the exit casts a revolving red wash down the hall.
  const alarm = new T.SpotLight(0xff301e, 0, 16, 0.91, 0.62, 1.6);
  alarm.position.set(0, 2.95, 19.37);
  w.root.add(alarm, alarm.target);
  const lens = glow(0xc43719, 0.15);
  cylinder(root, lens, 0, 3.04, 19.42, 0.099, 0.19);
  cylinder(root, rubber, 0, 3.2, 19.42, 0.139, 0.29);
  for (const d of [-1, 1]) {
    fixture(d * 8, 10.7, 7.2, d < 0 ? 0xd9cfac : 0xadc9ef);
    fixture(d * 10, -5.7, 9);
    fixture(d * 5, -3.7, 4.1, 0xff6339, true);
  }
  const dust = new T.BufferGeometry();
  const points = Array.from({ length: 850 }, () => [
    w.random() * 24 - 12,
    w.random() * 3.32,
    w.random() * 38 - 19,
  ]);
  dust.setAttribute("position", new T.Float32BufferAttribute(points.flat(), 3));
  const air = new T.Points(
    dust,
    new T.PointsMaterial({
      color: 0xbadad6,
      size: 0.013,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  );
  w.root.add(air);
  w.outageUntil = 0;
  w.tripAt = Infinity;
  w.knockAt = -Infinity;
  return {
    setQuality(quality, mobile) {
      dust.setDrawRange(0, quality === "low" ? 180 : mobile ? 380 : 850);
    },
    update(dt, t) {
      const outage = t < w.outageUntil;
      const failure = t - w.tripAt;
      const blackout = failure > 0.87 && !w.power;
      // A sharp blow flexes the latch, followed by a smaller rebound.
      const shock = t - w.knockAt;
      w.locker.rotation.y =
        Math.PI / 2 -
        (shock < 0.8
          ? 0.31 * Math.abs(Math.sin(shock * 22)) * Math.exp(-shock * 5.6)
          : 0);
      const shudder =
        shock < 1.6 ? (1 - Math.exp(-shock * 27)) * Math.exp(-shock * 3.1) : 0;
      w.sheet.morphTargetInfluences[0] =
        shudder * 1.77 +
        (failure < 0.8
          ? 0.24 + 0.205 * Math.sin(3.2 * t) + 0.03 * Math.sin(10.6 * t)
          : 0);
      const turn = t * 3.4;
      alarm.intensity = w.alarm ? 52 : 0;
      lens.emissiveIntensity = w.alarm ? 5 : 0.05;
      alarm.target.position.set(
        Math.sin(turn) * 6,
        1.45,
        19.37 + Math.cos(turn) * 7,
      );
      const phase = (t + 2.3) % 13.1;
      const sputter = phase < 0.08 || (phase > 0.24 && phase < 0.36);
      w.hemi.intensity = outage
        ? 0.029
        : blackout
          ? 0.109
          : w.power
            ? 0.31
            : 0.19;
      w.sun.intensity = outage ? 0.018 : blackout ? 0.04 : 0.105;
      s.environmentIntensity = outage ? 0.025 : blackout ? 0.068 : 0.105;
      for (const door of w.shutters) {
        const closing = door.obstacle.active;
        door.shutter.position.y = T.MathUtils.clamp(
          door.shutter.position.y + dt * (closing ? -4.6 : 2.55),
          0,
          2.52,
        );
        door.status.emissiveIntensity = closing ? 4.7 : 0.05;
      }
      if (w.power) gate.position.y = Math.min(3, gate.position.y + dt * 1.65);
      for (const b of bulbs) {
        const { emergency, seed } = b;
        const flicker =
          1 +
          0.025 * Math.sin(t * 21 + seed) +
          0.035 * Math.sin(t * 13.8 - seed);
        // Down the spine of the ward, distant banks go first. The exit
        // emergency circuit remains independent of the two wing supplies.
        const { x, z } = b.light.position;
        const lost = !w.power && failure > (z < 0 ? 0 : z < 10 ? 0.43 : 0.87);
        const live =
          Math.abs(x) > 2 ? (w.liveWing === Math.sign(x) ? 1 : 0.19) : 0.014;
        const scale = emergency
          ? w.alarm
            ? 0.64 + 0.36 * Math.sin(6 * t)
            : 0.89
          : outage
            ? 0.001
            : lost
              ? live * flicker
              : sputter && seed > 4
                ? 0.12
                : flicker * (w.alarm ? 0.23 : w.power ? 1.22 : 1);
        b.light.intensity = b.power * scale;
        b.led.emissiveIntensity = scale * (emergency ? 5.7 : 8.7);
        b.bloom.material.opacity = scale * (emergency ? 0.24 : 0.12);
      }
      const battery =
        blackout && !outage
          ? T.MathUtils.smoothstep(failure, 2.25, 2.91) *
            (0.74 + 0.26 * Math.cos((failure - 2.91) * 2.97))
          : 0;
      backup.emissiveIntensity = battery * 5.2;
      junction.light.color
        .copy(primaryColor)
        .lerp(backup.emissive, Math.min(1, battery * 6));
      junction.light.intensity += battery * 4.4;
      junction.bloom.material.color.copy(junction.light.color);
      junction.bloom.material.opacity += battery * 0.15;
      air.position.x = Math.sin(t * 0.38) * 0.19;
      air.position.y = Math.sin(t * 0.28) * 0.14;
    },
  };
}
