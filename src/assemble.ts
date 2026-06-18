// Phase 3: assemble keeper tracks into an upload-ready set.
//
// 1. Select keepers (least-used first, one take per recipe) to fill the target.
// 2. Sequence greedily by tempo distance, circle-of-fifths key distance, and
//    ensemble/style variety.
// 3. Per-track gain to a common loudness, equal-power crossfades, true-peak
//    limit -> master FLAC.
// 4. Optional video: loop a short clip via concat stream-copy (no re-encode)
//    and mux with AAC audio -> final MP4.
// 5. Emit tracklist.txt + description.txt with YouTube timestamps.

import { mkdirSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { loadSidecars, saveSidecar, takePath, poolStats } from "./library";
import type { SidecarRef, TakeRecord } from "./library";
import { trackTitle } from "./titles";
import { Rng, randomSeedString } from "./rng";
import { THEMES, themeCompatible, listThemes } from "./themes";
import type { Theme } from "./themes";

const TARGET_LUFS = -15;
const LOOPS_DIR = join(import.meta.dir, "..", "loops");

export interface AssembleArgs {
  minutes: number;
  video?: string;
  audioOnly: boolean;
  xfade: number;
  title?: string;
  theme?: string;
  // Themes package the set (title/description/loop). Track filtering by
  // theme mood is opt-in: any track fits any theme unless --match-mood.
  matchMood: boolean;
  out: string;
}

interface PoolTrack {
  ref: SidecarRef;
  take: TakeRecord;
  slug: string;
  title: string;
  bpm: number;
  keyScale: string;
  style: string;
  ensemble: string;
  durationS: number;
  lufs: number;
  uses: number;
}

// Circle-of-fifths positions; minors fold to their relative major.
const FIFTHS: Record<string, number> = {
  C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, "F#": 6, Gb: 6,
  Db: 7, "C#": 7, Ab: 8, Eb: 9, Bb: 10, F: 11,
};
const MINOR_TO_MAJOR: Record<string, string> = {
  A: "C", E: "G", B: "D", "F#": "A", "C#": "E", "G#": "B",
  Eb: "Gb", D: "F", G: "Bb", C: "Eb", F: "Ab", Bb: "Db",
};

function keyPos(keyScale: string): number {
  const [root, quality] = keyScale.split(" ");
  const major = quality?.toLowerCase() === "minor" ? (MINOR_TO_MAJOR[root] ?? root) : root;
  return FIFTHS[major] ?? 0;
}

function keyDist(a: string, b: string): number {
  const d = Math.abs(keyPos(a) - keyPos(b));
  return Math.min(d, 12 - d);
}

function transitionCost(a: PoolTrack, b: PoolTrack): number {
  return (
    Math.abs(a.bpm - b.bpm) +
    keyDist(a.keyScale, b.keyScale) * 3 +
    (a.ensemble === b.ensemble ? 8 : 0) +
    (a.style === b.style ? 2 : 0)
  );
}

async function buildPool(): Promise<PoolTrack[]> {
  const refs = await loadSidecars();
  const pool: PoolTrack[] = [];
  for (const ref of refs) {
    for (const take of ref.data.takes) {
      if (take.verdict !== "keep") continue;
      const r = ref.data.recipe as any;
      pool.push({
        ref,
        take,
        slug: ref.data.slug,
        title: trackTitle(r.recipeSeed, r.keyScale),
        bpm: r.bpm,
        keyScale: r.keyScale,
        style: r.style,
        ensemble: r.ensemble,
        durationS: take.stats?.durationS ?? 0,
        lufs: take.stats?.integratedLufs ?? TARGET_LUFS,
        uses: ((take as any).usedInSets ?? []).length,
      });
    }
  }
  return pool;
}

function selectTracks(
  pool: PoolTrack[],
  targetS: number,
  xfade: number,
  rng: Rng,
  isPriority: (t: PoolTrack) => boolean = () => true,
): PoolTrack[] {
  // One take per recipe slug; theme-compatible first, then least-used (ties shuffled).
  const bySlug = new Map<string, PoolTrack[]>();
  for (const t of pool) {
    bySlug.set(t.slug, [...(bySlug.get(t.slug) ?? []), t]);
  }
  const candidates = [...bySlug.values()]
    .map((takes) => takes.sort((a, b) => a.uses - b.uses || rng.float() - 0.5)[0])
    .sort(
      (a, b) =>
        Number(isPriority(b)) - Number(isPriority(a)) || a.uses - b.uses || rng.float() - 0.5,
    );

  const chosen: PoolTrack[] = [];
  let music = 0;
  for (const t of candidates) {
    if (music >= targetS) break;
    chosen.push(t);
    music += t.durationS - (chosen.length > 1 ? xfade : 0);
  }
  if (music < targetS) {
    const deficit = Math.ceil((targetS - music) / 60);
    throw new Error(
      `keeper pool too small: have ${Math.floor(music / 60)} min after selection, ` +
        `need ~${deficit} more keeper-minutes (run generate + triage)`,
    );
  }
  return chosen;
}

function sequence(tracks: PoolTrack[], rng: Rng): PoolTrack[] {
  const remaining = [...tracks];
  const ordered: PoolTrack[] = [remaining.splice(Math.floor(rng.float() * remaining.length), 1)[0]];
  while (remaining.length > 0) {
    const cur = ordered[ordered.length - 1];
    let bestI = 0;
    let bestCost = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const c = transitionCost(cur, remaining[i]);
      if (c < bestCost) {
        bestCost = c;
        bestI = i;
      }
    }
    ordered.push(remaining.splice(bestI, 1)[0]);
  }
  return ordered;
}

async function run(cmd: string[], label: string): Promise<void> {
  const proc = Bun.spawn(cmd, { stdout: "ignore", stderr: "pipe" });
  const err = await new Response(proc.stderr).text();
  if ((await proc.exited) !== 0) {
    throw new Error(`${label} failed:\n${err.slice(-2000)}`);
  }
}

function renderMaster(ordered: PoolTrack[], xfade: number, outPath: string): string[] {
  const inputs = ordered.flatMap((t) => ["-i", takePath(t.ref, t.take)]);
  const parts: string[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const gain = (TARGET_LUFS - ordered[i].lufs).toFixed(2);
    parts.push(`[${i}:a]volume=${gain}dB[a${i}]`);
  }
  let prev = "[a0]";
  for (let i = 1; i < ordered.length; i++) {
    const out = i === ordered.length - 1 ? "[mix]" : `[x${i}]`;
    parts.push(`${prev}[a${i}]acrossfade=d=${xfade}:c1=qsin:c2=qsin${out}`);
    prev = `[x${i}]`;
  }
  parts.push(`[mix]alimiter=limit=0.89:level=false,aresample=48000[out]`);
  return [
    "ffmpeg", "-y", "-hide_banner", ...inputs,
    "-filter_complex", parts.join(";"),
    "-map", "[out]", "-c:a", "flac", outPath,
  ];
}

function pickLoopForTheme(theme: Theme): string | undefined {
  if (!existsSync(LOOPS_DIR)) return undefined;
  const loops = readdirSync(LOOPS_DIR).filter((f) => /\.(mp4|mov|webm)$/i.test(f));
  const match = loops.find((f) => theme.loopKeywords.some((k) => f.toLowerCase().includes(k)));
  return match ? join(LOOPS_DIR, match) : undefined;
}

export async function assemble(args: AssembleArgs): Promise<void> {
  const rng = new Rng(randomSeedString());
  let pool = await buildPool();
  if (pool.length === 0) {
    const s = poolStats(await loadSidecars());
    throw new Error(`no keepers in pool (${s.pending} takes pending triage — run: bun run triage)`);
  }

  let theme: Theme | undefined;
  if (args.theme) {
    theme = THEMES[args.theme];
    if (!theme) throw new Error(`unknown theme "${args.theme}" (themes: ${listThemes()})`);

    if (args.matchMood) {
      const compatible = pool.filter((t) =>
        themeCompatible(theme!, { style: t.style, mood: (t.ref.data.recipe as any).mood ?? "" }),
      );
      const compatibleS = compatible.reduce((s, t) => s + t.durationS, 0);
      if (compatibleS >= args.minutes * 60) {
        pool = compatible;
      } else {
        console.log(
          `note: only ${Math.floor(compatibleS / 60)} mood-matched keeper-minutes; ` +
            `filling the rest with neutral picks (top up with: bun run generate -- --theme ${theme.id})`,
        );
      }
    }

    if (!args.video && !args.audioOnly) {
      const loop = pickLoopForTheme(theme);
      if (loop) {
        console.log(`theme loop: ${loop}`);
        args.video = loop;
      }
    }
  }

  const title =
    args.title ??
    (theme
      ? rng.pick(theme.titles).replace("{min}", String(args.minutes))
      : "Smooth Jazz · Late Night Lounge");

  if (!args.audioOnly && !args.video) {
    console.log("note: no loop video found, producing audio-only master (pass --video or add themed loops to loops/)");
  }

  const targetS = args.minutes * 60;
  const isPriority =
    theme && args.matchMood
      ? (t: PoolTrack) =>
          themeCompatible(theme!, { style: t.style, mood: (t.ref.data.recipe as any).mood ?? "" })
      : undefined;
  const ordered = sequence(selectTracks(pool, targetS, args.xfade, rng, isPriority), rng);

  const setId = `${new Date().toISOString().slice(0, 10)}_${args.minutes}min_${randomSeedString().slice(0, 5)}`;
  const setDir = join(args.out, setId);
  mkdirSync(setDir, { recursive: true });

  // Timestamps: track i starts where the previous track began its crossfade.
  let cursor = 0;
  const entries = ordered.map((t, i) => {
    const startS = cursor;
    cursor += t.durationS - (i < ordered.length - 1 ? args.xfade : 0);
    const mm = Math.floor(startS / 60);
    const hh = Math.floor(mm / 60);
    const stamp = hh > 0
      ? `${hh}:${String(mm % 60).padStart(2, "0")}:${String(Math.floor(startS % 60)).padStart(2, "0")}`
      : `${mm}:${String(Math.floor(startS % 60)).padStart(2, "0")}`;
    return { t, stamp, startS };
  });
  const totalMin = Math.round(cursor / 60);

  console.log(`set ${setId}: ${ordered.length} tracks, ${totalMin} min`);
  for (const e of entries) {
    console.log(`  ${e.stamp.padStart(7)}  ${e.t.title}  (${e.t.bpm} BPM, ${e.t.keyScale}, ${e.t.style})`);
  }

  console.log("rendering master…");
  const masterPath = join(setDir, "master.flac");
  await run(renderMaster(ordered, args.xfade, masterPath), "master render");

  let finalPath = masterPath;
  if (!args.audioOnly && args.video) {
    console.log("muxing video…");
    // Loop the clip by concat stream-copy: no re-encode, runs in seconds.
    const probe = Bun.spawnSync([
      "ffprobe", "-v", "quiet", "-show_entries", "format=duration", "-of", "csv=p=0", args.video,
    ]);
    const loopDur = parseFloat(probe.stdout.toString().trim() || "10");
    const repeats = Math.ceil((cursor + 2) / loopDur);
    const listPath = join(setDir, "loop_list.txt");
    writeFileSync(listPath, Array(repeats).fill(`file '${args.video.replace(/'/g, "'\\''")}'`).join("\n"));

    finalPath = join(setDir, `${setId}.mp4`);
    await run(
      [
        "ffmpeg", "-y", "-hide_banner",
        "-f", "concat", "-safe", "0", "-i", listPath,
        "-i", masterPath,
        "-map", "0:v", "-map", "1:a",
        "-c:v", "copy", "-c:a", "aac", "-b:a", "256k",
        "-shortest", "-movflags", "+faststart",
        finalPath,
      ],
      "video mux",
    );
  }

  const tracklist = entries.map((e) => `${e.stamp} ${e.t.title}`).join("\n");
  const tagline =
    theme?.descriptionLine ?? `${totalMin} minutes of smooth jazz for working, studying, or unwinding.`;
  const seoParagraph =
    theme?.seoParagraph ??
    "Mellow piano jazz, warm upright bass, and soft brushed drums: relaxing instrumental background music for studying, working, reading, or unwinding.";
  const hashtags = (theme?.hashtags ?? ["#smoothjazz", "#relaxingjazz", "#jazzinstrumental"]).join(" ");
  const tags = theme?.tags ?? ["smooth jazz", "relaxing jazz", "jazz instrumental", "background music", "piano jazz"];

  writeFileSync(join(setDir, "tracklist.txt"), tracklist + "\n");
  writeFileSync(
    join(setDir, "description.txt"),
    `${tagline}\n\n${seoParagraph}\n\nTracklist:\n${tracklist}\n\n` +
      `New mixes regularly. Subscribe so the next one finds you.\n\n` +
      `All music on this channel is original and AI-assisted.\n\n${hashtags}\n`,
  );
  writeFileSync(join(setDir, "tags.txt"), tags.join(", ") + "\n");
  writeFileSync(
    join(setDir, "set.json"),
    JSON.stringify(
      {
        setId,
        title,
        theme: theme?.id ?? null,
        createdAt: new Date().toISOString(),
        minutes: totalMin,
        xfade: args.xfade,
        video: args.video ?? null,
        tracks: entries.map((e) => ({
          startS: Math.round(e.startS),
          title: e.t.title,
          file: e.t.take.file,
          slug: e.t.slug,
          bpm: e.t.bpm,
          keyScale: e.t.keyScale,
        })),
      },
      null,
      2,
    ),
  );

  // Record usage so future sets prefer fresh tracks.
  for (const t of ordered) {
    (t.take as any).usedInSets = [...((t.take as any).usedInSets ?? []), setId];
    await saveSidecar(t.ref);
  }

  console.log(`done: ${finalPath}`);
  console.log(`      ${join(setDir, "description.txt")}`);
}
