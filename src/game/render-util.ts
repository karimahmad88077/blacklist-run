import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { Theme } from "./track";

export function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

export function mulberry(seed: number): () => number {
  let s = seed || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

export function mixHex(a: string, b: string, t: number): string {
  const c = new THREE.Color(a);
  c.lerp(new THREE.Color(b), clamp(t, 0, 1));
  return `#${c.getHexString()}`;
}

export function shadeHex(hex: string, f: number): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return `#${c.getHexString()}`;
}

export function mkCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const g = c.getContext("2d");
  if (!g) throw new Error("Canvas 2D tidak tersedia.");
  return g;
}

export function canvasTex(c: HTMLCanvasElement, opts?: { repeat?: boolean; linear?: boolean }): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = opts?.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.wrapS = opts?.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = opts?.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** Smooth-shaded body silhouette: profile in (z, y), extruded across X. */
export function buildProfile(
  points: [number, number][],
  width: number,
  bevel: number,
  bevelSegments: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  points.forEach(([z, y], i) => {
    if (i === 0) shape.moveTo(z, y);
    else shape.lineTo(z, y);
  });
  shape.closePath();
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments,
    curveSegments: 4,
    steps: 1,
  });
  raw.translate(0, 0, -width / 2);
  raw.rotateY(-Math.PI / 2);
  raw.deleteAttribute("normal");
  raw.deleteAttribute("uv");
  const merged = mergeVertices(raw, 1e-4);
  raw.dispose();
  merged.computeVertexNormals();
  return merged;
}

/** Scale X of every vertex by fn(x, y, z) then rebuild smooth normals. */
export function taperGeometry(
  geo: THREE.BufferGeometry,
  fn: (x: number, y: number, z: number) => number,
): void {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    pos.setX(i, x * fn(x, pos.getY(i), pos.getZ(i)));
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

/* ------------------------------------------------------------------ */
/* Facade / city textures                                              */
/* ------------------------------------------------------------------ */

export type FacadeKind = "glass" | "concrete" | "brick";
export type TexSet = { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture; rough: THREE.CanvasTexture };

export function facadeSet(kind: FacadeKind, theme: Theme, seed: number): TexSet {
  const W = 512;
  const H = 1024;
  const cm = mkCanvas(W, H);
  const ce = mkCanvas(W, H);
  const cr = mkCanvas(W, H);
  const g = ctx2d(cm);
  const ge = ctx2d(ce);
  const gr = ctx2d(cr);
  const rand = mulberry(seed);
  ge.fillStyle = "#000";
  ge.fillRect(0, 0, W, H);
  gr.fillStyle = "#e2e2e2";
  gr.fillRect(0, 0, W, H);

  const litColors = ["#ffdda6", "#ffcf8a", "#fff0d2", "#ffe7bd"];
  let wall = "#2a3644";
  let glassA = mixHex(theme.skyTop, "#ffffff", 0.18);
  let glassB = mixHex(theme.skyTop, "#0c1420", 0.72);
  let cols = 8;
  let rows = 22;
  let litProb = 0.2;

  if (kind === "glass") {
    cols = 8;
    rows = 22;
    wall = mixHex("#33404f", theme.skyTop, 0.18);
    glassA = mixHex(theme.skyTop, "#dfe9f2", 0.25);
    glassB = mixHex("#16212e", theme.skyTop, 0.12);
    litProb = 0.17;
  } else if (kind === "concrete") {
    cols = 7;
    rows = 14;
    wall = mixHex("#b6a994", theme.building, 0.4);
    glassA = mixHex(theme.skyTop, "#c8d6e2", 0.2);
    glassB = "#1d2a38";
    litProb = 0.15;
  } else {
    cols = 6;
    rows = 9;
    wall = mixHex("#7c4b3d", theme.building, 0.22);
    glassA = mixHex(theme.skyTop, "#b9c9d6", 0.1);
    glassB = "#16222c";
    litProb = 0.22;
  }

  g.fillStyle = wall;
  g.fillRect(0, 0, W, H);

  const cellW = W / cols;
  const cellH = H / rows;

  if (kind === "brick") {
    // subtle brick courses
    for (let y = 0; y < H; y += 9) {
      g.fillStyle = `rgba(0,0,0,${0.05 + rand() * 0.07})`;
      g.fillRect(0, y, W, 1.4);
      for (let x = (y / 9) % 2 === 0 ? 0 : 14; x < W; x += 28) {
        g.fillStyle = "rgba(0,0,0,0.06)";
        g.fillRect(x, y, 1.2, 9);
      }
    }
  } else if (kind === "concrete") {
    // panel seams + weathering
    for (let x = 0; x < W; x += cellW) {
      g.fillStyle = "rgba(0,0,0,0.12)";
      g.fillRect(x, 0, 1.5, H);
    }
    for (let i = 0; i < 40; i++) {
      const x = rand() * W;
      const w = 6 + rand() * 26;
      const y = rand() * H * 0.8;
      const h = 60 + rand() * 240;
      const grd = g.createLinearGradient(0, y, 0, y + h);
      grd.addColorStop(0, "rgba(40,32,24,0.18)");
      grd.addColorStop(1, "rgba(40,32,24,0)");
      g.fillStyle = grd;
      g.fillRect(x, y, w, h);
    }
  } else {
    // glass curtain-wall vertical fins
    for (let x = 0; x < W; x += cellW) {
      g.fillStyle = mixHex(wall, "#ffffff", 0.1);
      g.fillRect(x - 1, 0, 2.5, H);
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = c * cellW;
      const y0 = r * cellH;
      const t = r / rows;
      let w: number;
      let h: number;
      let wx: number;
      let wy: number;
      if (kind === "glass") {
        wx = x0 + 2.5;
        wy = y0 + 3.5;
        w = cellW - 5;
        h = cellH - 9;
      } else if (kind === "concrete") {
        wx = x0 + cellW * 0.14;
        wy = y0 + cellH * 0.15;
        w = cellW * 0.72;
        h = cellH * 0.64;
      } else {
        wx = x0 + cellW * 0.13;
        wy = y0 + cellH * 0.12;
        w = cellW * 0.74;
        h = cellH * 0.66;
      }

      // frame / reveal
      if (kind !== "glass") {
        g.fillStyle = "rgba(0,0,0,0.38)";
        g.fillRect(wx - 2.5, wy - 2.5, w + 5, h + 5);
        gr.fillStyle = "#9a9a9a";
        gr.fillRect(wx - 2.5, wy - 2.5, w + 5, h + 5);
      }

      // reflective glass gradient
      const gmix = clamp(t * 0.95 + (rand() - 0.5) * 0.3, 0, 1);
      const top = mixHex(glassA, glassB, gmix * 0.55);
      const bot = mixHex(glassA, glassB, clamp(gmix + 0.35, 0, 1));
      const gg = g.createLinearGradient(wx, wy, wx + w * 0.3, wy + h);
      gg.addColorStop(0, top);
      gg.addColorStop(1, bot);
      g.fillStyle = gg;
      g.fillRect(wx, wy, w, h);
      // sky glint streak
      g.fillStyle = `rgba(255,255,255,${0.05 + rand() * 0.12})`;
      g.beginPath();
      g.moveTo(wx + w * 0.1, wy);
      g.lineTo(wx + w * 0.42, wy);
      g.lineTo(wx + w * 0.18, wy + h);
      g.lineTo(wx, wy + h);
      g.closePath();
      g.fill();

      gr.fillStyle = "#2c2c2c";
      gr.fillRect(wx, wy, w, h);

      // window mullions
      if (kind === "brick" || kind === "concrete") {
        const frame = kind === "brick" ? "#201a18" : "#3a3d44";
        g.fillStyle = frame;
        g.fillRect(wx + w * 0.5 - 1.5, wy, 3, h);
        g.fillRect(wx, wy + h * 0.42 - 1.5, w, 3);
        gr.fillStyle = "#9a9a9a";
        gr.fillRect(wx + w * 0.5 - 1.5, wy, 3, h);
        gr.fillRect(wx, wy + h * 0.42 - 1.5, w, 3);
      }

      // interior lights (some windows lit, some half-drawn blinds)
      if (rand() < litProb) {
        const lc = rand() < 0.07 ? theme.neon : litColors[Math.floor(rand() * litColors.length)]!;
        const partial = rand() < 0.35;
        const lh = partial ? h * (0.45 + rand() * 0.25) : h;
        ge.globalAlpha = 0.55 + rand() * 0.4;
        ge.fillStyle = lc;
        ge.fillRect(wx + 1, wy + (h - lh), w - 2, lh - 1);
        ge.globalAlpha = 1;
        // warm spill on the albedo
        g.fillStyle = "rgba(255,214,150,0.22)";
        g.fillRect(wx + 1, wy + (h - lh), w - 2, lh - 1);
      }

      if (kind === "concrete") {
        // sill highlight + slab shadow
        g.fillStyle = "rgba(255,255,255,0.22)";
        g.fillRect(wx - 3, wy + h + 3, w + 6, 2.5);
        g.fillStyle = "rgba(0,0,0,0.16)";
        g.fillRect(0, y0 + cellH - 2.5, W, 2.5);
        if (r % 3 === 1) {
          // small balcony rail
          g.fillStyle = "rgba(30,30,34,0.75)";
          g.fillRect(wx - 8, wy + h - 4, w + 16, 3);
          g.fillStyle = "rgba(30,30,34,0.4)";
          for (let bx = wx - 8; bx <= wx + w + 8; bx += 8) g.fillRect(bx, wy + h - 4, 1.5, 14);
        }
      } else if (kind === "brick") {
        // lintel + sill
        g.fillStyle = "rgba(255,255,255,0.14)";
        g.fillRect(wx - 5, wy - 7, w + 10, 4);
        g.fillRect(wx - 5, wy + h + 3, w + 10, 4);
      } else if (kind === "glass") {
        // spandrel shadow band under each floor
        g.fillStyle = mixHex(wall, "#0b1018", 0.45);
        g.fillRect(x0, y0 + cellH - 6.5, cellW, 6.5);
        gr.fillStyle = "#8a8a8a";
        gr.fillRect(x0, y0 + cellH - 6.5, cellW, 6.5);
      }
    }
  }

  // grime / ambient occlusion at street level and under the roofline
  const low = g.createLinearGradient(0, H, 0, H * 0.7);
  low.addColorStop(0, "rgba(0,0,0,0.46)");
  low.addColorStop(0.55, "rgba(0,0,0,0.16)");
  low.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = low;
  g.fillRect(0, 0, W, H);
  const high = g.createLinearGradient(0, 0, 0, H * 0.16);
  high.addColorStop(0, "rgba(255,255,255,0.14)");
  high.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = high;
  g.fillRect(0, 0, W, H);

  // fine speckle so flat walls don't look plastic
  for (let i = 0; i < 520; i++) {
    const x = rand() * W;
    const y = rand() * H;
    g.fillStyle = rand() > 0.5 ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.05)";
    g.fillRect(x, y, 2 + rand() * 3, 2 + rand() * 3);
  }

  return {
    map: canvasTex(cm),
    emissive: canvasTex(ce),
    rough: canvasTex(cr, { linear: true }),
  };
}

export function storefrontSet(theme: Theme, seed: number): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const W = 512;
  const H = 256;
  const cm = mkCanvas(W, H);
  const ce = mkCanvas(W, H);
  const g = ctx2d(cm);
  const ge = ctx2d(ce);
  const rand = mulberry(seed);
  ge.fillStyle = "#000";
  ge.fillRect(0, 0, W, H);

  g.fillStyle = mixHex("#22252d", theme.building, 0.18);
  g.fillRect(0, 0, W, H);

  // signage band
  g.fillStyle = "#14151b";
  g.fillRect(0, 8, W, 52);
  let sx = 22;
  while (sx < W - 30) {
    const bw = 28 + rand() * 54;
    if (sx + bw > W - 16) break;
    const col = rand() > 0.5 ? theme.glow : theme.neon;
    g.fillStyle = col;
    g.fillRect(sx, 30, bw, 8);
    ge.fillStyle = col;
    ge.shadowColor = col;
    ge.shadowBlur = 14;
    ge.fillRect(sx, 30, bw, 8);
    ge.shadowBlur = 0;
    sx += bw + 14;
  }

  const bays = 4;
  const bayW = W / bays;
  for (let b = 0; b < bays; b++) {
    const x0 = b * bayW;
    // pillar
    g.fillStyle = "#1b1e26";
    g.fillRect(x0, 62, 10, H - 62);
    g.fillRect(x0 + bayW - 10, 62, 10, H - 62);
    if (b === 1) {
      // door bay
      const dx = x0 + bayW * 0.3;
      const dw = bayW * 0.4;
      const dg = g.createLinearGradient(0, 96, 0, H - 14);
      dg.addColorStop(0, "#ffe1ad");
      dg.addColorStop(1, "#a55c28");
      g.fillStyle = dg;
      g.fillRect(dx, 92, dw, H - 106);
      g.fillStyle = "#171a20";
      g.fillRect(dx + dw * 0.5 - 2, 92, 4, H - 106);
      g.fillRect(dx, 92, dw, 5);
      g.fillStyle = "#ffd89a";
      g.fillRect(dx + dw * 0.68, 150, 5, 34);
      const eg = ge.createLinearGradient(0, 96, 0, H - 14);
      eg.addColorStop(0, "rgba(255,190,110,0.95)");
      eg.addColorStop(1, "rgba(140,70,24,0.55)");
      ge.fillStyle = eg;
      ge.fillRect(dx, 92, dw, H - 106);
      continue;
    }
    const wx = x0 + 18;
    const wy = 80;
    const ww = bayW - 36;
    const wh = H - 98;
    const wg = g.createLinearGradient(0, wy, 0, wy + wh);
    wg.addColorStop(0, "#ffe6b8");
    wg.addColorStop(0.55, "#e9a453");
    wg.addColorStop(1, "#8f4d22");
    g.fillStyle = wg;
    g.fillRect(wx, wy, ww, wh);
    // interior shelves / silhouettes
    g.fillStyle = "rgba(60,28,10,0.35)";
    for (let sy = wy + 26; sy < wy + wh - 14; sy += 34) g.fillRect(wx + 6, sy, ww - 12, 4);
    g.fillStyle = "rgba(40,18,6,0.4)";
    for (let k = 0; k < 4; k++) {
      const bx = wx + 10 + rand() * (ww - 34);
      const bh = 12 + rand() * 20;
      g.fillRect(bx, wy + wh - bh - 6, 14 + rand() * 12, bh);
    }
    // frame
    g.strokeStyle = "#181b22";
    g.lineWidth = 4;
    g.strokeRect(wx, wy, ww, wh);
    const eg = ge.createLinearGradient(0, wy, 0, wy + wh);
    eg.addColorStop(0, "rgba(255,196,120,0.92)");
    eg.addColorStop(0.6, "rgba(220,120,52,0.6)");
    eg.addColorStop(1, "rgba(120,56,20,0.35)");
    ge.fillStyle = eg;
    ge.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
  }
  // plinth
  g.fillStyle = "#15171d";
  g.fillRect(0, H - 14, W, 14);
  return { map: canvasTex(cm), emissive: canvasTex(ce) };
}

export function roadTexture(): THREE.CanvasTexture {
  const W = 1024;
  const H = 2048;
  const c = mkCanvas(W, H);
  const g = ctx2d(c);
  const rand = mulberry(1337);
  g.fillStyle = "#252a2d";
  g.fillRect(0, 0, W, H);
  // blotches
  for (let i = 0; i < 90; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 30 + rand() * 126;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    const dark = rand() > 0.45;
    grd.addColorStop(0, dark ? "rgba(7,10,12,0.19)" : "rgba(182,192,198,0.08)");
    grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const img = g.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rand() - 0.5) * 24;
    img.data[i] = Math.max(0, Math.min(255, img.data[i]! + n));
    img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1]! + n));
    img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2]! + n));
  }
  g.putImageData(img, 0, 0);
  // tyre wear bands
  for (const cx of [W * 0.22, W * 0.78]) {
    const grd = g.createLinearGradient(cx - 100, 0, cx + 100, 0);
    grd.addColorStop(0, "rgba(0,0,0,0)");
    grd.addColorStop(0.5, "rgba(0,0,0,0.27)");
    grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd;
    g.fillRect(cx - 100, 0, 200, H);
  }
  // cracks
  g.strokeStyle = "rgba(8,10,14,0.35)";
  g.lineWidth = 1.8;
  for (let i = 0; i < 13; i++) {
    let x = rand() * W;
    let y = rand() * H;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 8; k++) {
      x += (rand() - 0.5) * 64;
      y += 20 + rand() * 42;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // lane dashes
  g.fillStyle = "rgba(226,229,226,0.8)";
  for (let y = 0; y < H; y += 256) {
    g.fillRect(236, y + 16, 12, 112);
    g.fillRect(768, y + 16, 12, 112);
  }
  // double yellow centre line
  g.fillStyle = "rgba(208,166,56,0.88)";
  g.fillRect(492, 0, 8, H);
  g.fillRect(518, 0, 8, H);
  // edge lines
  g.fillStyle = "rgba(226,230,226,0.72)";
  g.fillRect(20, 0, 8, H);
  g.fillRect(W - 28, 0, 8, H);
  return canvasTex(c, { repeat: true });
}

/** Fine aggregate normal detail keeps wet asphalt highlights from reading as plastic. */
export function roadNormalTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 1024;
  const c = mkCanvas(W, H);
  const g = ctx2d(c);
  const rand = mulberry(84191);
  const height = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const broad = Math.sin(x * 0.047 + Math.sin(y * 0.013) * 1.9) * 0.12
        + Math.sin(y * 0.031 + Math.sin(x * 0.019) * 2.2) * 0.1;
      height[y * W + x] = 0.5 + broad + (rand() - 0.5) * 0.15;
    }
  }
  const image = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const above = ((y + H - 1) % H) * W;
    const below = ((y + 1) % H) * W;
    for (let x = 0; x < W; x++) {
      const left = (x + W - 1) % W;
      const right = (x + 1) % W;
      const dx = (height[y * W + left]! - height[y * W + right]!) * 2.3;
      const dy = (height[above + x]! - height[below + x]!) * 2.3;
      const i = (y * W + x) * 4;
      image.data[i] = clamp(Math.round(128 + dx * 255), 0, 255);
      image.data[i + 1] = clamp(Math.round(128 + dy * 255), 0, 255);
      image.data[i + 2] = 255;
      image.data[i + 3] = 255;
    }
  }
  g.putImageData(image, 0, 0);
  return canvasTex(c, { repeat: true, linear: true });
}

/** Linear roughness variation gives puddled areas a sharper reflection than dry aggregate. */
export function roadRoughnessTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 1024;
  const c = mkCanvas(W, H);
  const g = ctx2d(c);
  const rand = mulberry(22871);
  const image = g.createImageData(W, H);
  for (let i = 0; i < image.data.length; i += 4) {
    const value = clamp(Math.round((0.68 + (rand() - 0.5) * 0.16) * 255), 150, 220);
    image.data[i] = value;
    image.data[i + 1] = value;
    image.data[i + 2] = value;
    image.data[i + 3] = 255;
  }
  g.putImageData(image, 0, 0);
  for (let i = 0; i < 36; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const rx = 10 + rand() * 40;
    const ry = 20 + rand() * 110;
    const radius = Math.max(rx, ry);
    g.save();
    g.translate(x, y);
    g.scale(rx / radius, ry / radius);
    const gradient = g.createRadialGradient(0, 0, 1, 0, 0, radius);
    gradient.addColorStop(0, "rgba(0,0,0,0.54)");
    gradient.addColorStop(0.52, "rgba(0,0,0,0.22)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gradient;
    g.fillRect(-radius, -radius, radius * 2, radius * 2);
    g.restore();
  }
  return canvasTex(c, { repeat: true, linear: true });
}

export function sidewalkTexture(): THREE.CanvasTexture {
  const c = mkCanvas(256, 256);
  const g = ctx2d(c);
  const rand = mulberry(4242);
  g.fillStyle = "#b8b3a8";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = rand() > 0.5 ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.07)";
    g.fillRect(rand() * 256, rand() * 256, 1 + rand() * 3, 1 + rand() * 3);
  }
  g.strokeStyle = "rgba(70,64,56,0.42)";
  g.lineWidth = 2;
  for (let p = 0; p <= 256; p += 64) {
    g.beginPath();
    g.moveTo(p, 0);
    g.lineTo(p, 256);
    g.moveTo(0, p);
    g.lineTo(256, p);
    g.stroke();
  }
  return canvasTex(c, { repeat: true });
}

export function groundTexture(): THREE.CanvasTexture {
  const c = mkCanvas(512, 512);
  const g = ctx2d(c);
  const rand = mulberry(909);
  g.fillStyle = "#9b9587";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 140; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 20 + rand() * 90;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    const dark = rand() > 0.5;
    grd.addColorStop(0, dark ? "rgba(52,46,38,0.18)" : "rgba(214,204,182,0.14)");
    grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = rand() > 0.5 ? "rgba(30,26,20,0.12)" : "rgba(255,248,230,0.1)";
    g.fillRect(rand() * 512, rand() * 512, 1.5 + rand() * 3, 1.5 + rand() * 3);
  }
  return canvasTex(c, { repeat: true });
}

export function signTexture(text: string, glow: string, neon: string): THREE.CanvasTexture {
  const W = 1024;
  const H = 300;
  const c = mkCanvas(W, H);
  const g = ctx2d(c);
  g.fillStyle = "#0c0b10";
  g.fillRect(0, 0, W, H);
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "rgba(255,255,255,0.07)");
  bg.addColorStop(0.5, "rgba(255,255,255,0)");
  bg.addColorStop(1, "rgba(0,0,0,0.35)");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = glow;
  g.lineWidth = 8;
  g.strokeRect(14, 14, W - 28, H - 28);
  g.strokeStyle = "rgba(255,255,255,0.25)";
  g.lineWidth = 2;
  g.strokeRect(26, 26, W - 52, H - 52);
  g.font = '900 142px "Arial Black", Impact, sans-serif';
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = glow;
  g.shadowBlur = 38;
  g.fillStyle = glow;
  g.fillText(text, W / 2, H * 0.44);
  g.shadowBlur = 10;
  g.fillStyle = "#fff6e8";
  g.fillText(text, W / 2, H * 0.44);
  g.shadowBlur = 0;
  g.fillStyle = neon;
  g.fillRect(60, H - 58, W - 120, 14);
  g.fillStyle = glow;
  g.fillRect(60, H - 58, 150, 14);
  return canvasTex(c);
}

export function checkerTexture(): THREE.CanvasTexture {
  const c = mkCanvas(512, 128);
  const g = ctx2d(c);
  const cols = 16;
  const rows = 2;
  const cw = 512 / cols;
  const ch = 128 / rows;
  for (let r = 0; r < rows; r++) {
    for (let x = 0; x < cols; x++) {
      g.fillStyle = (x + r) % 2 === 0 ? "#f3efe6" : "#14161c";
      g.fillRect(x * cw, r * ch, cw, ch);
    }
  }
  return canvasTex(c);
}

export function blobTexture(): THREE.CanvasTexture {
  const c = mkCanvas(128, 128);
  const g = ctx2d(c);
  const grd = g.createRadialGradient(64, 64, 6, 64, 64, 62);
  grd.addColorStop(0, "rgba(0,0,0,0.62)");
  grd.addColorStop(0.55, "rgba(0,0,0,0.32)");
  grd.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return canvasTex(c);
}

export function glowTexture(): THREE.CanvasTexture {
  const c = mkCanvas(128, 128);
  const g = ctx2d(c);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,0.95)");
  grd.addColorStop(0.35, "rgba(255,255,255,0.45)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return canvasTex(c);
}
