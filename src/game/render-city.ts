import * as THREE from "three";
import { sample, type Track } from "./track";
import { facadeSet, hashStr, mulberry, storefrontSet, type FacadeKind } from "./render-util";

export type CityCtx = {
  scene: THREE.Scene;
  keep: <T>(res: T) => T;
  coarse: boolean;
};

function boundsOf(track: Track): { minX: number; maxX: number; minZ: number; maxZ: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of track.points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  return { minX, maxX, minZ, maxZ };
}

/**
 * HD city block: three facade systems (glass curtain wall, concrete mid-rise,
 * brick industrial) with lit windows, glowing storefront podiums, awnings,
 * parapets, rooftop plant, water tanks, antennas with beacons and neon edges,
 * plus a hazy two-layer skyline on the horizon.
 */
export function buildCity(ctx: CityCtx, track: Track): void {
  const { scene, keep, coarse } = ctx;
  const theme = track.theme;
  const seed = hashStr(track.id) + track.points.length * 131;
  const half = track.width * 0.5;

  /* ---------------- materials ---------------- */
  const kinds: FacadeKind[] = ["glass", "concrete", "brick"];
  const mats = kinds.map((kind, i) => {
    const set = facadeSet(kind, theme, seed + i * 977);
    keep(set.map);
    keep(set.emissive);
    keep(set.rough);
    return keep(
      new THREE.MeshStandardMaterial({
        map: set.map,
        emissiveMap: set.emissive,
        roughnessMap: set.rough,
        bumpMap: set.rough,
        bumpScale: kind === "brick" ? 0.16 : kind === "concrete" ? 0.09 : 0.025,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.58,
        roughness: 1,
        metalness: kind === "glass" ? 0.5 : 0.12,
        envMapIntensity: kind === "glass" ? 0.95 : 0.35,
      }),
    );
  });

  const store = storefrontSet(theme, seed + 41);
  keep(store.map);
  keep(store.emissive);
  const podiumMat = keep(
    new THREE.MeshStandardMaterial({
      map: store.map,
      emissiveMap: store.emissive,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.95,
      roughness: 0.55,
      metalness: 0.15,
      envMapIntensity: 0.5,
    }),
  );
  const awningMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }));
  const corniceMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.2 }));
  const roofMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.15 }));
  const tankMat = keep(new THREE.MeshStandardMaterial({ color: 0x7a6653, roughness: 0.85, metalness: 0.2 }));
  const antMat = keep(new THREE.MeshStandardMaterial({ color: 0x2c303a, roughness: 0.45, metalness: 0.7 }));
  const beaconMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0x330000,
      emissive: 0xff2233,
      emissiveIntensity: 3.4,
      roughness: 0.4,
    }),
  );
  const stripMat = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));

  const box = keep(new THREE.BoxGeometry(1, 1, 1));
  const maxB = coarse ? 84 : 176;

  const inst = (geo: unknown, mat: unknown, cap: number, cast = !coarse): THREE.InstancedMesh => {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.castShadow = cast;
    m.receiveShadow = false;
    m.count = 0;
    scene.add(m);
    return m;
  };

  const bodies = [0, 1, 2].map((i) => inst(box, mats[i], maxB));
  const podiums = inst(box, podiumMat, maxB);
  const awnings = inst(box, awningMat, maxB, false);
  const cornices = inst(box, corniceMat, maxB);
  const roofUnits = inst(box, roofMat, maxB);
  const tanks = inst(keep(new THREE.CylinderGeometry(0.85, 0.85, 1.9, 12)), tankMat, maxB);
  const antennas = inst(keep(new THREE.CylinderGeometry(0.05, 0.08, 4.6, 6)), antMat, maxB, false);
  const beacons = inst(keep(new THREE.SphereGeometry(0.14, 8, 6)), beaconMat, maxB, false);
  const strips = inst(box, stripMat, maxB * 2, false);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const put = (
    mesh: THREE.InstancedMesh,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    yaw = 0,
    col?: THREE.Color,
  ): void => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    const i = mesh.count;
    if (i >= mesh.instanceMatrix.count) return;
    mesh.setMatrixAt(i, dummy.matrix);
    if (col) mesh.setColorAt(i, col);
    mesh.count = i + 1;
  };

  /* ---------------- street-side blocks ---------------- */
  const rand = mulberry(seed * 7 + 3);
  const sky = theme.skyline;
  const heightMul = sky === "tall" ? 1.5 : sky === "mid" ? 1.0 : 0.72;
  const maxH = sky === "tall" ? 44 : sky === "mid" ? 25 : 13;
  const step = coarse ? 20 : 12.5;
  const awningColors = [0x2f6fbe, 0x2e8b57, 0xc4473a, 0xe6d7a8, 0xd35400];
  const trimColors = [0x2a2d35, 0x33302c, 0x252a33];
  const roofColors = [0x3a3f48, 0x33363d, 0x4a4d55];
  const neonGlow = new THREE.Color(theme.glow);
  const neonCool = new THREE.Color(theme.neon);
  let built = 0;
  let total = 0;

  for (let s = 3; s < track.total && built < maxB; s += step) {
    const sm = sample(track, s);
    const yaw = Math.atan2(sm.tx, sm.tz);
    for (const side of [-1, 1]) {
      if (built >= maxB) break;
      const r1 = rand();
      const r2 = rand();
      const r3 = rand();
      const r4 = rand();
      const r5 = rand();
      const r6 = rand();
      if (r1 < 0.07) continue; // occasional plaza gap

      const spike = r3 < 0.16 ? 1.55 : r3 < 0.3 ? 1.22 : 1;
      const bh = Math.min(maxH, (6.5 + r2 * 8) * heightMul * spike);
      const bw = 8 + r4 * 5.5 + (bh > 15 ? 1.5 : 0);
      const bd = 6.5 + r5 * 4;
      const dist = half + 4.6 + bw * 0.5 + r6 * 1.6;
      const x = sm.x + sm.rx * side * dist;
      const z = sm.z + sm.rz * side * dist;
      const variant = bh > 17 || (sky === "tall" && r5 > 0.6) ? 0 : bh > 9 + r6 * 3 ? 1 : 2;
      total++;

      // tower body
      const tint = 0.88 + r4 * 0.16;
      color.setRGB(tint, tint * (0.95 + r6 * 0.06), tint * (0.9 + r1 * 0.1));
      put(bodies[variant]!, x, bh * 0.5, z, bw, bh, bd, yaw, color);
      built++;

      const nearDist = dist - bw * 0.5;
      const hasShop = r6 > 0.24;

      if (hasShop) {
        // street-level storefront podium (varied warmth / brightness via tint)
        const pc = 0.55 + r3 * 0.32;
        color.setRGB(pc, pc * 0.98, pc * 0.95);
        put(
          podiums,
          sm.x + sm.rx * side * (nearDist - 1.15),
          1.95,
          sm.z + sm.rz * side * (nearDist - 1.15),
          2.3,
          3.9,
          bd * 0.86,
          yaw,
          color,
        );

        // awning
        color.set(awningColors[(total + Math.floor(r2 * 5)) % awningColors.length]!);
        put(
          awnings,
          sm.x + sm.rx * side * (nearDist - 2.35),
          3.12,
          sm.z + sm.rz * side * (nearDist - 2.35),
          0.9,
          0.14,
          bd * 0.8,
          yaw,
          color,
        );
      } else {
        // low base course on buildings without a shopfront
        color.set(track.theme.building).multiplyScalar(0.4);
        put(cornices, x, 0.8, z, bw + 0.24, 1.6, bd + 0.24, yaw, color);
      }

      // parapet / cornice
      color.set(trimColors[total % trimColors.length]!);
      put(cornices, x, bh + 0.22, z, bw + 0.6, 0.5, bd + 0.6, yaw, color);

      // local axes: localX = (tz, -tx), localZ = tangent (tx, tz)
      const lx = sm.tz;
      const lz = -sm.tx;
      const tx = sm.tx;
      const tz = sm.tz;

      // rooftop plant
      if (r2 > 0.25) {
        const ox = (r4 - 0.5) * bw * 0.32;
        const oz = (r1 - 0.5) * bd * 0.32;
        color.set(roofColors[total % roofColors.length]!);
        put(
          roofUnits,
          x + lx * ox + tx * oz,
          bh + 0.5 + 0.55,
          z + lz * ox + tz * oz,
          bw * 0.3,
          1.15,
          bd * 0.32,
          yaw,
          color,
        );
      }

      // water tank on low / mid rises
      if (variant !== 0 && r5 > 0.55) {
        const ox = (r6 - 0.5) * bw * 0.35;
        const oz = (r3 - 0.5) * bd * 0.3;
        put(tanks, x + lx * ox + tx * oz, bh + 0.5 + 0.95, z + lz * ox + tz * oz, 1, 1, 1, yaw);
      }

      // antenna + beacon on tall towers
      if (variant === 0 && bh > 17 && r6 > 0.25) {
        put(antennas, x, bh + 0.5 + 2.3, z, 1, 1, 1, 0);
        put(beacons, x, bh + 0.5 + 4.65, z, 1, 1, 1, 0);
      }

      // neon edge strips on the road-facing facade
      if ((variant === 0 && bh > 11) || (variant === 1 && r4 > 0.72)) {
        const sh = bh * 0.6;
        for (const end of [-1, 1]) {
          const ex = x - sm.rx * side * (bw * 0.5 + 0.06) + tx * end * bd * 0.42;
          const ez = z - sm.rz * side * (bw * 0.5 + 0.06) + tz * end * bd * 0.42;
          color.copy((total + end) % 2 === 0 ? neonGlow : neonCool).multiplyScalar(1.8);
          put(strips, ex, bh * 0.52 + 0.6, ez, 0.16, sh, 0.16, 0, color);
        }
      }
    }
  }

  for (const mesh of [bodies[0]!, bodies[1]!, bodies[2]!, podiums, awnings, cornices, roofUnits, tanks, antennas, beacons, strips]) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  /* ---------------- distant hazy skyline ---------------- */
  const b = boundsOf(track);
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  let maxR = 0;
  for (const p of track.points) maxR = Math.max(maxR, Math.hypot(p.x - cx, p.z - cz));
  const horizon = new THREE.Color(theme.skyHorizon);

  for (const layer of [0, 1]) {
    const count = coarse ? 26 : 46;
    const col = new THREE.Color("#232b3b").lerp(horizon, layer === 0 ? 0.34 : 0.6);
    const mat = keep(new THREE.MeshStandardMaterial({ color: col, roughness: 1, metalness: 0, fog: false }));
    const mesh = new THREE.InstancedMesh(box, mat, count);
    const rr = mulberry(seed + layer * 53 + 11);
    const baseR = maxR + (layer === 0 ? 120 : 235);
    const factor = sky === "tall" ? 1.25 : sky === "low" ? 0.7 : 1;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + rr() * 0.12;
      const radius = baseR + rr() * (layer === 0 ? 70 : 110);
      const h = ((layer === 0 ? 26 : 40) + rr() * (layer === 0 ? 40 : 78)) * factor;
      const w = 14 + rr() * 20;
      dummy.position.set(cx + Math.cos(ang) * radius, h * 0.5 - 2, cz + Math.sin(ang) * radius);
      dummy.rotation.set(0, rr() * Math.PI, 0);
      dummy.scale.set(w, h, w * (0.7 + rr() * 0.5));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    scene.add(mesh);
  }
}
