/** Operator stub of `../songPacks`: no archive, nothing to purge. */
type Real = typeof import("../songPacks");

export const purgePackManifests: Real["purgePackManifests"] = () => ({ removedFiles: [], removedDirs: [], clearedRows: 0 });
export const purgeSongManifests = purgePackManifests;
