/** Operator stub of `../publication`. */
import { studioOnly } from "./studioOnly";

type Real = typeof import("../publication");

export const publishExport = studioOnly<Real["publishExport"]>("publishExport");
export const publicationFor: Real["publicationFor"] = () => undefined;
export const publicKeyFor: Real["publicKeyFor"] = () => null;
