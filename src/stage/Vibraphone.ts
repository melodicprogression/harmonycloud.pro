const midiToHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** A small vibraphone: tuned bars, a slow motor, and a room. */
export class Vibraphone {
  private readonly context = new AudioContext();
  private readonly bars = new GainNode(this.context, { gain: 0.8 });
  private readonly bass = new GainNode(this.context, { gain: 0.8 });
  private release: ((at: number) => void) | undefined;

  constructor() {
    const { context } = this;
    const limiter = new DynamicsCompressorNode(context, { threshold: -14, knee: 8, ratio: 6, attack: 0.004, release: 0.25 });
    const motor = new GainNode(context, { gain: 0.86 });
    const spin = new OscillatorNode(context, { frequency: 4.6 });
    spin.connect(new GainNode(context, { gain: 0.14 })).connect(motor.gain);
    spin.start();
    this.bars.connect(motor).connect(limiter);
    this.bass.connect(limiter);
    motor
      .connect(new ConvolverNode(context, { buffer: this.room() }))
      .connect(new GainNode(context, { gain: 0.5 }))
      .connect(limiter);
    limiter.connect(context.destination);
  }

  /** Rolls a chord upward, damping the previous one. */
  play(notes: readonly number[]) {
    void this.context.resume();
    const now = this.context.currentTime + 0.01;
    this.release?.(now);
    const pedal = new GainNode(this.context);
    pedal.connect(this.bars);
    const low = new GainNode(this.context);
    low.connect(this.bass);
    const [root, ...upper] = notes;
    this.strikeBass(root, now, low);
    // The upper voices sound an octave up, inside the instrument's real range.
    upper.forEach((midi, i) => this.strikeBar(midi + 12, now + 0.02 + i * 0.034 + Math.random() * 0.012, i, pedal));
    this.release = (at) => {
      pedal.gain.setTargetAtTime(0, at, 0.16);
      low.gain.setTargetAtTime(0, at, 0.07);
    };
  }

  dispose() {
    void this.context.close();
  }

  /** Vibraphone bars ring at 1, 4, and about 10 times the pitch; the upper modes die first. */
  private strikeBar(midi: number, at: number, voice: number, output: AudioNode) {
    const hz = midiToHz(midi);
    const velocity = 0.8 + Math.random() * 0.2;
    const pan = new StereoPannerNode(this.context, { pan: -0.45 + voice * 0.3 });
    pan.connect(output);
    this.partial(hz, 0.15 * velocity, 0.004, 5.2, at, pan);
    this.partial(hz * 3.99, 0.034 * velocity ** 2, 0.002, 1.1, at, pan);
    this.partial(hz * 9.7, 0.012 * velocity ** 3, 0.001, 0.16, at, pan);
  }

  private strikeBass(midi: number, at: number, output: AudioNode) {
    const hz = midiToHz(midi);
    this.partial(hz, 0.26, 0.012, 4.2, at, output);
    this.partial(hz * 2, 0.1, 0.008, 2, at, output);
    this.partial(hz * 3, 0.03, 0.006, 0.9, at, output);
  }

  private partial(hz: number, level: number, attack: number, decay: number, at: number, output: AudioNode) {
    const tone = new OscillatorNode(this.context, { frequency: hz });
    const amp = new GainNode(this.context, { gain: 0 });
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(level, at + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    tone.connect(amp).connect(output);
    tone.start(at);
    tone.stop(at + attack + decay);
  }

  private room() {
    const { sampleRate } = this.context;
    const buffer = this.context.createBuffer(2, sampleRate * 2.6, sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      let smooth = 0;
      for (let i = 0; i < data.length; i++) {
        const age = i / data.length;
        smooth += (0.5 - 0.42 * age) * (Math.random() * 2 - 1 - smooth);
        data[i] = smooth * (1 - age) ** 3.2 * Math.min(1, i / (sampleRate * 0.012));
      }
    }
    return buffer;
  }
}
