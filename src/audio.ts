// Audio QC measurements via ffmpeg (loudness, clipping headroom, duration).

export interface AudioStats {
  integratedLufs: number | null;
  loudnessRange: number | null;
  truePeakDb: number | null;
  durationS: number | null;
}

export async function measure(filePath: string): Promise<AudioStats> {
  const proc = Bun.spawn(
    ["ffmpeg", "-hide_banner", "-nostats", "-i", filePath, "-af", "ebur128=peak=true", "-f", "null", "-"],
    { stderr: "pipe", stdout: "ignore" },
  );
  const err = await new Response(proc.stderr).text();
  await proc.exited;

  const summary = err.slice(err.lastIndexOf("Summary:"));
  const grab = (re: RegExp): number | null => {
    const m = summary.match(re);
    return m ? parseFloat(m[1]) : null;
  };

  const durMatch = err.match(/Duration: (\d+):(\d+):([\d.]+)/);
  const durationS = durMatch
    ? parseInt(durMatch[1]) * 3600 + parseInt(durMatch[2]) * 60 + parseFloat(durMatch[3])
    : null;

  return {
    integratedLufs: grab(/I:\s+(-?[\d.]+) LUFS/),
    loudnessRange: grab(/LRA:\s+(-?[\d.]+) LU/),
    truePeakDb: grab(/Peak:\s+(-?[\d.]+) dBFS/),
    durationS,
  };
}

// Cheap QC gate: flags rather than hard failures; curation decides.
export function qcFlags(stats: AudioStats, expectedDurationS: number): string[] {
  const flags: string[] = [];
  if (stats.integratedLufs !== null) {
    if (stats.integratedLufs < -22) flags.push("very_quiet");
    if (stats.integratedLufs > -9) flags.push("very_loud");
  }
  if (stats.truePeakDb !== null && stats.truePeakDb > -0.3) flags.push("possible_clipping");
  if (stats.durationS !== null && Math.abs(stats.durationS - expectedDurationS) > 15) {
    flags.push("duration_mismatch");
  }
  return flags;
}
