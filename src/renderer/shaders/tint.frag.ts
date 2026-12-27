/**
 * Pre-blur dark-area tint shader (faithful to `better-lyrics/kawarp`).
 * Runs once per album-art change before Kawase blur so deep indigo-slate
 * shadows diffuse organically into surrounding color pools.
 */
export const TINT_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_tex;
uniform vec3 u_tintColor;
uniform float u_tintIntensity;
uniform float u_flipY;

void main() {
  vec2 uv = vec2(v_uv.x, u_flipY > 0.5 ? 1.0 - v_uv.y : v_uv.y);
  vec4 color = texture(u_tex, clamp(uv, 0.002, 0.998));

  float luma = dot(color.rgb, vec3(0.299, 0.587, 0.114));
  // darkMask: 1.0 for pure black, 0.0 for luma >= 0.5
  float darkMask = 1.0 - smoothstep(0.0, 0.5, luma);
  color.rgb = mix(color.rgb, u_tintColor, darkMask * u_tintIntensity);

  outColor = vec4(color.rgb, 1.0);
}
`;
