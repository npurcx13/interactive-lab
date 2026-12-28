/* =========================================================
   js/modules/oled.js - 展区三 · 128×64 OLED 像素画板与取模
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

const OledLab = (() => {
  const COLS = 128;
  const ROWS = 64;
  const pixels = new Uint8Array(COLS * ROWS);

  let zoomPct = 250;
  let panX = 0;
  let panY = 0;
  let viewW = 0, viewH = 0, dpr = 1;

  let tool = 'draw'; // 'draw' | 'erase' | 'line' | 'rect' | 'circle'
  let brushSize = 1;
  let scanMode = 'page'; // 'page' | 'vertical' | 'horizontal'
  const undoStack = [];
  const MAX_UNDO = 25;
  let viewport, canvas, ctx, previewCanvas, previewCtx;
  let isDrawing = false;
  let isPanning = false;
  let isShaping = false;
  let spaceHeld = false;
  let panOrigin = { x: 0, y: 0, panX: 0, panY: 0 };
  let drawValue = 1;
  let lastX = -1, lastY = -1;
  let shapeStartX = -1, shapeStartY = -1;
  let shapeCurX = -1, shapeCurY = -1;
  let loadedImage = null;

  function idx(x, y) { return y * COLS + x; }
  function getPixelSize() { return (zoomPct / 100) * 2; }
  function isShapeTool(t) { return t === 'line' || t === 'rect' || t === 'circle'; }

  function setPixel(x, y, val) {
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return;
    pixels[idx(x, y)] = val ? 1 : 0;
  }

  function plotLine(x0, y0, x1, y1, fn) {
    let dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    let dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    while (true) {
      fn(x0, y0);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  function plotRect(x0, y0, x1, y1, fn) {
    const minX = Math.min(x0, x1), maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1), maxY = Math.max(y0, y1);
    for (let x = minX; x <= maxX; x++) {
      fn(x, minY);
      if (maxY !== minY) fn(x, maxY);
    }
    for (let y = minY + 1; y < maxY; y++) {
      fn(minX, y);
      if (maxX !== minX) fn(maxX, y);
    }
  }

  function plotCircle(cx, cy, ex, ey, fn) {
    const r = Math.round(Math.hypot(ex - cx, ey - cy));
    if (r === 0) {
      fn(cx, cy);
      return;
    }
    let x = r;
    let y = 0;
    let err = 1 - x;
    while (x >= y) {
      fn(cx + x, cy + y);
      fn(cx + y, cy + x);
      fn(cx - y, cy + x);
      fn(cx - x, cy + y);
      fn(cx - x, cy - y);
      fn(cx - y, cy - x);
      fn(cx + y, cy - x);
      fn(cx + x, cy - y);
      y++;
      if (err < 0) {
        err += 2 * y + 1;
      } else {
        x--;
        err += 2 * (y - x) + 1;
      }
    }
  }

  function plotShape(mode, x0, y0, x1, y1, fn) {
    if (mode === 'line') plotLine(x0, y0, x1, y1, fn);
    else if (mode === 'rect') plotRect(x0, y0, x1, y1, fn);
    else if (mode === 'circle') plotCircle(x0, y0, x1, y1, fn);
  }

  function drawLine(x0, y0, x1, y1, val) {
    plotLine(x0, y0, x1, y1, (x, y) => setPixel(x, y, val));
  }

  function commitShape(mode, x0, y0, x1, y1, val) {
    pushUndo();
    plotShape(mode, x0, y0, x1, y1, (x, y) => setPixel(x, y, val));
    render();
  }

  function resize() {
    if (!viewport || !canvas) return;
    const rect = viewport.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const firstInit = viewW === 0;
    viewW = rect.width;
    viewH = rect.height;
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    if (firstInit) resetView();
    else render();
  }

  function resetView() {
    zoomPct = viewW > 0 && viewW < 560 ? 175 : 250;
    const ps = getPixelSize();
    panX = Math.round((viewW - COLS * ps) / 2);
    panY = Math.round((viewH - ROWS * ps) / 2);
    const lbl = document.getElementById('oled-zoom-label');
    if (lbl) lbl.textContent = `${Math.round(zoomPct)}%`;
    render();
  }

  function zoomAt(nextPct, pivotX, pivotY) {
    const clamped = Math.max(100, Math.min(600, nextPct));
    const oldPs = getPixelSize();
    const gridX = (pivotX - panX) / oldPs;
    const gridY = (pivotY - panY) / oldPs;
    zoomPct = clamped;
    const newPs = getPixelSize();
    panX = pivotX - gridX * newPs;
    panY = pivotY - gridY * newPs;
    const lbl = document.getElementById('oled-zoom-label');
    if (lbl) lbl.textContent = `${Math.round(zoomPct)}%`;
    render();
  }

  function zoomStep(deltaPct) {
    zoomAt(Math.round((zoomPct + deltaPct) / 25) * 25, viewW / 2, viewH / 2);
  }

  function render() {
    if (!ctx || viewW === 0) return;
    const ps = getPixelSize();
    const boardW = COLS * ps;
    const boardH = ROWS * ps;

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#03060d';
    ctx.fillRect(0, 0, viewW, viewH);

    const bx = Math.round(panX);
    const by = Math.round(panY);
    ctx.fillStyle = '#070d19';
    ctx.fillRect(bx, by, boardW, boardH);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx - 0.5, by - 0.5, boardW + 1, boardH + 1);

    if (ps >= 4) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 1; x < COLS; x++) {
        const px = Math.round(bx + x * ps) + 0.5;
        ctx.moveTo(px, by); ctx.lineTo(px, by + boardH);
      }
      for (let y = 1; y < ROWS; y++) {
        const py = Math.round(by + y * ps) + 0.5;
        ctx.moveTo(bx, py); ctx.lineTo(bx + boardW, py);
      }
      ctx.stroke();

      ctx.strokeStyle = 'rgba(99, 102, 241, 0.24)';
      ctx.beginPath();
      for (let y = 8; y < ROWS; y += 8) {
        const py = Math.round(by + y * ps) + 0.5;
        ctx.moveTo(bx, py); ctx.lineTo(bx + boardW, py);
      }
      ctx.stroke();
    }

    let litCount = 0;
    ctx.fillStyle = '#38bdf8';
    const gap = ps >= 4 ? 1 : 0;
    const imgData = previewCtx ? previewCtx.createImageData(COLS, ROWS) : null;
    const data = imgData ? imgData.data : null;

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const p = pixels[idx(x, y)];
        const dIdx = (y * COLS + x) * 4;
        if (p) {
          litCount++;
          const rx = Math.round(bx + x * ps);
          const ry = Math.round(by + y * ps);
          const rw = Math.max(1, Math.round(bx + (x + 1) * ps) - rx - gap);
          const rh = Math.max(1, Math.round(by + (y + 1) * ps) - ry - gap);
          ctx.fillRect(rx, ry, rw, rh);
          if (data) {
            data[dIdx] = 56; data[dIdx + 1] = 189; data[dIdx + 2] = 248; data[dIdx + 3] = 255;
          }
        } else if (data) {
          data[dIdx] = 5; data[dIdx + 1] = 8; data[dIdx + 2] = 17; data[dIdx + 3] = 255;
        }
      }
    }

    if (isShaping && isShapeTool(tool)) {
      const drawn = new Set();
      ctx.fillStyle = drawValue ? 'rgba(56, 189, 248, 0.68)' : 'rgba(244, 63, 94, 0.68)';
      plotShape(tool, shapeStartX, shapeStartY, shapeCurX, shapeCurY, (x, y) => {
        if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return;
        const key = idx(x, y);
        if (drawn.has(key)) return;
        drawn.add(key);
        const rx = Math.round(bx + x * ps);
        const ry = Math.round(by + y * ps);
        const rw = Math.max(1, Math.round(bx + (x + 1) * ps) - rx - gap);
        const rh = Math.max(1, Math.round(by + (y + 1) * ps) - ry - gap);
        ctx.fillRect(rx, ry, rw, rh);
      });
    }

    if (previewCtx && imgData) {
      previewCtx.putImageData(imgData, 0, 0);
    }
    const countEl = document.getElementById('oled-pixel-count');
    if (countEl) countEl.textContent = `点亮像素: ${litCount}`;
    generateCode();
  }

  function generateCode() {
    const bytes = [];
    if (scanMode === 'page') {
      for (let page = 0; page < ROWS / 8; page++) {
        for (let x = 0; x < COLS; x++) {
          let b = 0;
          for (let bit = 0; bit < 8; bit++) {
            if (pixels[idx(x, page * 8 + bit)]) b |= (1 << bit);
          }
          bytes.push(b);
        }
      }
    } else if (scanMode === 'vertical') {
      for (let x = 0; x < COLS; x++) {
        for (let page = 0; page < ROWS / 8; page++) {
          let b = 0;
          for (let bit = 0; bit < 8; bit++) {
            if (pixels[idx(x, page * 8 + bit)]) b |= (1 << bit);
          }
          bytes.push(b);
        }
      }
    } else {
      for (let y = 0; y < ROWS; y++) {
        for (let colByte = 0; colByte < COLS / 8; colByte++) {
          let b = 0;
          for (let bit = 0; bit < 8; bit++) {
            if (pixels[idx(colByte * 8 + bit, y)]) b |= (1 << (7 - bit));
          }
          bytes.push(b);
        }
      }
    }

    const lines = [];
    let modeTitle = '页寻址模式 (SSD1306 Page Scan, 8x128, LSB Top)';
    if (scanMode === 'vertical') modeTitle = '列扫描模式 (Column-Major Vertical Scan, LSB Top)';
    else if (scanMode === 'horizontal') modeTitle = '横向取模 (Row-Major Horizontal Scan, MSB Left)';

    lines.push(`// 128x64 OLED Bitmap - ${modeTitle}`);
    lines.push(`// Total: ${bytes.length} bytes`);
    lines.push(`const uint8_t oled_bitmap[${bytes.length}] = {`);
    for (let i = 0; i < bytes.length; i += 16) {
      const chunk = bytes.slice(i, i + 16)
        .map(v => '0x' + v.toString(16).toUpperCase().padStart(2, '0'))
        .join(', ');
      const comma = i + 16 < bytes.length ? ',' : '';
      lines.push(`  ${chunk}${comma}`);
    }
    lines.push('};');
    const out = document.getElementById('oled-code-output');
    if (out) out.value = lines.join('\n');
  }

  function copyCode() {
    const textarea = document.getElementById('oled-code-output');
    if (!textarea) return;
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    try {
      document.execCommand('copy');
      showToast('C 语言数组代码已复制到剪贴板！', 'success');
    } catch (e) {
      showToast('复制失败，请手动全选代码复制', 'warn');
    }
  }

  function pushUndo() {
    undoStack.push(new Uint8Array(pixels));
    if (undoStack.length > MAX_UNDO) undoStack.shift();
  }

  function undo() {
    if (undoStack.length === 0) {
      showToast('没有可撤销的操作了', 'info');
      return;
    }
    const prev = undoStack.pop();
    pixels.set(prev);
    render();
    showToast('已撤销上一步', 'info');
  }

  function paintBrush(x, y, val) {
    const r = Math.floor((brushSize - 1) / 2);
    const start = -r;
    const end = brushSize === 2 ? 1 : r;
    for (let dy = start; dy <= end; dy++) {
      for (let dx = start; dx <= end; dx++) {
        setPixel(x + dx, y + dy, val);
      }
    }
  }

  function setBrushSize(sz) {
    brushSize = sz;
    document.querySelectorAll('.oled-bsize-btn').forEach(btn => {
      const active = Number(btn.dataset.obsize) === sz;
      btn.className = active
        ? 'oled-bsize-btn px-2 py-1 rounded-lg text-[11px] font-mono font-semibold transition bg-white dark:bg-slate-700 text-sky-600 dark:text-sky-300 shadow-xs'
        : 'oled-bsize-btn px-2 py-1 rounded-lg text-[11px] font-mono font-semibold transition text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200';
    });
  }

  function reconvertImage(recordUndo) {
    if (!loadedImage) return;
    const threshEl = document.getElementById('oled-img-thresh');
    const threshValEl = document.getElementById('oled-img-thresh-val');
    const ditherEl = document.getElementById('oled-img-dither');
    const invertEl = document.getElementById('oled-img-invert');

    const thresh = threshEl ? Math.max(0, Math.min(255, Number(threshEl.value) || 0)) : 128;
    const dither = ditherEl ? ditherEl.value : 'threshold';
    const invertImg = invertEl ? !!invertEl.checked : false;
    if (threshValEl) threshValEl.textContent = String(thresh);

    if (recordUndo) pushUndo();

    const off = document.createElement('canvas');
    off.width = COLS;
    off.height = ROWS;
    const octx = off.getContext('2d');
    octx.fillStyle = '#000000';
    octx.fillRect(0, 0, COLS, ROWS);
    const scale = Math.min(COLS / loadedImage.width, ROWS / loadedImage.height);
    const dw = loadedImage.width * scale;
    const dh = loadedImage.height * scale;
    octx.drawImage(loadedImage, (COLS - dw) / 2, (ROWS - dh) / 2, dw, dh);
    const imgData = octx.getImageData(0, 0, COLS, ROWS).data;

    const lum = new Float32Array(COLS * ROWS);
    for (let i = 0; i < COLS * ROWS; i++) {
      lum[i] = 0.299 * imgData[i * 4] + 0.587 * imgData[i * 4 + 1] + 0.114 * imgData[i * 4 + 2];
    }

    if (dither === 'floyd') {
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          const i = y * COLS + x;
          const oldVal = lum[i];
          const newVal = oldVal >= thresh ? 255 : 0;
          const err = oldVal - newVal;
          const on = newVal === 255 ? 1 : 0;
          pixels[i] = invertImg ? (on ? 0 : 1) : on;

          if (x + 1 < COLS) lum[i + 1] += err * (7 / 16);
          if (y + 1 < ROWS) {
            if (x > 0) lum[i + COLS - 1] += err * (3 / 16);
            lum[i + COLS] += err * (5 / 16);
            if (x + 1 < COLS) lum[i + COLS + 1] += err * (1 / 16);
          }
        }
      }
    } else {
      for (let i = 0; i < COLS * ROWS; i++) {
        const on = lum[i] >= thresh ? 1 : 0;
        pixels[i] = invertImg ? (on ? 0 : 1) : on;
      }
    }

    render();
  }

  function importImage(file) {
    if (!file) return;
    if (file.type && !file.type.startsWith('image/')) {
      showToast('请拖入或选择图片文件', 'warn');
      return;
    }
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        loadedImage = img;
        reconvertImage(true);
        showToast('图片已二值化并导入 128×64 画板！', 'success');
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  function stampText() {
    const input = document.getElementById('oled-text-input');
    const text = (input ? input.value : '').trim();
    if (!text) {
      showToast('请先输入要绘制的文字', 'warn');
      return;
    }
    pushUndo();
    const off = document.createElement('canvas');
    off.width = COLS;
    off.height = ROWS;
    const octx = off.getContext('2d');
    octx.fillStyle = '#000000';
    octx.fillRect(0, 0, COLS, ROWS);
    octx.fillStyle = '#ffffff';
    octx.textAlign = 'center';
    octx.textBaseline = 'middle';
    const fontSize = text.length > 12 ? 12 : text.length > 8 ? 16 : 20;
    octx.font = `bold ${fontSize}px "JetBrains Mono", "Noto Sans SC", sans-serif`;
    octx.fillText(text, COLS / 2, ROWS / 2);
    const imgData = octx.getImageData(0, 0, COLS, ROWS).data;
    pixels.fill(0);
    for (let i = 0; i < COLS * ROWS; i++) {
      pixels[i] = imgData[i * 4] >= 120 ? 1 : 0;
    }
    render();
    showToast(`已生成「${text}」点阵字模！`, 'success');
  }

  function clear() {
    pushUndo();
    pixels.fill(0);
    render();
  }

  function invert() {
    pushUndo();
    for (let i = 0; i < pixels.length; i++) pixels[i] = pixels[i] ? 0 : 1;
    render();
  }

  function flipH() {
    pushUndo();
    const copy = new Uint8Array(pixels);
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        pixels[idx(x, y)] = copy[idx(COLS - 1 - x, y)];
      }
    }
    render();
    showToast('已水平翻转画板', 'info');
  }

  function flipV() {
    pushUndo();
    const copy = new Uint8Array(pixels);
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        pixels[idx(x, y)] = copy[idx(x, ROWS - 1 - y)];
      }
    }
    render();
    showToast('已垂直翻转画板', 'info');
  }

  function setTool(t) {
    tool = t;
    isShaping = false;
    document.querySelectorAll('.oled-tool-btn').forEach(btn => {
      const active = btn.dataset.otool === t;
      btn.className = active
        ? 'oled-tool-btn px-3 py-1.5 rounded-lg text-xs font-semibold transition bg-white dark:bg-slate-700 text-sky-600 dark:text-sky-300 shadow-xs'
        : 'oled-tool-btn px-3 py-1.5 rounded-lg text-xs font-semibold transition text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200';
    });
  }

  function setScanMode(mode) {
    scanMode = (mode === 'vertical' || mode === 'horizontal' || mode === 'page') ? mode : 'page';
    document.querySelectorAll('.oled-scan-btn').forEach(btn => {
      const active = btn.dataset.oscan === scanMode;
      btn.className = active
        ? 'oled-scan-btn flex-1 py-1.5 rounded-lg text-xs font-semibold transition bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-xs'
        : 'oled-scan-btn flex-1 py-1.5 rounded-lg text-xs font-semibold transition text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200';
    });
    const desc = document.getElementById('oled-scan-desc');
    if (desc) {
      if (scanMode === 'page') {
        desc.textContent = '页寻址 (SSD1306)：8 页 × 128 列，每字节纵向 8 像素，低位在上 (LSB Top)';
      } else if (scanMode === 'vertical') {
        desc.textContent = '列扫描：逐列从左到右输出 8 字节，每字节纵向 8 像素，低位在上 (LSB Top)';
      } else {
        desc.textContent = '逐行式：每字节横向 8 像素，高位在左 (MSB Left)';
      }
    }
    generateCode();
  }

  function loadPreset(name) {
    pixels.fill(0);
    const cx = 64, cy = 32;
    if (name === 'smile') {
      const r = 24;
      for (let a = 0; a < 360; a++) {
        const rad = (a * Math.PI) / 180;
        for (let t = 0; t < 2; t++) {
          setPixel(Math.round(cx + (r - t) * Math.cos(rad)), Math.round(cy + (r - t) * Math.sin(rad)), 1);
        }
      }
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          if (dx * dx + dy * dy <= 9) {
            setPixel(cx - 9 + dx, cy - 7 + dy, 1);
            setPixel(cx + 9 + dx, cy - 7 + dy, 1);
          }
        }
      }
      for (let a = 25; a <= 155; a++) {
        const rad = (a * Math.PI) / 180;
        setPixel(Math.round(cx + 12 * Math.cos(rad)), Math.round(cy + 2 + 11 * Math.sin(rad)), 1);
        setPixel(Math.round(cx + 13 * Math.cos(rad)), Math.round(cy + 3 + 11 * Math.sin(rad)), 1);
      }
    } else if (name === 'heart') {
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          const nx = (x - cx) / 17;
          const ny = -(y - (cy + 3)) / 15;
          const v = Math.pow(nx * nx + ny * ny - 1, 3) - nx * nx * Math.pow(ny, 3);
          if (v <= 0) setPixel(x, y, 1);
        }
      }
    } else if (name === 'battery') {
      for (let x = 30; x <= 92; x++) {
        setPixel(x, 16, 1); setPixel(x, 17, 1);
        setPixel(x, 46, 1); setPixel(x, 47, 1);
      }
      for (let y = 16; y <= 47; y++) {
        setPixel(30, y, 1); setPixel(31, y, 1);
        setPixel(91, y, 1); setPixel(92, y, 1);
      }
      for (let y = 24; y <= 39; y++) {
        for (let x = 93; x <= 98; x++) setPixel(x, y, 1);
      }
      for (let b = 0; b < 3; b++) {
        const bx0 = 36 + b * 17;
        for (let y = 22; y <= 41; y++) {
          for (let x = bx0; x <= bx0 + 12; x++) setPixel(x, y, 1);
        }
      }
    }
    render();
  }

  function screenToGrid(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const ps = getPixelSize();
    const x = Math.floor((clientX - rect.left - panX) / ps);
    const y = Math.floor((clientY - rect.top - panY) / ps);
    return { x, y };
  }

  function init() {
    viewport = document.getElementById('oled-viewport');
    canvas = document.getElementById('oled-canvas');
    if (!viewport || !canvas) return;
    ctx = canvas.getContext('2d');
    previewCanvas = document.getElementById('oled-preview-canvas');
    previewCtx = previewCanvas ? previewCanvas.getContext('2d') : null;

    setTool('draw');
    setBrushSize(1);
    setScanMode('page');

    const imgInput = document.getElementById('oled-img-input');
    if (imgInput) {
      imgInput.addEventListener('change', e => {
        if (e.target.files && e.target.files[0]) importImage(e.target.files[0]);
        e.target.value = '';
      });
    }

    const threshInput = document.getElementById('oled-img-thresh');
    if (threshInput) {
      const threshValEl = document.getElementById('oled-img-thresh-val');
      if (threshValEl) threshValEl.textContent = String(threshInput.value);
      threshInput.addEventListener('input', () => {
        if (threshValEl) threshValEl.textContent = String(threshInput.value);
        if (loadedImage) reconvertImage(false);
      });
    }
    const ditherSelect = document.getElementById('oled-img-dither');
    if (ditherSelect) {
      ditherSelect.addEventListener('change', () => {
        if (loadedImage) reconvertImage(false);
      });
    }
    const invertChk = document.getElementById('oled-img-invert');
    if (invertChk) {
      invertChk.addEventListener('change', () => {
        if (loadedImage) reconvertImage(false);
      });
    }

    // Drag and drop image file onto viewport
    viewport.addEventListener('dragover', e => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      viewport.classList.add('ring-2', 'ring-sky-400');
    });
    viewport.addEventListener('dragleave', () => {
      viewport.classList.remove('ring-2', 'ring-sky-400');
    });
    viewport.addEventListener('drop', e => {
      e.preventDefault();
      viewport.classList.remove('ring-2', 'ring-sky-400');
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) importImage(file);
    });

    const textInput = document.getElementById('oled-text-input');
    if (textInput) {
      textInput.addEventListener('keydown', e => { if (e.key === 'Enter') stampText(); });
    }

    canvas.addEventListener('contextmenu', e => e.preventDefault());

    canvas.addEventListener('mousedown', e => {
      if (e.button === 1 || (e.button === 0 && spaceHeld)) {
        isPanning = true;
        panOrigin = { x: e.clientX, y: e.clientY, panX, panY };
        viewport.style.cursor = 'grabbing';
        e.preventDefault();
        return;
      }
      const pt = screenToGrid(e.clientX, e.clientY);
      if (e.button === 2) drawValue = 0;
      else if (e.button === 0) drawValue = tool === 'erase' ? 0 : 1;
      else return;

      if (isShapeTool(tool)) {
        isShaping = true;
        shapeStartX = pt.x;
        shapeStartY = pt.y;
        shapeCurX = pt.x;
        shapeCurY = pt.y;
        render();
        return;
      }

      pushUndo();
      isDrawing = true;
      lastX = pt.x; lastY = pt.y;
      paintBrush(pt.x, pt.y, drawValue);
      render();
    });

    window.addEventListener('mousemove', e => {
      if (AppState.currentView !== 'oled') return;
      if (isPanning) {
        panX = panOrigin.panX + (e.clientX - panOrigin.x);
        panY = panOrigin.panY + (e.clientY - panOrigin.y);
        render();
        return;
      }
      const pt = screenToGrid(e.clientX, e.clientY);
      const coordLabel = document.getElementById('oled-coord-label');
      if (coordLabel && pt.x >= 0 && pt.x < COLS && pt.y >= 0 && pt.y < ROWS) {
        coordLabel.textContent = `X: ${pt.x}, Y: ${pt.y}`;
      }
      if (isShaping) {
        shapeCurX = pt.x;
        shapeCurY = pt.y;
        render();
        return;
      }
      if (isDrawing) {
        if (lastX >= 0 && lastY >= 0) drawLine(lastX, lastY, pt.x, pt.y, drawValue);
        else setPixel(pt.x, pt.y, drawValue);
        lastX = pt.x; lastY = pt.y;
        render();
      }
    });

    window.addEventListener('mouseup', () => {
      if (isShaping) {
        isShaping = false;
        commitShape(tool, shapeStartX, shapeStartY, shapeCurX, shapeCurY, drawValue);
      }
      isDrawing = false;
      isPanning = false;
      lastX = -1; lastY = -1;
      if (viewport) viewport.style.cursor = spaceHeld ? 'grab' : 'crosshair';
    });

    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const delta = e.deltaY < 0 ? 25 : -25;
      zoomAt(zoomPct + delta, e.clientX - rect.left, e.clientY - rect.top);
    }, { passive: false });

    canvas.addEventListener('touchstart', e => {
      if (e.touches.length !== 1) return;
      e.preventDefault();
      const t = e.touches[0];
      const pt = screenToGrid(t.clientX, t.clientY);
      drawValue = tool === 'erase' ? 0 : 1;
      if (isShapeTool(tool)) {
        isShaping = true;
        shapeStartX = pt.x;
        shapeStartY = pt.y;
        shapeCurX = pt.x;
        shapeCurY = pt.y;
        render();
        return;
      }
      pushUndo();
      isDrawing = true;
      lastX = pt.x; lastY = pt.y;
      setPixel(pt.x, pt.y, drawValue);
      render();
    }, { passive: false });

    canvas.addEventListener('touchmove', e => {
      if ((!isDrawing && !isShaping) || e.touches.length !== 1) return;
      e.preventDefault();
      const t = e.touches[0];
      const pt = screenToGrid(t.clientX, t.clientY);
      if (isShaping) {
        shapeCurX = pt.x;
        shapeCurY = pt.y;
        render();
        return;
      }
      if (lastX >= 0 && lastY >= 0) drawLine(lastX, lastY, pt.x, pt.y, drawValue);
      lastX = pt.x; lastY = pt.y;
      render();
    }, { passive: false });

    canvas.addEventListener('touchend', () => {
      if (isShaping) {
        isShaping = false;
        commitShape(tool, shapeStartX, shapeStartY, shapeCurX, shapeCurY, drawValue);
      }
      isDrawing = false;
      lastX = -1; lastY = -1;
    });

    window.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && AppState.currentView === 'oled') {
        if (document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
          e.preventDefault();
          undo();
          return;
        }
      }
      if (e.code === 'Space' && AppState.currentView === 'oled' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
        spaceHeld = true;
        if (viewport) viewport.style.cursor = 'grab';
        e.preventDefault();
      }
    });

    window.addEventListener('keyup', e => {
      if (e.code === 'Space') {
        spaceHeld = false;
        if (viewport && !isPanning) viewport.style.cursor = 'crosshair';
      }
    });

    loadPreset('smile');
  }

  function onShow() {
    resize();
  }

  return {
    init,
    onShow,
    resize,
    setTool,
    setBrushSize,
    setScanMode,
    invert,
    flipH,
    flipV,
    clear,
    undo,
    zoomStep,
    resetView,
    copyCode,
    loadPreset,
    stampText,
    reconvertImage
  };
})();


  global.OledLab = OledLab;
  Lab.register('oled', {
    init: OledLab.init,
    mount: OledLab.onShow,
    unmount: OledLab.cleanup,
    resize: OledLab.resize
  });
})(window);
