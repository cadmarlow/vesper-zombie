import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// Every system receives the few commands it may give, by name. A name that is
// used and was never handed over only fails the day it is needed.
const read = (file) =>
  fs.readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");

/** The text between a brace and the one that closes it. */
function block(source, from) {
  const start = source.indexOf("{", from);
  let depth = 0;
  for (let i = start; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}" && !--depth) return source.slice(start + 1, i);
  }
  throw new Error("Unbalanced braces");
}
/** The names of an object literal, without those of the objects inside it. */
function names(literal) {
  let depth = 0,
    flat = "";
  for (const c of literal) {
    if ("{([".includes(c)) depth++;
    if (!depth) flat += c;
    if ("})]".includes(c)) depth--;
  }
  return new Set([...flat.matchAll(/(?:^|,)\s*(\w+)\s*:/g)].map((m) => m[1]));
}
const used = (source, owner = String.raw`\bcommands`) =>
  new Set(
    [...source.matchAll(RegExp(`${owner}\\.(\\w+)`, "g"))].map((m) => m[1]),
  );
/** What the constructor of a system takes, and what it keeps of that. */
function declared(source) {
  const list = (text) => (text?.match(/\w+/g) ?? []).filter(Boolean);
  return {
    taken: list(
      source.match(/constructor\(\s*(?:\{[^}]*\}|\w+),\s*\{([^}]*)\}/)?.[1],
    ),
    kept: list(source.match(/this\.commands = \{([^}]*)\}/)?.[1]),
  };
}
const missing = (wanted, given) => [...wanted].filter((n) => !given.has(n));

const game = read("game.js");

test("the game hands each system the commands it gives", () => {
  const systems = [...game.matchAll(/= new (\w+)\(context, \{/g)];
  assert.ok(systems.length >= 9, `${systems.length} systems`);
  for (const { 1: name, index } of systems) {
    const file = game.match(
      RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from "\\./([^"]+)"`),
    )[1];
    const source = read(file),
      given = names(block(game, index)),
      { taken, kept } = declared(source),
      uses = used(source, String.raw`this\.commands`),
      wanted = new Set([...taken, ...uses]);
    assert.deepEqual(missing(wanted, given), [], `${name} lacks`);
    if (kept.length)
      assert.deepEqual(missing(uses, new Set(kept)), [], `${name} drops`);
    // Nothing is handed over for a use that went away.
    assert.deepEqual(missing(given, wanted), [], `${name} ignores`);
  }
});

test("a session receives every command that its parts give", () => {
  const lifecycle = read("game/lifecycle.js"),
    given = names(block(lifecycle, lifecycle.indexOf("commands: {")));
  // Between the parts of a session, the session itself answers.
  const own = new Set(["ensurePlayer", "applyPlayerState"]);
  const parts = fs
    .readdirSync(new URL("../src/network/", import.meta.url))
    .map((file) => `network/${file}`);
  for (const file of ["multiplayer.js", ...parts])
    assert.deepEqual(
      missing(used(read(file)), given).filter((n) => !own.has(n)),
      [],
      `${file} lacks`,
    );
  // And the lifecycle can only pass on what the game gave it.
  const source = game.indexOf("new RunLifecycle(context, {");
  assert.deepEqual(
    missing(
      used(lifecycle, String.raw`this\.commands`),
      names(block(game, source)),
    ),
    [],
  );
});
