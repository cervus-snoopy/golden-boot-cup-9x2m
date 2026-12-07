// Golden Boot Cup — data: teams, stadiums, difficulties.
// All names, kits and numbers are original to this game.

export const TEAMS = [
  { id: 'falcons', name: 'Crimson Falcons', short: 'FAL', color: 0xd7263d, dark: 0x8f1626, light: 0xff5a6e, speed: 78, shoot: 80, pass: 76, defend: 74, keeper: 76 },
  { id: 'sharks', name: 'Azure Sharks', short: 'SHA', color: 0x1b6fd0, dark: 0x0f4a8f, light: 0x5aa9ff, speed: 88, shoot: 74, pass: 78, defend: 72, keeper: 74 },
  { id: 'lions', name: 'Golden Lions', short: 'LIO', color: 0xf2a007, dark: 0xa86f00, light: 0xffc94d, speed: 74, shoot: 90, pass: 72, defend: 76, keeper: 78 },
  { id: 'vipers', name: 'Emerald Vipers', short: 'VIP', color: 0x1fae59, dark: 0x0f7a38, light: 0x5ad68f, speed: 80, shoot: 76, pass: 90, defend: 74, keeper: 75 },
  { id: 'storm', name: 'Violet Storm', short: 'STO', color: 0x7b3fd4, dark: 0x4d1f94, light: 0xa87ef0, speed: 76, shoot: 78, pass: 76, defend: 88, keeper: 84 },
  { id: 'wolves', name: 'Ivory Wolves', short: 'WOL', color: 0xe8e6df, dark: 0x9a978c, light: 0xffffff, speed: 86, shoot: 78, pass: 80, defend: 78, keeper: 80 },
  { id: 'comets', name: 'Orange Comets', short: 'COM', color: 0xf26d21, dark: 0xa84a10, light: 0xff9a52, speed: 82, shoot: 86, pass: 74, defend: 70, keeper: 72 },
  { id: 'owls', name: 'Midnight Owls', short: 'OWL', color: 0x22335e, dark: 0x111c38, light: 0x5a76c4, speed: 72, shoot: 76, pass: 82, defend: 86, keeper: 86 },
];

export const STADIUMS = [
  { id: 'meadow', name: 'Meadow Park', sub: 'Sunday league sunshine', grassA: 0x3da33d, grassB: 0x359435, line: 0xffffff, stand: 0x2c5a2e, sky: 0x87ceeb, night: false, crowd: 0.9 },
  { id: 'arena', name: 'Night Arena', sub: 'Floodlights & fireworks', grassA: 0x2f7d32, grassB: 0x2a702c, line: 0xf5f5f5, stand: 0x1c2b4a, sky: 0x0b1026, night: true, crowd: 1.2 },
  { id: 'beach', name: 'Sunset Beach', sub: 'Sand, sea & golden hour', grassA: 0xd9a441, grassB: 0xcf9a38, line: 0xfff3d6, stand: 0x8a5a2b, sky: 0xff9e5e, night: false, crowd: 0.8 },
  { id: 'dome', name: 'Snow Dome', sub: 'Frozen pitch, hot crowd', grassA: 0xdfe9f2, grassB: 0xd3e0ec, line: 0x2c4a6e, stand: 0x3a5a7a, sky: 0x9fc3e8, night: false, crowd: 1.0 },
];

export const DIFFICULTIES = [
  { id: 'amateur', name: 'Amateur', desc: 'Relaxed AI · slow keeper', ai: 0.55, keeper: 0.5, label: 'AMATEUR' },
  { id: 'pro', name: 'Pro', desc: 'Sharp AI · quick keeper', ai: 0.8, keeper: 0.75, label: 'PRO' },
  { id: 'legend', name: 'Legend', desc: 'Relentless AI · brick wall', ai: 1.0, keeper: 0.95, label: 'LEGEND' },
];

export const MODES = [
  { id: 'quick', name: 'Quick Match', desc: 'One match, 2 minutes, winner takes the bragging rights.' },
  { id: 'cup', name: 'Golden Boot Cup', desc: 'Quarter-final, semi-final, final. Lift the trophy.' },
  { id: 'penalties', name: 'Penalty Shootout', desc: 'Best of five. Nerves of steel required.' },
];

// First names for generated players (original, no real footballers).
const FIRST = ['Ash', 'Bex', 'Cole', 'Dara', 'Emi', 'Finn', 'Gia', 'Hugo', 'Ivy', 'Jae', 'Kai', 'Lena', 'Milo', 'Nia', 'Omar', 'Pip', 'Quinn', 'Rosa', 'Sam', 'Tess', 'Umar', 'Vera', 'Wes', 'Yara', 'Zed', 'Alba', 'Bruno', 'Cleo', 'Dante', 'Elif'];
const LAST = ['Rook', 'Vale', 'Marsh', 'Quill', 'Frost', 'Hale', 'Banks', 'Crowe', 'Dunn', 'Ellis', 'Fenn', 'Gray', 'Holt', 'Ives', 'Judd', 'Kerr', 'Locke', 'Moss', 'Nash', 'Oaks', 'Pike', 'Reed', 'Snow', 'Tait', 'Voss', 'Wren', 'York', 'Ashby', 'Boone', 'Crane'];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Deterministic squad names per team (seeded by team index), 5 players each.
export function squadNames(teamIndex) {
  const rnd = mulberry32(1000 + teamIndex * 77);
  const used = new Set();
  const names = [];
  while (names.length < 5) {
    const n = `${FIRST[Math.floor(rnd() * FIRST.length)]} ${LAST[Math.floor(rnd() * LAST.length)]}`;
    if (!used.has(n)) { used.add(n); names.push(n); }
  }
  return names;
}

// Formation anchors (fractions of pitch width/height), attacking left -> right.
export const FORMATION = [
  { x: 0.06, y: 0.5 },   // GK
  { x: 0.28, y: 0.22 },  // DEF
  { x: 0.28, y: 0.78 },  // DEF
  { x: 0.55, y: 0.3 },   // FWD
  { x: 0.55, y: 0.7 },   // FWD
];
export const NUMBERS = [1, 4, 5, 9, 10];
