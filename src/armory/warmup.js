// A model costs most on its first picture: the browser decodes and copies its
// maps, and each of its materials asks for a shader. In a fight that is a
// freeze of 50 to 600 ms. The same work is done here on a model still out of
// sight, a little in every frame.

// What the work may take of a frame before it waits for the next (ms).
const BUDGET = 5;
// A model can be drawn without all this: nobody waits longer than that (ms).
const PATIENCE = 4000;

let coming = null,
  begun = 0;
/** The next frame. A hidden page draws none, and has nothing to keep smooth. */
const frame = () =>
  (coming ??= new Promise((done) => {
    const begin = () => {
      coming = null;
      begun = performance.now();
      done();
    };
    if (document.hidden) setTimeout(begin);
    else requestAnimationFrame(begin);
  }));

/** Goes on at once while this frame has time left. */
async function breathe() {
  if (performance.now() - begun > BUDGET) await frame();
}

/** WebKit gets bitmaps right from version 17 on, says three's GLTFLoader. */
function trustsBitmaps() {
  const { userAgent } = navigator;
  if (!/^((?!chrome|android).)*safari/i.test(userAgent)) return true;
  return Number(userAgent.match(/Version\/(\d+)/)?.[1]) >= 17;
}

async function decode({ userData: { file } }) {
  if (!file || !trustsBitmaps()) return null;
  return createImageBitmap(file, {
    premultiplyAlpha: "none",
    colorSpaceConversion: "none",
  }).catch(() => null);
}

// The renderer that already has a map.
const holders = new WeakMap();
/**
 * Puts maps on the graphics card. The browser decodes an <img> during that
 * copy, 30 to 70 ms for 2048 pixels; a bitmap of the same file is ready by
 * then. The <img> stays in the texture for a renderer that takes over.
 */
async function upload(maps, renderer) {
  const fresh = maps.filter((map) => holders.get(map) !== renderer),
    bitmaps = await Promise.all(fresh.map(decode));
  for (const [i, map] of fresh.entries()) {
    await breathe();
    const { image } = map;
    if (bitmaps[i]) map.image = bitmaps[i];
    renderer.initTexture(map);
    map.image = image;
    bitmaps[i]?.close();
    holders.set(map, renderer);
  }
}

/** The maps of a material: three's own, and those our shaders add. */
function mapsOf(material) {
  const added = Object.values(material.userData.armory?.uniforms ?? {});
  return [
    ...Object.values(material),
    ...added.map(({ value }) => value),
  ].filter((value) => value?.isTexture && !value.isRenderTargetTexture);
}

async function prepare(model, view, camera, scene) {
  const wearers = new Map(),
    shaders = [];
  model.traverse((o) => o.material && wearers.set(o.material, o));
  const materials = [...wearers.keys()].flat();
  await upload([...new Set(materials.flatMap(mapsOf))], view.renderer);
  for (const o of wearers.values()) {
    await breathe();
    // What is hidden or outside the picture would be passed over.
    const { visible, frustumCulled } = o;
    Object.assign(o, { visible: true, frustumCulled: false });
    const shader = view.compile(o, camera, scene);
    Object.assign(o, { visible, frustumCulled });
    shaders.push(shader);
    // Most are known already; the others are made while the next ones start.
    await Promise.race([shader, frame()]);
  }
  await Promise.all(shaders);
}

let queue = Promise.resolve();
/** Readies what is still hidden for its first picture in a scene. */
export function warm(model, view, camera, scene) {
  // One model at a time: two would take their share of the same frame.
  return (queue = queue.then(() =>
    Promise.race([
      // What fails here fails again, and is reported, when it is drawn.
      prepare(model, view, camera, scene).catch(() => {}),
      new Promise((done) => setTimeout(done, PATIENCE)),
    ]),
  ));
}
