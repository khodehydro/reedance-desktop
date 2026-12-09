/**
 * Vocal isolation for the automatic song sync (Studio 1.0.36).
 *
 * Whisper is trained on speech; in a full mix the drums, bass and pads mask
 * the sung words and invite hallucinations in instrumental passages. Before
 * the song goes to whisper it is reduced to (mostly) the lead vocal with
 * three classic, model-free steps on a short-time Fourier transform:
 *
 *  1. Centre extraction. Lead vocals are mixed to the centre (equal and in
 *     phase in both channels); most instruments and the stereo reverb are
 *     not. Every time-frequency bin is weighted by the inter-channel
 *     coherence 2·Re(L·R̄)/(|L|²+|R|²) (Avendano & Jot), 1 for centre-panned.
 *  2. Harmonic/percussive separation (FitzGerald 2010). Median over time =
 *     sustained (voice, instruments), median over frequency = transients
 *     (drums). Drum hits are pushed down with a soft mask; a floor keeps the
 *     consonants of the voice audible.
 *  3. Vocal band. Below ~120 Hz (kick, bass) is removed, above ~5 kHz
 *     (cymbals, hi-hats) is gently lowered.
 *
 * It is not a neural separator — bass, keys and backing vocals in the centre
 * stay partly audible — but it is fast (a few seconds for a song), runs on
 * any computer, needs no download, and the result can be listened to in the
 * dialog. The isolated track is also what the pause detection reads, so line
 * ends follow the voice instead of the band.
 *
 * Pure TypeScript (no DOM, no Node): the renderer runs it, the tests too.
 */

export const ISOLATION_FFT = 1024;
export const ISOLATION_HOP = 256;
/** Median filter lengths: 17 frames ≈ 270 ms at 16 kHz, 17 bins ≈ 265 Hz. */
const TIME_MEDIAN = 17;
const FREQ_MEDIAN = 17;

export interface IsolationOptions {
  /** Weight of the centre extraction, 0 (off) … 1 (full). Default 1. */
  centre?: number;
  /** Weight of the drum suppression, 0 … 1. Default 1. */
  percussion?: number;
  /** Apply the vocal band weighting. Default true. */
  band?: boolean;
  /** Called with 0..100. */
  onProgress?: (percent: number) => void;
  /** Awaited every few hundred frames so the UI stays responsive. */
  yieldEvery?: () => Promise<void>;
}

export interface IsolationResult {
  /** Mono, same sample rate and length as the input, peak-normalised to 0.9. */
  vocals: Float32Array;
  /** Mean centre weight over the voiced bins (≈1 for a mono source: nothing to extract). */
  centreShare: number;
}

/* ------------------------------------------------------------------------ */
/* FFT                                                                      */
/* ------------------------------------------------------------------------ */

interface FftPlan {
  n: number;
  cos: Float64Array;
  sin: Float64Array;
  rev: Uint32Array;
}

function plan(n: number): FftPlan {
  if (n & (n - 1)) throw new Error("FFT size must be a power of two");
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let index = 0; index < n / 2; index += 1) {
    cos[index] = Math.cos((2 * Math.PI * index) / n);
    sin[index] = Math.sin((2 * Math.PI * index) / n);
  }
  const bits = Math.log2(n);
  const rev = new Uint32Array(n);
  for (let index = 0; index < n; index += 1) {
    let value = 0;
    for (let bit = 0; bit < bits; bit += 1) value |= ((index >> bit) & 1) << (bits - 1 - bit);
    rev[index] = value;
  }
  return { n, cos, sin, rev };
}

/** In-place iterative radix-2 FFT; `inverse` uses +i and does not scale. */
export function fft(re: Float64Array, im: Float64Array, fftPlan: FftPlan, inverse = false): void {
  const { n, cos, sin, rev } = fftPlan;
  for (let index = 0; index < n; index += 1) {
    const target = rev[index];
    if (target > index) {
      let swap = re[index];
      re[index] = re[target];
      re[target] = swap;
      swap = im[index];
      im[index] = im[target];
      im[target] = swap;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = n / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k += 1) {
        const wr = cos[k * step];
        const wi = sign * sin[k * step];
        const a = start + k;
        const b = a + half;
        const tr = re[b] * wr - im[b] * wi;
        const ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

export function fftPlan(n: number): FftPlan {
  return plan(n);
}

/* ------------------------------------------------------------------------ */
/* Helpers                                                                  */
/* ------------------------------------------------------------------------ */

function hann(n: number): Float64Array {
  const window = new Float64Array(n);
  for (let index = 0; index < n; index += 1) window[index] = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / n);
  return window;
}

/** Median of the first `count` values of `scratch` (partially sorts it). */
function medianOf(scratch: Float32Array, count: number): number {
  // Insertion sort: count ≤ 17, faster than a generic sort here.
  for (let i = 1; i < count; i += 1) {
    const value = scratch[i];
    let j = i - 1;
    while (j >= 0 && scratch[j] > value) {
      scratch[j + 1] = scratch[j];
      j -= 1;
    }
    scratch[j + 1] = value;
  }
  return scratch[count >> 1];
}

/** Gain of the vocal band at `hz`: 0 under 80 Hz, 1 from 200 Hz to 5 kHz, 0.45 at Nyquist. */
export function bandWeight(hz: number, nyquist: number): number {
  if (hz < 80) return 0;
  if (hz < 200) return 0.5 - 0.5 * Math.cos((Math.PI * (hz - 80)) / 120);
  if (hz <= 5000) return 1;
  const top = Math.max(5001, nyquist);
  const t = Math.min(1, (hz - 5000) / (top - 5000));
  return 1 - 0.55 * (0.5 - 0.5 * Math.cos(Math.PI * t));
}

/** 2·Re(L·R̄)/(|L|²+|R|²) mapped to a weight: 1 when centred, `floor` when wide or out of phase. */
export function centreWeight(lr: number, li: number, rr: number, ri: number, floor = 0.06): number {
  const power = lr * lr + li * li + rr * rr + ri * ri;
  if (power <= 1e-20) return 0;
  const coherence = (2 * (lr * rr + li * ri)) / power;
  const t = Math.max(0, Math.min(1, (coherence - 0.25) / 0.6));
  // Smoothstep: soft knee, no musical-noise edges.
  return floor + (1 - floor) * t * t * (3 - 2 * t);
}

/* ------------------------------------------------------------------------ */
/* Isolation                                                                */
/* ------------------------------------------------------------------------ */

export async function isolateVocals(
  left: Float32Array,
  right: Float32Array | null,
  sampleRate: number,
  options: IsolationOptions = {},
): Promise<IsolationResult> {
  const length = left.length;
  const second = right && right.length === length ? right : left;
  const n = ISOLATION_FFT;
  const hop = ISOLATION_HOP;
  const bins = n / 2 + 1;
  const centreAmount = Math.max(0, Math.min(1, options.centre ?? 1));
  const percussionAmount = Math.max(0, Math.min(1, options.percussion ?? 1));
  const useBand = options.band ?? true;
  const progress = options.onProgress ?? (() => undefined);
  const pause = options.yieldEvery ?? (async () => undefined);

  const frames = Math.max(1, Math.ceil((length + n) / hop));
  const window = hann(n);
  const fftp = plan(n);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  /** Frame start in samples; frames are centred (the signal is padded by n/2). */
  const frameStart = (frame: number): number => frame * hop - n / 2;

  const loadFrame = (frame: number): void => {
    // L in the real part, R in the imaginary part: one FFT gives both spectra.
    const start = frameStart(frame);
    for (let index = 0; index < n; index += 1) {
      const sample = start + index;
      const inside = sample >= 0 && sample < length;
      re[index] = inside ? left[sample] * window[index] : 0;
      im[index] = inside ? second[sample] * window[index] : 0;
    }
    fft(re, im, fftp);
  };

  /** Spectra of L and R at bin k from the packed transform. */
  const split = (k: number, out: Float64Array): void => {
    const mirror = (n - k) % n;
    const xr = re[k];
    const xi = im[k];
    const yr = re[mirror];
    const yi = -im[mirror];
    out[0] = (xr + yr) / 2; // L re
    out[1] = (xi + yi) / 2; // L im
    out[2] = (xi - yi) / 2; // R re
    out[3] = (yr - xr) / 2; // R im
  };

  const nyquist = sampleRate / 2;
  const band = new Float32Array(bins);
  for (let k = 0; k < bins; k += 1) band[k] = useBand ? bandWeight((k * sampleRate) / n, nyquist) : 1;

  // Pass 1: centre-weighted magnitude |M| of every bin (M = (L+R)/2).
  const magnitude = new Float32Array(frames * bins);
  const parts = new Float64Array(4);
  let centreSum = 0;
  let centreWeightSum = 0;
  for (let frame = 0; frame < frames; frame += 1) {
    loadFrame(frame);
    const row = frame * bins;
    for (let k = 0; k < bins; k += 1) {
      split(k, parts);
      const mr = (parts[0] + parts[2]) / 2;
      const mi = (parts[1] + parts[3]) / 2;
      const weight = 1 - centreAmount + centreAmount * centreWeight(parts[0], parts[1], parts[2], parts[3]);
      const mag = Math.hypot(mr, mi);
      magnitude[row + k] = mag * weight;
      if (band[k] > 0.5) {
        centreSum += weight * mag;
        centreWeightSum += mag;
      }
    }
    if (frame % 256 === 255) {
      progress(Math.round((frame / frames) * 40));
      await pause();
    }
  }

  // Pass 2: masks, inverse transform, overlap-add.
  const out = new Float64Array(length);
  const norm = new Float64Array(length);
  const scratch = new Float32Array(Math.max(TIME_MEDIAN, FREQ_MEDIAN));
  const halfT = TIME_MEDIAN >> 1;
  const halfF = FREQ_MEDIAN >> 1;
  const gain = new Float64Array(bins);
  const ore = new Float64Array(n);
  const oim = new Float64Array(n);
  for (let frame = 0; frame < frames; frame += 1) {
    loadFrame(frame);
    const row = frame * bins;
    for (let k = 0; k < bins; k += 1) {
      const mag = magnitude[row + k];
      if (band[k] === 0 || mag <= 1e-12) {
        gain[k] = 0;
        continue;
      }
      let count = 0;
      for (let t = Math.max(0, frame - halfT); t <= Math.min(frames - 1, frame + halfT); t += 1) scratch[count++] = magnitude[t * bins + k];
      const harmonic = medianOf(scratch, count);
      count = 0;
      for (let f = Math.max(0, k - halfF); f <= Math.min(bins - 1, k + halfF); f += 1) scratch[count++] = magnitude[row + f];
      const percussive = medianOf(scratch, count);
      // Soft Wiener mask; the 0.3 floor keeps consonants (they look percussive).
      const h2 = harmonic * harmonic;
      const p2 = percussive * percussive;
      const harmonicMask = h2 + p2 > 0 ? h2 / (h2 + p2) : 1;
      const drums = 1 - percussionAmount + percussionAmount * (0.3 + 0.7 * harmonicMask);
      // The centre weight is already inside |M|: recover it as |M|w / |M|.
      split(k, parts);
      const raw = Math.hypot((parts[0] + parts[2]) / 2, (parts[1] + parts[3]) / 2);
      const centre = raw > 1e-12 ? mag / raw : 0;
      gain[k] = centre * drums * band[k];
    }
    // Masked mid spectrum, Hermitian-symmetric, inverse FFT.
    for (let k = 0; k < bins; k += 1) {
      split(k, parts);
      const mr = ((parts[0] + parts[2]) / 2) * gain[k];
      const mi = ((parts[1] + parts[3]) / 2) * gain[k];
      ore[k] = mr;
      oim[k] = mi;
      if (k > 0 && k < n / 2) {
        ore[n - k] = mr;
        oim[n - k] = -mi;
      }
    }
    oim[0] = 0;
    oim[n / 2] = 0;
    fft(ore, oim, fftp, true);
    const start = frameStart(frame);
    for (let index = 0; index < n; index += 1) {
      const sample = start + index;
      if (sample < 0 || sample >= length) continue;
      out[sample] += (ore[index] / n) * window[index];
      norm[sample] += window[index] * window[index];
    }
    if (frame % 128 === 127) {
      progress(40 + Math.round((frame / frames) * 58));
      await pause();
    }
  }

  const vocals = new Float32Array(length);
  let peak = 0;
  for (let index = 0; index < length; index += 1) {
    const value = norm[index] > 1e-9 ? out[index] / norm[index] : 0;
    vocals[index] = value;
    peak = Math.max(peak, Math.abs(value));
  }
  if (peak > 1e-6) {
    const scale = 0.9 / peak;
    for (let index = 0; index < length; index += 1) vocals[index] *= scale;
  }
  progress(100);
  return { vocals, centreShare: centreWeightSum > 0 ? centreSum / centreWeightSum : 1 };
}

/** Float [-1, 1] → 16-bit PCM. */
export function toInt16(samples: Float32Array): Int16Array {
  const pcm = new Int16Array(samples.length);
  for (let index = 0; index < samples.length; index += 1) {
    const value = Math.max(-1, Math.min(1, samples[index]));
    pcm[index] = value < 0 ? Math.round(value * 32768) : Math.round(value * 32767);
  }
  return pcm;
}

/** 16-bit mono WAV (for the "listen to the isolated vocal" preview). */
export function wavFromPcm(pcm: Int16Array, sampleRate: number): Uint8Array {
  const bytes = new Uint8Array(44 + pcm.byteLength);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string): void => {
    for (let index = 0; index < value.length; index += 1) bytes[offset + index] = value.charCodeAt(index);
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + pcm.byteLength, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, pcm.byteLength, true);
  bytes.set(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength), 44);
  return bytes;
}
