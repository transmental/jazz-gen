// Minimal client for the local ACE-Step REST API.

const API = process.env.ACESTEP_API_URL ?? "http://127.0.0.1:8001";

export interface GenerationTake {
  file: string; // /v1/audio?path=... url
  seed_value: string;
  metas?: Record<string, unknown>;
  dit_model?: string;
  lm_model?: string;
  generation_info?: string;
}

export async function checkHealth(): Promise<{ ok: boolean; llm: boolean }> {
  try {
    const res = await fetch(`${API}/health`, { signal: AbortSignal.timeout(3000) });
    const body = (await res.json()) as any;
    return { ok: body?.data?.status === "ok", llm: !!body?.data?.llm_initialized };
  } catch {
    return { ok: false, llm: false };
  }
}

export async function releaseTask(payload: Record<string, unknown>): Promise<string> {
  const res = await fetch(`${API}/release_task`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`release_task HTTP ${res.status}: ${await res.text()}`);
  const body = (await res.json()) as any;
  const taskId = body?.data?.task_id ?? body?.data?.taskId;
  if (!taskId) throw new Error(`release_task returned no task_id: ${JSON.stringify(body)}`);
  return taskId;
}

export async function waitForResult(
  taskId: string,
  opts: { pollMs?: number; timeoutMs?: number; onPoll?: (elapsedS: number) => void } = {},
): Promise<GenerationTake[]> {
  const pollMs = opts.pollMs ?? 10_000;
  const timeoutMs = opts.timeoutMs ?? 20 * 60_000;
  const start = Date.now();

  while (true) {
    if (Date.now() - start > timeoutMs) throw new Error(`task ${taskId} timed out`);
    await Bun.sleep(pollMs);

    const res = await fetch(`${API}/query_result`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ task_id_list: [taskId] }),
    });
    if (!res.ok) continue; // transient; keep polling
    const body = (await res.json()) as any;
    const entry = body?.data?.[0];
    if (!entry) continue;

    if (entry.status === 2) {
      throw new Error(`task ${taskId} failed: ${JSON.stringify(entry).slice(0, 500)}`);
    }
    if (entry.status === 1) {
      const takes = typeof entry.result === "string" ? JSON.parse(entry.result) : entry.result;
      if (!Array.isArray(takes) || takes.length === 0) {
        throw new Error(`task ${taskId} succeeded but returned no takes`);
      }
      return takes as GenerationTake[];
    }
    opts.onPoll?.(Math.round((Date.now() - start) / 1000));
  }
}

export async function downloadTake(fileUrl: string, destPath: string): Promise<void> {
  const res = await fetch(`${API}${fileUrl}`);
  if (!res.ok) throw new Error(`audio download HTTP ${res.status} for ${fileUrl}`);
  await Bun.write(destPath, await res.arrayBuffer());
}
