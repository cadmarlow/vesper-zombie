import * as T from "three/webgpu";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { installSurfaces } from "./surfaces.js";
import { Sensor } from "./sensor.js";

// This canvas only presents the GPU image. The persistent input surface owns
// pointer lock and all pointer listeners, including across renderer switches.
export async function createWardRenderer(view) {
  const canvas = document.createElement("canvas");
  canvas.id = "ward-gpu";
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
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.toneMapping = T.NoToneMapping;
    renderer.setClearColor(0, 0);
    installSurfaces(renderer);
    const gpu = new WardRenderer(view, renderer);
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
class WardRenderer {
  constructor(view, renderer) {
    this.view = view;
    this.renderer = renderer;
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
  capture(scene) {
    const previous = scene.environment;
    scene.environment = this.studio.texture;
    try {
      return this.gen.fromScene(scene, 0, 0.12, 56, {
        size: 128,
        position: new T.Vector3(0, 1.58, 8.5),
      });
    } finally {
      scene.environment = previous;
    }
  }
  resize(w, h) {
    this.sensor.resize(w, h);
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
