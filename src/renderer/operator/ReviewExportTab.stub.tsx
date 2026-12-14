/** Operator stub of `../components/ReviewExportTab`: approval and the .rdpack are studio only (the operator has the hand-off tab). */
import { studioOnlyComponent } from "./studioOnly";

type Real = typeof import("../components/ReviewExportTab");

export const ReviewExportTab = studioOnlyComponent<Real["ReviewExportTab"]>();
