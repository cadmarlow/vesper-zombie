// Names that a module uses and nothing declares. Neither the parser nor the
// bundler minds them: they only throw once the line runs.

const GLOBALS = new Set(
  `undefined NaN Infinity globalThis Object Array Map Set WeakMap WeakSet WeakRef
   Promise Proxy Reflect Symbol String Number Boolean BigInt Function Date Math
   JSON RegExp Error TypeError RangeError AggregateError Intl Atomics
   ArrayBuffer SharedArrayBuffer DataView Int8Array Uint8Array
   Uint8ClampedArray Int16Array Uint16Array Int32Array Uint32Array Float32Array
   Float64Array parseInt parseFloat isNaN isFinite encodeURIComponent
   decodeURIComponent atob structuredClone queueMicrotask console setTimeout
   clearTimeout setInterval clearInterval performance fetch URL URLSearchParams
   Headers Request Response Blob FormData TextEncoder TextDecoder
   AbortController AbortSignal Event EventTarget CustomEvent WebSocket Worker
   crypto process Buffer arguments
   window document navigator location history screen localStorage sessionStorage
   caches self requestAnimationFrame cancelAnimationFrame matchMedia
   getComputedStyle addEventListener removeEventListener dispatchEvent
   innerWidth innerHeight devicePixelRatio visualViewport Image ImageData
   ImageBitmap createImageBitmap OffscreenCanvas Audio AudioContext
   AudioWorkletNode OfflineAudioContext HTMLElement HTMLCanvasElement
   KeyboardEvent PointerEvent MouseEvent TouchEvent MessageChannel
   MutationObserver ResizeObserver IntersectionObserver GPUTextureUsage
   GPUBufferUsage GPUShaderStage GPUMapMode ServiceWorkerRegistration
   DOMException DecompressionStream __APP_VERSION__ __BUILD_ID__`.split(/\s+/),
);

const FUNCTIONS = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
  "ObjectMethod",
  "ClassMethod",
  "ClassPrivateMethod",
]);
const BLOCKS = new Set([
  "BlockStatement",
  "StaticBlock",
  "ForStatement",
  "ForInStatement",
  "ForOfStatement",
  "SwitchStatement",
  "CatchClause",
  "ClassExpression",
]);
const SKIPPED = new Set([
  "loc",
  "comments",
  "leadingComments",
  "trailingComments",
  "innerComments",
  "tokens",
  "label",
  "meta",
]);

function names(pattern, add) {
  if (!pattern) return;
  if (pattern.type === "Identifier") add(pattern.name);
  else if (pattern.type === "ObjectPattern")
    for (const p of pattern.properties) names(p.argument || p.value, add);
  else if (pattern.type === "ArrayPattern")
    for (const p of pattern.elements) names(p, add);
  else if (pattern.type === "AssignmentPattern") names(pattern.left, add);
  else if (pattern.type === "RestElement") names(pattern.argument, add);
}

/** [name, line] of every use that no scope around it explains. */
export function undeclared(program, known = []) {
  const uses = [],
    allowed = new Set(known);
  const open = (up, whole) => ({ up, whole, names: new Set() });
  const add = (scope) => (name) => scope.names.add(name);
  const enclosing = (scope) => (scope.whole ? scope : enclosing(scope.up));

  function scan(node, scope) {
    if (Array.isArray(node)) {
      for (const child of node) scan(child, scope);
      return;
    }
    if (typeof node?.type !== "string") return;
    const { type } = node;
    if (type === "Identifier") {
      uses.push([node.name, scope, node.loc.start.line]);
      return;
    }
    if (type === "ImportDeclaration") {
      for (const { local } of node.specifiers) scope.names.add(local.name);
      return;
    }
    if (type === "ExportNamedDeclaration" && node.source) return;
    if (type === "ExportSpecifier") return scan(node.local, scope);
    if (type === "FunctionDeclaration" || type === "ClassDeclaration")
      if (node.id) scope.names.add(node.id.name);
    if (type === "VariableDeclaration")
      for (const { id } of node.declarations)
        names(id, add(node.kind === "var" ? enclosing(scope) : scope));
    let inside = scope;
    if (FUNCTIONS.has(type)) {
      inside = open(scope, true);
      if (type === "FunctionExpression" && node.id)
        inside.names.add(node.id.name);
      for (const p of node.params) names(p, add(inside));
    } else if (BLOCKS.has(type)) {
      inside = open(scope, false);
      if (type === "CatchClause") names(node.param, add(inside));
      if (type === "ClassExpression" && node.id) inside.names.add(node.id.name);
    }
    for (const [key, child] of Object.entries(node)) {
      if (SKIPPED.has(key)) continue;
      if ((key === "property" || key === "key") && !node.computed) continue;
      scan(child, inside);
    }
  }
  const top = open(null, true);
  scan(program, top);
  return uses
    .filter(([name, scope]) => {
      if (GLOBALS.has(name) || allowed.has(name)) return false;
      for (let s = scope; s; s = s.up) if (s.names.has(name)) return false;
      return true;
    })
    .map(([name, , line]) => [name, line]);
}
