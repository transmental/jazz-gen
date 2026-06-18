// Set-level themes. A theme filters which keeper tracks fit, names the
// video for the search queries it targets, and selects a matching loop.
// Tracks stay theme-neutral in the pool; themes are applied at assembly
// (and optionally bias generation via --theme to top up a thin theme).

import type { Recipe } from "./recipe";

export interface Theme {
  id: string;
  // Video title template; {min} is replaced with the set length.
  titles: string[];
  descriptionLine: string;
  // Natural-language paragraph carrying the search queries this set targets.
  seoParagraph: string;
  hashtags: string[];
  tags: string[];
  // Compatibility: track passes if style matches AND at least one mood
  // keyword appears in its mood string. Empty arrays mean "any".
  styles: string[];
  moodKeywords: string[];
  // Loop video auto-pick: first file in loops/ whose name contains one of these.
  loopKeywords: string[];
  // Generation bias (--theme): restrict mood/setting pools to these keywords.
  settingKeywords: string[];
}

export const THEMES: Record<string, Theme> = {
  rainy_night: {
    id: "rainy_night",
    titles: [
      "Rainy Night Jazz · Smooth Piano Bar Ambience · {min} Minutes",
      "Smooth Jazz for Rainy Nights · Relaxing Lounge Music · {min} Min",
    ],
    descriptionLine: "Smooth, unhurried jazz for rainy nights, late work sessions, and quiet hours.",
    seoParagraph:
      "This mix blends mellow piano jazz, warm upright bass, and soft brushed drums into relaxing background music for rainy nights, studying, working from home, reading, or winding down before sleep. Pour something warm, watch the rain, and let it play.",
    hashtags: ["#smoothjazz", "#rainynightjazz", "#relaxingjazz"],
    tags: ["smooth jazz", "rainy night jazz", "relaxing jazz", "jazz instrumental", "piano jazz", "background music", "study music", "sleep jazz", "rain ambience", "night jazz"],
    styles: ["ballad", "blues_tinged", "bossa"],
    moodKeywords: ["melancholy", "contemplative", "bittersweet", "rainy", "wistful"],
    loopKeywords: ["rain", "window", "night"],
    settingKeywords: ["rainy", "after closing", "wine bar"],
  },
  coffee_shop: {
    id: "coffee_shop",
    titles: [
      "Coffee Shop Jazz · Relaxing Background Music for Work & Study · {min} Minutes",
      "Morning Café Jazz · Smooth Bossa & Swing · {min} Min",
    ],
    descriptionLine: "Warm café jazz for focused work, studying, and slow mornings.",
    seoParagraph:
      "Warm coffee shop jazz with bossa nova guitar, gentle piano, and brushed drums, the kind of relaxing background music that makes studying, working, or a slow breakfast feel easy. Perfect cafe ambience for focus, reading, or unwinding with a cup in hand.",
    hashtags: ["#coffeeshopjazz", "#smoothjazz", "#studymusic"],
    tags: ["coffee shop jazz", "cafe music", "bossa nova", "smooth jazz", "jazz for studying", "work music", "morning jazz", "relaxing jazz instrumental", "background music", "cafe ambience"],
    styles: ["bossa", "mid_swing", "jazz_waltz"],
    moodKeywords: ["optimistic", "graceful", "warm", "comfortable", "relaxed"],
    loopKeywords: ["cafe", "coffee", "morning"],
    settingKeywords: ["coffee shop", "brunch"],
  },
  fireplace: {
    id: "fireplace",
    titles: [
      "Fireplace Jazz · Cozy Smooth Jazz for Winter Evenings · {min} Minutes",
      "Cozy Jazz by the Fire · Warm Piano Lounge · {min} Min",
    ],
    descriptionLine: "Cozy, warm jazz for winter evenings, reading, and unwinding by the fire.",
    seoParagraph:
      "Cozy fireplace jazz built on warm piano, upright bass, and soft brushes, relaxing winter background music for reading, dinner at home, holiday evenings, or drifting off to sleep. Light the fire, slow down, and stay a while.",
    hashtags: ["#cozyjazz", "#fireplacejazz", "#smoothjazz"],
    tags: ["fireplace jazz", "cozy jazz", "winter jazz", "smooth jazz", "relaxing jazz", "piano jazz", "evening jazz", "reading music", "sleep jazz", "warm jazz instrumental"],
    styles: ["ballad", "jazz_waltz", "blues_tinged"],
    moodKeywords: ["nostalgic", "warm", "candlelit", "romantic", "drowsy", "tender"],
    loopKeywords: ["fire", "fireplace", "hearth", "winter"],
    settingKeywords: ["fireplace", "library"],
  },
  late_lounge: {
    id: "late_lounge",
    titles: [
      "Late Night Jazz Lounge · Smooth Hotel Bar Ambience · {min} Minutes",
      "Midnight Smooth Jazz · Elegant Lounge Music · {min} Min",
    ],
    descriptionLine: "Elegant late-night jazz, the sound of a fancy hotel lobby after midnight.",
    seoParagraph:
      "Elegant late night jazz from a hotel lobby after midnight: mellow piano trio, muted trumpet, walking bass, and brushed drums. Smooth lounge music for late work sessions, cocktails at home, city nights, and quiet hours when the day finally slows down.",
    hashtags: ["#smoothjazz", "#latenightjazz", "#jazzlounge"],
    tags: ["late night jazz", "smooth jazz", "jazz lounge", "hotel lobby music", "piano bar jazz", "cocktail jazz", "relaxing jazz instrumental", "night jazz", "lounge music", "background jazz"],
    styles: [],
    moodKeywords: [],
    loopKeywords: ["lounge", "bar", "hotel", "lobby", "dark"],
    settingKeywords: ["hotel", "cocktail", "rooftop"],
  },
  study_focus: {
    id: "study_focus",
    titles: [
      "Smooth Jazz for Studying · Calm Focus Music, No Distractions · {min} Minutes",
      "Deep Focus Jazz · Soft Instrumental Background · {min} Min",
    ],
    descriptionLine: "Soft, even instrumental jazz tuned for concentration and deep work.",
    seoParagraph:
      "Soft, even instrumental jazz tuned for deep work and study: no vocals, no sudden changes, just calm piano jazz, upright bass, and light brushes that stay out of your way. Relaxing concentration music for studying, coding, writing, and long focus sessions.",
    hashtags: ["#studymusic", "#focusmusic", "#smoothjazz"],
    tags: ["study music", "focus music", "jazz for studying", "concentration music", "work music", "smooth jazz instrumental", "calm jazz", "background music for work", "deep focus", "no vocals music"],
    styles: ["mid_swing", "bossa", "ballad"],
    moodKeywords: ["contemplative", "understated", "graceful", "quiet", "comfortable"],
    loopKeywords: ["study", "desk", "library", "rain"],
    settingKeywords: ["library", "coffee shop"],
  },
  sunday_morning: {
    id: "sunday_morning",
    titles: [
      "Sunday Morning Jazz · Easy Smooth Jazz & Bossa Nova · {min} Minutes",
      "Lazy Sunday Jazz · Bright Morning Lounge · {min} Min",
    ],
    descriptionLine: "Easy, bright jazz for slow weekend mornings and long breakfasts.",
    seoParagraph:
      "Bright, easy Sunday morning jazz: bossa nova guitar, gentle swing, and warm piano for slow weekends, long breakfasts, fresh coffee, and lazy hours at home. Relaxing morning background music that starts the day softly.",
    hashtags: ["#morningjazz", "#sundayjazz", "#bossanova"],
    tags: ["sunday morning jazz", "morning jazz", "breakfast jazz", "bossa nova", "weekend music", "smooth jazz", "relaxing jazz", "happy jazz instrumental", "brunch music", "easy listening jazz"],
    styles: ["bossa", "mid_swing", "jazz_waltz"],
    moodKeywords: ["optimistic", "warm", "graceful", "dreamy", "relaxed"],
    loopKeywords: ["morning", "sun", "kitchen", "brunch"],
    settingKeywords: ["coffee shop", "rooftop", "garden"],
  },
};

export function themeCompatible(theme: Theme, recipe: Pick<Recipe, "style" | "mood">): boolean {
  const styleOk = theme.styles.length === 0 || theme.styles.includes(recipe.style);
  const moodOk =
    theme.moodKeywords.length === 0 ||
    theme.moodKeywords.some((k) => recipe.mood.toLowerCase().includes(k));
  return styleOk && moodOk;
}

export function listThemes(): string {
  return Object.keys(THEMES).join(", ");
}
