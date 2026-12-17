import * as THREE from "three";
import type { CarSim } from "./sim";
import { buildProfile, clamp, taperGeometry } from "./render-util";

export type CarVisual = {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  steer: THREE.Object3D[];
  brakes: THREE.MeshStandardMaterial[];
  flame: THREE.Object3D;
  /** Police light bar emitters (empty for civilian cars). */
  lightbar: THREE.MeshStandardMaterial[];
};

export type BuildCtx = {
  keep: <T>(res: T) => T;
  blobTex: THREE.CanvasTexture;
  glowTex: THREE.CanvasTexture;
  rbox: (w: number, h: number, d: number, r?: number) => THREE.BufferGeometry;
};

/** Reuse the Blender-exported hero car while keeping the simulation's wheel and brake hooks. */
export function buildBlenderCarVisual(
  ctx: BuildCtx,
  car: CarSim,
  player: boolean,
  template: THREE.Group,
): CarVisual | null {
  const group = template.clone(true);
  group.name = `car-${car.name}`;
  const materials = new Map<THREE.Material, THREE.Material>();
  const brakes: THREE.MeshStandardMaterial[] = [];
  const cloneMaterial = (source: THREE.Material): THREE.Material => {
    const existing = materials.get(source);
    if (existing) return existing;
    const cloned = ctx.keep(source.clone());
    if (cloned.name === "CarPaint" && "color" in cloned) {
      const paint = cloned as THREE.MeshPhysicalMaterial;
      paint.color.set(car.color);
      paint.metalness = 0.7;
      paint.roughness = 0.2;
      paint.clearcoat = 1;
      paint.clearcoatRoughness = 0.08;
      paint.envMapIntensity = 1.55;
    }
    if (cloned.name === "BrakeLamp" && "emissiveIntensity" in cloned) {
      brakes.push(cloned as THREE.MeshStandardMaterial);
    }
    materials.set(source, cloned);
    return cloned;
  };
  group.traverse((object: THREE.Object3D) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.castShadow = player || car.isBoss;
    object.receiveShadow = true;
    if (Array.isArray(object.material)) object.material = object.material.map(cloneMaterial);
    else object.material = cloneMaterial(object.material);
  });

  const wheels: THREE.Object3D[] = [];
  const steer: THREE.Object3D[] = [];
  for (const label of ["FL", "FR", "RL", "RR"]) {
    const pivot = group.getObjectByName(`wheel_${label}`);
    const spin = group.getObjectByName(`wheelSpin_${label}`);
    if (!pivot || !spin) return null;
    wheels.push(spin);
    if (label === "FL" || label === "FR") steer.push(pivot);
  }

  const lightbar: THREE.MeshStandardMaterial[] = [];
  if (car.police) {
    const barMat = ctx.keep(new THREE.MeshStandardMaterial({ color: 0x11171d, roughness: 0.35, metalness: 0.72 }));
    const addBar = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number): void => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, 1.54, 0.12);
      mesh.castShadow = true;
      group.add(mesh);
    };
    addBar(ctx.rbox(0.94, 0.055, 0.2, 0.025), barMat, 0);
    const red = ctx.keep(new THREE.MeshStandardMaterial({ color: 0x4b080c, emissive: 0xff1724, emissiveIntensity: 2.4, roughness: 0.24 }));
    const blue = ctx.keep(new THREE.MeshStandardMaterial({ color: 0x07113f, emissive: 0x2266ff, emissiveIntensity: 0.25, roughness: 0.24 }));
    addBar(ctx.rbox(0.35, 0.11, 0.17, 0.035), red, -0.26);
    addBar(ctx.rbox(0.35, 0.11, 0.17, 0.035), blue, 0.26);
    lightbar.push(red, blue);
  }

  const flame = new THREE.Group();
  const outerMat = ctx.keep(new THREE.MeshBasicMaterial({
    color: 0x4fc8ff, transparent: true, opacity: 0.58,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }));
  const innerMat = ctx.keep(new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.82,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }));
  const outerGeo = ctx.keep(new THREE.ConeGeometry(0.105, 0.78, 10, 1, true));
  outerGeo.rotateX(Math.PI / 2);
  outerGeo.translate(0, 0, 0.39);
  const innerGeo = ctx.keep(new THREE.ConeGeometry(0.058, 0.5, 8, 1, true));
  innerGeo.rotateX(Math.PI / 2);
  innerGeo.translate(0, 0, 0.25);
  for (const side of [-1, 1]) {
    const outer = new THREE.Mesh(outerGeo, outerMat);
    const inner = new THREE.Mesh(innerGeo, innerMat);
    outer.position.set(side * 0.46, 0.39, 2.26);
    inner.position.copy(outer.position);
    flame.add(outer, inner);
  }
  flame.visible = false;
  group.add(flame);

  const glowColor = car.isBoss ? "#ff2d55" : player ? "#2ee6ff" : "#ffb347";
  const underglow = new THREE.Mesh(
    ctx.keep(new THREE.PlaneGeometry(3.4, 5.8)),
    ctx.keep(new THREE.MeshBasicMaterial({
      map: ctx.glowTex,
      color: new THREE.Color(glowColor),
      transparent: true,
      opacity: player ? 0.16 : car.isBoss ? 0.18 : 0.08,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })),
  );
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.y = 0.045;
  group.add(underglow);

  const shadow = new THREE.Mesh(
    ctx.keep(new THREE.PlaneGeometry(2.7, 5.2)),
    ctx.keep(new THREE.MeshBasicMaterial({ map: ctx.blobTex, transparent: true, depthWrite: false, opacity: 0.82 })),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;
  group.add(shadow);

  if (player) {
    const headlight = new THREE.PointLight(0xd9eaff, 6, 24, 2);
    headlight.position.set(0, 0.78, -2.2);
    group.add(headlight);
  }

  return { group, wheels, steer, brakes, flame, lightbar };
}

/**
 * Procedural HD sports car: smooth extruded body with clearcoat paint, glass
 * canopy, fender arches, detailed 5-spoke wheels with brake discs & calipers,
 * LED lamps, carbon aero parts, underglow and twin nitro flames.
 */
export function buildCarVisual(ctx: BuildCtx, car: CarSim, player: boolean): CarVisual {
  const { keep, rbox } = ctx;
  const group = new THREE.Group();

  const paintColor = new THREE.Color(car.color);
  const lightPaint = paintColor.r * 0.35 + paintColor.g * 0.5 + paintColor.b * 0.15 > 0.42;
  const accentColor = new THREE.Color(car.accent ?? (lightPaint ? "#14161b" : "#f3eee2"));
  const caliperColor = new THREE.Color(car.accent ?? "#d92332");
  const paint = keep(
    new THREE.MeshPhysicalMaterial({
      color: paintColor,
      metalness: 0.5,
      roughness: 0.22,
      clearcoat: 1,
      clearcoatRoughness: 0.07,
      envMapIntensity: 1.1,
    }),
  );
  const dark = keep(new THREE.MeshStandardMaterial({ color: 0x0f1216, roughness: 0.5, metalness: 0.55 }));
  const carbon = keep(
    new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.32, metalness: 0.8, envMapIntensity: 1.1 }),
  );
  const glass = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0x05090f,
      roughness: 0.12,
      metalness: 0.28,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.15,
    }),
  );
  const chrome = keep(
    new THREE.MeshStandardMaterial({ color: 0xd9dee6, roughness: 0.12, metalness: 1, envMapIntensity: 1.5 }),
  );

  const add = (geo: THREE.BufferGeometry, mat: unknown, x = 0, y = 0, z = 0, shadow = true): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (shadow) m.castShadow = true;
    group.add(m);
    return m;
  };

  /* ---------------- body shell ---------------- */
  // Profile in (z, y); front of car is -Z. Bevel expands the silhouette by 0.1.
  const bodyGeo = buildProfile(
    [
      [-2.08, 0.38],
      [-2.17, 0.5],
      [-2.13, 0.64],
      [-1.86, 0.72],
      [-1.25, 0.8],
      [-0.72, 0.85],
      [0.5, 0.87],
      [1.42, 0.89],
      [2.05, 0.85],
      [2.18, 0.68],
      [2.16, 0.5],
      [2.04, 0.38],
      [1.7, 0.34],
      [-1.72, 0.34],
      [-2.0, 0.36],
    ],
    1.72,
    0.1,
    4,
  );
  taperGeometry(bodyGeo, (_x, y, z) => {
    const front = clamp((-z - 1.15) / 1.05, 0, 1);
    const rear = clamp((z - 1.3) / 0.95, 0, 1);
    const tuck = y < 0.46 ? 0.93 + clamp((y - 0.22) / 0.24, 0, 1) * 0.07 : 1;
    return (1 - front * 0.12 - rear * 0.09) * tuck;
  });
  add(keep(bodyGeo), paint);

  // Glass canopy (tapered toward the roof).
  const cabinGeo = buildProfile(
    [
      [-0.88, 0.8],
      [-0.3, 1.15],
      [0.32, 1.19],
      [0.82, 1.17],
      [1.38, 0.87],
      [1.3, 0.83],
      [-0.8, 0.79],
    ],
    1.46,
    0.08,
    4,
  );
  taperGeometry(cabinGeo, (_x, y) => 1 - 0.2 * clamp((y - 0.82) / 0.38, 0, 1));
  add(keep(cabinGeo), glass);

  // Slim window frames and a lightly reflective windscreen add real car glazing.
  const trim = keep(new THREE.MeshStandardMaterial({ color: 0x111820, roughness: 0.3, metalness: 0.68 }));
  const frameGeo = rbox(0.055, 0.055, 0.68, 0.018);
  for (const s of [-1, 1]) {
    const aPillar = add(frameGeo, trim, s * 0.69, 1.0, -0.58, false);
    aPillar.rotation.x = -0.42;
    const cPillar = add(frameGeo, trim, s * 0.69, 1.0, 1.08, false);
    cPillar.rotation.x = 0.42;
    const bPillar = add(rbox(0.055, 0.055, 0.44, 0.018), trim, s * 0.69, 1.015, 0.32, false);
    bPillar.rotation.x = Math.PI / 2;
    add(rbox(0.055, 0.07, 1.85, 0.018), trim, s * 0.72, 0.84, 0.22, false);
  }
  const windshield = add(
    new THREE.PlaneGeometry(1.18, 0.25),
    keep(
      new THREE.MeshPhysicalMaterial({
        color: 0x7c95a1,
        roughness: 0.16,
        metalness: 0.22,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
        transparent: true,
        opacity: 0.36,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
    0,
    1.005,
    -0.57,
    false,
  );
  windshield.rotation.x = 0.42;

  // Painted roof panel over the canopy.
  add(rbox(1.04, 0.075, 0.84, 0.035), paint, 0, 1.262, 0.26);

  /* ---------------- front end ---------------- */
  const hoodY = (z: number) => 0.82 + (z + 1.86) * 0.1136;
  add(rbox(1.72, 0.07, 0.5, 0.03), carbon, 0, 0.27, -2.06);
  add(rbox(0.86, 0.14, 0.1, 0.04), dark, 0, 0.46, -2.2);

  const lampMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0xfff6dc,
      emissive: 0xfff0c8,
      emissiveIntensity: 2.4,
      roughness: 0.2,
      metalness: 0.1,
    }),
  );
  for (const s of [-1, 1]) {
    const lamp = add(rbox(0.44, 0.1, 0.14, 0.045), lampMat, s * 0.56, 0.69, -2.2, false);
    lamp.rotation.y = -s * 0.2;
    const brow = add(rbox(0.5, 0.035, 0.12, 0.015), dark, s * 0.56, 0.765, -2.14, false);
    brow.rotation.y = -s * 0.2;
  }

  /* ---------------- rear end ---------------- */
  const brakeMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0x3a0a10,
      emissive: 0xff2233,
      emissiveIntensity: 0.6,
      roughness: 0.35,
    }),
  );
  add(rbox(1.5, 0.06, 0.08, 0.025), brakeMat, 0, 0.79, 2.235, false);
  for (const s of [-1, 1]) add(rbox(0.28, 0.11, 0.08, 0.035), brakeMat, s * 0.66, 0.79, 2.22, false);
  add(
    rbox(0.46, 0.13, 0.03, 0.012),
    keep(new THREE.MeshStandardMaterial({ color: 0xe9e6dc, roughness: 0.5 })),
    0,
    0.56,
    2.255,
    false,
  );
  add(rbox(1.5, 0.16, 0.24, 0.05), carbon, 0, 0.32, 2.14);
  for (const x of [-0.34, 0, 0.34]) add(rbox(0.045, 0.15, 0.26, 0.02), dark, x, 0.29, 2.17, false);

  const exhaustGeo = keep(new THREE.CylinderGeometry(0.055, 0.06, 0.22, 14));
  exhaustGeo.rotateX(Math.PI / 2);
  for (const s of [-1, 1]) add(exhaustGeo, chrome, s * 0.38, 0.31, 2.24);

  /* ---------------- sides, mirrors, vents, stripes ---------------- */
  for (const s of [-1, 1]) {
    add(rbox(0.1, 0.14, 2.25, 0.035), carbon, s * 0.93, 0.28, 0.02);
    add(rbox(0.07, 0.12, 0.62, 0.03), carbon, s * 0.955, 0.64, 0.72, false);
    add(rbox(0.19, 0.09, 0.15, 0.04), paint, s * 1.02, 0.93, -0.52);
    add(rbox(0.12, 0.03, 0.05, 0.012), dark, s * 0.94, 0.89, -0.52, false);
  }

  const stripeMat = keep(
    new THREE.MeshStandardMaterial({
      color: accentColor,
      roughness: 0.3,
      metalness: 0.35,
    }),
  );
  for (const s of [-1, 1]) {
    const vent = add(rbox(0.3, 0.03, 0.44, 0.014), carbon, s * 0.33, hoodY(-1.3) + 0.014, -1.3, false);
    vent.rotation.x = -0.113;
  }
  const hoodStripe = add(rbox(0.2, 0.018, 0.98, 0.008), stripeMat, 0, hoodY(-1.32) + 0.016, -1.32, false);
  hoodStripe.rotation.x = -0.113;
  add(rbox(0.2, 0.018, 0.72, 0.008), stripeMat, 0, 1.302, 0.26, false);
  const trunkStripe = add(rbox(0.2, 0.018, 0.46, 0.008), stripeMat, 0, 0.995, 1.66, false);
  trunkStripe.rotation.x = 0.063;

  /* ---------------- aero kit ---------------- */
  if (car.kit >= 1) {
    const wingH = 1.08 + (car.kit > 1 ? 0.06 : 0);
    const wing = add(rbox(1.74, 0.055, 0.42, 0.025), paint, 0, wingH, 1.98);
    wing.rotation.x = 0.12;
    for (const s of [-1, 1]) {
      add(rbox(0.06, 0.24, 0.16, 0.02), carbon, s * 0.58, 0.97, 1.98, false);
      add(rbox(0.045, 0.2, 0.46, 0.02), carbon, s * 0.885, wingH + 0.03, 1.98, false);
    }
    if (car.kit > 1) add(rbox(0.36, 0.12, 0.55, 0.05), paint, 0, 1.325, 0.4);
  } else {
    const lip = add(rbox(1.5, 0.05, 0.24, 0.025), paint, 0, 1.0, 2.02);
    lip.rotation.x = -0.18;
  }

  /* ---------------- wheel wells & arch trims ---------------- */
  const wellGeo = keep(new THREE.CylinderGeometry(0.45, 0.45, 0.34, 20));
  wellGeo.rotateZ(Math.PI / 2);
  const wellMat = keep(new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 1 }));
  const archGeo = keep(new THREE.TorusGeometry(0.42, 0.045, 8, 22, Math.PI));
  archGeo.rotateY(Math.PI / 2);
  for (const z of [-1.35, 1.28]) {
    for (const s of [-1, 1]) {
      add(wellGeo, wellMat, s * 0.82, 0.39, z, false);
      add(archGeo, carbon, s * 0.955, 0.375, z, false);
    }
  }

  /* ---------------- wheels ---------------- */
  const tireGeo = keep(new THREE.CylinderGeometry(0.375, 0.375, 0.3, 32, 1));
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = keep(new THREE.MeshStandardMaterial({ color: 0x0e0f11, roughness: 0.86, metalness: 0.05 }));
  const barrelGeo = keep(new THREE.CylinderGeometry(0.245, 0.245, 0.29, 24, 1, true));
  barrelGeo.rotateZ(Math.PI / 2);
  const lipGeo = keep(new THREE.TorusGeometry(0.24, 0.022, 8, 28));
  lipGeo.rotateY(Math.PI / 2);
  const hubGeo = keep(new THREE.CylinderGeometry(0.068, 0.068, 0.05, 14));
  hubGeo.rotateZ(Math.PI / 2);
  const spokeGeo = keep(new THREE.BoxGeometry(0.042, 0.045, 0.19));
  spokeGeo.translate(0, 0, 0.125);
  const discGeo = keep(new THREE.CylinderGeometry(0.185, 0.185, 0.03, 22));
  discGeo.rotateZ(Math.PI / 2);
  const caliperGeo = rbox(0.07, 0.14, 0.13, 0.025);

  const rimMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0xe2e6ec,
      metalness: 0.95,
      roughness: 0.16,
      envMapIntensity: 1.35,
      side: THREE.DoubleSide,
    }),
  );
  const discMat = keep(new THREE.MeshStandardMaterial({ color: 0x5a606b, metalness: 0.85, roughness: 0.38 }));
  const caliperMat = keep(
    new THREE.MeshStandardMaterial({
      color: caliperColor,
      roughness: 0.35,
      metalness: 0.4,
      emissive: caliperColor.clone(),
      emissiveIntensity: 0.25,
    }),
  );

  const wheels: THREE.Object3D[] = [];
  const steer: THREE.Object3D[] = [];
  for (const [x, z, front] of [
    [-0.9, -1.35, true],
    [0.9, -1.35, true],
    [-0.9, 1.28, false],
    [0.9, 1.28, false],
  ] as const) {
    const s = Math.sign(x);
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.375, z);
    const spin = new THREE.Group();

    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    spin.add(tire);
    spin.add(new THREE.Mesh(barrelGeo, rimMat));

    const lip = new THREE.Mesh(lipGeo, rimMat);
    lip.position.x = s * 0.14;
    spin.add(lip);
    const hub = new THREE.Mesh(hubGeo, rimMat);
    hub.position.x = s * 0.15;
    spin.add(hub);
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.position.x = s * 0.105;
    spin.add(disc);
    for (let k = 0; k < 5; k++) {
      const sp = new THREE.Mesh(spokeGeo, rimMat);
      sp.position.x = s * 0.135;
      sp.rotation.x = (k / 5) * Math.PI * 2;
      spin.add(sp);
    }
    pivot.add(spin);

    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(s * 0.1, 0.11, 0.115);
    pivot.add(caliper);

    group.add(pivot);
    wheels.push(spin);
    if (front) steer.push(pivot);
  }

  /* ---------------- police light bar ---------------- */
  const lightbar: THREE.MeshStandardMaterial[] = [];
  if (car.police) {
    const barMat = keep(new THREE.MeshStandardMaterial({ color: 0x10141c, roughness: 0.45, metalness: 0.6 }));
    add(rbox(0.98, 0.07, 0.26, 0.03), barMat, 0, 1.365, 0.18, false);
    const redMat = keep(
      new THREE.MeshStandardMaterial({
        color: 0x3a0508,
        emissive: 0xff2233,
        emissiveIntensity: 2.5,
        roughness: 0.3,
      }),
    );
    const blueMat = keep(
      new THREE.MeshStandardMaterial({
        color: 0x050a3a,
        emissive: 0x2266ff,
        emissiveIntensity: 0.4,
        roughness: 0.3,
      }),
    );
    add(rbox(0.34, 0.12, 0.22, 0.04), redMat, -0.26, 1.43, 0.18, false);
    add(rbox(0.34, 0.12, 0.22, 0.04), blueMat, 0.26, 1.43, 0.18, false);
    // dark livery band along the flanks
    for (const s of [-1, 1]) add(rbox(0.035, 0.24, 1.9, 0.015), barMat, s * 0.965, 0.62, 0.1, false);
    lightbar.push(redMat, blueMat);
  }

  /* ---------------- nitro flames ---------------- */
  const flame = new THREE.Group();
  const flameOuterMat = keep(
    new THREE.MeshBasicMaterial({
      color: 0x4fc8ff,
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const flameInnerMat = keep(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const outerGeo = keep(new THREE.ConeGeometry(0.12, 0.95, 10, 1, true));
  outerGeo.rotateX(Math.PI / 2);
  outerGeo.translate(0, 0, 0.475);
  const innerGeo = keep(new THREE.ConeGeometry(0.065, 0.62, 8, 1, true));
  innerGeo.rotateX(Math.PI / 2);
  innerGeo.translate(0, 0, 0.31);
  for (const s of [-1, 1]) {
    const f1 = new THREE.Mesh(outerGeo, flameOuterMat);
    f1.position.set(s * 0.38, 0.31, 2.3);
    flame.add(f1);
    const f2 = new THREE.Mesh(innerGeo, flameInnerMat);
    f2.position.set(s * 0.38, 0.31, 2.3);
    flame.add(f2);
  }
  flame.visible = false;
  group.add(flame);

  /* ---------------- ground FX ---------------- */
  const glowHex = car.isBoss ? "#ff2d55" : player ? "#2ee6ff" : "#ffb347";
  const underglow = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(3.4, 5.8)),
    keep(
      new THREE.MeshBasicMaterial({
        map: ctx.glowTex,
        color: new THREE.Color(glowHex),
        transparent: true,
        opacity: player ? 0.18 : car.isBoss ? 0.22 : 0.1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    ),
  );
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.y = 0.05;
  group.add(underglow);

  const shadow = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(2.7, 5.2)),
    keep(new THREE.MeshBasicMaterial({ map: ctx.blobTex, transparent: true, depthWrite: false, opacity: 0.85 })),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.042;
  group.add(shadow);

  if (player) {
    const head = new THREE.PointLight(0xffe4b8, 9, 22, 2);
    head.position.set(0, 0.8, -2.5);
    group.add(head);
  }

  return { group, wheels, steer, brakes: [brakeMat], flame, lightbar };
}
