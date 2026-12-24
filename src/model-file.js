/**
 * Reads a model with `loader`. The build gzips these files (vite.config.js),
 * because a static host sends them as they are; in development they come bare.
 */
export async function loadModel(loader, url, timeout = 60000) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
  let bytes = await response.arrayBuffer();
  const [first, second] = new Uint8Array(bytes, 0, 2);
  if (first === 0x1f && second === 0x8b)
    bytes = await new Response(
      new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
    ).arrayBuffer();
  return loader.parseAsync(bytes, url.slice(0, url.lastIndexOf("/") + 1));
}
