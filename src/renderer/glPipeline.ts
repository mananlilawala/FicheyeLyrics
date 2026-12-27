import type { GlowMode } from "../types";
import { BACKGROUND_FRAG_SRC } from "./shaders/background.frag";
import { FISHEYE_FRAG_SRC } from "./shaders/fisheye.frag";
import { FULLSCREEN_VERT_SRC } from "./shaders/fullscreen.vert";
import { KAWASE_FRAG_SRC } from "./shaders/kawase.frag";
import { TINT_FRAG_SRC } from "./shaders/tint.frag";

export interface BackgroundParams {
  timeSec: number;
  wallTimeSec?: number;
  bgPrimary: [number, number, number];
  bgSecondary: [number, number, number];
  bgDeep: [number, number, number];
  brightness: number;
  glowIntensity: number;
  grainStrength: number;
  particleIntensity: number;
  glowMode: GlowMode;
  useAlbumArtBg: boolean;
  bgBlurStrength: number;
  warpIntensity: number;
  animationSpeed: number;
  isFisheye: boolean;
  saturation?: number;
  scale?: number;
  dithering?: number;
  tintColor?: [number, number, number];
  tintIntensity?: number;
}

export interface FisheyeParams {
  focalPoint: [number, number];
  strength: number;
  radius: number;
  transitionBlur: number;
  motionDir: number;
  blurIntensity: number;
}

export function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [0.5, 0.3, 0.7];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// Matches @kawarp/core BLUR_SIZE = 128
const FLUID_SIZE = 128;
const BRIGHTNESS_SAMPLE_SIZE = 32;
const HIGHLIGHT_PERCENTILE = 0.9;
const AUTO_DIM_STRENGTH = 0.3; // Matches better-lyrics/shaders autoDimStrength default

export class GLPipeline {
  public readonly maxTextureSize: number;
  private gl: WebGL2RenderingContext;
  private halfFloatColorTargets: boolean;
  private quadBuf: WebGLBuffer;

  private tintProgram: WebGLProgram;
  private kawaseProgram: WebGLProgram;
  private bgProgram: WebGLProgram;
  private fishProgram: WebGLProgram;

  private artTex: WebGLTexture;
  private fluidTexA: WebGLTexture;
  private fluidTexB: WebGLTexture;
  private fluidFboA: WebGLFramebuffer;
  private fluidFboB: WebGLFramebuffer;
  private fluidOutTex: WebGLTexture;

  private prevFluidTex: WebGLTexture;
  private prevFluidFbo: WebGLFramebuffer;
  private bgFadeStartMs = 0;
  private bgFadeDurationMs = 460;
  private hasPrevArt = false;

  private bgW = 800;
  private bgH = 450;
  private bgTex: WebGLTexture;
  private bgFbo: WebGLFramebuffer;

  private lyricsTex: WebGLTexture;
  private hasArt = false;
  private lastBlurPasses = -1;
  private lastTintKey = "";
  private lastLyricsW = 0;
  private lastLyricsH = 0;

  // Highlight-aware auto-dimming (matches better-lyrics/shaders artworkBrightness.ts)
  private currentAutoDim = 1.0;
  private targetAutoDim = 1.0;
  private lastDimUpdateMs = performance.now();
  private sampleCanvas: HTMLCanvasElement | null = null;
  private sampleCtx: CanvasRenderingContext2D | null = null;

  private tintLocs: {
    tex: WebGLUniformLocation | null;
    tintColor: WebGLUniformLocation | null;
    tintIntensity: WebGLUniformLocation | null;
    flipY: WebGLUniformLocation | null;
  };

  private kawaseLocs: {
    tex: WebGLUniformLocation | null;
    texelSize: WebGLUniformLocation | null;
    offset: WebGLUniformLocation | null;
  };

  private bgLocs: {
    fluidTex: WebGLUniformLocation | null;
    prevFluidTex: WebGLUniformLocation | null;
    bgFade: WebGLUniformLocation | null;
    hasArt: WebGLUniformLocation | null;
    useArtBg: WebGLUniformLocation | null;
    warpIntensity: WebGLUniformLocation | null;
    saturation: WebGLUniformLocation | null;
    scale: WebGLUniformLocation | null;
    autoDim: WebGLUniformLocation | null;
    tintColor: WebGLUniformLocation | null;
    tintIntensity: WebGLUniformLocation | null;
    resolution: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
    primary: WebGLUniformLocation | null;
    secondary: WebGLUniformLocation | null;
    deep: WebGLUniformLocation | null;
    brightness: WebGLUniformLocation | null;
    glowIntensity: WebGLUniformLocation | null;
    glowMode: WebGLUniformLocation | null;
  };

  private fishLocs: {
    bgTex: WebGLUniformLocation | null;
    lyricsTex: WebGLUniformLocation | null;
    hasLyrics: WebGLUniformLocation | null;
    resolution: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
    dithering: WebGLUniformLocation | null;
    grain: WebGLUniformLocation | null;
    glowMode: WebGLUniformLocation | null;
    focalPoint: WebGLUniformLocation | null;
    strength: WebGLUniformLocation | null;
    radius: WebGLUniformLocation | null;
  };

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      throw new Error("WebGL2 is required for Fisheye Visual rendering");
    }
    this.gl = gl;
    this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;

    const floatExt = gl.getExtension("EXT_color_buffer_float");
    const halfFloatExt = gl.getExtension("EXT_color_buffer_half_float");
    this.halfFloatColorTargets = !!(floatExt || halfFloatExt);

    const vs = this.compile(gl.VERTEX_SHADER, FULLSCREEN_VERT_SRC);
    this.tintProgram = this.link(vs, this.compile(gl.FRAGMENT_SHADER, TINT_FRAG_SRC));
    this.kawaseProgram = this.link(vs, this.compile(gl.FRAGMENT_SHADER, KAWASE_FRAG_SRC));
    this.bgProgram = this.link(vs, this.compile(gl.FRAGMENT_SHADER, BACKGROUND_FRAG_SRC));
    this.fishProgram = this.link(vs, this.compile(gl.FRAGMENT_SHADER, FISHEYE_FRAG_SRC));

    const quad = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
    const buf = gl.createBuffer();
    if (!buf) throw new Error("Failed to allocate quad buffer");
    this.quadBuf = buf;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

    this.bindQuadAttrib(this.tintProgram);
    this.bindQuadAttrib(this.kawaseProgram);
    this.bindQuadAttrib(this.bgProgram);
    this.bindQuadAttrib(this.fishProgram);

    this.artTex = this.createTex();
    this.lyricsTex = this.createTex();

    gl.bindTexture(gl.TEXTURE_2D, this.artTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([28, 20, 36, 255]));
    gl.bindTexture(gl.TEXTURE_2D, this.lyricsTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));

    // Half-float RGBA16F render targets eliminate banding inside blurred & warped gradients
    const targetA = this.createRenderTarget(FLUID_SIZE, FLUID_SIZE, true);
    const targetB = this.createRenderTarget(FLUID_SIZE, FLUID_SIZE, true);
    this.fluidTexA = targetA.tex;
    this.fluidFboA = targetA.fbo;
    this.fluidTexB = targetB.tex;
    this.fluidFboB = targetB.fbo;
    this.fluidOutTex = this.fluidTexA;

    const prevTarget = this.createRenderTarget(FLUID_SIZE, FLUID_SIZE, true);
    this.prevFluidTex = prevTarget.tex;
    this.prevFluidFbo = prevTarget.fbo;

    const bgTarget = this.createRenderTarget(this.bgW, this.bgH, true);
    this.bgTex = bgTarget.tex;
    this.bgFbo = bgTarget.fbo;

    this.tintLocs = {
      tex: gl.getUniformLocation(this.tintProgram, "u_tex"),
      tintColor: gl.getUniformLocation(this.tintProgram, "u_tintColor"),
      tintIntensity: gl.getUniformLocation(this.tintProgram, "u_tintIntensity"),
      flipY: gl.getUniformLocation(this.tintProgram, "u_flipY"),
    };

    this.kawaseLocs = {
      tex: gl.getUniformLocation(this.kawaseProgram, "u_tex"),
      texelSize: gl.getUniformLocation(this.kawaseProgram, "u_texelSize"),
      offset: gl.getUniformLocation(this.kawaseProgram, "u_offset"),
    };

    this.bgLocs = {
      fluidTex: gl.getUniformLocation(this.bgProgram, "u_fluidTex"),
      prevFluidTex: gl.getUniformLocation(this.bgProgram, "u_prevFluidTex"),
      bgFade: gl.getUniformLocation(this.bgProgram, "u_bgFade"),
      hasArt: gl.getUniformLocation(this.bgProgram, "u_hasArt"),
      useArtBg: gl.getUniformLocation(this.bgProgram, "u_useArtBg"),
      warpIntensity: gl.getUniformLocation(this.bgProgram, "u_warpIntensity"),
      saturation: gl.getUniformLocation(this.bgProgram, "u_saturation"),
      scale: gl.getUniformLocation(this.bgProgram, "u_scale"),
      autoDim: gl.getUniformLocation(this.bgProgram, "u_autoDim"),
      tintColor: gl.getUniformLocation(this.bgProgram, "u_tintColor"),
      tintIntensity: gl.getUniformLocation(this.bgProgram, "u_tintIntensity"),
      resolution: gl.getUniformLocation(this.bgProgram, "u_resolution"),
      time: gl.getUniformLocation(this.bgProgram, "u_time"),
      primary: gl.getUniformLocation(this.bgProgram, "u_primary"),
      secondary: gl.getUniformLocation(this.bgProgram, "u_secondary"),
      deep: gl.getUniformLocation(this.bgProgram, "u_deep"),
      brightness: gl.getUniformLocation(this.bgProgram, "u_brightness"),
      glowIntensity: gl.getUniformLocation(this.bgProgram, "u_glowIntensity"),
      glowMode: gl.getUniformLocation(this.bgProgram, "u_glowMode"),
    };

    this.fishLocs = {
      bgTex: gl.getUniformLocation(this.fishProgram, "u_bgTex"),
      lyricsTex: gl.getUniformLocation(this.fishProgram, "u_lyricsTex"),
      hasLyrics: gl.getUniformLocation(this.fishProgram, "u_hasLyrics"),
      resolution: gl.getUniformLocation(this.fishProgram, "u_resolution"),
      time: gl.getUniformLocation(this.fishProgram, "u_time"),
      dithering: gl.getUniformLocation(this.fishProgram, "u_dithering"),
      grain: gl.getUniformLocation(this.fishProgram, "u_grain"),
      glowMode: gl.getUniformLocation(this.fishProgram, "u_glowMode"),
      focalPoint: gl.getUniformLocation(this.fishProgram, "u_focalPoint"),
      strength: gl.getUniformLocation(this.fishProgram, "u_strength"),
      radius: gl.getUniformLocation(this.fishProgram, "u_radius"),
    };
  }

  private bindQuadAttrib(program: WebGLProgram): void {
    const gl = this.gl;
    gl.useProgram(program);
    const loc = gl.getAttribLocation(program, "a_pos");
    if (loc >= 0) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    }
  }

  private createTex(): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture();
    if (!tex) throw new Error("Failed to create WebGL texture");
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  private createRenderTarget(
    w: number,
    h: number,
    preferHalfFloat = false
  ): { tex: WebGLTexture; fbo: WebGLFramebuffer } {
    const gl = this.gl;
    const tex = this.createTex();
    const useHalfFloat = preferHalfFloat && this.halfFloatColorTargets;

    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      useHalfFloat ? gl.RGBA16F : gl.RGBA8,
      w,
      h,
      0,
      gl.RGBA,
      useHalfFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
      null
    );

    const fbo = gl.createFramebuffer();
    if (!fbo) throw new Error("Failed to create framebuffer");
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

    if (useHalfFloat && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      this.halfFloatColorTargets = false;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fbo };
  }

  private compile(type: number, src: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (!shader) throw new Error("Shader allocation failed");
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) || "Shader compile error");
    }
    return shader;
  }

  private link(vs: WebGLShader, fs: WebGLShader): WebGLProgram {
    const gl = this.gl;
    const prog = gl.createProgram();
    if (!prog) throw new Error("Program allocation failed");
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) || "Program link error");
    }
    return prog;
  }

  private measureHighlightAutoDim(img: HTMLImageElement): number {
    try {
      if (!this.sampleCanvas) {
        this.sampleCanvas = document.createElement("canvas");
        this.sampleCanvas.width = BRIGHTNESS_SAMPLE_SIZE;
        this.sampleCanvas.height = BRIGHTNESS_SAMPLE_SIZE;
        this.sampleCtx = this.sampleCanvas.getContext("2d", { willReadFrequently: true });
      }
      const ctx = this.sampleCtx;
      if (!ctx) return 1.0;

      ctx.drawImage(img, 0, 0, BRIGHTNESS_SAMPLE_SIZE, BRIGHTNESS_SAMPLE_SIZE);
      const data = ctx.getImageData(0, 0, BRIGHTNESS_SAMPLE_SIZE, BRIGHTNESS_SAMPLE_SIZE).data;
      const count = data.length / 4;
      if (count === 0) return 1.0;

      const luminances = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const o = i * 4;
        luminances[i] = (0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2]) / 255;
      }
      luminances.sort();
      const highlight = luminances[Math.min(count - 1, Math.floor(count * HIGHLIGHT_PERCENTILE))];
      const targetHighlight = 1.0 - 0.8 * AUTO_DIM_STRENGTH; // 0.76
      if (highlight <= targetHighlight) return 1.0;
      return Math.max(0.35, targetHighlight / highlight);
    } catch {
      return 1.0;
    }
  }

  private rebuildFluidField(
    blurStrength: number,
    tintColor: [number, number, number] = [0.157, 0.157, 0.235],
    tintIntensity = 0.15
  ): void {
    if (!this.hasArt) return;
    const gl = this.gl;
    // Map 0.1..1.0 to 1..11 passes (default ~0.72-0.78 -> 8-9 passes, matching @kawarp/core's 8 passes)
    const passes = Math.max(1, Math.min(12, Math.round(blurStrength * 11)));
    this.lastBlurPasses = passes;
    this.lastTintKey = `${tintColor[0].toFixed(3)},${tintColor[1].toFixed(3)},${tintColor[2].toFixed(3)}|${tintIntensity.toFixed(3)}`;

    gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.viewport(0, 0, FLUID_SIZE, FLUID_SIZE);

    // Step 1: Pre-blur dark-area tint pass (artTex -> fluidFboA)
    gl.useProgram(this.tintProgram);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fluidFboA);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.artTex);
    gl.uniform1i(this.tintLocs.tex, 0);
    gl.uniform3fv(this.tintLocs.tintColor, tintColor);
    gl.uniform1f(this.tintLocs.tintIntensity, tintIntensity);
    gl.uniform1f(this.tintLocs.flipY, 1.0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Step 2: Kawase blur ping-pong (offset = i + 0.5, exact @kawarp/core progression)
    gl.useProgram(this.kawaseProgram);
    gl.uniform2f(this.kawaseLocs.texelSize, 1.0 / FLUID_SIZE, 1.0 / FLUID_SIZE);

    let readTex = this.fluidTexA;
    let writeFbo = this.fluidFboB;
    let writeTex = this.fluidTexB;

    for (let i = 0; i < passes; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, writeFbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, readTex);
      gl.uniform1i(this.kawaseLocs.tex, 0);
      gl.uniform1f(this.kawaseLocs.offset, i + 0.5);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      readTex = writeTex;
      if (writeFbo === this.fluidFboA) {
        writeFbo = this.fluidFboB;
        writeTex = this.fluidTexB;
      } else {
        writeFbo = this.fluidFboA;
        writeTex = this.fluidTexA;
      }
    }

    this.fluidOutTex = readTex;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private snapshotPrevFluid(): void {
    if (!this.hasArt) return;
    const gl = this.gl;
    gl.disable(gl.BLEND);
    gl.useProgram(this.kawaseProgram);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.prevFluidFbo);
    gl.viewport(0, 0, FLUID_SIZE, FLUID_SIZE);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fluidOutTex);
    gl.uniform1i(this.kawaseLocs.tex, 0);
    gl.uniform2f(this.kawaseLocs.texelSize, 0.0, 0.0);
    gl.uniform1f(this.kawaseLocs.offset, 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.hasPrevArt = true;
    this.bgFadeStartMs = performance.now();
  }

  setAlbumArt(img: HTMLImageElement | null, blurStrength = 0.78): void {
    const gl = this.gl;
    if (!img) {
      // Keep the previous song's soft background alive until the new song's cover arrives
      return;
    }
    this.snapshotPrevFluid();
    this.targetAutoDim = this.measureHighlightAutoDim(img);
    if (!this.hasArt) {
      this.currentAutoDim = this.targetAutoDim;
    }

    gl.bindTexture(gl.TEXTURE_2D, this.artTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    this.hasArt = true;
    this.rebuildFluidField(blurStrength);
    if (!this.hasPrevArt) {
      this.bgFadeStartMs = performance.now() - this.bgFadeDurationMs;
    }
  }

  resize(cssWidth: number, cssHeight: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(cssWidth * dpr));
    const h = Math.max(1, Math.round(cssHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.gl.viewport(0, 0, w, h);
    }

    // Half-res RGBA16F background target (up to 640×360) cuts fragment work by ~55% with identical smooth gradients
    const nextBgW = Math.max(320, Math.min(640, Math.round(cssWidth * 0.4)));
    const nextBgH = Math.max(180, Math.min(360, Math.round(cssHeight * 0.4)));
    if (nextBgW !== this.bgW || nextBgH !== this.bgH) {
      this.bgW = nextBgW;
      this.bgH = nextBgH;
      this.gl.deleteFramebuffer(this.bgFbo);
      this.gl.deleteTexture(this.bgTex);
      const next = this.createRenderTarget(this.bgW, this.bgH, true);
      this.bgTex = next.tex;
      this.bgFbo = next.fbo;
    }
  }

  uploadLyricsCanvas(source: HTMLCanvasElement): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.lyricsTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (source.width !== this.lastLyricsW || source.height !== this.lastLyricsH) {
      this.lastLyricsW = source.width;
      this.lastLyricsH = source.height;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    } else {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
    }
  }

  releaseLyricsTexture(): void {
    if (this.lastLyricsW === 0 && this.lastLyricsH === 0) return;
    this.lastLyricsW = 0;
    this.lastLyricsH = 0;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.lyricsTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
  }

  render(bg: BackgroundParams, fisheye: FisheyeParams | null): void {
    const gl = this.gl;
    gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);

    const tintColor = bg.tintColor ?? [0.157, 0.157, 0.235];
    const tintIntensity = bg.tintIntensity ?? 0.15;
    const tintKey = `${tintColor[0].toFixed(3)},${tintColor[1].toFixed(3)},${tintColor[2].toFixed(3)}|${tintIntensity.toFixed(3)}`;
    const desiredPasses = Math.max(1, Math.min(12, Math.round(bg.bgBlurStrength * 11)));
    if (this.hasArt && (desiredPasses !== this.lastBlurPasses || tintKey !== this.lastTintKey)) {
      this.rebuildFluidField(bg.bgBlurStrength, tintColor, tintIntensity);
    }

    const nowMs = performance.now();
    const dimDt = Math.max(0.001, Math.min(0.1, (nowMs - this.lastDimUpdateMs) * 0.001));
    this.lastDimUpdateMs = nowMs;
    this.currentAutoDim += (this.targetAutoDim - this.currentAutoDim) * (1 - Math.exp(-dimDt * 3.0));

    const glowIdx = bg.glowMode === "soft_haze" ? 0 : bg.glowMode === "clear_flow" ? 1 : 2;

    // ── Pass 1: Kawarp fluid domain-warped background in half-res RGBA16F ──
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bgFbo);
    gl.viewport(0, 0, this.bgW, this.bgH);
    gl.useProgram(this.bgProgram);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fluidOutTex);
    gl.uniform1i(this.bgLocs.fluidTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.hasPrevArt ? this.prevFluidTex : this.fluidOutTex);
    gl.uniform1i(this.bgLocs.prevFluidTex, 1);

    const fadeRaw = this.hasPrevArt
      ? Math.max(0, Math.min(1, (nowMs - this.bgFadeStartMs) / this.bgFadeDurationMs))
      : 1.0;
    gl.uniform1f(this.bgLocs.bgFade, fadeRaw);

    gl.uniform1f(this.bgLocs.hasArt, this.hasArt ? 1.0 : 0.0);
    gl.uniform1f(this.bgLocs.useArtBg, bg.useAlbumArtBg ? 1.0 : 0.0);
    gl.uniform1f(this.bgLocs.warpIntensity, bg.warpIntensity);
    gl.uniform1f(this.bgLocs.saturation, bg.saturation ?? 1.5);
    gl.uniform1f(this.bgLocs.scale, bg.scale ?? 1.0);
    gl.uniform1f(this.bgLocs.autoDim, bg.useAlbumArtBg ? this.currentAutoDim : 1.0);
    gl.uniform3fv(this.bgLocs.tintColor, tintColor);
    gl.uniform1f(this.bgLocs.tintIntensity, tintIntensity);
    gl.uniform2f(this.bgLocs.resolution, this.bgW, this.bgH);
    gl.uniform1f(this.bgLocs.time, bg.timeSec);
    gl.uniform3fv(this.bgLocs.primary, bg.bgPrimary);
    gl.uniform3fv(this.bgLocs.secondary, bg.bgSecondary);
    gl.uniform3fv(this.bgLocs.deep, bg.bgDeep);
    gl.uniform1f(this.bgLocs.brightness, bg.brightness);
    gl.uniform1f(this.bgLocs.glowIntensity, bg.glowIntensity);
    gl.uniform1i(this.bgLocs.glowMode, glowIdx);

    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // ── Pass 2: Full-res upscale + Kawarp temporal dithering + grain + fisheye typography ──
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.fishProgram);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.bgTex);
    gl.uniform1i(this.fishLocs.bgTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.lyricsTex);
    gl.uniform1i(this.fishLocs.lyricsTex, 1);

    const hasLyr = fisheye && this.lastLyricsW > 0 && this.lastLyricsH > 0;
    gl.uniform1f(this.fishLocs.hasLyrics, hasLyr ? 1.0 : 0.0);
    gl.uniform2f(this.fishLocs.resolution, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.fishLocs.time, bg.wallTimeSec ?? bg.timeSec);
    gl.uniform1f(this.fishLocs.dithering, bg.dithering ?? 0.008);
    gl.uniform1f(this.fishLocs.grain, bg.grainStrength);
    gl.uniform1i(this.fishLocs.glowMode, glowIdx);

    if (fisheye) {
      gl.uniform2f(this.fishLocs.focalPoint, fisheye.focalPoint[0], fisheye.focalPoint[1]);
      gl.uniform1f(this.fishLocs.strength, fisheye.strength);
      gl.uniform1f(this.fishLocs.radius, fisheye.radius);
    } else {
      gl.uniform2f(this.fishLocs.focalPoint, 0.5, 0.5);
      gl.uniform1f(this.fishLocs.strength, 0.0);
      gl.uniform1f(this.fishLocs.radius, 1.0);
    }

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
}
