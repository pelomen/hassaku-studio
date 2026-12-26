import type { Config, Context } from "@netlify/functions";
import {
  getBearerOrHeaderSecret,
  normalizeWorkerUrl,
  saveActiveWorker,
  secretsMatch,
} from "./lib/worker-store.mts";

export default async (req: Request, _context: Context) => {
  const expectedSecret = Netlify.env.get("WORKER_SECRET");
  if (!expectedSecret) {
    return Response.json(
      { error: "WORKER_SECRET is not configured on Netlify." },
      { status: 500 },
    );
  }

  const provided = getBearerOrHeaderSecret(req);
  if (!secretsMatch(provided, expectedSecret)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { url?: string; gpu?: string; model?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.url || typeof body.url !== "string") {
    return Response.json({ error: "Missing required field: url" }, { status: 400 });
  }

  const normalized = normalizeWorkerUrl(body.url);
  if (!normalized || !normalized.startsWith("https://")) {
    return Response.json(
      { error: "Worker url must be a valid https:// URL" },
      { status: 400 },
    );
  }

  const record = {
    url: normalized,
    gpu: typeof body.gpu === "string" ? body.gpu.slice(0, 160) : undefined,
    model: typeof body.model === "string" ? body.model.slice(0, 160) : undefined,
    registeredAt: new Date().toISOString(),
  };

  try {
    await saveActiveWorker(record);
    return Response.json({ ok: true, worker: record });
  } catch (err) {
    console.error("Failed to save worker record:", err);
    return Response.json(
      { error: "Failed to persist worker URL in Netlify Blobs" },
      { status: 500 },
    );
  }
};

export const config: Config = {
  path: "/api/register-worker",
  method: "POST",
};
