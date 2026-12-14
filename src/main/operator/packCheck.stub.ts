/** Operator stub of `../packCheck`. */
import { studioOnly } from "./studioOnly";

type Real = typeof import("../packCheck");

export {
  classifyPackName,
  isSimplePackName,
  MAX_CONTENT_VERSION,
  normalizeHostFileName,
  PACK_NAME_RE,
  packageUrlName,
  parsePackName,
  SIMPLE_PACK_NAME_RE,
} from "../../shared/packNames";
export const REETALK_ID_RE: Real["REETALK_ID_RE"] = /^$/;
export const inspectPack = studioOnly<Real["inspectPack"]>("inspectPack");
export const decideUpdate = studioOnly<Real["decideUpdate"]>("decideUpdate");
export const checkAgainstCatalog = studioOnly<Real["checkAgainstCatalog"]>("checkAgainstCatalog");
