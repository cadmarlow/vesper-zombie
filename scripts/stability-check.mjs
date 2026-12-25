import { chromiumOptions } from "./browser.mjs";
import { chromium, webkit } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { openGameAudit } from "./game-audit.mjs";
const out = `artifacts/stability-${Date.now()}`;
fs.mkdirSync(out, { recursive: true });
const report = { checks: [], errors: [] };
const check = (name, ok) => {
  assert(ok, name);
  report.checks.push(name);
  console.log("PASS", name);
};
const browser = await chromium.launch({
  headless: true,
  ...chromiumOptions,
});
const safari =
  process.env.VESPER_PEER_ENGINE === "webkit"
    ? await webkit.launch({ headless: true })
    : null;
report.peerEngine = safari ? "WebKit" : "Chromium";
let host, peer;
try {
  const open = async (mobile) => {
    const context = await (mobile && safari ? safari : browser).newContext({
      viewport: mobile
        ? { width: 844, height: 390 }
        : { width: 1280, height: 720 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    const p = await context.newPage();
    p.on("pageerror", (e) => report.errors.push(e.message));
    await p.addInitScript(() => {
      localStorage.setItem(
        "vesper-settings",
        JSON.stringify({ quality: "medium", frameRate: 60 }),
      );
    });
    await openGameAudit(p, "abbey");
    return p;
  };
  host = await open(false);
  peer = await open(true);
  await host.click("#coop-button");
  await host.fill("#coop-name", "Alpha");
  await host.click("#coop-create");
  await host.waitForSelector(".lobby-code");
  const code = await host.locator(".lobby-code").innerText();
  await peer.tap("#coop-button");
  await peer.fill("#coop-name", "Bravo");
  await peer.fill("#coop-code", code);
  await peer.tap("#coop-join");
  await host.waitForFunction(
    () =>
      document.querySelectorAll(".lobby-players li:not(.empty)").length === 2,
  );
  await host.click("#coop-start");
  for (const p of [host, peer])
    await p.waitForFunction(() => window.__vesper?.state === "playing", null, {
      timeout: 90000,
    });
  await Promise.all(
    [host, peer].map((p, index) =>
      p.evaluate((index) => {
        const g = window.__vesper;
        g.phaseTimer = 9000;
        g.player.invulnerable = 1e9;
        g.player.position.set(index ? 1 : 0, 1.7, 24);
        g.time = 600;
      }, index),
    ),
  );
  await host.waitForTimeout(350);
  check(
    "Desktop and touch peer share the Abbey run",
    await peer.evaluate(
      () =>
        window.__vesper.touch &&
        window.__vesper.session.peer &&
        window.__vesper.map === "abbey",
    ),
  );
  check(
    "Teammate is one textured body, dressed and lit in the colour of its player",
    await host.evaluate(() => {
      const m = [...window.__vesper.session.players.values()][0].model,
        { fittings, motion, bones } = m.userData;
      let skins = 0;
      m.traverse((o) => {
        if (o.isSkinnedMesh && o.material.map) skins++;
      });
      return (
        skins === 1 &&
        !!motion &&
        Object.values(bones).every(Boolean) &&
        ["signal", "band", "lens", "led"].every((name) => fittings[name])
      );
    }),
  );
  // The avatar turns towards the aim it receives over a few frames.
  const aimed = await host
    .waitForFunction(
      () => {
        const p = [...window.__vesper.session.players.values()][0];
        const direction = p.gun.position
          .clone()
          .set(0, 0, -1)
          .applyQuaternion(p.gun.getWorldQuaternion(p.gun.quaternion.clone()));
        const expected = direction
          .clone()
          .set(
            -Math.sin(p.tyaw) * Math.cos(p.pitch),
            Math.sin(p.pitch),
            -Math.cos(p.tyaw) * Math.cos(p.pitch),
          );
        return direction.dot(expected) > 0.995;
      },
      null,
      { timeout: 8000 },
    )
    .catch(() => null);
  check("Teammate weapon points in the direction the player aims", !!aimed);
  // Two coplanar faces at the same place flicker: every wall is probed on both
  // sides against all the upright faces of the building.
  const contacts = await host.evaluate(() => {
    const g = window.__vesper;
    g.scene.updateMatrixWorld(true);
    const planes = new Map(),
      key = (axis, at) => axis + Math.round(at * 1e4);
    const a = g.player.position.clone(),
      b = a.clone(),
      c = a.clone(),
      n = a.clone();
    g.world.root.traverse((o) => {
      if (
        !o.isMesh ||
        o.isBatchedMesh ||
        o.isInstancedMesh ||
        o.material.transparent ||
        !o.name.startsWith("shell-")
      )
        return;
      const { index, attributes } = o.geometry;
      const count = index?.count ?? attributes.position.count;
      for (let i = 0; i < count; i += 3) {
        for (const [v, j] of [
          [a, i],
          [b, i + 1],
          [c, i + 2],
        ])
          v.fromBufferAttribute(
            attributes.position,
            index ? index.getX(j) : j,
          ).applyMatrix4(o.matrixWorld);
        n.subVectors(b, a).cross(c.clone().sub(a)).normalize();
        const axis =
          Math.abs(n.x) > 0.9999 ? "x" : Math.abs(n.z) > 0.9999 ? "z" : null;
        if (!axis) continue;
        const id = key(axis, a[axis]) + (n[axis] > 0 ? "+" : "-");
        if (!planes.has(id)) planes.set(id, []);
        const u = axis === "x" ? "z" : "x";
        planes.get(id).push([a[u], a.y, b[u], b.y, c[u], c.y]);
      }
    });
    const surfaces = (axis, at, side, u, y) =>
      (planes.get(key(axis, at) + (side > 0 ? "+" : "-")) || []).filter(
        ([au, ay, bu, by, cu, cy]) => {
          const e = [
            (bu - au) * (y - ay) - (by - ay) * (u - au),
            (cu - bu) * (y - by) - (cy - by) * (u - bu),
            (au - cu) * (y - cy) - (ay - cy) * (u - cu),
          ];
          return e.every((v) => v > 1e-7) || e.every((v) => v < -1e-7);
        },
      ).length;
    const probes = [];
    for (const o of g.world.obstacles) {
      if (!o.wall || !o.bloodSurface || Math.max(o.w, o.d) < 1) continue;
      const alongX = o.w > o.d,
        axis = alongX ? "z" : "x",
        u = alongX ? "x" : "z",
        [length, thick] = alongX ? [o.w, o.d] : [o.d, o.w];
      for (const side of [-1, 1])
        for (const t of [-0.313, 0.177])
          probes.push(
            surfaces(
              axis,
              o[axis] + (side * thick) / 2,
              side,
              o[u] + t * length,
              1.437,
            ),
          );
    }
    return {
      probes: probes.length,
      found: probes.filter((count) => count === 1).length,
      doubled: probes.filter((count) => count > 1).length,
    };
  });
  report.surfaceContacts = contacts;
  check(
    "Walls expose a single surface wherever they are probed",
    contacts.probes > 100 &&
      contacts.doubled === 0 &&
      contacts.found > contacts.probes * 0.6,
  );
  await peer.evaluate(() => window.__vesper.down());
  await host.waitForFunction(
    () => !!([...window.__vesper.session.players.values()][0].flags & 8),
  );
  await host.waitForFunction(() => {
    const p = [...window.__vesper.session.players.values()][0],
      { act } = p.model.userData.motion;
    return (
      p.model.visible &&
      ["Drop", "Prone"].includes(act?.name) &&
      act.time > 0.5 &&
      document.querySelector("#team-list").textContent.includes("À TERRE")
    );
  });
  check(
    "Both screens explain downed state and show the fallen body",
    await peer.locator("#downed").isVisible(),
  );
  await host.keyboard.down("KeyE");
  await host.waitForFunction(
    () =>
      window.__vesper.session.rescue.status(
        [...window.__vesper.session.players.keys()][0],
      )?.progress > 0.2,
  );
  await host.keyboard.up("KeyE");
  await host.waitForFunction(
    () =>
      window.__vesper.session.rescue.status(
        [...window.__vesper.session.players.keys()][0],
      )?.progress === 0,
  );
  check(
    "Releasing E cancels the actual network revive",
    await peer.evaluate(() => window.__vesper.downed),
  );
  await host.keyboard.down("KeyE");
  await peer.waitForFunction(() => !window.__vesper.downed, null, {
    timeout: 10000,
  });
  await host.keyboard.up("KeyE");
  check(
    "Desktop revives the mobile teammate in place at half health",
    await peer.evaluate(() => {
      const g = window.__vesper;
      return (
        g.player.health >= 50 &&
        g.player.health < 60 &&
        Math.abs(g.player.position.x - 1) < 0.01 &&
        g.player.invulnerable > g.time
      );
    }),
  );
  await host.evaluate(() => window.__vesper.down());
  await peer.waitForFunction(() =>
    document.querySelector("#mobile-interact").textContent.includes("réanimer"),
  );
  const cdp = safari ? null : await peer.context().newCDPSession(peer);
  const r = await peer.locator("#mobile-interact").boundingBox();
  if (safari) await peer.keyboard.down("KeyE");
  else
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [
        {
          id: 1,
          x: r.x + r.width / 2,
          y: r.y + r.height / 2,
          radiusX: 8,
          radiusY: 8,
          force: 1,
        },
      ],
    });
  await peer.waitForFunction(
    () => window.__vesper.session.rescue.hud().progress > 0.1,
  );
  await peer.screenshot({ path: `${out}/mobile-revive.png` });
  await host.waitForFunction(() => !window.__vesper.downed, null, {
    timeout: 10000,
  });
  if (safari) await peer.keyboard.up("KeyE");
  else
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  check(
    safari
      ? "WebKit peer revives the desktop host"
      : "Native touch hold revives the desktop host",
    await host.evaluate(
      () => window.__vesper.player.health >= 50 && !window.__vesper.downed,
    ),
  );
  await host.waitForFunction(
    () => [...window.__vesper.session.players.values()][0].rescueTarget === 0,
  );
  check("Touch release clears rescue intent on the host", true);
  await peer.evaluate(() => window.__vesper.down());
  await host.waitForFunction(
    () => window.__vesper.session.rescue.states.size === 1,
  );
  await host.evaluate(() => {
    const s = window.__vesper.session.rescue;
    for (const state of s.states.values()) state.remaining = 0.1;
  });
  await peer.waitForFunction(() => window.__vesper.run.eliminated);
  // HUDs refresh at 13 Hz, independently of network event delivery.
  await Promise.all([
    peer.waitForFunction(
      () => {
        const text = document.querySelector("#downed").innerText;
        return text.includes("ÉLIMINÉ") && text.includes("prochaine vague");
      },
      null,
      { timeout: 2000 },
    ),
    host.waitForFunction(
      () => document.querySelector("#team-list").innerText.includes("ÉLIMINÉ"),
      null,
      { timeout: 2000 },
    ),
  ]);
  check(
    "Elimination is explicit on both HUDs",
    (await peer
      .locator("#downed")
      .innerText()
      .then((t) => t.includes("ÉLIMINÉ") && t.includes("prochaine vague"))) &&
      (await host
        .locator("#team-list")
        .innerText()
        .then((t) => t.includes("ÉLIMINÉ"))),
  );
  await host.evaluate(() => {
    const g = window.__vesper;
    g.session.broadcast({ k: "wave" });
  });
  await peer.waitForFunction(() => !window.__vesper.downed);
  check(
    "A new wave restores the eliminated teammate",
    await peer.evaluate(
      () =>
        !window.__vesper.run.eliminated &&
        window.__vesper.player.health === 100,
    ),
  );
  // Preserve message order while delivering snapshots in delayed bursts.
  await peer.evaluate(() => {
    const g = window.__vesper;
    g.applySettings({ ...g.settings, frameRate: 30 });
    const net = window.__vesper.session.net;
    let due = 0,
      sequence = 0;
    const callbacks = net.handlers.get("state");
    net.handlers.set(
      "state",
      new Set(
        [...callbacks].map((callback) => (message) => {
          const now = performance.now();
          due = Math.max(due + 1, now + [40, 70, 100, 130][sequence++ % 4]);
          setTimeout(() => callback(message), due - now);
        }),
      ),
    );
  });
  await host.evaluate(() => {
    const g = window.__vesper;
    g.spawnEnemy("walker", g.player.position.clone().set(0, 0, 34));
  });
  await peer.waitForFunction(() => window.__vesper.enemies.length > 0);
  // Bodies climb out of the ground or get up first: sample the walk.
  await peer.waitForFunction(
    () => {
      const { model, prone } = window.__vesper.enemies[0],
        { horde } = model.userData;
      return (
        !horde ||
        (model.position.y >= 0 &&
          !prone &&
          !horde.anim?.overlay &&
          Math.hypot(model.position.x, model.position.z - 34) > 0.15)
      );
    },
    null,
    { timeout: 20000 },
  );
  // Feet are pinned at full detail only (near bodies): observe that level.
  await peer.evaluate(() => {
    const g = window.__vesper;
    const e = g.enemies[0];
    if (!e.model.userData.horde) return;
    g.applyDetail(e, 2);
    e.nextDetailCheck = Infinity;
  });
  const motion = await peer.evaluate(
    () =>
      new Promise((resolve) => {
        const g = window.__vesper;
        const rows = [];
        const ankle = g.enemies[0].model.position.clone();
        // Long enough for two strides of a body that drags a foot.
        const until = performance.now() + 3000;
        // Motion-captured bodies pin the ball of a landed foot with IK: a
        // planted foot is a locked one; its error is the distance between
        // the rendered toe and the lock anchor.
        const bodyFeet = (e) =>
          e.model.userData.legs.map((leg, i) => {
            const toe = leg.toe.getWorldPosition(ankle.clone());
            const lock = e.model.userData.horde.anim?.feet?.[i];
            const planted = !!lock?.locked;
            return {
              planted,
              y: toe.y,
              anchor: lock?.anchor.toArray(),
              actual: toe.toArray(),
              anchorError: planted
                ? Math.hypot(toe.x - lock.anchor.x, toe.z - lock.anchor.z)
                : 0,
            };
          });
        function sample() {
          const e = g.enemies[0];
          e.model.updateMatrixWorld(true);
          rows.push({
            at: performance.now(),
            age: e.age,
            x: e.model.position.x,
            y: e.model.position.y,
            z: e.model.position.z,
            hipY:
              e.model.position.y +
              e.model.userData.hips.position.y * e.model.scale.y,
            scale: e.model.scale.y,
            phase: e.model.userData.walkPhase,
            leg: e.model.userData.legs[0].root.rotation.x,
            legQ: e.model.userData.legs[0].root.quaternion.toArray(),
            clock: e.motion?.clock,
            dt: e.motion?.dt,
            grounded: e.motion?.isGrounded,
            cadence: e.model.userData.motionState?.cadence,
            feet: e.model.userData.horde
              ? bodyFeet(e)
              : e.model.userData.motionState?.feet.map((foot, i) => {
                  e.model.userData.legs[i].foot.getWorldPosition(ankle);
                  return {
                    planted: foot.planted,
                    progress: foot.progress,
                    contacts: foot.contactCount,
                    y: foot.position.y,
                    anchor: foot.anchor.toArray(),
                    actual: ankle.toArray(),
                    anchorError: ankle.distanceTo(foot.anchor),
                  };
                }),
          });
          if (performance.now() < until) requestAnimationFrame(sample);
          else resolve(rows);
        }
        sample();
      }),
  );
  let maxStep = 0,
    maxLeg = 0,
    maxLegIndex = 0,
    maxVisibleLegSpeed = 0,
    maxVisibleLegIndex = 0,
    visiblePosePairs = 0,
    maxPlantError = 0,
    plantedSamples = 0;
  for (let i = 1; i < motion.length; i++) {
    maxStep = Math.max(
      maxStep,
      Math.hypot(motion[i].x - motion[i - 1].x, motion[i].z - motion[i - 1].z),
    );
    // True rotation between samples: Euler angles of the Biped thigh sit
    // near ±π and wrap without any visible motion.
    const [ax, ay, az, aw] = motion[i - 1].legQ,
      [bx, by, bz, bw] = motion[i].legQ;
    const legStep =
      2 *
      Math.acos(Math.min(1, Math.abs(ax * bx + ay * by + az * bz + aw * bw)));
    if (legStep > maxLeg) {
      maxLeg = legStep;
      maxLegIndex = i;
    }
    // Sample the accepted animation clock: rAF still runs at 60 Hz when this
    // peer presents at 30 Hz. A joint can naturally travel twice as far per
    // accepted frame; the continuity budget remains 0.2 radians per 1/60 s.
    // The initial bind -> IK pose happens with both thighs below the floor.
    const poseDt = motion[i].age - motion[i - 1].age;
    if (motion[i].hipY >= 0 && motion[i - 1].hipY >= 0 && poseDt > 0) {
      visiblePosePairs++;
      const angularSpeed = legStep / poseDt;
      if (angularSpeed > maxVisibleLegSpeed) {
        maxVisibleLegSpeed = angularSpeed;
        maxVisibleLegIndex = i;
      }
    }
    if (motion[i].grounded)
      for (const foot of motion[i].feet || [])
        if (foot.planted) {
          plantedSamples++;
          maxPlantError = Math.max(
            maxPlantError,
            foot.anchorError / motion[i].scale,
          );
        }
  }
  report.motion = {
    samples: motion.length,
    maxStep,
    maxLeg,
    maxLegIndex,
    maxLegPair: motion.slice(Math.max(0, maxLegIndex - 1), maxLegIndex + 1),
    maxVisibleLegSpeed,
    visibleLegSpeedLimit: 12,
    visiblePosePairs,
    maxVisibleLegPair: motion.slice(
      Math.max(0, maxVisibleLegIndex - 1),
      maxVisibleLegIndex + 1,
    ),
    maxPlantError,
    plantedSamples,
    rows: motion,
  };
  check(
    "Late-run remote zombie movement and gait stay continuous under delayed snapshots",
    motion.length > 20 &&
      maxStep > 0.001 &&
      maxStep < 0.25 &&
      visiblePosePairs > 20 &&
      maxVisibleLegSpeed > 0.001 &&
      maxVisibleLegSpeed < 12,
  );
  check(
    "Remote planted ankles stay within 1.2 cm of their anchors under delayed snapshots",
    plantedSamples > 20 && maxPlantError < 0.012,
  );
  await host.evaluate(() => {
    const e = window.__vesper.enemies[0];
    e.dead = true;
    e.deathTime = 100;
  });
  await peer.waitForFunction(
    () =>
      window.__vesper.enemies[0]?.dead &&
      window.__vesper.enemies[0].deathTime <= 0,
    null,
    // A body lies there for 6.5 s of its own clock, slower on a busy machine.
    { timeout: 20000 },
  );
  check(
    "Delayed corpse snapshots do not recreate a falling body",
    await peer.evaluate(
      () =>
        window.__vesper.enemies.length === 1 &&
        !window.__vesper.enemies[0].model.visible,
    ),
  );
  await host.evaluate(() => (window.__vesper.enemies[0].deathTime = 0));
  await peer.waitForFunction(() => window.__vesper.enemies.length === 0);
  check("The host's corpse removal releases the peer replica", true);
  await peer.tap("#hud-pause");
  await peer.tap("#pause-settings");
  await peer.selectOption("#setting-musicTrack", "chair-acier");
  await peer.waitForFunction(
    () =>
      window.__vesper.sound.score.audio.currentTime > 0.1 &&
      !window.__vesper.sound.score.audio.paused,
  );
  check(
    "Settings change the playing track and persist the choice",
    await peer.evaluate(() => {
      const g = window.__vesper;
      return (
        g.sound.score.track.id === "chair-acier" &&
        JSON.parse(localStorage.getItem("vesper-settings")).musicTrack ===
          "chair-acier" &&
        !g.sound.score.audio.error
      );
    }),
  );
  await peer.locator("#setting-musicTrack").scrollIntoViewIfNeeded();
  await peer.screenshot({ path: `${out}/mobile-music.png` });
  const partial = await peer.request.get(
    new URL("/music/lumiere.mp3", process.env.VESPER_URL).href,
    { headers: { Range: "bytes=0-99" } },
  );
  check(
    "Music supports Safari byte-range streaming",
    partial.status() === 206 &&
      (await partial.body()).length === 100 &&
      partial.headers()["content-type"] === "audio/mpeg",
  );
  check("No JavaScript errors", report.errors.length === 0);
} catch (error) {
  report.failure = error.stack;
  process.exitCode = 1;
  console.error(error);
  await host?.screenshot({ path: `${out}/host-failure.png` }).catch(() => {});
  await peer?.screenshot({ path: `${out}/peer-failure.png` }).catch(() => {});
} finally {
  fs.writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2));
  await browser.close();
  await safari?.close();
  console.log(out);
}
