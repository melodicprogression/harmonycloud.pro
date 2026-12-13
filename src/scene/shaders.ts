/** GLSL for the glass-note scene: background, back-face buffer, glass surface and finishing pass. */

export const STRING_COUNT = 5;
export const STRING_MODES = 6;

const common = /* glsl */ `
  #define PI 3.141592653589793

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float hash13(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
  }

  float fbm2(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; }
    return v;
  }

  float noise3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);
    float n000 = hash13(i), n100 = hash13(i + vec3(1, 0, 0)), n010 = hash13(i + vec3(0, 1, 0)), n110 = hash13(i + vec3(1, 1, 0));
    float n001 = hash13(i + vec3(0, 0, 1)), n101 = hash13(i + vec3(1, 0, 1)), n011 = hash13(i + vec3(0, 1, 1)), n111 = hash13(i + vec3(1, 1, 1));
    return mix(mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y), mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y), u.z);
  }

  // Brand spectrum, linear RGB: cyan -> electric blue -> violet -> magenta.
  vec3 brand(float t) {
    vec3 c0 = vec3(0.10, 0.62, 1.00);
    vec3 c1 = vec3(0.12, 0.22, 1.00);
    vec3 c2 = vec3(0.36, 0.10, 1.00);
    vec3 c3 = vec3(0.92, 0.16, 0.95);
    t = clamp(t, 0.0, 1.0) * 3.0;
    return t < 1.0 ? mix(c0, c1, t) : t < 2.0 ? mix(c1, c2, t - 1.0) : mix(c2, c3, t - 2.0);
  }
`;

export const fullscreenVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const backgroundFragment = /* glsl */ `
  ${common}
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uDpr;
  uniform vec2 uStaff;          // center-line y and line spacing (device px, origin bottom-left)
  uniform float uStringGain;
  uniform float uModes[${STRING_COUNT * STRING_MODES}];
  uniform float uEnergy[${STRING_COUNT}];
  uniform vec3 uGlow;           // center x, center y, radius (device px)
  uniform float uGlowGain;
  uniform vec2 uParallax;

  void main() {
    vec2 frag = gl_FragCoord.xy;
    vec3 col = vec3(0.0016, 0.0015, 0.003);

    // Luminous cloud behind the note: two-level domain-warped fbm.
    vec2 g = (frag - uGlow.xy) / uGlow.z;
    float halo = exp(-dot(g, g) * 1.15);
    float t = uTime * 0.018;
    vec2 np = frag / uResolution.y * 1.7;
    float warp = fbm2(np * 1.3 + vec2(t, -t));
    float cloud = fbm2(np + vec2(warp * 1.5, warp * 0.9) + vec2(-t * 0.7, t * 0.4));
    vec3 cloudTint = mix(vec3(0.02, 0.09, 0.42), vec3(0.32, 0.04, 0.46), smoothstep(0.35, 0.75, cloud));
    col += cloudTint * cloud * cloud * halo * 0.11 * uGlowGain;
    col += vec3(0.0025, 0.0035, 0.014) * halo * uGlowGain;

    // Staff strings: modal sum of a plucked ideal string, y(x) = sum a_n sin(n pi x).
    float span = uResolution.x + 2.0 * uStaff.y;
    float xs = (frag.x + uStaff.y) / span;
    float s1 = sin(PI * xs), c1 = cos(PI * xs);
    float sn[${STRING_MODES}], cn[${STRING_MODES}];
    sn[0] = s1; cn[0] = c1;
    for (int k = 1; k < ${STRING_MODES}; k++) {
      sn[k] = sn[k - 1] * c1 + cn[k - 1] * s1;
      cn[k] = cn[k - 1] * c1 - sn[k - 1] * s1;
    }
    float along = (frag.x - uGlow.x) / uResolution.x;
    float focus = 0.03 + 0.97 * exp(-along * along * 11.0);
    for (int s = 0; s < ${STRING_COUNT}; s++) {
      float y = 0.0, dy = 0.0;
      for (int k = 0; k < ${STRING_MODES}; k++) {
        float a = uModes[s * ${STRING_MODES} + k];
        y += a * sn[k];
        dy += a * float(k + 1) * PI * cn[k];
      }
      float slope = dy / span;
      float d = abs(frag.y - uStaff.x - (float(s) - 2.0) * uStaff.y - y) / sqrt(1.0 + slope * slope) / uDpr;
      float e = uEnergy[s];
      float core = exp(-d * d * 1.6);
      float glow = exp(-d / 2.0) * 0.1 + exp(-d / 10.0) * 0.03;
      vec3 tint = brand(xs * 0.9 + float(s) * 0.025);
      col += tint * (core * (0.9 + 3.5 * e) + glow * (1.0 + 3.0 * e)) * (focus + e * 0.5) * uStringGain;
    }

    // Out-of-focus dust: sparse discs with brighter rims, three parallax layers.
    for (int layer = 0; layer < 3; layer++) {
      float fl = float(layer);
      float cell = (150.0 + fl * 110.0) * uDpr;
      vec2 p = (frag + uParallax * (10.0 + fl * 18.0) * uDpr) / cell + vec2(fl * 7.31, -uTime * (0.010 + fl * 0.006));
      vec2 id = floor(p), f = fract(p);
      float h = hash12(id + fl * 13.7);
      if (h < 0.8) continue;
      vec2 c = vec2(hash12(id + 2.1), hash12(id + 5.3)) * 0.6 + 0.2;
      float r = mix(0.05, 0.14, hash12(id + 8.9));
      float d = length(f - c);
      float disc = 1.0 - smoothstep(r * 0.86, r, d);
      float rim = smoothstep(r * 0.5, r * 0.95, d) * disc;
      float twinkle = 0.55 + 0.45 * sin(uTime * (0.35 + h) + h * 40.0);
      col += brand(hash12(id + 4.4)) * (disc * 0.025 + rim * 0.035) * twinkle * (0.3 + 0.7 * halo) * (0.6 + fl * 0.4);
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const noteVertex = /* glsl */ `
  varying vec3 vViewPos;
  varying vec3 vViewNormal;
  varying vec3 vObjPos;
  void main() {
    vObjPos = position;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mv.xyz;
    vViewNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mv;
  }
`;

export const backFaceFragment = /* glsl */ `
  uniform float uReveal;
  varying vec3 vViewPos;
  varying vec3 vViewNormal;
  varying vec3 vObjPos;
  void main() {
    if (vObjPos.y > uReveal) discard;
    gl_FragColor = vec4(normalize(vViewNormal), -vViewPos.z);
  }
`;

export const glassFragment = /* glsl */ `
  ${common}
  // Pixel-footprint prefilter width (1 = one pixel). Larger is cleaner but dims thin glints.
  uniform float uFootprintScale;
  uniform int uSpectralSamples;
  // Upper bound on backdrop blur, so a discontinuity in the refracted ray can't pull in the whole mip chain.
  #define MAX_BG_BLUR_PX 48.0
  uniform mat4 projectionMatrix;
  uniform sampler2D uBackTex;
  uniform sampler2D uBgTex;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uIor;
  uniform float uDispersion;
  uniform vec3 uAbsorption;
  uniform float uFilmIor;
  uniform vec2 uFilmRange;      // thin-film thickness range, nm
  uniform float uFilmStrength;
  uniform float uEnvRotation;
  uniform float uBgDepth;
  uniform float uReveal;
  uniform float uEnvGain;
  uniform mat4 uBgProjection;   // unjittered projection: the backdrop texture is laid out on the unjittered grid

  varying vec3 vViewPos;
  varying vec3 vViewNormal;
  varying vec3 vObjPos;

  vec3 toWorld(vec3 v) { return transpose(mat3(viewMatrix)) * v; }

  vec2 viewToUv(vec3 p) {
    vec4 c = projectionMatrix * vec4(p, 1.0);
    return c.xy / c.w * 0.5 + 0.5;
  }

  // Rectangular softbox seen along direction dir (gnomonic projection onto the light plane).
  // foot is the angular half-width of the pixel's ray cone. The box is convolved with it (grown, and
  // dimmed to keep its energy) so a light thinner than a pixel's footprint can't alias into sparkles.
  float softbox(vec3 dir, float foot, vec3 axis, vec2 halfSize, float soft) {
    float d = dot(dir, axis);
    if (d <= 0.0) return 0.0;
    vec3 right = normalize(cross(abs(axis.y) > 0.95 ? vec3(0, 0, 1) : vec3(0, 1, 0), axis));
    vec3 up = cross(axis, right);
    vec2 p = vec2(dot(dir, right), dot(dir, up)) / d;
    vec2 size = halfSize + foot;
    vec2 q = abs(p) - size;
    float box = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    float falloff = 1.0 - 0.35 * dot(p / size, p / size);
    float energy = (halfSize.x * halfSize.y) / (size.x * size.y);
    float edge = soft + foot;
    return (1.0 - smoothstep(-edge, edge, box)) * max(falloff, 0.4) * energy;
  }

  // Analytic HDR studio: key softbox, cyan and magenta strip lights, violet floor bar, deep-blue back panel.
  vec3 envLight(vec3 dir, float foot) {
    float c = cos(uEnvRotation), s = sin(uEnvRotation);
    dir = vec3(c * dir.x + s * dir.z, dir.y, -s * dir.x + c * dir.z);
    vec3 col = vec3(0.004, 0.005, 0.016) * smoothstep(-0.4, 1.0, dir.y);
    col += softbox(dir, foot, normalize(vec3(-0.5, 0.78, 0.5)), vec2(0.34, 0.19), 0.05) * vec3(9.0, 10.5, 13.0);
    col += softbox(dir, foot, normalize(vec3(-0.78, 0.12, -0.62)), vec2(0.14, 1.1), 0.1) * vec3(0.3, 3.8, 6.5);
    col += softbox(dir, foot, normalize(vec3(0.78, 0.05, -0.62)), vec2(0.14, 1.1), 0.1) * vec3(5.0, 0.6, 6.5);
    col += softbox(dir, foot, normalize(vec3(-1.0, 0.1, 0.1)), vec2(0.2, 0.9), 0.15) * vec3(0.15, 1.6, 2.8);
    col += softbox(dir, foot, normalize(vec3(1.0, -0.1, 0.05)), vec2(0.2, 0.9), 0.15) * vec3(2.2, 0.3, 2.8);
    col += softbox(dir, foot, normalize(vec3(-0.35, -0.75, 0.6)), vec2(0.75, 0.3), 0.25) * vec3(1.5, 0.3, 3.2);
    col += softbox(dir, foot, normalize(vec3(-0.75, 0.3, 0.6)), vec2(0.4, 0.5), 0.3) * vec3(0.15, 1.2, 2.4);
    col += softbox(dir, foot, normalize(vec3(0.62, 0.5, 0.6)), vec2(0.04, 0.38), 0.03) * vec3(3.0, 3.6, 7.0);
    col += softbox(dir, foot, normalize(vec3(0.0, 0.25, -1.0)), vec2(0.9, 0.55), 0.4) * vec3(0.03, 0.04, 0.2);
    return col * uEnvGain;
  }

  // Where a ray leaving the glass meets the backdrop plane, as backdrop-texture uv (unjittered projection).
  vec2 backdropUv(vec3 origin, vec3 dir) {
    vec3 hit = origin + dir * ((-uBgDepth - origin.z) / min(dir.z, -1e-3));
    vec4 c = uBgProjection * vec4(hit, 1.0);
    return c.xy / c.w * 0.5 + 0.5;
  }

  // Screen-space uv gradients, clamped so a discontinuity can't pull in the whole mip chain.
  void clampedGrad(vec2 uv, out vec2 gx, out vec2 gy) {
    gx = dFdx(uv); gy = dFdy(uv);
    float maxLen = MAX_BG_BLUR_PX / uResolution.y;
    float len = max(length(gx), length(gy));
    if (len > maxLen) { gx *= maxLen / len; gy *= maxLen / len; }
  }

  // What a ray leaving the glass sees: the backdrop plane behind the note, plus the studio.
  // The backdrop is mip-filtered over the pixel's footprint (gx, gy) so the thin staff strings,
  // squeezed by refraction, blur instead of breaking into dots.
  vec3 sceneRadiance(vec3 origin, vec3 dir, float foot, vec2 gx, vec2 gy) {
    vec3 col = envLight(toWorld(dir), foot) * 0.3;
    if (dir.z < -1e-3) {
      vec2 uv = backdropUv(origin, dir);
      vec2 edge = smoothstep(vec2(0.0), vec2(0.04), uv) * smoothstep(vec2(1.0), vec2(0.96), uv);
      col += textureGrad(uBgTex, clamp(uv, 0.0, 1.0), gx, gy).rgb * edge.x * edge.y;
    }
    return col;
  }

  // Angular half-width of a pixel's cone around unit direction d.
  float footprint(vec3 d) {
    return min(uFootprintScale * 0.5 * (length(dFdx(d)) + length(dFdy(d))), 1.5);
  }

  // Bilinear back-face sample (normal, depth) that ignores empty texels; a = 0 where there is no back face.
  vec4 backSample(vec2 uv) {
    vec2 size = vec2(textureSize(uBackTex, 0));
    vec2 st = uv * size - 0.5;
    ivec2 i0 = ivec2(floor(st));
    vec2 f = fract(st);
    vec4 acc = vec4(0.0);
    float wsum = 0.0;
    for (int k = 0; k < 4; k++) {
      ivec2 o = ivec2(k & 1, k >> 1);
      vec4 b = texelFetch(uBackTex, clamp(i0 + o, ivec2(0), ivec2(size) - 1), 0);
      float w = (o.x == 1 ? f.x : 1.0 - f.x) * (o.y == 1 ? f.y : 1.0 - f.y) * step(1e-4, b.a);
      acc += b * w;
      wsum += w;
    }
    return wsum > 1e-4 ? vec4(normalize(acc.xyz), acc.a / wsum) : vec4(0.0);
  }

  float fresnelSchlick(float cosTheta, float n1, float n2) {
    float r0 = (n1 - n2) / (n1 + n2);
    r0 *= r0;
    return r0 + (1.0 - r0) * pow(1.0 - cosTheta, 5.0);
  }

  // Airy reflectance of a single thin film (air / film / glass), polarization-averaged.
  float thinFilm(float cos0, float lambda, float d) {
    float n0 = 1.0, n1 = uFilmIor, n2 = uIor;
    float sin0sq = 1.0 - cos0 * cos0;
    float cos1 = sqrt(max(1.0 - sin0sq / (n1 * n1), 0.0));
    float cos2 = sqrt(max(1.0 - sin0sq / (n2 * n2), 0.0));
    float r01s = (n0 * cos0 - n1 * cos1) / (n0 * cos0 + n1 * cos1);
    float r12s = (n1 * cos1 - n2 * cos2) / (n1 * cos1 + n2 * cos2);
    float r01p = (n1 * cos0 - n0 * cos1) / (n1 * cos0 + n0 * cos1);
    float r12p = (n2 * cos1 - n1 * cos2) / (n2 * cos1 + n1 * cos2);
    float cphi = cos(4.0 * PI * n1 * d * cos1 / lambda);
    float rs = (r01s * r01s + r12s * r12s + 2.0 * r01s * r12s * cphi) / (1.0 + r01s * r01s * r12s * r12s + 2.0 * r01s * r12s * cphi);
    float rp = (r01p * r01p + r12p * r12p + 2.0 * r01p * r12p * cphi) / (1.0 + r01p * r01p * r12p * r12p + 2.0 * r01p * r12p * cphi);
    return 0.5 * (rs + rp);
  }

  // Approximate CIE response of a wavelength (nm) in linear RGB.
  vec3 spectralWeight(float l) {
    float r = exp(-pow((l - 605.0) / 48.0, 2.0)) + 0.22 * exp(-pow((l - 435.0) / 22.0, 2.0));
    float g = exp(-pow((l - 545.0) / 44.0, 2.0));
    float b = exp(-pow((l - 452.0) / 34.0, 2.0));
    return vec3(r, g, b);
  }

  // Cauchy dispersion around uIor at 550 nm.
  float iorAt(float lambda) {
    float um = lambda * 1e-3;
    return uIor + uDispersion * (1.0 / (um * um) - 3.3058);
  }

  void main() {
    // Reveal clipping is applied at the end: derivatives below need the whole 2x2 quad alive.
    bool hidden = vObjPos.y > uReveal;

    vec3 N = normalize(vViewNormal);
    vec3 V = normalize(-vViewPos);
    vec3 I = -V;
    float cosI = clamp(dot(N, V), 1e-4, 1.0);

    // Screen-space march along the refracted ray against the back-face depth buffer.
    vec2 uv0 = gl_FragCoord.xy / uResolution;
    vec4 back0 = texture2D(uBackTex, uv0);
    float frontDepth = -vViewPos.z;
    float viewThickness = back0.a > frontDepth ? back0.a - frontDepth : 0.04;
    vec3 T = refract(I, N, 1.0 / uIor);
    float maxDist = viewThickness * 2.2 + 0.08;
    float lo = 0.0, hi = maxDist;
    vec4 lastInside = back0.a > frontDepth ? back0 : vec4(N, 0.0);
    for (int i = 1; i <= 12; i++) {
      float t = maxDist * float(i) / 12.0;
      vec3 P = vViewPos + T * t;
      vec4 b = texture2D(uBackTex, viewToUv(P));
      if (b.a == 0.0 || -P.z >= b.a) { hi = t; break; }
      lo = t;
      lastInside = b;
    }
    // Refine on the filtered surface: bisection, then a secant step for a continuous exit point.
    for (int j = 0; j < 5; j++) {
      float mid = 0.5 * (lo + hi);
      vec3 P = vViewPos + T * mid;
      vec4 b = backSample(viewToUv(P));
      if (b.a == 0.0 || -P.z >= b.a) hi = mid; else { lo = mid; lastInside = b; }
    }
    vec3 Plo = vViewPos + T * lo, Phi = vViewPos + T * hi;
    vec4 bLo = backSample(viewToUv(Plo)), bHi = backSample(viewToUv(Phi));
    float fLo = -Plo.z - bLo.a, fHi = -Phi.z - bHi.a;
    float path = (bLo.a > 0.0 && bHi.a > 0.0 && fLo < 0.0 && fHi > fLo) ? mix(lo, hi, clamp(fLo / (fLo - fHi), 0.0, 1.0)) : hi;
    vec4 exitSample = backSample(viewToUv(vViewPos + T * path));
    vec3 Nb = exitSample.a > 0.0 ? exitSample.xyz : normalize(lastInside.xyz);

    // Pixel footprints, measured on the center wavelength in uniform control flow and shared by all
    // spectral samples: the reflected ray, the ray bounced off the back face, the ray leaving it.
    vec3 R = reflect(I, N);
    vec3 innerDir = reflect(T, -Nb);
    vec3 exitPos = vViewPos + T * path;
    float cosB = dot(T, -Nb);
    float kC = 1.0 - uIor * uIor * (1.0 - cosB * cosB);   // > 0: the ray escapes, <= 0: internal reflection
    vec3 T2 = refract(T, -Nb, uIor);
    float footR = footprint(R);
    float footInner = footprint(innerDir);
    float footT = footprint(kC > 0.0 ? T2 : innerDir);
    vec2 gxR, gyR, gxT, gyT;
    clampedGrad(backdropUv(vViewPos, R), gxR, gyR);
    clampedGrad(backdropUv(exitPos, kC > 0.0 ? T2 : vec3(0.0, 0.0, -1.0)), gxT, gyT);
    // Total internal reflection fades in over about one pixel instead of flipping per pixel.
    float tirRamp = max(fwidth(kC), 1e-3);

    // Thin-film thickness drifts like an oil slick over the surface.
    float film = noise3(vObjPos * 1.6 + vec3(0.0, uTime * 0.05, uTime * 0.03));
    film = mix(film, noise3(vObjPos * 3.7 - vec3(uTime * 0.04)), 0.35);
    float filmNm = mix(uFilmRange.x, uFilmRange.y, film);

    vec3 reflected = sceneRadiance(vViewPos, R, footR, gxR, gyR);
    vec3 absorb = exp(-uAbsorption * path);

    vec3 color = vec3(0.0), weightSum = vec3(0.0);
    for (int k = 0; k < uSpectralSamples; k++) {
      float lambda = mix(400.0, 700.0, (float(k) + 0.5) / float(uSpectralSamples));
      vec3 w = spectralWeight(lambda);
      float n = iorAt(lambda);
      float Fr = mix(fresnelSchlick(cosI, 1.0, n), thinFilm(cosI, lambda, filmNm), uFilmStrength);

      vec3 t1 = refract(I, N, 1.0 / n);
      vec3 exitK = vViewPos + t1 * path;
      float cb = dot(t1, -Nb);
      float kk = 1.0 - n * n * (1.0 - cb * cb);
      vec3 inner = envLight(toWorld(reflect(t1, -Nb)), footInner);
      vec3 transmitted = inner * 0.8;
      float escape = smoothstep(0.0, tirRamp, kk);
      if (escape > 0.0) {
        vec3 t2 = refract(t1, -Nb, n);
        float Fb = fresnelSchlick(clamp(dot(t2, Nb), 0.0, 1.0), 1.0, n);
        transmitted = mix(transmitted, sceneRadiance(exitK, t2, footT, gxT, gyT) * (1.0 - Fb) + inner * Fb, escape);
      }
      color += w * (reflected * Fr + transmitted * absorb * (1.0 - Fr));
      weightSum += w;
    }
    color /= weightSum;

    // Reveal: a bright scan line sweeps up the note as it materializes.
    float band = exp(-pow((uReveal - vObjPos.y) / 0.05, 2.0));
    color += brand(0.5 + 0.5 * vObjPos.x) * band * 6.0;

    if (hidden) discard;
    gl_FragColor = vec4(color, 1.0);
  }
`;

export const finishFragment = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uAberration;
  uniform float uGrain;
  uniform float uVignette;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

  void main() {
    vec2 d = vUv - 0.5;
    vec2 off = d * dot(d, d) * uAberration;
    vec3 col = vec3(texture2D(tDiffuse, vUv - off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv + off).b);
    vec2 a = d * vec2(uResolution.x / uResolution.y, 1.0);
    col *= mix(1.0, smoothstep(1.05, 0.25, length(a)), uVignette);
    float seed = fract(uTime * 0.618);
    float n = hash(gl_FragCoord.xy + seed * 91.7) + hash(gl_FragCoord.xy * 1.37 + seed * 47.3) - 1.0;
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col += n * (uGrain * (0.35 + 0.65 * smoothstep(0.0, 0.35, luma)) + 1.0 / 255.0);
    gl_FragColor = vec4(col, 1.0);
  }
`;
