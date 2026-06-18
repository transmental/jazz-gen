// Deterministic display titles for tracks, derived from the recipe seed so a
// take always renders the same name in tracklists.

import { Rng } from "./rng";

const ADJECTIVES = [
  "Velvet", "Amber", "Quiet", "Golden", "Midnight", "Faded", "Gentle",
  "Slow", "Dusty", "Warm", "Late", "Pale", "Soft", "Distant", "Blue",
];

const NOUNS = [
  "Hour", "Window", "Avenue", "Corner", "Letter", "Garden", "Reverie",
  "Lantern", "Postcard", "Snowfall", "Harbor", "Courtyard", "Curtains",
  "Staircase", "Skyline", "Embers",
];

const TAILS = [
  "", "", "", // most titles are just "Adj Noun"
  " at Dusk", " After Hours", " in the Rain", " for Two", " on Fifth",
  " Before Midnight", " in Passing",
];

export function trackTitle(recipeSeed: string, keyScale: string): string {
  const rng = new Rng(`${recipeSeed}:title`);
  const base = `${rng.pick(ADJECTIVES)} ${rng.pick(NOUNS)}${rng.pick(TAILS)}`;
  // Occasionally suffix the key, like real jazz tune naming.
  return rng.chance(0.15) ? `${base} (in ${keyScale.replace(" Major", "").replace(" Minor", "m")})` : base;
}
