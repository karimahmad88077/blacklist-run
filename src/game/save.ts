import { CARS, freshMods, type Mods } from "./content";

export type SaveData = {
  version: 1;
  cash: number;
  selected: string;
  owned: string[];
  mods: Record<string, Mods>;
  cleared: string[];
  best: Record<string, number>;
  mute: boolean;
};

const KEY = "blacklist-run-v1";

export function defaultSave(): SaveData {
  return {
    version: 1,
    cash: 0,
    selected: "volt",
    owned: ["volt"],
    mods: { volt: freshMods() },
    cleared: [],
    best: {},
    mute: false,
  };
}

function normalize(raw: Partial<SaveData> | null): SaveData {
  const base = defaultSave();
  if (!raw || raw.version !== 1) return base;
  const owned = Array.isArray(raw.owned) ? raw.owned.filter((id) => CARS.some((c) => c.id === id)) : base.owned;
  if (!owned.includes("volt")) owned.unshift("volt");
  const mods: Record<string, Mods> = {};
  for (const id of owned) {
    const m = raw.mods?.[id];
    mods[id] = {
      engine: clampInt(m?.engine, 0, 3),
      tires: clampInt(m?.tires, 0, 3),
      nitro: clampInt(m?.nitro, 0, 3),
      chassis: clampInt(m?.chassis, 0, 2),
      paint: clampInt(m?.paint, -1, 5),
    };
  }
  const selected = owned.includes(raw.selected ?? "") ? (raw.selected as string) : "volt";
  return {
    version: 1,
    cash: Math.max(0, Math.floor(Number(raw.cash) || 0)),
    selected,
    owned,
    mods,
    cleared: Array.isArray(raw.cleared) ? raw.cleared.filter((x) => typeof x === "string") : [],
    best: raw.best && typeof raw.best === "object" ? { ...raw.best } : {},
    mute: Boolean(raw.mute),
  };
}

function clampInt(n: unknown, min: number, max: number): number {
  const v = Math.floor(Number(n));
  if (!Number.isFinite(v)) return min === -1 ? -1 : min;
  return Math.min(max, Math.max(min, v));
}

export function loadSave(): SaveData {
  try {
    const text = localStorage.getItem(KEY);
    if (!text) return defaultSave();
    return normalize(JSON.parse(text) as Partial<SaveData>);
  } catch {
    return defaultSave();
  }
}

export function writeSave(save: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    /* ignore quota */
  }
}
