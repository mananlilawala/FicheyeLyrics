/**
 * Minimal monochrome line glyphs for kinetic lyric modes.
 *
 * Every glyph is drawn as a thin, rounded line mark (or soft dot accent) in the
 * current lyric color — no glossy gradients, no emoji faces, no multicolor fills.
 * They read like small editorial icons beside the word and warp cleanly through
 * the WebGL2 fisheye lens.
 */
export type DoodleKind =
  | "star"
  | "sparkle"
  | "rain"
  | "wing"
  | "butterfly"
  | "city"
  | "disco"
  | "heart"
  | "broken_heart"
  | "fire"
  | "moon"
  | "sun"
  | "wave"
  | "clock"
  | "note"
  | "bolt"
  | "swirl"
  | "crown"
  | "diamond"
  | "rose"
  | "tear"
  | "eyes"
  | "lips"
  | "smile"
  | "cool"
  | "ghost"
  | "animal"
  | "rocket"
  | "planet"
  | "cherry"
  | "money"
  | "halo"
  | "skull"
  | "cloud";

const KEYWORD_MAP: Record<string, DoodleKind> = {
  star: "star", stars: "star", starlight: "star", starry: "star",
  shine: "sparkle", shining: "sparkle", golden: "sparkle", magic: "sparkle", magical: "sparkle", glow: "sparkle", glowing: "sparkle", shimmer: "sparkle",
  rain: "rain", rainy: "rain", raining: "rain", storm: "bolt", thunder: "bolt", lightning: "bolt", electric: "bolt", shock: "bolt", energy: "bolt", power: "bolt",
  cloud: "cloud", clouds: "cloud", cloudy: "cloud", heaven: "halo", angel: "halo", halo: "halo",
  butterfly: "butterfly", butterflies: "butterfly",
  fly: "wing", flying: "wing", wing: "wing", wings: "wing", bird: "wing", birds: "wing", sky: "wing",
  city: "city", lights: "city", street: "city", streets: "city", building: "city", town: "city", neon: "city", downtown: "city",
  dance: "disco", dancing: "disco", party: "disco", disco: "disco", club: "disco", groove: "disco", vibe: "disco", vibes: "disco",
  spin: "swirl", spinning: "swirl", dizzy: "swirl", around: "swirl", spiral: "swirl",
  heart: "heart", hearts: "heart", love: "heart", loved: "heart", loving: "heart", lover: "heart", babe: "heart", baby: "heart", darling: "heart",
  heartbreak: "broken_heart", broken: "broken_heart", hurt: "broken_heart", miss: "broken_heart",
  fire: "fire", flame: "fire", flames: "fire", burn: "fire", burning: "fire", heat: "fire", hot: "fire", lit: "fire", blaze: "fire",
  moon: "moon", moonlight: "moon", night: "moon", nights: "moon", midnight: "moon", tonight: "moon", dark: "moon", darkness: "moon", shadow: "moon",
  sun: "sun", sunshine: "sun", sunny: "sun", summer: "sun", morning: "sun", bright: "sun", daylight: "sun",
  ocean: "wave", sea: "wave", water: "wave", wave: "wave", waves: "wave", river: "wave", tide: "wave", drift: "wave", drifting: "wave",
  time: "clock", wait: "clock", waiting: "clock", forever: "clock", hour: "clock", hours: "clock", late: "clock",
  music: "note", song: "note", sing: "note", singing: "note", melody: "note", rhythm: "note", beat: "note", bass: "note", echo: "note", echoes: "note",
  crown: "crown", king: "crown", queen: "crown", royal: "crown", throne: "crown",
  diamond: "diamond", diamonds: "diamond", ice: "diamond", icy: "diamond", ring: "diamond", crystal: "diamond",
  rose: "rose", roses: "rose", flower: "rose", flowers: "rose", bloom: "rose", petal: "rose", petals: "rose",
  cry: "tear", crying: "tear", tear: "tear", tears: "tear", sad: "tear", weep: "tear",
  eye: "eyes", eyes: "eyes", look: "eyes", see: "eyes", watch: "eyes", stare: "eyes",
  kiss: "lips", kisses: "lips", lips: "lips", sweet: "cherry", cherry: "cherry", cherries: "cherry",
  smile: "smile", smiling: "smile", happy: "smile", laugh: "smile", joy: "smile",
  cool: "cool", chill: "cool", smooth: "cool", different: "cool",
  ghost: "ghost", spirit: "ghost", haunt: "ghost", haunted: "ghost", dream: "ghost", dreams: "ghost",
  animal: "animal", beast: "animal", wild: "animal", wolf: "animal", tiger: "animal", lion: "animal", leopard: "animal", savage: "animal", monster: "animal",
  rocket: "rocket", space: "rocket", blast: "rocket", launch: "rocket", higher: "rocket",
  planet: "planet", world: "planet", earth: "planet", universe: "planet", galaxy: "planet",
  money: "money", cash: "money", rich: "money", gold: "money", paid: "money", dollar: "money",
};

export function matchDoodle(word: string): DoodleKind | null {
  const clean = word.toLowerCase().replace(/[^\p{L}]/gu, "");
  return KEYWORD_MAP[clean] ?? null;
}

function line(
  ctx: CanvasRenderingContext2D,
  draw: () => void,
  width: number
): void {
  ctx.lineWidth = width;
  ctx.beginPath();
  draw();
  ctx.stroke();
}

/** Draws a single minimal line glyph, centered at (cx, cy), using the lyric color. */
export function drawDoodle(
  ctx: CanvasRenderingContext2D,
  kind: DoodleKind,
  cx: number,
  cy: number,
  size: number,
  tintColor: string,
  alpha: number
): void {
  if (alpha <= 0.01 || size <= 2) return;
  ctx.save();
  ctx.translate(cx, cy);
  const s = size * 0.5;
  ctx.globalAlpha *= alpha;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = tintColor;
  ctx.fillStyle = tintColor;
  const w = Math.max(1.4, s * 0.12);

  switch (kind) {
    case "star": {
      line(
        ctx,
        () => {
          for (let i = 0; i < 10; i++) {
            const r = i % 2 === 0 ? s * 0.86 : s * 0.38;
            const a = (Math.PI / 5) * i - Math.PI / 2;
            const x = Math.cos(a) * r;
            const y = Math.sin(a) * r;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
        },
        w
      );
      break;
    }
    case "sparkle": {
      const draw4 = (ox: number, oy: number, rs: number) => {
        line(
          ctx,
          () => {
            ctx.moveTo(ox, oy - rs);
            ctx.quadraticCurveTo(ox, oy, ox + rs, oy);
            ctx.quadraticCurveTo(ox, oy, ox, oy + rs);
            ctx.quadraticCurveTo(ox, oy, ox - rs, oy);
            ctx.quadraticCurveTo(ox, oy, ox, oy - rs);
          },
          w * 0.85
        );
      };
      draw4(-s * 0.16, s * 0.1, s * 0.62);
      draw4(s * 0.5, -s * 0.48, s * 0.34);
      break;
    }
    case "heart": {
      line(
        ctx,
        () => {
          ctx.moveTo(0, s * 0.78);
          ctx.bezierCurveTo(-s * 1.08, s * 0.16, -s * 1.02, -s * 0.8, 0, -s * 0.26);
          ctx.bezierCurveTo(s * 1.02, -s * 0.8, s * 1.08, s * 0.16, 0, s * 0.78);
          ctx.closePath();
        },
        w
      );
      break;
    }
    case "broken_heart": {
      line(
        ctx,
        () => {
          ctx.moveTo(0, s * 0.78);
          ctx.bezierCurveTo(-s * 1.08, s * 0.16, -s * 1.02, -s * 0.8, 0, -s * 0.26);
          ctx.lineTo(s * 0.12, s * 0.04);
          ctx.lineTo(-s * 0.12, s * 0.24);
          ctx.lineTo(0, s * 0.78);
        },
        w
      );
      line(
        ctx,
        () => {
          ctx.moveTo(0, -s * 0.26);
          ctx.bezierCurveTo(s * 1.02, -s * 0.8, s * 1.08, s * 0.16, 0, s * 0.78);
        },
        w
      );
      break;
    }
    case "fire": {
      line(
        ctx,
        () => {
          ctx.moveTo(0, s * 0.86);
          ctx.bezierCurveTo(-s * 0.86, s * 0.74, -s * 0.82, -s * 0.06, -s * 0.14, -s * 0.88);
          ctx.bezierCurveTo(s * 0.04, -s * 0.44, s * 0.3, -s * 0.5, s * 0.3, -s * 0.72);
          ctx.bezierCurveTo(s * 0.86, -s * 0.14, s * 0.86, s * 0.74, 0, s * 0.86);
          ctx.closePath();
        },
        w
      );
      line(
        ctx,
        () => {
          ctx.moveTo(0, s * 0.7);
          ctx.bezierCurveTo(-s * 0.36, s * 0.62, -s * 0.3, s * 0.14, 0, -s * 0.14);
          ctx.bezierCurveTo(s * 0.3, s * 0.14, s * 0.36, s * 0.62, 0, s * 0.7);
        },
        w * 0.8
      );
      break;
    }
    case "rain": {
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.5, -s * 0.1);
          ctx.arc(-s * 0.5, -s * 0.3, s * 0.26, Math.PI * 0.4, Math.PI * 1.5);
          ctx.arc(-s * 0.05, -s * 0.45, s * 0.34, Math.PI * 1.0, Math.PI * 1.9);
          ctx.arc(s * 0.42, -s * 0.28, s * 0.28, Math.PI * 1.35, Math.PI * 0.5);
          ctx.closePath();
        },
        w
      );
      for (const dx of [-0.4, 0, 0.4]) {
        line(
          ctx,
          () => {
            ctx.moveTo(dx * s + s * 0.08, s * 0.34);
            ctx.lineTo(dx * s - s * 0.06, s * 0.72);
          },
          w * 0.85
        );
      }
      break;
    }
    case "cloud": {
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.62, s * 0.32);
          ctx.arc(-s * 0.46, s * 0.02, s * 0.34, Math.PI * 0.5, Math.PI * 1.5);
          ctx.arc(-s * 0.04, -s * 0.26, s * 0.44, Math.PI * 1.0, Math.PI * 1.9);
          ctx.arc(s * 0.44, -s * 0.02, s * 0.34, Math.PI * 1.35, Math.PI * 0.5);
          ctx.closePath();
        },
        w
      );
      break;
    }
    case "butterfly": {
      for (const dir of [-1, 1]) {
        line(
          ctx,
          () => {
            ctx.moveTo(0, -s * 0.02);
            ctx.bezierCurveTo(dir * s * 0.4, -s * 0.94, dir * s * 1.04, -s * 0.68, dir * s * 0.84, 0);
            ctx.bezierCurveTo(dir * s * 0.82, s * 0.78, dir * s * 0.2, s * 0.86, 0, s * 0.22);
            ctx.closePath();
          },
          w
        );
      }
      line(
        ctx,
        () => {
          ctx.moveTo(0, -s * 0.3);
          ctx.lineTo(0, s * 0.42);
        },
        w
      );
      break;
    }
    case "wing": {
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.76, s * 0.64);
          ctx.bezierCurveTo(-s * 0.72, -s * 0.16, -s * 0.32, -s * 0.62, s * 0.82, -s * 0.74);
          ctx.bezierCurveTo(s * 0.9, -s * 0.4, s * 0.5, -s * 0.14, s * 0.22, -s * 0.1);
          ctx.bezierCurveTo(s * 0.66, -s * 0.06, s * 0.66, s * 0.2, s * 0.14, s * 0.2);
          ctx.bezierCurveTo(s * 0.44, s * 0.28, s * 0.42, s * 0.5, -s * 0.06, s * 0.5);
          ctx.bezierCurveTo(s * 0.1, s * 0.66, -s * 0.06, s * 0.78, -s * 0.76, s * 0.64);
          ctx.closePath();
        },
        w
      );
      break;
    }
    case "city": {
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.8, s * 0.8);
          ctx.lineTo(-s * 0.8, -s * 0.2);
          ctx.lineTo(-s * 0.38, -s * 0.2);
          ctx.lineTo(-s * 0.38, -s * 0.7);
          ctx.lineTo(s * 0.1, -s * 0.7);
          ctx.lineTo(s * 0.1, -s * 0.05);
          ctx.lineTo(s * 0.5, -s * 0.05);
          ctx.lineTo(s * 0.5, -s * 0.46);
          ctx.lineTo(s * 0.82, -s * 0.46);
          ctx.lineTo(s * 0.82, s * 0.8);
        },
        w
      );
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.92, s * 0.8);
          ctx.lineTo(s * 0.92, s * 0.8);
        },
        w
      );
      for (const [wx, wy] of [
        [-0.64, 0.06], [-0.24, -0.4], [0.3, 0.18],
      ] as Array<[number, number]>) {
        ctx.beginPath();
        ctx.arc(wx * s, wy * s, s * 0.06, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case "disco": {
      line(ctx, () => ctx.arc(0, s * 0.04, s * 0.74, 0, Math.PI * 2), w);
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.68, s * 0.04);
          ctx.lineTo(s * 0.68, s * 0.04);
          ctx.moveTo(-s * 0.5, -s * 0.36);
          ctx.lineTo(s * 0.5, -s * 0.36);
          ctx.moveTo(-s * 0.5, s * 0.44);
          ctx.lineTo(s * 0.5, s * 0.44);
        },
        w * 0.7
      );
      line(ctx, () => ctx.ellipse(0, s * 0.04, s * 0.32, s * 0.74, 0, 0, Math.PI * 2), w * 0.7);
      break;
    }
    case "moon": {
      line(
        ctx,
        () => {
          ctx.arc(0, 0, s * 0.78, Math.PI * 0.24, Math.PI * 1.76);
          ctx.arc(s * 0.36, -s * 0.1, s * 0.62, Math.PI * 1.54, Math.PI * 0.46, true);
          ctx.closePath();
        },
        w
      );
      break;
    }
    case "sun": {
      line(ctx, () => ctx.arc(0, 0, s * 0.46, 0, Math.PI * 2), w);
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI / 4) * i;
        line(
          ctx,
          () => {
            ctx.moveTo(Math.cos(a) * s * 0.68, Math.sin(a) * s * 0.68);
            ctx.lineTo(Math.cos(a) * s * 0.94, Math.sin(a) * s * 0.94);
          },
          w * 0.85
        );
      }
      break;
    }
    case "bolt": {
      line(
        ctx,
        () => {
          ctx.moveTo(s * 0.2, -s * 0.86);
          ctx.lineTo(-s * 0.44, s * 0.06);
          ctx.lineTo(s * 0.04, s * 0.06);
          ctx.lineTo(-s * 0.2, s * 0.86);
          ctx.lineTo(s * 0.46, -s * 0.08);
          ctx.lineTo(-s * 0.02, -s * 0.08);
          ctx.closePath();
        },
        w
      );
      break;
    }
    case "diamond": {
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.52, -s * 0.58);
          ctx.lineTo(s * 0.52, -s * 0.58);
          ctx.lineTo(s * 0.86, -s * 0.14);
          ctx.lineTo(0, s * 0.78);
          ctx.lineTo(-s * 0.86, -s * 0.14);
          ctx.closePath();
          ctx.moveTo(-s * 0.86, -s * 0.14);
          ctx.lineTo(s * 0.86, -s * 0.14);
          ctx.moveTo(-s * 0.46, -s * 0.58);
          ctx.lineTo(0, s * 0.78);
          ctx.lineTo(s * 0.46, -s * 0.58);
        },
        w * 0.85
      );
      break;
    }
    case "crown": {
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.76, s * 0.52);
          ctx.lineTo(-s * 0.84, -s * 0.36);
          ctx.lineTo(-s * 0.34, s * 0.04);
          ctx.lineTo(0, -s * 0.64);
          ctx.lineTo(s * 0.34, s * 0.04);
          ctx.lineTo(s * 0.84, -s * 0.36);
          ctx.lineTo(s * 0.76, s * 0.52);
          ctx.closePath();
        },
        w
      );
      ctx.beginPath();
      ctx.arc(0, s * 0.22, s * 0.08, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "smile":
    case "cool":
    case "halo": {
      line(ctx, () => ctx.arc(0, s * 0.06, s * 0.76, 0, Math.PI * 2), w);
      if (kind === "halo") {
        line(ctx, () => ctx.ellipse(0, -s * 0.72, s * 0.56, s * 0.16, 0, 0, Math.PI * 2), w * 0.85);
        ctx.beginPath();
        ctx.arc(-s * 0.24, 0, s * 0.07, 0, Math.PI * 2);
        ctx.arc(s * 0.24, 0, s * 0.07, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === "cool") {
        line(
          ctx,
          () => {
            ctx.moveTo(-s * 0.58, -s * 0.12);
            ctx.lineTo(-s * 0.06, -s * 0.12);
            ctx.moveTo(s * 0.06, -s * 0.12);
            ctx.lineTo(s * 0.58, -s * 0.12);
            ctx.moveTo(-s * 0.06, -s * 0.12);
            ctx.lineTo(0, -s * 0.04);
            ctx.lineTo(s * 0.06, -s * 0.12);
          },
          w
        );
        line(ctx, () => ctx.arc(0, s * 0.1, s * 0.3, 0.2 * Math.PI, 0.8 * Math.PI), w);
      } else {
        ctx.beginPath();
        ctx.arc(-s * 0.24, -s * 0.1, s * 0.07, 0, Math.PI * 2);
        ctx.arc(s * 0.24, -s * 0.1, s * 0.07, 0, Math.PI * 2);
        ctx.fill();
        line(ctx, () => ctx.arc(0, s * 0.12, s * 0.34, 0.2 * Math.PI, 0.8 * Math.PI), w);
      }
      break;
    }
    case "eyes": {
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.88, 0);
          ctx.quadraticCurveTo(0, -s * 0.72, s * 0.88, 0);
          ctx.quadraticCurveTo(0, s * 0.72, -s * 0.88, 0);
          ctx.closePath();
        },
        w
      );
      line(ctx, () => ctx.arc(0, 0, s * 0.26, 0, Math.PI * 2), w * 0.85);
      break;
    }
    case "lips": {
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.86, 0);
          ctx.quadraticCurveTo(-s * 0.36, -s * 0.46, 0, -s * 0.12);
          ctx.quadraticCurveTo(s * 0.36, -s * 0.46, s * 0.86, 0);
          ctx.quadraticCurveTo(0, s * 0.64, -s * 0.86, 0);
          ctx.closePath();
        },
        w
      );
      break;
    }
    case "ghost": {
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.62, s * 0.74);
          ctx.lineTo(-s * 0.62, -s * 0.1);
          ctx.arc(0, -s * 0.1, s * 0.62, Math.PI, 0);
          ctx.lineTo(s * 0.62, s * 0.74);
          ctx.lineTo(s * 0.3, s * 0.52);
          ctx.lineTo(0, s * 0.74);
          ctx.lineTo(-s * 0.3, s * 0.52);
          ctx.closePath();
        },
        w
      );
      ctx.beginPath();
      ctx.arc(-s * 0.24, -s * 0.08, s * 0.08, 0, Math.PI * 2);
      ctx.arc(s * 0.24, -s * 0.08, s * 0.08, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "animal": {
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.66, -s * 0.06);
          ctx.lineTo(-s * 0.74, -s * 0.78);
          ctx.lineTo(-s * 0.24, -s * 0.42);
          ctx.quadraticCurveTo(0, -s * 0.56, s * 0.24, -s * 0.42);
          ctx.lineTo(s * 0.74, -s * 0.78);
          ctx.lineTo(s * 0.66, -s * 0.06);
          ctx.quadraticCurveTo(s * 0.66, s * 0.74, 0, s * 0.8);
          ctx.quadraticCurveTo(-s * 0.66, s * 0.74, -s * 0.66, -s * 0.06);
          ctx.closePath();
        },
        w
      );
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.4, s * 0.06);
          ctx.lineTo(-s * 0.14, s * 0.18);
          ctx.moveTo(s * 0.4, s * 0.06);
          ctx.lineTo(s * 0.14, s * 0.18);
          ctx.moveTo(0, s * 0.28);
          ctx.lineTo(0, s * 0.42);
          ctx.moveTo(-s * 0.16, s * 0.48);
          ctx.quadraticCurveTo(0, s * 0.58, s * 0.16, s * 0.48);
        },
        w * 0.8
      );
      break;
    }
    case "note": {
      line(ctx, () => ctx.ellipse(-s * 0.28, s * 0.5, s * 0.28, s * 0.2, -0.32, 0, Math.PI * 2), w);
      line(ctx, () => ctx.ellipse(s * 0.42, s * 0.34, s * 0.28, s * 0.2, -0.32, 0, Math.PI * 2), w);
      line(
        ctx,
        () => {
          ctx.moveTo(0, s * 0.46);
          ctx.lineTo(0, -s * 0.56);
          ctx.lineTo(s * 0.68, -s * 0.72);
          ctx.lineTo(s * 0.68, s * 0.3);
        },
        w
      );
      break;
    }
    case "wave": {
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.88, s * 0.44);
          ctx.quadraticCurveTo(-s * 0.62, s * 0.02, -s * 0.3, s * 0.36);
          ctx.quadraticCurveTo(0, s * 0.72, s * 0.28, s * 0.34);
          ctx.quadraticCurveTo(s * 0.6, -s * 0.06, s * 0.88, s * 0.38);
        },
        w
      );
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.82, s * 0.74);
          ctx.quadraticCurveTo(-s * 0.52, s * 0.4, -s * 0.22, s * 0.68);
          ctx.quadraticCurveTo(s * 0.08, s * 0.92, s * 0.4, s * 0.62);
          ctx.quadraticCurveTo(s * 0.64, s * 0.42, s * 0.84, s * 0.68);
        },
        w * 0.75
      );
      break;
    }
    case "tear": {
      line(
        ctx,
        () => {
          ctx.moveTo(0, -s * 0.8);
          ctx.bezierCurveTo(s * 0.68, -s * 0.04, s * 0.6, s * 0.76, 0, s * 0.78);
          ctx.bezierCurveTo(-s * 0.6, s * 0.76, -s * 0.68, -s * 0.04, 0, -s * 0.8);
          ctx.closePath();
        },
        w
      );
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.28, s * 0.26);
          ctx.quadraticCurveTo(-s * 0.26, s * 0.52, -s * 0.06, s * 0.6);
        },
        w * 0.7
      );
      break;
    }
    case "clock": {
      line(ctx, () => ctx.arc(0, 0, s * 0.78, 0, Math.PI * 2), w);
      line(
        ctx,
        () => {
          ctx.moveTo(0, -s * 0.46);
          ctx.lineTo(0, 0);
          ctx.lineTo(s * 0.34, s * 0.2);
        },
        w
      );
      break;
    }
    case "swirl": {
      for (let i = 0; i < 2; i++) {
        const dir = i === 0 ? 1 : -1;
        line(
          ctx,
          () => {
            for (let k = 0; k <= 36; k++) {
              const a = (k / 36) * Math.PI * 1.7;
              const r = (k / 36) * s * 0.8;
              const x = Math.cos(a) * r * dir;
              const y = Math.sin(a) * r;
              if (k === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
          },
          w * 0.85
        );
      }
      break;
    }
    case "rose": {
      line(ctx, () => ctx.arc(0, -s * 0.12, s * 0.5, 0, Math.PI * 2), w);
      line(
        ctx,
        () => {
          ctx.moveTo(0, s * 0.38);
          ctx.lineTo(0, s * 0.86);
          ctx.moveTo(0, s * 0.58);
          ctx.quadraticCurveTo(-s * 0.4, s * 0.44, -s * 0.36, s * 0.72);
          ctx.quadraticCurveTo(-s * 0.08, s * 0.78, 0, s * 0.58);
        },
        w * 0.85
      );
      line(ctx, () => ctx.arc(0, -s * 0.12, s * 0.22, -0.6, Math.PI * 1.3), w * 0.7);
      break;
    }
    case "rocket": {
      line(
        ctx,
        () => {
          ctx.moveTo(0, -s * 0.82);
          ctx.quadraticCurveTo(s * 0.5, -s * 0.36, s * 0.36, s * 0.34);
          ctx.lineTo(-s * 0.36, s * 0.34);
          ctx.quadraticCurveTo(-s * 0.5, -s * 0.36, 0, -s * 0.82);
          ctx.closePath();
        },
        w
      );
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.36, s * 0.06);
          ctx.lineTo(-s * 0.68, s * 0.4);
          ctx.lineTo(-s * 0.36, s * 0.4);
          ctx.moveTo(s * 0.36, s * 0.06);
          ctx.lineTo(s * 0.68, s * 0.4);
          ctx.lineTo(s * 0.36, s * 0.4);
        },
        w * 0.85
      );
      line(ctx, () => ctx.arc(0, -s * 0.18, s * 0.12, 0, Math.PI * 2), w * 0.8);
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.18, s * 0.5);
          ctx.lineTo(0, s * 0.82);
          ctx.lineTo(s * 0.18, s * 0.5);
        },
        w * 0.85
      );
      break;
    }
    case "planet": {
      line(ctx, () => ctx.arc(0, 0, s * 0.5, 0, Math.PI * 2), w);
      line(ctx, () => ctx.ellipse(0, 0, s * 0.92, s * 0.28, -0.42, 0, Math.PI * 2), w * 0.75);
      break;
    }
    case "cherry": {
      line(ctx, () => ctx.arc(-s * 0.3, s * 0.34, s * 0.34, 0, Math.PI * 2), w);
      line(ctx, () => ctx.arc(s * 0.34, s * 0.34, s * 0.34, 0, Math.PI * 2), w);
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.3, 0);
          ctx.quadraticCurveTo(-s * 0.1, -s * 0.68, s * 0.34, -s * 0.72);
          ctx.moveTo(s * 0.34, 0);
          ctx.quadraticCurveTo(s * 0.4, -s * 0.52, s * 0.34, -s * 0.72);
        },
        w * 0.85
      );
      break;
    }
    case "money": {
      line(ctx, () => ctx.arc(0, 0, s * 0.78, 0, Math.PI * 2), w);
      line(
        ctx,
        () => {
          ctx.moveTo(0, -s * 0.42);
          ctx.lineTo(0, s * 0.42);
          ctx.moveTo(-s * 0.24, -s * 0.18);
          ctx.quadraticCurveTo(0, -s * 0.46, s * 0.24, -s * 0.18);
          ctx.quadraticCurveTo(0, s * 0.02, s * 0.24, s * 0.2);
        },
        w * 0.8
      );
      break;
    }
    default: {
      line(
        ctx,
        () => {
          ctx.moveTo(-s * 0.6, s * 0.7);
          ctx.quadraticCurveTo(-s * 0.28, -s * 0.2, s * 0.6, -s * 0.7);
          ctx.moveTo(s * 0.6, s * 0.7);
          ctx.quadraticCurveTo(s * 0.28, -s * 0.2, -s * 0.6, -s * 0.7);
        },
        w
      );
    }
  }
  ctx.restore();
}
