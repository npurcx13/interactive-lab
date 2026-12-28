/* =========================================================
   js/modules/fourier.js - 展区一 · 傅里叶级数旋转圆画波器（预设波形 + 手绘 DFT）
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

const FourierLab = (() => {
  let wrap, canvas, ctx;
  let width = 0, height = 0, dpr = 1;
  let mode = 'preset'; // 'preset' | 'freehand'
  let waveType = 'square';
  let terms = 5;
  let speed = 1.0;
  let time = 0;
  let playing = true;
  let rafId = null;

  const waveTrace = [];

  // 手绘 DFT 状态
  let isDrawing = false;
  let rawPath = [];
  let dftCoeffs = []; // { freq, amp, phase }
  let dftTrace = [];

  const WAVE_LABELS = { square: '方波', sawtooth: '锯齿波', triangle: '三角波' };

  function updateSliderRange(maxVal, nextVal) {
    const slider = document.getElementById('fourier-n-slider');
    const valEl = document.getElementById('fourier-n-val');
    const midEl = document.getElementById('fourier-n-mid');
    const maxEl = document.getElementById('fourier-n-max');
    if (slider) {
      slider.max = String(maxVal);
      terms = Math.max(1, Math.min(maxVal, nextVal));
      slider.value = String(terms);
    }
    if (valEl) valEl.textContent = String(terms);
    if (midEl) midEl.textContent = String(Math.max(1, Math.round(maxVal / 2)));
    if (maxEl) maxEl.textContent = String(maxVal);
  }

  function updateLabel() {
    const el = document.getElementById('fourier-formula-label');
    if (!el) return;
    if (mode === 'preset') {
      el.textContent = `${WAVE_LABELS[waveType] || '方波'} · 谐波项数 N = ${terms}`;
    } else if (isDrawing) {
      el.textContent = `手绘采样中 · 已采集 ${rawPath.length} 个点`;
    } else if (dftCoeffs.length) {
      el.textContent = `手绘 DFT 重建 · 旋转圆 ${Math.min(terms, dftCoeffs.length)} / ${dftCoeffs.length}`;
    } else {
      el.textContent = '手绘模式 (DFT) · 等待绘制封闭图形';
    }
  }

  function updateHint() {
    const hint = document.getElementById('fourier-draw-hint');
    if (!hint) return;
    const show = mode === 'freehand' && !isDrawing && dftCoeffs.length === 0;
    hint.classList.toggle('hidden', !show);
  }

  function setMode(nextMode) {
    mode = nextMode === 'freehand' ? 'freehand' : 'preset';
    isDrawing = false;
    document.querySelectorAll('.fmode-btn').forEach(btn => {
      const active = btn.dataset.fmode === mode;
      btn.className = active
        ? 'fmode-btn px-3 py-1.5 rounded-lg text-xs font-semibold transition bg-white dark:bg-slate-700 text-cyan-600 dark:text-cyan-300 shadow-xs'
        : 'fmode-btn px-3 py-1.5 rounded-lg text-xs font-semibold transition text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200';
    });
    const presetGroup = document.getElementById('fourier-preset-group');
    if (presetGroup) presetGroup.classList.toggle('hidden', mode !== 'preset');
    if (wrap) wrap.style.cursor = mode === 'freehand' ? 'crosshair' : 'default';

    if (mode === 'preset') {
      waveTrace.length = 0;
      time = 0;
      updateSliderRange(25, Math.min(terms, 25));
    } else {
      dftTrace.length = 0;
      time = 0;
      const maxC = Math.max(25, dftCoeffs.length || 60);
      updateSliderRange(maxC, dftCoeffs.length ? Math.min(terms, dftCoeffs.length) : 30);
    }
    updateHint();
    updateLabel();
  }

  function setWave(type) {
    waveType = type;
    waveTrace.length = 0;
    document.querySelectorAll('.fw-btn').forEach(btn => {
      const active = btn.dataset.fw === type;
      btn.className = active
        ? 'fw-btn px-3 py-1.5 rounded-xl text-xs font-semibold transition bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-400/40'
        : 'fw-btn px-3 py-1.5 rounded-xl text-xs font-semibold transition bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700';
    });
    updateLabel();
  }

  function togglePlay() {
    playing = !playing;
    const btn = document.getElementById('fourier-play-btn');
    if (btn) btn.textContent = playing ? '暂停' : '继续';
  }

  function clearTrace() {
    if (mode === 'preset') {
      waveTrace.length = 0;
    } else {
      isDrawing = false;
      rawPath = [];
      dftCoeffs = [];
      dftTrace = [];
      time = 0;
      updateHint();
      updateLabel();
    }
  }

  function resamplePath(pts, targetCount) {
    if (pts.length <= 2) return pts.slice();
    const closed = [...pts, pts[0]];
    const dists = [0];
    let total = 0;
    for (let i = 1; i < closed.length; i++) {
      total += Math.hypot(closed[i].x - closed[i - 1].x, closed[i].y - closed[i - 1].y);
      dists.push(total);
    }
    if (total < 1e-3) return pts.slice(0, targetCount);
    const out = [];
    const step = total / targetCount;
    let seg = 0;
    for (let k = 0; k < targetCount; k++) {
      const d = k * step;
      while (seg < dists.length - 2 && dists[seg + 1] < d) seg++;
      const segLen = Math.max(1e-6, dists[seg + 1] - dists[seg]);
      const t = (d - dists[seg]) / segLen;
      out.push({
        x: closed[seg].x + (closed[seg + 1].x - closed[seg].x) * t,
        y: closed[seg].y + (closed[seg + 1].y - closed[seg].y) * t
      });
    }
    return out;
  }

  function computeDFT(points) {
    const N = points.length;
    const half = Math.floor(N / 2);
    const coeffs = [];
    for (let k = -half; k < N - half; k++) {
      let re = 0, im = 0;
      for (let n = 0; n < N; n++) {
        const phi = (2 * Math.PI * k * n) / N;
        const c = Math.cos(phi);
        const s = Math.sin(phi);
        // (x + i y) * (cos - i sin)
        re += points[n].x * c + points[n].y * s;
        im += points[n].y * c - points[n].x * s;
      }
      re /= N;
      im /= N;
      coeffs.push({
        freq: k,
        amp: Math.hypot(re, im),
        phase: Math.atan2(im, re)
      });
    }
    coeffs.sort((a, b) => b.amp - a.amp);
    return coeffs;
  }

  function finishFreehandDraw() {
    if (!isDrawing) return;
    isDrawing = false;
    if (rawPath.length < 6) {
      rawPath = [];
      updateHint();
      updateLabel();
      return;
    }
    const cx = width / 2;
    const cy = height / 2;
    const sampleCount = Math.min(120, Math.max(32, rawPath.length));
    const sampled = resamplePath(rawPath, sampleCount).map(p => ({ x: p.x - cx, y: p.y - cy }));
    dftCoeffs = computeDFT(sampled);
    dftTrace = [];
    time = 0;
    playing = true;
    const playBtn = document.getElementById('fourier-play-btn');
    if (playBtn) playBtn.textContent = '暂停';
    updateSliderRange(dftCoeffs.length, Math.min(45, dftCoeffs.length));
    updateHint();
    updateLabel();
    Lab.showToast(`已完成 DFT 分解，共生成 ${dftCoeffs.length} 个旋转圆！`, 'success');
  }

  function resize() {
    if (!wrap || !canvas) return;
    const rect = wrap.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawPresetFrame() {
    const cx = Math.min(width * 0.27, 210);
    const cy = height / 2;
    const baseR = Math.min(height * 0.24, cx * 0.56);
    const waveStartX = cx + baseR * 1.65;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, cy); ctx.lineTo(width, cy);
    ctx.moveTo(waveStartX, 20); ctx.lineTo(waveStartX, height - 20);
    ctx.stroke();

    let x = cx, y = cy;
    for (let i = 0; i < terms; i++) {
      let n = i + 1, radius = 0;
      if (waveType === 'square') {
        n = i * 2 + 1;
        radius = baseR * (4 / (n * Math.PI));
      } else if (waveType === 'sawtooth') {
        n = i + 1;
        radius = baseR * (2 / (n * Math.PI)) * (i % 2 === 0 ? 1 : -1);
      } else {
        n = i * 2 + 1;
        radius = baseR * (8 / (Math.PI * Math.PI * n * n)) * (i % 2 === 0 ? 1 : -1);
      }

      const prevX = x, prevY = y;
      const angle = n * time;
      x += radius * Math.cos(angle);
      y += radius * Math.sin(angle);

      ctx.strokeStyle = `rgba(99, 102, 241, ${Math.max(0.16, 0.5 - i * 0.015)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(prevX, prevY, Math.abs(radius), 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(prevX, prevY);
      ctx.lineTo(x, y);
      ctx.stroke();
    }

    if (playing) {
      waveTrace.unshift(y);
      const maxLen = Math.max(80, Math.floor(width - waveStartX - 16));
      if (waveTrace.length > maxLen) waveTrace.length = maxLen;
      time += 0.025 * speed;
    }

    ctx.strokeStyle = 'rgba(244, 114, 182, 0.65)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(waveStartX, y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#f472b6';
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();

    if (waveTrace.length > 1) {
      ctx.save();
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.4;
      ctx.shadowColor = '#06b6d4';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      for (let i = 0; i < waveTrace.length; i++) {
        const px = waveStartX + i;
        if (i === 0) ctx.moveTo(px, waveTrace[i]);
        else ctx.lineTo(px, waveTrace[i]);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawFreehandFrame() {
    const cx = width / 2;
    const cy = height / 2;

    // 淡参考十字轴
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, cy); ctx.lineTo(width, cy);
    ctx.moveTo(cx, 0); ctx.lineTo(cx, height);
    ctx.stroke();

    // 若正在手绘，实时显示原始轨迹
    if (isDrawing && rawPath.length > 1) {
      ctx.save();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(rawPath[0].x, rawPath[0].y);
      for (let i = 1; i < rawPath.length; i++) ctx.lineTo(rawPath[i].x, rawPath[i].y);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (!dftCoeffs.length) return;

    // 原始轨迹淡灰底稿
    if (rawPath.length > 1) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(rawPath[0].x, rawPath[0].y);
      for (let i = 1; i < rawPath.length; i++) ctx.lineTo(rawPath[i].x, rawPath[i].y);
      ctx.closePath();
      ctx.stroke();
    }

    const activeCount = Math.min(terms, dftCoeffs.length);
    let x = cx, y = cy;
    for (let i = 0; i < activeCount; i++) {
      const c = dftCoeffs[i];
      const prevX = x, prevY = y;
      const angle = c.freq * time + c.phase;
      x += c.amp * Math.cos(angle);
      y += c.amp * Math.sin(angle);

      if (c.amp > 1.2) {
        ctx.strokeStyle = `rgba(99, 102, 241, ${Math.max(0.14, 0.45 - i * 0.008)})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(prevX, prevY, c.amp, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(prevX, prevY);
      ctx.lineTo(x, y);
      ctx.stroke();
    }

    if (playing) {
      dftTrace.push({ x, y });
      const dt = (2 * Math.PI) / Math.max(60, dftCoeffs.length) * speed;
      time += dt;
      if (time >= Math.PI * 2) {
        time -= Math.PI * 2;
        dftTrace = [{ x, y }];
      }
    }

    // 重建路径
    if (dftTrace.length > 1) {
      ctx.save();
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.4;
      ctx.shadowColor = '#06b6d4';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(dftTrace[0].x, dftTrace[0].y);
      for (let i = 1; i < dftTrace.length; i++) ctx.lineTo(dftTrace[i].x, dftTrace[i].y);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = '#f472b6';
    ctx.beginPath();
    ctx.arc(x, y, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawFrame() {
    if (!ctx || width === 0) return;
    ctx.fillStyle = '#060b14';
    ctx.fillRect(0, 0, width, height);
    if (mode === 'preset') drawPresetFrame();
    else drawFreehandFrame();
  }

  function loop() {
    if (AppState.currentView !== 'fourier') { rafId = null; return; }
    drawFrame();
    rafId = requestAnimationFrame(loop);
  }

  function getCanvasPos(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  function init() {
    wrap = document.getElementById('fourier-canvas-wrap');
    canvas = document.getElementById('fourier-canvas');
    if (!wrap || !canvas) return;
    ctx = canvas.getContext('2d');

    const nSlider = document.getElementById('fourier-n-slider');
    const sSlider = document.getElementById('fourier-speed-slider');
    if (nSlider) {
      nSlider.addEventListener('input', e => {
        terms = Number(e.target.value);
        document.getElementById('fourier-n-val').textContent = String(terms);
        if (mode === 'freehand') dftTrace = [];
        updateLabel();
      });
    }
    if (sSlider) {
      sSlider.addEventListener('input', e => {
        speed = Number(e.target.value);
        document.getElementById('fourier-speed-val').textContent = `${speed.toFixed(1)}×`;
      });
    }

    canvas.addEventListener('mousedown', e => {
      if (mode !== 'freehand' || e.button !== 0) return;
      isDrawing = true;
      rawPath = [getCanvasPos(e.clientX, e.clientY)];
      dftCoeffs = [];
      dftTrace = [];
      updateHint();
      updateLabel();
    });
    window.addEventListener('mousemove', e => {
      if (!isDrawing) return;
      const p = getCanvasPos(e.clientX, e.clientY);
      const last = rawPath[rawPath.length - 1];
      if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= 3) {
        rawPath.push(p);
        updateLabel();
      }
    });
    window.addEventListener('mouseup', () => { if (isDrawing) finishFreehandDraw(); });

    canvas.addEventListener('touchstart', e => {
      if (mode !== 'freehand' || e.touches.length !== 1) return;
      e.preventDefault();
      isDrawing = true;
      rawPath = [getCanvasPos(e.touches[0].clientX, e.touches[0].clientY)];
      dftCoeffs = [];
      dftTrace = [];
      updateHint();
      updateLabel();
    }, { passive: false });
    canvas.addEventListener('touchmove', e => {
      if (!isDrawing || e.touches.length !== 1) return;
      e.preventDefault();
      const p = getCanvasPos(e.touches[0].clientX, e.touches[0].clientY);
      const last = rawPath[rawPath.length - 1];
      if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= 3) {
        rawPath.push(p);
        updateLabel();
      }
    }, { passive: false });
    canvas.addEventListener('touchend', () => { if (isDrawing) finishFreehandDraw(); });

    setWave('square');
    setMode('preset');
  }

  function onShow() {
    resize();
    if (!rafId) loop();
  }

  function cleanup() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
  }

  return { init, onShow, resize, cleanup, setMode, setWave, togglePlay, clearTrace };
})();

  global.FourierLab = FourierLab;
  Lab.register('fourier', {
    init: FourierLab.init,
    mount: FourierLab.onShow,
    unmount: FourierLab.cleanup,
    resize: FourierLab.resize
  });
})(window);
