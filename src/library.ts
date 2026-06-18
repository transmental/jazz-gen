// Library pool helpers: every generated take lives in library/<date>/ with a
// sidecar JSON. Verdicts (keep / reject / quarantined) are recorded in the
// sidecar; rejected and quarantined files are moved out of the main pool.

import { readdirSync, existsSync, mkdirSync, renameSync } from "node:fs";
import { join, basename } from "node:path";

export const LIBRARY_DIR = join(import.meta.dir, "..", "library");
export const REJECTED_DIR = join(LIBRARY_DIR, "_rejected");
export const QUARANTINE_DIR = join(LIBRARY_DIR, "_quarantine");

export type Verdict = "keep" | "reject" | "quarantined" | undefined;

export interface TakeRecord {
  file: string;
  seedValue?: string;
  stats?: { integratedLufs: number | null; durationS: number | null };
  qcFlags?: string[];
  verdict?: Verdict;
  verdictAt?: string;
}

export interface Sidecar {
  slug: string;
  createdAt: string;
  recipe: Record<string, unknown>;
  prompt: string;
  takes: TakeRecord[];
  [k: string]: unknown;
}

export interface SidecarRef {
  path: string;
  dir: string;
  data: Sidecar;
}

export function dateDirs(): string[] {
  if (!existsSync(LIBRARY_DIR)) return [];
  return readdirSync(LIBRARY_DIR)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()
    .map((d) => join(LIBRARY_DIR, d));
}

export async function loadSidecars(): Promise<SidecarRef[]> {
  const refs: SidecarRef[] = [];
  for (const dir of dateDirs()) {
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
      const path = join(dir, f);
      refs.push({ path, dir, data: (await Bun.file(path).json()) as Sidecar });
    }
  }
  return refs;
}

export async function saveSidecar(ref: SidecarRef): Promise<void> {
  await Bun.write(ref.path, JSON.stringify(ref.data, null, 2));
}

// Move a take's audio file out of the pool (reject/quarantine).
export function moveTakeFile(ref: SidecarRef, take: TakeRecord, destRoot: string): void {
  const src = join(ref.dir, take.file);
  if (!existsSync(src)) return;
  const destDir = join(destRoot, basename(ref.dir));
  mkdirSync(destDir, { recursive: true });
  renameSync(src, join(destDir, take.file));
}

export function takePath(ref: SidecarRef, take: TakeRecord): string {
  return join(ref.dir, take.file);
}

export interface PoolStats {
  pending: number;
  keep: number;
  reject: number;
  quarantined: number;
  keepMinutes: number;
}

export function poolStats(refs: SidecarRef[]): PoolStats {
  const s: PoolStats = { pending: 0, keep: 0, reject: 0, quarantined: 0, keepMinutes: 0 };
  for (const ref of refs) {
    for (const t of ref.data.takes) {
      if (t.verdict === "keep") {
        s.keep++;
        s.keepMinutes += (t.stats?.durationS ?? 0) / 60;
      } else if (t.verdict === "reject") s.reject++;
      else if (t.verdict === "quarantined") s.quarantined++;
      else s.pending++;
    }
  }
  s.keepMinutes = Math.round(s.keepMinutes * 10) / 10;
  return s;
}
