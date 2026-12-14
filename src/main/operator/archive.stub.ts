/** Operator stub of `../archive`: the operator has no pack archive. */
import { studioOnly } from "./studioOnly";

type Real = typeof import("../archive");

export { exportSummaries } from "../projects";
export const rescanArchive: Real["rescanArchive"] = () => ({ scanned: 0, present: 0, missing: [], orphans: [], warnings: [] });
export const stageExport = studioOnly<Real["stageExport"]>("stageExport");
