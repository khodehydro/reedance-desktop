/** Operator stub of `../components/ReeTalkEditors` (ReeTalk is only in the studio). */
import { studioOnlyComponent } from "./studioOnly";

type Real = typeof import("../components/ReeTalkEditors");

export type { UpdateReeTalk } from "../components/ReeTalkEditors";
export const ReeTalkDialogueTab = studioOnlyComponent<Real["ReeTalkDialogueTab"]>();
export const ReeTalkLearningTab = studioOnlyComponent<Real["ReeTalkLearningTab"]>();
