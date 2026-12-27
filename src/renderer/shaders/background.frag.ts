/**
 * Better Lyrics Shaders (Kawarp) Fluid Background Shader.
 *
 * Faithful to `better-lyrics/shaders` & `better-lyrics/kawarp`:
 *  - Album-art path: samples the pre-tinted, Kawase-blurred 128×128 half-float
 *    album field through multi-octave liquid simplex domain warping with cosine
 *    track crossfades, organic breathing scale, vignette, saturation boost, and
 *    highlight-aware auto-dimming.
 *  - Theme fallback path: luminous multi-orb mesh field warped by the exact
 *    same fluid advection field so preset themes share the identical silky motion.
 */
export const BACKGROUND_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_fluidTex;     // Current song tinted + Kawase-blurred album art (RGBA16F)
uniform sampler2D u_prevFluidTex; // Previous song fluid field for cosine crossfade
uniform float u_bgFade;           // 0 = previous song, 1 = current song
uniform float u_hasArt;
uniform float u_useArtBg;
uniform float u_warpIntensity;
uniform float u_saturation;
uniform float u_scale;
uniform float u_autoDim;
uniform vec3 u_tintColor;
uniform float u_tintIntensity;

uniform vec2 u_resolution;
uniform float u_time;             // Smoothly accumulated fluid time (never jumps on speed change)
uniform vec3 u_primary;
uniform vec3 u_secondary;
uniform vec3 u_deep;
uniform float u_brightness;
uniform float u_glowIntensity;
uniform int u_glowMode;           // 0 = soft_haze (Kawarp), 1 = clear_flow, 2 = edge_light

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }

float snoise(vec2 v) {
  const vec4 C = vec4(
    0.211324865405187,
    0.366025403784439,
   -0.577350269189626,
    0.024390243902439
  );
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289(i);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x  = a0.x  * x0.x  + h.x  * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

vec2 rotate2d(vec2 p, float a) {
  float s = sin(a);
  float c = cos(a);
  return mat2(c, -s, s, c) * p;
}

// Compute Kawarp's liquid domain-warped UV coordinates
vec2 computeWarpedUv(vec2 uv, float tSec, float warpAmt) {
  // Subtle breath zoom so both center details and the cover's outer palette stay balanced
  float breath = 1.015 + 0.015 * sin(tSec * 0.42);
  float scale = max(0.5, u_scale * breath);
  vec2 zoomedUv = (uv - 0.5) / scale + 0.5;

  // Aspect-balanced noise space so fluid blobs stay round on widescreen desktops
  float aspect = u_resolution.x / max(1.0, u_resolution.y);
  vec2 p = (zoomedUv - 0.5) * vec2(mix(1.0, aspect, 0.72), 1.0) + 0.5;

  float t = tSec * 0.055;
  vec2 center = zoomedUv - 0.5;
  float centerWeight = 1.0 - smoothstep(0.0, 0.85, length(center));

  // Large-scale sweeping blobs (signature Kawarp motion)
  float n1 = snoise(p * 0.40 + vec2(t, t * 0.72));
  float n2 = snoise(p * 0.40 + vec2(-t * 0.82, t * 0.52) + vec2(50.0, 50.0));

  // Medium-scale organic currents
  float n3 = snoise(p * 0.92 + vec2(t * 1.24, -t * 0.96) + vec2(100.0, 0.0));
  float n4 = snoise(p * 0.92 + vec2(-t * 0.95, t * 1.12) + vec2(0.0, 100.0));

  vec2 baseFlow = vec2(n1 * 0.65 + n3 * 0.35, n2 * 0.65 + n4 * 0.35);

  // Second-order fluid curl advection so color pools swirl & fold smoothly
  float n5 = snoise(p * 0.62 + baseFlow * 0.65 + vec2(t * 0.58, -t * 0.44) + vec2(27.3, 61.8));
  float n6 = snoise(p * 0.62 + baseFlow.yx * 0.65 + vec2(-t * 0.48, t * 0.68) + vec2(84.1, 19.4));

  vec2 warp = mix(baseFlow, vec2(n5, n6), 0.36) * centerWeight;

  // Gentle organic drift rotation so pools slowly orbit
  vec2 drifted = rotate2d(zoomedUv - 0.5, sin(tSec * 0.075) * 0.065) + 0.5;

  return clamp(drifted + warp * (warpAmt * 0.74), 0.004, 0.996);
}

// Sample the pre-tinted Kawase-blurred album art with cosine track crossfade
vec3 sampleKawarpArt(vec2 warpedUv) {
  vec3 cur = texture(u_fluidTex, warpedUv).rgb;
  if (u_bgFade < 0.999) {
    // Cosine easing matching @kawarp/core KAWARP_CROSSFADE_EASING
    float eased = 0.5 - 0.5 * cos(clamp(u_bgFade, 0.0, 1.0) * 3.14159265);
    vec3 prev = texture(u_prevFluidTex, warpedUv).rgb;
    return mix(prev, cur, eased);
  }
  return cur;
}

// Luminous multi-orb fluid field for preset theme colors (warped by identical Kawarp field)
vec3 sampleThemeFluid(vec2 warpedUv, float tSec) {
  float t = tSec * 0.22;
  vec2 c1 = vec2(0.32 + 0.16 * sin(t * 0.85), 0.36 + 0.14 * cos(t * 0.68));
  vec2 c2 = vec2(0.68 + 0.15 * cos(t * 0.74), 0.62 + 0.16 * sin(t * 0.92));
  vec2 c3 = vec2(0.50 + 0.20 * sin(t * 0.58 + 2.1), 0.26 + 0.16 * cos(t * 0.78 + 1.1));
  vec2 c4 = vec2(0.24 + 0.14 * cos(t * 0.63 + 4.2), 0.74 + 0.13 * sin(t * 0.71 + 0.7));

  float w1 = exp(-3.1 * dot(warpedUv - c1, warpedUv - c1));
  float w2 = exp(-2.7 * dot(warpedUv - c2, warpedUv - c2));
  float w3 = exp(-3.5 * dot(warpedUv - c3, warpedUv - c3));
  float w4 = exp(-3.0 * dot(warpedUv - c4, warpedUv - c4));

  vec3 col = u_deep * 0.88;
  col = mix(col, u_secondary, clamp(w2 * 0.92 + w4 * 0.72, 0.0, 1.0));
  col = mix(col, u_primary, clamp(w1 * 0.86 + w3 * 0.68, 0.0, 1.0));

  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  float darkMask = 1.0 - smoothstep(0.0, 0.5, luma);
  col = mix(col, u_tintColor, darkMask * u_tintIntensity);
  return col;
}

void main() {
  vec2 uv = v_uv;
  vec2 centered = (uv - 0.5) * 2.0;
  float warpAmt = clamp(u_warpIntensity, 0.0, 1.5);
  float glowScale = clamp(u_glowIntensity, 0.0, 1.5);

  vec2 warpedUv = computeWarpedUv(uv, u_time, warpAmt);

  float artMix = u_hasArt * u_useArtBg;
  vec3 baseBg;
  if (artMix > 0.999) {
    baseBg = sampleKawarpArt(warpedUv);
  } else if (artMix > 0.001) {
    baseBg = mix(sampleThemeFluid(warpedUv, u_time), sampleKawarpArt(warpedUv), artMix);
  } else {
    baseBg = sampleThemeFluid(warpedUv, u_time);
  }

  vec3 bg = baseBg;

  // @kawarp/core OUTPUT_SHADER vignette: 1.0 - dot(center, center) * 0.3
  vec2 vigCenter = uv - 0.5;
  float vignette = 1.0 - dot(vigCenter, vigCenter) * 0.30;
  bg *= vignette;

  // @kawarp/core saturation boost (default 1.5)
  float saturation = clamp(u_saturation, 0.0, 3.0);
  float gray = dot(bg, vec3(0.299, 0.587, 0.114));
  bg = mix(vec3(gray), bg, saturation);

  if (u_glowMode == 1) {
    // Clear Flow: airy luminous depth lift
    float radial = length(centered);
    bg *= mix(0.92, 1.10, smoothstep(0.15, 1.25, radial) * (0.45 + 0.55 * glowScale * 0.5));
  } else if (u_glowMode == 2) {
    // Edge Light: moody center with vibrant rim glow
    vec2 se = abs(centered * vec2(0.98, 1.0));
    float superDist = pow(pow(se.x, 3.0) + pow(se.y, 3.0), 1.0 / 3.0);
    float rim = smoothstep(0.45, 1.12, superDist);
    bg = mix(bg * 0.34, bg * 1.16, rim * clamp(glowScale, 0.3, 1.2));
  }

  // Apply user brightness + highlight auto-dimming (better-lyrics/shaders artworkBrightness)
  bg *= clamp(u_brightness, 0.25, 1.45) * clamp(u_autoDim, 0.2, 1.0);

  // Soft highlight roll-off so boosted saturated colors stay velvety instead of clipping
  bg = bg / (vec3(1.0) + max(bg - vec3(0.90), vec3(0.0)) * 0.45);

  outColor = vec4(clamp(bg, 0.0, 1.0), 1.0);
}
`;
