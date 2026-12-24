import abbey from "./abbey.js";
import annex from "./annex.js";
import machines from "./machines.js";
import ward from "./ward.js";
import yard from "./yard.js";

/** Props a map can place, with their bounds; several files make one kit. */
export const KITS = {
  ward: { files: ["ward", "annex"], props: { ...annex, ...ward } },
  abbey: {
    files: ["abbey", "yard", "machines"],
    props: { ...machines, ...yard, ...abbey },
  },
};
