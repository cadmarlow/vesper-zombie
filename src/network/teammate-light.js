import * as T from "three";
import { Lamp } from "../light-pool.js";
import { beamOf } from "../survivor-motion.js";

const { clamp, damp, smoothstep } = T.MathUtils;
/** The beam of a helmet lamp: its half-angle and how far it carries. */
const ANGLE = 0.56,
  CARRIES = 26;
const FLASH = 0.05;
const BEAM = new T.Color(0xfff1d9);
const toward = new T.Vector3();

/**
 * What a teammate sheds on the level: the lamp of their helmet, the glow of
 * the wall it lands on, and the flashes of their weapon. On WebGPU the beam
 * is a light of its own, cut by the walls and seen in the haze; the other
 * renderer makes do with the glow.
 */
export class TeammateLight {
  constructor(context, model) {
    this.context = context;
    this.model = model;
    const { world } = context.run;
    this.world = world;
    this.torch = {
      position: new T.Vector3(),
      aim: new T.Vector3(0, 0, 1),
      color: BEAM,
      intensity: 0,
      distance: CARRIES + 8,
      decay: 1.7,
      angle: ANGLE,
      range: CARRIES,
      // Seen from the side a beam stands out far more than from its own lens.
      haze: 34,
      glare: 0.03,
    };
    (world.torches ||= []).push(this.torch);
    this.echo = new Lamp(0, 1.5, 0, {
      color: world.tint ?? 0xfff0dc,
      intensity: 0,
      distance: 7,
      decay: 1.4,
      halo: 0,
    });
    this.flash = new Lamp(0, 1.5, 0, {
      color: 0xffb260,
      intensity: 0,
      distance: 8,
      decay: 1,
      halo: 0,
      standby: 9,
    });
    world.pool?.add(this.echo);
    world.pool?.add(this.flash);
    this.level = 0;
    this.meterAt = 0;
    this.metered = 8;
    this.seed = Math.random() * 40;
  }
  /**
   * `state`: down, dead, the grave that holds them, shotAge, and the muzzle in
   * the space of the world.
   */
  update({ down, dead, grave, shotAge, muzzle }, dt) {
    const { torch, model, context, world } = this,
      { run, view, commands } = context,
      t = run.time + this.seed,
      strong = world.torchPower ?? 1;
    // On the ground the lamp still burns, badly: it shows where to run.
    const failing =
      Math.sin(t * 23) + Math.sin(t * 37 + 1.7) + Math.sin(t * 7.3) > -0.9;
    this.level = dead ? 0 : down || grave ? (failing ? 0.62 : 0.06) : 1;
    beamOf(model.userData.motion, torch.position, torch.aim);
    model.updateMatrixWorld();
    torch.position.applyMatrix4(model.matrixWorld);
    torch.aim.transformDirection(model.matrixWorld);
    if (t >= this.meterAt) {
      this.meterAt = t + 0.1;
      this.metered = commands.obstacleDistance(
        torch.position,
        torch.aim,
        CARRIES,
      );
      if (grave)
        this.metered = Math.min(
          this.metered,
          grave.clearance(torch.position, torch.aim, CARRIES),
        );
    }
    const { y } = torch.aim,
      floor =
        y < -0.02
          ? (torch.position.y - model.position.y) / -y
          : y > 0.02
            ? ((world.ceiling ?? 40) - torch.position.y) / y
            : CARRIES;
    const reach = clamp(Math.min(this.metered, floor), 0.3, CARRIES);
    torch.range = damp(torch.range, reach + 1.2, 14, dt);
    torch.intensity = this.level * (view.gpu ? 17 * strong : 0);
    const { echo, flash } = this;
    echo.position
      .copy(torch.position)
      .addScaledVector(torch.aim, Math.max(0.2, reach * 0.82 - 0.5));
    echo.position.y = clamp(echo.position.y, 0.4, (world.ceiling ?? 9) - 0.4);
    echo.distance = 5 + reach * 0.7;
    echo.intensity =
      ((view.gpu ? 1.1 : 5.5) * this.level * Math.min(2, strong)) /
      (1 + reach * reach * 0.02);
    if (muzzle) flash.position.copy(muzzle);
    flash.intensity = shotAge < FLASH ? 12 : 0;
    this.dazzle(view.camera);
  }
  /** Seen from the front, the lens outshines everything around it. */
  dazzle(camera) {
    const { torch, model } = this,
      { lens } = model.userData.fittings;
    toward.subVectors(camera.position, torch.position);
    const facing = toward.normalize().dot(torch.aim);
    const glare = smoothstep(facing, 0.62, 1);
    lens.color
      .copy(BEAM)
      .multiplyScalar(
        this.level * (0.6 + 3 * Math.max(0, facing) + 34 * glare ** 2),
      );
  }
  dispose() {
    const { world } = this;
    world.torches = world.torches.filter((torch) => torch !== this.torch);
    world.pool?.remove(this.echo);
    world.pool?.remove(this.flash);
  }
}
