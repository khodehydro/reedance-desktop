/** Operator stub of `../ffmpeg` (ffmpeg only serves ReeView and is not shipped with the operator app). */
import { studioOnly } from "./studioOnly";

type Real = typeof import("../ffmpeg");

export const ffmpegBinary: Real["ffmpegBinary"] = () => null;
export const inspectMedia = studioOnly<Real["inspectMedia"]>("inspectMedia");
export const runFfmpeg = studioOnly<Real["runFfmpeg"]>("runFfmpeg");
export const readAudioLoudness = studioOnly<Real["readAudioLoudness"]>("readAudioLoudness");
export class FfmpegCancelled extends Error {
  constructor() {
    super("cancelled");
    this.name = "FfmpegCancelled";
  }
}
