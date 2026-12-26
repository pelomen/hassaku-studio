const DEFAULT_NEGATIVE =
  "lowres, bad anatomy, bad hands, text, error, missing fingers, extra digit, fewer digits, cropped, worst quality, low quality, normal quality, jpeg artifacts, signature, watermark, username, blurry";

const CYRILLIC_RE = /[а-яёА-ЯЁ]/;

const state = {
  mode: "txt2img",
  online: false,
  sourceDataUrl: null,
  lastResultDataUrl: null,
  maskTool: "draw",
  isDrawing: false,
  lastPoint: null,
  history: [],
};

const els = {
  modeBtns: Array.from(document.querySelectorAll(".mode-btn")),
  presetBtns: Array.from(document.querySelectorAll(".preset-btn")),
  statusDot: document.getElementById("statusDot"),
  statusText: document.getElementById("statusText"),
  refreshStatusBtn: document.getElementById("refreshStatusBtn"),
  promptInput: document.getElementById("promptInput"),
  negativeInput: document.getElementById("negativeInput"),
  translateBtn: document.getElementById("translateBtn"),
  qualityTagsBtn: document.getElementById("qualityTagsBtn"),
  resetNegBtn: document.getElementById("resetNegBtn"),
  autoTranslateCheck: document.getElementById("autoTranslateCheck"),
  promptCheck: document.getElementById("promptCheck"),
  widthInput: document.getElementById("widthInput"),
  heightInput: document.getElementById("heightInput"),
  stepsInput: document.getElementById("stepsInput"),
  stepsVal: document.getElementById("stepsVal"),
  cfgInput: document.getElementById("cfgInput"),
  cfgVal: document.getElementById("cfgVal"),
  denoiseInput: document.getElementById("denoiseInput"),
  denoiseVal: document.getElementById("denoiseVal"),
  maskBlurInput: document.getElementById("maskBlurInput"),
  maskBlurVal: document.getElementById("maskBlurVal"),
  samplerSelect: document.getElementById("samplerSelect"),
  seedInput: document.getElementById("seedInput"),
  img2imgControls: document.getElementById("img2imgControls"),
  maskBlurField: document.getElementById("maskBlurField"),
  generateBtn: document.getElementById("generateBtn"),
  workerInfo: document.getElementById("workerInfo"),
  uploadBar: document.getElementById("uploadBar"),
  maskTools: document.getElementById("maskTools"),
  sourceFileInput: document.getElementById("sourceFileInput"),
  brushSizeInput: document.getElementById("brushSizeInput"),
  brushSizeVal: document.getElementById("brushSizeVal"),
  drawToolBtn: document.getElementById("drawToolBtn"),
  eraseToolBtn: document.getElementById("eraseToolBtn"),
  clearMaskBtn: document.getElementById("clearMaskBtn"),
  emptyState: document.getElementById("emptyState"),
  emptySub: document.getElementById("emptySub"),
  canvasWrap: document.getElementById("canvasWrap"),
  imageCanvas: document.getElementById("imageCanvas"),
  maskCanvas: document.getElementById("maskCanvas"),
  resultImage: document.getElementById("resultImage"),
  loadingOverlay: document.getElementById("loadingOverlay"),
  loadingText: document.getElementById("loadingText"),
  outputMeta: document.getElementById("outputMeta"),
  toImg2ImgBtn: document.getElementById("toImg2ImgBtn"),
  toInpaintBtn: document.getElementById("toInpaintBtn"),
  downloadBtn: document.getElementById("downloadBtn"),
  historyStrip: document.getElementById("historyStrip"),
};

const imageCtx = els.imageCanvas.getContext("2d");
const maskCtx = els.maskCanvas.getContext("2d");

els.negativeInput.value = DEFAULT_NEGATIVE;

function showBanner(lines) {
  if (!lines || lines.length === 0) {
    els.promptCheck.hidden = true;
    els.promptCheck.textContent = "";
    return;
  }
  els.promptCheck.hidden = false;
  els.promptCheck.textContent = lines.join("\n");
}

function setMode(mode) {
  state.mode = mode;
  els.modeBtns.forEach((btn) => {
    const active = btn.dataset.mode === mode;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });

  const needsSource = mode === "img2img" || mode === "inpainting";
  const isInpaint = mode === "inpainting";

  els.img2imgControls.hidden = !needsSource;
  els.maskBlurField.hidden = !isInpaint;
  els.uploadBar.hidden = !needsSource;
  els.maskTools.hidden = !isInpaint;

  if (needsSource && state.sourceDataUrl) {
    els.canvasWrap.hidden = false;
    els.resultImage.hidden = true;
    els.emptyState.hidden = true;
    els.maskCanvas.style.display = isInpaint ? "block" : "none";
  } else if (needsSource) {
    els.canvasWrap.hidden = true;
    els.resultImage.hidden = true;
    els.emptyState.hidden = false;
    els.emptySub.textContent = isInpaint
      ? "Upload a source image, paint white mask over the area to edit, then click GENERATE."
      : "Upload a source image to transform with img2img.";
  } else if (state.lastResultDataUrl) {
    els.canvasWrap.hidden = true;
    els.resultImage.hidden = false;
    els.emptyState.hidden = true;
  } else {
    els.canvasWrap.hidden = true;
    els.resultImage.hidden = true;
    els.emptyState.hidden = false;
    els.emptySub.textContent =
      "Enter a prompt and click GENERATE. Default: Euler a · CFG 6 · 832×1216";
  }
}

function loadSourceImage(dataUrl) {
  const img = new Image();
  img.onload = () => {
    state.sourceDataUrl = dataUrl;
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    els.imageCanvas.width = w;
    els.imageCanvas.height = h;
    els.maskCanvas.width = w;
    els.maskCanvas.height = h;
    imageCtx.clearRect(0, 0, w, h);
    imageCtx.drawImage(img, 0, 0, w, h);
    maskCtx.clearRect(0, 0, w, h);

    if (state.mode !== "txt2img") {
      els.canvasWrap.hidden = false;
      els.resultImage.hidden = true;
      els.emptyState.hidden = true;
      els.maskCanvas.style.display = state.mode === "inpainting" ? "block" : "none";
    }
  };
  img.src = dataUrl;
}

function getCanvasPoint(e) {
  const rect = els.maskCanvas.getBoundingClientRect();
  const scaleX = els.maskCanvas.width / rect.width;
  const scaleY = els.maskCanvas.height / rect.height;
  return {
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top) * scaleY,
  };
}

function drawStroke(from, to) {
  const size = Number(els.brushSizeInput.value) || 40;
  maskCtx.save();
  maskCtx.lineCap = "round";
  maskCtx.lineJoin = "round";
  maskCtx.lineWidth = size;
  if (state.maskTool === "erase") {
    maskCtx.globalCompositeOperation = "destination-out";
    maskCtx.strokeStyle = "rgba(0,0,0,1)";
  } else {
    maskCtx.globalCompositeOperation = "source-over";
    maskCtx.strokeStyle = "#ffffff";
  }
  maskCtx.beginPath();
  maskCtx.moveTo(from.x, from.y);
  maskCtx.lineTo(to.x, to.y);
  maskCtx.stroke();
  maskCtx.restore();
}

function exportMaskDataUrl() {
  const tmp = document.createElement("canvas");
  tmp.width = els.maskCanvas.width;
  tmp.height = els.maskCanvas.height;
  const ctx = tmp.getContext("2d");
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, tmp.width, tmp.height);
  ctx.drawImage(els.maskCanvas, 0, 0);
  return tmp.toDataURL("image/png");
}

function hasMaskPixels() {
  const data = maskCtx.getImageData(0, 0, els.maskCanvas.width, els.maskCanvas.height).data;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] > 10) return true;
  }
  return false;
}

async function fetchStatus() {
  els.statusDot.className = "status-dot loading";
  try {
    const res = await fetch("/api/status", { cache: "no-store" });
    const data = await res.json();
    state.online = Boolean(data.online);

    els.statusText.textContent = data.status || (data.online ? "GPU online" : "GPU offline");
    els.statusDot.className = data.online
      ? "status-dot online"
      : data.status === "Loading model"
        ? "status-dot loading"
        : "status-dot";

    const parts = [];
    if (data.gpu) parts.push(data.gpu);
    if (data.vramTotalGb) parts.push(`${data.vramTotalGb} GB VRAM`);
    if (data.model) parts.push(data.model);
    if (!data.online && data.error) parts.push(data.error);
    els.workerInfo.textContent = parts.length ? parts.join(" · ") : "Worker: not connected";
  } catch {
    state.online = false;
    els.statusText.textContent = "GPU offline";
    els.statusDot.className = "status-dot";
    els.workerInfo.textContent = "Worker: status endpoint unreachable";
  }
}

async function translateAndCheck(addQualityTags = false) {
  const text = els.promptInput.value.trim();
  if (!text) {
    showBanner(["Введите промпт перед проверкой."]);
    return null;
  }

  els.translateBtn.disabled = true;
  try {
    const res = await fetch("/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, addQualityTags }),
    });
    const data = await res.json();
    if (!res.ok) {
      showBanner([data.error || "Ошибка перевода"]);
      return null;
    }

    els.promptInput.value = data.translated;
    const notes = [];
    if (data.wasTranslated) {
      notes.push(`Переведено (${data.provider}): ${data.translated}`);
    }
    if (data.check && Array.isArray(data.check.warnings)) {
      notes.push(...data.check.warnings);
    }
    showBanner(notes.length ? notes : ["Промпт проверен — готов к генерации."]);
    return data.translated;
  } catch {
    showBanner(["Не удалось связаться с /api/translate."]);
    return null;
  } finally {
    els.translateBtn.disabled = false;
  }
}

function showResult(dataUrl, meta) {
  state.lastResultDataUrl = dataUrl;
  els.resultImage.src = dataUrl;
  els.resultImage.hidden = false;
  els.canvasWrap.hidden = true;
  els.emptyState.hidden = true;

  els.outputMeta.textContent = meta;
  els.toImg2ImgBtn.disabled = false;
  els.toInpaintBtn.disabled = false;
  els.downloadBtn.href = dataUrl;
  els.downloadBtn.removeAttribute("aria-disabled");

  state.history.unshift({ dataUrl, meta });
  if (state.history.length > 20) state.history.pop();
  renderHistory();
}

function renderHistory() {
  els.historyStrip.innerHTML = "";
  state.history.forEach((item, idx) => {
    const img = document.createElement("img");
    img.src = item.dataUrl;
    img.className = "history-thumb" + (idx === 0 ? " active" : "");
    img.title = item.meta;
    img.addEventListener("click", () => {
      document.querySelectorAll(".history-thumb").forEach((t) => t.classList.remove("active"));
      img.classList.add("active");
      els.resultImage.src = item.dataUrl;
      els.resultImage.hidden = false;
      els.canvasWrap.hidden = true;
      els.emptyState.hidden = true;
      els.outputMeta.textContent = item.meta;
      els.downloadBtn.href = item.dataUrl;
      state.lastResultDataUrl = item.dataUrl;
    });
    els.historyStrip.appendChild(img);
  });
}

async function generate() {
  let prompt = els.promptInput.value.trim();
  if (!prompt) {
    showBanner(["Введите positive prompt."]);
    return;
  }

  if (els.autoTranslateCheck.checked && CYRILLIC_RE.test(prompt)) {
    els.loadingOverlay.hidden = false;
    els.loadingText.textContent = "Translating RU → EN...";
    const translated = await translateAndCheck(false);
    if (translated) prompt = translated;
  }

  if ((state.mode === "img2img" || state.mode === "inpainting") && !state.sourceDataUrl) {
    els.loadingOverlay.hidden = true;
    showBanner(["Загрузи исходное изображение для этого режима."]);
    return;
  }
  if (state.mode === "inpainting" && !hasMaskPixels()) {
    els.loadingOverlay.hidden = true;
    showBanner(["Нарисуй маску поверх области, которую нужно перерисовать."]);
    return;
  }

  els.generateBtn.disabled = true;
  els.loadingOverlay.hidden = false;
  els.loadingText.textContent = `Generating (${state.mode})...`;

  const payload = {
    mode: state.mode,
    prompt,
    negative_prompt: els.negativeInput.value.trim(),
    steps: Number(els.stepsInput.value),
    cfg_scale: Number(els.cfgInput.value),
    width: Number(els.widthInput.value),
    height: Number(els.heightInput.value),
    denoising_strength: Number(els.denoiseInput.value),
    mask_blur: Number(els.maskBlurInput.value),
    sampler_name: els.samplerSelect.value,
    seed: Number(els.seedInput.value),
  };

  if (state.mode !== "txt2img") {
    payload.image = state.sourceDataUrl;
  }
  if (state.mode === "inpainting") {
    payload.mask = exportMaskDataUrl();
  }

  const startedAt = performance.now();
  try {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      showBanner([data.error || `Ошибка генерации (HTTP ${res.status})`]);
      if (data.status === "GPU offline") {
        state.online = false;
        els.statusText.textContent = "GPU offline";
        els.statusDot.className = "status-dot";
      }
      return;
    }

    const imgUrl = data.image?.startsWith("data:")
      ? data.image
      : `data:image/png;base64,${data.image}`;
    const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
    const meta = `${state.mode} · ${payload.width}×${payload.height} · ${payload.sampler_name} · steps ${payload.steps} · CFG ${payload.cfg_scale} · seed ${data.seed ?? payload.seed} · ${elapsed}s`;
    showResult(imgUrl, meta);
  } catch {
    showBanner(["Ошибка сети при запросе к /api/generate."]);
  } finally {
    els.generateBtn.disabled = false;
    els.loadingOverlay.hidden = true;
  }
}

// Event wiring
els.modeBtns.forEach((btn) =>
  btn.addEventListener("click", () => setMode(btn.dataset.mode)),
);

els.presetBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    els.presetBtns.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    els.widthInput.value = btn.dataset.w;
    els.heightInput.value = btn.dataset.h;
  });
});

els.stepsInput.addEventListener("input", () => {
  els.stepsVal.textContent = els.stepsInput.value;
});
els.cfgInput.addEventListener("input", () => {
  els.cfgVal.textContent = Number(els.cfgInput.value).toFixed(1);
});
els.denoiseInput.addEventListener("input", () => {
  els.denoiseVal.textContent = Number(els.denoiseInput.value).toFixed(2);
});
els.maskBlurInput.addEventListener("input", () => {
  els.maskBlurVal.textContent = els.maskBlurInput.value;
});
els.brushSizeInput.addEventListener("input", () => {
  els.brushSizeVal.textContent = els.brushSizeInput.value;
});

els.translateBtn.addEventListener("click", () => translateAndCheck(false));
els.qualityTagsBtn.addEventListener("click", () => {
  const cur = els.promptInput.value.trim();
  const tags = "masterpiece, best quality, absurdres";
  if (!cur.toLowerCase().includes("masterpiece")) {
    els.promptInput.value = cur ? `${tags}, ${cur}` : tags;
  }
});
els.resetNegBtn.addEventListener("click", () => {
  els.negativeInput.value = DEFAULT_NEGATIVE;
});

els.refreshStatusBtn.addEventListener("click", fetchStatus);
els.generateBtn.addEventListener("click", generate);

els.sourceFileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => loadSourceImage(String(reader.result));
  reader.readAsDataURL(file);
});

els.drawToolBtn.addEventListener("click", () => {
  state.maskTool = "draw";
  els.drawToolBtn.classList.add("active-toggle");
  els.eraseToolBtn.classList.remove("active-toggle");
});
els.eraseToolBtn.addEventListener("click", () => {
  state.maskTool = "erase";
  els.eraseToolBtn.classList.add("active-toggle");
  els.drawToolBtn.classList.remove("active-toggle");
});
els.clearMaskBtn.addEventListener("click", () => {
  maskCtx.clearRect(0, 0, els.maskCanvas.width, els.maskCanvas.height);
});

els.maskCanvas.addEventListener("pointerdown", (e) => {
  if (state.mode !== "inpainting") return;
  state.isDrawing = true;
  els.maskCanvas.setPointerCapture(e.pointerId);
  const pt = getCanvasPoint(e);
  state.lastPoint = pt;
  drawStroke(pt, pt);
});
els.maskCanvas.addEventListener("pointermove", (e) => {
  if (!state.isDrawing || !state.lastPoint) return;
  const pt = getCanvasPoint(e);
  drawStroke(state.lastPoint, pt);
  state.lastPoint = pt;
});
els.maskCanvas.addEventListener("pointerup", () => {
  state.isDrawing = false;
  state.lastPoint = null;
});

els.toImg2ImgBtn.addEventListener("click", () => {
  if (!state.lastResultDataUrl) return;
  loadSourceImage(state.lastResultDataUrl);
  setMode("img2img");
});
els.toInpaintBtn.addEventListener("click", () => {
  if (!state.lastResultDataUrl) return;
  loadSourceImage(state.lastResultDataUrl);
  setMode("inpainting");
});

setMode("txt2img");
fetchStatus();
setInterval(fetchStatus, 25000);
