/** Operator stub of `../crypto/appkey`: no key material in the operator app. */
import { studioOnly } from "./studioOnly";

type Real = typeof import("../crypto/appkey");

export const PACK_KEY_ID: Real["PACK_KEY_ID"] = "" as Real["PACK_KEY_ID"];
export const EMBEDDED_PACK_KEY_HEX: Real["EMBEDDED_PACK_KEY_HEX"] = "" as Real["EMBEDDED_PACK_KEY_HEX"];
export const embeddedPackKey = studioOnly<Real["embeddedPackKey"]>("embeddedPackKey");
