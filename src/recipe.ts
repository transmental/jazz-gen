import { Rng } from "./rng";
import type { Theme } from "./themes";

// Curated pools. Every track draws style, ensemble, solos, feel, mood,
// setting, and production independently; combined with continuous tempo,
// key, duration, and LM temperature jitter, the recipe space is large
// enough that no two draws ever feel related.

export interface Recipe {
  recipeSeed: string;
  style: string;
  stylePhrase: string;
  ensemble: string;
  ensemblePhrase: string;
  solos: string[];
  bpm: number;
  keyScale: string;
  timeSignature: string;
  duration: number;
  mood: string;
  setting: string;
  production: string[];
  feel: string[];
  lmTemperature: number;
}

interface StyleDef {
  name: string;
  phrase: string;
  bpm: [number, number];
  timeSignature: string;
  ensembles: string[];
  weight: number;
}

interface EnsembleDef {
  phrase: string;
  soloists: string[];
}

const ENSEMBLES: Record<string, EnsembleDef> = {
  piano_trio: {
    phrase: "intimate piano trio, warm grand piano, walking upright bass, soft brushed drums",
    soloists: ["piano", "upright bass"],
  },
  trio_vibes: {
    phrase: "piano trio with mellow vibraphone, walking upright bass, brushes on snare",
    soloists: ["vibraphone", "piano", "upright bass"],
  },
  trio_trumpet: {
    phrase: "muted trumpet with mellow piano trio, upright bass, brushed drums",
    soloists: ["muted trumpet", "piano"],
  },
  trio_sax: {
    phrase: "breathy tenor saxophone with soft piano trio, upright bass, brushed drums",
    soloists: ["tenor saxophone", "piano"],
  },
  rhodes_trio: {
    phrase: "warm rhodes electric piano trio, round upright bass, light brushed drums",
    soloists: ["rhodes", "upright bass"],
  },
  guitar_trio: {
    phrase: "hollow-body jazz guitar with upright bass and brushed drums",
    soloists: ["jazz guitar", "upright bass"],
  },
  bossa_combo: {
    phrase: "nylon string guitar, soft rhodes electric piano, upright bass, light brushed percussion",
    soloists: ["nylon guitar", "rhodes"],
  },
  piano_bass_duo: {
    phrase: "spacious piano and upright bass duo, unhurried and conversational",
    soloists: ["piano", "upright bass"],
  },
};

const STYLES: StyleDef[] = [
  {
    name: "ballad",
    phrase: "smooth jazz ballad",
    bpm: [58, 74],
    timeSignature: "4",
    ensembles: ["piano_trio", "trio_trumpet", "trio_sax", "piano_bass_duo", "rhodes_trio"],
    weight: 35,
  },
  {
    name: "mid_swing",
    phrase: "mellow swing jazz",
    bpm: [76, 96],
    timeSignature: "4",
    ensembles: ["piano_trio", "trio_vibes", "guitar_trio", "trio_trumpet"],
    weight: 30,
  },
  {
    name: "bossa",
    phrase: "smooth bossa nova lounge",
    bpm: [66, 86],
    timeSignature: "4",
    ensembles: ["bossa_combo", "guitar_trio", "rhodes_trio"],
    weight: 20,
  },
  {
    name: "jazz_waltz",
    phrase: "gentle jazz waltz",
    bpm: [80, 104],
    timeSignature: "3",
    ensembles: ["piano_trio", "trio_vibes", "piano_bass_duo"],
    weight: 10,
  },
  {
    name: "blues_tinged",
    phrase: "slow blues-tinged lounge jazz",
    bpm: [60, 76],
    timeSignature: "4",
    ensembles: ["piano_trio", "guitar_trio", "trio_trumpet"],
    weight: 5,
  },
];

// Flat-side keys dominate, as they do on real jazz records.
const KEYS = [
  { value: "Db Major", weight: 3 },
  { value: "Eb Major", weight: 3 },
  { value: "Bb Major", weight: 3 },
  { value: "F Major", weight: 3 },
  { value: "Ab Major", weight: 2 },
  { value: "C Major", weight: 2 },
  { value: "G Major", weight: 1 },
  { value: "A Minor", weight: 2 },
  { value: "D Minor", weight: 2 },
  { value: "G Minor", weight: 2 },
  { value: "C Minor", weight: 2 },
  { value: "Bb Minor", weight: 1 },
  { value: "F Minor", weight: 1 },
];

const MOODS = [
  "elegant and relaxed",
  "wistful and tender",
  "quietly confident",
  "nostalgic and warm",
  "romantic and unhurried",
  "contemplative late-night calm",
  "softly optimistic",
  "rainy-day melancholy",
  "candlelit and intimate",
  "drowsy and comfortable",
  "graceful and understated",
  "bittersweet and dreamy",
];

const SETTINGS = [
  "fancy hotel lobby at midnight",
  "dim cocktail bar",
  "quiet coffee shop on a rainy afternoon",
  "jazz club after closing time",
  "grand hotel bar with velvet chairs",
  "rooftop lounge at dusk",
  "old library lounge with a fireplace",
  "slow evening in a wine bar",
];

const PRODUCTION = [
  "live one-take session feel",
  "warm analog tone",
  "vintage warm recording",
  "natural room ambience with close mics",
  "soft tape saturation",
  "high fidelity studio recording with a relaxed atmosphere",
  "gentle room reverb",
  "recorded like a 1960s jazz session",
];

const FEEL = [
  "relaxed loose timing",
  "played slightly behind the beat",
  "subtle human imperfections",
  "conversational interplay between the musicians",
  "improvised phrasing",
  "soft dynamic swells",
  "unhurried and breathing",
];

export function drawRecipe(rng: Rng, durationRange: [number, number], theme?: Theme): Recipe {
  // Theme bias: narrow the pools, falling back to the full pool whenever a
  // filter would empty it, so a sparse theme never breaks generation.
  const styles =
    theme && theme.styles.length > 0
      ? STYLES.filter((s) => theme.styles.includes(s.name))
      : STYLES;
  const moods =
    theme && theme.moodKeywords.length > 0
      ? MOODS.filter((m) => theme.moodKeywords.some((k) => m.includes(k)))
      : MOODS;
  const settings =
    theme && theme.settingKeywords.length > 0
      ? SETTINGS.filter((s) => theme.settingKeywords.some((k) => s.includes(k)))
      : SETTINGS;

  const style = rng.weighted(
    (styles.length ? styles : STYLES).map((s) => ({ value: s, weight: s.weight })),
  );
  const ensembleName = rng.pick(style.ensembles);
  const ensemble = ENSEMBLES[ensembleName];

  // One solo always (per feedback: real jazz has solos); second solo half the time.
  const soloCount = rng.chance(0.5) ? 2 : 1;
  const solos = rng.sample(ensemble.soloists, soloCount);

  return {
    recipeSeed: rng.seed,
    style: style.name,
    stylePhrase: style.phrase,
    ensemble: ensembleName,
    ensemblePhrase: ensemble.phrase,
    solos,
    bpm: rng.int(style.bpm[0], style.bpm[1]),
    keyScale: rng.weighted(KEYS),
    timeSignature: style.timeSignature,
    duration: rng.int(durationRange[0], durationRange[1]),
    mood: rng.pick(moods.length ? moods : MOODS),
    setting: rng.pick(settings.length ? settings : SETTINGS),
    production: rng.sample(PRODUCTION, 2),
    feel: rng.sample(FEEL, 3),
    lmTemperature: Math.round((0.82 + rng.float() * 0.13) * 100) / 100,
  };
}

export function buildPrompt(r: Recipe): string {
  const soloPhrase =
    r.solos.length === 2
      ? `an improvised ${r.solos[0]} solo and a short ${r.solos[1]} solo`
      : `an improvised ${r.solos[0]} solo in the middle`;

  return [
    `instrumental ${r.stylePhrase}`,
    r.ensemblePhrase,
    soloPhrase,
    ...r.feel,
    r.mood,
    r.setting,
    ...r.production,
  ].join(", ");
}
