import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import type { CarSim, RaceSim } from "./sim";
import { project, sample, type Theme, type Track } from "./track";
import { buildBlenderCarVisual, buildCarVisual, type CarVisual } from "./render-car";
import { buildCity } from "./render-city";
import { WeatherFX } from "./render-weather";
import { surfaceMaps } from "./render-surfaces";
import {
  blobTexture,
  checkerTexture,
  glowTexture,
  groundTexture,
  mulberry,
  sidewalkTexture,
  signTexture,
} from "./render-util";

/**
 * Final grade pass: radial speed blur (only while fast), subtle edge chromatic
 * aberration, split-tone colour grade, cinematic contrast, vignette and grain.
 */
const GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    amount: { value: 0 },
    time: { value: 0 },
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
    uniform float time;
    varying vec2 vUv;
    void main() {
      vec2 c = vUv - 0.5;
      vec3 col;
      if (amount > 0.0002) {
        vec2 dir = c * amount;
        col = texture2D(tDiffuse, vUv).rgb * 0.34;
        col += texture2D(tDiffuse, vUv - dir * 0.5).rgb * 0.24;
        col += texture2D(tDiffuse, vUv - dir).rgb * 0.18;
        col += texture2D(tDiffuse, vUv - dir * 1.5).rgb * 0.14;
        col += texture2D(tDiffuse, vUv - dir * 2.0).rgb * 0.10;
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }
      float e = dot(c, c);
      vec2 ca = c * e * 0.004;
      col.r = mix(col.r, texture2D(tDiffuse, vUv + ca).r, 0.55);
      col.b = mix(col.b, texture2D(tDiffuse, vUv - ca).b, 0.55);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 warm = vec3(1.05, 1.0, 0.93);
      vec3 cool = vec3(0.94, 0.99, 1.08);
      col *= mix(cool, warm, smoothstep(0.03, 0.6, l));
      col = mix(vec3(l), col, 1.025);
      col = (col - 0.16) * 1.025 + 0.16;
      float v = smoothstep(0.96, 0.3, length(c) * 1.12);
      col *= mix(0.84, 1.0, v);
      float n = fract(sin(dot(vUv * vec2(1234.5, 3456.7) + time, vec2(12.9898, 78.233))) * 43758.5453);
      col += (n - 0.5) * 0.004;
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

const SKY_VERT = `
  varying vec3 vPos;
  void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = `
  varying vec3 vPos;
  uniform vec3 top;
  uniform vec3 horizon;
  uniform vec3 glow;
  uniform vec3 sunColor;
  uniform float time;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = p * 2.03 + vec2(17.3, 9.1);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vPos);
    float h = dir.y;
    vec3 col = mix(horizon, top, smoothstep(-0.02, 0.72, h));
    col = mix(col, glow, smoothstep(0.36, 0.0, h) * 0.5);

    vec3 sunDir = normalize(vec3(0.55, 0.17, -0.42));
    float sd = max(dot(dir, sunDir), 0.0);
    float halo = pow(sd, 18.0) * 0.12 + pow(sd, 5.0) * 0.045;
    col += sunColor * halo;

    if (h > 0.0) {
      vec2 uv = dir.xz / (h + 0.2) * 1.1;
      uv += vec2(time * 0.012, time * 0.004);
      float n = fbm(uv * 1.25);
      float n2 = fbm(uv * 1.25 + vec2(4.2, 1.7) - vec2(time * 0.006, 0.0));
      float cloudField = n * 0.62 + n2 * 0.55;
      float cloud = smoothstep(0.37, 0.68, cloudField);
      float cloudDetail = smoothstep(0.27, 0.72, n2);
      float fade = smoothstep(0.015, 0.19, h) * (1.0 - smoothstep(0.64, 0.98, h) * 0.42);
      vec3 lit = mix(vec3(0.6, 0.67, 0.71), vec3(0.76, 0.78, 0.76), pow(sd, 2.0));
      vec3 shade = mix(vec3(0.27, 0.33, 0.39), vec3(0.42, 0.48, 0.51), pow(sd, 1.5) * 0.5);
      vec3 cc = mix(shade, lit, cloudDetail);
      float lowCloud = smoothstep(0.31, 0.61, fbm(uv * 2.2 + vec2(2.4, 7.1)));
      col = mix(col, cc, cloud * fade * 0.91);
      col = mix(col, vec3(0.36, 0.43, 0.48), lowCloud * fade * 0.2);
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const _desired = new THREE.Vector3();
const _look = new THREE.Vector3();
const _up = new THREE.Vector3();

function damp(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export type CameraMode = "near" | "far" | "cockpit";
export type GraphicsQuality = "high" | "ultra";
export const CAMERA_MODES: CameraMode[] = ["near", "far", "cockpit"];
/** Remembered across races so the chosen view sticks. */
let preferredCamera: CameraMode = "near";
export const CAMERA_LABEL: Record<CameraMode, string> = {
  near: "Belakang Dekat",
  far: "Belakang Jauh",
  cockpit: "Kokpit Sopir",
};

export class RaceGraphics {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private ao: GTAOPass | null = null;
  private quality: GraphicsQuality = "high";
  private bins: { dispose: () => void }[] = [];
  private visuals: CarVisual[] = [];
  private activeCars: CarSim[] = [];
  private blenderCar: THREE.Group | null = null;
  private carAssetRequested = false;
  private environmentAssetRequested = false;
  private environmentTarget: THREE.WebGLRenderTarget | null = null;
  private destroyed = false;
  private gates: THREE.MeshStandardMaterial[] = [];
  private sky: THREE.Mesh | null = null;
  private skyMat: THREE.ShaderMaterial | null = null;
  private sun: THREE.DirectionalLight | null = null;
  private sunOffset = new THREE.Vector3(0.55, 0.62, -0.42).normalize().multiplyScalar(100);
  private lookS = new THREE.Vector3();
  private camReady = false;
  private camYaw = 0;
  private camDist = 6;
  private camHeight = 2.05;
  private camFov = 64;
  private camRoll = 0;
  private steerS = 0;
  private bodyRoll: number[] = [];
  private steerVis: number[] = [];
  private shake = 0;
  private mapCtx: CanvasRenderingContext2D | null;
  private bounds = { minX: 0, maxX: 1, minZ: 0, maxZ: 1 };
  private lastW = 0;
  private lastH = 0;
  private track: Track | null = null;
  private coarse: boolean;
  private blobTex: THREE.CanvasTexture;
  private glowTex: THREE.CanvasTexture;
  private camMode: CameraMode = preferredCamera;
  private cockpit: THREE.Group | null = null;
  private cockpitWheel: THREE.Object3D | null = null;
  private playerRoll = 0;
  private weather: WeatherFX | null = null;
  private treeLeaves: THREE.InstancedMesh | null = null;
  private treeCanopies: { index: number; x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number; phase: number }[] = [];
  private weatherCenter = new THREE.Vector3();
  private treeDummy = new THREE.Object3D();
  onCameraChange: ((mode: CameraMode) => void) | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private map: HTMLCanvasElement,
  ) {
    this.coarse = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 800;
    try {
      this.quality = localStorage.getItem("blacklist-graphics") === "ultra" ? "ultra" : "high";
    } catch { /* graphics preferences are optional */ }
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.78;
    this.renderer.setClearColor(0x171b1c, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.camera = new THREE.PerspectiveCamera(64, 1, 0.2, 1500);
    this.mapCtx = map.getContext("2d");
    this.blobTex = this.keep(blobTexture());
    this.glowTex = this.keep(glowTexture());
  }

  private keep<T>(res: T): T {
    const item = res as { dispose?: () => void };
    if (item && typeof item.dispose === "function") this.bins.push(item as { dispose: () => void });
    return res;
  }

  getCameraMode(): CameraMode {
    return this.camMode;
  }

  getGraphicsQuality(): GraphicsQuality {
    return this.quality;
  }

  setGraphicsQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    try { localStorage.setItem("blacklist-graphics", quality); } catch { /* optional persistence */ }
    this.resize();
  }

  setCameraMode(mode: CameraMode): void {
    if (mode === this.camMode) return;
    const fromCockpit = this.camMode === "cockpit";
    this.camMode = mode;
    preferredCamera = mode;
    // Snap the camera cleanly when entering or leaving the cockpit view.
    if (fromCockpit !== (mode === "cockpit")) this.camReady = false;
    this.onCameraChange?.(mode);
  }

  cycleCamera(): CameraMode {
    const idx = CAMERA_MODES.indexOf(this.camMode);
    const next = CAMERA_MODES[(idx + 1) % CAMERA_MODES.length]!;
    this.setCameraMode(next);
    return next;
  }

  private rbox(w: number, h: number, d: number, r = 0.04): THREE.BufferGeometry {
    const rad = Math.min(r, Math.min(w, h, d) * 0.45);
    return this.keep(new RoundedBoxGeometry(w, h, d, 3, rad));
  }

  private addSky(theme: Theme): void {
    const cloudyTop = new THREE.Color("#465154").lerp(new THREE.Color("#788083"), 0.34);
    const cloudyHorizon = new THREE.Color("#a6aaa5").lerp(new THREE.Color("#d2cabe"), 0.28);
    const glow = cloudyHorizon.clone().lerp(new THREE.Color("#e1d8c9"), 0.3);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: cloudyTop },
        horizon: { value: cloudyHorizon },
        glow: { value: glow },
         sunColor: { value: new THREE.Color("#e8d6b4") },
        time: { value: 0 },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
    });
    this.keep(mat);
    this.skyMat = mat;
    const mesh = new THREE.Mesh(this.keep(new THREE.SphereGeometry(780, 48, 24)), mat);
    mesh.frustumCulled = false;
    this.sky = mesh;
    this.scene.add(mesh);
  }

  /** Build the image-based lighting environment from the actual sky shader. */
  private installEnvironment(theme: Theme): void {
    if (!this.skyMat) return;
    const envScene = new THREE.Scene();
    const domeGeo = new THREE.SphereGeometry(50, 32, 16);
    const dome = new THREE.Mesh(domeGeo, this.skyMat);
    envScene.add(dome);
    const groundMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.building).multiplyScalar(0.3) });
    const groundGeo = new THREE.CircleGeometry(49, 24);
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.5;
    envScene.add(ground);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const target = pmrem.fromScene(envScene, 0.03);
    this.scene.environment = target.texture;
    this.keep(target);
    pmrem.dispose();
    domeGeo.dispose();
    groundGeo.dispose();
    groundMat.dispose();
  }

  /** Photographed overcast sky adds broad, natural highlights to clearcoat and glass. */
  private loadHDREnvironment(): void {
    if (this.environmentTarget) {
      this.scene.environment = this.environmentTarget.texture;
      return;
    }
    if (this.environmentAssetRequested) return;
    this.environmentAssetRequested = true;
    new HDRLoader().load(`${import.meta.env.BASE_URL}models/overcast-sky-1k.hdr`, (texture) => {
      if (this.destroyed) {
        texture.dispose();
        return;
      }
      const generator = new THREE.PMREMGenerator(this.renderer);
      const target: THREE.WebGLRenderTarget = generator.fromEquirectangular(texture);
      this.environmentTarget = target;
      this.scene.environment = target.texture;
      this.scene.environmentIntensity = 0.55;
      texture.dispose();
      generator.dispose();
    }, undefined, () => {
      this.environmentAssetRequested = false;
    });
  }

  mount(track: Track, cars: CarSim[]): void {
    this.track = track;
    this.clearWorld();
    this.activeCars = cars;
    const theme = track.theme;

    const horizon = new THREE.Color(theme.skyHorizon).lerp(new THREE.Color("#aeb7b5"), 0.78);
      const fogCol = horizon.clone().lerp(new THREE.Color("#687275"), 0.46);
    this.scene.fog = new THREE.Fog(fogCol, this.coarse ? 54 : 72, this.coarse ? 260 : 430);
    this.renderer.setClearColor(fogCol, 1);

    this.addSky(theme);
    this.installEnvironment(theme);
    this.loadHDREnvironment();

    const hemi = new THREE.HemisphereLight(
      new THREE.Color("#c1c9c9"),
      new THREE.Color("#3c4445"),
      1.12,
    );
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xd6dedc, 0.92);
    sun.castShadow = true;
    const sm = this.coarse ? 1024 : 2048;
    sun.shadow.mapSize.set(sm, sm);
    const sc = sun.shadow.camera;
    const ext = this.coarse ? 36 : 46;
    sc.left = -ext;
    sc.right = ext;
    sc.top = ext;
    sc.bottom = -ext;
    sc.near = 1;
    sc.far = 260;
    sc.updateProjectionMatrix();
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.04;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sun = sun;

    const fill = new THREE.DirectionalLight(0x9eafb2, 0.35);
    fill.position.set(-40, 32, 60);
    this.scene.add(fill);
    this.scene.add(new THREE.AmbientLight(0x9aa6a7, 0.28));

    this.addGround();
    this.addRoad(track);
    this.addSidewalks(track);
    this.addCurbs(track);
    this.addCity(track);
    this.addLamps(track);
    this.addGates(track);
    this.addSigns(track);
    this.addStartLine(track);

    this.visuals = cars.map((car) => this.buildCar(car, car.isPlayer));
    for (const v of this.visuals) this.scene.add(v.group);
    this.loadBlenderCar();
    this.addCockpit(cars);
    this.weather = new WeatherFX(this.scene, track, this.coarse);
    this.bounds = boundsOf(track);
    this.camReady = false;
    this.resize();
  }

  /** Simple first-person cockpit rig that follows the player's car. */
  private addCockpit(cars: CarSim[]): void {
    const player = cars.find((c) => c.isPlayer);
    const group = new THREE.Group();
    group.visible = false;
    const shell = this.keep(new THREE.MeshStandardMaterial({ color: 0x15181f, roughness: 0.82, metalness: 0.12 }));
    const shellSoft = this.keep(new THREE.MeshStandardMaterial({ color: 0x1e222b, roughness: 0.9, metalness: 0.05 }));
    const paint = this.keep(
      new THREE.MeshStandardMaterial({ color: new THREE.Color(player?.color ?? "#e7e2d6"), roughness: 0.38, metalness: 0.45 }),
    );
    const clusterMat = this.keep(
      new THREE.MeshStandardMaterial({
        color: 0x061019,
        emissive: 0x2ee6ff,
        emissiveIntensity: 1.9,
        roughness: 0.3,
      }),
    );
    const amberMat = this.keep(
      new THREE.MeshStandardMaterial({
        color: 0x1c0f02,
        emissive: 0xff9f1c,
        emissiveIntensity: 1.5,
        roughness: 0.35,
      }),
    );

    const add = (geo: THREE.BufferGeometry, mat: unknown, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      group.add(m);
      return m;
    };

    // dashboard + binnacle hood
    add(this.rbox(1.42, 0.2, 0.42, 0.06), shell, 0, 0.88, -0.68);
    add(this.rbox(1.34, 0.07, 0.2, 0.03), shellSoft, 0, 0.995, -0.78);
    add(this.rbox(0.52, 0.13, 0.12, 0.04), shellSoft, 0.34, 1.005, -0.66);
    add(this.rbox(0.4, 0.075, 0.02, 0.01), clusterMat, 0.34, 1.0, -0.598);
    add(this.rbox(0.5, 0.035, 0.05, 0.012), amberMat, 0.34, 1.008, -0.594);
    // centre console + vents
    add(this.rbox(0.34, 0.2, 0.5, 0.05), shellSoft, -0.02, 0.74, -0.5);
    add(this.rbox(0.12, 0.05, 0.03, 0.012), amberMat, -0.16, 0.94, -0.625);
    add(this.rbox(0.12, 0.05, 0.03, 0.012), amberMat, 0.02, 0.94, -0.625);
    // A-pillars and roof header
    for (const s of [-1, 1]) {
      add(this.rbox(0.075, 0.95, 0.09, 0.028), shell, s * 0.7, 1.12, -0.52, -0.52, 0, s * 0.16);
      add(this.rbox(0.11, 0.1, 0.7, 0.03), paint, s * 0.765, 0.94, -0.42);
    }
    add(this.rbox(1.5, 0.08, 0.28, 0.03), shellSoft, 0, 1.6, -0.52);
    add(this.rbox(0.05, 0.2, 0.04, 0.012), shell, 0, 1.46, -0.5);
    add(this.rbox(0.26, 0.07, 0.045, 0.02), shell, 0, 1.33, -0.5);
    // steering wheel (tilted column facing the driver)
    const wheelTilt = new THREE.Group();
    wheelTilt.position.set(0.34, 0.9, -0.3);
    wheelTilt.rotation.x = -0.38;
    group.add(wheelTilt);
    const spin = new THREE.Group();
    wheelTilt.add(spin);
    const rim = new THREE.Mesh(this.keep(new THREE.TorusGeometry(0.17, 0.023, 10, 26)), shellSoft);
    spin.add(rim);
    const hub = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 14)), shell);
    hub.rotation.x = Math.PI / 2;
    spin.add(hub);
    for (const ang of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
      const spoke = new THREE.Mesh(this.rbox(0.035, 0.15, 0.028, 0.01), shell);
      spoke.position.set(Math.sin(ang) * 0.085, -Math.cos(ang) * 0.085, 0);
      spoke.rotation.z = ang;
      spin.add(spoke);
    }
    const band = new THREE.Mesh(this.keep(new THREE.TorusGeometry(0.172, 0.006, 6, 26, Math.PI * 0.5)), paint);
    band.rotation.z = Math.PI * 0.25;
    spin.add(band);
    this.cockpitWheel = spin;
    this.cockpit = group;
    this.scene.add(group);
  }

  private clearWorld(): void {
    this.weather?.dispose();
    this.weather = null;
    for (const v of this.visuals) this.scene.remove(v.group);
    this.visuals = [];
    this.cockpit = null;
    this.cockpitWheel = null;
    this.gates = [];
    this.sky = null;
    this.skyMat = null;
    this.sun = null;
    this.treeLeaves = null;
    this.treeCanopies = [];
    for (const child of [...this.scene.children]) this.scene.remove(child);
  }

  private addGround(): void {
    const tex = this.keep(groundTexture());
    tex.repeat.set(90, 90);
    const base = new THREE.Color(this.track?.theme.building ?? "#8a8272");
    base.lerp(new THREE.Color("#5f594f"), 0.5);
    const mat = this.keep(
      new THREE.MeshStandardMaterial({
        map: tex,
        color: base,
        roughness: 0.96,
        metalness: 0,
        envMapIntensity: 0.15,
      }),
    );
    const mesh = new THREE.Mesh(this.keep(new THREE.CircleGeometry(950, 64)), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = -0.05;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  private addRoad(track: Track): void {
    const n = track.points.length;
    const segCount = track.open ? n - 1 : n;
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
    for (let i = 0; i < segCount; i++) {
      const a = i * 2;
      const b = ((i + 1) % n) * 2;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const geo = this.keep(new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const surface = surfaceMaps((res) => this.keep(res), "asphalt_02");
    const map = surface.map;
    const normalMap = surface.normalMap;
    const roughnessMap = surface.roughnessMap;
    const mat = this.keep(new THREE.MeshPhysicalMaterial({
      map,
      normalMap,
       normalScale: new THREE.Vector2(0.23, 0.23),
      roughnessMap,
      color: 0xffffff,
       roughness: 0.73,
       metalness: 0.03,
       clearcoat: 0.24,
       clearcoatRoughness: 0.38,
       envMapIntensity: 0.44,
      side: THREE.DoubleSide,
    }));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    // Lane markings are separate geometry so the asphalt can use a real surface map.
    const markingGeo = this.keep(new THREE.BoxGeometry(0.105, 0.014, 2.6));
    const markingMat = this.keep(new THREE.MeshStandardMaterial({ color: 0xd7d5c8, roughness: 0.72, metalness: 0.01 }));
    const yellowMat = this.keep(new THREE.MeshStandardMaterial({ color: 0xc69332, roughness: 0.74, metalness: 0.01 }));
    const marks = new THREE.InstancedMesh(markingGeo, markingMat, Math.min(220, Math.ceil(track.total / 8) * 2));
    const center = new THREE.InstancedMesh(markingGeo, yellowMat, Math.min(220, Math.ceil(track.total / 7) * 2));
    const marker = new THREE.Object3D();
    let whiteCount = 0;
    let yellowCount = 0;
    for (let s = 8; s < track.total; s += 8) {
      const sm = sample(track, s);
      const yaw = Math.atan2(sm.tx, sm.tz);
      for (const lat of [-track.width * 0.25, track.width * 0.25]) {
        marker.position.set(sm.x + sm.rx * lat, 0.048, sm.z + sm.rz * lat);
        marker.rotation.set(0, yaw, 0);
        marker.updateMatrix();
        marks.setMatrixAt(whiteCount++, marker.matrix);
      }
      if (s % 16 < 8) {
        for (const lat of [-0.18, 0.18]) {
          marker.position.set(sm.x + sm.rx * lat, 0.051, sm.z + sm.rz * lat);
          marker.rotation.set(0, yaw, 0);
          marker.updateMatrix();
          center.setMatrixAt(yellowCount++, marker.matrix);
        }
      }
    }
    marks.count = whiteCount;
    center.count = yellowCount;
    marks.instanceMatrix.needsUpdate = true;
    center.instanceMatrix.needsUpdate = true;
    this.scene.add(marks, center);
  }

  private addSidewalks(track: Track): void {
    const n = track.points.length;
    const segCount = track.open ? n - 1 : n;
    const half = track.width * 0.5;
    const tex = this.keep(sidewalkTexture());
    const base = new THREE.Color(track.theme.building).lerp(new THREE.Color("#ffffff"), 0.5);
    const mat = this.keep(
      new THREE.MeshStandardMaterial({
        map: tex,
        color: base,
        roughness: 0.58,
        metalness: 0.08,
        envMapIntensity: 0.62,
        side: THREE.DoubleSide,
      }),
    );
    for (const side of [-1, 1]) {
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i < n; i++) {
        const sm = sample(track, track.cum[i]!);
        const inner = half + 0.52;
        const outer = half + 3.4;
        pos.push(sm.x + sm.rx * side * inner, 0.13, sm.z + sm.rz * side * inner);
        pos.push(sm.x + sm.rx * side * outer, 0.13, sm.z + sm.rz * side * outer);
        const v = track.cum[i]! / 3.2;
        uv.push(0, v, 1.4, v);
      }
      for (let i = 0; i < segCount; i++) {
        const a = i * 2;
        const b = ((i + 1) % n) * 2;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
      const geo = this.keep(new THREE.BufferGeometry());
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
  }

  private addCurbs(track: Track): void {
    const geo = this.keep(new THREE.BoxGeometry(1, 1, 1));
    const mat = this.keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 }));
    const count = Math.min(720, Math.ceil(track.total / 3) * 2);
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
        color.set((band + (side < 0 ? 1 : 0)) % 2 === 0 ? 0x8f8d84 : 0x686965);
        mesh.setColorAt(n, color);
        n++;
      }
    }
    mesh.count = n;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.scene.add(mesh);
  }

  private addTrees(track: Track): void {
    const trunkGeo = this.keep(new THREE.CylinderGeometry(0.11, 0.19, 3.1, 8));
    const leafGeo = this.keep(new THREE.SphereGeometry(1.25, 18, 14));
    const trunkMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x5b4632, roughness: 0.92 }));
    const leafMat = this.keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }));
    const treeCount = Math.min(this.coarse ? 46 : 86, Math.ceil(track.total / 15));
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const leaves = new THREE.InstancedMesh(leafGeo, leafMat, treeCount * 3);
    trunks.castShadow = !this.coarse;
    leaves.castShadow = !this.coarse;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const rand = mulberry(77 + track.points.length);
    const greens = [0x3f7a3c, 0x356b36, 0x4c8a43, 0x2f5f33, 0x5a8f3f];
    const canopies: typeof this.treeCanopies = [];
    let n = 0;
    for (let s = 10; s < track.total && n < treeCount; s += 15) {
      const sm = sample(track, s);
      const side = n % 2 === 0 ? 1 : -1;
      const dist = track.width * 0.5 + 4.4 + rand() * 0.6;
      const bx = sm.x + sm.rx * side * dist;
      const bz = sm.z + sm.rz * side * dist;
      const sc = 0.85 + rand() * 0.35;
      dummy.position.set(bx, 1.55 * sc, bz);
      dummy.rotation.set(0, rand() * 6.28, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(n, dummy.matrix);
      const g = greens[n % greens.length]!;
      for (let k = 0; k < 3; k++) {
        const ox = k === 0 ? 0 : (k === 1 ? 0.65 : -0.6) * sc;
        const oz = k === 0 ? 0 : (k === 1 ? 0.3 : -0.25) * sc;
        const oy = k === 0 ? 3.65 : 3.2;
        const ls = k === 0 ? 1.1 : 0.78;
        const lx = bx + ox;
        const ly = oy * sc;
        const lz = bz + oz;
        const yaw = rand() * 6.28;
        const sx = ls * (0.78 + rand() * 0.38) * sc;
        const sy = ls * (0.8 + rand() * 0.45) * sc;
        const sz = ls * (0.78 + rand() * 0.38) * sc;
        dummy.position.set(lx, ly, lz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(
          sx,
          sy,
          sz,
        );
        dummy.updateMatrix();
        const idx = n * 3 + k;
        leaves.setMatrixAt(idx, dummy.matrix);
        canopies.push({ index: idx, x: lx, y: ly, z: lz, yaw, sx, sy, sz, phase: rand() * Math.PI * 2 });
        color.set(g).multiplyScalar(0.82 + (k === 0 ? 0.24 : 0.05));
        leaves.setColorAt(idx, color);
      }
      n++;
    }
    trunks.count = n;
    leaves.count = n * 3;
    trunks.instanceMatrix.needsUpdate = true;
    leaves.instanceMatrix.needsUpdate = true;
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
    this.scene.add(trunks);
    this.scene.add(leaves);
    this.treeLeaves = leaves;
    this.treeCanopies = canopies;
  }

  /** Wind flexes the canopy continuously; rain gusts vary through the route. */
  private swayTrees(time: number): void {
    const mesh = this.treeLeaves;
    if (!mesh) return;
    for (const canopy of this.treeCanopies) {
      const gust = Math.sin(time * 0.72 + canopy.phase) * 0.055 + Math.sin(time * 1.31 + canopy.phase * 0.6) * 0.022;
      this.treeDummy.position.set(
        canopy.x + gust * canopy.sx * 1.5,
        canopy.y,
        canopy.z + Math.cos(time * 0.58 + canopy.phase) * 0.045 * canopy.sz,
      );
      this.treeDummy.rotation.set(gust * 0.42, canopy.yaw + gust * 0.12, gust * 0.72);
      this.treeDummy.scale.set(canopy.sx, canopy.sy, canopy.sz);
      this.treeDummy.updateMatrix();
      mesh.setMatrixAt(canopy.index, this.treeDummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  private addCity(track: Track): void {
    buildCity({ scene: this.scene, keep: (res) => this.keep(res), coarse: this.coarse }, track);
  }

  private addLamps(track: Track): void {
    const poleGeo = this.keep(new THREE.CylinderGeometry(0.07, 0.11, 5.8, 8));
    const armGeo = this.keep(new THREE.BoxGeometry(0.07, 0.07, 1.1));
    const bulbGeo = this.keep(new THREE.SphereGeometry(0.24, 12, 10));
    const poolGeo = this.keep(new THREE.PlaneGeometry(1, 1));
    const poleMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x232833, roughness: 0.45, metalness: 0.7 }));
    const bulbMat = this.keep(
      new THREE.MeshStandardMaterial({
        color: 0xfff0d0,
        emissive: new THREE.Color(track.theme.glow).lerp(new THREE.Color(0xffffff), 0.55),
        emissiveIntensity: 3.2,
        roughness: 0.3,
      }),
    );
    const poolMat = this.keep(
      new THREE.MeshBasicMaterial({
        map: this.glowTex,
        color: new THREE.Color(track.theme.glow),
        transparent: true,
        opacity: 0.3,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const count = Math.min(this.coarse ? 60 : 140, Math.ceil(track.total / 24));
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, count);
    const arms = new THREE.InstancedMesh(armGeo, poleMat, count);
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, count);
    const pools = new THREE.InstancedMesh(poolGeo, poolMat, count);
    const dummy = new THREE.Object3D();
    let n = 0;
    for (let s = 8; s < track.total && n < count; s += 24) {
      const sm = sample(track, s);
      const side = n % 2 === 0 ? 1 : -1;
      const edge = track.width * 0.5 + 1.5;
      const px = sm.x + sm.rx * side * edge;
      const pz = sm.z + sm.rz * side * edge;
      const dx = -sm.rx * side;
      const dz = -sm.rz * side;
      dummy.position.set(px, 2.9, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(n, dummy.matrix);
      dummy.position.set(px + dx * 0.5, 5.72, pz + dz * 0.5);
      dummy.rotation.set(0, Math.atan2(dx, dz), 0);
      dummy.updateMatrix();
      arms.setMatrixAt(n, dummy.matrix);
      dummy.position.set(px + dx * 1.0, 5.6, pz + dz * 1.0);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      bulbs.setMatrixAt(n, dummy.matrix);
      dummy.position.set(px + dx * 1.6, 0.065, pz + dz * 1.6);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(9, 9, 1);
      dummy.updateMatrix();
      pools.setMatrixAt(n, dummy.matrix);
      n++;
    }
    poles.count = n;
    arms.count = n;
    bulbs.count = n;
    pools.count = n;
    for (const m of [poles, arms, bulbs, pools]) m.instanceMatrix.needsUpdate = true;
    pools.renderOrder = 2;
    this.scene.add(poles, arms, bulbs, pools);
  }

  private addGates(track: Track): void {
    const pillarGeo = this.keep(new THREE.CylinderGeometry(0.26, 0.34, 4.9, 12));
    const capGeo = this.keep(new THREE.SphereGeometry(0.3, 12, 8));
    track.checkpoints.forEach((s, i) => {
      const sm = sample(track, s);
      const group = new THREE.Group();
      group.position.set(sm.x, 0, sm.z);
      group.rotation.y = Math.atan2(-sm.rz, sm.rx);
      const accent = i === 0 ? track.theme.glow : track.theme.neon;
      const baseMat = this.keep(
        new THREE.MeshStandardMaterial({ color: 0x171b25, roughness: 0.35, metalness: 0.75, envMapIntensity: 1 }),
      );
      const glowMat = this.keep(
        new THREE.MeshStandardMaterial({
          color: 0x0a0c12,
          emissive: new THREE.Color(accent),
          emissiveIntensity: 0.25,
          roughness: 0.35,
          metalness: 0.4,
        }),
      );
      this.gates.push(glowMat);
      const half = track.width * 0.5 - 0.3;
      for (const x of [-half, half]) {
        const p = new THREE.Mesh(pillarGeo, baseMat);
        p.position.set(x, 2.45, 0);
        p.castShadow = true;
        group.add(p);
        const strip = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.08, 4.0, 0.08)), glowMat);
        strip.position.set(x, 2.5, 0.28);
        group.add(strip);
        const cap = new THREE.Mesh(capGeo, glowMat);
        cap.position.set(x, 4.95, 0);
        group.add(cap);
      }
      const beam = new THREE.Mesh(this.rbox(track.width - 0.4, 0.44, 0.5, 0.08), baseMat);
      beam.position.set(0, 4.72, 0);
      beam.castShadow = true;
      group.add(beam);
      const bar = new THREE.Mesh(this.keep(new THREE.BoxGeometry(track.width - 1.2, 0.09, 0.1)), glowMat);
      bar.position.set(0, 4.46, 0.24);
      group.add(bar);
      this.scene.add(group);
    });
  }

  private addSigns(track: Track): void {
    const phrases = track.theme.signs;
    const backMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x14161d, roughness: 0.45, metalness: 0.6 }));
    phrases.forEach((text, i) => {
      const s = (track.total * (i + 0.5)) / phrases.length;
      const sm = sample(track, s);
      const tex = this.keep(signTexture(text, track.theme.glow, track.theme.neon));
      const mat = this.keep(
        new THREE.MeshStandardMaterial({
          map: tex,
          emissive: new THREE.Color(0xffffff),
          emissiveMap: tex,
          emissiveIntensity: 1.5,
          roughness: 0.4,
          metalness: 0.2,
        }),
      );
      const group = new THREE.Group();
      const side = i % 2 === 0 ? 1 : -1;
      const dist = track.width * 0.5 + 2.4;
      group.position.set(sm.x + sm.rx * side * dist, 4.4, sm.z + sm.rz * side * dist);
      group.rotation.y = Math.atan2(-sm.rz * side, sm.rx * side);
      const back = new THREE.Mesh(this.rbox(11.4, 3.6, 0.24, 0.06), backMat);
      back.position.z = -0.14;
      back.castShadow = true;
      group.add(back);
      const mesh = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(11, 3.2)), mat);
      group.add(mesh);
      this.scene.add(group);
    });
  }

  private addStartLine(track: Track): void {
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
    const positions = track.open ? [4, track.total - 4] : [4];
    for (const s of positions) {
      const sm = sample(track, s);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(sm.x, 0.055, sm.z);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = Math.atan2(sm.tx, sm.tz);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
  }

  private buildCar(car: CarSim, player: boolean): CarVisual {
    const keep = <T,>(res: T): T => this.keep(res);
    const ctx = { keep, blobTex: this.blobTex, glowTex: this.glowTex, rbox: (w: number, h: number, d: number, r?: number) => this.rbox(w, h, d, r) };
    return (this.blenderCar && buildBlenderCarVisual(ctx, car, player, this.blenderCar)) ?? buildCarVisual(ctx, car, player);
  }

  /** Load Blender's glTF at runtime; the procedural Three.js car remains visible until it arrives. */
  private loadBlenderCar(): void {
    if (this.blenderCar) {
      this.replaceCarsWithBlenderModel();
      return;
    }
    if (this.carAssetRequested) return;
    this.carAssetRequested = true;
    const url = `${import.meta.env.BASE_URL}models/blacklist-coupe.glb`;
    new GLTFLoader().load(
      url,
      (asset) => {
        if (this.destroyed) {
          this.disposeObjectResources(asset.scene);
          return;
        }
        this.blenderCar = asset.scene;
        this.replaceCarsWithBlenderModel();
      },
      undefined,
      () => {
        // Keep the procedural renderer if the optional authored model cannot load.
        this.carAssetRequested = false;
      },
    );
  }

  private replaceCarsWithBlenderModel(): void {
    if (!this.blenderCar || this.activeCars.length === 0 || !this.track) return;
    const previous = this.visuals;
    this.visuals = this.activeCars.map((car, index) => {
      const old = previous[index];
      if (old) this.scene.remove(old.group);
      const visual = this.buildCar(car, car.isPlayer);
      this.scene.add(visual.group);
      return visual;
    });
  }

  private disposeObjectResources(root: THREE.Object3D): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    root.traverse((object: THREE.Object3D) => {
      if (!(object instanceof THREE.Mesh)) return;
      geometries.add(object.geometry);
      if (Array.isArray(object.material)) object.material.forEach((material) => materials.add(material));
      else materials.add(object.material);
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
  }

  resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w < 2 || h < 2) return;
    const ultra = this.quality === "ultra";
    // Ultra supersamples small displays and reaches a 3840×2160 buffer on a
    // 1920×1080 screen, capped by an explicit 4K pixel budget and GPU limits.
    const requested = ultra ? Math.max(2, window.devicePixelRatio || 1) : Math.max(this.coarse ? 1 : 1.25, window.devicePixelRatio || 1);
    const pixels = ultra ? 3840 * 2160 : this.coarse ? 1440 * 1440 : 2560 * 1440;
    const gpuLimit = this.renderer.capabilities.maxTextureSize;
    const pr = Math.min(requested, Math.sqrt(pixels / (w * h)), gpuLimit / Math.max(w, h), ultra ? 3 : this.coarse ? 1.45 : 2);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (!this.composer) {
      const target = new THREE.WebGLRenderTarget(Math.max(2, Math.floor(w * pr)), Math.max(2, Math.floor(h * pr)), {
        samples: this.coarse ? 0 : 4,
        type: THREE.HalfFloatType,
      });
      const composer = new EffectComposer(this.renderer, target);
      composer.addPass(new RenderPass(this.scene, this.camera));
      if (!this.coarse) {
        const ao = new GTAOPass(this.scene, this.camera, w, h);
        ao.blendIntensity = 0.52;
        ao.updateGtaoMaterial({ radius: 0.72, distanceExponent: 1.3, thickness: 0.6, scale: 1, samples: 12 });
        ao.updatePdMaterial({ radius: 4, rings: 2, samples: 8 });
        composer.addPass(ao);
        this.ao = ao;
      }
      const bloom = new UnrealBloomPass(
        new THREE.Vector2(w, h),
          this.coarse ? 0.08 : 0.11,
          this.coarse ? 0.38 : 0.44,
          0.92,
      );
      composer.addPass(bloom);
      const grade = new ShaderPass(GRADE_SHADER);
      composer.addPass(grade);
      composer.addPass(new OutputPass());
      this.composer = composer;
      this.bloom = bloom;
      this.gradePass = grade;
    }
    // EffectComposer caches its own pixel ratio; keep it synced when quality
    // changes so postprocessing never quietly reduces the output resolution.
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.ao?.setSize(Math.floor(w * Math.min(pr, 1)), Math.floor(h * Math.min(pr, 1)));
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
    const speed = Math.abs(player.speed);
    const boost = player.boost > 0 && !reduceMotion;
    const t = performance.now() * 0.001;
    const mode = this.camMode;
    this.weatherCenter.set(player.x, 0, player.z);
    this.weather?.update(dt, t, this.weatherCenter, sim.cars);
    this.swayTrees(t);
    // Most Wanted style chase cam: the horizon stays level, the camera swings
    // after the car on a damped rail (no lag along the road), pulls back and
    // widens its FOV with speed, and leads the look point gently into a turn.
    // Three views: near chase, far chase and driver-eye cockpit.
    const first = !this.camReady;
    this.steerS += ((reduceMotion ? 0 : player.steer) - this.steerS) * damp(5.5, dt);
    const bodyRollS = this.playerRoll;

    if (mode === "cockpit") {
      const fx = -Math.sin(player.yaw);
      const fz = -Math.cos(player.yaw);
      const rx = Math.cos(player.yaw);
      const rz = -Math.sin(player.yaw);
      const eyeX = player.x + rx * 0.34 - fx * 0.16;
      const eyeZ = player.z + rz * 0.34 - fz * 0.16;
      const bob = reduceMotion ? 0 : Math.sin(t * 17) * Math.min(0.012, speed * 0.0004);
      this.camera.position.set(eyeX, 1.115 + bob, eyeZ);
      const lookYaw = player.yaw + this.steerS * (reduceMotion ? 0 : 0.05);
      const lookDist = 18;
      _look.set(eyeX - Math.sin(lookYaw) * lookDist, 1.03 + bodyRollS * 0.2, eyeZ - Math.cos(lookYaw) * lookDist);
      if (first) this.lookS.copy(_look);
      else this.lookS.lerp(_look, damp(reduceMotion ? 20 : 16, dt));
      const roll = (reduceMotion ? 0 : this.steerS * 0.028) + bodyRollS * 0.7;
      const crx = Math.cos(lookYaw);
      const crz = -Math.sin(lookYaw);
      _up.set(-crx * roll, 1, -crz * roll).normalize();
      this.camera.up.copy(_up);
      this.camera.lookAt(this.lookS);
      this.camReady = true;
      const fovTarget = 72 + Math.min(10, speed * 0.12) + (boost ? 4 : 0);
      this.camFov += (fovTarget - this.camFov) * damp(5.0, dt);
    } else {
       const far = mode === "far";
       // MW's close camera is low and cinematic, while leaving enough road
       // visible to read the next corner and the rival's line.
       const baseDist = far ? 10.8 : 6.15;
       const baseHeight = far ? 2.65 : 1.48;
       const baseFov = far ? 58 : 61;
       const gainDist = far ? 2.7 : 2.25;
       const fovGain = far ? 0.14 : 0.19;
      if (first) {
        this.camYaw = player.yaw;
        this.camDist = baseDist + Math.min(gainDist, speed * 0.024);
        this.camHeight = baseHeight + Math.min(0.35, speed * 0.008);
        this.camFov = baseFov + Math.min(far ? 13 : 17, speed * fovGain) + (boost ? 6 : 0);
        this.camRoll = 0;
        this.camReady = true;
      }
      const dyaw = wrapAngle(player.yaw - this.camYaw);
      if (Math.abs(dyaw) > 1.6) this.camYaw = player.yaw;
      else this.camYaw = wrapAngle(this.camYaw + dyaw * damp(reduceMotion ? 16 : 5.0, dt));
      this.camDist +=
        (baseDist + Math.min(gainDist, speed * 0.024) + (boost ? 0.5 : 0) - this.camDist) * damp(3.0, dt);
      this.camHeight += (baseHeight + Math.min(0.35, speed * 0.008) - this.camHeight) * damp(2.6, dt);

      const cfx = -Math.sin(this.camYaw);
      const cfz = -Math.cos(this.camYaw);
      _desired.set(player.x - cfx * this.camDist, this.camHeight, player.z - cfz * this.camDist);
      const camPr = project(track, _desired.x, _desired.z, player.seg, 6);
      const limit = track.width * 0.42;
      if (Math.abs(camPr.lat) > limit) {
        const sign = Math.sign(camPr.lat) || 1;
        _desired.x = camPr.x + camPr.rx * sign * limit;
        _desired.z = camPr.z + camPr.rz * sign * limit;
      }
      this.camera.position.copy(_desired);

      const lookYaw = this.camYaw + this.steerS * (reduceMotion ? 0 : 0.07);
       const lookDist = (far ? 12 : 11.2) + Math.min(7.5, speed * 0.12);
       _look.set(player.x - Math.sin(lookYaw) * lookDist, far ? 1.18 : 0.98, player.z - Math.cos(lookYaw) * lookDist);
      if (first) this.lookS.copy(_look);
      else this.lookS.lerp(_look, damp(reduceMotion ? 20 : 12, dt));

      if (this.shake > 0.002) {
        this.camera.position.x += Math.sin(t * 47) * this.shake * 0.45;
        this.camera.position.y += Math.sin(t * 59 + 1.3) * this.shake * 0.7;
      }
      this.camRoll += ((reduceMotion ? 0 : this.steerS * 0.022) - this.camRoll) * damp(3.4, dt);
      const rx = Math.cos(lookYaw);
      const rz = -Math.sin(lookYaw);
      _up.set(-rx * this.camRoll, 1, -rz * this.camRoll).normalize();
      this.camera.up.copy(_up);
      this.camera.lookAt(this.lookS);
      const fovTarget = baseFov + Math.min(far ? 13 : 17, speed * fovGain) + (boost ? 6 : 0);
      this.camFov += (fovTarget - this.camFov) * damp(3.0, dt);
    }
    if (Math.abs(this.camera.fov - this.camFov) > 0.01) {
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }
    if (this.sky) {
      this.sky.position.x = this.camera.position.x;
      this.sky.position.z = this.camera.position.z;
    }
    if (this.skyMat) this.skyMat.uniforms["time"].value = t;
    if (this.sun) {
      this.sun.target.position.set(player.x, 0, player.z);
      this.sun.position.set(player.x + this.sunOffset.x, this.sunOffset.y, player.z + this.sunOffset.z);
    }
    for (let i = 0; i < this.gates.length; i++) {
      const mat = this.gates[i]!;
      const next = player.nextCp === i;
      mat.emissiveIntensity = next ? 1.2 + Math.sin(t * 6) * 0.45 : 0.12;
    }
    for (let i = 0; i < sim.cars.length; i++) {
      const car = sim.cars[i]!;
      const vis = this.visuals[i];
      if (!vis) continue;
      const steerPrev = this.steerVis[i] ?? 0;
      const steerNow = reduceMotion ? 0 : steerPrev + (car.steer - steerPrev) * damp(11, dt);
      this.steerVis[i] = steerNow;
      const rollPrev = this.bodyRoll[i] ?? 0;
      const rollNow = rollPrev + (-steerNow * 0.035 - rollPrev) * damp(9, dt);
      this.bodyRoll[i] = rollNow;
      vis.group.position.set(car.x, 0, car.z);
      vis.group.rotation.set(0, car.yaw, rollNow);
      if (car.isPlayer) {
        this.playerRoll = rollNow;
        vis.group.visible = mode !== "cockpit";
      } else {
        vis.group.visible = true;
      }
      const spin = (car.speed * dt) / 0.375;
      for (const w of vis.wheels) w.rotateX(spin);
      for (const w of vis.steer) w.rotation.y = -steerNow * 0.38;
      vis.flame.visible = car.boost > 0;
      vis.flame.scale.setScalar(car.boost > 0 ? 0.9 + Math.random() * 0.45 : 1);
      const lit = car.braking || car.speed < 1.5;
      for (const m of vis.brakes) m.emissiveIntensity = lit ? 3.4 : 0.55;
      if (vis.lightbar.length >= 2) {
        const alt = Math.sin(t * 16 + i * 1.7) > 0;
        vis.lightbar[0]!.emissiveIntensity = alt ? 4.4 : 0.2;
        vis.lightbar[1]!.emissiveIntensity = alt ? 0.2 : 4.4;
      }
    }
    if (this.cockpit) {
      const showCockpit = mode === "cockpit";
      this.cockpit.visible = showCockpit;
      if (showCockpit) {
        this.cockpit.position.set(player.x, 0, player.z);
        this.cockpit.rotation.set(0, player.yaw, this.playerRoll);
        if (this.cockpitWheel) this.cockpitWheel.rotation.z = (reduceMotion ? 0 : this.steerS) * 2.6;
      }
    }
    this.shake = reduceMotion ? 0 : this.shake * Math.exp(-5 * Math.max(dt, 0.016));
    if (this.gradePass) {
      const pull = Math.max(0, Math.abs(player.speed) - 26);
      this.gradePass.uniforms["amount"].value = reduceMotion ? 0 : Math.min(0.009, pull * 0.00028);
      this.gradePass.uniforms["time"].value = reduceMotion ? 0 : t;
    }
     if (this.bloom) this.bloom.strength = (this.coarse ? 0.08 : 0.11) + (player.boost > 0 ? 0.1 : 0);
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
    if (!track.open) ctx.closePath();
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
    this.destroyed = true;
    this.weather?.dispose();
    this.weather = null;
    for (const pass of this.composer?.passes ?? []) pass.dispose?.();
    this.composer?.dispose();
    this.renderer.dispose();
    for (const res of this.bins) res.dispose();
    this.bins = [];
    if (this.blenderCar) this.disposeObjectResources(this.blenderCar);
    this.blenderCar = null;
    this.environmentTarget?.dispose();
    this.environmentTarget = null;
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
