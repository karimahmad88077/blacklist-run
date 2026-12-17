import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import {
  Check,
  ChevronLeft,
  Flag,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
  Wrench,
} from "lucide-react";
import {
  BOSSES,
  CARS,
  PARTS,
  carById,
  formatCash,
  formatTime,
  freshMods,
  isBossUnlocked,
  isMissionUnlocked,
  nextUp,
  paintOf,
  purseFor,
  statBars,
  tuned,
  type Boss,
  type Mission,
} from "./content";
import { RaceEngine, type HudNodes } from "./engine";
import { installProbe } from "./probe";
import { defaultSave, loadSave, writeSave, type SaveData } from "./save";
import type { DriveInput, RaceResult } from "./sim";
import { getTrack } from "./track";

type Screen = "home" | "list" | "boss" | "garage" | "race";

type ResultView = RaceResult & {
  reward: number;
  won: boolean;
  first: boolean;
  unlocked: boolean;
  missionName: string;
};

const primary =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-amber px-5 font-display text-xl uppercase tracking-wide text-bg transition-opacity hover:opacity-90 disabled:opacity-40";
const secondary =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-line bg-surface px-4 font-display text-lg uppercase tracking-wide text-fg transition-colors hover:bg-surface-2";
const padBtn =
  "pointer-events-auto flex min-h-14 select-none items-center justify-center rounded-lg border border-line bg-surface font-display text-lg uppercase tracking-wide text-fg touch-none active:bg-amber active:text-bg";

export function GameApp() {
  const [save, setSave] = useState<SaveData>(defaultSave);
  const [ready, setReady] = useState(false);
  const [screen, setScreen] = useState<Screen>("home");
  const [bossId, setBossId] = useState(BOSSES[0]!.id);
  const [race, setRace] = useState<{ boss: Boss; mission: Mission; key: number } | null>(null);
  const [result, setResult] = useState<ResultView | null>(null);
  const [paused, setPaused] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const booted = useRef(false);

  useEffect(() => {
    installProbe();
    const loaded = loadSave();
    setSave(loaded);
    setReady(true);
    if (!booted.current) {
      booted.current = true;
      const up = nextUp(loaded.cleared);
      setResult(null);
      setPaused(false);
      setRace({ boss: up.boss, mission: up.mission, key: Date.now() });
      setScreen("race");
    }
  }, []);

  useEffect(() => {
    if (ready) writeSave(save);
  }, [save, ready]);

  function update(fn: (prev: SaveData) => SaveData): void {
    setSave((prev) => fn(prev));
  }

  function launch(boss: Boss, mission: Mission): void {
    setResult(null);
    setPaused(false);
    setRace({ boss, mission, key: Date.now() });
    setScreen("race");
  }

  const next = nextUp(save.cleared);
  const boss = BOSSES.find((b) => b.id === bossId) ?? BOSSES[0]!;

  if (!ready) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-bg px-6 text-fg">
        <p className="font-display text-5xl tracking-wide">
          BLACKLIST <span className="text-amber">RUN</span>
        </p>
      </main>
    );
  }

  if (screen === "race" && race) {
    return (
      <RaceScreen
        key={race.key}
        save={save}
        boss={race.boss}
        mission={race.mission}
        paused={paused}
        setPaused={setPaused}
        result={result}
        onToggleMute={() => update((s) => ({ ...s, mute: !s.mute }))}
        onFinish={(res) => {
          const reward = purseFor(res.place, race.mission.purse);
          const won = res.place === 1;
          const first = won && !save.cleared.includes(race.mission.id);
          const idx = BOSSES.findIndex((b) => b.id === race.boss.id);
          update((s) => {
            const cleared = first ? [...s.cleared, race.mission.id] : s.cleared;
            const prevBest = s.best[race.mission.id];
            const best =
              won && (prevBest === undefined || res.time < prevBest)
                ? { ...s.best, [race.mission.id]: res.time }
                : s.best;
            return { ...s, cash: s.cash + reward, cleared, best };
          });
          setResult({
            ...res,
            reward,
            won,
            first,
            unlocked: first && race.mission.boss && idx >= 0 && idx < BOSSES.length - 1,
            missionName: race.mission.name,
          });
          setPaused(false);
        }}
        onExit={() => {
          setScreen("home");
          setPaused(false);
          setResult(null);
        }}
        onGarage={() => {
          setScreen("garage");
          setPaused(false);
          setResult(null);
        }}
        onRetry={() => launch(race.boss, race.mission)}
        onNext={() => {
          const up = nextUp(save.cleared);
          launch(up.boss, up.mission);
        }}
      />
    );
  }

  return (
    <main className="min-h-dvh bg-bg text-fg">
      {screen === "home" ? (
        <Home
          save={save}
          nextBoss={next.boss}
          nextMission={next.mission}
          onStart={() => launch(next.boss, next.mission)}
          onList={() => setScreen("list")}
          onGarage={() => setScreen("garage")}
          onMute={() => update((s) => ({ ...s, mute: !s.mute }))}
        />
      ) : null}
      {screen === "list" ? (
        <Blacklist
          save={save}
          onBack={() => setScreen("home")}
          onOpen={(id) => {
            setBossId(id);
            setScreen("boss");
          }}
        />
      ) : null}
      {screen === "boss" ? (
        <BossBoard
          save={save}
          boss={boss}
          onBack={() => setScreen("list")}
          onRace={(mission) => launch(boss, mission)}
        />
      ) : null}
      {screen === "garage" ? (
        <Garage
          save={save}
          confirmReset={confirmReset}
          onBack={() => setScreen("home")}
          onSelect={(id) => update((s) => ({ ...s, selected: id }))}
          onBuy={(id) =>
            update((s) => {
              const car = carById(id);
              if (s.owned.includes(id)) return { ...s, selected: id };
              if (s.cash < car.price) return s;
              return {
                ...s,
                cash: s.cash - car.price,
                owned: [...s.owned, id],
                selected: id,
                mods: { ...s.mods, [id]: s.mods[id] ?? freshMods() },
              };
            })
          }
          onPart={(carId, partId) =>
            update((s) => {
              if (!s.owned.includes(carId)) return s;
              const part = PARTS.find((p) => p.id === partId);
              if (!part) return s;
              const mods = s.mods[carId] ?? freshMods();
              const level = mods[part.id];
              if (level >= part.max) return s;
              const price = part.prices[level];
              if (price === undefined || s.cash < price) return s;
              return {
                ...s,
                cash: s.cash - price,
                mods: { ...s.mods, [carId]: { ...mods, [part.id]: level + 1 } },
              };
            })
          }
          onPaint={(carId, paint) =>
            update((s) => {
              if (!s.owned.includes(carId)) return s;
              const mods = s.mods[carId] ?? freshMods();
              return { ...s, mods: { ...s.mods, [carId]: { ...mods, paint } } };
            })
          }
          onAskReset={() => setConfirmReset(true)}
          onCancelReset={() => setConfirmReset(false)}
          onReset={() => {
            setSave(defaultSave());
            setConfirmReset(false);
          }}
        />
      ) : null}
    </main>
  );
}

function Cash({ cash, mute, onMute }: { cash: number; mute: boolean; onMute: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <p className="font-display text-lg tabular text-amber">{formatCash(cash)} KR</p>
      <button type="button" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-line" onClick={onMute} aria-label={mute ? "Nyalakan suara" : "Matikan suara"}>
        {mute ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
      </button>
    </div>
  );
}

function Home({
  save,
  nextBoss,
  nextMission,
  onStart,
  onList,
  onGarage,
  onMute,
}: {
  save: SaveData;
  nextBoss: Boss;
  nextMission: Mission;
  onStart: () => void;
  onList: () => void;
  onGarage: () => void;
  onMute: () => void;
}) {
  const car = carById(save.selected);
  const track = getTrack(nextBoss.trackId);
  return (
    <div className="mx-auto grid min-h-dvh max-w-6xl lg:grid-cols-2">
      <section className="flex flex-col gap-5 px-5 py-6">
        <header className="flex items-center justify-between gap-3">
          <p className="font-display text-sm tracking-widest text-amber">STREET LEAGUE</p>
          <Cash cash={save.cash} mute={save.mute} onMute={onMute} />
        </header>
        <div>
          <h1 className="font-display text-6xl leading-none sm:text-7xl">
            BLACKLIST
            <span className="block text-amber">RUN</span>
          </h1>
          <p className="mt-3 max-w-md text-base leading-relaxed text-muted">
            Naik daftar hitam. Kalahkan bos tiap distrik, selesaikan misinya, lalu belanjakan kredit di garasi.
          </p>
        </div>
        <article className="rounded-xl border border-line bg-surface p-4">
          <p className="text-xs tracking-widest text-cyan">{nextBoss.title}</p>
          <h2 className="mt-1 font-display text-3xl leading-none">{nextMission.name}</h2>
          <p className="mt-2 text-sm text-muted">
            {nextBoss.name} · {track.district}
          </p>
          <p className="mt-1 text-sm text-muted">
            Mobil: <span className="text-fg">{nextBoss.carName}</span>
          </p>
          <p className="mt-2 text-sm leading-relaxed">{nextMission.blurb}</p>
          <p className="mt-3 font-display text-amber">{formatCash(nextMission.purse)} KR jika posisi 1</p>
        </article>
        <button type="button" className={primary} onClick={onStart}>
          <Play className="size-5" />
          Start
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={secondary} onClick={onList}>
            <Flag className="size-5" />
            Daftar Hitam
          </button>
          <button type="button" className={secondary} onClick={onGarage}>
            <Wrench className="size-5" />
            Garasi
          </button>
        </div>
        <p className="text-sm leading-relaxed text-muted">
          Mobil aktif: {car.name}. Keyboard: W gas, S rem, A kiri, D kanan, Spasi nitro, Shift drift, R reset. HP: tombol di layar. Gamepad: stik belok, RT gas.
        </p>
      </section>
      <aside className="hidden flex-col justify-between gap-4 border-l border-line px-8 py-6 lg:flex">
        <p className="font-display text-sm tracking-widest text-muted">BLACKLIST</p>
        <ol className="flex max-h-[calc(100dvh-13rem)] flex-col gap-2 overflow-y-auto pr-1">
          {BOSSES.map((item) => {
            const open = isBossUnlocked(save.cleared, item);
            const done = item.missions.every((m) => save.cleared.includes(m.id));
            const hot = item.id === nextBoss.id;
            return (
              <li key={item.id} className={`flex items-center gap-4 border-b border-line py-2 ${hot ? "text-fg" : "text-muted"}`}>
                <span className="w-10 font-display text-2xl text-amber">{String(item.rank).padStart(2, "0")}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-xl leading-none">{item.name}</span>
                  <span className="block truncate text-xs">
                    {item.title} · {item.carName}
                  </span>
                </span>
                {done ? <Check className="size-5 shrink-0 text-amber" /> : open ? null : <Lock className="size-5 shrink-0" />}
              </li>
            );
          })}
        </ol>
        <p className="max-w-sm text-sm text-muted">{nextBoss.quote}</p>
      </aside>
    </div>
  );
}

function Blacklist({
  save,
  onBack,
  onOpen,
}: {
  save: SaveData;
  onBack: () => void;
  onOpen: (id: string) => void;
}) {
  return (
    <section className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-4 px-5 py-6">
      <button type="button" className="inline-flex min-h-11 items-center gap-1 self-start text-muted" onClick={onBack}>
        <ChevronLeft className="size-5" /> Kembali
      </button>
      <h1 className="font-display text-5xl leading-none">Daftar Hitam</h1>
      <p className="text-sm text-muted">{BOSSES.length} bos. Tiga misi tiap distrik. Duel bos membuka peringkat di atasnya.</p>
      <ul className="flex flex-col gap-3">
        {BOSSES.map((item) => {
          const open = isBossUnlocked(save.cleared, item);
          const done = item.missions.filter((m) => save.cleared.includes(m.id)).length;
          return (
            <li key={item.id}>
              <button
                type="button"
                disabled={!open}
                onClick={() => onOpen(item.id)}
                className="flex w-full items-center gap-4 rounded-xl border border-line bg-surface p-4 text-left disabled:opacity-50"
              >
                <span className="font-display text-3xl text-amber">{String(item.rank).padStart(2, "0")}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-2xl leading-none">{item.name}</span>
                  <span className="mt-1 block truncate text-sm text-muted">
                    {item.title} · {item.carName}
                  </span>
                  <span className="block text-xs text-muted">
                    {getTrack(item.trackId).name} · {done}/3 misi
                  </span>
                </span>
                {open ? <ChevronLeft className="size-5 shrink-0 rotate-180" /> : <Lock className="size-5 shrink-0 text-muted" />}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function BossBoard({
  save,
  boss,
  onBack,
  onRace,
}: {
  save: SaveData;
  boss: Boss;
  onBack: () => void;
  onRace: (mission: Mission) => void;
}) {
  const track = getTrack(boss.trackId);
  return (
    <section className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-4 px-5 py-6">
      <button type="button" className="inline-flex min-h-11 items-center gap-1 self-start text-muted" onClick={onBack}>
        <ChevronLeft className="size-5" /> Daftar
      </button>
      <p className="text-xs tracking-widest text-cyan">{boss.title}</p>
      <h1 className="font-display text-5xl leading-none">{boss.name}</h1>
      <p className="text-sm text-muted">
        {track.name} · {track.district}
      </p>
      <p className="max-w-lg text-base">{boss.quote}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-surface px-4 py-3">
        <span className="size-3 rounded-full border border-line" style={{ background: boss.color }} />
        <span className="text-xs tracking-widest text-muted">MOBIL BOS</span>
        <span className="font-display text-xl leading-none">{boss.carName}</span>
      </div>
      <ul className="flex flex-col gap-3">
        {boss.missions.map((mission, index) => {
          const open = isMissionUnlocked(save.cleared, boss, index);
          const done = save.cleared.includes(mission.id);
          const best = save.best[mission.id];
          return (
            <li key={mission.id} className="rounded-xl border border-line bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs tracking-widest text-muted">{mission.boss ? "BOS" : `MISI ${index + 1}`}</p>
                  <h2 className="font-display text-2xl leading-none">{mission.name}</h2>
                </div>
                {done ? <Check className="size-5 text-amber" /> : null}
              </div>
              <p className="mt-2 text-sm leading-relaxed text-muted">{mission.blurb}</p>
              <p className="mt-2 text-sm">
                {mission.laps} lap · hadiah {formatCash(mission.purse)} KR
                {best !== undefined ? ` · rekor ${formatTime(best)}` : ""}
              </p>
              <button type="button" className={`${primary} mt-3 w-full`} disabled={!open} onClick={() => onRace(mission)}>
                {open ? "Mulai Misi" : "Terkunci"}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Garage({
  save,
  confirmReset,
  onBack,
  onSelect,
  onBuy,
  onPart,
  onPaint,
  onAskReset,
  onCancelReset,
  onReset,
}: {
  save: SaveData;
  confirmReset: boolean;
  onBack: () => void;
  onSelect: (id: string) => void;
  onBuy: (id: string) => void;
  onPart: (carId: string, partId: (typeof PARTS)[number]["id"]) => void;
  onPaint: (carId: string, paint: number) => void;
  onAskReset: () => void;
  onCancelReset: () => void;
  onReset: () => void;
}) {
  const [viewId, setViewId] = useState(save.selected);
  const car = carById(viewId);
  const mods = save.mods[viewId] ?? freshMods();
  const stats = tuned(car, mods);
  const owned = save.owned.includes(car.id);
  return (
    <section className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-5 px-5 py-6">
      <header className="flex items-center justify-between gap-3">
        <button type="button" className="inline-flex min-h-11 items-center gap-1 text-muted" onClick={onBack}>
          <ChevronLeft className="size-5" /> Kembali
        </button>
        <p className="font-display text-lg tabular text-amber">{formatCash(save.cash)} KR</p>
      </header>
      <h1 className="font-display text-5xl leading-none">Garasi</h1>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {CARS.map((item) => {
          const have = save.owned.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setViewId(item.id)}
              className={`w-36 shrink-0 rounded-xl border p-3 text-left ${viewId === item.id ? "border-amber bg-surface" : "border-line bg-surface"}`}
            >
              <span className="block h-2 rounded-full" style={{ background: item.color }} />
              <span className="mt-2 block font-display text-xl leading-none">{item.name}</span>
              <span className="mt-1 block text-xs text-muted">
                {have ? (item.id === save.selected ? "Dipakai" : "Dimiliki") : `${formatCash(item.price)} KR`}
              </span>
            </button>
          );
        })}
      </div>
      <article className="rounded-xl border border-line bg-surface p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl leading-none">{car.name}</h2>
            <p className="mt-2 text-sm text-muted">{car.blurb}</p>
          </div>
          <span className="size-8 rounded-full border border-line" style={{ background: paintOf(car, mods) }} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3">
          {statBars(stats).map((bar) => (
            <div key={bar.label}>
              <dt className="text-xs tracking-wide text-muted">{bar.label}</dt>
              <dd className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                <span className="block h-full rounded-full bg-amber" style={{ width: `${Math.min(100, Math.round(bar.value * 100))}%` }} />
              </dd>
            </div>
          ))}
        </dl>
        {owned ? (
          save.selected === car.id ? (
            <p className="mt-4 text-sm text-cyan">Mobil ini yang dipakai di lintasan.</p>
          ) : (
            <button type="button" className={`${primary} mt-4 w-full`} onClick={() => onSelect(car.id)}>
              Pakai
            </button>
          )
        ) : (
          <button type="button" className={`${primary} mt-4 w-full`} disabled={save.cash < car.price} onClick={() => onBuy(car.id)}>
            Beli {formatCash(car.price)} KR
          </button>
        )}
      </article>
      <div>
        <h2 className="font-display text-2xl">Cat</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" aria-label="Warna pabrik" onClick={() => onPaint(car.id, -1)} className={`size-11 rounded-full border ${mods.paint < 0 ? "border-amber" : "border-line"}`} style={{ background: car.color }} />
          {["#e7e2d6", "#2ee6ff", "#ff9f1c", "#ff4b6e", "#7aa2ff", "#c6f54e"].map((color, index) => (
            <button
              key={color}
              type="button"
              aria-label={`Cat ${index + 1}`}
              disabled={!owned}
              onClick={() => onPaint(car.id, index)}
              className={`size-11 rounded-full border ${mods.paint === index ? "border-amber" : "border-line"} disabled:opacity-40`}
              style={{ background: color }}
            />
          ))}
        </div>
      </div>
      <div>
        <h2 className="font-display text-2xl">Sparepart</h2>
        <ul className="mt-2 flex flex-col gap-2">
          {PARTS.map((part) => {
            const level = mods[part.id];
            const price = part.prices[level];
            const maxed = level >= part.max;
            return (
              <li key={part.id} className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
                <div className="flex-1">
                  <p className="font-display text-xl leading-none">{part.name}</p>
                  <p className="mt-1 text-sm text-muted">{part.blurb}</p>
                  <p className="mt-2 flex gap-1" aria-label={`Level ${level} dari ${part.max}`}>
                    {Array.from({ length: part.max }, (_, i) => (
                      <span key={i} className={`h-1.5 w-6 rounded-full ${i < level ? "bg-amber" : "bg-line"}`} />
                    ))}
                  </p>
                </div>
                <button type="button" className={secondary} disabled={!owned || maxed || price === undefined || save.cash < price} onClick={() => onPart(car.id, part.id)}>
                  {maxed ? "Maks" : `${formatCash(price ?? 0)} KR`}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {confirmReset ? (
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-sm">Hapus kredit, mobil, dan progres misi di perangkat ini?</p>
          <div className="mt-3 flex gap-2">
            <button type="button" className={primary} onClick={onReset}>
              Hapus
            </button>
            <button type="button" className={secondary} onClick={onCancelReset}>
              Batal
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="inline-flex min-h-11 items-center gap-2 self-start text-sm text-muted" onClick={onAskReset}>
          <RotateCcw className="size-4" /> Reset progres
        </button>
      )}
    </section>
  );
}

function RaceScreen({
  save,
  boss,
  mission,
  paused,
  setPaused,
  result,
  onToggleMute,
  onFinish,
  onExit,
  onGarage,
  onRetry,
  onNext,
}: {
  save: SaveData;
  boss: Boss;
  mission: Mission;
  paused: boolean;
  setPaused: (value: boolean | ((prev: boolean) => boolean)) => void;
  result: ResultView | null;
  onToggleMute: () => void;
  onFinish: (result: RaceResult) => void;
  onExit: () => void;
  onGarage: () => void;
  onRetry: () => void;
  onNext: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<HTMLCanvasElement>(null);
  const speedRef = useRef<HTMLDivElement>(null);
  const lapRef = useRef<HTMLDivElement>(null);
  const placeRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLDivElement>(null);
  const nitroRef = useRef<HTMLDivElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  const gapRef = useRef<HTMLDivElement>(null);
  const standingsRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<RaceEngine | null>(null);
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;
  const touch = useRef<DriveInput>({ throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false });
  const flags = useRef({ l: false, r: false, g: false, b: false, n: false, d: false });

  function syncTouch(): void {
    const f = flags.current;
    touch.current = {
      steer: (f.l ? 1 : 0) + (f.r ? -1 : 0),
      throttle: f.g ? 1 : 0,
      brake: f.b ? 1 : 0,
      nitro: f.n,
      handbrake: f.d,
    };
  }

  function bind(flag: keyof typeof flags.current) {
    return {
      onContextMenu: (e: MouseEvent) => e.preventDefault(),
      onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        flags.current[flag] = true;
        syncTouch();
        engineRef.current?.unlockAudio();
      },
      onPointerUp: () => {
        flags.current[flag] = false;
        syncTouch();
      },
      onPointerCancel: () => {
        flags.current[flag] = false;
        syncTouch();
      },
    };
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    const map = mapRef.current;
    const hud: HudNodes = {
      speed: speedRef.current!,
      lap: lapRef.current!,
      place: placeRef.current!,
      time: timeRef.current!,
      nitro: nitroRef.current!,
      banner: bannerRef.current!,
      gap: gapRef.current!,
      standings: standingsRef.current!,
    };
    if (!canvas || !map || !hud.speed) return;
    const car = carById(save.selected);
    const mods = save.mods[save.selected] ?? freshMods();
    let engine: RaceEngine;
    try {
      engine = new RaceEngine(canvas, map, hud, () => touch.current, mission, boss, tuned(car, mods), save.mute);
    } catch (err) {
      bannerRef.current!.textContent = err instanceof Error ? err.message : "Grafis 3D gagal dimuat.";
      return;
    }
    engine.onFinish = (res) => finishRef.current(res);
    engine.onTogglePause = () => setPaused((prev) => !prev);
    engineRef.current = engine;
    const unlock = () => engine.unlockAudio();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      engine.destroy();
      engineRef.current = null;
    };
    // Save is read once at mount; mute and pause are pushed separately.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boss, mission]);

  useEffect(() => {
    engineRef.current?.setPaused(paused || result !== null);
  }, [paused, result]);

  useEffect(() => {
    engineRef.current?.setMuted(save.mute);
  }, [save.mute]);

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-bg text-fg touch-none">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      <div className="vignette pointer-events-none absolute inset-0" />
      <div className="pointer-events-none absolute inset-0 z-10 flex flex-col">
        <div className="flex items-start justify-between gap-3 p-3">
          <div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="pointer-events-auto inline-flex min-h-11 items-center gap-1 rounded-lg border border-line bg-bg/80 px-3 text-sm" onClick={() => setPaused(true)}>
                <Pause className="size-4" /> Jeda
              </button>
              <button type="button" className="pointer-events-auto inline-flex min-h-11 items-center rounded-lg border border-line bg-bg/80 px-3 text-sm" onClick={() => engineRef.current?.respawn()}>
                Reset
              </button>
              <button type="button" className="pointer-events-auto inline-flex min-h-11 items-center rounded-lg border border-line bg-bg/80 px-3 text-sm" onClick={onExit}>
                Menu
              </button>
            </div>
          </div>
          <div className="text-center">
            <div ref={placeRef} className="font-display text-3xl leading-none text-amber">
              P1
            </div>
            <div ref={lapRef} className="mt-1 text-sm">
              LAP 1
            </div>
            <div ref={timeRef} className="text-xs tabular text-muted">
              0:00.00
            </div>
          </div>
          <canvas ref={mapRef} width={180} height={180} className="h-16 w-16 rounded-lg border border-line md:h-36 md:w-36" />
        </div>
        <div ref={bannerRef} className="px-4 text-center font-display text-2xl tracking-wide text-amber" />
        <div className="mt-auto px-3 pb-40 md:pb-5">
          <div className="w-full max-w-xs rounded-lg bg-bg/75 px-3 py-2 md:max-w-sm">
            <div ref={speedRef} className="font-display text-6xl leading-none tabular md:text-7xl">
              0
            </div>
            <p className="-mt-1 text-xs tracking-widest text-amber">KM/J</p>
            <div className="mt-2 w-full">
              <div className="mb-1 flex items-center justify-between gap-3 text-xs tracking-widest text-muted">
                <span className="shrink-0">NITRO</span>
                <span ref={gapRef} className="truncate text-right"> </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-line">
                <div ref={nitroRef} className="h-full w-0 bg-cyan" />
              </div>
              <div ref={standingsRef} className="mt-2 hidden flex-col gap-0.5 font-display text-sm md:flex" />
            </div>
          </div>
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-0 z-20 grid grid-cols-4 gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
        <button type="button" className={padBtn} {...bind("l")}>
          Kiri
        </button>
        <button type="button" className={padBtn} {...bind("r")}>
          Kanan
        </button>
        <button type="button" className={padBtn} {...bind("b")}>
          Rem
        </button>
        <button type="button" className={padBtn} {...bind("g")}>
          Gas
        </button>
        <button type="button" className={`${padBtn} col-span-2`} {...bind("d")}>
          Drift
        </button>
        <button type="button" className={`${padBtn} col-span-2 border-cyan text-cyan`} {...bind("n")}>
          Nitro
        </button>
      </div>
      {paused && !result ? (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-bg/80 p-5">
          <div className="w-full max-w-sm rounded-xl border border-line bg-surface p-5">
            <h2 className="font-display text-4xl">Jeda</h2>
            <p className="mt-1 text-sm text-muted">
              {boss.name} · {boss.carName}
            </p>
            <p className="mt-2 text-sm text-muted">A belok kiri. D belok kanan. Spasi nitro.</p>
            <div className="mt-4 flex flex-col gap-2">
              <button type="button" className={primary} onClick={() => setPaused(false)}>
                Lanjut
              </button>
              <button type="button" className={secondary} onClick={onToggleMute}>
                {save.mute ? "Suara mati" : "Suara nyala"}
              </button>
              <button type="button" className={secondary} onClick={onExit}>
                Keluar
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {result ? (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-bg/80 p-5">
          <div className="w-full max-w-sm rounded-xl border border-line bg-surface p-5">
            <p className="text-xs tracking-widest text-cyan">{result.missionName}</p>
            <h2 className="mt-1 font-display text-6xl leading-none text-amber">P{result.place}</h2>
            <p className="mt-2 text-sm text-muted">
              dari {result.total} · {formatTime(result.time)}
            </p>
            <p className="mt-3 font-display text-2xl">+{formatCash(result.reward)} KR</p>
            <p className="mt-2 text-sm leading-relaxed">
              {result.unlocked
                ? "Bos jatuh. Distrik berikutnya terbuka."
                : result.first
                  ? "Misi selesai."
                  : result.won
                    ? "Menang lagi. Kredit masuk."
                    : "Posisi 1 yang membuka misi berikut."}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {result.won ? (
                <button type="button" className={primary} onClick={onNext}>
                  <Trophy className="size-5" /> Lanjut
                </button>
              ) : (
                <button type="button" className={primary} onClick={onRetry}>
                  Ulangi
                </button>
              )}
              <button type="button" className={secondary} onClick={onGarage}>
                <Wrench className="size-5" /> Garasi
              </button>
              <button type="button" className={secondary} onClick={onExit}>
                Menu
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
