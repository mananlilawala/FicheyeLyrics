/**
 * Native-resolution composite + Optical Fisheye Distortion fragment shader.
 *
 * Upsamples the half-res RGBA16F Kawarp background with hardware bilinear filtering,
 * applies Kawarp's 60fps temporal anti-banding dithering + fine film grain, and
 * composites the 100% razor-sharp single-tap fisheye-warped typography.
 */
export const FISHEYE_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_bgTex;
uniform sampler2D u_lyricsTex;
uniform float u_hasLyrics;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_dithering;
uniform float u_grain;
uniform int u_glowMode;

uniform vec2 u_focalPoint;
uniform float u_strength;
uniform float u_radius;

// @kawarp/core OUTPUT_SHADER temporal pixel hash
highp float kawarpHash(highp vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

vec2 fisheyeMap(vec2 uv, float aspect, float strength, float radius) {
  if (strength <= 0.002) return uv;
  vec2 p = (uv - u_focalPoint) * vec2(aspect, 1.0);
  vec2 ep = p * vec2(0.84, 1.06);
  float R = max(0.28, radius);
  float r2 = dot(ep, ep) / (R * R);

  float rClamped = min(r2, 2.2);
  float s = strength * 1.56;
  float k1 = s * 0.68;
  float k2 = s * 0.16;
  float radialScale = 1.0 + k1 * rClamped + k2 * rClamped * rClamped;

  float lensZoom = mix(1.0, 0.88, clamp(strength, 0.0, 1.0));
  vec2 srcP = p * radialScale * lensZoom;
  return srcP / vec2(aspect, 1.0) + u_focalPoint;
}

void main() {
  vec3 bg = texture(u_bgTex, v_uv).rgb;

  // Anti-banding temporal dithering (matching @kawarp/core) + subtle native film grain
  highp vec2 pixelPos = floor(gl_FragCoord.xy);
  highp float ditherNoise = kawarpHash(vec3(pixelPos, floor(u_time * 60.0)));
  float modeGrainMul = u_glowMode == 1 ? 0.45 : (u_glowMode == 2 ? 0.85 : 0.95);
  float totalNoiseAmp = u_dithering + u_grain * modeGrainMul;
  bg = clamp(bg + (ditherNoise - 0.5) * totalNoiseAmp, 0.0, 1.0);

  if (u_hasLyrics > 0.5) {
    float aspect = u_resolution.x / max(1.0, u_resolution.y);
    vec2 srcUv = fisheyeMap(v_uv, aspect, u_strength, u_radius);
    float inBounds =
      step(0.0, srcUv.x) * step(srcUv.x, 1.0) *
      step(0.0, srcUv.y) * step(srcUv.y, 1.0);
    // Single razor-sharp tap — ZERO blur/smear on moving OR settled words!
    vec4 col = texture(u_lyricsTex, clamp(srcUv, 0.001, 0.999)) * inBounds;
    bg = col.rgb + bg * (1.0 - col.a);
  }

  outColor = vec4(bg, 1.0);
}
`;
