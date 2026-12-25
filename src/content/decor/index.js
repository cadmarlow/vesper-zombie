import abbey from "./abbey.js";
import annex from "./annex.js";
import machines from "./machines.js";
import remains from "./remains.js";
import shapes from "./shapes.js";
import ward from "./ward.js";
import yard from "./yard.js";

const BOUNDS = { abbey, annex, machines, remains, ward, yard };

/** Bounds of the props of a file, with the shapes measured in shapes.js. */
const measured = (file) =>
  Object.fromEntries(
    Object.entries(BOUNDS[file]).map(([name, bounds]) => [
      name,
      { ...bounds, ...shapes[file]?.[name] },
    ]),
  );
/** Several files make one kit: the first one that has a prop provides it. */
const kit = (...files) => ({
  files,
  props: Object.assign({}, ...files.map(measured).reverse()),
});

/** Props a map can place, with what they occupy. */
export const KITS = {
  ward: kit("ward", "annex"),
  abbey: kit("abbey", "yard", "remains", "machines"),
};
