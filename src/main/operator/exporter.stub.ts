/** Operator stub of `../exporter`: the operator never builds a .rdpack (it hands a .rdwork to the studio). */
import { studioOnly } from "./studioOnly";

type Real = typeof import("../exporter");

export const runQuickExport = studioOnly<Real["runQuickExport"]>("runQuickExport");
export const songArchiveDir = studioOnly<Real["songArchiveDir"]>("songArchiveDir");
export const runExport = studioOnly<Real["runExport"]>("runExport");
export const verifyArtifacts = studioOnly<Real["verifyArtifacts"]>("verifyArtifacts");
export const verifyExport = studioOnly<Real["verifyExport"]>("verifyExport");
export const verifyExportReport = studioOnly<Real["verifyExportReport"]>("verifyExportReport");
export const exportMediaInfo = studioOnly<Real["exportMediaInfo"]>("exportMediaInfo");
export const resolvePackVersion = studioOnly<Real["resolvePackVersion"]>("resolvePackVersion");
export const packVersionInfo = studioOnly<Real["packVersionInfo"]>("packVersionInfo");
export const projectPackVersionInfo = studioOnly<Real["projectPackVersionInfo"]>("projectPackVersionInfo");
