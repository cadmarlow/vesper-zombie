import test from "node:test";
import assert from "node:assert/strict";
import { FrameClock, secondsSince, stepsFor } from "../src/game/frame-clock.js";

test("30 and 60 FPS caps preserve cadence on common high-refresh displays", () => {
  for (const refresh of [60, 90, 120, 144, 165, 240]) {
    for (const rate of [30, 60]) {
      const clock = new FrameClock();
      let frames = 0;
      for (let tick = 0; tick < refresh * 10; tick++)
        if (clock.accept((tick * 1000) / refresh, rate)) frames++;
      assert.ok(
        Math.abs(frames - rate * 10) <= 1,
        `${refresh} Hz, cap ${rate}: ${frames} frames`,
      );
    }
  }
});
test("slow frames and a resumed run do not generate catch-up bursts", () => {
  const clock = new FrameClock();
  assert.equal(clock.accept(0, 60), true);
  assert.equal(clock.accept(4000, 60), true);
  assert.equal(clock.accept(4001, 60), false);
  assert.equal(clock.accept(4017, 60), true);
  clock.reset();
  assert.equal(clock.accept(4020, 60), true);
  assert.equal(clock.accept(4021, 60), false);
  assert.equal(clock.accept(4022, 30), true);
  assert.equal(clock.accept(4039, 30), false);
});

test("a first frame stamped before the run began does not turn time back", () => {
  assert.equal(secondsSince(9000, 4700), 0);
  assert.equal(secondsSince(9000, 9016), 0.016);
});

test("a slow image is simulated in several steps, a freeze is not caught up", () => {
  assert.deepEqual(stepsFor(1 / 60), { time: 1 / 60, count: 1, step: 1 / 60 });
  assert.deepEqual(stepsFor(0.05), { time: 0.05, count: 1, step: 0.05 });
  assert.deepEqual(stepsFor(0.08), { time: 0.08, count: 2, step: 0.04 });
  for (const elapsed of [0, 0.02, 0.051, 0.1, 0.149]) {
    const { time, count, step } = stepsFor(elapsed);
    assert.ok(Math.abs(count * step - elapsed) < 1e-12, "normal speed");
    assert.equal(time, elapsed);
    assert.ok(step <= 0.05 + 1e-9);
  }
  const frozen = stepsFor(4);
  assert.equal(frozen.count, 3);
  assert.ok(Math.abs(frozen.time - 0.15) < 1e-12);
});
