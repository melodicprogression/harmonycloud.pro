import {
  HalfFloatType,
  LinearFilter,
  Matrix4,
  NearestFilter,
  NoBlending,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  WebGLRenderer,
} from "three";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";

/**
 * Temporal anti-aliasing for the glass note.
 *
 * The glass shader decides some things per pixel that no analytic filter can smooth: whether a refracted
 * ray exits through one back-face layer or another, whether it's totally internally reflected. Jittering
 * the projection by a sub-pixel offset each frame and accumulating the results supersamples those
 * decisions over time. History is reprojected with per-pixel motion of the rigid note and clipped to the
 * current frame's neighbourhood, so motion and strings don't ghost.
 *
 * Only pixels on (or next to) the note are resolved; the backdrop is analytic, already smooth and full of
 * fast string motion, so it passes through untouched.
 */

/** Halton(2, 3), 8 phases, centred on zero, in pixels. */
export const JITTER = Array.from({ length: 8 }, (_, i) => {
  const halton = (index: number, base: number) => {
    let f = 1, r = 0;
    for (let n = index; n > 0; n = Math.floor(n / base)) {
      f /= base;
      r += f * (n % base);
    }
    return r;
  };
  return new Vector2(halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5);
});

/** Writes screen-space motion (current minus previous, uv units) and coverage for the note. */
export function createMotionMaterial(reveal: { value: number }) {
  return new ShaderMaterial({
    uniforms: {
      uReveal: reveal,
      uCurrMVP: { value: new Matrix4() },
      uPrevMVP: { value: new Matrix4() },
    },
    vertexShader: /* glsl */ `
      uniform mat4 uCurrMVP;
      uniform mat4 uPrevMVP;
      varying vec4 vCurr;
      varying vec4 vPrev;
      varying float vObjY;
      void main() {
        vObjY = position.y;
        vCurr = uCurrMVP * vec4(position, 1.0);
        vPrev = uPrevMVP * vec4(position, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uReveal;
      varying vec4 vCurr;
      varying vec4 vPrev;
      varying float vObjY;
      void main() {
        if (vObjY > uReveal) discard;
        vec2 motion = (vCurr.xy / vCurr.w - vPrev.xy / vPrev.w) * 0.5;
        gl_FragColor = vec4(motion, gl_FragCoord.z, 1.0);
      }
    `,
  });
}

const resolveFragment = /* glsl */ `
  uniform sampler2D tCurrent;
  uniform sampler2D tHistory;
  uniform sampler2D tMotion;
  uniform vec2 uTexel;
  uniform float uBlend;
  uniform float uReset;
  varying vec2 vUv;

  // Work in a compressed space so one hot sample can't dominate the clip box or the blend (Karis 2014).
  float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
  vec3 compress(vec3 c) { return c / (1.0 + luma(c)); }
  vec3 expand(vec3 c) { return c / max(1.0 - luma(c), 1e-4); }
  vec3 toYCoCg(vec3 c) { return vec3(0.25 * c.r + 0.5 * c.g + 0.25 * c.b, 0.5 * c.r - 0.5 * c.b, -0.25 * c.r + 0.5 * c.g - 0.25 * c.b); }
  vec3 fromYCoCg(vec3 c) { return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }

  // 5-tap Catmull-Rom history fetch: bilinear reprojection would soften the glass a little more every frame.
  vec3 historyCatmullRom(vec2 uv) {
    vec2 size = 1.0 / uTexel;
    vec2 pos = uv * size;
    vec2 c = floor(pos - 0.5) + 0.5;
    vec2 f = pos - c;
    vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
    vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
    vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
    vec2 w3 = f * f * (-0.5 + 0.5 * f);
    vec2 w12 = w1 + w2;
    vec2 t0 = (c - 1.0) * uTexel, t3 = (c + 2.0) * uTexel, t12 = (c + w2 / w12) * uTexel;
    vec3 r = texture2D(tHistory, vec2(t12.x, t0.y)).rgb * (w12.x * w0.y)
           + texture2D(tHistory, vec2(t0.x, t12.y)).rgb * (w0.x * w12.y)
           + texture2D(tHistory, t12).rgb * (w12.x * w12.y)
           + texture2D(tHistory, vec2(t3.x, t12.y)).rgb * (w3.x * w12.y)
           + texture2D(tHistory, vec2(t12.x, t3.y)).rgb * (w12.x * w3.y);
    float wsum = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
    return max(r / wsum, 0.0);
  }

  void main() {
    vec3 current = texture2D(tCurrent, vUv).rgb;

    // Dilate coverage and take the motion of the nearest note fragment in the 3x3, so silhouettes
    // reproject with the note rather than with the static backdrop.
    float coverage = 0.0, nearest = 2.0;
    vec2 motion = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec4 m = texture2D(tMotion, vUv + vec2(x, y) * uTexel);
      if (m.a > 0.0 && m.b < nearest) { nearest = m.b; motion = m.rg; }
      coverage = max(coverage, m.a);
    }
    if (coverage == 0.0) { gl_FragColor = vec4(current, 0.0); return; }

    // Variance clip box of the current frame's 3x3 neighbourhood.
    vec3 m1 = vec3(0.0), m2 = vec3(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec3 s = toYCoCg(compress(texture2D(tCurrent, vUv + vec2(x, y) * uTexel).rgb));
      m1 += s; m2 += s * s;
    }
    m1 /= 9.0;
    vec3 sigma = sqrt(max(m2 / 9.0 - m1 * m1, 0.0));
    vec3 boxMin = m1 - sigma * 1.1, boxMax = m1 + sigma * 1.1;

    vec2 prevUv = vUv - motion;
    vec4 prevRaw = texture2D(tHistory, prevUv);
    bool offscreen = any(lessThan(prevUv, vec2(0.0))) || any(greaterThan(prevUv, vec2(1.0)));
    if (uReset > 0.5 || offscreen) { gl_FragColor = vec4(current, 1.0); return; }

    vec3 hist = toYCoCg(compress(historyCatmullRom(prevUv)));
    // Clip toward the box centre (not a per-axis clamp) so hue doesn't shift.
    vec3 d = hist - m1;
    vec3 e = max(abs(d) / max(boxMax - m1, 1e-5), vec3(1.0));
    hist = m1 + d / max(e.x, max(e.y, e.z));

    vec3 cur = toYCoCg(compress(current));
    // Freshly uncovered note pixels (no history on the note last frame) converge faster.
    float blend = prevRaw.a > 0.0 ? uBlend : max(uBlend, 0.5);
    vec3 outColor = expand(fromYCoCg(mix(hist, cur, blend)));
    gl_FragColor = vec4(outColor, 1.0);
  }
`;

const copyFragment = /* glsl */ `
  uniform sampler2D tSource;
  varying vec2 vUv;
  void main() { gl_FragColor = vec4(texture2D(tSource, vUv).rgb, 1.0); }
`;

const vertex = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export class TemporalResolvePass extends Pass {
  /** Set for one frame to drop history (resize, first frame, after the canvas was hidden). */
  reset = true;
  private history = [this.makeTarget(), this.makeTarget()];
  private index = 0;
  private resolve: FullScreenQuad;
  private copy: FullScreenQuad;

  constructor(private readonly motion: WebGLRenderTarget, blend = 0.1) {
    super();
    this.resolve = new FullScreenQuad(
      new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: resolveFragment,
        blending: NoBlending,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          tCurrent: { value: null },
          tHistory: { value: null },
          tMotion: { value: motion.texture },
          uTexel: { value: new Vector2() },
          uBlend: { value: blend },
          uReset: { value: 1 },
        },
      }),
    );
    this.copy = new FullScreenQuad(
      new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: copyFragment,
        blending: NoBlending,
        depthTest: false,
        depthWrite: false,
        uniforms: { tSource: { value: null } },
      }),
    );
  }

  private makeTarget() {
    return new WebGLRenderTarget(1, 1, {
      type: HalfFloatType,
      depthBuffer: false,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    });
  }

  setSize(width: number, height: number) {
    for (const target of this.history) target.setSize(width, height);
    (this.resolve.material as ShaderMaterial).uniforms.uTexel.value.set(1 / width, 1 / height);
    this.reset = true;
  }

  render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget) {
    const previous = this.history[this.index];
    const next = this.history[1 - this.index];
    const uniforms = (this.resolve.material as ShaderMaterial).uniforms;
    uniforms.tCurrent.value = readBuffer.texture;
    uniforms.tHistory.value = previous.texture;
    uniforms.uReset.value = this.reset ? 1 : 0;
    renderer.setRenderTarget(next);
    this.resolve.render(renderer);
    (this.copy.material as ShaderMaterial).uniforms.tSource.value = next.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.copy.render(renderer);
    this.index = 1 - this.index;
    this.reset = false;
  }

  dispose() {
    for (const target of this.history) target.dispose();
    (this.resolve.material as ShaderMaterial).dispose();
    (this.copy.material as ShaderMaterial).dispose();
    this.resolve.dispose();
    this.copy.dispose();
  }
}

export const MOTION_TARGET_OPTIONS = {
  type: HalfFloatType,
  minFilter: NearestFilter,
  magFilter: NearestFilter,
} as const;
