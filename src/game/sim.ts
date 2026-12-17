import { bossById, type Boss, type Mission, type Tuned } from "./content";
import { project, sample, wrapDelta, yawFromTangent, type Track } from "./track";

export type DriveInput = {
  throttle: number;
  brake: number;
  steer: number;
  nitro: boolean;
  handbrake: boolean;
};

export type CarSim = {
  name: string;
  isPlayer: boolean;
  isBoss: boolean;
  color: string;
  accent?: string;
  kit: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  lat: number;
  nitro: number;
  boost: number;
  seg: number;
  s: number;
  prevS: number;
  lap: number;
  nextCp: number;
  finished: boolean;
  finishTime: number;
  place: number;
  stuck: number;
  wrong: boolean;
  steer: number;
  braking: boolean;
  lane: number;
  accel: number;
  maxSpeed: number;
  grip: number;
  turn: number;
  nitroPower: number;
  skill: number;
};

export type Standing = {
  name: string;
  place: number;
  isPlayer: boolean;
  isBoss: boolean;
};

export type RaceResult = {
  place: number;
  total: number;
  time: number;
};

const RIVALS = ["DEX", "MIKA", "RYO", "NIA", "COLT", "VEGA", "SORA", "HANK", "LUMEN", "IVO", "JAX", "NOIR"];

const ZERO: DriveInput = { throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false };

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

function mulberry(seed: number): () => number {
  let s = seed || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function progress(car: CarSim, total: number): number {
  return car.lap * total + car.s;
}

export class RaceSim {
  readonly track: Track;
  readonly laps: number;
  readonly bossRace: boolean;
  cars: CarSim[] = [];
  time = 0;
  phase: "run" | "finish" | "done" = "run";
  private finishHold = 0;
  private result: RaceResult | null = null;
  private delivered = false;
  player: CarSim;

  constructor(track: Track, mission: Mission, boss: Boss, playerStats: Tuned) {
    this.track = track;
    this.laps = mission.laps;
    this.bossRace = mission.boss;
    const rand = mulberry(hash(mission.id));
    const cars: CarSim[] = [];
    const player = this.makeCar({
      name: "KAMU",
      isPlayer: true,
      isBoss: false,
      color: playerStats.color,
      kit: playerStats.kit,
      lane: 0,
      accel: playerStats.accel,
      maxSpeed: playerStats.maxSpeed,
      grip: playerStats.grip,
      turn: playerStats.turn,
      nitroPower: playerStats.nitroPower,
      skill: 1,
    });

    if (mission.boss) {
      const b = boss.car;
      cars.push(
        this.makeCar({
          name: boss.name.toUpperCase(),
          isPlayer: false,
          isBoss: true,
          color: boss.color,
          accent: boss.accent,
          kit: boss.kit,
          lane: 1.6,
          accel: b.accel * (0.9 + 0.14 * mission.skill),
          maxSpeed: b.maxSpeed * (0.9 + 0.12 * mission.skill),
          grip: b.grip,
          turn: b.turn,
          nitroPower: b.nitro,
          skill: mission.skill,
        }),
      );
      cars.push(player);
    } else {
      const half = Math.ceil(mission.rivals / 2);
      for (let i = 0; i < mission.rivals; i++) {
        const skill = mission.skill * (0.92 + rand() * 0.1);
        const pace = 0.86 + skill * 0.12;
        cars.push(
          this.makeCar({
            name: RIVALS[Math.floor(rand() * RIVALS.length)] ?? "RIVAL",
            isPlayer: false,
            isBoss: false,
            color: ["#9aa4b8", "#d7d2c6", "#7aa2ff", "#c6f54e", "#ff9f1c"][i % 5] ?? "#d7d2c6",
            kit: i % 2,
            lane: ((i % 3) - 1) * 2.1,
            accel: playerStats.accel * pace * 0.92,
            maxSpeed: playerStats.maxSpeed * (0.9 + pace * 0.08),
            grip: 5.2,
            turn: 1.75,
            nitroPower: 1,
            skill,
          }),
        );
        if (i + 1 === half) cars.push(player);
      }
      if (!cars.includes(player)) cars.push(player);
    }

    const count = cars.length;
    let s = 22 + (count - 1) * 11;
    for (const car of cars) {
      this.place(car, s, car.lane * 0.15);
      s -= 11;
    }
    this.cars = cars;
    this.player = player;
  }

  private makeCar(p: Omit<CarSim, "x" | "z" | "yaw" | "speed" | "lat" | "nitro" | "boost" | "seg" | "s" | "prevS" | "lap" | "nextCp" | "finished" | "finishTime" | "place" | "stuck" | "wrong" | "steer" | "braking">): CarSim {
    return {
      ...p,
      x: 0,
      z: 0,
      yaw: 0,
      speed: 0,
      lat: 0,
      nitro: 0.65,
      boost: 0,
      seg: 0,
      s: 0,
      prevS: 0,
      lap: 0,
      nextCp: 1,
      finished: false,
      finishTime: 0,
      place: 0,
      stuck: 0,
      wrong: false,
      steer: 0,
      braking: false,
    };
  }

  private place(car: CarSim, s: number, lat: number): void {
    const sm = sample(this.track, s);
    car.x = sm.x + sm.rx * lat;
    car.z = sm.z + sm.rz * lat;
    car.yaw = yawFromTangent(sm.tx, sm.tz);
    car.s = s;
    car.prevS = s;
    car.speed = 22;
    const pr = project(this.track, car.x, car.z, 0, -1);
    car.seg = pr.seg;
    this.syncCp(car);
  }

  private syncCp(car: CarSim): void {
    const cps = this.track.checkpoints;
    let next = 0;
    for (let i = 0; i < cps.length; i++) {
      if (cps[i]! > car.s + 3) {
        next = i;
        break;
      }
    }
    car.nextCp = next;
  }

  standings(): Standing[] {
    const total = this.track.total;
    const sorted = [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return progress(b, total) - progress(a, total);
    });
    return sorted.map((c, i) => ({
      name: c.name,
      place: i + 1,
      isPlayer: c.isPlayer,
      isBoss: c.isBoss,
    }));
  }

  consumeResult(): RaceResult | null {
    if (this.phase !== "done" || this.delivered || !this.result) return null;
    this.delivered = true;
    return this.result;
  }

  respawn(car: CarSim = this.player): void {
    const cps = this.track.checkpoints;
    const prev = (car.nextCp - 1 + cps.length) % cps.length;
    let s = cps[prev]! + 10;
    if (s >= this.track.total) s -= this.track.total;
    const sm = sample(this.track, s);
    car.x = sm.x;
    car.z = sm.z;
    car.yaw = yawFromTangent(sm.tx, sm.tz);
    car.speed = 18;
    car.lat = 0;
    car.s = sm.s;
    car.prevS = sm.s;
    const pr = project(this.track, car.x, car.z, 0, -1);
    car.seg = pr.seg;
    car.stuck = 0;
    car.wrong = false;
    this.syncCp(car);
  }

  tick(dt: number, playerInput: DriveInput | null): void {
    if (this.phase === "done") return;
    this.time += dt;
    const chasing = this.phase === "run";
    for (const car of this.cars) {
      const input = car.isPlayer ? (chasing ? (playerInput ?? this.aiInput(car)) : ZERO) : chasing || !car.finished ? this.aiInput(car) : ZERO;
      if (!car.finished) this.integrate(car, input, dt);
      else {
        car.speed *= Math.exp(-0.8 * dt);
        car.steer = 0;
        car.braking = false;
      }
    }
    this.separate();
    if (this.phase === "finish") {
      this.finishHold -= dt;
      if (this.finishHold <= 0) this.phase = "done";
    }
  }

  private integrate(car: CarSim, input: DriveInput, dt: number): void {
    const steer = clamp(input.steer, -1, 1);
    car.steer = steer;
    car.braking = input.brake > 0.2;
    const spd = Math.abs(car.speed);
    const speedFactor = clamp(spd / 16, 0.22, 1) * clamp(1.05 - spd / 140, 0.62, 1);
    const reverse = car.speed >= -0.8 ? 1 : -1;
    // A / steer +1 increases yaw: nose left under the chase cam.
    car.yaw += steer * car.turn * speedFactor * reverse * dt;
    if (input.handbrake && spd > 10) car.yaw += steer * 0.85 * speedFactor * dt;

    const boosting = input.nitro && car.nitro > 0.02 && car.speed > 8;
    if (boosting) {
      car.boost = 0.12;
      car.nitro = Math.max(0, car.nitro - dt * (0.46 / car.nitroPower));
    } else {
      car.nitro = Math.min(1, car.nitro + dt * 0.11);
      car.boost = Math.max(0, car.boost - dt);
    }
    const boost = car.boost > 0;
    const max = car.maxSpeed * (boost ? 1 + 0.1 * car.nitroPower : 1);
    const drive = input.throttle * car.accel * (boost ? 1.28 : 1) - input.brake * car.accel * 1.45;
    const coast = input.throttle > 0.05 ? 1 : 2.15;
    const drag = (car.accel / car.maxSpeed) * coast;
    car.speed += (drive - car.speed * drag) * dt;
    if (input.handbrake && spd > 12) car.speed *= Math.exp(-0.35 * dt);
    car.speed = clamp(car.speed, -max * 0.28, max);

    const gripK = car.grip * (input.handbrake ? 0.28 : 1);
    car.lat *= Math.exp(-gripK * dt);
    const induce = input.handbrake ? 0.22 : 0.065;
    car.lat += steer * car.speed * induce * dt;
    car.lat = clamp(car.lat, -16, 16);

    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    const rx = Math.cos(car.yaw);
    const rz = -Math.sin(car.yaw);
    car.x += (fx * car.speed + rx * car.lat) * dt;
    car.z += (fz * car.speed + rz * car.lat) * dt;

    const pr = project(this.track, car.x, car.z, car.seg, 8);
    const limit = this.track.width * 0.5 - 1.05;
    if (Math.abs(pr.lat) > limit) {
      const sign = Math.sign(pr.lat) || 1;
      const over = Math.abs(pr.lat) - limit;
      car.x -= pr.rx * sign * over;
      car.z -= pr.rz * sign * over;
      car.speed *= Math.max(0.78, 1 - over * 0.05);
      car.lat *= 0.45;
    }
    const along = fx * pr.tx + fz * pr.tz;
    car.wrong = car.isPlayer && along < -0.4 && car.speed > 7;

    const dsTry = wrapDelta(car.s, pr.s, this.track.total);
    if (Math.abs(dsTry) < 30) car.s = pr.s;
    else car.s = (car.s + car.speed * dt + this.track.total * 8) % this.track.total;
    car.seg = pr.seg;
    this.checkpoints(car);
    car.stuck = car.speed < 4 ? car.stuck + dt : 0;
    if (!car.isPlayer && car.stuck > 2.2) this.respawn(car);
  }

  private checkpoints(car: CarSim): void {
    const total = this.track.total;
    const ds = wrapDelta(car.prevS, car.s, total);
    const prev = car.prevS;
    car.prevS = car.s;
    if (car.finished || ds <= 0.02) return;
    const cps = this.track.checkpoints;
    const target = cps[car.nextCp]!;
    let t = target;
    while (t <= prev) t += total;
    while (t > prev + total) t -= total;
    if (t <= prev + ds + 0.05) {
      const idx = car.nextCp;
      car.nextCp = (car.nextCp + 1) % cps.length;
      if (idx === 0) {
        car.lap += 1;
        if (car.lap >= this.laps) this.finish(car);
      }
    }
  }

  private finish(car: CarSim): void {
    car.finished = true;
    car.finishTime = this.time;
    let place = 1;
    for (const other of this.cars) {
      if (other !== car && other.finished && other.finishTime <= car.finishTime) place += 1;
    }
    car.place = place;
    if (car.isPlayer && this.phase === "run") {
      this.phase = "finish";
      this.finishHold = 0.9;
      this.result = { place: car.place, total: this.cars.length, time: this.time };
    }
  }

  private separate(): void {
    const min = 2.15;
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) {
        const a = this.cars[i]!;
        const b = this.cars[j]!;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist >= min || dist < 1e-4) continue;
        const push = (min - dist) * 0.5;
        const nx = dx / dist;
        const nz = dz / dist;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
        if (a.speed > b.speed) {
          const rel = (a.speed - b.speed) * 0.12;
          a.speed -= rel;
          b.speed += rel * 0.65;
        }
      }
    }
  }

  private aiInput(car: CarSim): DriveInput {
    const track = this.track;
    const look = 12 + Math.min(36, Math.abs(car.speed) * 0.45);
    const aim = sample(track, car.s + look);
    const lane = car.lane;
    const tx = aim.x + aim.rx * lane - car.x;
    const tz = aim.z + aim.rz * lane - car.z;
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    const rx = Math.cos(car.yaw);
    const rz = -Math.sin(car.yaw);
    const localRight = tx * rx + tz * rz;
    let steer = clamp(-localRight / 7.5, -1, 1);

    const near = sample(track, car.s + 12);
    const far = sample(track, car.s + 34);
    const dot = clamp(near.tx * far.tx + near.tz * far.tz, -1, 1);
    const sharp = clamp((1 - dot) * 3.2, 0, 1);
    const playerProg = progress(this.player, track.total);
    const mine = progress(car, track.total);
    const gap = playerProg - mine;
    let rubber = 1 + clamp(gap / 280, -0.12, 0.07);
    if (car.isBoss) rubber = 1 + (rubber - 1) * 0.4;
    const target = car.maxSpeed * (1 - sharp * 0.58) * rubber * (0.94 + car.skill * 0.06);
    const throttle = car.speed < target ? 1 : 0.2;
    const brake = car.speed > target + 5 ? 1 : 0;
    const nitro = sharp < 0.12 && car.nitro > 0.45 && car.speed > car.maxSpeed * 0.62 && gap > -30;
    return { throttle, brake, steer, nitro, handbrake: false };
  }
}

export function bossOfMission(missionId: string): Boss {
  const id = missionId.split("-")[0] ?? "razor";
  return bossById(id);
}
