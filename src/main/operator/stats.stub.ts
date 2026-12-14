/** Operator stub of `../stats`: statistics are about published packs, so studio only. */
import { studioOnly } from "./studioOnly";

type Real = typeof import("../stats");

export const computeStats = studioOnly<Real["computeStats"]>("computeStats");
export const statsToCsv = studioOnly<Real["statsToCsv"]>("statsToCsv");
export const statsJson = studioOnly<Real["statsJson"]>("statsJson");
export const fileExists = studioOnly<Real["fileExists"]>("fileExists");
export const exportRowById = studioOnly<Real["exportRowById"]>("exportRowById");
