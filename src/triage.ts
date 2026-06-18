// Keyboard-driven listen/keep/reject triage over the untriaged pool.
//
//   k keep    r reject    space restart playback    n skip for now
//   f forward 20s         q quit
//
// Verdicts are written to sidecars; rejected audio moves to library/_rejected/.

import { loadSidecars, saveSidecar, moveTakeFile, takePath, poolStats, REJECTED_DIR } from "./library";
import type { SidecarRef, TakeRecord } from "./library";

interface Pending {
  ref: SidecarRef;
  take: TakeRecord;
}

let player: ReturnType<typeof Bun.spawn> | null = null;

function play(path: string, offsetS = 0): void {
  stop();
  // afplay has no seek flag; trim via -t is end-limit only, so for forward
  // seeks we re-launch through ffplay when available, else restart.
  player = Bun.spawn(
    offsetS > 0
      ? ["ffplay", "-nodisp", "-autoexit", "-loglevel", "quiet", "-ss", String(offsetS), path]
      : ["afplay", path],
    { stdout: "ignore", stderr: "ignore" },
  );
}

function stop(): void {
  try {
    player?.kill();
  } catch {}
  player = null;
}

async function readKeys(onKey: (k: string) => Promise<boolean>): Promise<void> {
  process.stdin.setRawMode(true);
  process.stdin.resume();
  await new Promise<void>((resolve) => {
    let busy = false;
    const cleanup = () => {
      process.stdin.off("data", handler);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      resolve();
    };
    const handler = (chunk: Buffer) => {
      if (busy) return; // ignore keys while a verdict is being written
      const k = chunk.toString();
      if (k === "\u0003") return cleanup(); // ctrl-c
      busy = true;
      onKey(k)
        .then((cont) => {
          busy = false;
          if (!cont) cleanup();
        })
        .catch((err) => {
          console.error(err);
          busy = false;
          cleanup();
        });
    };
    process.stdin.on("data", handler);
  });
}

export async function triage(): Promise<void> {
  if (!process.stdin.isTTY) {
    console.error("triage needs an interactive terminal");
    process.exit(1);
  }

  const refs = await loadSidecars();
  const queue: Pending[] = [];
  for (const ref of refs) {
    for (const take of ref.data.takes) {
      if (take.verdict === undefined) queue.push({ ref, take });
    }
  }

  if (queue.length === 0) {
    console.log("Nothing to triage — pool is clean.");
    const s = poolStats(refs);
    console.log(`keepers: ${s.keep} takes / ${s.keepMinutes} min`);
    return;
  }

  console.log(`${queue.length} takes to triage.`);
  console.log("[k]eep  [r]eject  [space] restart  [f]orward 20s  [n]ext  [q]uit\n");

  let i = 0;
  let offset = 0;

  const show = (p: Pending) => {
    const r = p.ref.data.recipe as any;
    const lufs = p.take.stats?.integratedLufs ?? "?";
    console.log(
      `\n[${i + 1}/${queue.length}] ${p.take.file}\n` +
        `    ${r.stylePhrase} · ${r.bpm} BPM · ${r.keyScale} · solos: ${(r.solos ?? []).join(", ")} · ${lufs} LUFS`,
    );
    offset = 0;
    play(takePath(p.ref, p.take));
  };

  const verdict = async (p: Pending, v: "keep" | "reject") => {
    p.take.verdict = v;
    p.take.verdictAt = new Date().toISOString();
    if (v === "reject") moveTakeFile(p.ref, p.take, REJECTED_DIR);
    await saveSidecar(p.ref);
    console.log(v === "keep" ? "    ✓ kept" : "    ✗ rejected");
  };

  process.on("exit", stop);
  process.on("SIGINT", () => {
    stop();
    process.exit(130);
  });

  show(queue[i]);

  await readKeys(async (k) => {
    const cur = queue[i];
    if (k === "q") return false;
    if (k === " ") {
      offset = 0;
      play(takePath(cur.ref, cur.take));
      return true;
    }
    if (k === "f") {
      offset += 20;
      play(takePath(cur.ref, cur.take), offset);
      return true;
    }
    if (k === "k" || k === "r" || k === "n") {
      if (k !== "n") await verdict(cur, k === "k" ? "keep" : "reject");
      else console.log("    → skipped");
      i++;
      if (i >= queue.length) {
        console.log("\nTriage complete.");
        return false;
      }
      show(queue[i]);
    }
    return true;
  }).finally(stop);

  const s = poolStats(await loadSidecars());
  console.log(`\nPool: ${s.keep} keepers (${s.keepMinutes} min) · ${s.pending} pending · ${s.reject} rejected`);
}
