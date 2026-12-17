/** Operator stub of `../keys`: the .rdpack key is not in the operator app. */
import { studioOnly } from "./studioOnly";

type Real = typeof import("../keys");

export const PACK_KEY_ID = "" as Real["PACK_KEY_ID"];
export const getPackKey = studioOnly<Real["getPackKey"]>("getPackKey");
export const getAesKey = studioOnly<Real["getAesKey"]>("getAesKey");
export const ensureStudioKeys = studioOnly<Real["ensureStudioKeys"]>("ensureStudioKeys");
export const listKeys: Real["listKeys"] = () => [];
