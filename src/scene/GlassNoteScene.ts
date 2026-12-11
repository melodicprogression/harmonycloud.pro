import {
  ACESFilmicToneMapping,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  HalfFloatType,
  Mesh,
  NearestFilter,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
} from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import {
  STRING_COUNT,
  STRING_MODES,
  backFaceFragment,
  backgroundFragment,
  finishFragment,
  fullscreenVertex,
  glassFragment,
  noteVertex,
} from "./shaders";
import { StrumAudio } from "./StrumAudio";

const NOTE_URL = "/models/note.bin";
const NOTE_SIZE = { width: 2.9, height: 3.1 };
const HEAD_CENTER = new Vector3(-0.75, -0.977, 0);
const HEAD_HEIGHT = 0.966;
const CAMERA_DISTANCE = 10;
const FOV = 28;
// Treble-staff lines E4 G4 B4 D5 F5, as frequency ratios to E4, slowed to a visible fundamental.
const STRING_RATIOS = [1, 1.189, 1.498, 1.782, 2.119];
const FUNDAMENTAL_HZ = 0.55;
const DAMPING = 0.42;
const MAX_PLUCK = 0.42; // strongest pluck, as a fraction of line spacing
const INTRO_SECONDS = 2.6;

type AnchorName = "hero" | "statement" | "cta";

const ANCHOR_STYLE: Record<AnchorName, { rx: number; ry: number; rz: number; strings: number; glow: number }> = {
  hero: { rx: 0.06, ry: -0.42, rz: 0, strings: 1, glow: 1 },
  statement: { rx: -0.06, ry: 0.42, rz: 0.04, strings: 0.85, glow: 1.15 },
  cta: { rx: 0.08, ry: -0.2, rz: 0, strings: 0.9, glow: 1 },
};

interface Pose {
  x: number;
  y: number;
  rx: number;
  ry: number;
  rz: number;
  scale: number;
  strings: number;
  glow: number;
}

interface Pluck {
  pos: number;
  amp: number; // fraction of line spacing, signed (positive = up)
  start: number;
}

export interface GlassNoteSceneOptions {
  reducedMotion: boolean;
}

/** Decodes the quantized mesh written by scripts/bake-note.mjs. */
export async function loadNoteGeometry(url = NOTE_URL): Promise<BufferGeometry> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to load ${url}: ${response.status}`);
  const buffer = await response.arrayBuffer();
  const view = new DataView(buffer);
  const vertexCount = view.getUint32(4, true);
  const indexCount = view.getUint32(8, true);
  const min = [0, 1, 2].map((k) => view.getFloat32(12 + k * 4, true));
  const max = [0, 1, 2].map((k) => view.getFloat32(24 + k * 4, true));
  const quantized = new Uint16Array(buffer, 36, vertexCount * 3);
  const packedNormals = new Int16Array(buffer, 36 + vertexCount * 6, vertexCount * 3);
  const wide = vertexCount > 0xffff;
  const indexOffset = 36 + vertexCount * 12;
  const indices = wide
    ? new Uint32Array(buffer, Math.ceil(indexOffset / 4) * 4, indexCount)
    : new Uint16Array(buffer, indexOffset, indexCount);
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  for (let i = 0; i < vertexCount * 3; i++) {
    const k = i % 3;
    positions[i] = min[k] + (quantized[i] / 65535) * (max[k] - min[k]);
    normals[i] = packedNormals[i] / 32767;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  return geometry;
}

/** Blend weight per anchor by how centered it is, fading out as it leaves the screen; the nearest alone when none is on screen. */
export function anchorWeights(rects: Pick<DOMRect, "top" | "bottom" | "height">[], viewportHeight: number) {
  const offsets = rects.map((r) => ((r.top + r.height / 2 - viewportHeight / 2) / viewportHeight) ** 2);
  const nearest = Math.min(...offsets);
  const weights = rects.map((r, i) => {
    const shown = Math.max(0, Math.min(r.bottom, viewportHeight) - Math.max(r.top, 0)) / Math.min(r.height, viewportHeight);
    const fade = Math.min(1, shown / 0.1); // smoothstep over the last 10% of the anchor on screen
    return fade * fade * (3 - 2 * fade) * Math.exp(-(offsets[i] - nearest) * 5);
  });
  if (!weights.some((w) => w > 0)) weights[offsets.indexOf(nearest)] = 1;
  return weights;
}

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

export class GlassNoteScene {
  private readonly renderer: WebGLRenderer;
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.1, 100);
  private readonly mainScene = new Scene();
  private readonly bgScene = new Scene();
  private readonly note: Mesh;
  private readonly bgTarget = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  private readonly backTarget = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
  });
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly finish: ShaderPass;
  private readonly bgMaterial: ShaderMaterial;
  private readonly glassMaterial: ShaderMaterial;
  private readonly backMaterial: ShaderMaterial;
  private readonly plucks: Pluck[][] = Array.from({ length: STRING_COUNT }, () => []);
  private readonly modes = new Float32Array(STRING_COUNT * STRING_MODES);
  private readonly energy = new Float32Array(STRING_COUNT);
  private readonly reveal = { value: -2 };
  private readonly anchors: { el: Element; name: AnchorName }[];
  private readonly resizeObserver: ResizeObserver;
  private readonly audio: StrumAudio;
  private readonly start = performance.now();
  private readonly reducedMotion: boolean;
  private readonly maxQuality: number;
  private readonly bufferSize = new Vector2();
  private readonly scratch = new Vector3();
  private pose: Pose | null = null;
  private pointer = { x: 0, y: 0, targetX: 0, targetY: 0, lastX: NaN, lastY: NaN };
  private staff = { centerY: 0, spacing: 0 }; // CSS px from canvas top
  private css = { width: 1, height: 1 };
  private quality: number;
  private qualityAcc = { time: 0, frames: 0 };
  private lastTime = 0;
  private renderTime = 0; // advances only on rendered frames so shader motion resumes where it stopped
  private visible = true;
  private renderedVisible = true; // whether the last rendered frame still showed the note
  private nextAutoPluck = 6;
  private raf = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    geometry: BufferGeometry,
    options: GlassNoteSceneOptions,
  ) {
    this.reducedMotion = options.reducedMotion;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    this.maxQuality = coarse ? 0.8 : 1;
    this.quality = this.maxQuality;

    this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setClearColor(0x000000, 1);

    this.camera.position.set(0, 0, CAMERA_DISTANCE);

    const triangle = new BufferGeometry();
    triangle.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.bgMaterial = new ShaderMaterial({
      vertexShader: fullscreenVertex,
      fragmentShader: backgroundFragment,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uResolution: { value: new Vector2() },
        uTime: { value: 0 },
        uDpr: { value: 1 },
        uStaff: { value: new Vector2() },
        uStringGain: { value: 0 },
        uModes: { value: this.modes },
        uEnergy: { value: this.energy },
        uGlow: { value: new Vector3() },
        uGlowGain: { value: 0 },
        uParallax: { value: new Vector2() },
      },
    });
    const bgMesh = new Mesh(triangle, this.bgMaterial);
    bgMesh.frustumCulled = false;
    this.bgScene.add(bgMesh);

    this.glassMaterial = new ShaderMaterial({
      vertexShader: noteVertex,
      fragmentShader: glassFragment,
      defines: { SPECTRAL_SAMPLES: coarse ? 5 : 8 },
      uniforms: {
        uBackTex: { value: this.backTarget.texture },
        uBgTex: { value: this.bgTarget.texture },
        uResolution: { value: new Vector2() },
        uTime: { value: 0 },
        uIor: { value: 1.45 },
        uDispersion: { value: 0.022 },
        uAbsorption: { value: new Vector3(2.0, 2.6, 0.7) },
        uFilmIor: { value: 1.85 },
        uFilmRange: { value: new Vector2(170, 430) },
        uFilmStrength: { value: 0.82 },
        uEnvRotation: { value: 0 },
        uBgDepth: { value: CAMERA_DISTANCE + 2.5 },
        uReveal: this.reveal,
        uEnvGain: { value: 1 },
      },
    });
    this.backMaterial = new ShaderMaterial({
      vertexShader: noteVertex,
      fragmentShader: backFaceFragment,
      side: BackSide,
      uniforms: { uReveal: this.reveal },
    });
    this.note = new Mesh(geometry, this.glassMaterial);
    this.mainScene.add(this.note);

    this.composer = new EffectComposer(
      this.renderer,
      new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }),
    );
    this.composer.addPass(new RenderPass(this.mainScene, this.camera));
    this.bloom = new UnrealBloomPass(new Vector2(1, 1), 0.55, 0.4, 1.05);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.finish = new ShaderPass(
      new ShaderMaterial({
        vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
        fragmentShader: finishFragment,
        uniforms: {
          tDiffuse: { value: null },
          uResolution: { value: new Vector2() },
          uTime: { value: 0 },
          uAberration: { value: 0.01 },
          uGrain: { value: 0.035 },
          uVignette: { value: 0.55 },
        },
      }),
    );
    this.composer.addPass(this.finish);

    this.anchors = Array.from(document.querySelectorAll("[data-note-anchor]")).flatMap((el) => {
      const name = el.getAttribute("data-note-anchor");
      return name && name in ANCHOR_STYLE ? [{ el, name: name as AnchorName }] : [];
    });

    if (this.reducedMotion) this.reveal.value = 99;
    else this.scheduleIntroStrum();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
    this.audio = new StrumAudio();
    window.addEventListener("pointermove", this.onPointerMove, { passive: true });
    this.raf = requestAnimationFrame(this.frame);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    window.removeEventListener("pointermove", this.onPointerMove);
    this.audio.dispose();
    this.note.geometry.dispose();
    this.glassMaterial.dispose();
    this.backMaterial.dispose();
    this.bgMaterial.dispose();
    this.bgTarget.dispose();
    this.backTarget.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }

  private resize() {
    this.css.width = Math.max(1, this.canvas.clientWidth);
    this.css.height = Math.max(1, this.canvas.clientHeight);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2) * this.quality;
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(this.css.width, this.css.height, false);
    this.renderer.getDrawingBufferSize(this.bufferSize);
    const { x: w, y: h } = this.bufferSize;
    this.bgTarget.setSize(w, h);
    this.backTarget.setSize(w, h);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(this.css.width, this.css.height);
    this.camera.aspect = this.css.width / this.css.height;
    this.camera.updateProjectionMatrix();
    this.bgMaterial.uniforms.uResolution.value.set(w, h);
    this.bgMaterial.uniforms.uDpr.value = pixelRatio;
    this.glassMaterial.uniforms.uResolution.value.set(w, h);
    this.finish.uniforms.uResolution.value.set(w, h);
  }

  private adaptQuality(dt: number) {
    if (dt > 0.25) return;
    this.qualityAcc.time += dt;
    this.qualityAcc.frames++;
    if (this.qualityAcc.frames < 50) return;
    const average = this.qualityAcc.time / this.qualityAcc.frames;
    this.qualityAcc = { time: 0, frames: 0 };
    const next =
      average > 1 / 40 ? Math.max(0.5, this.quality - 0.15) : average < 1 / 57 ? Math.min(this.maxQuality, this.quality + 0.05) : this.quality;
    if (next !== this.quality) {
      this.quality = next;
      this.resize();
    }
  }

  private worldPerCssPx() {
    return (2 * CAMERA_DISTANCE * Math.tan(((FOV / 2) * Math.PI) / 180)) / this.css.height;
  }

  /** Blends the poses of the on-screen anchors (see anchorWeights). */
  private targetPose(t: number): Pose {
    const k = this.worldPerCssPx();
    const pose: Pose = { x: 0, y: 0, rx: 0, ry: 0, rz: 0, scale: 0, strings: 0, glow: 0 };
    const rects = this.anchors.map(({ el }) => el.getBoundingClientRect());
    const weights = anchorWeights(rects, window.innerHeight);
    let total = 0;
    for (let i = 0; i < this.anchors.length; i++) {
      const rect = rects[i];
      const cy = rect.top + rect.height / 2;
      const w = weights[i];
      const style = ANCHOR_STYLE[this.anchors[i].name];
      pose.x += w * (rect.left + rect.width / 2 - this.css.width / 2) * k;
      pose.y += w * -(cy - this.css.height / 2) * k;
      pose.scale += w * Math.min((rect.height * k) / NOTE_SIZE.height, (rect.width * k) / NOTE_SIZE.width);
      pose.rx += w * style.rx;
      pose.ry += w * style.ry;
      pose.rz += w * style.rz;
      pose.strings += w * style.strings;
      pose.glow += w * style.glow;
      total += w;
    }
    if (total > 0) for (const key of Object.keys(pose) as (keyof Pose)[]) pose[key] /= total;
    else pose.scale = 1;
    if (!this.reducedMotion) {
      pose.ry += Math.sin(t * 0.37) * 0.17;
      pose.rx += Math.sin(t * 0.29 + 1.3) * 0.05;
      pose.y += Math.sin(t * 0.6) * 0.035 * pose.scale;
    }
    pose.ry += this.pointer.x * 0.24;
    pose.rx -= this.pointer.y * 0.12;
    return pose;
  }

  private applyPose(t: number, dt: number) {
    const target = this.targetPose(t);
    // A target over a viewport away has switched between off-screen anchors; easing there would sweep the note across the page.
    if (!this.pose || Math.abs(target.y - this.pose.y) > this.worldPerCssPx() * this.css.height) this.pose = target;
    const a = 1 - Math.exp(-dt * (this.reducedMotion ? 20 : 7));
    for (const key of Object.keys(target) as (keyof Pose)[]) this.pose[key] += (target[key] - this.pose[key]) * a;
    const p = this.pose;
    this.note.position.set(p.x, p.y, 0);
    this.note.rotation.set(p.rx, p.ry, p.rz);
    this.note.scale.setScalar(p.scale);
    this.note.updateMatrixWorld();

    // The note head sits in the first space of a treble staff (F4); line spacing equals the head height.
    const k = this.worldPerCssPx();
    const head = this.scratch.copy(HEAD_CENTER).applyMatrix4(this.note.matrixWorld).project(this.camera);
    const headY = (1 - (head.y * 0.5 + 0.5)) * this.css.height;
    this.staff.spacing = (HEAD_HEIGHT * p.scale) / k;
    this.staff.centerY = headY - 1.5 * this.staff.spacing;

    const center = this.scratch.set(0, 0, 0).applyMatrix4(this.note.matrixWorld).project(this.camera);
    const notePx = (NOTE_SIZE.height * p.scale) / k;
    this.visible = Math.abs(center.y * 0.5 * this.css.height) < this.css.height / 2 + 1.2 * notePx;
    const ratio = this.bufferSize.y / this.css.height;
    this.bgMaterial.uniforms.uGlow.value.set(
      (center.x * 0.5 + 0.5) * this.bufferSize.x,
      (center.y * 0.5 + 0.5) * this.bufferSize.y,
      notePx * 0.95 * ratio,
    );
    this.bgMaterial.uniforms.uStaff.value.set((this.css.height - this.staff.centerY) * ratio, this.staff.spacing * ratio);
  }

  private pluck(string: number, pos: number, amp: number, start: number) {
    const list = this.plucks[string];
    list.push({ pos: Math.min(0.94, Math.max(0.06, pos)), amp, start });
    if (list.length > 6) list.shift();
  }

  private scheduleIntroStrum() {
    for (let s = 0; s < STRING_COUNT; s++) this.pluck(s, 0.63 + s * 0.012, 0.3, 0.55 + s * 0.085);
  }

  private autoPluck(t: number) {
    if (this.reducedMotion || t < this.nextAutoPluck) return;
    const count = 1 + Math.floor(Math.random() * 3);
    const strings = [0, 1, 2, 3, 4].sort(() => Math.random() - 0.5).slice(0, count).sort();
    strings.forEach((s, i) => this.pluck(s, 0.3 + Math.random() * 0.45, (Math.random() < 0.5 ? -1 : 1) * (0.14 + Math.random() * 0.16), t + i * 0.11));
    this.nextAutoPluck = t + 3 + Math.random() * 4;
  }

  /** Modal synthesis of a plucked ideal string: b_n = 2h sin(n pi p) / (n^2 pi^2 p (1 - p)). */
  private updateStrings(t: number) {
    this.modes.fill(0);
    this.energy.fill(0);
    const spacingPx = this.staff.spacing * (this.bufferSize.y / this.css.height);
    for (let s = 0; s < STRING_COUNT; s++) {
      const omega = 2 * Math.PI * FUNDAMENTAL_HZ * STRING_RATIOS[s];
      const list = this.plucks[s];
      for (let i = list.length - 1; i >= 0; i--) {
        const { pos, amp, start } = list[i];
        const age = t - start;
        if (age < 0) continue;
        const decay = Math.exp(-age * DAMPING);
        if (decay < 0.003) {
          list.splice(i, 1);
          continue;
        }
        const attack = Math.min(1, age / 0.05);
        const c = ((2 * amp * spacingPx) / (Math.PI * Math.PI * pos * (1 - pos))) * attack;
        for (let n = 1; n <= STRING_MODES; n++) {
          const damping = Math.exp(-age * DAMPING * (1 + 0.55 * (n - 1)));
          this.modes[s * STRING_MODES + n - 1] += ((c * Math.sin(n * Math.PI * pos)) / (n * n)) * Math.cos(omega * n * age) * damping;
        }
        this.energy[s] += Math.abs(amp) * decay * attack;
      }
      this.energy[s] = Math.min(1.2, this.energy[s] * 2.2);
    }
  }

  private readonly onPointerMove = (event: PointerEvent) => {
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    this.pointer.targetX = (x / this.css.width) * 2 - 1;
    this.pointer.targetY = (y / this.css.height) * 2 - 1;
    const { lastX, lastY } = this.pointer;
    this.pointer.lastX = x;
    this.pointer.lastY = y;
    if (Number.isNaN(lastX) || y === lastY || this.staff.spacing <= 0) return;
    const t = (performance.now() - this.start) / 1000;
    const span = this.css.width + 2 * this.staff.spacing;
    for (let s = 0; s < STRING_COUNT; s++) {
      const lineY = this.staff.centerY - (s - 2) * this.staff.spacing;
      if ((lastY - lineY) * (y - lineY) >= 0) continue;
      const crossX = lastX + ((x - lastX) * (lineY - lastY)) / (y - lastY);
      const speed = Math.hypot(x - lastX, y - lastY);
      const amp = Math.min(MAX_PLUCK, 0.06 + speed / 220) * (y > lastY ? -1 : 1);
      const pos = (crossX + this.staff.spacing) / span;
      this.pluck(s, pos, amp, t);
      this.audio.pluck(s, pos, Math.abs(amp) / MAX_PLUCK, Math.sign(amp));
    }
  };

  private readonly frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const t = (now - this.start) / 1000;
    const dt = Math.min(0.1, Math.max(0, t - this.lastTime));
    this.lastTime = t;
    if (this.visible) this.adaptQuality(dt);

    const follow = 1 - Math.exp(-dt * 3);
    this.pointer.x += (this.pointer.targetX - this.pointer.x) * follow;
    this.pointer.y += (this.pointer.targetY - this.pointer.y) * follow;
    this.applyPose(t, dt);
    this.autoPluck(t);
    this.updateStrings(t);
    // Off-screen, the canvas keeps its last frame, rendered once with the note already out of view.
    if (!this.visible && !this.renderedVisible && this.renderTime > 0) return;
    this.renderedVisible = this.visible;
    this.renderTime += dt;
    const rt = this.renderTime;

    const intro = this.reducedMotion ? 1 : clamp01(t / INTRO_SECONDS);
    if (!this.reducedMotion) this.reveal.value = intro < 1 ? -1.75 + easeInOutCubic(intro) * 3.55 : 99;
    const pose = this.pose!;
    const bg = this.bgMaterial.uniforms;
    bg.uTime.value = rt;
    bg.uStringGain.value = pose.strings * easeInOutCubic(clamp01((t - 0.2) / 1.4));
    bg.uGlowGain.value = pose.glow * easeInOutCubic(clamp01(t / 2.2));
    bg.uParallax.value.set(this.pointer.x, -this.pointer.y);
    const glass = this.glassMaterial.uniforms;
    glass.uTime.value = rt;
    glass.uEnvRotation.value = Math.sin(rt * 0.11) * 0.35 + this.pointer.x * 0.3;
    this.finish.uniforms.uTime.value = rt;

    const renderer = this.renderer;
    renderer.setRenderTarget(this.bgTarget);
    renderer.render(this.bgScene, this.camera);
    this.mainScene.background = null;
    this.mainScene.overrideMaterial = this.backMaterial;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.backTarget);
    renderer.render(this.mainScene, this.camera);
    renderer.setClearColor(0x000000, 1);
    this.mainScene.overrideMaterial = null;
    this.mainScene.background = this.bgTarget.texture;
    this.composer.render(dt);
  };
}
