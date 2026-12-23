import * as T from "three";
import { box, cylinder, mesh, mat, glow, sphere } from "../../assets.js";
import { worldSurface } from "../../surfaces.js";
import { printMaterial, plaque, bloodPrint } from "./finish.js";

export function fittings(w) {
  const root = w.static,
    random = w.random;
  const steel = worldSurface("steel", 0xa8aaa3, 1.32, {
    roughness: 0.55,
    metalness: 0.45,
  });
  const enamel = worldSurface("concrete", 0x91aaa0, 1.8);
  const rust = worldSurface("metal", 0x877b68, 1.25, { metalness: 0.47 });
  const linen = worldSurface("cloth", 0xc4bdac, 1.12);
  const rubber = mat(0x181a18, 0.92, 0);
  const grime = bloodPrint(random),
    streaks = bloodPrint(random, true);
  const paper = printMaterial(256, 364, (c) => {
    c.fillStyle = "#d6ceae";
    c.fillRect(0, 0, 256, 364);
    c.fillStyle = "#373d38";
    c.font = "bold 21px sans-serif";
    c.fillText("FICHE  PATIENT", 16, 33);
    c.fillRect(16, 54, 76, 80);
    for (let i = 0; i < 24; i++)
      c.fillRect(
        i < 8 ? 110 : 16,
        54 + i * 12,
        60 + random() * (i < 8 ? 60 : 152),
        2,
      );
  });
  function plane(material, x, y, z, width, height, angle = 0, floor = false) {
    const panel = mesh(
      new T.PlaneGeometry(width, height),
      material,
      root,
      x,
      y,
      z,
    );
    panel.castShadow = false;
    if (floor) panel.rotation.x = -Math.PI / 2;
    panel.rotateOnAxis(floor ? Z : Y, angle);
    return panel;
  }
  const Y = new T.Vector3(0, 1, 0),
    Z = new T.Vector3(0, 0, 1);
  function sign(text, x, y, z, angle = 0, width = 1.6) {
    plane(plaque(text), x, y, z, width, width / 6, angle);
  }
  function wire(points, r = 0.017, m = rubber) {
    const curve = new T.CatmullRomCurve3(
      points.map((p) => new T.Vector3(...p)),
    );
    mesh(new T.TubeGeometry(curve, points.length * 5, r, 6, false), m, root);
  }
  function bed(x, z, covered = false, angle = 0) {
    const g = new T.Group();
    root.add(g);
    g.position.set(x, 0, z);
    g.rotation.y = angle;
    w.obstacle(x, z, 0.87 + Math.abs(Math.sin(angle)) * 1.78, 2.1, 1.03);
    box(g, steel, 0, 0.68, 0, 0.9, 0.09, 2.07);
    box(g, linen, 0, 0.79, 0, 0.86, 0.16, 2);
    box(g, steel, 0, 0.27, 0, 0.64, 0.04, 1.6);
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        const xx = side * 0.355,
          zz = end * 0.84;
        cylinder(g, steel, xx, 0.43, zz, 0.033, 0.59);
        cylinder(g, rubber, xx, 0.091, zz, 0.09, 0.062).rotation.z = 1.57;
        cylinder(g, steel, xx, 0.091, zz, 0.048, 0.067).rotation.z = 1.57;
        cylinder(g, steel, side * 0.39, 0.95, end * 1.01, 0.023, 0.55);
      }
      for (let j = 0; j < 3; j++)
        cylinder(
          g,
          steel,
          0,
          1.21 - j * 0.12,
          side * 1.01,
          0.022,
          0.8,
        ).rotation.z = 1.57;
      for (let j = 0; j < 2; j++)
        cylinder(
          g,
          steel,
          side * 0.44,
          0.94 + j * 0.1,
          0.05,
          0.016,
          1.35,
        ).rotation.x = 1.57;
      for (let j = -2; j < 3; j++)
        cylinder(g, steel, side * 0.44, 0.875, 0.05 + j * 0.32, 0.014, 0.33);
    }
    if (covered) {
      // Draped linen follows a raised head, chest, knees and feet.
      const cloth = new T.PlaneGeometry(1.29, 2.08, 32, 55),
        p = cloth.attributes.position;
      const peak = (v, r) => Math.exp((-v * v) / (r * r));
      for (let i = 0; i < p.count; i++) {
        let u = p.getX(i),
          v = -p.getY(i),
          edge = Math.abs(u),
          a = Math.min(0.444, edge);
        const h =
          0.29 * peak(v - 0.72, 0.17) * peak(u, 0.21) +
          0.36 * peak(v - 0.28, 0.39) * peak(u, 0.34) +
          0.18 * peak(v + 0.43, 0.5) * peak(u, 0.28) +
          0.14 * peak(v + 0.86, 0.14) * peak(Math.abs(u) - 0.09, 0.1);
        const crease =
          0.014 * Math.sin(v * 18 + u * 5) +
          0.011 * Math.sin(u * 39 + v * 5) +
          0.008 * Math.cos(v * 37 - u * 9);
        p.setXYZ(
          i,
          Math.sign(u) * a + crease * 0.5,
          0.892 + h + crease - Math.max(0, edge - 0.444) * 1.46,
          v,
        );
      }
      cloth.computeVertexNormals();
      // Only the first stretcher is still breathing. A relative morph lifts
      // the chest and draws the folds inward without moving either rail.
      if (z === 13.7) {
        const lift = new T.BufferAttribute(new Float32Array(p.count * 3), 3);
        for (let i = 0; i < p.count; i++) {
          const u = p.getX(i),
            v = p.getZ(i);
          const chest = peak(u, 0.31) * peak(v - 0.26, 0.32);
          const head = peak(u, 0.165) * peak(v - 0.72, 0.135);
          lift.setXYZ(
            i,
            -u * 0.093 * chest + 0.04 * head,
            0.11 * chest + 0.08 * head,
            -0.042 * head,
          );
        }
        cloth.morphTargetsRelative = true;
        cloth.morphAttributes.position = [lift];
        const sheet = mesh(cloth, linen, w.root, x, 0, z);
        sheet.rotation.y = angle;
        w.sheet = sheet;
      } else mesh(cloth, linen, g);
    } else box(g, linen, 0.03, 0.9, -0.73, 0.55, 0.09, 0.36).rotation.y = 0.12;
    // Saline stand, reservoir, hook and tube.
    cylinder(g, steel, -0.43, 1.37, -0.73, 0.012, 1.54);
    cylinder(g, steel, -0.43, 2.13, -0.73, 0.011, 0.31).rotation.z = 1.57;
    box(g, enamel, -0.31, 1.97, -0.73, 0.13, 0.24, 0.055);
    cylinder(g, rubber, -0.31, 1.43, -0.73, 0.005, 0.84);
  }
  function lockers(x, z, n, angle = 0, drawers = false) {
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = angle;
    root.add(g);
    const width = n * (drawers ? 1.04 : 0.56),
      d = drawers ? 1.83 : 0.54;
    w.obstacle(x, z, angle ? d : width, angle ? width : d, 2.32);
    box(g, rubber, 0, 1.12, 0, width, 2.24, d);
    for (let i = 0; i < n; i++) {
      let u = (i - (n - 1) / 2) * (width / n);
      if (drawers) {
        for (let j = 0; j < 3; j++) {
          box(g, steel, u, 0.405 + 0.73 * j, d / 2, 1.01, 0.706, 0.05);
          box(g, rubber, u, 0.405 + 0.73 * j, d / 2 + 0.033, 0.27, 0.12, 0.02);
          box(g, steel, u, 0.405 + 0.73 * j, d / 2 + 0.063, 0.22, 0.036, 0.05);
          box(
            g,
            linen,
            u + 0.33,
            0.63 + 0.73 * j,
            d / 2 + 0.028,
            0.195,
            0.09,
            0.01,
          );
        }
      } else {
        let door = g,
          offset = u,
          front = d / 2;
        if (z === 15 && i === 1) {
          const hinge = new T.Group();
          hinge.position
            .set(u - 0.27, 0, front)
            .applyQuaternion(g.quaternion)
            .add(g.position);
          hinge.rotation.y = angle;
          w.root.add(hinge);
          w.locker = hinge;
          door = hinge;
          offset = 0.27;
          front = 0;
        }
        box(door, enamel, offset, 1.12, front, 0.544, 2.21, 0.04);
        box(door, steel, offset + 0.16, 1.11, front + 0.05, 0.047, 0.22, 0.06);
        for (let h of [0.23, 1.87])
          for (let k = 0; k < 5; k++)
            box(
              door,
              rubber,
              offset,
              h + 0.034 * k,
              front + 0.022,
              0.26,
              0.013,
              0.012,
            );
      }
    }
  }
  function curtain(x, z) {
    const geo = new T.PlaneGeometry(3.2, 2.49, 92, 16),
      p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i),
        v = p.getY(i);
      p.setXYZ(
        i,
        u,
        v + 0.028 * Math.sin(13 * u),
        0.062 * Math.sin(24 * u + v * 0.4) + 0.04 * Math.sin(3 * u - v),
      );
    }
    geo.computeVertexNormals();
    const curtainMat = worldSurface("cloth", 0x6a8f83, 1.44, {
      side: T.DoubleSide,
    });
    mesh(geo, curtainMat, root, x, 1.63, z);
    cylinder(root, steel, x, 2.95, z, 0.025, 3.8).rotation.z = Math.PI / 2;
    for (let i = -6; i <= 6; i++)
      mesh(
        new T.TorusGeometry(0.065, 0.007, 4, 10),
        steel,
        root,
        x + i * 0.25,
        2.91,
        z,
      ).rotation.y = 1.57;
    w.obstacle(x, z, 3.13, 0.14, 3);
  }
  function terminal(id, name, x, z, angle = 0) {
    const root = new T.Group();
    w.root.add(root);
    root.position.set(x, 0, z);
    root.rotation.y = angle;
    const firstAid = id.startsWith("aid"),
      supply = firstAid || id.startsWith("ammo");
    const color = firstAid ? 0x80e4aa : supply ? 0xeed2a4 : 0xffae51;
    const lamp = glow(color, 3);
    box(root, rubber, 0, 1.32, 0, 0.8, 0.93, 0.19);
    box(root, enamel, 0, 1.32, 0.095, 0.75, 0.9, 0.06);
    box(root, rubber, 0, 1.46, 0.136, 0.56, 0.27, 0.02);
    box(root, lamp, 0, 1.82, 0.11, 0.44, 0.03, 0.05);
    const badge = plaque(
      name,
      "#f2ebd6",
      firstAid ? "#772c20" : "#192321",
      232,
    );
    mesh(new T.PlaneGeometry(0.53, 0.16), badge, root, 0, 1.47, 0.15);
    let lever, card;
    if (id === "key") {
      card = new T.Group();
      root.add(card);
      box(card, linen, 0, 1.126, 0.21, 0.206, 0.246, 0.035);
      box(card, steel, 0, 1.26, 0.21, 0.053, 0.045, 0.04);
      mesh(
        new T.PlaneGeometry(0.18, 0.14),
        plaque("13", "#262b2c", "#cca974", 545),
        card,
        0,
        1.12,
        0.23,
      );
    } else if (!supply) {
      box(root, rubber, 0, 1.12, 0.15, 0.23, 0.27, 0.09);
      lever = new T.Group();
      lever.position.set(0, 1.11, 0.22);
      root.add(lever);
      box(lever, steel, 0, 0, 0.06, 0.06, 0.072, 0.16);
      box(lever, lamp, 0, 0, 0.15, 0.19, 0.055, 0.05);
      lever.rotation.x = 0.58;
    } else box(root, steel, 0.23, 1.1, 0.176, 0.052, 0.23, 0.09);
    for (const side of [-1, 1]) {
      cylinder(root, rust, side * 0.22, 2.56, 0, 0.021, 1.57);
      for (const h of [0.96, 1.69])
        sphere(root, steel, side * 0.33, h, 0.133, 0.018);
    }
    const position = new T.Vector3(0, 1.3, 0.22)
      .applyQuaternion(root.quaternion)
      .add(root.position);
    w.interactions.push({
      kind: "map",
      id,
      position,
      name,
      root,
      lamp,
      lever,
      card,
      supply,
      used: false,
    });
  }
  function dress() {
    bed(1.47, 13.7, true, -0.19);
    bed(-1.54, 4.7, false, 0.13);
    bed(1.53, -6.4, true, 0.21);
    bed(5.5, 6.1, true, 0.21);
    bed(-6.1, 8.35, false, -0.16);
    bed(-8, -3.3, true, 0.18);
    bed(9, -1.7, false, -0.08);
    bed(1.6, -14, true, -0.2);
    bed(-4, -16, false, 0.25);
    lockers(-1.98, 15, 4, Math.PI / 2);
    lockers(2, 2.85, 5, -Math.PI / 2);
    lockers(6.6, -8.51, 6);
    lockers(-6.6, -8.51, 5);
    lockers(7, 3, 3, -Math.PI / 2);
    for (const s of [-1, 1]) {
      lockers(s * 11, 13.53, 4);
      lockers(s * 12.49, 6.2, 4, (-s * Math.PI) / 2);
      lockers(s * 5.87, -14.5, 6, (-s * Math.PI) / 2, true);
      curtain(s * 5.1, -0.8);
      curtain(s * 9.5, 8.3);
      curtain(s * 3.42, -11.15);
    }
    for (const [x, z, angle] of [
      [0.5, 15, 1.1],
      [1.16, 12, 1.9],
      [0.6, 9, 1.3],
      [-1.3, 6, 0.76],
      [-4.8, 11, 0.2],
      [5.3, -4, 0.1],
      [0.21, -14, 1.39],
      [1.25, -16, 0.71],
      [-9, -4, 1.4],
    ]) {
      plane(grime, x, 0.009, z, 3.56, 1.43, angle, true);
    }
    for (const [x, z, angle] of [
      [-2.27, 13.75, 1.57],
      [2.27, 6.4, -1.57],
      [-2.27, 1, 1.57],
      [9, -8.87, 0],
      [-8, -8.87, 0],
      [-2, -19.87, 0],
    ]) {
      plane(streaks, x, 1.35, z, 2.4, 1.2, angle);
    }
    for (let k = 0; k < 85; k++) {
      const x = (random() - 0.5) * 4.16,
        z = random() * 27 - 8;
      if (k % 3 === 0)
        plane(
          paper,
          x,
          0.012 + random() * 0.006,
          z,
          0.21,
          0.3,
          random() * 6,
          true,
        );
      else
        box(
          root,
          k % 4 ? enamel : rubber,
          x,
          0.019,
          z,
          0.035 + random() * 0.087,
          0.02,
          random() * 0.18,
        ).rotation.y = random() * 6;
    }
    for (let k = 0; k < 4; k++) {
      const x = 1.36 + k * 0.163;
      cylinder(
        root,
        k === 2 ? rust : steel,
        x,
        3.06,
        5.55,
        k === 0 ? 0.073 : 0.045,
        28.8,
      ).rotation.x = 1.57;
      for (let z = -7; z < 20; z += 3.5)
        cylinder(
          root,
          rust,
          x,
          3.06,
          z,
          k === 0 ? 0.087 : 0.058,
          0.061,
        ).rotation.x = 1.57;
    }
    for (let z = -7; z < 20; z += 3.5) {
      box(root, rubber, 1.62, 2.95, z, 0.93, 0.04, 0.05);
      for (const x of [1.19, 2.05])
        cylinder(root, steel, x, 3.13, z, 0.013, 0.41);
    }
    for (let i = 0; i < 5; i++) {
      wire(
        [
          [-1.82, 3.36, 17],
          [-1.44, 2.8 + random() * 0.29, 13],
          [-1.6, 3.14, 9],
          [-1.55 + i * 0.075, 2.4 + random() * 0.38, 6],
          [-1.65, 3.26, 3],
          [-1.59, 2.7 + random() * 0.3, -3],
          [-1.45, 3.27, -8],
        ],
        0.011 + i * 0.003,
      );
    }
    wire([
      [1.62, 3.24, 8],
      [1.33, 2.8, 7.7],
      [1.31, 2, 7.6],
      [1.44, 1.73, 7.57],
    ]);
    wire([
      [-2.3, 0.28, 2],
      [-1.86, 0.02, 2],
      [-0.18, 0.023, 1],
      [1.26, 0.021, 1.34],
      [2.28, 0.022, 0.6],
    ]);
  }
  return { steel, enamel, rust, rubber, sign, terminal, dress, plane };
}
