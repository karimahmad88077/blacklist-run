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

export type MissionKind = "circuit" | "sprint" | "drag" | "police" | "escape" | "boss";

export type Mission = {
  id: string;
  name: string;
  blurb: string;
  kind: MissionKind;
  trackId: string;
  laps: number;
  rivals: number;
  /** True only for the final duel that unlocks the next rank. */
  boss: boolean;
  purse: number;
  /** Extra bounty (KR) paid on a win for police / escape missions. 0 otherwise. */
  bounty: number;
  skill: number;
};

export const MISSION_KIND_LABEL: Record<MissionKind, string> = {
  circuit: "SIRKUIT",
  sprint: "SPRINT",
  drag: "DRAG MANUAL",
  police: "BURU POLISI",
  escape: "KABUR POLISI",
  boss: "DUEL BOS",
};

export type Boss = {
  id: string;
  name: string;
  rank: number;
  title: string;
  quote: string;
  trackId: string;
  color: string;
  accent: string;
  carName: string;
  kit: number;
  car: {
    accel: number;
    maxSpeed: number;
    grip: number;
    turn: number;
    nitro: number;
  };
  /** Performance rating of the boss car. */
  rating: number;
  /** Minimum player car rating needed to enter this boss's levels. */
  reqRating: number;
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
  rating: number;
};

export function ratingOf(s: { accel: number; maxSpeed: number; grip: number; turn: number; nitro: number }): number {
  return s.maxSpeed * 0.45 + s.accel * 0.9 + s.grip * 2.2 + s.turn * 4 + s.nitro * 8;
}

const night = (
  glow: string,
  neon: string,
  skyline: Theme["skyline"],
  signs: string[],
): Theme => ({
  fog: "#a5aaa5",
  skyTop: "#4c575a",
  skyHorizon: "#c3bbaa",
  glow,
  neon,
  building: "#82796b",
  skyline,
  signs,
});

function pts(pairs: number[]): V2[] {
  const out: V2[] = [];
  for (let i = 0; i < pairs.length; i += 2) out.push({ x: pairs[i]!, z: pairs[i + 1]! });
  return out;
}

const CIRCUIT_DEFS: TrackDef[] = [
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

const THEME_OF: Record<string, Theme> = Object.fromEntries(CIRCUIT_DEFS.map((t) => [t.id, t.theme]));

/** Long point-to-point sprint routes (roughly 2.5 - 3.4 km) per district. */
const SPRINT_DEFS: TrackDef[] = [
  {
    id: "sprint-harbor",
    name: "Sprint Pelabuhan",
    district: "Rute dermaga jauh",
    width: 15,
    checkpoints: 10,
    open: true,
    theme: THEME_OF.harbor!,
    points: pts([
      390, 190, 390, -140, 295, -430, 50, -580, -230, -515, -395, -270, -365, 30, -190, 255, 80, 365, 375, 325,
    ]),
  },
  {
    id: "sprint-neon",
    name: "Sprint Distrik Neon",
    district: "Rute kota jauh",
    width: 14,
    checkpoints: 10,
    open: true,
    theme: THEME_OF.neon!,
    points: pts([
      -460, 435, -460, 116, -300, -189, 4, -348, 323, -246, 468, 29, 352, 319, 91, 478, -199, 435,
    ]),
  },
  {
    id: "sprint-spine",
    name: "Sprint Tulang Baja",
    district: "Rute industri jauh",
    width: 16,
    checkpoints: 12,
    open: true,
    theme: THEME_OF.spine!,
    points: pts([
      -810, -300, -650, 25, -375, 212, -38, 262, 288, 188, 550, 0, 738, -250, 650, -538, 375, -675, 75, -588, -188, -450,
    ]),
  },
  {
    id: "sprint-ridge",
    name: "Sprint Sirkuit Bukit",
    district: "Rute punggungan jauh",
    width: 15,
    checkpoints: 10,
    open: true,
    theme: THEME_OF.ridge!,
    points: pts([
      0, 624, 203, 334, 464, 131, 609, -160, 522, -464, 247, -638, -58, -580, -305, -363, -537, -479, -754, -754,
    ]),
  },
  {
    id: "sprint-throne",
    name: "Sprint Singgasana",
    district: "Rute raja jauh",
    width: 17,
    checkpoints: 12,
    open: true,
    theme: THEME_OF.throne!,
    points: pts([
      0, 826, 0, 506, -196, 218, -494, 46, -792, 104, -989, 368, -886, 656, -598, 782, -310, 678, -104, 529, 92, 350,
    ]),
  },
];

/** Straight drag strips, 1.0 - 1.5 km, run from z=+80 towards -z. */
const DRAG_LENGTHS: [string, number][] = [
  ["harbor", 1200],
  ["neon", 1000],
  ["spine", 1400],
  ["ridge", 1100],
  ["throne", 1500],
];

const DRAG_DEFS: TrackDef[] = DRAG_LENGTHS.map(([base, len]) => ({
  id: `drag-${base}`,
  name: `Lintas Lurus ${CIRCUIT_DEFS.find((t) => t.id === base)?.name ?? base}`,
  district: `Drag ${(len / 1000).toFixed(1)} km`,
  width: 15,
  checkpoints: 4,
  open: true,
  theme: THEME_OF[base]!,
  points: pts([0, 80, 0, 80 - len]),
}));

export const TRACK_DEFS: TrackDef[] = [...CIRCUIT_DEFS, ...SPRINT_DEFS, ...DRAG_DEFS];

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
    color: "#71838d",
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

/** Number of missions for a boss: 15, 16 or 17 depending on rank. */
export function missionCountFor(rank: number): number {
  return 15 + ((rank + 1) % 3);
}

type RegularKind = Exclude<MissionKind, "boss">;

const REGULAR_KINDS: RegularKind[] = ["circuit", "sprint", "drag", "police", "escape"];

/** Mix of mission types: every boss gets all five kinds, 15-17 missions total. */
function kindPlan(regular: number): RegularKind[] {
  const plan: RegularKind[] = [];
  const cycles = Math.floor(regular / 5);
  for (let c = 0; c < cycles; c++) plan.push(...REGULAR_KINDS);
  const extra: RegularKind[][] = [
    [],
    ["sprint"],
    ["sprint", "circuit"],
    ["sprint", "circuit", "drag"],
    ["sprint", "circuit", "drag", "police"],
  ];
  plan.push(...(extra[regular % 5] ?? []));
  return plan.slice(0, regular);
}

const KIND_NAMES: Record<RegularKind, string[]> = {
  circuit: ["Sirkuit Malam", "Dua Lap Panas", "Putaran Distrik", "Sirkuit Penuh"],
  sprint: ["Sprint Jauh", "Lintas Distrik", "Sprint Baja", "Lari Panjang"],
  drag: ["Drag Gigi Manual", "Lintas Lurus", "Adu Start", "Drag Malam"],
  police: ["Buru Polisi", "Hadapi Patroli", "Kepung Polisi", "Perang Polisi"],
  escape: ["Kabur dari Polisi", "Kejaran Panas", "Lolos dari Polisi", "Pelarian Malam"],
};

function round10(n: number): number {
  return Math.max(10, Math.round(n / 10) * 10);
}

function missions(seed: BossSeed, rating: number): Mission[] {
  const count = missionCountFor(seed.rank);
  const regular = count - 1;
  const plan = kindPlan(regular);
  const baseSkill = 0.5 + (15 - seed.rank) * 0.032;
  const unit = 320 + (15 - seed.rank) * 70;
  const out: Mission[] = [];
  const seen: Record<string, number> = {};

  plan.forEach((kind, index) => {
    const n = (seen[kind] = (seen[kind] ?? 0) + 1);
    const t = regular <= 1 ? 0 : index / (regular - 1);
    const mu = 0.85 + 0.3 * t;
    const tag = t < 0.34 ? "Awal" : t < 0.67 ? "Tengah" : "Akhir";
    let name = KIND_NAMES[kind][(n - 1) % 4]!;
    if (n > 4) name = `${name} ${n}`;
    let laps = 1;
    let rivals = 3;
    let trackId = seed.trackId;
    let kindMul = 1.2;
    let blurb = "";
    let bounty = 0;
    const skill = Math.min(1.12, baseSkill + 0.12 * t + (kind === "drag" ? 0.015 : kind === "escape" ? -0.02 : 0));

    if (kind === "circuit") {
      laps = n === 1 ? 1 : 2;
      rivals = n === 1 ? 3 : 4;
      kindMul = 1.2;
      blurb = `${laps} lap di ${seed.trackId === "harbor" ? "Pelabuhan Hitam" : seed.trackId === "neon" ? "Distrik Neon" : seed.trackId === "spine" ? "Tulang Baja" : seed.trackId === "ridge" ? "Sirkuit Bukit" : "Singgasana"}. Finis posisi 1 untuk hadiah penuh.`;
    } else if (kind === "sprint") {
      laps = 1;
      rivals = 3;
      trackId = `sprint-${seed.trackId}`;
      kindMul = 1.5;
      blurb = `Rute sprint jarak jauh (${tag}). Salip semua rival dan finis pertama.`;
    } else if (kind === "drag") {
      laps = 1;
      rivals = 1;
      trackId = `drag-${seed.trackId}`;
      kindMul = 1.0;
      blurb = `Drag lurus 6 gigi manual. Naik gigi (E / Gigi +) saat RPM tinggi, turun gigi (Q / Gigi −) bila drop. Jangan sampai limiter.`;
    } else if (kind === "police") {
      laps = n === 1 ? 1 : 2;
      rivals = n === 1 ? 2 : 3;
      kindMul = 1.35;
      bounty = round10(unit * 0.9 * mu);
      blurb = `Balapan melawan ${rivals} mobil polisi. Kalahkan mereka di garis finis untuk dapat bounty ${formatCash(bounty)} KR.`;
    } else {
      laps = 1;
      rivals = 3;
      trackId = `sprint-${seed.trackId}`;
      kindMul = 1.5;
      bounty = round10(unit * 1.15 * mu);
      blurb = `Kabur dari ${rivals} mobil polisi di rute sprint jauh. Jangan biarkan meter BUST penuh; finis pertama untuk bounty ${formatCash(bounty)} KR.`;
    }

    out.push({
      id: `${seed.id}-${index + 1}`,
      name,
      blurb,
      kind,
      trackId,
      laps,
      rivals,
      boss: false,
      purse: round10(unit * kindMul * mu),
      bounty,
      skill,
    });
  });

  const bossPurse = round10(unit * 2.6 * 1.1);
  out.push({
    id: `${seed.id}-b`,
    name: `Duel ${seed.name}`,
    blurb: `Duel langsung melawan ${seed.name} (${seed.carName}, rating ${Math.round(rating)}). Syarat mobil: rating minimal ${Math.round(rating)}. Hanya posisi 1 yang membuka peringkat berikutnya.`,
    kind: "boss",
    trackId: seed.trackId,
    laps: 2,
    rivals: 1,
    boss: true,
    purse: bossPurse,
    bounty: 0,
    skill: Math.min(1.14, baseSkill + 0.14),
  });
  return out;
}

type BossSeed = {
  id: string;
  name: string;
  rank: number;
  quote: string;
  trackId: string;
  color: string;
  accent: string;
  carName: string;
  kit: number;
  car: [number, number, number, number, number];
  names: [string, string, string];
  blurbs: [string, string, string];
  purses: [number, number, number];
  skills: [number, number, number];
};

// Ordered weakest (rank 15) to strongest (rank 01), so the next duel always
// unlocks the rank above it.
const BOSS_SEEDS: BossSeed[] = [
  {
    id: "bayu",
    name: "Bayu Saputra",
    rank: 15,
    quote: "Supra murah, ambisi mahal.",
    trackId: "harbor",
    color: "#d94f2b",
    accent: "#f3efe6",
    carName: "Toyota GR Supra GT4",
    kit: 0,
    car: [12.8, 44, 4.6, 1.58, 0.78],
    names: ["Supra Malam", "Beban Ballast", "Duel Bayu Saputra"],
    blurbs: [
      "Satu lap pelabuhan. Tuning ringan, jangan sampai kalah start.",
      "Dua lap. Supra GT4 lincah, tapi butuh ritme.",
      "Bayu hafal gundukan dermaga. Kalahkan dia.",
    ],
    purses: [500, 900, 1600],
    skills: [0.52, 0.56, 0.6],
  },
  {
    id: "mika",
    name: "Mika Tan",
    rank: 14,
    quote: "Garis lurus bukan tempat buat ragu.",
    trackId: "neon",
    color: "#3f7d5a",
    accent: "#d8ff5e",
    carName: "BMW M4 GT3",
    kit: 0,
    car: [13.6, 46, 4.8, 1.62, 0.82],
    names: ["M4 Pertama", "Kuningan GT3", "Duel Mika Tan"],
    blurbs: [
      "Satu lap neon. Rem terlambat, dinding menunggu.",
      "Dua lap. Jaga suhu ban dan ritme.",
      "Mika menutup apex. Cari celah di luar.",
    ],
    purses: [600, 1050, 1900],
    skills: [0.55, 0.59, 0.63],
  },
  {
    id: "dewi",
    name: "Dewi Laras",
    rank: 13,
    quote: "Pabrik tidak pernah tidur, dan aku juga.",
    trackId: "spine",
    color: "#e7e2d6",
    accent: "#ff3b3b",
    carName: "Porsche 911 GT3 R",
    kit: 0,
    car: [14.4, 48, 5.0, 1.66, 0.86],
    names: ["Shift Subuh", "Rel Ban", "Duel Dewi Laras"],
    blurbs: [
      "Satu lap industri. Gas lebih awal dari biasanya.",
      "Dua lap. Trek lurus panjang, nitro jangan habis.",
      "Dewi konsisten di setiap shift. Kalahkan dia.",
    ],
    purses: [700, 1200, 2200],
    skills: [0.58, 0.62, 0.66],
  },
  {
    id: "ryo",
    name: "Ryo Tanaka",
    rank: 12,
    quote: "GT-R bukan legenda karena lambat.",
    trackId: "ridge",
    color: "#c9ced6",
    accent: "#ff2d55",
    carName: "Nissan GT-R Nismo GT500",
    kit: 0,
    car: [15.2, 50, 5.1, 1.7, 0.9],
    names: ["Godzilla Kecil", "Turunan Tajam", "Duel Ryo Tanaka"],
    blurbs: [
      "Satu lap bukit. AWD bukan izin nabrak.",
      "Dua lap. Rem sebelum apex, bukan sesudah.",
      "Ryo memakai seluruh lebar trek. Rebut posisi 1.",
    ],
    purses: [800, 1350, 2500],
    skills: [0.61, 0.65, 0.69],
  },
  {
    id: "vera",
    name: "Vera Sloane",
    rank: 11,
    quote: "Tenang. Cepat. Tanpa drama.",
    trackId: "throne",
    color: "#4a5c78",
    accent: "#ff9f1c",
    carName: "Audi R8 LMS GT3",
    kit: 1,
    car: [16.0, 52, 5.2, 1.74, 0.94],
    names: ["R8 Pembuka", "Audi Space", "Duel Vera Sloane"],
    blurbs: [
      "Satu lap sirkuit raja. Tempo tinggi dari start.",
      "Dua lap. Manfaatkan setiap meter aspal.",
      "Vera tidak membuat kesalahan. Buat dia keluar garis.",
    ],
    purses: [900, 1500, 2800],
    skills: [0.64, 0.68, 0.72],
  },
  {
    id: "damar",
    name: "Damar Prakoso",
    rank: 10,
    quote: "Le Mans ada di darah, dermaga cuma garasi.",
    trackId: "harbor",
    color: "#2b4f9e",
    accent: "#f3efe6",
    carName: "Ford GT Mk IV",
    kit: 1,
    car: [16.8, 54, 5.3, 1.77, 0.98],
    names: ["GT Malam", "Mark IV", "Duel Damar Prakoso"],
    blurbs: [
      "Satu lap pelabuhan. Turbo harus tetap dingin.",
      "Dua lap. Mobil panjang, tikungan sempit.",
      "Damar menyerang di lurusan. Bertahan di dalam.",
    ],
    purses: [1000, 1650, 3100],
    skills: [0.67, 0.71, 0.75],
  },
  {
    id: "nadia",
    name: "Nadia Cole",
    rank: 9,
    quote: "Teknologi F1 tidak mengenal lampu merah.",
    trackId: "neon",
    color: "#1d1f24",
    accent: "#2ee6ff",
    carName: "Mercedes-AMG One",
    kit: 1,
    car: [17.6, 56, 5.4, 1.8, 1.02],
    names: ["One Mode", "Mode Kualifikasi", "Duel Nadia Cole"],
    blurbs: [
      "Satu lap kota. Kelola hybrid dan nitro.",
      "Dua lap. Setiap detik dihitung.",
      "Nadia mendorong batas mesin. Jangan tertinggal.",
    ],
    purses: [1100, 1800, 3400],
    skills: [0.7, 0.74, 0.78],
  },
  {
    id: "arga",
    name: "Arga Wisesa",
    rank: 8,
    quote: "Aero bukan hiasan. Itu sayap.",
    trackId: "spine",
    color: "#2f6b4f",
    accent: "#c6f54e",
    carName: "Aston Martin Valkyrie AMR",
    kit: 1,
    car: [18.4, 58, 5.5, 1.83, 1.06],
    names: ["Valkyrie Turun", "AMR Mode", "Duel Arga Wisesa"],
    blurbs: [
      "Satu lap industri. Kecepatan tinggi, cengkeraman tipis.",
      "Dua lap. Jaga garis, jangan lawan downforce.",
      "Arga menempel di slipstream. Putuskan di tikungan.",
    ],
    purses: [1200, 1950, 3700],
    skills: [0.73, 0.77, 0.81],
  },
  {
    id: "elena",
    name: "Elena Voss",
    rank: 7,
    quote: "Bukit ini milik yang berani mengangkat kaki.",
    trackId: "ridge",
    color: "#b8bcc4",
    accent: "#ff4d9a",
    carName: "Porsche 918 Spyder",
    kit: 1,
    car: [19.2, 60, 5.6, 1.86, 1.1],
    names: ["918 Pagi", "Spyder Run", "Duel Elena Voss"],
    blurbs: [
      "Satu lap bukit. Hybrid membantu keluar apex.",
      "Dua lap. Ritme adalah segalanya.",
      "Elena halus tapi kejam. Kalahkan tanpa menyentuh.",
    ],
    purses: [1300, 2100, 4000],
    skills: [0.76, 0.8, 0.84],
  },
  {
    id: "raka",
    name: "Raka Mahesa",
    rank: 6,
    quote: "V12 tidak pernah minta maaf.",
    trackId: "throne",
    color: "#d9a520",
    accent: "#111318",
    carName: "Lamborghini Aventador SVJ",
    kit: 2,
    car: [20.0, 62, 5.7, 1.89, 1.14],
    names: ["SVJ Masuk", "Aventador Heat", "Duel Raka Mahesa"],
    blurbs: [
      "Satu lap singgasana. V12, cengkeraman AWD.",
      "Dua lap. Rem karbon butuh panas.",
      "Raka menekan dari start. Jangan beri ruang.",
    ],
    purses: [1400, 2250, 4300],
    skills: [0.79, 0.83, 0.87],
  },
  {
    id: "razor",
    name: "Razor Voss",
    rank: 5,
    quote: "Dermaga ini tidak memaafkan yang ragu.",
    trackId: "harbor",
    color: "#ff4b6e",
    accent: "#f3efe6",
    carName: "Ferrari LaFerrari",
    kit: 2,
    car: [20.8, 64, 5.8, 1.92, 1.18],
    names: ["Kiriman Tengah Malam", "Sapu Dermaga", "Duel Razor Voss"],
    blurbs: [
      "Satu lap. Finis di posisi pertama.",
      "Dua lap melawan kru pelabuhan.",
      "Kalahkan Razor Voss langsung. Hanya posisi 1 yang membuka peringkat berikutnya.",
    ],
    purses: [1500, 2800, 5000],
    skills: [0.82, 0.86, 0.9],
  },
  {
    id: "sable",
    name: "Sable Quinn",
    rank: 4,
    quote: "Di neon, yang lambat jadi hiasan.",
    trackId: "neon",
    color: "#2ee6ff",
    accent: "#111318",
    carName: "McLaren P1 GTR",
    kit: 2,
    car: [21.6, 67, 6.0, 1.96, 1.23],
    names: ["Lampu Merah", "Arus Neon", "Duel Sable Quinn"],
    blurbs: [
      "Potong arus kota. Posisi 1.",
      "Dua lap di antara papan iklan.",
      "Sable tidak melebar. Kalahkan dia bersih.",
    ],
    purses: [2200, 4000, 7000],
    skills: [0.85, 0.89, 0.94],
  },
  {
    id: "baron",
    name: "Baron Holt",
    rank: 3,
    quote: "Lurusan milik yang berani injak.",
    trackId: "spine",
    color: "#ff9f1c",
    accent: "#111318",
    carName: "Pagani Huayra R",
    kit: 2,
    car: [22.4, 70, 6.2, 2.0, 1.28],
    names: ["Shift Malam", "Tulang Baja", "Duel Baron Holt"],
    blurbs: [
      "Pabrik tidur. Kamu tidak.",
      "Dua lap, lurusan panjang. Jaga nitro.",
      "Baron hidup di gigi tinggi. Rebut garis finis.",
    ],
    purses: [3000, 5200, 9000],
    skills: [0.88, 0.93, 0.98],
  },
  {
    id: "jade",
    name: "Jade Okonkwo",
    rank: 2,
    quote: "Tikungan yang jujur menghukum yang serakah.",
    trackId: "ridge",
    color: "#c6f54e",
    accent: "#111318",
    carName: "Koenigsegg Jesko Absolut",
    kit: 2,
    car: [23.2, 74, 6.4, 2.04, 1.33],
    names: ["Jalur Punggung", "Apex Bersih", "Duel Jade Okonkwo"],
    blurbs: [
      "Satu lap teknis. Jangan telat ngerem.",
      "Dua lap. Garis rapat, bukan nabrak tembok.",
      "Jade membaca tiap apex. Balas dengan posisi 1.",
    ],
    purses: [4000, 6800, 11000],
    skills: [0.92, 0.97, 1.02],
  },
  {
    id: "king",
    name: "King Morr",
    rank: 1,
    quote: "Daftar ini cuma punya satu nama di puncak.",
    trackId: "throne",
    color: "#f3efe6",
    accent: "#ff9f1c",
    carName: "Bugatti Chiron Super Sport 300+",
    kit: 2,
    car: [24.0, 78, 6.6, 2.08, 1.4],
    names: ["Pengawal Raja", "Menuju Takhta", "Duel King Morr"],
    blurbs: [
      "Kru terakhir sebelum raja.",
      "Dua lap sirkuit besar. Kelola nitro.",
      "Singgasana. Kalahkan King Morr.",
    ],
    purses: [5500, 9000, 16000],
    skills: [0.96, 1.02, 1.08],
  },
];

export const BOSSES: Boss[] = BOSS_SEEDS.map((seed) => {
  const car = {
    accel: seed.car[0],
    maxSpeed: seed.car[1],
    grip: seed.car[2],
    turn: seed.car[3],
    nitro: seed.car[4],
  };
  const rating = ratingOf(car);
  return {
    id: seed.id,
    name: seed.name,
    rank: seed.rank,
    title: `Peringkat ${String(seed.rank).padStart(2, "0")}`,
    quote: seed.quote,
    trackId: seed.trackId,
    color: seed.color,
    accent: seed.accent,
    carName: seed.carName,
    kit: seed.kit,
    car,
    rating,
    reqRating: Math.round(rating),
    missions: missions(seed, rating),
  };
});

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
  const accel = car.accel * (1 + e * 0.11);
  const maxSpeed = car.maxSpeed * (1 + e * 0.06) * (1 + c * 0.025);
  const grip = car.grip * (1 + t * 0.16);
  const turn = car.turn * (1 + t * 0.07) * (1 + c * 0.05);
  const nitroPower = car.nitro * (1 + n * 0.25);
  return {
    accel,
    maxSpeed,
    grip,
    turn,
    nitroPower,
    kit: c,
    color: paintOf(car, mods),
    name: car.name,
    rating: ratingOf({ accel, maxSpeed, grip, turn, nitro: nitroPower }),
  };
}

export function isBossUnlocked(cleared: string[], boss: Boss): boolean {
  const idx = BOSSES.findIndex((b) => b.id === boss.id);
  if (idx <= 0) return true;
  if (boss.missions.some((m) => cleared.includes(m.id))) return true;
  // A save from before the roster grew may already have beaten a higher rank.
  // That proves access to every weaker rank below it.
  for (let i = idx + 1; i < BOSSES.length; i++) {
    const higher = BOSSES[i]!;
    if (higher.missions.some((m) => cleared.includes(m.id))) return true;
  }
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
  // Highest-ranked unlocked boss with unfinished business, so a returning save
  // continues where it left off instead of replaying the new weaker ranks.
  for (let i = BOSSES.length - 1; i >= 0; i--) {
    const boss = BOSSES[i]!;
    if (!isBossUnlocked(cleared, boss)) continue;
    const mission = boss.missions.find((m) => !cleared.includes(m.id));
    if (mission) return { boss, mission };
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
