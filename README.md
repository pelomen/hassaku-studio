# Hassaku Studio — Illustrious v3.4 (Netlify + Google Colab)

Минималистичное монохромное веб-приложение для генерации и редактирования изображений (`txt2img`, `img2img`, `inpainting`) на базе **Hassaku XL (Illustrious v3.4)**.

- **Фронтенд:** `public/` (`#000000` / `#FFFFFF`, `1px` бордеры, `Inter` / `Geist Mono`, canvas-маска для инпейнтинга, автоперевод RU → EN и проверка промпта).
- **Бэкенд:** `netlify/functions/` (`register-worker`, `status`, `generate`, `translate`) с хранением активного URL воркера в `@netlify/blobs`.
- **GPU-воркер:** `colab/hassaku_worker.ipynb` (FastAPI + `diffusers` + Cloudflare Tunnel + авто-регистрация в `/api/register-worker`).

## Переменные окружения (Netlify)

Задай в Netlify UI (**Site configuration → Environment variables**) или через `netlify env:set`:

- `WORKER_SECRET` — длинная случайная строка (обязательно, должна совпадать с Colab Secrets).
- `WORKER_URL` *(опционально)* — ручной override URL воркера.
- `OPENAI_API_KEY` *(опционально)* — для более точного RU → EN перевода промптов (без ключа используется бесплатный fallback MyMemory).

## Colab Secrets

В ноутбуке `colab/hassaku_worker.ipynb` добавь секреты (иконка ключа слева):

- `WORKER_SECRET`
- `NETLIFY_BASE_URL` (например `https://your-site.netlify.app`)
- `CIVITAI_TOKEN` (если Civitai требует авторизацию для скачивания модели)
- `MODEL_DOWNLOAD_URL` *(опционально, прямая ссылка на `.safetensors`)*

## Деплой на Netlify

1. Запушь папку на GitHub и подключи репозиторий в Netlify (либо используй Netlify CLI: `netlify deploy --prod`).
2. Добавь `WORKER_SECRET` в Environment variables и сделай redeploy.
3. Открой `colab/hassaku_worker.ipynb` в Google Colab, выбери **T4 GPU**, добавь секреты и нажми **Run all**.
4. Открой сайт — статус переключится на `GPU online`.
