import type { Config, Context } from "@netlify/functions";
import { getActiveWorker } from "./lib/worker-store.mts";

export default async (_req: Request, _context: Context) => {
  let worker;
  try {
    worker = await getActiveWorker();
  } catch (err) {
    console.error("Failed to load worker from Blobs:", err);
    return Response.json({
      online: false,
      status: "GPU offline",
      urlConfigured: false,
      error: "Worker registry unavailable",
    });
  }

  if (!worker) {
    return Response.json({
      online: false,
      status: "GPU offline",
      urlConfigured: false,
      error: "No Colab worker registered yet",
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(`${worker.url}/health`, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });

    if (!res.ok) {
      return Response.json({
        online: false,
        status: "GPU offline",
        urlConfigured: true,
        registeredAt: worker.registeredAt,
        error: `Worker responded with HTTP ${res.status}`,
      });
    }

    const health = (await res.json().catch(() => ({}))) as {
      status?: string;
      gpu?: string;
      model?: string;
      vram_total_gb?: number;
      vram_free_gb?: number;
      ready?: boolean;
    };

    const isReady = health.ready !== false;

    return Response.json({
      online: isReady,
      status: isReady ? "GPU online" : "Loading model",
      urlConfigured: true,
      gpu: health.gpu ?? worker.gpu ?? null,
      model: health.model ?? worker.model ?? "Hassaku XL (Illustrious v3.4)",
      vramTotalGb: health.vram_total_gb ?? null,
      vramFreeGb: health.vram_free_gb ?? null,
      registeredAt: worker.registeredAt,
    });
  } catch (err) {
    const reason =
      err instanceof Error && err.name === "AbortError"
        ? "Worker health check timed out"
        : "Unable to reach Colab tunnel";

    return Response.json({
      online: false,
      status: "GPU offline",
      urlConfigured: true,
      registeredAt: worker.registeredAt,
      error: reason,
    });
  } finally {
    clearTimeout(timeout);
  }
};

export const config: Config = {
  path: "/api/status",
  method: "GET",
};
