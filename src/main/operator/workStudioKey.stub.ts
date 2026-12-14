/**
 * Operator stub of `../workStudioKey` (1.0.57): the studio's work-package
 * secret never reaches the operator app; it holds only the public halves
 * (src/main/workStudioPublic.ts).
 */
import { studioOnly } from "./studioOnly";

type Real = typeof import("../workStudioKey");

export const STUDIO_WORK_BOX_SEED_HEX: Real["STUDIO_WORK_BOX_SEED_HEX"] = "" as Real["STUDIO_WORK_BOX_SEED_HEX"];
export const STUDIO_WORK_SIGN_SEED_HEX: Real["STUDIO_WORK_SIGN_SEED_HEX"] = "" as Real["STUDIO_WORK_SIGN_SEED_HEX"];
export const studioWorkSeeds = studioOnly<Real["studioWorkSeeds"]>("studioWorkSeeds");
