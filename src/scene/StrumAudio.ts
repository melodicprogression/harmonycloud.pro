import { chords } from "@/lib/content";

const STRUM_GAP_SECONDS = 0.75;
const UNLOCK_EVENTS = ["click", "keydown"] as const;

/** Rhodes-style pickup: the FM bite and the inharmonic tine decay before the rounded fundamental. */
function playRhodes(context: BaseAudioContext, output: AudioNode, midi: number, velocity: number, position: number, at: number) {
  const hz = 440 * 2 ** ((midi - 69) / 12);
  const level = 0.05 + 0.105 * velocity;
  const end = at + 4.6;
  const body = new OscillatorNode(context, { frequency: hz });
  const mod = new OscillatorNode(context, { frequency: hz * 1.002 });
  const bite = new GainNode(context);
  bite.gain.setValueAtTime(hz * (0.24 + velocity ** 2 * 0.85), at);
  bite.gain.exponentialRampToValueAtTime(hz * 0.13, at + 0.72);
  mod.connect(bite).connect(body.frequency);

  // A slightly stretched octave sustains under the much shorter hammer attack.
  const octave = new OscillatorNode(context, { frequency: hz * 2.003 });
  const warmth = new GainNode(context);
  warmth.gain.setValueAtTime(0.27, at);
  warmth.gain.exponentialRampToValueAtTime(0.06, at + 1.6);
  const tine = new OscillatorNode(context, { frequency: hz * 5.41 });
  const bell = new GainNode(context);
  bell.gain.setValueAtTime(0.028 + 0.16 * velocity ** 2, at);
  bell.gain.exponentialRampToValueAtTime(0.0001, at + 0.8);
  const amp = new GainNode(context);
  amp.gain.setValueAtTime(0, at);
  amp.gain.linearRampToValueAtTime(level, at + 0.012 - 0.008 * velocity);
  amp.gain.exponentialRampToValueAtTime(level * 0.64, at + 0.33);
  amp.gain.exponentialRampToValueAtTime(level * 0.2, at + 1.55);
  amp.gain.exponentialRampToValueAtTime(0.0001, end);
  const pedal = new GainNode(context);
  body.connect(amp);
  octave.connect(warmth).connect(amp);
  tine.connect(bell).connect(amp);
  amp.connect(pedal).connect(new StereoPannerNode(context, { pan: (position - 0.5) * 0.7 })).connect(output);
  const oscillators = [body, mod, octave, tine];
  for (const osc of oscillators) {
    osc.start(at);
    osc.stop(end);
  }
  return (now: number) => {
    if (now >= end) return;
    pedal.gain.setTargetAtTime(0, now, 0.024);
    for (const osc of oscillators) osc.stop(Math.min(end, now + 0.14));
  };
}

/** One stereo plate per audio context. Leave the first 24 ms dry and let the highs decay first. */
function createPlate(context: BaseAudioContext) {
  const rate = context.sampleRate;
  const impulse = context.createBuffer(2, Math.ceil(rate * 2.8), rate);
  const start = Math.round(rate * 0.024);
  const decay = Math.exp(-6.91 / (rate * 2.6));
  const damping = 1 - Math.exp(-2 * Math.PI * 3000 / rate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    let low = 0;
    let gain = 1;
    for (let i = start; i < data.length; i++) {
      const noise = Math.random() * 2 - 1;
      low += damping * (noise - low);
      const attack = Math.min(1, (i - start) / (rate * 0.035));
      data[i] = (low + (noise - low) * gain * gain) * gain * attack;
      gain *= decay;
    }
  }
  return new ConvolverNode(context, { buffer: impulse });
}

function createOutput(context: BaseAudioContext) {
  const output = new GainNode(context, { gain: 0.85 });
  const pan = new StereoPannerNode(context);
  const tremolo = new OscillatorNode(context, { frequency: 3.2 });
  tremolo.connect(new GainNode(context, { gain: 0.14 })).connect(pan.pan);
  tremolo.start();
  const limiter = new DynamicsCompressorNode(context, { threshold: -12, knee: 6, ratio: 8, attack: 0.004, release: 0.24 });
  output.connect(pan).connect(limiter);
  // Keep the bass out of the long tail, so the next chord still has a clear root.
  const send = new BiquadFilterNode(context, { type: "highpass", frequency: 175, Q: -3 });
  pan.connect(send).connect(createPlate(context)).connect(new GainNode(context, { gain: 0.7 })).connect(limiter);
  limiter.connect(context.destination);
  return output;
}

export class StrumAudio {
  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  private readonly damp: Array<(now: number) => void> = [];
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

  /** Each staff line plays one voice. Reversing direction or pausing advances the harmony. */
  pluck(string: number, position: number, velocity: number, direction: number) {
    const { context, output } = this;
    if (!context || !output || context.state !== "running") return;
    const now = context.currentTime;
    if (direction !== this.direction || now - this.lastPluck > STRUM_GAP_SECONDS) {
      this.chord = (this.chord + 1) % chords.length;
      // Lift the pedal on chord changes, even after a partial sweep.
      this.damp.forEach((release) => release(now));
      this.damp.length = 0;
    }
    this.direction = direction;
    this.lastPluck = now;
    this.damp[string]?.(now);
    this.damp[string] = playRhodes(context, output, chords[this.chord].notes[string], velocity, position, now);
  }

  private readonly unlock = () => {
    if (!this.context) {
      this.context = new AudioContext();
      this.output = createOutput(this.context);
    }
    if (this.context.state !== "running") void this.context.resume();
  };
}
