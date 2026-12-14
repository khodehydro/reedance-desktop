/** Operator stub of `../components/ReelsTab` (reels are only in the studio). */
import { studioOnlyComponent } from "./studioOnly";

type Real = typeof import("../components/ReelsTab");

export const ReelsTab = studioOnlyComponent<Real["ReelsTab"]>();
export const Range = studioOnlyComponent<Real["Range"]>();
export const Segmented = studioOnlyComponent<Real["Segmented"]>();
export const ColorField = studioOnlyComponent<Real["ColorField"]>();
export const Group = studioOnlyComponent<Real["Group"]>();
