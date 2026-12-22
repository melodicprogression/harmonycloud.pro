import { chords, type Sky } from "@/lib/chords";
import { player } from "./player";
import { cloudFragment, DROPS, MAX_HITS, noiseFragment, stageFragment, triangleVertex } from "./shaders";

const NOISE_SIZE = 64;
const PANORAMA = { width: 512, height: 256 };
const VIEW_HEIGHT = 2 * 9 * 0.2493; // world height visible at the note, from CAMERA and TAN_FOV in the shader
const NOTE_HEIGHT = 3.35;
const WAVE_SECONDS = 2.2;
const MAX_PIXELS = 4e6;
const STILL_FRAMES = 40; // enough for the clouds to converge
const PANORAMA_INTERVAL = 3;
const SCALES = [1, 0.8, 0.62, 0.48];
const SKY_KEYS = ["zenith", "mid", "horizon", "light", "shade"] as const;

type Vec3 = [number, number, number];
type Target = { texture: WebGLTexture; framebuffer: WebGLFramebuffer; width: number; height: number };

const rgb = (hex: string): Vec3 => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Vec3;
const palette = (sky: Sky) => SKY_KEYS.flatMap((key) => rgb(sky[key]));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeOut = (x: number) => 1 - (1 - x) ** 3;

/** Column-major rotation, note space to world space. */
function rotation(x: number, y: number, z: number) {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)];
  return new Float32Array([
    cy * cz, sx * sy * cz + cx * sz, -cx * sy * cz + sx * sz,
    -cy * sz, -sx * sy * sz + cx * cz, cx * sy * sz + sx * cz,
    sy, -sx * cy, cx * cy,
  ]);
}

class Program {
  private readonly locations = new Map<string, WebGLUniformLocation | null>();
  readonly handle: WebGLProgram;

  constructor(private readonly gl: WebGL2RenderingContext, fragment: string) {
    this.handle = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, triangleVertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(this.handle, shader);
    }
    gl.linkProgram(this.handle);
  }

  check() {
    const { gl, handle } = this;
    if (gl.getProgramParameter(handle, gl.LINK_STATUS)) return;
    const logs = gl.getAttachedShaders(handle)?.map((shader) => gl.getShaderInfoLog(shader));
    throw new Error(`Shader failed to link: ${gl.getProgramInfoLog(handle)} ${logs?.join("\n")}`);
  }

  at(name: string) {
    if (!this.locations.has(name)) this.locations.set(name, this.gl.getUniformLocation(this.handle, name));
    return this.locations.get(name)!;
  }
}

/** Draws the sky, the wordmark, and the chrome note behind the page. */
export class Stage {
  private readonly gl: WebGL2RenderingContext;
  private readonly noise: Program;
  private readonly clouds: Program;
  private readonly final: Program;
  private noiseTexture!: WebGLTexture;
  private sky: Target[] = [];
  private panorama: Target[] = [];
  private readonly wordmark: WebGLTexture;
  private readonly abort = new AbortController();
  private readonly unsubscribe: () => void;

  private from: number[];
  private to: number[];
  private waveStart = -Infinity;
  private waveOrigin = { x: 0, y: 0 };
  private hits = Array.from({ length: MAX_HITS }, () => ({ at: [0, 0, 0] as Vec3, time: -99 }));
  private nextHit = 0;
  private drops = Array.from({ length: DROPS }, (_, i) => ({ angle: (i / DROPS) * Math.PI * 2, out: 0, speed: 0 }));
  private pointer = { x: 0, y: 0, easedX: 0, easedY: 0 };
  private kick = 0;
  private turn = rotation(0, 0, 0);
  private pose = { x: 0, y: 0, scale: 1 };
  private pan = 0;
  private lastPan = 0;
  private lastHeard = -1;
  private tier = 0;
  private slowFrames = 0;
  private frame = 0;
  private last = 0;
  private time = 20;
  private stillFrames = 0;
  private raf = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly options: { still: boolean; page: string },
  ) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance" });
    if (!gl || !gl.getExtension("EXT_color_buffer_float")) throw new Error("WebGL 2 with float targets is unavailable");
    this.gl = gl;
    this.noise = new Program(gl, noiseFragment);
    this.clouds = new Program(gl, cloudFragment);
    this.final = new Program(gl, stageFragment);
    this.wordmark = gl.createTexture()!;
    this.from = this.to = palette(chords[player.get().index].sky);
    this.lastHeard = player.get().heard.at(-1)?.id ?? -1;
    this.unsubscribe = player.subscribe(this.onPlayer);
  }

  async start() {
    const { gl } = this;
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    const programs = [this.noise, this.clouds, this.final];
    // Let the driver compile in the background instead of blocking the page.
    while (parallel && !programs.every((p) => gl.getProgramParameter(p.handle, parallel.COMPLETION_STATUS_KHR))) {
      await new Promise((resolve) => setTimeout(resolve, 16));
      if (this.abort.signal.aborted) return;
    }
    programs.forEach((program) => program.check());
    gl.bindVertexArray(gl.createVertexArray());
    this.bakeNoise();
    this.panorama = [0, 1].map(() => this.createTarget(PANORAMA.width, PANORAMA.height, true));

    const listen = { signal: this.abort.signal, passive: true };
    addEventListener("resize", this.resize, listen);
    addEventListener("scroll", this.wake, listen);
    addEventListener("pointermove", this.onPointer, listen);
    document.addEventListener("visibilitychange", this.wake, listen);
    await document.fonts.ready;
    if (this.abort.signal.aborted) return;
    this.resize();
  }

  dispose() {
    this.abort.abort();
    this.unsubscribe();
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private readonly wake = () => {
    this.stillFrames = STILL_FRAMES;
    if (!this.raf && !document.hidden) {
      this.last = 0;
      this.raf = requestAnimationFrame(this.tick);
    }
  };

  private readonly onPointer = (event: PointerEvent) => {
    if (event.pointerType === "touch" || this.options.still) return;
    this.pointer.x = (event.clientX / innerWidth) * 2 - 1;
    this.pointer.y = 1 - (event.clientY / innerHeight) * 2;
  };

  private readonly onPlayer = () => {
    const { heard, index, strike } = player.get();
    const id = heard.at(-1)?.id ?? -1;
    if (id === this.lastHeard) return;
    this.lastHeard = id;

    const progress = this.waveProgress();
    this.from = this.from.map((value, i) => lerp(value, this.to[i], progress));
    this.to = palette(chords[index].sky);
    this.waveStart = this.time;
    this.wake();
    if (this.options.still) return;

    const rect = this.canvas.getBoundingClientRect();
    const aspect = rect.width / rect.height;
    const x = strike ? (((strike.x - rect.left) / rect.width) * 2 - 1) * aspect : (this.pose.x / VIEW_HEIGHT) * 2;
    const y = strike ? 1 - ((strike.y - rect.top) / rect.height) * 2 : (this.pose.y / VIEW_HEIGHT) * 2;
    this.waveOrigin = { x, y };
    // Undo the pose to place the ripple on the metal.
    const local = strike
      ? [(x * VIEW_HEIGHT) / 2 - this.pose.x, (y * VIEW_HEIGHT) / 2 - this.pose.y].map((v) => v / this.pose.scale)
      : [-0.6, -1.0];
    const m = this.turn;
    const at: Vec3 = [m[0] * local[0] + m[1] * local[1], m[3] * local[0] + m[4] * local[1], 0.3];
    this.hits[this.nextHit] = { at, time: this.time };
    this.nextHit = (this.nextHit + 1) % MAX_HITS;
    this.kick += local[0] > 0 ? -2.4 : 2.4;
    this.drops.forEach((drop) => (drop.speed += 2.4 + Math.random() * 1.8));
  };

  private waveProgress() {
    if (this.options.still) return 1;
    return easeOut(clamp01((this.time - this.waveStart) / WAVE_SECONDS));
  }

  private readonly resize = () => {
    const { gl, canvas } = this;
    const { clientWidth, clientHeight } = canvas;
    const density = Math.min(devicePixelRatio, 2, Math.sqrt(MAX_PIXELS / (clientWidth * clientHeight))) * SCALES[this.tier];
    canvas.width = Math.round(clientWidth * density);
    canvas.height = Math.round(clientHeight * density);
    const soft = Math.min(1, 820 / Math.max(clientWidth, clientHeight)) * (this.tier > 1 ? 0.7 : 1);
    for (const target of this.sky) {
      gl.deleteTexture(target.texture);
      gl.deleteFramebuffer(target.framebuffer);
    }
    this.sky = [0, 1].map(() => this.createTarget(Math.round(clientWidth * soft), Math.round(clientHeight * soft)));
    this.frame = 0;
    this.drawWordmark();
    this.wake();
  };

  private readonly tick = (now: number) => {
    this.raf = 0;
    if (document.hidden || !this.view()) return;
    const elapsed = this.last ? (now - this.last) / 1000 : 1 / 60;
    this.last = now;
    if (!this.options.still || --this.stillFrames > 0) this.raf = requestAnimationFrame(this.tick);
    this.render(this.options.still ? 0 : Math.min(elapsed, 0.05));
    this.adapt(elapsed);
  };

  /** Lowers the render scale when frames run consistently long. */
  private adapt(elapsed: number) {
    if (this.options.still || this.frame < 30 || elapsed > 0.25) return;
    this.slowFrames = elapsed > 1 / 42 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 0.5);
    if (this.slowFrames < 24 || this.tier === SCALES.length - 1) return;
    this.tier++;
    this.slowFrames = 0;
    this.resize();
  }

  /** The most visible opening onto the sky, how far it has scrolled, and where its note sits. */
  private view() {
    const height = this.canvas.clientHeight;
    let most = 0;
    let view: { x: number; y: number; size: number; pan: number; isHero: boolean; scrolled: number } | undefined;
    for (const element of document.querySelectorAll<HTMLElement>("[data-sky]")) {
      const frame = element.getBoundingClientRect();
      const shown = Math.min(frame.bottom, height) - Math.max(frame.top, 0);
      if (shown <= most) continue;
      most = shown;
      const isHero = element.dataset.sky === "hero";
      // The hero trails the scroll slightly; other openings carry their sky with them.
      const travel = isHero ? 0.85 : 1;
      const offset = isHero ? frame.top : frame.bottom - height;
      const note = element.querySelector("[data-note]")!.getBoundingClientRect();
      view = {
        x: note.left + note.width / 2,
        y: note.top + note.height / 2 - offset * (1 - travel),
        size: note.height,
        pan: (2 * offset * travel) / height,
        isHero,
        scrolled: clamp01(-frame.top / height),
      };
    }
    return view;
  }

  private render(dt: number) {
    const { gl, canvas, pointer } = this;
    this.time += dt;
    this.frame++;
    const height = canvas.clientHeight;
    const view = this.view();

    const ease = 1 - Math.exp(-dt * 4);
    pointer.easedX += (pointer.x - pointer.easedX) * ease;
    pointer.easedY += (pointer.y - pointer.easedY) * ease;
    this.kick *= Math.exp(-dt * 2.2);
    if (view) {
      const world = VIEW_HEIGHT / height;
      this.pose.x = (view.x - canvas.clientWidth / 2) * world;
      this.pose.y = (height / 2 - view.y) * world + Math.sin(this.time * 0.7) * 0.035;
      this.pose.scale = (view.size * world) / NOTE_HEIGHT;
      this.pan = view.pan;
    }
    const sway = Math.sin(this.time * 0.43);
    const swing = this.kick * Math.sin((this.time - this.hits[(this.nextHit + MAX_HITS - 1) % MAX_HITS].time) * 7) * 0.09;
    this.turn = rotation(
      -pointer.easedY * 0.2 + 0.05 * sway,
      pointer.easedX * 0.42 - 0.34 + 0.09 * Math.sin(this.time * 0.31) + swing,
      -0.02 + 0.02 * sway,
    );

    // Each pair holds the newest target first and its history second.
    const drawClouds = (targets: Target[], panorama: boolean) => {
      targets.reverse();
      const [target, history] = targets;
      this.use(this.clouds, target);
      this.bind(this.clouds, "uNoise", 0, this.noiseTexture, gl.TEXTURE_3D);
      this.bind(this.clouds, "uHistory", 1, history.texture);
      gl.uniform2f(this.clouds.at("uSize"), target.width, target.height);
      gl.uniform2f(this.clouds.at("uLook"), pointer.easedX * 0.012, pointer.easedY * 0.008);
      gl.uniform1f(this.clouds.at("uTime"), this.time);
      gl.uniform1f(this.clouds.at("uFrame"), this.frame % 64);
      gl.uniform1f(this.clouds.at("uBlend"), Math.max(panorama ? 0.2 : 0.09, 1 / this.frame));
      gl.uniform1f(this.clouds.at("uPan"), this.pan);
      gl.uniform1f(this.clouds.at("uLastPan"), this.lastPan);
      gl.uniform1i(this.clouds.at("uPanorama"), panorama ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    drawClouds(this.sky, false);
    this.lastPan = this.pan;
    if (this.frame % PANORAMA_INTERVAL === 1) {
      drawClouds(this.panorama, true);
      gl.bindTexture(gl.TEXTURE_2D, this.panorama[0].texture);
      gl.generateMipmap(gl.TEXTURE_2D);
    }

    const { final } = this;
    this.use(final, { framebuffer: null, width: canvas.width, height: canvas.height });
    this.bind(final, "uClouds", 0, this.sky[0].texture);
    this.bind(final, "uPanorama", 1, this.panorama[0].texture);
    this.bind(final, "uWordmark", 2, this.wordmark);
    gl.uniform2f(final.at("uSize"), canvas.width, canvas.height);
    gl.uniform3fv(final.at("uFrom"), this.from);
    gl.uniform3fv(final.at("uTo"), this.to);
    const progress = this.waveProgress();
    gl.uniform4f(final.at("uWave"), this.waveOrigin.x, this.waveOrigin.y, progress * 4.6, progress);
    gl.uniform3fv(final.at("uPage"), rgb(this.options.page));
    gl.uniform1f(final.at("uTime"), this.time);
    gl.uniform1f(final.at("uFog"), view?.isHero ? view.scrolled : 0);
    gl.uniform1f(final.at("uPan"), this.pan);
    gl.uniform1f(final.at("uWordmarkGain"), view?.isHero ? 1 : 0);
    gl.uniform4f(final.at("uNote"), this.pose.x, this.pose.y, 0, this.pose.scale);
    gl.uniformMatrix3fv(final.at("uTurn"), false, this.turn);
    gl.uniform4fv(final.at("uHits"), this.hits.flatMap(({ at, time }) => [...at, Math.min(this.time - time, 99)]));
    gl.uniform4fv(final.at("uDrops"), this.stepDrops(dt));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Beads of metal spring out of the note head on each strike, circle once, and sink back in. */
  private stepDrops(dt: number) {
    return this.drops.flatMap((drop, i) => {
      drop.speed += (-2.4 * drop.out - 1.5 * drop.speed) * dt;
      drop.out = Math.max(0, drop.out + drop.speed * dt);
      drop.angle += dt * (0.5 + drop.out * 0.7);
      const reach = 0.12 + drop.out * 0.95;
      const size = 0.05 + 0.028 * ((i * 2) % DROPS) * 0.5 + Math.min(drop.out, 1) * 0.02;
      return [
        -0.6 + Math.cos(drop.angle) * reach * 1.15,
        -1.0 + Math.sin(drop.angle) * reach,
        Math.sin(drop.angle * 1.3 + i) * reach * 0.5,
        size,
      ];
    });
  }

  private use(program: Program, target: { framebuffer: WebGLFramebuffer | null; width: number; height: number }) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, target.width, target.height);
    gl.useProgram(program.handle);
  }

  private bind(program: Program, name: string, unit: number, texture: WebGLTexture, kind: number = this.gl.TEXTURE_2D) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(kind, texture);
    gl.uniform1i(program.at(name), unit);
  }

  private createTarget(width: number, height: number, mipmaps = false): Target {
    const { gl } = this;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, mipmaps ? Math.log2(width) + 1 : 1, gl.RGBA16F, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, mipmaps ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const framebuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, framebuffer, width, height };
  }

  private bakeNoise() {
    const { gl } = this;
    this.noiseTexture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_3D, this.noiseTexture);
    gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, NOISE_SIZE, NOISE_SIZE, NOISE_SIZE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    const framebuffer = gl.createFramebuffer()!;
    this.use(this.noise, { framebuffer, width: NOISE_SIZE, height: NOISE_SIZE });
    for (let slice = 0; slice < NOISE_SIZE; slice++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.noiseTexture, 0, slice);
      gl.uniform1f(this.noise.at("uSlice"), (slice + 0.5) / NOISE_SIZE);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.deleteFramebuffer(framebuffer);
  }

  /** Copies the heading's letters into a texture, exactly where the browser laid them out. */
  private drawWordmark() {
    const { gl, canvas } = this;
    const sheet = document.createElement("canvas");
    sheet.width = canvas.width;
    sheet.height = canvas.height;
    const context = sheet.getContext("2d")!;
    const scale = canvas.width / canvas.clientWidth;
    context.scale(scale, scale);
    context.fillStyle = "#fff";
    const range = document.createRange();
    for (const word of document.querySelectorAll<HTMLElement>("[data-wordmark]")) {
      const { fontWeight, fontSize, fontFamily } = getComputedStyle(word);
      context.font = `${fontWeight} expanded ${fontSize} ${fontFamily}`;
      const text = word.firstChild as Text;
      const ascent = context.measureText(text.data).fontBoundingBoxAscent;
      for (let i = 0; i < text.length; i++) {
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        const rect = range.getBoundingClientRect();
        context.fillText(text.data[i], rect.left, rect.top + scrollY + ascent);
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, this.wordmark);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
}
