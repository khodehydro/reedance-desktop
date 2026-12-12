/**
 * Story narration → 16 kHz mono 16-bit PCM for whisper (Studio 1.0.16).
 *
 * Decoding happens here, in Chromium, because it reads every format the
 * studio accepts (mp3, m4a/AAC, wav) and resamples with a proper filter;
 * whisper-cli alone cannot read m4a.
 */
export const WHISPER_SAMPLE_RATE = 16000;

export async function decodeForWhisper(bytes: ArrayBuffer): Promise<{ pcm: Int16Array; durationMs: number }> {
  return decodeMono(bytes, WHISPER_SAMPLE_RATE);
}

/** Any recording → mono 16-bit PCM at `sampleRate` (voices cut: 24 kHz, the Studio's speech MP3 rate). */
export async function decodeMono(bytes: ArrayBuffer, sampleRate: number): Promise<{ pcm: Int16Array; durationMs: number }> {
  const context = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await context.decodeAudioData(bytes.slice(0));
  } finally {
    void context.close();
  }
  const length = Math.max(1, Math.ceil(decoded.duration * sampleRate));
  const offline = new OfflineAudioContext(1, length, sampleRate);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  // Stereo → mono is the standard speaker down-mix ((L + R) / 2).
  source.connect(offline.destination);
  source.start();
  const rendered = await offline.startRendering();
  const samples = rendered.getChannelData(0);
  const pcm = new Int16Array(samples.length);
  for (let index = 0; index < samples.length; index += 1) {
    const value = Math.max(-1, Math.min(1, samples[index]));
    pcm[index] = value < 0 ? Math.round(value * 32768) : Math.round(value * 32767);
  }
  return { pcm, durationMs: Math.round(decoded.duration * 1000) };
}

/**
 * Song audio → 16 kHz stereo for the vocal isolation (1.0.36). A mono file
 * is up-mixed to two identical channels (the centre step then keeps it all).
 */
export async function decodeStereoForIsolation(bytes: ArrayBuffer): Promise<{ left: Float32Array; right: Float32Array; durationMs: number; stereo: boolean }> {
  const context = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await context.decodeAudioData(bytes.slice(0));
  } finally {
    void context.close();
  }
  const length = Math.max(1, Math.ceil(decoded.duration * WHISPER_SAMPLE_RATE));
  const offline = new OfflineAudioContext(2, length, WHISPER_SAMPLE_RATE);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const rendered = await offline.startRendering();
  return {
    left: rendered.getChannelData(0),
    right: rendered.getChannelData(1),
    durationMs: Math.round(decoded.duration * 1000),
    stereo: decoded.numberOfChannels >= 2,
  };
}

/** The vocal separator's native rate (Mel-Band RoFormer works at 44.1 kHz). */
export const SEPARATOR_SAMPLE_RATE = 44100;

/**
 * Song audio → interleaved 16-bit PCM at 44.1 kHz for the neural vocal
 * separator (1.0.37). Stereo stays stereo (the model uses both channels);
 * a mono file stays mono (stems-split up-mixes it itself).
 */
export async function decodeForSeparator(bytes: ArrayBuffer): Promise<{ pcm: Int16Array; channels: 1 | 2; durationMs: number }> {
  const context = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await context.decodeAudioData(bytes.slice(0));
  } finally {
    void context.close();
  }
  const channels: 1 | 2 = decoded.numberOfChannels >= 2 ? 2 : 1;
  const length = Math.max(1, Math.ceil(decoded.duration * SEPARATOR_SAMPLE_RATE));
  const offline = new OfflineAudioContext(channels, length, SEPARATOR_SAMPLE_RATE);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const rendered = await offline.startRendering();
  const planes = Array.from({ length: channels }, (_, index) => rendered.getChannelData(index));
  const frames = rendered.length;
  const pcm = new Int16Array(frames * channels);
  for (let frame = 0; frame < frames; frame += 1) {
    for (let channel = 0; channel < channels; channel += 1) {
      const value = Math.max(-1, Math.min(1, planes[channel][frame]));
      pcm[frame * channels + channel] = value < 0 ? Math.round(value * 32768) : Math.round(value * 32767);
    }
  }
  return { pcm, channels, durationMs: Math.round(decoded.duration * 1000) };
}
