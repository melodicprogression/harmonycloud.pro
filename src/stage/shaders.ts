export const MAX_HITS = 4;
export const DROPS = 5;

export const triangleVertex = /* glsl */ `#version 300 es
void main() {
  gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0);
}`;

/** One slice of a tiling 3D Perlin-Worley texture. */
export const noiseFragment = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform float uSlice;
out vec4 outColor;

uvec3 pcg(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 hash(vec3 cell, float period) {
  return vec3(pcg(uvec3(ivec3(mod(cell, period))) + uint(period) * 131u)) / 4294967295.0;
}
float perlin(vec3 p, float period) {
  vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float sum = 0.0;
  for (int n = 0; n < 8; n++) {
    vec3 c = vec3(n & 1, (n >> 1) & 1, n >> 2);
    vec3 w = mix(1.0 - u, u, c);
    sum += w.x * w.y * w.z * dot(normalize(hash(i + c, period) * 2.0 - 1.0), f - c);
  }
  return sum;
}
float worley(vec3 p, float period) {
  vec3 i = floor(p), f = fract(p);
  float nearest = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 c = vec3(x, y, z), d = c + hash(i + c, period) - f;
    nearest = min(nearest, dot(d, d));
  }
  return 1.0 - sqrt(nearest);
}
void main() {
  vec3 p = vec3(gl_FragCoord.xy / 64.0, uSlice);
  float perlinSum = 0.0, amp = 0.6, freq = 4.0;
  for (int i = 0; i < 4; i++) { perlinSum += amp * perlin(p * freq, freq); amp *= 0.5; freq *= 2.0; }
  float billow = worley(p * 4.0, 4.0) * 0.6 + worley(p * 8.0, 8.0) * 0.27 + worley(p * 16.0, 16.0) * 0.13;
  float detail = worley(p * 8.0, 8.0) * 0.5 + worley(p * 16.0, 16.0) * 0.32 + worley(p * 28.0, 28.0) * 0.18;
  outColor = vec4(clamp(0.5 + perlinSum * 0.9, 0.0, 1.0), billow, detail, 1.0);
}`;

/** Volumetric clouds. Writes scattered light, opacity, and opacity in front of the wordmark. */
export const cloudFragment = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler3D uNoise;
uniform sampler2D uHistory;
uniform vec2 uSize;
uniform vec2 uLook;
uniform float uTime, uFrame, uBlend, uPan, uLastPan; // pans are in half-viewport heights
uniform bool uPanorama;
out vec4 outColor;

const vec3 SUN = vec3(0.74, 0.64, 0.2);
const float WORDMARK_DEPTH = 3.1;

float density(vec3 p, bool fine) {
  vec3 q = p + vec3(uTime * 0.035, 0.0, uTime * 0.012);
  float base = texture(uNoise, q * 0.17).g * 0.6 + texture(uNoise, q * 0.27 + 0.37).r * 0.4;
  // A thick deck below, thinning into towers at the sides and open sky above.
  float height = p.y - 0.13 * p.x * p.x / (1.0 + 0.4 * p.x * p.x);
  float cover = mix(0.2, 0.78, smoothstep(1.15, -1.3, height));
  float d = base - 1.0 + cover;
  if (fine && d > -0.05) d -= (1.0 - texture(uNoise, q * 0.8).b) * 0.24 * (1.0 - smoothstep(0.0, 0.5, d));
  return clamp(d * 6.0, 0.0, 1.0);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec3 dir;
  if (uPanorama) {
    float azimuth = uv.x * 6.2831853, polar = (1.0 - uv.y) * 3.1415927;
    dir = vec3(sin(polar) * sin(azimuth), cos(polar), -sin(polar) * cos(azimuth));
  } else {
    vec2 ndc = uv * 2.0 - 1.0 + vec2(0.0, uPan);
    dir = normalize(vec3(ndc.x * uSize.x / uSize.y * 0.56 + uLook.x, ndc.y * 0.56 + 0.06 + uLook.y, -1.0));
  }
  int steps = uPanorama ? 26 : 44;
  float reach = 10.0, start = 1.1;
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uFrame, vec2(0.06711056, 0.00583715))));
  float through = 1.0, light = 0.0, front = 0.0, t = start;
  for (int i = 0; i < steps; i++) {
    float a = (float(i) + jitter) / float(steps);
    float next = start + (reach - start) * a * a;
    float dt = next - t;
    t = next;
    if (t > WORDMARK_DEPTH && front == 0.0) front = 1.0001 - through;
    vec3 p = dir * t;
    float d = density(p, true);
    if (d < 0.004) continue;
    float shade = density(p + SUN * 0.1, true) * 0.14 + density(p + SUN * 0.28, true) * 0.26 + density(p + SUN * 0.65, false) * 0.45 + density(p + SUN * 1.2, false) * 0.5;
    float lit = exp(-shade * 4.2) * 0.9 + exp(-shade * 0.9) * 0.1;
    lit *= 1.0 - 0.3 * exp(-d * 6.0);
    float passed = exp(-d * dt * 5.4);
    light += through * (1.0 - passed) * lit;
    through *= passed;
    if (through < 0.01) { through = 0.0; break; }
  }
  if (front == 0.0) front = 1.0 - through;
  vec4 current = vec4(light, 1.0 - through, front, 1.0);
  vec2 past = uv + vec2(0.0, uPanorama ? 0.0 : (uPan - uLastPan) * 0.5);
  outColor = past.y < 0.0 || past.y > 1.0 ? current : mix(texture(uHistory, past), current, uBlend);
}`;

/** Sky, wordmark, and the chrome note. */
export const stageFragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uClouds, uPanorama, uWordmark;
uniform vec2 uSize;
uniform vec3 uFrom[5], uTo[5];   // zenith, mid, horizon, light, shade
uniform vec4 uWave;              // origin in height units, radius, blend for reflections
uniform vec3 uPage;
uniform float uTime, uFog, uPan, uWordmarkGain;
uniform vec4 uNote;              // world position, scale
uniform mat3 uTurn;
uniform vec4 uHits[${MAX_HITS}]; // note-space origin, age in seconds
uniform vec4 uDrops[${DROPS}];   // note-space center, radius
out vec4 outColor;

const float CAMERA = 9.0, TAN_FOV = 0.2493;
const float PI = 3.1415927;

// --- Sky ---

vec3 gradient(vec3 palette[5], float y) {
  vec3 c = mix(palette[2], palette[1], smoothstep(-0.12, 0.3, y));
  return mix(c, palette[0], smoothstep(0.2, 0.82, y));
}
vec3 paint(vec3 palette[5], float y, vec4 cloud) {
  vec3 c = gradient(palette, y);
  float lit = cloud.r / max(cloud.g, 0.001);
  vec3 body = mix(palette[4], palette[3], smoothstep(0.0, 0.85, lit));
  return mix(c, body, cloud.g);
}

// --- Note ---

vec2 turn(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * h * k / 6.0; }

/** Squared distance to a quadratic Bezier in the plane, and the parameter of the closest point. */
vec2 bezier(vec2 pos, vec2 A, vec2 B, vec2 C) {
  vec2 a = B - A, b = A - 2.0 * B + C, c = a * 2.0, d = A - pos;
  float kk = 1.0 / dot(b, b), kx = kk * dot(a, b), ky = kk * (2.0 * dot(a, a) + dot(d, b)) / 3.0, kz = kk * dot(d, a);
  float p = ky - kx * kx, q = kx * (2.0 * kx * kx - 3.0 * ky) + kz, h = q * q + 4.0 * p * p * p;
  if (h >= 0.0) {
    h = sqrt(h);
    vec2 x = (vec2(h, -h) - q) / 2.0, uv = sign(x) * pow(abs(x), vec2(1.0 / 3.0));
    float t = clamp(uv.x + uv.y - kx, 0.0, 1.0);
    vec2 r = d + (c + b * t) * t;
    return vec2(dot(r, r), t);
  }
  float z = sqrt(-p), v = acos(clamp(q / (p * z * 2.0), -1.0, 1.0)) / 3.0, m = cos(v), n = sin(v) * 1.7320508;
  vec2 t = clamp(vec2(m + m, -n - m) * z - kx, 0.0, 1.0);
  vec2 r0 = d + (c + b * t.x) * t.x, r1 = d + (c + b * t.y) * t.y;
  float d0 = dot(r0, r0), d1 = dot(r1, r1);
  return d0 < d1 ? vec2(d0, t.x) : vec2(d1, t.y);
}

float ellipsoid(vec3 p, vec3 r) {
  float k0 = length(p / r), k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / k1;
}

float note(vec3 p) {
  vec3 h = p - vec3(-0.6, -1.06, 0.0);
  h.xy = turn(h.xy, -0.42);
  float head = ellipsoid(h, vec3(0.74, 0.53, 0.48));

  vec2 s = bezier(p.xy, vec2(-0.07, -0.9), vec2(0.04, 0.2), vec2(0.27, 1.5));
  float stem = sqrt(s.x + p.z * p.z) - mix(0.14, 0.065, s.y * s.y);

  // The flag leaves the stem broad and narrows to a liquid point.
  vec2 f0 = bezier(p.xy, vec2(0.27, 1.5), vec2(0.37, 0.89), vec2(0.86, 0.36));
  vec2 f1 = bezier(p.xy, vec2(0.86, 0.36), vec2(1.33, -0.148), vec2(0.93, -0.8));
  float z = p.z * 1.15;
  float flag0 = sqrt(f0.x + z * z) - mix(0.065, 0.265, sin(min(f0.y, 1.0) * 1.5707963));
  float flag1 = sqrt(f1.x + z * z) - mix(0.265, 0.03, f1.y * f1.y * (1.6 - 0.6 * f1.y));
  float flag = min(flag0, flag1);

  return smin(smin(head, stem, 0.34), flag, 0.3);
}

float scene(vec3 p) {
  float d = note(p);
  for (int i = 0; i < ${DROPS}; i++) d = smin(d, length(p - uDrops[i].xyz) - uDrops[i].w, 0.26);
  return d;
}

vec3 normalAt(vec3 p) {
  const vec2 e = vec2(1.0, -1.0) * 0.03; // wide enough to blend the curvature steps between curves
  vec3 n = normalize(e.xyy * scene(p + e.xyy) + e.yyx * scene(p + e.yyx) + e.yxy * scene(p + e.yxy) + e.xxx * scene(p + e.xxx));
  // Slow liquid drift, then rings from recent strikes.
  vec3 q = p * 2.3 + vec3(0.0, uTime * 0.22, uTime * 0.16);
  n += 0.028 * vec3(sin(q.y + 1.4 * sin(q.z)), sin(q.z * 1.2 + 1.1 * sin(q.x)), sin(q.x * 0.9 + 1.3 * sin(q.y)));
  for (int i = 0; i < ${MAX_HITS}; i++) {
    float age = uHits[i].w;
    if (age > 4.0) continue;
    vec3 away = p - uHits[i].xyz;
    float d = length(away) + 0.001;
    float ring = sin(d * 13.0 - age * 15.0) * smoothstep(0.0, 0.25, age * 1.7 - d + 0.25);
    n += away / d * ring * 0.34 * exp(-age * 1.35 - d * 0.5);
  }
  return normalize(n);
}

/** What the chrome sees: the sky all around, cut by a dark horizon and studio lights. */
vec3 reflection(vec3 r, float lod) {
  vec2 uv = vec2(atan(r.x, -r.z) / (2.0 * PI), 1.0 - acos(clamp(r.y, -1.0, 1.0)) / PI);
  vec4 cloud = textureLod(uPanorama, uv, lod);
  float y = r.y * 0.95 + 0.02;
  vec3 c = mix(paint(uFrom, y, cloud), paint(uTo, y, cloud), uWave.w);
  vec3 deep = mix(uFrom[0], uTo[0], uWave.w);

  float soft = 0.03 * exp2(lod * 0.5);
  float bend = r.y + 0.07 * sin(uv.x * 18.85 + 1.0) + 0.03 * sin(uv.x * 43.98);
  float horizon = smoothstep(-0.34 - soft, -0.27 + soft, bend) * (1.0 - smoothstep(0.02 - soft, 0.1 + soft, bend));
  c = mix(c, deep * 0.1, horizon * 0.96);
  // The camera's side of the room is dark, so the middle of the note keeps its depth.
  float behind = smoothstep(0.35, 0.95, r.z) * smoothstep(-0.55, 0.0, r.y + 0.15);
  c = mix(c, deep * 0.22, behind * 0.9);

  float key = smoothstep(0.07 + soft, -0.03 - soft, length(vec2(max(abs(uv.x - 0.36) - 0.05, 0.0), max(abs(uv.y - 0.74) - 0.05, 0.0))));
  float strip = smoothstep(0.05 + soft, -0.01 - soft, length(vec2(uv.x + 0.33, max(abs(uv.y - 0.62) - 0.16, 0.0))));
  return c + vec3(1.0, 0.98, 0.95) * (key * 1.5 + strip * 1.1);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 ndc = (uv * 2.0 - 1.0) * vec2(uSize.x / uSize.y, 1.0);

  vec3 rd = normalize(vec3(ndc * TAN_FOV, -1.0));
  vec3 ro = (vec3(0.0, 0.0, CAMERA) - uNote.xyz) / uNote.w * uTurn;
  vec3 ray = rd * uTurn;
  float pixel = 2.0 * TAN_FOV / uSize.y;

  // March inside the note's bounding sphere, keeping the closest approach for edge coverage.
  float along = -dot(ro, ray), miss = dot(ro, ro) - along * along;
  float chord = 2.15 * 2.15 - miss;
  float near = 1e3, coverage = 0.0, t = 0.0, tNear = along;
  if (chord > 0.0) {
    float halfChord = sqrt(chord);
    t = along - halfChord;
    float end = along + halfChord, best = 1e3;
    for (int i = 0; i < 72; i++) {
      float d = scene(ro + ray * t);
      float ratio = d / (pixel * t);
      if (ratio < best) { best = ratio; tNear = t; }
      near = min(near, d);
      if (ratio < 0.25 || t > end) break;
      t += d * 0.86;
    }
    coverage = 1.0 - smoothstep(0.25, 1.25, best);
  }

  vec3 p = ro + ray * tNear, n = vec3(0.0, 0.0, 1.0), r = ray, second = ray;
  float bounced = 0.0, facing = 1.0;
  if (coverage > 0.0) {
    n = normalAt(p);
    facing = clamp(-dot(n, ray), 0.0, 1.0);
    r = reflect(ray, n);
    // One bounce, so the head, stem, and flag reflect each other.
    vec3 from = p + n * 0.05;
    float s = 0.04, closest = 1.0, at = 0.0, last = 0.0;
    for (int i = 0; i < 32; i++) {
      float d = scene(from + r * s);
      // Only an approaching ray can hit; a rising one is still leaving its own surface.
      if (d < last && d < closest) { closest = d; at = s; }
      last = d;
      if (d < 0.004 || s > 2.6) break;
      s += max(d, 0.025);
    }
    bounced = 1.0 - smoothstep(0.004, 0.035, closest);
    second = r;
    if (closest < 1.0) {
      vec3 facet = normalAt(from + r * at);
      second = reflect(r, facet);
      bounced *= smoothstep(0.02, 0.45, -dot(r, facet)); // reflected silhouettes are too thin to resolve
    }
  }
  // Read the panorama no sharper than each pixel's reflected footprint.
  float lod = clamp(log2(length(fwidth(r)) * 512.0 / PI), 0.0, 6.0);
  float secondLod = clamp(log2(length(fwidth(second)) * 512.0 / PI), 1.0, 7.0);
  bounced *= 1.0 - smoothstep(5.0, 7.0, secondLod);

  // Backdrop.
  vec4 cloud = texture(uClouds, uv);
  float y = (ndc.y + uPan) * 0.52 + 0.1;
  float reach = length(ndc - uWave.xy) + (cloud.g - 0.5) * 0.22;
  float inside = 1.0 - smoothstep(uWave.z - 0.55, uWave.z, reach);
  vec3 color = mix(paint(uFrom, y, cloud), paint(uTo, y, cloud), inside);
  float crest = exp(-pow((reach - uWave.z + 0.12) * 5.0, 2.0)) * smoothstep(3.6, 0.6, uWave.z);
  color += crest * 0.12;

  float letters = texture(uWordmark, uv + vec2(0.0, uPan * 0.5)).a * uWordmarkGain;
  float shadow = 1.0 - 0.14 * exp(-max(near, 0.0) * 5.0);
  color = mix(color, vec3(shadow), letters * (1.0 - smoothstep(0.05, 0.9, cloud.b)));

  // Page white rises from below as the visitor scrolls.
  float fog = smoothstep(0.0, 0.55, uFog * 1.7 - uv.y + (cloud.g - 0.5) * 0.25 * min(uFog * 4.0, 1.0));
  color = mix(color, uPage, fog * step(0.0001, uFog));

  if (coverage > 0.0) {
    vec3 metal = reflection(uTurn * r, lod);
    if (bounced > 0.0) metal = mix(metal, reflection(uTurn * second, secondLod) * 0.8, bounced);
    float rim = pow(1.0 - facing, 2.5);
    vec3 film = 0.5 + 0.5 * cos(6.2831853 * (facing * 1.3 + vec3(0.0, 0.33, 0.67)));
    metal = mix(metal, metal * (0.72 + 0.7 * film), 0.3 * rim + 0.07);
    metal = metal / (1.0 + max(metal - 0.86, 0.0) * 0.8);
    color = mix(color, metal, coverage);
  }

  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + uTime) * 43758.5453) - 0.5;
  color += grain * 0.012;
  outColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}`;
