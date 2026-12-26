/* zqwy рисовать — canvas drawing tool.
 * Modes: raster (resolution-independent vector stroke replay) and pixel (grid).
 * .ase/.aseprite import/export is handled by ./ase.js. */
import { parseAseBuffer, createAseBlob } from "./ase.js";

function initDraw() {
  const canvas = document.getElementById("drawCanvas");
  if (!canvas || canvas.__zqwyDrawInit) return;
  canvas.__zqwyDrawInit = true;
  let ctx = null;
  try { ctx = canvas.getContext("2d"); } catch (_) {}
  if (!ctx) try { ctx = canvas.getContext("2d", { willReadFrequently: true }); } catch (_) {}
  if (!ctx) return;
  const viewport = document.getElementById("drawViewport");
  const wrap = document.getElementById("drawCanvasWrap");
  const gridOverlay = document.getElementById("drawGridOverlay");
  const gridOverlayCtx = gridOverlay ? gridOverlay.getContext("2d") : null;
  const colorInput = document.getElementById("drawColor");
  const sizeInput = document.getElementById("drawSize");
  const sizeValue = document.getElementById("drawSizeValue");
  const sizeWrap = document.getElementById("drawSizeWrap");
  const pixelSizeWrap = document.getElementById("drawPixelSizeWrap");
  const gridModeWrap = document.getElementById("drawGridModeWrap");
  const symmetryWrap = document.getElementById("drawSymmetryWrap");
  const symmetryBtns = Array.from(document.querySelectorAll(".draw-sym-btn[data-symmetry]"));
  const gridSelect = document.getElementById("drawGridSize");
  const gridModeSelect = document.getElementById("drawGridMode");
  const gridWInput = document.getElementById("drawGridW");
  const gridHInput = document.getElementById("drawGridH");
  const gridApplyBtn = document.getElementById("drawGridApply");
  const zoomOutBtn = document.getElementById("drawZoomOut");
  const zoomInBtn = document.getElementById("drawZoomIn");
  const zoomResetBtn = document.getElementById("drawZoomReset");
  const zoomValue = document.getElementById("drawZoomValue");
  const smoothCheckbox = document.getElementById("drawSmooth");
  const smoothWrap = document.getElementById("drawSmoothWrap");
  const undoBtn = document.getElementById("drawUndo");
  const clearBtn = document.getElementById("drawClear");
  const saveBtn = document.getElementById("drawSave");
  const importBtn = document.getElementById("drawImport");
  const importInput = document.getElementById("drawImportFile");
  const exportFormatSelect = document.getElementById("drawExportFormat");
  const hintEl = document.getElementById("drawHint");
  const toolBtns = Array.from(document.querySelectorAll(".draw-tool[data-tool]"));
  const modeBtns = Array.from(document.querySelectorAll(".draw-mode[data-mode]"));
  const swatches = Array.from(document.querySelectorAll(".draw-swatch[data-color]"));

  const STORAGE_KEY = "zqwy.draw.v2";
  const LEGACY_KEY = "zqwy.draw.v1";
  const MAX_HISTORY = 40;
  const MAX_DPR = 2;
  const RASTER_W = 1920;
  const RASTER_H = 1080;

  const state = {
    mode: "raster", // raster | pixel
    tool: "brush",  // brush | eraser | line | rect | fill | picker
    color: (colorInput && colorInput.value) || "#7c6cff",
    size: Number(sizeInput && sizeInput.value) || 6,
    smooth: !smoothCheckbox || smoothCheckbox.checked !== false,
    gridMode: (gridModeSelect && gridModeSelect.value) || "thin", // off | transparent | thin | thick | xthick
    symmetry: "off", // off | vertical | horizontal | both
    drawing: false,
    pointerId: null,
    lastX: 0,
    lastY: 0,
    lastPX: -1,
    lastPY: -1,
    shapeStart: null,
    shapeSnapshot: null,
    activeStroke: null,
    dirty: false,
    // view transform
    zoom: 1,
    panX: 0,
    panY: 0,
    baseW: 960,
    baseH: 540,
    baseCell: 16,
    panning: false,
    panPointerId: null,
    panStartX: 0,
    panStartY: 0,
    panOriginX: 0,
    panOriginY: 0,
    spacePan: false,
  };

  // Per-mode backing stores. Raster keeps vector commands so zooming always
  // re-rasterizes crisp strokes at the current screen resolution.
  const modes = {
    raster: { history: [], dataUrl: null, strokes: [] },
    pixel: { history: [], dataUrl: null, gridW: 32, gridH: 32 },
  };

  function currentStore() { return modes[state.mode]; }
  function docW() { return state.mode === "pixel" ? canvas.width : RASTER_W; }
  function docH() { return state.mode === "pixel" ? canvas.height : RASTER_H; }
  function dpr() { return Math.min(window.devicePixelRatio || 1, MAX_DPR); }

  function parseGrid(value) {
    const m = String(value || "32x32").match(/^(\d+)x(\d+)$/);
    if (!m) return { w: modes.pixel.gridW || 32, h: modes.pixel.gridH || 32 };
    return { w: Math.max(2, Math.min(256, Number(m[1]))), h: Math.max(2, Math.min(256, Number(m[2]))) };
  }

  function syncGridInputs(w, h) {
    if (gridWInput) gridWInput.value = String(w);
    if (gridHInput) gridHInput.value = String(h);
  }

  function syncGridSelect(w, h) {
    if (!gridSelect) return;
    const val = w + "x" + h;
    let opt = Array.from(gridSelect.options).find((o) => o.value === val);
    if (!opt) {
      opt = document.createElement("option");
      opt.value = val;
      opt.textContent = w + " × " + h;
      gridSelect.insertBefore(opt, gridSelect.querySelector('option[value="custom"]') || null);
    }
    gridSelect.value = val;
  }

  function hasPixelContent() {
    if (state.mode !== "pixel") return false;
    try {
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] !== 255 || data[i + 1] !== 255 || data[i + 2] !== 255) return true;
      }
    } catch (_) {}
    return false;
  }

  function setGridSize(w, h, confirmChange) {
    const gw = Math.max(2, Math.min(256, Math.round(Number(w) || 32)));
    const gh = Math.max(2, Math.min(256, Math.round(Number(h) || 32)));
    const same = gw === modes.pixel.gridW && gh === modes.pixel.gridH;
    if (same && (state.mode !== "pixel" || (canvas.width === gw && canvas.height === gh))) {
      syncGridInputs(gw, gh);
      syncGridSelect(gw, gh);
      return;
    }
    if (state.mode === "pixel" && confirmChange && hasPixelContent()) {
      if (!window.confirm(`Сменить размер пиксельной сетки на ${gw}×${gh}? Текущий пиксельный рисунок будет очищен (растровый не затрагивается).`)) {
        syncGridInputs(modes.pixel.gridW, modes.pixel.gridH);
        syncGridSelect(modes.pixel.gridW, modes.pixel.gridH);
        return;
      }
    }
    modes.pixel.gridW = gw;
    modes.pixel.gridH = gh;
    if (state.mode === "pixel") {
      setupPixelCanvas(gw, gh);
      fitViewToViewport();
      scheduleSave();
    }
    syncGridInputs(gw, gh);
    syncGridSelect(gw, gh);
  }

  function setHint() {
    if (!hintEl) return;
    hintEl.textContent = state.mode === "pixel"
      ? "Пиксельный режим: кисть/ластик/линия/прямоугольник/заливка/пипетка. Размер сетки W×H — произвольный. ПКМ/средняя кнопка/пробел — двигать холст, колесо — масштаб. Ctrl+Z — отмена."
      : "Растровый режим: кисть/ластик/линия/прямоугольник/заливка/пипетка. Open — загрузка .ase/.aseprite или изображения. ПКМ/средняя кнопка/пробел — двигать холст, колесо — масштаб. Ctrl+Z — отмена.";
  }

  let statusTimer = 0;
  function setStatus(text, ms = 4000) {
    if (!hintEl) return;
    hintEl.textContent = text;
    if (statusTimer) window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(setHint, ms);
  }

  function updateModeUI() {
    modeBtns.forEach((btn) => {
      const active = btn.dataset.mode === state.mode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    const pixel = state.mode === "pixel";
    if (sizeWrap) sizeWrap.hidden = pixel;
    if (pixelSizeWrap) pixelSizeWrap.hidden = !pixel;
    if (gridModeWrap) gridModeWrap.hidden = !pixel;
    if (symmetryWrap) symmetryWrap.hidden = !pixel;
    if (smoothWrap) smoothWrap.hidden = pixel;
    canvas.classList.toggle("pixel-mode", pixel);
    canvas.classList.toggle("raster-mode", !pixel);
    setHint();
    scheduleGridRender();
  }

  function getGridModeConfig(mode) {
    switch (mode) {
      case "transparent": return { alpha: 0.16, lineWidth: 1, majorEvery: 0, majorAlpha: 0, majorWidth: 1 };
      case "thick": return { alpha: 0.48, lineWidth: 2, majorEvery: 8, majorAlpha: 0.78, majorWidth: 3 };
      case "xthick": return { alpha: 0.62, lineWidth: 3, majorEvery: 8, majorAlpha: 0.9, majorWidth: 4.5 };
      case "off": return null;
      case "thin":
      default: return { alpha: 0.32, lineWidth: 1, majorEvery: 8, majorAlpha: 0.58, majorWidth: 1.8 };
    }
  }

  /* Grid overlay is viewport-sized (not zoom-scaled): at close zoom we draw
   * only the visible cell lines, so wheel zoom never allocates a huge canvas. */
  function renderGridOverlay() {
    if (!gridOverlay || !gridOverlayCtx || !viewport) return;
    const pixel = state.mode === "pixel";
    const cfg = pixel ? getGridModeConfig(state.gridMode) : null;
    const showAxes = pixel && state.symmetry !== "off";
    if (!pixel || (!cfg && !showAxes)) {
      gridOverlay.classList.remove("is-visible");
      gridOverlayCtx.clearRect(0, 0, gridOverlay.width || 1, gridOverlay.height || 1);
      return;
    }
    const cols = canvas.width;
    const rows = canvas.height;
    const vw = viewport.clientWidth;
    const vh = viewport.clientHeight;
    if (!cols || !rows || !vw || !vh) return;

    const ratio = dpr();
    const w = Math.max(1, Math.round(vw * ratio));
    const h = Math.max(1, Math.round(vh * ratio));
    if (gridOverlay.width !== w || gridOverlay.height !== h) {
      gridOverlay.width = w;
      gridOverlay.height = h;
    }

    const ctxg = gridOverlayCtx;
    // Use the same integer layout values as the canvas/wrap so grid lines
    // land exactly on pixel boundaries.
    const cellW = (state.baseW * state.zoom) / cols;
    const cellH = (state.baseH * state.zoom) / rows;
    const ox = Math.round(state.panX);
    const oy = Math.round(state.panY);
    const cw = Math.round(state.baseW * state.zoom);
    const ch = Math.round(state.baseH * state.zoom);

    ctxg.setTransform(1, 0, 0, 1, 0, 0);
    ctxg.clearRect(0, 0, w, h);
    ctxg.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctxg.save();
    ctxg.beginPath();
    ctxg.rect(ox, oy, cw, ch);
    ctxg.clip();

    const drawLines = (step, origin, limitStart, limitEnd, isVertical, cfgColor, skipEvery) => {
      if (step <= 0) return;
      const first = Math.max(0, Math.ceil((-origin) / step - 1));
      const last = Math.ceil(((isVertical ? vw : vh) - origin) / step + 1);
      ctxg.fillStyle = cfgColor;
      for (let i = first; i <= last; i++) {
        if (skipEvery > 0 && i % skipEvery === 0) continue;
        const pos = Math.round(origin + i * step);
        if (pos < 0 || pos > (isVertical ? vw : vh)) continue;
        if (isVertical) ctxg.fillRect(pos, Math.floor(limitStart), 1, Math.ceil(limitEnd - limitStart));
        else ctxg.fillRect(Math.floor(limitStart), pos, Math.ceil(limitEnd - limitStart), 1);
      }
    };

    // Minor lines become unreadable when cells are tiny; skip to avoid mush.
    if (cfg) {
      const minorColor = `rgba(120, 120, 140, ${cfg.alpha})`;
      const majorEvery = cfg.majorEvery > 0 ? cfg.majorEvery : 0;
      if (cellW >= 4) drawLines(cellW, ox, oy, oy + ch, true, minorColor, majorEvery);
      if (cellH >= 4) drawLines(cellH, oy, ox, ox + cw, false, minorColor, majorEvery);
      if (majorEvery > 0) {
        const majorColor = `rgba(80, 80, 110, ${cfg.majorAlpha})`;
        drawLines(cellW * majorEvery, ox, oy, oy + ch, true, majorColor, 0);
        drawLines(cellH * majorEvery, oy, ox, ox + cw, false, majorColor, 0);
      }
    }
    if (showAxes) {
      // Axis sits between the two mirrored columns/rows (or through the center
      // column/row on odd-sized grids): cols/2 in cell units covers both cases.
      ctxg.fillStyle = "rgba(124, 108, 255, 0.9)";
      if (state.symmetry === "vertical" || state.symmetry === "both") {
        ctxg.fillRect(Math.round(ox + (cols / 2) * cellW), Math.floor(oy), 1, Math.ceil(ch));
      }
      if (state.symmetry === "horizontal" || state.symmetry === "both") {
        ctxg.fillRect(Math.floor(ox), Math.round(oy + (rows / 2) * cellH), Math.ceil(cw), 1);
      }
    }
    ctxg.restore();
    gridOverlay.classList.add("is-visible");
  }

  let renderRaf = 0;
  let gridRaf = 0;
  function scheduleRender() {
    if (renderRaf) return;
    renderRaf = requestAnimationFrame(() => { renderRaf = 0; renderRaster(); });
  }
  function scheduleGridRender() {
    if (gridRaf) return;
    gridRaf = requestAnimationFrame(() => { gridRaf = 0; renderGridOverlay(); });
  }

  /* ---------- raster: resolution-independent stroke replay ---------- */

  function rasterTransform() {
    const s = (state.baseW / RASTER_W) * state.zoom * dpr();
    return { s, tx: state.panX * dpr(), ty: state.panY * dpr() };
  }

  function visibleDocRect() {
    const s = (state.baseW / RASTER_W) * state.zoom;
    return {
      x0: -state.panX / s,
      y0: -state.panY / s,
      x1: (viewport.clientWidth - state.panX) / s,
      y1: (viewport.clientHeight - state.panY) / s,
    };
  }

  function commandBox(cmd) {
    if (cmd.box) return cmd.box;
    if (cmd.t === "stroke") {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of cmd.points) {
        if (p.x < x0) x0 = p.x;
        if (p.x > x1) x1 = p.x;
        if (p.y < y0) y0 = p.y;
        if (p.y > y1) y1 = p.y;
      }
      cmd.box = { x0, y0, x1, y1 };
    } else if (cmd.t === "shape") {
      cmd.box = {
        x0: Math.min(cmd.x0, cmd.x1), y0: Math.min(cmd.y0, cmd.y1),
        x1: Math.max(cmd.x0, cmd.x1), y1: Math.max(cmd.y0, cmd.y1),
      };
    }
    return cmd.box;
  }

  function boxVisible(box, pad, vr) {
    if (!box) return true;
    return box.x1 + pad >= vr.x0 && box.x0 - pad <= vr.x1 &&
           box.y1 + pad >= vr.y0 && box.y0 - pad <= vr.y1;
  }

  function paintRasterCommand(targetCtx, cmd, transform) {
    const { s, tx, ty } = transform;
    targetCtx.save();
    targetCtx.setTransform(s, 0, 0, s, tx, ty);
    targetCtx.lineCap = state.smooth ? "round" : "square";
    targetCtx.lineJoin = state.smooth ? "round" : "miter";
    targetCtx.miterLimit = 2;
    if (cmd.t === "image" || cmd.t === "sprite") {
      targetCtx.globalCompositeOperation = "source-over";
      targetCtx.imageSmoothingEnabled = state.smooth && cmd.smooth !== false;
      targetCtx.imageSmoothingQuality = state.smooth ? "high" : "low";
      if (cmd.t === "image") targetCtx.drawImage(cmd.img, 0, 0, RASTER_W, RASTER_H);
      else targetCtx.drawImage(cmd.img, cmd.x, cmd.y, cmd.w, cmd.h);
      targetCtx.restore();
      return;
    }
    targetCtx.globalCompositeOperation = cmd.tool === "eraser" ? "destination-out" : "source-over";
    targetCtx.strokeStyle = cmd.tool === "eraser" ? "rgba(0,0,0,1)" : cmd.color;
    targetCtx.fillStyle = targetCtx.strokeStyle;
    const baseWidth = Math.max(1, cmd.size);
    if (cmd.t === "stroke") {
      const pts = cmd.points;
      if (!pts.length) { targetCtx.restore(); return; }
      if (pts.length === 1) {
        targetCtx.lineWidth = baseWidth * (0.65 + pts[0].p * 0.35);
        targetCtx.beginPath();
        targetCtx.arc(pts[0].x, pts[0].y, targetCtx.lineWidth / 2, 0, Math.PI * 2);
        targetCtx.fill();
      } else {
        for (let i = 1; i < pts.length; i++) {
          targetCtx.lineWidth = baseWidth * (0.65 + pts[i].p * 0.35);
          targetCtx.beginPath();
          targetCtx.moveTo(pts[i - 1].x, pts[i - 1].y);
          targetCtx.lineTo(pts[i].x, pts[i].y);
          targetCtx.stroke();
        }
      }
    } else if (cmd.t === "shape") {
      targetCtx.lineWidth = baseWidth;
      targetCtx.beginPath();
      if (cmd.tool === "line") {
        targetCtx.moveTo(cmd.x0, cmd.y0);
        targetCtx.lineTo(cmd.x1, cmd.y1);
      } else {
        targetCtx.rect(Math.min(cmd.x0, cmd.x1), Math.min(cmd.y0, cmd.y1),
          Math.abs(cmd.x1 - cmd.x0), Math.abs(cmd.y1 - cmd.y0));
      }
      targetCtx.stroke();
    }
    targetCtx.restore();
  }

  function paintRasterSegment(cmd, from, to, transform) {
    const { s, tx, ty } = transform;
    ctx.save();
    ctx.setTransform(s, 0, 0, s, tx, ty);
    ctx.lineCap = state.smooth ? "round" : "square";
    ctx.lineJoin = state.smooth ? "round" : "miter";
    ctx.miterLimit = 2;
    ctx.globalCompositeOperation = cmd.tool === "eraser" ? "destination-out" : "source-over";
    ctx.strokeStyle = cmd.tool === "eraser" ? "rgba(0,0,0,1)" : cmd.color;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = Math.max(1, cmd.size) * (0.65 + to.p * 0.35);
    ctx.beginPath();
    if (from) {
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    } else {
      ctx.arc(to.x, to.y, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function syncRasterBacking() {
    if (!viewport) return;
    const ratio = dpr();
    const w = Math.max(1, Math.round(viewport.clientWidth * ratio));
    const h = Math.max(1, Math.round(viewport.clientHeight * ratio));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    canvas.style.aspectRatio = "";
    ctx.imageSmoothingEnabled = state.smooth;
    ctx.imageSmoothingQuality = state.smooth ? "high" : "low";
  }

  function renderRaster() {
    if (state.mode !== "raster" || !viewport) return;
    syncRasterBacking();
    const transform = rasterTransform();
    const vr = visibleDocRect();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const cmd of modes.raster.strokes) {
      if (cmd.t === "fill") {
        floodFillAt(cmd.x, cmd.y, cmd.color, transform.s, transform.tx, transform.ty, ctx);
      } else if (boxVisible(commandBox(cmd), (cmd.size || 0) + 2, vr)) {
        paintRasterCommand(ctx, cmd, transform);
      }
    }
    if (state.activeStroke) {
      paintRasterCommand(ctx, state.activeStroke, transform);
    }
  }

  function renderDocCanvas() {
    const out = document.createElement("canvas");
    out.width = RASTER_W;
    out.height = RASTER_H;
    const octx = out.getContext("2d", { willReadFrequently: true });
    const transform = { s: 1, tx: 0, ty: 0 };
    octx.fillStyle = "#ffffff";
    octx.fillRect(0, 0, RASTER_W, RASTER_H);
    for (const cmd of modes.raster.strokes) {
      if (cmd.t === "fill") floodFillAt(cmd.x, cmd.y, cmd.color, 1, 0, 0, octx);
      else paintRasterCommand(octx, cmd, transform);
    }
    if (state.activeStroke) paintRasterCommand(octx, state.activeStroke, transform);
    return out;
  }

  /* ---------- pixel canvas ---------- */

  function setupPixelCanvas(gridW, gridH) {
    canvas.width = gridW;
    canvas.height = gridH;
    canvas.style.aspectRatio = gridW + " / " + gridH;
    canvas.style.imageRendering = "pixelated";
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Не удалось декодировать изображение"));
      img.src = src;
    });
  }

  /* ---------- shared history / snapshot ---------- */

  function snapshotToStore() {
    try {
      const store = currentStore();
      if (state.mode === "pixel") {
        store.dataUrl = canvas.toDataURL("image/png");
      } else {
        store.dataUrl = renderDocCanvas().toDataURL("image/png");
      }
    } catch (_) {}
  }

  function pushHistory() {
    try {
      const store = currentStore();
      if (state.mode === "pixel") {
        if (canvas.width === 0 || canvas.height === 0) return;
        store.history.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
      } else {
        // Committed command objects are immutable; copying the array is enough.
        store.history.push(modes.raster.strokes.slice());
      }
      if (store.history.length > MAX_HISTORY) store.history.shift();
    } catch (_) {
      currentStore().history = [];
    }
  }

  function undo() {
    if (state.activeStroke) {
      state.activeStroke = null;
      renderRaster();
      return;
    }
    const store = currentStore();
    if (!store.history.length) return;
    if (state.mode === "pixel") {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.putImageData(store.history.pop(), 0, 0);
    } else {
      modes.raster.strokes = store.history.pop();
      renderRaster();
    }
    scheduleSave();
  }

  function clearCanvas(push) {
    if (push) pushHistory();
    if (state.mode === "pixel") {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else {
      modes.raster.strokes = [];
      state.activeStroke = null;
      renderRaster();
    }
    scheduleSave();
  }

  /* ---------- tools / UI ---------- */

  function setTool(tool) {
    const allowed = ["brush","eraser","line","rect","fill","picker"];
    state.tool = allowed.includes(tool) ? tool : "brush";
    toolBtns.forEach((btn) => {
      const active = btn.dataset.tool === state.tool;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    canvas.classList.toggle("eraser-cursor", state.tool === "eraser");
    canvas.style.cursor = state.tool === "picker" ? "crosshair" : (state.tool === "fill" ? "cell" : "crosshair");
  }

  function setColor(color) {
    state.color = color;
    if (colorInput && colorInput.value !== color) colorInput.value = color;
    swatches.forEach((btn) => {
      btn.classList.toggle("is-active", (btn.dataset.color || "").toLowerCase() === color.toLowerCase());
    });
  }

  function setSize(size) {
    const n = Math.max(1, Math.min(120, Number(size) || 1));
    state.size = n;
    if (sizeInput && Number(sizeInput.value) !== n) sizeInput.value = String(n);
    if (sizeValue) sizeValue.textContent = String(n);
  }

  function setSmooth(on) {
    state.smooth = !!on;
    if (smoothCheckbox) smoothCheckbox.checked = state.smooth;
    if (state.mode === "raster") scheduleRender();
    scheduleSave();
  }

  function setSymmetry(mode, save = true) {
    state.symmetry = ["off", "vertical", "horizontal", "both"].includes(mode) ? mode : "off";
    symmetryBtns.forEach((btn) => {
      const axis = btn.dataset.symmetry;
      const on = state.symmetry === "both" || state.symmetry === axis;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    scheduleGridRender();
    if (save) scheduleSave();
  }

  function switchMode(nextMode) {
    const mode = nextMode === "pixel" ? "pixel" : "raster";
    if (mode === state.mode) return;
    snapshotToStore();
    currentStore().history = [];
    state.mode = mode;
    state.zoom = 1;
    updateModeUI();
    applyModeCanvas(true);
  }

  function applyModeCanvas(restore) {
    const store = currentStore();
    if (state.mode === "pixel") {
      const g = parseGrid(gridSelect ? gridSelect.value : (store.gridW + "x" + store.gridH));
      store.gridW = g.w; store.gridH = g.h;
      setupPixelCanvas(g.w, g.h);
      syncGridInputs(g.w, g.h);
      syncGridSelect(g.w, g.h);
      fitViewToViewport();
      if (restore && store.dataUrl) {
        loadImageToCanvas(store.dataUrl, () => { scheduleGridRender(); });
      } else {
        scheduleGridRender();
      }
    } else {
      // Keep vector strokes across pixel↔raster switches; re-baking them into
      // a PNG would resample and blur previously crisp lines on the way back.
      if (!modes.raster.strokes.length) state.activeStroke = null;
      syncRasterBacking();
      fitViewToViewport();
      if (!modes.raster.strokes.length && restore && store.dataUrl) {
        loadImage(store.dataUrl).then((img) => {
          if (state.mode !== "raster" || modes.raster.strokes.length) return;
          modes.raster.strokes = [{ t: "image", img, smooth: state.smooth }];
          renderRaster();
        }).catch(() => { renderRaster(); });
      } else {
        if (!modes.raster.strokes.length && restore) tryRestoreLegacy();
        renderRaster();
      }
    }
  }

  function loadImageToCanvas(dataUrl, cb) {
    if (!dataUrl) { cb(false); return; }
    loadImage(dataUrl).then((img) => {
      if (state.mode !== "pixel") { cb(false); return; }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      ctx.restore();
      cb(true);
    }).catch(() => cb(false));
  }

  /* ---------- view transform ---------- */

  const MAX_PIXEL_DISPLAY = 65536; // keep wrap/canvas within browser layout limits
  const MAX_PIXEL_CELL = 2048;

  function clampZoom(z) {
    return Math.max(0.2, Math.min(20, z));
  }

  function pixelCellBounds() {
    const cols = Math.max(1, canvas.width);
    const rows = Math.max(1, canvas.height);
    const maxCell = Math.max(1, Math.min(MAX_PIXEL_CELL, Math.floor(MAX_PIXEL_DISPLAY / Math.max(cols, rows))));
    return { min: 1, max: maxCell };
  }

  function clampPixelCell(cell) {
    const b = pixelCellBounds();
    return Math.max(b.min, Math.min(b.max, Math.round(cell)));
  }

  // Pixel zoom always lands on a whole number of screen pixels per cell.
  // Stepping guarantees at least one cell of change per wheel notch so zoom
  // can never dead-end when rounding a small factor back to the same cell.
  function stepPixelZoom(oldZoom, factor) {
    if (!state.baseCell) return clampZoom(oldZoom * factor);
    const bounds = pixelCellBounds();
    const cur = clampPixelCell(state.baseCell * oldZoom);
    const raw = Math.round(state.baseCell * oldZoom * factor);
    let next;
    if (factor > 1) next = Math.min(bounds.max, Math.max(cur + 1, raw));
    else next = Math.max(bounds.min, Math.min(cur - 1, raw));
    return next === cur ? oldZoom : next / state.baseCell;
  }

  function applyViewTransform() {
    if (!viewport || !wrap) return;
    if (zoomValue) zoomValue.textContent = Math.round(state.zoom * 100) + "%";
    if (state.mode === "pixel") {
      viewport.classList.remove("raster-view");
      // Size the wrap to the actual display size (integer cell multiple)
      // instead of CSS transform scale. Transform-scaling a rasterized layer
      // can blur pixel art in some browsers despite image-rendering: pixelated.
      const w = Math.round(state.baseW * state.zoom);
      const h = Math.round(state.baseH * state.zoom);
      wrap.style.width = w + "px";
      wrap.style.height = h + "px";
      wrap.style.transform = `translate(${Math.round(state.panX)}px, ${Math.round(state.panY)}px)`;
      scheduleGridRender();
    } else {
      viewport.classList.add("raster-view");
      wrap.style.width = "";
      wrap.style.height = "";
      wrap.style.transform = "";
      scheduleRender();
    }
  }

  function fitViewToViewport() {
    if (!viewport || !wrap) return;
    const vw = viewport.clientWidth;
    const vh = viewport.clientHeight;
    if (!vw || !vh) return; // layout not ready yet; ResizeObserver will retry
    if (state.mode === "pixel") {
      const cols = Math.max(1, canvas.width);
      const rows = Math.max(1, canvas.height);
      const baseCell = Math.max(2, Math.floor(Math.min((vw - 48) / cols, (vh - 48) / rows)));
      state.baseCell = baseCell;
      // keep current zoom but snap to whole-cell sizing
      const cell = clampPixelCell(Math.round(baseCell * state.zoom));
      state.zoom = cell / baseCell;
      state.baseW = baseCell * cols;
      state.baseH = baseCell * rows;
    } else {
      const aspect = docW() / Math.max(1, docH());
      let baseW = Math.max(240, vw - 48);
      let baseH = baseW / aspect;
      const maxH = Math.max(220, vh - 48);
      if (baseH > maxH) {
        baseH = maxH;
        baseW = baseH * aspect;
      }
      state.baseW = baseW;
      state.baseH = baseH;
    }
    state.panX = Math.round((vw - state.baseW * state.zoom) / 2);
    state.panY = Math.round((vh - state.baseH * state.zoom) / 2);
    applyViewTransform();
  }

  function resetView() {
    state.zoom = 1;
    fitViewToViewport();
  }

  function zoomAt(clientX, clientY, factor) {
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const oldZoom = state.zoom;
    let newZoom;
    if (state.mode === "pixel") {
      newZoom = stepPixelZoom(oldZoom, factor);
      if (newZoom === oldZoom) return;
      const oldCell = state.baseCell * oldZoom;
      const newCell = state.baseCell * newZoom;
      const cx = (px - state.panX) / oldCell;
      const cy = (py - state.panY) / oldCell;
      state.panX = Math.round(px - cx * newCell);
      state.panY = Math.round(py - cy * newCell);
      state.zoom = newZoom;
      applyViewTransform();
      return;
    }
    newZoom = clampZoom(oldZoom * factor);
    if (newZoom === oldZoom) return;
    const ratio = newZoom / oldZoom;
    state.panX = px - (px - state.panX) * ratio;
    state.panY = py - (py - state.panY) * ratio;
    state.zoom = newZoom;
    applyViewTransform();
  }

  function pointFromEvent(e) {
    const pressure = typeof e.pressure === "number" && e.pressure > 0 ? e.pressure : 1;
    if (state.mode === "raster") {
      const rect = viewport.getBoundingClientRect();
      const s = (state.baseW / RASTER_W) * state.zoom;
      return {
        x: (e.clientX - rect.left - state.panX) / s,
        y: (e.clientY - rect.top - state.panY) / s,
        pressure,
      };
    }
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height,
      pressure,
    };
  }

  /* ---------- painting ---------- */

  function mirroredCells(px, py) {
    const cells = [[px, py]];
    const sym = state.symmetry;
    if (sym === "off" || state.mode !== "pixel") return cells;
    const mx = canvas.width - 1 - px;
    const my = canvas.height - 1 - py;
    if (sym === "vertical" || sym === "both") {
      if (mx !== px) cells.push([mx, py]);
    }
    if (sym === "horizontal" || sym === "both") {
      if (my !== py) cells.push([px, my]);
    }
    if (sym === "both" && mx !== px && my !== py) cells.push([mx, my]);
    return cells;
  }

  function paintPixelCell(px, py, erase) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = erase ? "#ffffff" : state.color;
    for (const [x, y] of mirroredCells(px, py)) {
      if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) continue;
      ctx.fillRect(x, y, 1, 1);
    }
    ctx.restore();
  }

  function getPixelColor(px, py) {
    const x = Math.max(0, Math.min(canvas.width - 1, px));
    const y = Math.max(0, Math.min(canvas.height - 1, py));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const d = ctx.getImageData(x, y, 1, 1).data;
    const toHex = (n) => n.toString(16).padStart(2, "0");
    return "#" + toHex(d[0]) + toHex(d[1]) + toHex(d[2]);
  }

  function getRasterColor(clientX, clientY) {
    const rect = viewport.getBoundingClientRect();
    const x = Math.floor((clientX - rect.left) * dpr());
    const y = Math.floor((clientY - rect.top) * dpr());
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return null;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const d = ctx.getImageData(x, y, 1, 1).data;
    const toHex = (n) => n.toString(16).padStart(2, "0");
    return "#" + toHex(d[0]) + toHex(d[1]) + toHex(d[2]);
  }

  function floodFillAt(startX, startY, fillColor, scale = 1, tx = 0, ty = 0, targetCtx = ctx, extraSeeds = null) {
    const w = targetCtx.canvas.width, h = targetCtx.canvas.height;
    const sx = Math.floor(startX * scale + tx);
    const sy = Math.floor(startY * scale + ty);
    if (sx < 0 || sy < 0 || sx >= w || sy >= h) return;
    const img = targetCtx.getImageData(0, 0, w, h);
    const data = img.data;
    const idx = (sy * w + sx) * 4;
    const sr = data[idx], sg = data[idx+1], sb = data[idx+2], sa = data[idx+3];
    const tmp = document.createElement("canvas");
    tmp.width = 1; tmp.height = 1;
    const tctx = tmp.getContext("2d");
    tctx.fillStyle = fillColor;
    tctx.fillRect(0, 0, 1, 1);
    const fc = tctx.getImageData(0, 0, 1, 1).data;
    const fr = fc[0], fg = fc[1], fb = fc[2], fa = fc[3];
    if (sr === fr && sg === fg && sb === fb && sa === fa) return;
    const match = (i) => data[i] === sr && data[i+1] === sg && data[i+2] === sb && data[i+3] === sa;
    const stack = [sx, sy];
    if (extraSeeds) {
      for (const [ex, ey] of extraSeeds) {
        const x = Math.floor(ex * scale + tx);
        const y = Math.floor(ey * scale + ty);
        if (x >= 0 && y >= 0 && x < w && y < h && match((y * w + x) * 4)) stack.push(x, y);
      }
    }
    let guard = 0;
    const max = w * h * 4;
    while (stack.length && guard < max) {
      const y = stack.pop();
      const x = stack.pop();
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      let i = (y * w + x) * 4;
      if (!match(i)) continue;
      let lx = x;
      let li = i;
      while (lx >= 0 && match(li)) { lx--; li -= 4; }
      lx++; li += 4;
      let rx = lx;
      let ri = li;
      let spanUp = false, spanDown = false;
      while (rx < w && match(ri)) {
        data[ri] = fr; data[ri+1] = fg; data[ri+2] = fb; data[ri+3] = fa;
        if (y > 0) {
          const upMatch = match(ri - w * 4);
          if (upMatch && !spanUp) { stack.push(rx, y - 1); spanUp = true; }
          else if (!upMatch) spanUp = false;
        }
        if (y < h - 1) {
          const downMatch = match(ri + w * 4);
          if (downMatch && !spanDown) { stack.push(rx, y + 1); spanDown = true; }
          else if (!downMatch) spanDown = false;
        }
        rx++; ri += 4;
        guard++;
      }
    }
    targetCtx.setTransform(1, 0, 0, 1, 0, 0);
    targetCtx.putImageData(img, 0, 0);
  }

  function paintPixelLine(x0, y0, x1, y1, erase) {
    let dx = Math.abs(x1 - x0);
    let dy = Math.abs(y1 - y0);
    let sx = x0 < x1 ? 1 : -1;
    let sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    while (true) {
      paintPixelCell(x0, y0, erase);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x0 += sx; }
      if (e2 < dx) { err += dx; y0 += sy; }
    }
  }

  function drawPixelRect(x0, y0, x1, y1, erase) {
    const minX = Math.min(x0,x1), maxX = Math.max(x0,x1);
    const minY = Math.min(y0,y1), maxY = Math.max(y0,y1);
    for (let x = minX; x <= maxX; x++) { paintPixelCell(x, minY, erase); paintPixelCell(x, maxY, erase); }
    for (let y = minY; y <= maxY; y++) { paintPixelCell(minX, y, erase); paintPixelCell(maxX, y, erase); }
  }

  function pointerToPixel(e) {
    const p = pointFromEvent(e);
    return {
      px: Math.floor(Math.max(0, Math.min(canvas.width - 1, p.x))),
      py: Math.floor(Math.max(0, Math.min(canvas.height - 1, p.y))),
    };
  }

  function stopDrawing(e) {
    if (!state.drawing) return;
    if (e && state.pointerId !== null && e.pointerId !== state.pointerId) return;
    state.drawing = false;
    if (state.pointerId !== null && canvas.hasPointerCapture && canvas.hasPointerCapture(state.pointerId)) {
      try { canvas.releasePointerCapture(state.pointerId); } catch (_) {}
    }
    state.pointerId = null;
    state.shapeStart = null;
    state.shapeSnapshot = null;
    if (state.mode === "raster" && state.activeStroke) {
      modes.raster.strokes.push(state.activeStroke);
      state.activeStroke = null;
    }
    if (viewport) viewport.classList.remove("is-drawing");
    scheduleSave();
  }

  function stopPanning(e) {
    if (!state.panning) return;
    if (e && state.panPointerId !== null && e.pointerId !== state.panPointerId) return;
    state.panning = false;
    if (state.panPointerId !== null && viewport && viewport.hasPointerCapture && viewport.hasPointerCapture(state.panPointerId)) {
      try { viewport.releasePointerCapture(state.panPointerId); } catch (_) {}
    }
    state.panPointerId = null;
    if (viewport) viewport.classList.remove("is-panning");
  }

  function isPanTrigger(e) {
    return e.button === 1 || e.button === 2 || state.spacePan;
  }

  function onPointerDown(e) {
    if (isPanTrigger(e)) {
      if (!viewport) return;
      e.preventDefault();
      state.panning = true;
      state.panPointerId = e.pointerId;
      state.panStartX = e.clientX;
      state.panStartY = e.clientY;
      state.panOriginX = state.panX;
      state.panOriginY = state.panY;
      viewport.classList.add("is-panning");
      try { viewport.setPointerCapture(e.pointerId); } catch (_) {}
      return;
    }

    if (e.button !== 0 && e.pointerType !== "touch" && e.pointerType !== "pen") return;
    e.preventDefault();

    if (state.tool === "picker") {
      const hex = state.mode === "pixel"
        ? (() => { const { px, py } = pointerToPixel(e); return getPixelColor(px, py); })()
        : getRasterColor(e.clientX, e.clientY);
      if (hex) setColor(hex);
      setTool("brush");
      return;
    }
    if (state.tool === "fill") {
      pushHistory();
      if (state.mode === "pixel") {
        const { px, py } = pointerToPixel(e);
        floodFillAt(px, py, state.color, 1, 0, 0, ctx, mirroredCells(px, py).slice(1));
      } else {
        const p = pointFromEvent(e);
        const tr = rasterTransform();
        floodFillAt(p.x, p.y, state.color, tr.s, tr.tx, tr.ty, ctx);
        modes.raster.strokes.push({ t: "fill", x: p.x, y: p.y, color: state.color });
      }
      scheduleSave();
      return;
    }

    pushHistory();
    state.drawing = true;
    state.pointerId = e.pointerId;
    if (viewport) viewport.classList.add("is-drawing");

    if (state.mode === "pixel") {
      const { px, py } = pointerToPixel(e);
      state.lastPX = px; state.lastPY = py;
      state.shapeStart = { x: px, y: py };
      if (state.tool === "brush" || state.tool === "eraser") {
        paintPixelCell(px, py, state.tool === "eraser");
      } else if (state.tool === "line" || state.tool === "rect") {
        try { state.shapeSnapshot = ctx.getImageData(0,0,canvas.width,canvas.height); } catch (_) { state.shapeSnapshot = null; }
        paintPixelCell(px, py, false);
      }
    } else {
      const p = pointFromEvent(e);
      state.lastX = p.x; state.lastY = p.y;
      state.shapeStart = { x: p.x, y: p.y };
      if (state.tool === "brush" || state.tool === "eraser") {
        state.activeStroke = {
          t: "stroke", tool: state.tool, color: state.color, size: state.size,
          points: [{ x: p.x, y: p.y, p: p.pressure }],
        };
        paintRasterSegment(state.activeStroke, null, state.activeStroke.points[0], rasterTransform());
      } else if (state.tool === "line" || state.tool === "rect") {
        const snap = document.createElement("canvas");
        snap.width = canvas.width;
        snap.height = canvas.height;
        snap.getContext("2d").drawImage(canvas, 0, 0);
        state.shapeSnapshot = snap;
        state.activeStroke = {
          t: "shape", tool: state.tool, color: state.color, size: state.size,
          x0: p.x, y0: p.y, x1: p.x, y1: p.y,
        };
        paintRasterCommand(ctx, state.activeStroke, rasterTransform());
      }
    }
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  }

  function onPointerMove(e) {
    if (state.panning && e.pointerId === state.panPointerId) {
      e.preventDefault();
      state.panX = state.panOriginX + (e.clientX - state.panStartX);
      state.panY = state.panOriginY + (e.clientY - state.panStartY);
      if (state.mode === "pixel") {
        state.panX = Math.round(state.panX);
        state.panY = Math.round(state.panY);
      }
      applyViewTransform();
      return;
    }
    if (!state.drawing || e.pointerId !== state.pointerId) return;
    e.preventDefault();
    if (state.mode === "pixel") {
      const { px, py } = pointerToPixel(e);
      if (state.tool === "brush" || state.tool === "eraser") {
        if (px === state.lastPX && py === state.lastPY) return;
        paintPixelLine(state.lastPX, state.lastPY, px, py, state.tool === "eraser");
        state.lastPX = px; state.lastPY = py;
      } else if ((state.tool === "line" || state.tool === "rect") && state.shapeStart) {
        if (state.shapeSnapshot) ctx.putImageData(state.shapeSnapshot, 0, 0);
        if (state.tool === "line") paintPixelLine(state.shapeStart.x, state.shapeStart.y, px, py, false);
        else drawPixelRect(state.shapeStart.x, state.shapeStart.y, px, py, false);
      }
    } else if (state.activeStroke) {
      const p = pointFromEvent(e);
      const tr = rasterTransform();
      if (state.activeStroke.t === "stroke") {
        const prev = state.activeStroke.points[state.activeStroke.points.length - 1];
        const next = { x: p.x, y: p.y, p: p.pressure };
        state.activeStroke.points.push(next);
        state.activeStroke.box = null;
        paintRasterSegment(state.activeStroke, prev, next, tr);
      } else if (state.activeStroke.t === "shape") {
        if (state.shapeSnapshot) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalCompositeOperation = "source-over";
          ctx.drawImage(state.shapeSnapshot, 0, 0);
        }
        state.activeStroke.x1 = p.x;
        state.activeStroke.y1 = p.y;
        state.activeStroke.box = null;
        paintRasterCommand(ctx, state.activeStroke, tr);
      }
    }
  }

  /* ---------- import / export ---------- */

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.download = filename;
    link.href = url;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function canvasToBlob(c, type, quality) {
    return new Promise((resolve) => {
      if (c.toBlob) c.toBlob((b) => resolve(b), type, quality);
      else {
        const dataUrl = c.toDataURL(type, quality);
        const bin = atob(dataUrl.split(",")[1] || "");
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        resolve(new Blob([bytes], { type }));
      }
    });
  }

  function makeAseBlob() {
    const source = state.mode === "raster" ? renderDocCanvas() : canvas;
    const sctx = source.getContext("2d", { willReadFrequently: true });
    const img = sctx.getImageData(0, 0, source.width, source.height);
    return createAseBlob(source.width, source.height, img.data);
  }

  function saveImage() {
    snapshotToStore();
    const fmt = (exportFormatSelect && exportFormatSelect.value) || "png";
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    const suffix = state.mode === "pixel" ? "pixel" : "draw";
    const exportCanvas = () => {
      if (state.mode !== "pixel" || fmt === "ase") return state.mode === "raster" ? renderDocCanvas() : canvas;
      const scale = Math.max(1, Math.floor(1024 / Math.max(canvas.width, canvas.height)));
      if (scale === 1) return canvas;
      const out = document.createElement("canvas");
      out.width = canvas.width * scale;
      out.height = canvas.height * scale;
      const octx = out.getContext("2d");
      octx.imageSmoothingEnabled = false;
      octx.drawImage(canvas, 0, 0, out.width, out.height);
      return out;
    };

    if (fmt === "ase") {
      try {
        downloadBlob(makeAseBlob(), `zqwy-${suffix}-${stamp}.aseprite`);
      } catch (err) {
        setStatus("Ошибка экспорта ASE: " + err.message);
      }
      return;
    }

    const out = exportCanvas();
    const mime = fmt === "webp" ? "image/webp" : "image/png";
    const ext = fmt === "webp" ? "webp" : "png";
    const quality = fmt === "webp" ? 0.92 : undefined;
    canvasToBlob(out, mime, quality).then((blob) => {
      if (blob) downloadBlob(blob, `zqwy-${suffix}-${stamp}.${ext}`);
    });
  }

  function rgbaToCanvas(width, height, rgba) {
    const out = document.createElement("canvas");
    out.width = width;
    out.height = height;
    const octx = out.getContext("2d", { willReadFrequently: true });
    octx.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
    return out;
  }

  function paintImportedImage(img, smooth) {
    if (state.mode === "pixel") {
      pushHistory();
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.imageSmoothingEnabled = smooth === true;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      ctx.restore();
      scheduleSave();
      return;
    }
    pushHistory();
    // Fit imported image inside the document, preserving aspect ratio.
    const scale = Math.min(RASTER_W / img.width, RASTER_H / img.height, 1);
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    modes.raster.strokes.push({
      t: "sprite", img, smooth: smooth === true,
      x: Math.round((RASTER_W - w) / 2),
      y: Math.round((RASTER_H - h) / 2),
      w, h,
    });
    renderRaster();
    scheduleSave();
  }

  async function importFile(file) {
    if (!file) return;
    const isAse = /\.ase(prite)?$/i.test(file.name);
    try {
      if (isAse) {
        const parsed = await parseAseBuffer(await file.arrayBuffer());
        const img = rgbaToCanvas(parsed.width, parsed.height, parsed.rgba);
        // Aseprite sprites are pixel art: load at native grid size in pixel mode.
        if (state.mode !== "pixel") switchMode("pixel");
        setGridSize(parsed.width, parsed.height, true);
        paintImportedImage(img, false);
        setStatus(`Загружен Aseprite: ${parsed.width}×${parsed.height}`);
      } else {
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error("Файл не прочитан"));
          reader.readAsDataURL(file);
        });
        const img = await loadImage(dataUrl);
        paintImportedImage(img, state.smooth);
        setStatus(`Загружено изображение: ${img.width}×${img.height}`);
      }
    } catch (err) {
      setStatus("Не удалось открыть файл: " + (err && err.message ? err.message : "неизвестная ошибка"), 7000);
      alert("Не удалось открыть файл: " + (err && err.message ? err.message : "неизвестная ошибка"));
    }
  }

  /* ---------- persistence ---------- */

  let saveTimer = 0;
  function scheduleSave() {
    state.dirty = true;
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(persist, 500);
  }

  function persist() {
    if (!state.dirty) return;
    try {
      snapshotToStore();
      const payload = {
        version: 2,
        activeMode: state.mode,
        gridMode: state.gridMode,
        symmetry: state.symmetry,
        smooth: state.smooth,
        raster: { dataUrl: modes.raster.dataUrl },
        pixel: { dataUrl: modes.pixel.dataUrl, gridW: modes.pixel.gridW, gridH: modes.pixel.gridH },
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      state.dirty = false;
    } catch (_) {}
  }

  function tryRestoreLegacy() {
    try {
      const raw = localStorage.getItem(LEGACY_KEY);
      if (!raw) return false;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved.data !== "string" || !saved.data.startsWith("data:image/")) return false;
      loadImage(saved.data).then((img) => {
        modes.raster.strokes = [{ t: "image", img, smooth: state.smooth }];
        renderRaster();
      }).catch(() => {});
      return true;
    } catch (_) { return false; }
  }

  function restoreAll() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        if (state.mode === "raster") tryRestoreLegacy();
        return;
      }
      const saved = JSON.parse(raw);
      if (!saved || saved.version !== 2) {
        if (state.mode === "raster") tryRestoreLegacy();
        return;
      }
      if (saved.raster && typeof saved.raster.dataUrl === "string") modes.raster.dataUrl = saved.raster.dataUrl;
      if (saved.pixel && typeof saved.pixel.dataUrl === "string") {
        modes.pixel.dataUrl = saved.pixel.dataUrl;
        if (saved.pixel.gridW && saved.pixel.gridH) {
          modes.pixel.gridW = saved.pixel.gridW;
          modes.pixel.gridH = saved.pixel.gridH;
          syncGridInputs(modes.pixel.gridW, modes.pixel.gridH);
          syncGridSelect(modes.pixel.gridW, modes.pixel.gridH);
        }
      }
      if (typeof saved.gridMode === "string" && ["off","transparent","thin","thick","xthick"].includes(saved.gridMode)) {
        state.gridMode = saved.gridMode;
        if (gridModeSelect) gridModeSelect.value = saved.gridMode;
      }
      if (typeof saved.symmetry === "string" && ["off","vertical","horizontal","both"].includes(saved.symmetry)) {
        setSymmetry(saved.symmetry, false);
      }
      if (typeof saved.smooth === "boolean") {
        state.smooth = saved.smooth;
        if (smoothCheckbox) smoothCheckbox.checked = state.smooth;
      }
      const want = saved.activeMode === "pixel" ? "pixel" : "raster";
      state.mode = want;
      updateModeUI();
      applyModeCanvas(true);
    } catch (_) {
      if (state.mode === "raster") tryRestoreLegacy();
    }
  }

  function onGridChange() {
    if (!gridSelect) return;
    if (gridSelect.value === "custom") {
      syncGridInputs(modes.pixel.gridW, modes.pixel.gridH);
      if (gridWInput) gridWInput.focus();
      return;
    }
    const g = parseGrid(gridSelect.value);
    setGridSize(g.w, g.h, true);
  }

  function onGridApply() {
    const w = gridWInput ? Number(gridWInput.value) : modes.pixel.gridW;
    const h = gridHInput ? Number(gridHInput.value) : modes.pixel.gridH;
    if (!w || !h) return;
    setGridSize(w, h, true);
  }

  // Wire controls
  modeBtns.forEach((btn) => {
    btn.addEventListener("click", () => switchMode(btn.dataset.mode || "raster"));
  });
  toolBtns.forEach((btn) => {
    btn.addEventListener("click", () => setTool(btn.dataset.tool || "brush"));
  });
  swatches.forEach((btn) => {
    btn.addEventListener("click", () => {
      const color = btn.dataset.color;
      if (color) {
        setColor(color);
        setTool("brush");
      }
    });
  });
  if (colorInput) {
    colorInput.addEventListener("input", (e) => {
      setColor(e.target.value);
      setTool("brush");
    });
  }
  if (sizeInput) sizeInput.addEventListener("input", (e) => setSize(e.target.value));
  if (smoothCheckbox) smoothCheckbox.addEventListener("change", (e) => setSmooth(e.target.checked));
  if (gridSelect) gridSelect.addEventListener("change", onGridChange);
  if (gridApplyBtn) gridApplyBtn.addEventListener("click", onGridApply);
  if (gridWInput) {
    gridWInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); onGridApply(); } });
    gridWInput.addEventListener("change", onGridApply);
  }
  if (gridHInput) {
    gridHInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); onGridApply(); } });
    gridHInput.addEventListener("change", onGridApply);
  }
  if (gridModeSelect) {
    gridModeSelect.addEventListener("change", () => {
      state.gridMode = gridModeSelect.value || "thin";
      scheduleGridRender();
      scheduleSave();
    });
  }
  symmetryBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const axis = btn.dataset.symmetry;
      let v = state.symmetry === "vertical" || state.symmetry === "both";
      let h = state.symmetry === "horizontal" || state.symmetry === "both";
      if (axis === "vertical") v = !v;
      else if (axis === "horizontal") h = !h;
      setSymmetry(v && h ? "both" : v ? "vertical" : h ? "horizontal" : "off");
    });
  });
  if (zoomInBtn) zoomInBtn.addEventListener("click", () => {
    if (!viewport) return;
    const r = viewport.getBoundingClientRect();
    zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1.2);
  });
  if (zoomOutBtn) zoomOutBtn.addEventListener("click", () => {
    if (!viewport) return;
    const r = viewport.getBoundingClientRect();
    zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1 / 1.2);
  });
  if (zoomResetBtn) zoomResetBtn.addEventListener("click", resetView);
  if (undoBtn) undoBtn.addEventListener("click", undo);
  if (clearBtn) clearBtn.addEventListener("click", () => {
    if (window.confirm("Очистить холст?")) clearCanvas(true);
  });
  if (saveBtn) saveBtn.addEventListener("click", saveImage);
  if (importBtn && importInput) {
    importBtn.addEventListener("click", () => importInput.click());
    importInput.addEventListener("change", () => {
      const file = importInput.files && importInput.files[0];
      importInput.value = "";
      void importFile(file);
    });
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", (e) => { stopDrawing(e); stopPanning(e); });
  canvas.addEventListener("pointercancel", (e) => { stopDrawing(e); stopPanning(e); });

  if (viewport) {
    viewport.addEventListener("pointerdown", (e) => {
      if (e.target === viewport) onPointerDown(e);
    });
    viewport.addEventListener("pointermove", onPointerMove);
    viewport.addEventListener("pointerup", (e) => { stopDrawing(e); stopPanning(e); });
    viewport.addEventListener("pointercancel", (e) => { stopDrawing(e); stopPanning(e); });
    viewport.addEventListener("contextmenu", (e) => e.preventDefault());
    viewport.addEventListener("wheel", (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      zoomAt(e.clientX, e.clientY, factor);
    }, { passive: false });
  }
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", (e) => { stopDrawing(e); stopPanning(e); });

  window.addEventListener("keydown", (e) => {
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target && e.target.isContentEditable)) return;
    const key = String(e.key || "").toLowerCase();
    if (key === " " || e.code === "Space") {
      state.spacePan = true;
      if (viewport && !state.drawing) viewport.classList.add("is-panning");
      e.preventDefault();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && key === "z") {
      e.preventDefault();
      undo();
    } else if (key === "b") {
      setTool("brush");
    } else if (key === "e") {
      setTool("eraser");
    }
  });
  window.addEventListener("keyup", (e) => {
    if (String(e.key || "") === " " || e.code === "Space") {
      state.spacePan = false;
      if (viewport && !state.panning) viewport.classList.remove("is-panning");
    }
  });

  window.addEventListener("resize", () => {
    fitViewToViewport();
    scheduleRender();
    scheduleGridRender();
  });
  if (typeof ResizeObserver === "function" && viewport) {
    new ResizeObserver(() => {
      fitViewToViewport();
      scheduleRender();
      scheduleGridRender();
    }).observe(viewport);
  }
  window.addEventListener("beforeunload", persist);

  // Init
  setTool("brush");
  setColor(state.color);
  setSize(state.size);
  if (gridModeSelect) gridModeSelect.value = state.gridMode;
  setSymmetry(state.symmetry, false);
  updateModeUI();
  syncGridInputs(modes.pixel.gridW, modes.pixel.gridH);
  syncGridSelect(modes.pixel.gridW, modes.pixel.gridH);
  fitViewToViewport();
  restoreAll();
  updateModeUI();
  fitViewToViewport();
  renderRaster();
  renderGridOverlay();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initDraw, { once: true });
} else {
  initDraw();
}
// SPA navigation preloads scripts before swapping DOM: initialize once the
// fresh editor markup is mounted.
window.addEventListener("zqwy:pagechange", initDraw);
