import type { Config, Context } from "@netlify/functions";
import { getActiveWorker } from "./lib/worker-store.mts";

type Mode = "txt2img" | "img2img" | "inpainting";

interface GenerateRequest {
  mode?: Mode;
  prompt?: string;
  negative_prompt?: string;
  steps?: number;
  cfg_scale?: number;
  width?: number;
  height?: number;
  denoising_strength?: number;
  mask_blur?: number;
  sampler_name?: string;
  seed?: number;
  image?: string;
  mask?: string;
}

const MODE_ENDPOINT: Record<Mode, string> = {
  txt2img: "/txt2img",
  img2img: "/img2img",
  inpainting: "/inpaint",
};

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export default async (req: Request, _context: Context) => {
  let body: GenerateRequest;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const mode: Mode =
    body.mode === "img2img" || body.mode === "inpainting" ? body.mode : "txt2img";

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt) {
    return Response.json({ error: "Positive prompt is required" }, { status: 400 });
  }

  if ((mode === "img2img" || mode === "inpainting") && !body.image) {
    return Response.json(
      { error: `Source image is required for ${mode} mode` },
      { status: 400 },
    );
  }
  if (mode === "inpainting" && !body.mask) {
    return Response.json(
      { error: "Mask image is required for inpainting mode" },
      { status: 400 },
    );
  }

  const worker = await getActiveWorker();
  if (!worker) {
    return Response.json(
      {
        error: "GPU offline — Colab воркер ещё не зарегистрирован.",
        status: "GPU offline",
      },
      { status: 503 },
    );
  }

  const payload = {
    prompt,
    negative_prompt:
      typeof body.negative_prompt === "string" ? body.negative_prompt.trim() : "",
    steps: Math.round(clamp(body.steps, 1, 80, 28)),
    cfg_scale: clamp(body.cfg_scale, 1, 20, 6),
    width: Math.round(clamp(body.width, 512, 1536, 832) / 8) * 8,
    height: Math.round(clamp(body.height, 512, 1536, 1216) / 8) * 8,
    denoising_strength: clamp(body.denoising_strength, 0.05, 1.0, 0.65),
    mask_blur: Math.round(clamp(body.mask_blur, 0, 64, 8)),
    sampler_name:
      typeof body.sampler_name === "string" && body.sampler_name.trim()
        ? body.sampler_name.trim()
        : "Euler a",
    seed: Number.isFinite(Number(body.seed)) ? Math.trunc(Number(body.seed)) : -1,
    ...(mode !== "txt2img" ? { image: body.image } : {}),
    ...(mode === "inpainting" ? { mask: body.mask } : {}),
  };

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  const workerSecret = Netlify.env.get("WORKER_SECRET");
  if (workerSecret) {
    headers["x-worker-secret"] = workerSecret;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 55000);

  try {
    const res = await fetch(`${worker.url}${MODE_ENDPOINT[mode]}`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const contentType = res.headers.get("content-type") ?? "";
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return Response.json(
        {
          error: `Worker error (HTTP ${res.status}): ${errText.slice(0, 300)}`,
          status: res.status === 502 || res.status === 503 ? "GPU offline" : "Worker error",
        },
        { status: res.status >= 500 ? 503 : res.status },
      );
    }

    if (contentType.startsWith("image/")) {
      const buf = await res.arrayBuffer();
      const b64 = Buffer.from(buf).toString("base64");
      return Response.json({
        image: `data:${contentType};base64,${b64}`,
        seed: payload.seed,
        mode,
      });
    }

    const data = await res.json();
    return Response.json(data);
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "AbortError";
    return Response.json(
      {
        error: timedOut
          ? "Генерация превысила лимит ожидания (55 сек). Попробуй меньше steps или меньшее разрешение."
          : "GPU offline — не удалось подключиться к Colab-воркеру.",
        status: timedOut ? "Timeout" : "GPU offline",
      },
      { status: timedOut ? 504 : 503 },
    );
  } finally {
    clearTimeout(timeout);
  }
};

export const config: Config = {
  path: "/api/generate",
  method: "POST",
};
