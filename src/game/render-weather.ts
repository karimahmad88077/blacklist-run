import * as THREE from "three";
import { project, sample, type Track } from "./track";
import type { CarSim } from "./sim";
import { canvasTex, ctx2d, mkCanvas, mulberry } from "./render-util";

type LeafState = {
  x: number;
  z: number;
  yaw: number;
  scale: number;
  phase: number;
  y: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  life: number;
  flying: boolean;
};

type SprayParticle = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  duration: number;
  size: number;
  offroad: boolean;
};

/** Procedural rain, road gloss, scattered leaves and tire spray. */
export class WeatherFX {
  private rain: THREE.InstancedMesh;
  private puddles: THREE.InstancedMesh;
  private leaves: THREE.InstancedMesh;
  private spray: THREE.InstancedMesh;
  private leafStates: LeafState[] = [];
  private sprayStates: SprayParticle[] = [];
  private sprayClock = 0;
  private sprayCursor = 0;
  private rainOffsets: { x: number; z: number; y: number; phase: number }[] = [];
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();
  private rand: () => number;
  private disposed = false;
  private scene: THREE.Scene;
  private resources: { dispose: () => void }[] = [];

  constructor(scene: THREE.Scene, private track: Track, coarse: boolean) {
    this.scene = scene;
    this.rand = mulberry(track.points.length * 479 + Math.round(track.total));

    const rainCount = coarse ? 220 : 900;
    const rainGeo = this.keep(new THREE.BoxGeometry(0.038, 1.05, 0.018));
    const rainMat = this.keep(
      new THREE.MeshBasicMaterial({
        color: 0xc4d4de,
        transparent: true,
        opacity: coarse ? 0.34 : 0.39,
        depthWrite: false,
      }),
    );
    this.rain = new THREE.InstancedMesh(rainGeo, rainMat, rainCount);
    this.rain.frustumCulled = false;
    this.rain.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < rainCount; i++) {
      this.rainOffsets.push({
        x: (this.rand() - 0.5) * 62,
        z: (this.rand() - 0.5) * 78,
        y: this.rand() * 38,
        phase: this.rand() * Math.PI * 2,
      });
    }
    scene.add(this.rain);

    const puddleCount = coarse ? 80 : 230;
    const puddleGeo = this.keep(new THREE.PlaneGeometry(1, 1));
    puddleGeo.rotateX(-Math.PI / 2);
    const puddleMask = this.makePuddleMask();
    const puddleMat = this.keep(
      new THREE.MeshPhysicalMaterial({
        color: 0x71818b,
        alphaMap: puddleMask,
        roughness: 0.12,
        metalness: 0.38,
        clearcoat: 0.92,
        clearcoatRoughness: 0.1,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.puddles = new THREE.InstancedMesh(puddleGeo, puddleMat, puddleCount);
    this.puddles.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    for (let i = 0; i < puddleCount; i++) {
      const s = this.rand() * track.total;
      const sm = sample(track, s);
      const lat = (this.rand() - 0.5) * (track.width - 1.1);
      const width = 0.42 + this.rand() * 2.15;
      const length = 0.65 + this.rand() * 3.8;
      this.dummy.position.set(sm.x + sm.rx * lat, 0.043, sm.z + sm.rz * lat);
      this.dummy.rotation.set(0, Math.atan2(sm.tx, sm.tz) + (this.rand() - 0.5) * 0.35, 0);
      this.dummy.scale.set(width, 1, length);
      this.dummy.updateMatrix();
      this.puddles.setMatrixAt(i, this.dummy.matrix);
      this.color.set(this.rand() > 0.5 ? 0x92a5ae : 0x667983).multiplyScalar(0.86 + this.rand() * 0.28);
      this.puddles.setColorAt(i, this.color);
    }
    this.puddles.instanceMatrix.needsUpdate = true;
    if (this.puddles.instanceColor) this.puddles.instanceColor.needsUpdate = true;
    scene.add(this.puddles);

    const leafCount = coarse ? 150 : 420;
    const leafGeo = this.makeLeafGeometry();
    const leafMat = this.keep(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.78,
        metalness: 0.02,
        side: THREE.DoubleSide,
      }),
    );
    this.leaves = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
    this.leaves.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.leaves.frustumCulled = false;
    const leafColors = [0xa67a37, 0xc18b3d, 0x687343, 0x99543a, 0xb6a064, 0x6e6b42];
    for (let i = 0; i < leafCount; i++) {
      const s = this.rand() < 0.55 ? this.rand() * Math.min(220, track.total) : this.rand() * track.total;
      const sm = sample(track, s);
      const lat = (this.rand() - 0.5) * (track.width + 6);
      const yaw = this.rand() * Math.PI * 2;
      const scale = 0.42 + this.rand() * 0.5;
      const state: LeafState = {
        x: sm.x + sm.rx * lat,
        z: sm.z + sm.rz * lat,
        yaw,
        scale,
        phase: this.rand() * Math.PI * 2,
        y: 0.065,
        vx: 0,
        vy: 0,
        vz: 0,
        spin: 0,
        life: 0,
        flying: false,
      };
      this.leafStates.push(state);
      this.placeLeaf(i, state);
      this.color.set(leafColors[i % leafColors.length]!);
      this.leaves.setColorAt(i, this.color);
    }
    this.leaves.instanceMatrix.needsUpdate = true;
    if (this.leaves.instanceColor) this.leaves.instanceColor.needsUpdate = true;
    scene.add(this.leaves);

    const sprayCount = coarse ? 42 : 108;
    const sprayGeo = this.keep(new THREE.SphereGeometry(0.085, 6, 5));
    const sprayMat = this.keep(
      new THREE.MeshBasicMaterial({
        color: 0xd4e0e5,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
      }),
    );
    this.spray = new THREE.InstancedMesh(sprayGeo, sprayMat, sprayCount);
    this.spray.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.spray.frustumCulled = false;
    for (let i = 0; i < sprayCount; i++) {
      this.sprayStates.push({ x: 0, y: -1000, z: 0, vx: 0, vy: 0, vz: 0, life: 0, duration: 1, size: 0, offroad: false });
      this.color.set(0xd4e0e5);
      this.spray.setColorAt(i, this.color);
      this.placeSpray(i, this.sprayStates[i]!);
    }
    this.spray.instanceMatrix.needsUpdate = true;
    scene.add(this.spray);
  }

  private keep<T>(resource: T): T {
    const item = resource as { dispose?: () => void };
    if (item && typeof item.dispose === "function") this.resources.push(item as { dispose: () => void });
    return resource;
  }

  /** Soft edged, irregular alpha mask keeps standing water from reading as flat tiles. */
  private makePuddleMask(): THREE.CanvasTexture {
    const canvas = mkCanvas(128, 128);
    const ctx = ctx2d(canvas);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, 128, 128);

    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2;
      const wobble = 1 + Math.sin(angle * 3 + 0.8) * 0.07 + Math.cos(angle * 7) * 0.035;
      const x = 64 + Math.cos(angle) * 60 * wobble;
      const y = 64 + Math.sin(angle) * 43 * wobble;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.clip();

    const gradient = ctx.createRadialGradient(64, 62, 8, 64, 64, 77);
    gradient.addColorStop(0, "#dedede");
    gradient.addColorStop(0.48, "#bdbdbd");
    gradient.addColorStop(0.76, "#777777");
    gradient.addColorStop(1, "#000000");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);

    // Tiny broken highlights suggest ripple streaks without drawing hard outlines.
    ctx.globalAlpha = 0.26;
    for (let i = 0; i < 16; i++) {
      const x = 22 + this.rand() * 84;
      const y = 20 + this.rand() * 88;
      const width = 3 + this.rand() * 18;
      ctx.fillStyle = i % 2 ? "#eeeeee" : "#777777";
      ctx.fillRect(x, y, width, 1 + this.rand() * 1.4);
    }
    ctx.restore();
    return this.keep(canvasTex(canvas, { linear: true }));
  }

  private makeLeafGeometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(
        [
          -0.09, 0.006, -0.23,
          -0.16, 0, -0.015,
          0, 0.018, 0.25,
          0.16, 0, -0.015,
          0, 0.035, -0.005,
        ],
        3,
      ),
    );
    geo.setIndex([0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]);
    geo.computeVertexNormals();
    return this.keep(geo);
  }

  private placeLeaf(index: number, leaf: LeafState): void {
    this.dummy.position.set(leaf.x, leaf.y, leaf.z);
    this.dummy.rotation.set(leaf.flying ? Math.sin(leaf.phase) * 0.9 : 0, leaf.yaw, leaf.flying ? Math.cos(leaf.phase) * 0.8 : 0);
    this.dummy.scale.setScalar(leaf.scale);
    this.dummy.updateMatrix();
    this.leaves.setMatrixAt(index, this.dummy.matrix);
  }

  private placeSpray(index: number, particle: SprayParticle): void {
    this.dummy.position.set(particle.x, particle.y, particle.z);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.setScalar(Math.max(0.001, particle.size));
    this.dummy.updateMatrix();
    this.spray.setMatrixAt(index, this.dummy.matrix);
  }

  private emitSpray(cars: CarSim[]): void {
    for (const car of cars) {
      const speed = Math.abs(car.speed);
      if (speed < 9 || car.finished) continue;
      const fx = -Math.sin(car.yaw);
      const fz = -Math.cos(car.yaw);
      const rx = Math.cos(car.yaw);
      const rz = -Math.sin(car.yaw);
      const offroad = Math.abs(project(this.track, car.x, car.z, car.seg, 6).lat) > this.track.width * 0.34;
      const burst = offroad ? 3 : 2;
      for (let n = 0; n < burst; n++) {
        const index = this.sprayCursor;
        this.sprayCursor = (this.sprayCursor + 1) % this.sprayStates.length;
        const p = this.sprayStates[index]!;
        const side = n % 2 === 0 ? -1 : 1;
        const spread = (this.rand() - 0.5) * 0.75;
        p.x = car.x - fx * (1.2 + this.rand() * 0.7) + rx * side * 0.78;
        p.z = car.z - fz * (1.2 + this.rand() * 0.7) + rz * side * 0.78;
        p.y = 0.18 + this.rand() * 0.28;
        p.vx = -fx * (1.4 + speed * 0.09) + rx * spread;
        p.vz = -fz * (1.4 + speed * 0.09) + rz * spread;
        p.vy = 0.45 + this.rand() * 1.2;
        p.life = p.duration = 0.42 + this.rand() * 0.5;
        p.offroad = offroad;
        p.size = (offroad ? 0.7 : 0.28) + this.rand() * (offroad ? 0.8 : 0.45);
      }
    }
  }

  update(dt: number, time: number, center: THREE.Vector3, cars: CarSim[]): void {
    if (this.disposed) return;
    const safeDt = Math.min(dt, 0.05);
    const windX = Math.sin(time * 0.17) * 1.15 + 1.8;
    const windZ = Math.cos(time * 0.13) * 0.65 - 0.8;

    for (let i = 0; i < this.rainOffsets.length; i++) {
      const drop = this.rainOffsets[i]!;
      const cycleY = ((drop.y - time * 26) % 42 + 42) % 42;
      const y = 2.5 + cycleY;
      const x = ((drop.x + windX * time * 0.23 + 31) % 62 + 62) % 62 - 31;
      const z = ((drop.z + windZ * time * 0.23 + 39) % 78 + 78) % 78 - 39;
      this.dummy.position.set(center.x + x, y, center.z + z);
      this.dummy.rotation.set(0.12 + windX * 0.018, 0, 0.04 * Math.sin(time * 1.5 + drop.phase));
      this.dummy.scale.set(1, 0.75 + (i % 4) * 0.12, 1);
      this.dummy.updateMatrix();
      this.rain.setMatrixAt(i, this.dummy.matrix);
    }
    this.rain.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.leafStates.length; i++) {
      const leaf = this.leafStates[i]!;
      if (!leaf.flying) {
        for (const car of cars) {
          if (Math.abs(car.speed) < 7 || car.finished) continue;
          const dx = leaf.x - car.x;
          const dz = leaf.z - car.z;
          const d2 = dx * dx + dz * dz;
          if (d2 > 64) continue;
          const inv = 1 / Math.max(1, Math.sqrt(d2));
          const fx = -Math.sin(car.yaw);
          const fz = -Math.cos(car.yaw);
          leaf.flying = true;
          leaf.life = 0;
          leaf.vx = dx * inv * 2.4 + fx * (1.5 + Math.abs(car.speed) * 0.035) + windX * 0.35;
          leaf.vz = dz * inv * 2.4 + fz * (1.5 + Math.abs(car.speed) * 0.035) + windZ * 0.35;
          leaf.vy = 1.2 + Math.min(2.1, Math.abs(car.speed) * 0.025) + this.rand() * 0.7;
          leaf.spin = (this.rand() - 0.5) * 11;
          break;
        }
      }
      if (leaf.flying) {
        leaf.life += safeDt;
        leaf.x += leaf.vx * safeDt;
        leaf.z += leaf.vz * safeDt;
        leaf.y += leaf.vy * safeDt;
        leaf.vy -= 4.8 * safeDt;
        leaf.vx *= Math.exp(-0.7 * safeDt);
        leaf.vz *= Math.exp(-0.7 * safeDt);
        leaf.yaw += leaf.spin * safeDt;
        leaf.phase += (3.5 + Math.abs(leaf.spin)) * safeDt;
        if (leaf.y < 0.045 || leaf.life > 2.2) {
          leaf.y = 0.065;
          leaf.vx = 0;
          leaf.vy = 0;
          leaf.vz = 0;
          leaf.flying = false;
        }
      }
      this.placeLeaf(i, leaf);
    }
    this.leaves.instanceMatrix.needsUpdate = true;

    this.sprayClock -= safeDt;
    if (this.sprayClock <= 0) {
      this.emitSpray(cars);
      this.sprayClock = 0.075;
    }
    for (let i = 0; i < this.sprayStates.length; i++) {
      const p = this.sprayStates[i]!;
      if (p.life > 0) {
        p.life -= safeDt;
        p.x += p.vx * safeDt;
        p.y += p.vy * safeDt;
        p.z += p.vz * safeDt;
        p.vy -= 1.2 * safeDt;
        p.size *= Math.exp(-1.2 * safeDt);
        if (p.life <= 0 || p.y < 0.04) p.size = 0;
      }
      const fade = Math.max(0, Math.min(1, p.life / 0.35));
      this.color.set(p.offroad ? 0xa89a7d : 0xd4e0e5).multiplyScalar(0.16 + fade * 0.84);
      this.spray.setColorAt(i, this.color);
      this.placeSpray(i, p);
    }
    this.spray.instanceMatrix.needsUpdate = true;
    if (this.spray.instanceColor) this.spray.instanceColor.needsUpdate = true;
  }

  private remove(mesh: THREE.Object3D): void {
    this.scene.remove(mesh);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.remove(this.rain);
    this.remove(this.puddles);
    this.remove(this.leaves);
    this.remove(this.spray);
    for (const resource of this.resources) resource.dispose();
    this.resources = [];
  }
}
