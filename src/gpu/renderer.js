import * as T from "three/webgpu";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { installSurfaces } from "./surfaces.js";
import { installLights } from "./lights.js";
import { Sensor } from "./sensor.js";

// This canvas only presents the GPU image. The persistent input surface owns
// pointer lock and all pointer listeners, including across renderer switches.
export async function createGPURenderer(view) {
  restBriefly();
  const canvas = document.createElement("canvas");
  canvas.id = "sensor-canvas";
  canvas.setAttribute("aria-hidden", "true");
  const renderer = new T.WebGPURenderer({
    canvas,
    powerPreference: "high-performance",
    alpha: true,
  });
  try {
    await renderer.init();
    if (!renderer.backend.isWebGPUBackend)
      throw new Error("No hardware WebGPU backend");
    // The reduced profile of older chips cannot read a shadow map the way
    // lights.js does: every surface would stay black, without any failure.
    if (renderer.backend.compatibilityMode)
      throw new Error("WebGPU in compatibility mode only");
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.toneMapping = T.NoToneMapping;
    renderer.setClearColor(0, 0);
    installSurfaces(renderer);
    installLights(renderer);
    const gpu = new GPUFrame(view, renderer);
    renderer.onDeviceLost = (info) => {
      if (!gpu.disposed)
        view.restoreWebGL(info.message || "WebGPU device lost");
    };
    view.canvas.after(canvas);
    return gpu;
  } catch (error) {
    renderer.dispose();
    throw error;
  }
}
/**
 * Three.js rests between the steps of a shader build, with `scheduler.yield`.
 * Without it (Safari) it waits for the next frame, twenty times per shader.
 */
function restBriefly() {
  const scheduler = (self.scheduler ??= {});
  if (scheduler.yield) return;
  const { port1, port2 } = new MessageChannel(),
    waiting = [];
  port1.onmessage = () => waiting.shift()();
  scheduler.yield = () =>
    new Promise((resolve) => {
      waiting.push(resolve);
      port2.postMessage(0);
    });
}
class GPUFrame {
  constructor(view, renderer) {
    this.view = view;
    this.renderer = renderer;
    // Three.js waits for each pipeline before it builds the next shader. Keep
    // them all aside instead: the driver compiles while the scripts go on.
    this.pipelines = [];
    const pipelines = renderer._pipelines,
      create = pipelines.getForRender.bind(pipelines);
    pipelines.getForRender = (object, promises = null) =>
      create(object, promises && this.pipelines);
    // Three r185 expands small unnormalized vertex attributes in-place
    // (notably GLTF skinIndex). In WebGL these would then be interpreted
    // as integer shader inputs. Restore the shared static buffers on exit.
    this.originals = new Map();
    const backend = renderer.backend;
    const upload = backend.createAttribute.bind(backend);
    backend.createAttribute = (attribute) => {
      const buffer = attribute.isInterleavedBufferAttribute
        ? attribute.data
        : attribute;
      const original = buffer.array;
      upload(attribute);
      if (original !== buffer.array && !this.originals.has(buffer))
        this.originals.set(buffer, original);
    };
    const gen = (this.gen = new T.PMREMGenerator(renderer));
    const studio = new RoomEnvironment();
    this.studio = gen.fromScene(studio, 0, 0.1, 100, { size: 128 });
    studio.dispose();
    this.sensor = new Sensor(renderer, view);
  }
  /** Radiance around the arrival point: what bare metal and wet stone mirror. */
  capture(scene, world) {
    const previous = scene.environment,
      intensity = scene.environmentIntensity;
    scene.environment = this.studio.texture;
    scene.environmentIntensity = 0.12;
    try {
      return this.gen.fromScene(scene, 0, 0.12, world.viewDistance || 56, {
        size: 128,
        position: world.probe ?? new T.Vector3(0, 1.58, 8.5),
      });
    } finally {
      scene.environment = previous;
      scene.environmentIntensity = intensity;
    }
  }
  /**
   * Pipelines depend on the target's format and sample count. Compile against
   * the real one, or the first frame would build everything a second time.
   */
  async compile(object, camera, scene = null) {
    const { renderer, sensor, view, pipelines } = this,
      previous = renderer.getRenderTarget();
    renderer.setRenderTarget(
      camera === view.viewCamera ? sensor.hands : sensor.scene,
    );
    const done = renderer.compileAsync(object, camera, scene);
    renderer.setRenderTarget(previous);
    await done;
    await Promise.all(pipelines.splice(0));
  }
  resize(w, h, samples) {
    this.sensor.resize(w, h, samples);
  }
  render() {
    this.renderer.info.reset();
    this.sensor.render();
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.renderer.domElement.remove();
    this.sensor.dispose();
    this.studio.dispose();
    this.gen.dispose();
    this.renderer.dispose();
    for (const [attribute, original] of this.originals)
      attribute.array = original;
    this.originals.clear();
  }
}
