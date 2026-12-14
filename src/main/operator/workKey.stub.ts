/**
 * Operator stub of `../workKey` (1.0.57): the 1.0.55 shared work key is not in
 * the operator app any more. Format-1 packages open only in the studio.
 */
import { studioOnly } from "./studioOnly";

type Real = typeof import("../workKey");

export const WORK_KEY_ID: Real["WORK_KEY_ID"] = "" as Real["WORK_KEY_ID"];
export const workKey = studioOnly<Real["workKey"]>("workKey");
