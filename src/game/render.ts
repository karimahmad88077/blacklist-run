import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import type { CarSim, RaceSim } from "./sim";
import { project, sample, type Track } from "./track";

const SPEED_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    amount: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float amount;
    varying vec2 vUv;
    void main() {
      vec2 dir = (vUv - 0.5) * amount;
      vec4 col = texture2D(tDiffuse, vUv) * 0.28;
      col += texture2D(tDiffuse, vUv - dir * 0.35) * 0.22;
      col += texture2D(tDiffuse, vUv - dir * 0.7) * 0.18;
      col += texture2D(tDiffuse, vUv - dir) * 0.16;
      col += texture2D(tDiffuse, vUv - dir * 1.35) * 0.16;
      gl_FragColor = col;
    }
  `,
};

type CarVisual = {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  steer: THREE.Object3D[];
  brakes: THREE.MeshStandardMaterial[];
  flame: THREE.Mesh;
};

const _desired = new THREE.Vector3();
const _look = new THREE.Vector3();
const _up = new THREE.Vector3();

export class RaceGraphics {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private speedPass: ShaderPass | null = null;
  private bins: { dispose: () => void }[] = [];
  private visuals: CarVisual[] = [];
  private gates: THREE.MeshStandardMaterial[] = [];
  private sky: THREE.Mesh | null = null;
  private lookS = new THREE.Vector3();
  private camReady = false;
  private shake = 0;
  private mapCtx: CanvasRenderingContext2D | null;
  private bounds = { minX: 0, maxX: 1, minZ: 0, maxZ: 1 };
  private lastW = 0;
  private lastH = 0;
  private track: Track | null = null;
  private coarse: boolean;

  constructor(
    private canvas: HTMLCanvasElement,
    private map: HTMLCanvasElement,
  ) {
    this.coarse = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 800;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.coarse,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.setClearColor(0xc9b08a, 1);
    this.camera = new THREE.PerspectiveCamera(66, 1, 0.2, 900);
    this.mapCtx = map.getContext("2d");
    this.installEnvironment();
  }

  private keep<T>(res: T): T {
    const item = res as { dispose?: () => void };
    if (item && typeof item.dispose === "function") this.bins.push(item as { dispose: () => void });
    return res;
  }

  private installEnvironment(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = new RoomEnvironment();
    const target = pmrem.fromScene(env, 0.04);
    this.scene.environment = target.texture;
    this.bins.push(target.texture);
    pmrem.dispose();
    env.traverse((obj: {
      geometry?: { dispose: () => void };
      material?: { dispose: () => void } | { dispose: () => void }[];
    }) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    });
  }

  mount(track: Track, cars: CarSim[]): void {
    this.track = track;
    this.clearWorld();
    this.scene.fog = new THREE.Fog(0xd5dde6, 70, this.coarse ? 220 : 360);
    this.renderer.setClearColor(0xe8eef3, 1);
    this.scene.add(new THREE.HemisphereLight(0xd7e6f5, 0x8d887c, 0.78));
    const sun = new THREE.DirectionalLight(0xfff6e8, 1.65);
    sun.position.set(30, 90, 20);
    this.scene.add(sun);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.28));
    this.addSky("#9eb4cc", "#e7eef4", "#f7f3ea");
    this.addGround();
    this.addRoad(track);
    this.addSidewalks(track);
    this.addCurbs(track);
    this.addTrees(track);
    this.addCity(track);
    this.addLamps(track);
    this.addGates(track);
    this.addSigns(track);
    this.addStartLine(track);
    this.visuals = cars.map((car) => this.buildCar(car, car.isPlayer));
    for (const v of this.visuals) this.scene.add(v.group);
    this.bounds = boundsOf(track);
    this.camReady = false;
    this.resize();
  }

  private clearWorld(): void {
    for (const v of this.visuals) this.scene.remove(v.group);
    this.visuals = [];
    this.gates = [];
    this.sky = null;
    for (const child of [...this.scene.children]) this.scene.remove(child);
  }

  private addSky(top: string, horizon: string, glow: string): void {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(top) },
        horizon: { value: new THREE.Color(horizon) },
        glow: { value: new THREE.Color(glow) },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vPos;
        uniform vec3 top;
        uniform vec3 horizon;
        uniform vec3 glow;
        void main() {
          vec3 dir = normalize(vPos);
          float h = dir.y;
          vec3 col = mix(horizon, top, smoothstep(0.0, 0.62, h));
          col = mix(col, glow, smoothstep(0.22, -0.04, h) * 0.35);
          vec3 sunDir = normalize(vec3(0.55, 0.28, -0.42));
          float sun = pow(max(dot(dir, sunDir), 0.0), 220.0);
          float haze = pow(max(dot(dir, sunDir), 0.0), 6.0);
          col += vec3(1.0, 0.92, 0.82) * haze * 0.12;
          col += vec3(1.05, 1.0, 0.96) * sun * 0.7;
          float cloud = smoothstep(0.18, 0.55, h) * (0.5 + 0.5 * sin(dir.x * 18.0 + dir.z * 11.0));
          col = mix(col, vec3(0.96, 0.93, 0.88), cloud * 0.22);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.keep(mat);
    const mesh = new THREE.Mesh(this.keep(new THREE.SphereGeometry(780, 24, 16)), mat);
    mesh.frustumCulled = false;
    this.sky = mesh;
    this.scene.add(mesh);
  }

  private addGround(): void {
    const mat = this.keep(
      new THREE.MeshStandardMaterial({ color: 0xa39e94, roughness: 1, metalness: 0 }),
    );
    const mesh = new THREE.Mesh(this.keep(new THREE.CircleGeometry(900, 48)), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = -0.05;
    this.scene.add(mesh);
  }

  private addRoad(track: Track): void {
    const n = track.points.length;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const sm = sample(track, track.cum[i]!);
      const half = track.width * 0.5;
      pos.push(sm.x - sm.rx * half, 0.02, sm.z - sm.rz * half);
      pos.push(sm.x + sm.rx * half, 0.02, sm.z + sm.rz * half);
      const v = track.cum[i]! / 28;
      uv.push(0, v, 1, v);
    }
    for (let i = 0; i < n; i++) {
      const a = i * 2;
      const b = ((i + 1) % n) * 2;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const geo = this.keep(new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const tex = this.keep(asphaltTexture());
    const mat = this.keep(
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.88,
        metalness: 0.04,
        envMapIntensity: 0.22,
        side: THREE.DoubleSide,
      }),
    );
    this.scene.add(new THREE.Mesh(geo, mat));
  }

  private addSidewalks(track: Track): void {
    const geo = this.keep(new THREE.BoxGeometry(1, 1, 1));
    const mat = this.keep(new THREE.MeshStandardMaterial({ color: 0xc4c0b6, roughness: 0.95, metalness: 0 }));
    const count = Math.min(420, Math.ceil(track.total / 8) * 2);
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    let n = 0;
    for (let s = 0; s < track.total && n < count; s += 8) {
      const sm = sample(track, s);
      const yaw = Math.atan2(sm.tx, sm.tz);
      for (const side of [-1, 1]) {
        if (n >= count) break;
        const edge = track.width * 0.5 + 2.4;
        dummy.position.set(sm.x + sm.rx * side * edge, 0.05, sm.z + sm.rz * side * edge);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(3.6, 0.08, 8.2);
        dummy.updateMatrix();
        mesh.setMatrixAt(n++, dummy.matrix);
      }
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    this.scene.add(mesh);
  }

  private addCurbs(track: Track): void {
    const geo = this.keep(new THREE.BoxGeometry(1, 1, 1));
    const mat = this.keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }));
    const count = Math.min(640, Math.ceil(track.total / 3) * 2);
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let n = 0;
    for (let s = 0; s < track.total && n < count; s += 3) {
      const sm = sample(track, s);
      const yaw = Math.atan2(sm.tx, sm.tz);
      const band = Math.floor(s / 3);
      for (const side of [-1, 1]) {
        if (n >= count) break;
        const edge = track.width * 0.5 + 0.28;
        dummy.position.set(sm.x + sm.rx * side * edge, 0.16, sm.z + sm.rz * side * edge);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(0.38, 0.28, 3.05);
        dummy.updateMatrix();
        mesh.setMatrixAt(n, dummy.matrix);
        color.set((band + (side < 0 ? 1 : 0)) % 2 === 0 ? 0xf4f4f2 : 0x1a1c20);
        mesh.setColorAt(n, color);
        n++;
      }
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.scene.add(mesh);
  }

  private addTrees(track: Track): void {
    const trunkGeo = this.keep(new THREE.CylinderGeometry(0.12, 0.18, 3.2, 6));
    const leafGeo = this.keep(new THREE.SphereGeometry(1.35, 8, 6));
    const trunkMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x6d5138, roughness: 0.9 }));
    const leafMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x3d7a45, roughness: 0.85 }));
    const count = Math.min(this.coarse ? 50 : 90, Math.ceil(track.total / 16));
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const leaves = new THREE.InstancedMesh(leafGeo, leafMat, count);
    const dummy = new THREE.Object3D();
    let n = 0;
    for (let s = 10; s < track.total && n < count; s += 16) {
      const sm = sample(track, s);
      const side = n % 2 === 0 ? 1 : -1;
      const dist = track.width * 0.5 + 3.6;
      dummy.position.set(sm.x + sm.rx * side * dist, 1.6, sm.z + sm.rz * side * dist);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      trunks.setMatrixAt(n, dummy.matrix);
      dummy.position.y = 3.7;
      dummy.scale.set(1.15, 0.85, 1.15);
      dummy.updateMatrix();
      leaves.setMatrixAt(n, dummy.matrix);
      n++;
    }
    trunks.count = n;
    leaves.count = n;
    trunks.instanceMatrix.needsUpdate = true;
    leaves.instanceMatrix.needsUpdate = true;
    this.scene.add(trunks);
    this.scene.add(leaves);
  }

  private addCity(track: Track): void {
    const geo = this.keep(new THREE.BoxGeometry(1, 1, 1));
    const tex = this.keep(windowTexture(track.theme.neon, track.theme.glow));
    const mat = this.keep(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tex,
        roughness: 0.82,
        metalness: 0.12,
        emissive: new THREE.Color(track.theme.glow),
        emissiveMap: tex,
        emissiveIntensity: 0.08,
      }),
    );
    const count = this.coarse ? 90 : 150;
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const awningGeo = this.keep(new THREE.BoxGeometry(1, 1, 1));
    const awningMat = this.keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }));
    const awnings = new THREE.InstancedMesh(awningGeo, awningMat, count);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const awningColors = [0x2f6fbe, 0x2e8b57, 0xc4473a, 0xe6d7a8, 0xd35400];
    const rand = mulberry(track.id.length * 97 + track.points.length);
    let n = 0;
    const step = this.coarse ? 22 : 14;
    for (let s = 4; s < track.total && n < count; s += step) {
      const sm = sample(track, s);
      for (const side of [-1, 1]) {
        if (n >= count) break;
        const bw = 8 + rand() * 5;
        const bd = 6 + rand() * 3;
        const bh = 7 + rand() * 11;
        const dist = track.width * 0.5 + 7.2 + rand() * 2;
        dummy.position.set(sm.x + sm.rx * side * dist, bh / 2, sm.z + sm.rz * side * dist);
        dummy.rotation.set(0, Math.atan2(sm.tx, sm.tz), 0);
        dummy.scale.set(bw, bh, bd);
        dummy.updateMatrix();
        mesh.setMatrixAt(n, dummy.matrix);
        color.setRGB(0.9 + rand() * 0.1, 0.88 + rand() * 0.1, 0.84 + rand() * 0.08);
        mesh.setColorAt(n, color);
        dummy.position.set(
          sm.x + sm.rx * side * (dist - bd * 0.5),
          2.6,
          sm.z + sm.rz * side * (dist - bd * 0.5),
        );
        dummy.scale.set(bw * 0.92, 0.16, 1.35);
        dummy.updateMatrix();
        awnings.setMatrixAt(n, dummy.matrix);
        color.set(awningColors[n % awningColors.length]!);
        awnings.setColorAt(n, color);
        n++;
      }
    }
    mesh.count = n;
    awnings.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    awnings.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    if (awnings.instanceColor) awnings.instanceColor.needsUpdate = true;
    this.scene.add(mesh);
    this.scene.add(awnings);
  }

  private addLamps(track: Track): void {
    const poleGeo = this.keep(new THREE.CylinderGeometry(0.07, 0.09, 5.5, 6));
    const bulbGeo = this.keep(new THREE.SphereGeometry(0.26, 10, 8));
    const poleMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x2a2e38, roughness: 0.6, metalness: 0.4 }));
    const bulbMat = this.keep(
      new THREE.MeshStandardMaterial({
        color: 0xffe1a8,
        emissive: new THREE.Color(track.theme.glow),
        emissiveIntensity: 0.55,
        roughness: 0.35,
      }),
    );
    const count = Math.min(140, Math.ceil(track.total / 26));
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, count);
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, count);
    const dummy = new THREE.Object3D();
    let n = 0;
    for (let s = 8; s < track.total && n < count; s += 26) {
      const sm = sample(track, s);
      const side = n % 2 === 0 ? 1 : -1;
      const edge = track.width * 0.5 + 1.4;
      dummy.position.set(sm.x + sm.rx * side * edge, 2.75, sm.z + sm.rz * side * edge);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(n, dummy.matrix);
      dummy.position.y = 5.6;
      dummy.updateMatrix();
      bulbs.setMatrixAt(n, dummy.matrix);
      n++;
    }
    poles.count = n;
    bulbs.count = n;
    poles.instanceMatrix.needsUpdate = true;
    bulbs.instanceMatrix.needsUpdate = true;
    this.scene.add(poles);
    this.scene.add(bulbs);
  }

  private addGates(track: Track): void {
    const pillar = this.keep(new THREE.CylinderGeometry(0.22, 0.28, 4.8, 8));
    const beam = this.keep(new THREE.BoxGeometry(1, 0.28, 0.28));
    track.checkpoints.forEach((s, i) => {
      const sm = sample(track, s);
      const group = new THREE.Group();
      group.position.set(sm.x, 0, sm.z);
      group.rotation.y = Math.atan2(-sm.rz, sm.rx);
      const accent = i === 0 ? track.theme.glow : track.theme.neon;
      const mat = this.keep(
        new THREE.MeshStandardMaterial({
          color: 0x1a1e28,
          emissive: new THREE.Color(accent),
          emissiveIntensity: 0.2,
          roughness: 0.4,
          metalness: 0.6,
        }),
      );
      this.gates.push(mat);
      const half = track.width * 0.5 - 0.3;
      for (const x of [-half, half]) {
        const p = new THREE.Mesh(pillar, mat);
        p.position.set(x, 2.4, 0);
        group.add(p);
      }
      const b = new THREE.Mesh(beam, mat);
      b.position.set(0, 4.7, 0);
      b.scale.set(track.width - 0.4, 1, 1);
      group.add(b);
      this.scene.add(group);
    });
  }

  private addSigns(track: Track): void {
    const phrases = track.theme.signs;
    phrases.forEach((text, i) => {
      const s = (track.total * (i + 0.5)) / phrases.length;
      const sm = sample(track, s);
      const tex = this.keep(signTexture(text, track.theme.glow, track.theme.neon));
      const mat = this.keep(
        new THREE.MeshStandardMaterial({
          map: tex,
          emissive: new THREE.Color(track.theme.glow),
          emissiveMap: tex,
          emissiveIntensity: 0.7,
          roughness: 0.45,
        }),
      );
      const mesh = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(11, 3.2)), mat);
      const side = i % 2 === 0 ? 1 : -1;
      const dist = track.width * 0.5 + 2.2;
      mesh.position.set(sm.x + sm.rx * side * dist, 4.2, sm.z + sm.rz * side * dist);
      mesh.rotation.y = Math.atan2(-sm.rz * side, sm.rx * side);
      this.scene.add(mesh);
    });
  }

  private addStartLine(track: Track): void {
    const sm = sample(track, 4);
    const geo = this.keep(new THREE.PlaneGeometry(track.width * 0.92, 2.4));
    const mat = this.keep(
      new THREE.MeshStandardMaterial({
        map: this.keep(checkerTexture()),
        roughness: 0.6,
        metalness: 0.1,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(sm.x, 0.045, sm.z);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.atan2(sm.tx, sm.tz);
    this.scene.add(mesh);
  }

  private buildCar(car: CarSim, player: boolean): CarVisual {
    const group = new THREE.Group();
    const paint = this.keep(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(car.color),
        metalness: 0.45,
        roughness: 0.18,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.15,
      }),
    );
    const dark = this.keep(new THREE.MeshStandardMaterial({ color: 0x141820, roughness: 0.45, metalness: 0.5 }));
    const glass = this.keep(
      new THREE.MeshStandardMaterial({ color: 0x101820, roughness: 0.08, metalness: 0.55, envMapIntensity: 1.2 }),
    );
    const body = new THREE.Mesh(this.keep(new THREE.BoxGeometry(1.92, 0.4, 4.3)), paint);
    body.position.set(0, 0.52, 0.05);
    group.add(body);
    const cabin = new THREE.Mesh(this.keep(new THREE.BoxGeometry(1.42, 0.36, 1.55)), glass);
    cabin.position.set(0, 0.86, 0.22);
    group.add(cabin);
    const nose = new THREE.Mesh(this.keep(new THREE.BoxGeometry(1.72, 0.16, 0.72)), paint);
    nose.position.set(0, 0.4, -1.9);
    group.add(nose);
    const skirt = new THREE.Mesh(this.keep(new THREE.BoxGeometry(1.96, 0.08, 3.3)), dark);
    skirt.position.set(0, 0.32, 0.05);
    group.add(skirt);
    const stripe = this.keep(new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.35, metalness: 0.2 }));
    const decal = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.16, 0.03, 4.15)), stripe);
    decal.position.set(0, 0.74, 0.05);
    group.add(decal);
    const scoop = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.55, 0.1, 0.7)), dark);
    scoop.position.set(0, 0.76, -0.85);
    group.add(scoop);
    const wing = new THREE.Mesh(this.keep(new THREE.BoxGeometry(1.76, 0.07, 0.38)), paint);
    wing.position.set(0, car.kit > 1 ? 1.16 : car.kit > 0 ? 1.02 : 0.92, 1.9);
    group.add(wing);
    const uprightL = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.07, 0.26, 0.07)), dark);
    uprightL.position.set(-0.62, 0.82, 1.9);
    const uprightR = uprightL.clone();
    uprightR.position.x = 0.62;
    group.add(uprightL, uprightR);
    const lampMat = this.keep(
      new THREE.MeshStandardMaterial({
        color: 0xfff4d2,
        emissive: 0xfff6d8,
        emissiveIntensity: 3.4,
        roughness: 0.3,
      }),
    );
    const brakeMat = this.keep(
      new THREE.MeshStandardMaterial({
        color: 0x3a0a10,
        emissive: 0xff2a3a,
        emissiveIntensity: 0.6,
        roughness: 0.4,
      }),
    );
    for (const x of [-0.62, 0.62]) {
      const lamp = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.34, 0.14, 0.08)), lampMat);
      lamp.position.set(x, 0.58, -2.12);
      group.add(lamp);
      const tail = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.38, 0.12, 0.08)), brakeMat);
      tail.position.set(x, 0.62, 2.14);
      group.add(tail);
    }
    const flameMat = this.keep(
      new THREE.MeshBasicMaterial({ color: 0x8fd4ff, transparent: true, opacity: 0.92 }),
    );
    const flame = new THREE.Mesh(this.keep(new THREE.ConeGeometry(0.16, 0.7, 8)), flameMat);
    flame.geometry.rotateX(-Math.PI / 2);
    flame.position.set(0, 0.42, 2.45);
    flame.visible = false;
    group.add(flame);
    if (player) {
      const head = new THREE.PointLight(0xffe6c0, 7, 26, 2);
      head.position.set(0, 0.7, -2.3);
      group.add(head);
    }
    const shadow = new THREE.Mesh(
      this.keep(new THREE.PlaneGeometry(2.3, 4.4)),
      this.keep(
        new THREE.MeshBasicMaterial({
          map: this.keep(blobTexture()),
          transparent: true,
          depthWrite: false,
        }),
      ),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;
    group.add(shadow);

    const wheels: THREE.Object3D[] = [];
    const steer: THREE.Object3D[] = [];
    const tireGeo = this.keep(new THREE.CylinderGeometry(0.36, 0.36, 0.28, 16));
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = this.keep(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 12));
    rimGeo.rotateZ(Math.PI / 2);
    const tireMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.7 }));
    const rimMat = this.keep(new THREE.MeshStandardMaterial({ color: 0xe8e4dc, metalness: 0.95, roughness: 0.16 }));
    for (const [x, z, front] of [
      [-0.92, -1.35, true],
      [0.92, -1.35, true],
      [-0.92, 1.28, false],
      [0.92, 1.28, false],
    ] as const) {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.38, z);
      const spin = new THREE.Group();
      spin.add(new THREE.Mesh(tireGeo, tireMat));
      spin.add(new THREE.Mesh(rimGeo, rimMat));
      pivot.add(spin);
      group.add(pivot);
      wheels.push(spin);
      if (front) steer.push(pivot);
    }
    return { group, wheels, steer, brakes: [brakeMat], flame };
  }

  resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w < 2 || h < 2) return;
    const pr = Math.min(window.devicePixelRatio || 1, this.coarse ? 1.25 : 1.7);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (!this.coarse && !this.composer) {
      const composer = new EffectComposer(this.renderer);
      composer.addPass(new RenderPass(this.scene, this.camera));
      const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.12, 0.35, 0.97);
      composer.addPass(bloom);
      const speed = new ShaderPass(SPEED_SHADER);
      composer.addPass(speed);
      composer.addPass(new OutputPass());
      this.composer = composer;
      this.bloom = bloom;
      this.speedPass = speed;
    }
    this.composer?.setSize(w, h);
    this.bloom?.setSize(w, h);
  }

  frame(dt: number, sim: RaceSim, reduceMotion: boolean): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w > 2 && h > 2 && (Math.abs(w - this.lastW) > 1 || Math.abs(h - this.lastH) > 1)) {
      this.lastW = w;
      this.lastH = h;
      this.resize();
    }
    const track = this.track;
    if (!track) return;
    const player = sim.player;
    const fx = -Math.sin(player.yaw);
    const fz = -Math.cos(player.yaw);
    _desired.set(player.x - fx * 5.5, 1.95, player.z - fz * 5.5);
    const camPr = project(track, _desired.x, _desired.z, player.seg, 6);
    const limit = track.width * 0.42;
    if (Math.abs(camPr.lat) > limit) {
      const sign = Math.sign(camPr.lat) || 1;
      _desired.x = camPr.x + camPr.rx * sign * limit;
      _desired.z = camPr.z + camPr.rz * sign * limit;
    }
    _look.set(player.x + fx * 12, 0.85, player.z + fz * 12);
    const k = 1 - Math.exp(-(reduceMotion ? 14 : 4.2) * dt);
    if (!this.camReady) {
      this.camera.position.copy(_desired);
      this.lookS.copy(_look);
      this.camReady = true;
    } else {
      this.camera.position.lerp(_desired, k);
      this.lookS.lerp(_look, 1 - Math.exp(-6 * dt));
    }
    if (this.shake > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.6;
    }
    const rx = Math.cos(player.yaw);
    const rz = -Math.sin(player.yaw);
    const bank = reduceMotion ? 0 : player.steer * 0.16;
    _up.set(-rx * bank, 1, -rz * bank).normalize();
    this.camera.up.copy(_up);
    this.camera.lookAt(this.lookS);
    const fov = 68 + Math.min(16, Math.abs(player.speed) * 0.2) + (player.boost > 0 ? 7 : 0);
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-4 * dt));
      this.camera.updateProjectionMatrix();
    }
    if (this.sky) {
      this.sky.position.x = this.camera.position.x;
      this.sky.position.z = this.camera.position.z;
    }
    const t = performance.now() * 0.001;
    for (let i = 0; i < this.gates.length; i++) {
      const mat = this.gates[i]!;
      const next = player.nextCp === i;
      mat.emissiveIntensity = next ? 1.15 + Math.sin(t * 6) * 0.45 : 0.12;
    }
    for (let i = 0; i < sim.cars.length; i++) {
      const car = sim.cars[i]!;
      const vis = this.visuals[i];
      if (!vis) continue;
      vis.group.position.set(car.x, 0, car.z);
      vis.group.rotation.set(0, car.yaw, reduceMotion ? 0 : -car.steer * 0.035);
      const spin = (car.speed * dt) / 0.36;
      for (const w of vis.wheels) w.rotateX(spin);
      for (const w of vis.steer) w.rotation.y = -car.steer * 0.38;
      vis.flame.visible = car.boost > 0;
      vis.flame.scale.setScalar(car.boost > 0 ? 0.85 + Math.random() * 0.4 : 1);
      const lit = car.braking || car.speed < 1.5;
      for (const m of vis.brakes) m.emissiveIntensity = lit ? 2.4 : 0.45;
    }
    this.shake = reduceMotion ? 0 : this.shake * Math.exp(-3 * Math.max(dt, 0.016));
    if (this.speedPass) {
      const pull = Math.max(0, Math.abs(player.speed) - 26);
      this.speedPass.uniforms["amount"]!.value = reduceMotion ? 0 : Math.min(0.04, pull * 0.0015);
    }
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
    this.drawMap(sim);
  }

  bump(amount = 0.18): void {
    this.shake = Math.max(this.shake, amount);
  }

  private drawMap(sim: RaceSim): void {
    const ctx = this.mapCtx;
    const track = this.track;
    if (!ctx || !track) return;
    const w = this.map.width;
    const h = this.map.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(7,8,12,0.72)";
    ctx.fillRect(0, 0, w, h);
    const pad = 12;
    const sx = (w - pad * 2) / Math.max(1, this.bounds.maxX - this.bounds.minX);
    const sz = (h - pad * 2) / Math.max(1, this.bounds.maxZ - this.bounds.minZ);
    const sc = Math.min(sx, sz);
    const ox = (w - (this.bounds.maxX - this.bounds.minX) * sc) / 2;
    const oy = (h - (this.bounds.maxZ - this.bounds.minZ) * sc) / 2;
    const X = (x: number) => ox + (x - this.bounds.minX) * sc;
    const Y = (z: number) => oy + (z - this.bounds.minZ) * sc;
    ctx.beginPath();
    track.points.forEach((p, i) => {
      const x = X(p.x);
      const y = Y(p.z);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.strokeStyle = "#f3efe6";
    ctx.lineWidth = 3;
    ctx.stroke();
    const cp = sample(track, track.checkpoints[sim.player.nextCp] ?? 0);
    ctx.fillStyle = "#2ee6ff";
    ctx.fillRect(X(cp.x) - 2, Y(cp.z) - 2, 4, 4);
    for (const car of sim.cars) {
      ctx.fillStyle = car.isPlayer ? "#ff9f1c" : car.isBoss ? "#ff4b6e" : "#9b968c";
      ctx.beginPath();
      ctx.arc(X(car.x), Y(car.z), car.isPlayer ? 4 : 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  destroy(): void {
    this.composer?.dispose();
    this.renderer.dispose();
    for (const res of this.bins) res.dispose();
    this.bins = [];
    this.scene.clear();
  }
}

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

function mulberry(seed: number): () => number {
  let s = seed || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canvasTex(c: HTMLCanvasElement, wrapT = false): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = wrapT ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  return tex;
}

function asphaltTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const g = c.getContext("2d");
  if (!g) return canvasTex(c, true);
  g.fillStyle = "#2a3038";
  g.fillRect(0, 0, 256, 512);
  const img = g.getImageData(0, 0, 256, 512);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 16;
    img.data[i] = Math.max(0, Math.min(255, img.data[i]! + n));
    img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1]! + n));
    img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2]! + n));
  }
  g.putImageData(img, 0, 0);
  g.fillStyle = "#f2f2f0";
  for (let y = 0; y < 512; y += 48) {
    g.fillRect(62, y, 5, 22);
    g.fillRect(189, y, 5, 22);
  }
  g.strokeStyle = "#e2b423";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(120, 0);
  g.lineTo(120, 512);
  g.moveTo(136, 0);
  g.lineTo(136, 512);
  g.stroke();
  return canvasTex(c, true);
}

function windowTexture(neon: string, glow: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d");
  if (!g) return canvasTex(c);
  g.fillStyle = "#d9d3c6";
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#2c3138";
  g.fillRect(0, 78, 128, 50);
  g.fillStyle = glow;
  g.fillRect(0, 74, 128, 8);
  g.fillStyle = "#efe8dc";
  for (let x = 8; x < 120; x += 28) g.fillRect(x, 88, 16, 22);
  g.fillStyle = "#8ea0b4";
  for (let y = 8; y < 68; y += 18) {
    for (let x = 8; x < 120; x += 18) {
      g.fillStyle = Math.random() > 0.7 ? neon : "#9aafc4";
      g.fillRect(x, y, 10, 12);
    }
  }
  return canvasTex(c);
}

function signTexture(text: string, glow: string, neon: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 160;
  const g = c.getContext("2d");
  if (!g) return canvasTex(c);
  g.fillStyle = "#14120f";
  g.fillRect(0, 0, 512, 160);
  g.fillStyle = glow;
  g.font = "700 68px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 256, 68);
  g.fillStyle = neon;
  g.fillRect(0, 128, 512, 32);
  return canvasTex(c);
}

function checkerTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 32;
  const g = c.getContext("2d");
  if (!g) return canvasTex(c);
  for (let x = 0; x < 16; x++) {
    g.fillStyle = x % 2 === 0 ? "#f3efe6" : "#14161c";
    g.fillRect(x * 8, 0, 8, 32);
  }
  return canvasTex(c);
}

function blobTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d");
  if (!g) return canvasTex(c);
  const grd = g.createRadialGradient(32, 32, 4, 32, 32, 30);
  grd.addColorStop(0, "rgba(0,0,0,0.45)");
  grd.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return canvasTex(c);
}
