// jazzgen: seeded recipe engine + ACE-Step generation.
//
//   bun src/cli.ts generate                  one track, random recipe seed
//   bun src/cli.ts generate --count 5        five tracks
//   bun src/cli.ts generate --seed foo       reproducible recipe draw
//   bun src/cli.ts generate --dry-run        print recipe + prompt, no generation
//   bun src/cli.ts generate --duration 140-220
//   bun src/cli.ts generate --sde            stochastic sampler
//   bun src/cli.ts generate --no-thinking    skip LM structure planning

import { mkdirSync, renameSync } from "node:fs";
import { join, basename } from "node:path";
import { Rng, randomSeedString } from "./rng";
import { drawRecipe, buildPrompt, type Recipe } from "./recipe";
import { checkHealth, releaseTask, waitForResult, downloadTake } from "./acestep";
import { measure, qcFlags } from "./audio";
import { loadSidecars, poolStats, QUARANTINE_DIR } from "./library";
import { triage } from "./triage";
import { assemble, type AssembleArgs } from "./assemble";
import { THEMES, listThemes, type Theme } from "./themes";

const LM_MODEL = "acestep-5Hz-lm-0.6B";

interface Args {
  count: number;
  seed?: string;
  dryRun: boolean;
  duration: [number, number];
  out: string;
  sde: boolean;
  thinking: boolean;
  theme?: Theme;
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    count: 1,
    dryRun: false,
    duration: [140, 220],
    out: join(import.meta.dir, "..", "library"),
    sde: false,
    thinking: true,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--count") args.count = parseInt(argv[++i]);
    else if (a === "--seed") args.seed = argv[++i];
    else if (a === "--dry-run") args.dryRun = true;
    else if (a === "--sde") args.sde = true;
    else if (a === "--no-thinking") args.thinking = false;
    else if (a === "--out") args.out = argv[++i];
    else if (a === "--theme") {
      const id = argv[++i];
      args.theme = THEMES[id];
      if (!args.theme) throw new Error(`unknown theme "${id}" (themes: ${listThemes()})`);
    }
    else if (a === "--duration") {
      const m = argv[++i].match(/^(\d+)-(\d+)$/);
      if (!m) throw new Error("--duration expects MIN-MAX, e.g. 140-220");
      args.duration = [parseInt(m[1]), parseInt(m[2])];
    } else throw new Error(`unknown arg: ${a}`);
  }
  if (!Number.isInteger(args.count) || args.count < 1) throw new Error("--count must be >= 1");
  if (args.duration[0] < 1 || args.duration[0] > args.duration[1]) {
    throw new Error("--duration expects MIN-MAX with 1 <= MIN <= MAX");
  }
  return args;
}

function slugFor(recipe: Recipe, date: string): string {
  const key = recipe.keyScale.toLowerCase().replace(" ", "");
  return `${date}_${recipe.style}_${key}_${recipe.bpm}bpm_${recipe.recipeSeed.replace(/[^a-z0-9]/gi, "")}`;
}

async function generateOne(recipe: Recipe, args: Args, dayDir: string): Promise<void> {
  const prompt = buildPrompt(recipe);
  const date = new Date().toISOString().slice(0, 10);
  const slug = slugFor(recipe, date);

  console.log(`\n┌─ ${slug}`);
  console.log(`│ ${recipe.stylePhrase} · ${recipe.ensemble} · ${recipe.bpm} BPM · ${recipe.keyScale} · ${recipe.duration}s`);
  console.log(`│ solos: ${recipe.solos.join(", ")} · mood: ${recipe.mood}`);
  console.log(`│ prompt: ${prompt}`);

  if (args.dryRun) {
    console.log(`└─ dry run, skipping generation`);
    return;
  }

  const payload: Record<string, unknown> = {
    prompt,
    lyrics: "",
    bpm: recipe.bpm,
    key_scale: recipe.keyScale,
    time_signature: recipe.timeSignature,
    audio_duration: recipe.duration,
    audio_format: "flac",
    thinking: args.thinking,
    lm_model_path: LM_MODEL,
    lm_temperature: recipe.lmTemperature,
    ...(args.sde ? { infer_method: "sde" } : {}),
  };

  const started = Date.now();
  const taskId = await releaseTask(payload);
  console.log(`│ task ${taskId}`);

  const takes = await waitForResult(taskId, {
    onPoll: (s) => process.stdout.write(`\r│ generating… ${s}s`),
  });
  const genS = Math.round((Date.now() - started) / 1000);
  console.log(`\r│ generated ${takes.length} take(s) in ${genS}s`);

  const sidecar: Record<string, unknown> = {
    slug,
    createdAt: new Date().toISOString(),
    recipe,
    prompt,
    payload,
    generationSeconds: genS,
    takes: [] as unknown[],
  };

  const letters = "abcdefgh";
  for (let i = 0; i < takes.length; i++) {
    const take = takes[i];
    const fileName = `${slug}__${letters[i] ?? i}.flac`;
    const dest = join(dayDir, fileName);
    await downloadTake(take.file, dest);

    const stats = await measure(dest);
    const flags = qcFlags(stats, recipe.duration);

    // Technical defects skip triage entirely: quarantine the file now.
    const quarantined = flags.length > 0;
    if (quarantined) {
      const qDir = join(QUARANTINE_DIR, basename(dayDir));
      mkdirSync(qDir, { recursive: true });
      renameSync(dest, join(qDir, fileName));
    }

    (sidecar.takes as unknown[]).push({
      file: fileName,
      seedValue: take.seed_value,
      ditModel: take.dit_model,
      lmModel: take.lm_model,
      stats,
      qcFlags: flags,
      ...(quarantined ? { verdict: "quarantined", verdictAt: new Date().toISOString() } : {}),
    });
    console.log(
      `│ ${fileName}  ${stats.integratedLufs ?? "?"} LUFS  ${Math.round(stats.durationS ?? 0)}s${
        quarantined ? `  ⚠ QUARANTINED: ${flags.join(",")}` : ""
      }`,
    );
  }

  await Bun.write(join(dayDir, `${slug}.json`), JSON.stringify(sidecar, null, 2));
  console.log(`└─ done`);
}

async function status(): Promise<void> {
  const s = poolStats(await loadSidecars());
  console.log(`keepers:     ${s.keep} takes · ${s.keepMinutes} min of music`);
  console.log(`pending:     ${s.pending} takes awaiting triage`);
  console.log(`rejected:    ${s.reject}`);
  console.log(`quarantined: ${s.quarantined}`);
  for (const target of [45, 60, 90, 120]) {
    const ok = s.keepMinutes >= target;
    console.log(`  ${ok ? "✓" : "✗"} ${target}-min set ${ok ? "ready" : `needs ${Math.ceil(target - s.keepMinutes)} more keeper-minutes`}`);
  }
}

function parseAssembleArgs(argv: string[]): AssembleArgs {
  const args: AssembleArgs = {
    minutes: 60,
    audioOnly: false,
    xfade: 6,
    matchMood: false,
    out: join(import.meta.dir, "..", "sets"),
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--minutes") args.minutes = parseInt(argv[++i]);
    else if (a === "--video") args.video = argv[++i];
    else if (a === "--audio-only") args.audioOnly = true;
    else if (a === "--xfade") args.xfade = parseFloat(argv[++i]);
    else if (a === "--title") args.title = argv[++i];
    else if (a === "--theme") args.theme = argv[++i];
    else if (a === "--match-mood") args.matchMood = true;
    else if (a === "--out") args.out = argv[++i];
    else throw new Error(`unknown arg: ${a}`);
  }
  if (!Number.isInteger(args.minutes) || args.minutes < 5) throw new Error("--minutes must be >= 5");
  if (!Number.isFinite(args.xfade) || args.xfade < 0) throw new Error("--xfade must be a number >= 0");
  return args;
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === "triage") return triage();
  if (cmd === "status") return status();
  if (cmd === "assemble") return assemble(parseAssembleArgs(rest));
  if (cmd !== "generate") {
    console.error("usage: bun src/cli.ts <generate|triage|status|assemble>");
    console.error("  generate [--count N] [--seed STR] [--dry-run] [--duration MIN-MAX] [--sde] [--no-thinking] [--out DIR]");
    console.error("  assemble [--minutes 60] [--video loop.mp4] [--audio-only] [--xfade 6] [--title STR] [--out DIR]");
    process.exit(1);
  }
  const args = parseArgs(rest);

  if (!args.dryRun) {
    const health = await checkHealth();
    if (!health.ok) {
      console.error("ACE-Step API is not responding on port 8001.");
      console.error("Start it with: ./scripts/start-server.sh");
      process.exit(1);
    }
    if (args.thinking && !health.llm) {
      console.error("Server is up but the LM is not initialized; thinking mode needs it.");
      console.error("Restart via ./scripts/start-server.sh (sets ACESTEP_INIT_LLM=true).");
      process.exit(1);
    }
  }

  const date = new Date().toISOString().slice(0, 10);
  const dayDir = join(args.out, date);
  if (!args.dryRun) mkdirSync(dayDir, { recursive: true });

  for (let i = 0; i < args.count; i++) {
    // One root seed yields a deterministic chain of per-track seeds.
    const trackSeed = args.seed
      ? args.count === 1 ? args.seed : `${args.seed}:${i}`
      : randomSeedString();
    const recipe = drawRecipe(new Rng(trackSeed), args.duration, args.theme);
    await generateOne(recipe, args, dayDir);
  }
}

main().catch((err) => {
  console.error(`\nerror: ${err.message}`);
  process.exit(1);
});
