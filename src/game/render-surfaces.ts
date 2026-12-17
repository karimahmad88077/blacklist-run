import * as THREE from "three";
import { canvasTex, ctx2d, mkCanvas, mulberry } from "./render-util";

/** Colour maps are sRGB; normals and roughness stay linear. */
export function surfaceMaps(keep: <T>(res: T) => T, asset: string) {
  const loader = new THREE.TextureLoader();
  const load = (channel: string, color = false): THREE.Texture => {
    const texture = keep(loader.load(`${import.meta.env.BASE_URL}textures/${asset}-${channel}.jpg`));
    texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 8;
    return texture;
  };
  return { map: load("Diffuse", true), normalMap: load("nor_gl"), roughnessMap: load("Rough") };
}

/** Individual leaves with gaps and irregular silhouettes, rather than solid spheres. */
export function foliageGeometry(): THREE.BufferGeometry {
  const rand = mulberry(4815);
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const color = new THREE.Color();
  for (let i = 0; i < 380; i++) {
    const a = rand() * Math.PI * 2;
    const elevation = rand() * 2 - 1;
    const r = Math.cbrt(rand()) * 1.45;
    const horizontal = Math.sqrt(1 - elevation * elevation);
    const x = Math.cos(a) * horizontal * r;
    const y = elevation * r * 0.72;
    const z = Math.sin(a) * horizontal * r;
    const yaw = rand() * Math.PI * 2;
    const tilt = rand() * 1.6 - 0.8;
    const size = 0.1 + rand() * 0.13;
    const start = positions.length / 3;
    color.set([0x45593b, 0x61734b, 0x364b30, 0x7b8756][i % 4]!).multiplyScalar(0.8 + rand() * 0.4);
    for (const [u, v] of [[0, -1], [-0.5, -0.25], [-0.45, 0.45], [0, 1], [0.45, 0.45], [0.5, -0.25], [0, 0]]) {
      const lx = u! * size;
      const lz = v! * size;
      positions.push(x + lx * Math.cos(yaw) - lz * Math.sin(yaw), y + lz * Math.sin(tilt) + (u === 0 && v === 0 ? 0.025 : 0), z + lx * Math.sin(yaw) + lz * Math.cos(yaw));
      colors.push(color.r, color.g, color.b);
    }
    for (let k = 0; k < 6; k++) indices.push(start + 6, start + k, start + (k + 1) % 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function shopSignTexture(text = "AUTO SERVICE"): THREE.CanvasTexture {
  const canvas = mkCanvas(1024, 256);
  const g = ctx2d(canvas);
  g.fillStyle = "#4b4f4a";
  g.fillRect(0, 0, 1024, 256);
  g.fillStyle = "#d5c8a6";
  g.textAlign = "center";
  g.font = "bold 76px Arial";
  g.fillText(text, 512, 126);
  g.font = "20px Arial";
  g.fillText("BUKA SETIAP HARI  •  08.00 – 21.00", 512, 180);
  g.strokeStyle = "#c2b58f";
  g.lineWidth = 8;
  g.strokeRect(10, 10, 1004, 236);
  const rand = mulberry(442);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(31,29,24,${rand() * 0.14})`;
    g.fillRect(rand() * 1024, rand() * 256, rand() * 22, 1 + rand() * 2);
  }
  return canvasTex(canvas);
}
