import * as THREE from "three";
import { sample, type Track } from "./track";
import { foliageGeometry, shopSignTexture, surfaceMaps } from "./render-surfaces";
import { hashStr, mulberry } from "./render-util";

export type CityCtx = {
  scene: THREE.Scene;
  keep: <T>(res: T) => T;
  coarse: boolean;
};

function makeInstanced(
  scene: THREE.Scene,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  capacity: number,
  castShadow: boolean,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.count = 0;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

/** Rockport-inspired street dressing: compact low-rise blocks, shops, utility poles and autumn trees. */
export function buildCity(ctx: CityCtx, track: Track): void {
  const { scene, keep, coarse } = ctx;
  const theme = track.theme;
  const rand = mulberry(hashStr(track.id) + track.points.length * 131);
  const half = track.width * 0.5;
  const box = keep(new THREE.BoxGeometry(1, 1, 1));
  const plaster = surfaceMaps(keep, "painted_plaster_wall");
  plaster.map.repeat.set(1.8, 2.2);
  plaster.normalMap.repeat.set(1.8, 2.2);
  plaster.roughnessMap.repeat.set(1.8, 2.2);

  const wallMats = [
    keep(new THREE.MeshStandardMaterial({ ...plaster, color: 0x9b8f79, roughness: 0.88, metalness: 0.02, envMapIntensity: 0.18 })),
    keep(new THREE.MeshStandardMaterial({ ...plaster, color: 0x7d8580, roughness: 0.9, metalness: 0.01, envMapIntensity: 0.16 })),
    keep(new THREE.MeshStandardMaterial({ ...plaster, color: 0x806b5f, roughness: 0.92, metalness: 0.01, envMapIntensity: 0.15 })),
  ];
  const trim = keep(new THREE.MeshStandardMaterial({ color: 0x34383a, roughness: 0.72, metalness: 0.25, envMapIntensity: 0.22 }));
  const roof = keep(new THREE.MeshStandardMaterial({ color: 0x353a3c, roughness: 0.9, metalness: 0.06 }));
  const glass = keep(new THREE.MeshPhysicalMaterial({ color: 0x283d43, roughness: 0.2, metalness: 0.15, clearcoat: 0.45, clearcoatRoughness: 0.22, envMapIntensity: 0.7 }));
  const warmWindow = keep(new THREE.MeshStandardMaterial({ color: 0x8e6849, emissive: 0x3a2010, emissiveIntensity: 0.22, roughness: 0.38, metalness: 0.05 }));
  const darkWindow = keep(new THREE.MeshStandardMaterial({ color: 0x34474a, roughness: 0.32, metalness: 0.16, envMapIntensity: 0.62 }));
  const awningMats = [0x4b5653, 0x6c5945, 0x75534b, 0x3e515b].map((color) => keep(new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.03 })));
  const signBack = keep(new THREE.MeshStandardMaterial({ color: 0x1e2424, roughness: 0.56, metalness: 0.15 }));
  const shopNames = ["BENGKEL MOTOR", "WARUNG SARI", "TOKO MAKMUR", "KOPI • ROTI", "JAYA ELEKTRONIK", "APOTEK SEHAT", "CUCI MOBIL", "TOKO BANGUNAN"];
  const lampMat = keep(new THREE.MeshStandardMaterial({ color: 0x161b1c, roughness: 0.48, metalness: 0.68 }));
  const amberLamp = keep(new THREE.MeshStandardMaterial({ color: 0x5b2d14, emissive: 0xf28b32, emissiveIntensity: 1.7, roughness: 0.34 }));

  const max = coarse ? 58 : 110;
  const bodies = wallMats.map((material) => makeInstanced(scene, box, material, max, !coarse));
  const roofs = makeInstanced(scene, box, roof, max, !coarse);
  const trims = makeInstanced(scene, box, trim, max * 3, !coarse);
  const windows = makeInstanced(scene, box, darkWindow, max * 10, false);
  const litWindows = makeInstanced(scene, box, warmWindow, max * 4, false);
  const awnings = awningMats.map((material) => makeInstanced(scene, box, material, max * 2, false));
  const dummy = new THREE.Object3D();
  const put = (mesh: THREE.InstancedMesh, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, color?: THREE.Color): void => {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count, dummy.matrix);
    if (color) mesh.setColorAt(mesh.count, color);
    mesh.count++;
  };

  let built = 0;
  let index = 0;
  const step = coarse ? 24 : 17;
  for (let s = 5; s < track.total && built < max; s += step) {
    const sm = sample(track, s);
    const yaw = Math.atan2(sm.tx, sm.tz);
    for (const side of [-1, 1]) {
      if (built >= max) break;
      if (rand() < 0.08) continue;
      const bw = 7.4 + rand() * 4.2;
      const bd = 9.5 + rand() * 7.5;
      const floors = rand() < 0.2 ? 3 : rand() < 0.7 ? 2 : 1;
      const bh = floors * (2.7 + rand() * 0.22) + 0.6;
      const dist = half + 2.9 + bw * 0.5;
      const x = sm.x + sm.rx * side * dist;
      const z = sm.z + sm.rz * side * dist;
      const variant = index++ % wallMats.length;
      put(bodies[variant]!, x, bh * 0.5, z, bw, bh, bd, yaw);
      put(roofs, x, bh + 0.08, z, bw + 0.18, 0.16, bd + 0.18, yaw);
      put(trims, x, 0.42, z, bw + 0.18, 0.84, bd + 0.18, yaw);
      // The block sits outside the road; its road-facing wall points back
      // toward the center line, hence the negative side sign.
      const outward = -side;
      const facade = bw * 0.5 + 0.08;
      const lx = sm.tz;
      const lz = -sm.tx;
      const tx = sm.tx;
      const tz = sm.tz;
      const bays = Math.max(2, Math.floor(bd / 3.1));
      const rows = Math.max(1, floors);
      for (let row = 0; row < rows; row++) {
        for (let bay = 0; bay < bays; bay++) {
          const along = (bay - (bays - 1) * 0.5) * (bd / bays);
          const px = x + tx * along + sm.rx * outward * facade;
          const pz = z + tz * along + sm.rz * outward * facade;
          const py = 1.35 + row * 2.72;
          const material = row === 0 && rand() < 0.62 ? litWindows : windows;
          put(material, px, py, pz, 0.07, row === 0 ? 1.3 : 0.78, Math.min(1.0, bd / bays - 0.28), yaw);
        }
      }
      // One deep awning and one weathered shop band per street frontage.
      const awning = awnings[(index + side + 4) % awnings.length]!;
      put(awning, x + sm.rx * outward * (facade + 0.24), 2.35, z, 0.46, 0.11, bd * 0.44, yaw);
      if (rand() > 0.2) {
        const signTex = keep(shopSignTexture(shopNames[index % shopNames.length]!));
        const signMat = keep(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.68, metalness: 0.02 }));
        const signGroup = new THREE.Group();
        signGroup.position.set(x + sm.rx * outward * (facade + 0.13), 2.85, z);
        signGroup.rotation.y = Math.atan2(sm.rx * outward, sm.rz * outward);
        const back = new THREE.Mesh(keep(new THREE.BoxGeometry(5.2, 0.82, 0.09)), signBack);
        back.castShadow = true;
        signGroup.add(back);
        const sign = new THREE.Mesh(keep(new THREE.PlaneGeometry(5, 0.7)), signMat);
        sign.position.z = 0.052;
        signGroup.add(sign);
        scene.add(signGroup);
      }
      // Rooftop water tanks / HVAC boxes provide the clutter that sells Rockport.
      if (rand() > 0.25) {
        const ac = new THREE.Mesh(keep(new THREE.BoxGeometry(1.1, 0.65, 0.86)), roof);
        ac.position.set(x + lx * (rand() - 0.5) * bw * 0.45, bh + 0.45, z + lz * (rand() - 0.5) * bw * 0.4);
        ac.rotation.y = yaw;
        ac.castShadow = true;
        scene.add(ac);
      }
      built++;
    }
  }
  for (const mesh of [...bodies, roofs, trims, windows, litWindows, ...awnings]) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  // Utility poles and restrained sodium lamps: street lights are practical, not neon decoration.
  const poleGeo = keep(new THREE.CylinderGeometry(0.055, 0.09, 5.1, 8));
  const armGeo = keep(new THREE.BoxGeometry(0.08, 0.08, 1.35));
  const bulbGeo = keep(new THREE.SphereGeometry(0.12, 8, 6));
  const poles = makeInstanced(scene, poleGeo, lampMat, coarse ? 30 : 65, true);
  const arms = makeInstanced(scene, armGeo, lampMat, coarse ? 30 : 65, false);
  const bulbs = makeInstanced(scene, bulbGeo, amberLamp, coarse ? 30 : 65, false);
  let lamps = 0;
  for (let s = 16; s < track.total && lamps < poles.instanceMatrix.count; s += 30) {
    const sm = sample(track, s);
    const side = lamps % 2 ? -1 : 1;
    const dist = half + 1.15;
    const x = sm.x + sm.rx * side * dist;
    const z = sm.z + sm.rz * side * dist;
    put(poles, x, 2.55, z, 1, 1, 1, 0);
    put(arms, x - sm.rx * side * 0.46, 5.02, z - sm.rz * side * 0.46, 1, 1, 1, Math.atan2(-sm.rx * side, -sm.rz * side));
    put(bulbs, x - sm.rx * side * 0.96, 4.9, z - sm.rz * side * 0.96, 1, 1, 1, 0);
    lamps++;
  }
  for (const mesh of [poles, arms, bulbs]) mesh.instanceMatrix.needsUpdate = true;

  // Broadleaf trees with visible individual leaves and warm autumn variation.
  const trunk = keep(new THREE.CylinderGeometry(0.12, 0.22, 3.5, 9));
  const trunkMat = keep(new THREE.MeshStandardMaterial({ color: 0x4e3a2c, roughness: 0.94 }));
  const canopyMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, roughness: 0.88, metalness: 0, side: THREE.DoubleSide }));
  const canopyGeo = keep(foliageGeometry());
  const treeCount = Math.min(coarse ? 18 : 34, Math.ceil(track.total / 16));
  const trunks = makeInstanced(scene, trunk, trunkMat, treeCount, !coarse);
  let trees = 0;
  for (let s = 9; s < track.total && trees < treeCount; s += 16) {
    const sm = sample(track, s);
    const side = trees % 2 ? -1 : 1;
    const dist = half + 4 + rand() * 2.2;
    const x = sm.x + sm.rx * side * dist;
    const z = sm.z + sm.rz * side * dist;
    put(trunks, x, 1.75, z, 1, 1, 1, rand() * Math.PI);
    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.position.set(x, 3.6 + rand() * 0.4, z);
    canopy.scale.setScalar(1.15 + rand() * 0.45);
    canopy.rotation.y = rand() * Math.PI * 2;
    canopy.castShadow = !coarse;
    scene.add(canopy);
    trees++;
  }
  trunks.instanceMatrix.needsUpdate = true;
}
