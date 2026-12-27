/**
 * Kawase blur fragment shader (matching `better-lyrics/kawarp`).
 * Runs through a 128×128 half-float ping-pong framebuffer ONLY when album art changes.
 */
export const KAWASE_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_tex;
uniform vec2 u_texelSize;
uniform float u_offset;

void main() {
  vec2 d = u_texelSize * u_offset;

  vec4 c = texture(u_tex, clamp(v_uv + vec2(-d.x, -d.y), 0.002, 0.998));
  c += texture(u_tex, clamp(v_uv + vec2( d.x, -d.y), 0.002, 0.998));
  c += texture(u_tex, clamp(v_uv + vec2(-d.x,  d.y), 0.002, 0.998));
  c += texture(u_tex, clamp(v_uv + vec2( d.x,  d.y), 0.002, 0.998));
  outColor = c * 0.25;
}
`;
