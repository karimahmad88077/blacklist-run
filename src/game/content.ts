import type { Theme, TrackDef, V2 } from "./track";

export type Mods = {
  engine: number;
  tires: number;
  nitro: number;
  chassis: number;
  paint: number;
};

export type CarDef = {
  id: string;
  name: string;
  price: number;
  blurb: string;
  accel: number;
  maxSpeed: number;
  grip: number;
  turn: number;
  nitro: number;
  color: string;
};

export type PartDef = {
  id: keyof Pick<Mods, "engine" | "tires" | "nitro" | "chassis">;
  name: string;
  blurb: string;
  max: number;
  prices: number[];
};

export type Mission = {
  id: string;
  name: string;
  blurb: string;
  laps: number;
  rivals: number;
  boss: boolean;
  purse: number;
  skill: number;
};

export type Boss = {
  id: string;
  name: string;
  title: string;
  quote: string;
  trackId: string;
  color: string;
  car: {
    accel: number;
    maxSpeed: number;
    grip: number;
    turn: number;
    nitro: number;
  };
  missions: Mission[];
};

export type Tuned = {
  accel: number;
  maxSpeed: number;
  grip: number;
  turn: number;
  nitroPower: number;
  kit: number;
  color: string;
  name: string;
};

const night = (
  glow: string,
  neon: string,
  skyline: Theme["skyline"],
  signs: string[],
): Theme => ({
  fog: "#d7c4a4",
  skyTop: "#2f5f9a",
  skyHorizon: "#f2c48a",
  glow,
  neon,
  building: "#cbbba4",
  skyline,
  signs,
});

function pts(pairs: number[]): V2[] {
  const out: V2[] = [];
  for (let i = 0; i < pairs.length; i += 2) out.push({ x: pairs[i]!, z: pairs[i + 1]! });
  return out;
}

export const TRACK_DEFS: TrackDef[] = [
  {
    id: "harbor",
    name: "Pelabuhan Hitam",
    district: "Dermaga kota",
    width: 16,
    checkpoints: 8,
    theme: night("#ff9f1c", "#2ee6ff", "mid", ["BLACKLIST", "DOCK HEAT", "NO RULES", "HARBOR"]),
    points: pts([
      0, -200, 140, -180, 230, -80, 210, 40, 90, 120, -20, 170, -140, 150, -230, 40, -210, -80, -90, -180,
    ]),
  },
  {
    id: "neon",
    name: "Distrik Neon",
    district: "Pusat kota",
    width: 14,
    checkpoints: 8,
    theme: night("#ff4d9a", "#2ee6ff", "tall", ["NEON", "MIDNIGHT", "SABLE", "WANTED"]),
    points: pts([
      0, -110, 90, -90, 130, -20, 80, 40, 10, 20, -20, 70, -90, 100, -140, 30, -120, -40, -50, -100,
    ]),
  },
  {
    id: "spine",
    name: "Tulang Baja",
    district: "Kawasan industri",
    width: 17,
    checkpoints: 10,
    theme: night("#ff9f1c", "#d7d2c6", "low", ["STEEL", "BARON", "SHIFT", "OVERTIME"]),
    points: pts([
      -240, -60, -80, -80, 100, -70, 240, -40, 300, 20, 220, 70, 40, 80, -120, 60, -260, 40, -320, -10,
    ]),
  },
  {
    id: "ridge",
    name: "Sirkuit Bukit",
    district: "Jalur punggungan",
    width: 15,
    checkpoints: 8,
    theme: night("#b6ff4a", "#f3efe6", "low", ["RIDGE", "APEX", "JADE", "HOLD THE LINE"]),
    points: pts([
      0, -170, 150, -140, 200, -20, 160, 80, 60, 140, -40, 120, -140, 150, -200, 40, -170, -80, -80, -160,
    ]),
  },
  {
    id: "throne",
    name: "Singgasana",
    district: "Sirkuit raja",
    width: 18,
    checkpoints: 10,
    theme: night("#ff9f1c", "#f3efe6", "tall", ["KING", "THE LIST", "NO CROWN", "FINAL"]),
    points: pts([
      0, -250, 170, -210, 270, -80, 230, 40, 90, 90, 30, 20, -40, 90, -30, 180, -160, 220, -270, 80, -250,
      -60, -140, -190,
    ]),
  },
];

export const PAINTS = ["#e7e2d6", "#2ee6ff", "#ff9f1c", "#ff4b6e", "#7aa2ff", "#c6f54e"];

export const CARS: CarDef[] = [
  {
    id: "volt",
    name: "Volt RS",
    price: 0,
    blurb: "Kupe seimbang. Modal pertama naik daftar.",
    accel: 17,
    maxSpeed: 58,
    grip: 5.6,
    turn: 1.9,
    nitro: 1,
    color: "#e7e2d6",
  },
  {
    id: "nightline",
    name: "Nightline GT",
    price: 8500,
    blurb: "Cengkeram tinggi, nyaman di tikungan neon.",
    accel: 18.5,
    maxSpeed: 64,
    grip: 6.6,
    turn: 2.02,
    nitro: 1.12,
    color: "#2ee6ff",
  },
  {
    id: "apex",
    name: "Apex V12",
    price: 18000,
    blurb: "Lurus yang ganas. Minta ban kalau mau belok.",
    accel: 21,
    maxSpeed: 72,
    grip: 5.15,
    turn: 1.72,
    nitro: 1.28,
    color: "#ff4b6e",
  },
  {
    id: "phantom",
    name: "Phantom X",
    price: 34000,
    blurb: "Puncak garasi. Untuk raja daftar hitam.",
    accel: 22.5,
    maxSpeed: 78,
    grip: 6.7,
    turn: 2.08,
    nitro: 1.4,
    color: "#ff9f1c",
  },
];

export const PARTS: PartDef[] = [
  { id: "engine", name: "Mesin", blurb: "Akselerasi dan top speed", max: 3, prices: [1800, 4200, 9000] },
  { id: "tires", name: "Ban", blurb: "Cengkeraman dan belokan", max: 3, prices: [1400, 3200, 7000] },
  { id: "nitro", name: "Nitro", blurb: "Dorongan dan isi tangki", max: 3, prices: [1200, 2800, 6400] },
  { id: "chassis", name: "Sasis", blurb: "Stabil, aero, sayap", max: 2, prices: [2200, 5600] },
];

function missions(
  prefix: string,
  names: [string, string, string],
  blurbs: [string, string, string],
  purses: [number, number, number],
  skills: [number, number, number],
  bossName: string,
): Mission[] {
  return [
    {
      id: `${prefix}-1`,
      name: names[0],
      blurb: blurbs[0],
      laps: 1,
      rivals: 3,
      boss: false,
      purse: purses[0],
      skill: skills[0],
    },
    {
      id: `${prefix}-2`,
      name: names[1],
      blurb: blurbs[1],
      laps: 2,
      rivals: 4,
      boss: false,
      purse: purses[1],
      skill: skills[1],
    },
    {
      id: `${prefix}-b`,
      name: `Duel ${bossName}`,
      blurb: blurbs[2],
      laps: 2,
      rivals: 1,
      boss: true,
      purse: purses[2],
      skill: skills[2],
    },
  ];
}

export const BOSSES: Boss[] = [
  {
    id: "razor",
    name: "Razor Voss",
    title: "Peringkat 05",
    quote: "Dermaga ini tidak memaafkan yang ragu.",
    trackId: "harbor",
    color: "#ff4b6e",
    car: { accel: 16.5, maxSpeed: 57, grip: 5.4, turn: 1.82, nitro: 1 },
    missions: missions(
      "razor",
      ["Kiriman Tengah Malam", "Sapu Dermaga", "Duel Razor Voss"],
      [
        "Satu lap. Finis di posisi pertama.",
        "Dua lap melawan kru pelabuhan.",
        "Kalahkan Razor Voss langsung. Hanya posisi 1 yang membuka peringkat berikutnya.",
      ],
      [1500, 2800, 5000],
      [0.74, 0.82, 0.9],
      "Razor Voss",
    ),
  },
  {
    id: "sable",
    name: "Sable Quinn",
    title: "Peringkat 04",
    quote: "Di neon, yang lambat jadi hiasan.",
    trackId: "neon",
    color: "#2ee6ff",
    car: { accel: 18, maxSpeed: 63, grip: 6.3, turn: 1.98, nitro: 1.15 },
    missions: missions(
      "sable",
      ["Lampu Merah", "Arus Neon", "Duel Sable Quinn"],
      [
        "Potong arus kota. Posisi 1.",
        "Dua lap di antara papan iklan.",
        "Sable tidak melebar. Kalahkan dia bersih.",
      ],
      [2200, 4000, 7000],
      [0.8, 0.86, 0.94],
      "Sable Quinn",
    ),
  },
  {
    id: "baron",
    name: "Baron Holt",
    title: "Peringkat 03",
    quote: "Lurusan milik yang berani injak.",
    trackId: "spine",
    color: "#ff9f1c",
    car: { accel: 20, maxSpeed: 70, grip: 5.3, turn: 1.7, nitro: 1.22 },
    missions: missions(
      "baron",
      ["Shift Malam", "Tulang Baja", "Duel Baron Holt"],
      [
        "Pabrik tidur. Kamu tidak.",
        "Dua lap, lurusan panjang. Jaga nitro.",
        "Baron hidup di gigi tinggi. Rebut garis finis.",
      ],
      [3000, 5200, 9000],
      [0.84, 0.9, 0.98],
      "Baron Holt",
    ),
  },
  {
    id: "jade",
    name: "Jade Okonkwo",
    title: "Peringkat 02",
    quote: "Tikungan yang jujur menghukum yang serakah.",
    trackId: "ridge",
    color: "#c6f54e",
    car: { accel: 19, maxSpeed: 66, grip: 6.8, turn: 2.05, nitro: 1.18 },
    missions: missions(
      "jade",
      ["Jalur Punggung", "Apex Bersih", "Duel Jade Okonkwo"],
      [
        "Satu lap teknis. Jangan telat ngerem.",
        "Dua lap. Garis rapat, bukan nabrak tembok.",
        "Jade membaca tiap apex. Balas dengan posisi 1.",
      ],
      [4000, 6800, 11000],
      [0.88, 0.94, 1.02],
      "Jade Okonkwo",
    ),
  },
  {
    id: "king",
    name: "King Morr",
    title: "Peringkat 01",
    quote: "Daftar ini cuma punya satu nama di puncak.",
    trackId: "throne",
    color: "#f3efe6",
    car: { accel: 22, maxSpeed: 76, grip: 6.5, turn: 2.0, nitro: 1.36 },
    missions: missions(
      "king",
      ["Pengawal Raja", "Menuju Takhta", "Duel King Morr"],
      [
        "Kru terakhir sebelum raja.",
        "Dua lap sirkuit besar. Kelola nitro.",
        "Singgasana. Kalahkan King Morr.",
      ],
      [5500, 9000, 16000],
      [0.92, 0.98, 1.06],
      "King Morr",
    ),
  },
];

export function freshMods(): Mods {
  return { engine: 0, tires: 0, nitro: 0, chassis: 0, paint: -1 };
}

export function carById(id: string): CarDef {
  return CARS.find((c) => c.id === id) ?? CARS[0]!;
}

export function bossById(id: string): Boss {
  return BOSSES.find((b) => b.id === id) ?? BOSSES[0]!;
}

export function paintOf(car: CarDef, mods: Mods): string {
  if (mods.paint < 0) return car.color;
  return PAINTS[mods.paint % PAINTS.length] ?? car.color;
}

export function tuned(car: CarDef, mods: Mods): Tuned {
  const e = mods.engine;
  const t = mods.tires;
  const n = mods.nitro;
  const c = mods.chassis;
  return {
    accel: car.accel * (1 + e * 0.11),
    maxSpeed: car.maxSpeed * (1 + e * 0.06) * (1 + c * 0.025),
    grip: car.grip * (1 + t * 0.16),
    turn: car.turn * (1 + t * 0.07) * (1 + c * 0.05),
    nitroPower: car.nitro * (1 + n * 0.25),
    kit: c,
    color: paintOf(car, mods),
    name: car.name,
  };
}

export function isBossUnlocked(cleared: string[], boss: Boss): boolean {
  const idx = BOSSES.findIndex((b) => b.id === boss.id);
  if (idx <= 0) return true;
  const prev = BOSSES[idx - 1]!;
  const duel = prev.missions[prev.missions.length - 1]!;
  return cleared.includes(duel.id);
}

export function isMissionUnlocked(cleared: string[], boss: Boss, index: number): boolean {
  if (!isBossUnlocked(cleared, boss)) return false;
  if (index <= 0) return true;
  return cleared.includes(boss.missions[index - 1]!.id);
}

export function nextUp(cleared: string[]): { boss: Boss; mission: Mission } {
  for (const boss of BOSSES) {
    if (!isBossUnlocked(cleared, boss)) break;
    for (const mission of boss.missions) {
      if (!cleared.includes(mission.id)) return { boss, mission };
    }
  }
  const king = BOSSES[BOSSES.length - 1]!;
  return { boss: king, mission: king.missions[king.missions.length - 1]! };
}

export function purseFor(place: number, purse: number): number {
  const m = place === 1 ? 1 : place === 2 ? 0.5 : place === 3 ? 0.28 : 0.12;
  return Math.round(purse * m);
}

export function formatCash(n: number): string {
  return n.toLocaleString("id-ID");
}

export function formatTime(t: number): string {
  if (!Number.isFinite(t) || t < 0) return "0:00.00";
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}

export function statBars(stats: Tuned): { label: string; value: number }[] {
  return [
    { label: "Top", value: stats.maxSpeed / 95 },
    { label: "Aksel", value: stats.accel / 32 },
    { label: "Grip", value: stats.grip / 11 },
    { label: "Nitro", value: stats.nitroPower / 2.4 },
  ];
}
