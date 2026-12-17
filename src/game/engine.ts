import { EngineAudio } from "./audio";
import { formatCash, formatTime, type Boss, type Mission, type Tuned } from "./content";
import { qaKeySet, qaSteerValue, telemetry } from "./probe";
import { RaceGraphics, type CameraMode, type GraphicsQuality } from "./render";
import { GEAR_COUNT, RaceSim, type DriveInput, type RaceResult } from "./sim";
import { getTrack } from "./track";

export type HudNodes = {
  speed: HTMLElement;
  lap: HTMLElement;
  place: HTMLElement;
  time: HTMLElement;
  nitro: HTMLElement;
  banner: HTMLElement;
  gap: HTMLElement;
  standings: HTMLElement;
  /** Label next to the secondary meter (gear or bust). */
  gear: HTMLElement;
  /** Fill bar for RPM (drag) or bust meter (escape). */
  rpm: HTMLElement;
  /** Wrapper shown only for drag / escape missions. */
  meter: HTMLElement;
};

const STEP = 1 / 60;

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

function readPad(): DriveInput {
  const empty: DriveInput = { throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false };
  const pad = navigator.getGamepads?.()[0];
  if (!pad) return empty;
  const ax = pad.axes[0] ?? 0;
  const rt = pad.buttons[7]?.value ?? 0;
  const lt = pad.buttons[6]?.value ?? 0;
  const south = (pad.buttons[0]?.value ?? 0) > 0.5 ? 1 : 0;
  return {
    throttle: Math.max(rt, south),
    brake: lt > 0.1 ? lt : pad.buttons[6]?.pressed ? 1 : 0,
    steer: Math.abs(ax) > 0.14 ? clamp(-ax, -1, 1) : 0,
    nitro: Boolean(pad.buttons[1]?.pressed),
    handbrake: Boolean(pad.buttons[2]?.pressed) || Boolean(pad.buttons[0]?.pressed),
    shiftUp: Boolean(pad.buttons[5]?.pressed),
    shiftDown: Boolean(pad.buttons[4]?.pressed),
  };
}

export class RaceEngine {
  private sim: RaceSim;
  private view: RaceGraphics;
  private audio: EngineAudio;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private keys = new Set<string>();
  private paused = false;
  private reduce: boolean;
  private lastCp: number;
  private lastGear = 1;
  private reported = false;
  private tipUntil: number;
  private shiftUpReq = false;
  private shiftDownReq = false;
  private padUpPrev = false;
  private padDownPrev = false;
  private touchUpPrev = false;
  private touchDownPrev = false;
  private qaUpPrev = false;
  private qaDownPrev = false;
  onFinish: ((result: RaceResult) => void) | null = null;
  onTogglePause: (() => void) | null = null;
  onCamera: ((mode: CameraMode) => void) | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    map: HTMLCanvasElement,
    private hud: HudNodes,
    private readTouch: () => DriveInput,
    mission: Mission,
    boss: Boss,
    tuned: Tuned,
    muted: boolean,
  ) {
    const track = getTrack(mission.trackId);
    this.sim = new RaceSim(track, mission, boss, tuned);
    this.lastCp = this.sim.player.nextCp;
    this.lastGear = this.sim.player.gear;
    this.view = new RaceGraphics(canvas, map);
    this.view.onCameraChange = (m) => this.onCamera?.(m);
    this.view.mount(track, this.sim.cars);
    this.audio = new EngineAudio(muted);
    this.reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.tipUntil = performance.now() + 4200;
    this.hud.banner.textContent = this.introText(mission);
    this.hud.meter.style.display = "none";
    this.onKeyDown = this.onKeyDown.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.onBlur = this.onBlur.bind(this);
    this.onResize = this.onResize.bind(this);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    window.addEventListener("resize", this.onResize);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private introText(mission: Mission): string {
    if (mission.kind === "drag") return `${mission.name} · gigi manual: E naik / Q turun`;
    if (mission.kind === "police") return `${mission.name} · kalahkan polisi · bounty ${formatCash(mission.bounty)} KR`;
    if (mission.kind === "escape") return `${mission.name} · kabur dari polisi · bounty ${formatCash(mission.bounty)} KR`;
    if (mission.kind === "sprint") return `${mission.name} · sprint jauh · posisi 1`;
    if (mission.kind === "boss") return `${mission.name} · duel bos · posisi 1`;
    return `${mission.name} · ${mission.laps} lap · posisi 1`;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) this.last = performance.now();
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  unlockAudio(): void {
    this.audio.unlock();
  }

  cycleCamera(): CameraMode {
    return this.view.cycleCamera();
  }

  getCameraMode(): CameraMode {
    return this.view.getCameraMode();
  }

  getGraphicsQuality(): GraphicsQuality {
    return this.view.getGraphicsQuality();
  }

  setGraphicsQuality(quality: GraphicsQuality): void {
    this.view.setGraphicsQuality(quality);
  }

  respawn(): void {
    if (this.sim.phase !== "run") return;
    this.sim.respawn();
    this.view.bump(0.05);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    window.removeEventListener("resize", this.onResize);
    this.audio.dispose();
    this.view.destroy();
  }

  private onResize(): void {
    this.view.resize();
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.repeat) return;
    this.keys.add(e.code);
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
    if (e.code === "Escape") this.onTogglePause?.();
    if (e.code === "KeyR") this.respawn();
    if (e.code === "KeyC" || e.code === "KeyV") this.cycleCamera();
    if (e.code === "KeyE") this.shiftUpReq = true;
    if (e.code === "KeyQ") this.shiftDownReq = true;
    this.audio.unlock();
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private onBlur(): void {
    this.keys.clear();
  }

  private readInput(): DriveInput {
    const pad = readPad();
    const padUpEdge = Boolean(pad.shiftUp) && !this.padUpPrev;
    const padDownEdge = Boolean(pad.shiftDown) && !this.padDownPrev;
    this.padUpPrev = Boolean(pad.shiftUp);
    this.padDownPrev = Boolean(pad.shiftDown);
    const qa = qaKeySet();
    if (qa) {
      let steer = 0;
      if (qa.has("KeyA") || qa.has("ArrowLeft")) steer += 1;
      if (qa.has("KeyD") || qa.has("ArrowRight")) steer -= 1;
      const override = qaSteerValue();
      if (override !== null) steer = override;
      const qaUp = qa.has("KeyE");
      const qaDown = qa.has("KeyQ");
      const up = this.shiftUpReq || (qaUp && !this.qaUpPrev);
      const down = this.shiftDownReq || (qaDown && !this.qaDownPrev);
      this.qaUpPrev = qaUp;
      this.qaDownPrev = qaDown;
      this.shiftUpReq = false;
      this.shiftDownReq = false;
      return {
        throttle: qa.has("KeyW") || qa.has("ArrowUp") ? 1 : 0,
        brake: qa.has("KeyS") || qa.has("ArrowDown") ? 1 : 0,
        steer,
        nitro: qa.has("Space"),
        handbrake: qa.has("ShiftLeft") || qa.has("ShiftRight"),
        shiftUp: up,
        shiftDown: down,
      };
    }
    let steer = 0;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) steer += 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) steer -= 1;
    const touch = this.readTouch();
    const touchUp = Boolean(touch.shiftUp);
    const touchDown = Boolean(touch.shiftDown);
    const touchUpEdge = touchUp && !this.touchUpPrev;
    const touchDownEdge = touchDown && !this.touchDownPrev;
    this.touchUpPrev = touchUp;
    this.touchDownPrev = touchDown;
    const shiftUp = this.shiftUpReq || touchUpEdge || padUpEdge;
    const shiftDown = this.shiftDownReq || touchDownEdge || padDownEdge;
    this.shiftUpReq = false;
    this.shiftDownReq = false;
    return {
      throttle: Math.max(this.keys.has("KeyW") || this.keys.has("ArrowUp") ? 1 : 0, touch.throttle, pad.throttle),
      brake: Math.max(this.keys.has("KeyS") || this.keys.has("ArrowDown") ? 1 : 0, touch.brake, pad.brake),
      steer: clamp(steer + touch.steer + pad.steer, -1, 1),
      nitro: this.keys.has("Space") || this.keys.has("KeyN") || touch.nitro || pad.nitro,
      handbrake:
        this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") || touch.handbrake || Boolean(pad.handbrake),
      shiftUp,
      shiftDown,
    };
  }

  private paintHud(input: DriveInput): void {
    const sim = this.sim;
    const player = sim.player;
    const place = sim.standings().find((row) => row.isPlayer)?.place ?? 1;
    this.hud.speed.textContent = String(Math.round(Math.abs(player.speed) * 3.6));
    if (sim.track.open) {
      const pct = Math.round((clamp(player.s / sim.track.total, 0, 1)) * 100);
      this.hud.lap.textContent = sim.kind === "drag" ? `DRAG ${pct}%` : `SPRINT ${pct}%`;
    } else {
      this.hud.lap.textContent = `LAP ${Math.min(player.lap + 1, sim.laps)}/${sim.laps}`;
    }
    this.hud.place.textContent = `P${place}`;
    this.hud.time.textContent = formatTime(sim.time);
    this.hud.nitro.style.width = `${Math.round(player.nitro * 100)}%`;

    if (sim.manualGear) {
      this.hud.meter.style.display = "";
      const rpm = clamp(player.rpm, 0, 1);
      const tip = player.rpm > 0.93 ? " ▲ NAIK" : player.rpm < 0.34 && player.gear > 1 ? " ▼ TURUN" : "";
      this.hud.gear.textContent = `GIGI ${player.gear}/${GEAR_COUNT}${tip}`;
      this.hud.rpm.style.width = `${Math.round(rpm * 100)}%`;
      this.hud.rpm.style.background = player.rpm > 0.93 ? "#ff4b6e" : player.rpm < 0.34 && player.gear > 1 ? "#7aa2ff" : "#ff9f1c";
    } else if (sim.escape) {
      this.hud.meter.style.display = "";
      this.hud.gear.textContent = sim.bust > 0.72 ? `BUST ${Math.round(sim.bust * 100)}% — JAUHI POLISI!` : `BUST ${Math.round(sim.bust * 100)}%`;
      this.hud.rpm.style.width = `${Math.round(sim.bust * 100)}%`;
      this.hud.rpm.style.background = sim.bust > 0.7 ? "#ff4b6e" : "#2ee6ff";
    } else {
      this.hud.meter.style.display = "none";
    }

    if (player.wrong) this.hud.banner.textContent = "SALAH ARAH";
    else if (sim.phase !== "run") this.hud.banner.textContent = place === 1 ? "FINISH" : `P${place}`;
    else if (performance.now() > this.tipUntil) this.hud.banner.textContent = "";

    if (sim.escape) {
      let nearest = Infinity;
      for (const c of sim.cars) {
        if (!c.police) continue;
        nearest = Math.min(nearest, Math.hypot(c.x - player.x, c.z - player.z));
      }
      this.hud.gap.textContent = Number.isFinite(nearest) ? `POLISI TERDEKAT ${Math.round(nearest)} M` : "";
    } else {
      const rival = sim.cars.find((c) => c.isBoss) ?? sim.cars.find((c) => !c.isPlayer);
      if (rival) {
        const gap = (rival.lap - player.lap) * sim.track.total + (rival.s - player.s);
        const who = rival.isBoss ? "BOS" : rival.police ? "POLISI" : "LAWAN";
        if (Math.abs(gap) < 8) this.hud.gap.textContent = `${who} BERIMBANG`;
        else if (gap > 0) this.hud.gap.textContent = `${who} DI DEPAN ${Math.round(gap)} M`;
        else this.hud.gap.textContent = `${who} DI BELAKANG ${Math.round(-gap)} M`;
      }
    }

    const box = this.hud.standings;
    box.replaceChildren();
    for (const row of sim.standings()) {
      const line = document.createElement("div");
      line.textContent = `${row.place}  ${row.name}`;
      line.className = row.isPlayer ? "text-amber" : row.isBoss ? "text-cyan" : "text-fg";
      box.appendChild(line);
    }
    if (player.nextCp !== this.lastCp) {
      this.lastCp = player.nextCp;
      this.audio.blip(player.nextCp === 1 ? 880 : 640);
    }
    if (player.gear !== this.lastGear) {
      this.lastGear = player.gear;
      this.audio.blip(420 + player.gear * 55);
    }
    this.audio.update(player.speed, input.throttle, player.boost > 0);
  }

  private frame = (now: number): void => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const input = this.paused ? { throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false } : this.readInput();
    if (!this.paused) {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= STEP && steps < 5) {
        this.sim.tick(STEP, input);
        this.acc -= STEP;
        steps += 1;
      }
      if (this.acc > STEP) this.acc = 0;
    }
    const player = this.sim.player;
    telemetry.yaw = player.yaw;
    telemetry.speed = player.speed;
    this.paintHud(input);
    this.view.frame(dt, this.sim, this.reduce);
    const result = this.sim.consumeResult();
    if (result && !this.reported) {
      this.reported = true;
      this.audio.blip(result.place === 1 ? 990 : 220);
      this.onFinish?.(result);
    }
    this.raf = requestAnimationFrame(this.frame);
  };
}
