import type { Config, Context } from "@netlify/functions";

const CYRILLIC_RE = /[а-яёА-ЯЁ]/;
const QUALITY_TAG_RE = /\b(masterpiece|best quality|absurdres|highres|newest|very aesthetic)\b/i;

export interface PromptCheckResult {
  hasCyrillic: boolean;
  isShort: boolean;
  hasQualityTags: boolean;
  warnings: string[];
  suggestion: string | null;
}

export function checkPrompt(prompt: string): PromptCheckResult {
  const trimmed = prompt.trim();
  const hasCyrillic = CYRILLIC_RE.test(trimmed);
  const isShort = trimmed.length > 0 && trimmed.split(/[,\s]+/).filter(Boolean).length < 4;
  const hasQualityTags = QUALITY_TAG_RE.test(trimmed);
  const warnings: string[] = [];

  if (hasCyrillic) {
    warnings.push("В промпте осталась кириллица — Hassaku XL лучше понимает английский.");
  }
  if (isShort) {
    warnings.push("Короткий промпт: добавь детали по стилю, освещению и композиции.");
  }
  if (!hasQualityTags && trimmed.length > 0) {
    warnings.push("Нет тегов качества Illustrious (например: masterpiece, best quality, absurdres).");
  }

  return {
    hasCyrillic,
    isShort,
    hasQualityTags,
    warnings,
    suggestion:
      trimmed && !hasQualityTags ? `masterpiece, best quality, absurdres, ${trimmed}` : null,
  };
}

async function translateRuToEn(text: string): Promise<{ translated: string; provider: string }> {
  const openAiKey = Netlify.env.get("OPENAI_API_KEY");
  if (openAiKey) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openAiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content:
              "Translate the Russian image generation prompt into concise, natural English tags/phrases suitable for Hassaku XL (Illustrious SDXL). Return ONLY the translated English prompt with no explanations or quotes.",
          },
          { role: "user", content: text },
        ],
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const out = data.choices?.[0]?.message?.content?.trim();
      if (out) {
        return { translated: out, provider: "openai" };
      }
    }
  }

  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=ru|en`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) {
    throw new Error(`Translation service returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    responseData?: { translatedText?: string };
  };
  const translated = data.responseData?.translatedText?.trim();
  if (!translated) {
    throw new Error("Empty translation response");
  }
  return { translated, provider: "mymemory" };
}

export default async (req: Request, _context: Context) => {
  let body: { text?: string; addQualityTags?: boolean };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) {
    return Response.json({ error: "Prompt text is empty" }, { status: 400 });
  }

  const needsTranslation = CYRILLIC_RE.test(text);
  let translated = text;
  let provider = "none";

  if (needsTranslation) {
    try {
      const result = await translateRuToEn(text);
      translated = result.translated;
      provider = result.provider;
    } catch (err) {
      console.error("Translation error:", err);
      return Response.json(
        {
          error: "Не удалось перевести промпт. Попробуй ввести его на английском.",
          original: text,
          check: checkPrompt(text),
        },
        { status: 502 },
      );
    }
  }

  if (body.addQualityTags && !QUALITY_TAG_RE.test(translated)) {
    translated = `masterpiece, best quality, absurdres, ${translated}`;
  }

  return Response.json({
    original: text,
    translated,
    wasTranslated: needsTranslation,
    provider,
    check: checkPrompt(translated),
  });
};

export const config: Config = {
  path: "/api/translate",
  method: "POST",
};
