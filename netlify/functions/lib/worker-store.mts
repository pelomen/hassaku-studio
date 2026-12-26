import { getStore } from "@netlify/blobs";

export interface WorkerRecord {
  url: string;
  gpu?: string;
  model?: string;
  registeredAt: string;
}

const STORE_NAME = "hassaku-worker";
const WORKER_KEY = "active-worker";

export function normalizeWorkerUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export async function getActiveWorker(): Promise<WorkerRecord | null> {
  const envUrl = Netlify.env.get("WORKER_URL");
  if (envUrl) {
    const normalized = normalizeWorkerUrl(envUrl);
    if (normalized) {
      return {
        url: normalized,
        gpu: "configured via WORKER_URL",
        registeredAt: new Date().toISOString(),
      };
    }
  }

  const store = getStore({ name: STORE_NAME, consistency: "strong" });
  const record = (await store.get(WORKER_KEY, {
    type: "json",
  })) as WorkerRecord | null;

  if (!record || typeof record.url !== "string") {
    return null;
  }

  const normalized = normalizeWorkerUrl(record.url);
  if (!normalized) {
    return null;
  }

  return {
    ...record,
    url: normalized,
  };
}

export async function saveActiveWorker(record: WorkerRecord): Promise<void> {
  const store = getStore({ name: STORE_NAME, consistency: "strong" });
  await store.setJSON(WORKER_KEY, record);
}

export function getBearerOrHeaderSecret(req: Request): string | null {
  const headerSecret = req.headers.get("x-worker-secret");
  if (headerSecret) return headerSecret.trim();

  const auth = req.headers.get("authorization");
  if (auth && auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }

  return null;
}

export function secretsMatch(provided: string | null, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  if (provided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < provided.length; i++) {
    diff |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}
