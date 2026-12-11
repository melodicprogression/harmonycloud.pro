import { chords } from "@/lib/content";

const RING_SECONDS = 2; // time for a pluck to decay by 60 dB
const STRUM_GAP_SECONDS = 0.6; // a pause this long, or a reversed sweep, moves on to the next chord
// Browsers start audio only after a user gesture; hovering does not count.
const UNLOCK_EVENTS = ["click", "keydown"] as const;

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

/** Karplus-Strong pluck of a MIDI note, plus the playback rate that tunes its integer delay line exactly. */
export function pluckSamples(midi: number, sampleRate: number) {
  const frequency = 440 * 2 ** ((midi - 69) / 12);
  const period = Math.round(sampleRate / frequency - 0.5); // the two-point average adds half a sample of delay
  const samples = new Float32Array(Math.round(sampleRate * RING_SECONDS));
  let smoothed = 0;
  let mean = 0;
  for (let i = 0; i <= period; i++) {
    smoothed += (Math.random() * 2 - 1 - smoothed) * 0.5;
    samples[i] = smoothed;
    mean += smoothed / (period + 1);
  }
  let peak = 0;
  for (let i = 0; i <= period; i++) {
    samples[i] -= mean;
    peak = Math.max(peak, Math.abs(samples[i]));
  }
  for (let i = 0; i <= period; i++) samples[i] /= peak;
  const loss = 0.5 * 10 ** ((-3 * (period + 0.5)) / (sampleRate * RING_SECONDS));
  for (let i = period + 1; i < samples.length; i++) samples[i] = loss * (samples[i - period] + samples[i - period - 1]);
  return { samples, playbackRate: (frequency * (period + 0.5)) / sampleRate };
}

/** Two seconds of decaying stereo noise, used as a reverb impulse response. */
function impulseResponse(context: BaseAudioContext) {
  const length = Math.round(context.sampleRate * 2);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 4;
  }
  return buffer;
}

/** Plucked-string audio that strums the ticker chords; sound starts after the visitor's first click or key press. */
export class StrumAudio {
  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  private readonly tones = new Map<number, { buffer: AudioBuffer; playbackRate: number }>();
  private readonly voices: (Voice | undefined)[] = [];
  private chord = -1;
  private direction = 0;
  private lastPluck = -Infinity;

  constructor() {
    for (const type of UNLOCK_EVENTS) window.addEventListener(type, this.unlock, { capture: true, passive: true });
  }

  dispose() {
    for (const type of UNLOCK_EVENTS) window.removeEventListener(type, this.unlock, { capture: true });
    void this.context?.close();
  }

  /** Plucks a string (0 = bottom staff line); a pause or a reversed sweep moves on to the next chord. */
  pluck(string: number, position: number, velocity: number, direction: number) {
    const { context, output } = this;
    if (!context || !output || context.state !== "running") return;
    const now = context.currentTime;
    if (direction !== this.direction || now - this.lastPluck > STRUM_GAP_SECONDS) {
      this.chord = (this.chord + 1) % chords.length;
    }
    this.direction = direction;
    this.lastPluck = now;

    const { buffer, playbackRate } = this.tone(context, chords[this.chord].notes[string]);
    const source = new AudioBufferSourceNode(context, { buffer, playbackRate });
    const gain = new GainNode(context, { gain: 0.08 + 0.22 * velocity });
    source.connect(gain).connect(new StereoPannerNode(context, { pan: (position * 2 - 1) * 0.6 })).connect(output);
    source.start(now);

    // Each string sounds one note at a time, so a new pluck damps the previous one.
    const previous = this.voices[string];
    if (previous) {
      previous.gain.gain.setTargetAtTime(0, now, 0.015);
      previous.source.stop(now + 0.1);
    }
    this.voices[string] = { source, gain };
  }

  private tone(context: AudioContext, midi: number) {
    let tone = this.tones.get(midi);
    if (!tone) {
      const { samples, playbackRate } = pluckSamples(midi, context.sampleRate);
      const buffer = context.createBuffer(1, samples.length, context.sampleRate);
      buffer.copyToChannel(samples, 0);
      tone = { buffer, playbackRate };
      this.tones.set(midi, tone);
    }
    return tone;
  }

  private readonly unlock = () => {
    if (!this.context) {
      const context = new AudioContext();
      const output = new GainNode(context, { gain: 0.7 });
      const limiter = new DynamicsCompressorNode(context, { threshold: -12, knee: 6, ratio: 12, attack: 0.003, release: 0.25 });
      const reverb = new ConvolverNode(context, { buffer: impulseResponse(context) });
      output.connect(limiter);
      output.connect(reverb).connect(new GainNode(context, { gain: 0.3 })).connect(limiter);
      limiter.connect(context.destination);
      this.context = context;
      this.output = output;
    }
    if (this.context.state !== "running") void this.context.resume();
  };
}
