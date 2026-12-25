import * as T from "three/webgpu";
import {
  sampler,
  screenUV,
  texture,
  texture3D,
  uniform,
  vec2,
} from "three/tsl";
import { forget, last } from "./afloat.js";
import { haze, occlusion, settle, survey } from "./air.js";
import { bright, develop, diffuse, film, meter } from "./film.js";
import { rng } from "../logic.js";

const STILL_AIR = {
  color: new T.Color(0.004, 0.005, 0.006),
  density: 0.012,
  ground: 0,
  height: 1,
  grain: 0.6,
  reach: 30,
  beam: 0.055,
  moon: null,
};
export const LAMP_SLOTS = 10;

function quad(fragment, name) {
  const material = new T.NodeMaterial();
  material.name = name;
  material.depthTest = material.depthWrite = false;
  material.blending = T.NoBlending;
  material.fragmentNode = fragment;
  return new T.QuadMesh(material);
}
function plate(filter = T.LinearFilter) {
  return new T.RenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthBuffer: false,
    minFilter: filter,
    magFilter: filter,
  });
}
// Tileable value noise, shared by every fog. Generated once: 32 KB.
function noiseVolume() {
  const n = 32,
    data = new Uint8Array(n ** 3),
    random = rng(7741),
    seeds = [8, 16].map((cells) => ({
      cells,
      values: Float32Array.from({ length: cells ** 3 }, () => random()),
    }));
  const smooth = (t) => t * t * (3 - 2 * t);
  for (let i = 0; i < data.length; i++) {
    const at = [i % n, Math.floor(i / n) % n, Math.floor(i / n / n)];
    let sum = 0;
    for (const { cells, values } of seeds) {
      const cell = at.map((v) => Math.floor((v * cells) / n)),
        f = at.map((v, axis) => smooth((v * cells) / n - cell[axis]));
      let value = 0;
      for (let corner = 0; corner < 8; corner++) {
        const o = [corner & 1, (corner >> 1) & 1, corner >> 2];
        const [x, y, z] = o.map((v, axis) => (cell[axis] + v) % cells);
        value +=
          values[x + cells * (y + cells * z)] *
          o.reduce((k, v, axis) => k * (v ? f[axis] : 1 - f[axis]), 1);
      }
      sum += value * (cells === 8 ? 0.66 : 0.34);
    }
    data[i] = sum * 255;
  }
  const volume = new T.Data3DTexture(data, n, n, n);
  volume.format = T.RedFormat;
  volume.wrapS = volume.wrapT = volume.wrapR = T.RepeatWrapping;
  volume.minFilter = volume.magFilter = T.LinearFilter;
  volume.unpackAlignment = 1;
  volume.needsUpdate = true;
  return volume;
}
function blankShadow() {
  const depth = new T.DepthTexture(1, 1);
  depth.compareFunction = T.LessEqualCompare;
  return depth;
}

/**
 * The image pipeline of the body camera. Order: scene, view model, survey,
 * occlusion and air at half size, development, glare, light meter, film.
 */
export class Sensor {
  constructor(renderer, view) {
    this.renderer = renderer;
    this.view = view;
    this.size = new T.Vector2(1, 1);
    this.frame = 0;
    this.cut = true;
    this.noise = noiseVolume();
    // Two rows for the bare lamps, three for the torches of the teammates.
    this.lampData = new Float32Array(LAMP_SLOTS * 4 * 5);
    this.lampTexture = new T.DataTexture(
      this.lampData,
      LAMP_SLOTS,
      5,
      T.RGBAFormat,
      T.FloatType,
    );
    this.noShadow = blankShadow();
    const u = (value) => uniform(value);
    this.u = {
      lens: u(new T.Vector4()),
      eye: u(new T.Vector4()),
      axes: u(new T.Matrix4()),
      before: u(new T.Matrix4()),
      focal: u(new T.Vector2()),
      show: u(new T.Vector4()),
      motion: u(new T.Vector4()),
      scope: u(new T.Vector4()),
      sight: u(new T.Vector4()),
      grade: u(new T.Vector4()),
      stain: u(new T.Vector4()),
      rate: u(new T.Vector4()),
      frame: u(0),
      torchMatrix: u(new T.Matrix4()),
      torchAt: u(new T.Vector4()),
      torchDir: u(new T.Vector4()),
      torchColor: u(new T.Vector4()),
      moonMatrix: u(new T.Matrix4()),
      moonColor: u(new T.Vector4()),
      fogColor: u(new T.Vector4()),
      fogShape: u(new T.Vector4()),
      drift: u(new T.Vector4()),
    };
    this.projection = new T.Matrix4();
    this.previous = new T.Matrix4();
    this.lastAim = new T.Euler();
    this.build(0);
  }
  /** Sample count is part of every pipeline: only a quality change rebuilds. */
  build(samples) {
    this.release();
    this.samples = samples;
    this.scene = new T.RenderTarget(1, 1, {
      type: T.HalfFloatType,
      samples,
      depthTexture: new T.DepthTexture(1, 1, T.FloatType),
    });
    this.hands = new T.RenderTarget(1, 1, { type: T.HalfFloatType, samples });
    this.passes = [];
    const { u } = this,
      color = texture(this.scene.texture),
      depth = texture(this.scene.depthTexture),
      linear = sampler(color);
    const stage = (name, scale, fragment, filter) => {
      const target = plate(filter);
      const pass = { name, scale, target, mesh: quad(fragment, name) };
      this.passes.push(pass);
      this[name] = pass;
      return texture(target.texture);
    };
    const field = stage(
      "survey",
      2,
      survey(samples)(screenUV, depth, u.eye, u.focal),
      T.NearestFilter,
    );
    const soften = (name, source) => {
      const once = stage(
        name + "X",
        2,
        settle(screenUV, source, field, vec2(1, 0)),
      );
      return stage(name + "Y", 2, settle(screenUV, once, field, vec2(0, 1)));
    };
    const shade = soften(
      "shade",
      stage("occlusion", 2, occlusion(screenUV, field, u.focal, u.frame)),
    );
    this.torchMap = texture(this.noShadow);
    this.moonMap = texture(this.noShadow);
    const volume = texture3D(this.noise);
    const air = soften(
      "air",
      stage(
        "haze",
        2,
        haze(
          screenUV,
          field,
          this.torchMap,
          this.moonMap,
          volume,
          sampler(volume),
          texture(this.lampTexture),
          u.axes,
          u.focal,
          u.torchMatrix,
          u.torchAt,
          u.torchDir,
          u.torchColor,
          u.moonMatrix,
          u.moonColor,
          u.fogColor,
          u.fogShape,
          u.drift,
          u.frame,
        ),
      ),
    );
    const picture = stage(
      "picture",
      1,
      develop(samples)(
        screenUV,
        color,
        texture(this.hands.texture),
        depth,
        field,
        shade,
        air,
        linear,
        u.eye,
        u.axes,
        u.focal,
        u.show,
      ),
    );
    this.lastReading = plate(T.NearestFilter);
    // Measure both axes in destination texels when the first pass downsamples.
    const blur = (name, scale, source, reduction = 1) =>
      stage(
        name + "Y",
        scale,
        diffuse(
          screenUV,
          stage(
            name + "X",
            scale,
            diffuse(screenUV, source, linear, vec2(reduction, 0)),
          ),
          linear,
          vec2(0, 1),
        ),
      );
    const glow = blur(
      "glow",
      4,
      stage(
        "bright",
        4,
        bright(
          screenUV,
          picture,
          texture(this.lastReading.texture),
          linear,
          u.lens,
          u.grade,
        ),
      ),
    );
    const veil = blur("veil", 16, blur("bloom", 8, glow, 2), 2);
    const reading = stage(
      "meter",
      0,
      meter(
        screenUV,
        picture,
        texture(this.lastReading.texture),
        linear,
        u.rate,
      ),
      T.NearestFilter,
    );
    this.quad = quad(
      film(samples)(
        screenUV,
        picture,
        depth,
        glow,
        veil,
        reading,
        linear,
        u.lens,
        u.eye,
        u.axes,
        u.before,
        u.focal,
        u.motion,
        u.scope,
        u.sight,
        u.grade,
        u.stain,
      ),
      "film",
    );
    last.survey.value = this.survey.target.texture;
    last.air.value = this.airY.target.texture;
    this.cut = true;
    this.fit();
  }
  resize(w, h, samples = this.samples) {
    this.size.set(w, h);
    if (samples !== this.samples) this.build(samples);
    else this.fit();
  }
  fit() {
    const { x: w, y: h } = this.size;
    this.scene.setSize(w, h);
    this.hands.setSize(w, h);
    for (const { scale, target } of this.passes)
      if (scale) target.setSize(Math.ceil(w / scale), Math.ceil(h / scale));
    this.unshaded = false;
    this.cut = true;
  }
  /** Torch, moon and lamps as the fog sees them this frame. */
  light(air) {
    const { view: v, u } = this,
      lamp = v.flashlight,
      shadow = lamp.shadow;
    const torch = lamp.castShadow && shadow.map?.depthTexture;
    this.torchMap.value = torch || this.noShadow;
    const strength = torch ? (lamp.intensity / 27) * air.beam : 0;
    u.torchMatrix.value.copy(shadow.matrix);
    u.torchAt.value.set(...lamp.position.toArray(), lamp.distance || 30);
    const d = u.torchDir.value;
    d.set(
      lamp.target.position.x - lamp.position.x,
      lamp.target.position.y - lamp.position.y,
      lamp.target.position.z - lamp.position.z,
      0,
    ).normalize();
    d.w = Math.cos(lamp.angle);
    u.torchColor.value.set(
      lamp.color.r * strength,
      lamp.color.g * strength,
      lamp.color.b * strength,
      strength > 0.0005 ? 1 : 0,
    );
    const moon = air.moon,
      lit = moon?.shadow.map?.depthTexture;
    this.moonMap.value = lit || this.noShadow;
    if (lit) {
      u.moonMatrix.value.copy(moon.shadow.matrix);
      const k = moon.intensity * (air.shafts ?? 0.05);
      u.moonColor.value.set(
        moon.color.r * k,
        moon.color.g * k,
        moon.color.b * k,
        1,
      );
    } else u.moonColor.value.w = 0;
    u.fogColor.value.set(air.color.r, air.color.g, air.color.b, air.density);
    u.fogShape.value.set(air.ground ?? 0, air.height ?? 1, air.grain ?? 0.6, 0);
    last.reach.value = air.reach ?? 30;
    const t = v.run.time || 0,
      wind = air.wind ?? 0.012;
    u.drift.value.set(
      t * wind,
      t * wind * 0.21,
      t * wind * 0.63,
      air.reach ?? 30,
    );
    this.lampData.fill(0);
    let i = 0;
    for (const halo of air.halos || []) {
      if (i === LAMP_SLOTS) break;
      if (halo.strength <= 0.0004) continue;
      this.lampData.set(
        [halo.position.x, halo.position.y, halo.position.z, halo.radius],
        i * 4,
      );
      this.lampData.set(
        [
          halo.color.r * halo.strength,
          halo.color.g * halo.strength,
          halo.color.b * halo.strength,
          1,
        ],
        (LAMP_SLOTS + i++) * 4,
      );
    }
    (v.run.world?.torches || []).forEach((torch, column) => {
      const { position: p, aim, color, range, angle, intensity, haze } = torch,
        strength = (intensity / 27) * air.beam * haze;
      if (strength <= 0) return;
      const rows = [
        [p.x, p.y, p.z, range],
        [aim.x, aim.y, aim.z, Math.cos(angle)],
        [
          color.r * strength,
          color.g * strength,
          color.b * strength,
          torch.glare,
        ],
      ];
      rows.forEach((row, k) =>
        this.lampData.set(row, ((2 + k) * LAMP_SLOTS + column) * 4),
      );
    });
    this.lampTexture.needsUpdate = true;
  }
  optics(dt) {
    const { renderer: r, view: v, u } = this,
      f = v.film.uniforms,
      cam = v.camera,
      shake = v.run.settings.shake;
    this.frame = (this.frame + 1) % 64;
    u.frame.value = this.frame;
    u.lens.value.set(
      r.toneMappingExposure,
      f.time.value * 0.001,
      f.hurt.value,
      f.impact.value,
    );
    u.eye.value.set(cam.near, cam.far, 0, 0);
    u.axes.value.copy(cam.matrixWorld);
    const projection = cam.projectionMatrix.elements;
    u.focal.value.set(1 / projection[0], 1 / projection[5]);
    this.projection.multiplyMatrices(
      cam.projectionMatrix,
      cam.matrixWorldInverse,
    );
    if (this.cut) this.previous.copy(this.projection);
    u.before.value.copy(this.previous);
    this.previous.copy(this.projection);
    // A 1/50 s shutter whatever the display rate, and none when shake is off.
    const turn = this.cut ? 0 : wrap(cam.rotation.y - this.lastAim.y),
      nod = this.cut ? 0 : cam.rotation.x - this.lastAim.x;
    this.lastAim.copy(cam.rotation);
    const rate = shake && !f.scope.value ? 1 / Math.max(dt, 0.004) : 0;
    u.motion.value.set(
      shake ? T.MathUtils.clamp(0.0105 / Math.max(dt, 0.004), 0.2, 1.3) : 0,
      T.MathUtils.clamp(turn * rate * 0.009, -0.05, 0.05),
      T.MathUtils.clamp(nod * rate * 0.007, -0.03, 0.03),
      v.run.touch ? 0.8 : 1,
    );
    u.scope.value.set(
      f.scope.value,
      f.scopeOpen.value,
      f.scopeShift.value.x,
      -f.scopeShift.value.y,
    );
    u.sight.value.set(f.scopeGlow.value, f.loss.value, f.earth.value, 0);
    const grade = v.grade;
    u.grade.value.set(grade.key, grade.pull, grade.min, grade.max);
    u.rate.value.set(
      1 - Math.exp(-dt * 9),
      1 - Math.exp(-dt * 1.35),
      this.cut ? 1 : 0,
      0,
    );
    u.stain.value.copy(f.stain.value);
    u.show.value.x = v.viewPass.enabled ? 1 : 0;
    this.cut = false;
  }
  render() {
    const { renderer: r, view: v } = this;
    const now = performance.now(),
      dt = Math.min(0.05, Math.max(0.004, (now - (this.last ?? now)) / 1000));
    this.last = now;
    v.feedLights();
    r.setRenderTarget(this.scene);
    r.render(v.scene, v.camera);
    r.setRenderTarget(this.hands);
    if (v.viewPass.enabled) r.render(v.viewScene, v.viewCamera);
    else r.clear();
    this.optics(dt);
    this.light(v.run.world?.air ?? STILL_AIR);
    const shaded = v.ao.enabled;
    for (const pass of this.passes) {
      if (!shaded && (pass === this.shadeX || pass === this.shadeY)) continue;
      r.setRenderTarget(pass.target);
      if (!shaded && pass === this.occlusion) {
        // Phones and the low preset keep the binding and skip the search.
        if (!this.unshaded) this.blank();
        continue;
      }
      pass.mesh.render(r);
    }
    if (shaded) this.unshaded = false;
    r.copyTextureToTexture(this.meter.target.texture, this.lastReading.texture);
    r.setRenderTarget(null);
    this.quad.render(r);
  }
  blank() {
    const { renderer: r } = this,
      color = r.getClearColor(new T.Color()).clone(),
      alpha = r.getClearAlpha();
    r.setClearColor(0xffffff, 1);
    for (const pass of [this.occlusion, this.shadeX, this.shadeY]) {
      r.setRenderTarget(pass.target);
      r.clear();
    }
    r.setClearColor(color, alpha);
    this.unshaded = true;
  }
  release() {
    if (!this.passes) return;
    forget();
    for (const { mesh, target } of this.passes) {
      mesh.material.dispose();
      target.dispose();
    }
    this.lastReading.dispose();
    this.quad.material.dispose();
    this.scene.dispose();
    this.hands.dispose();
    this.unshaded = false;
  }
  dispose() {
    this.release();
    this.noise.dispose();
    this.lampTexture.dispose();
    this.noShadow.dispose();
  }
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
