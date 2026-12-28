/* =========================================================
   js/modules/chaos.js - 混沌动力学实验室（双摆蝴蝶效应 + 洛伦兹吸引子）
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

  const ChaosLab = (() => {
    let wrap, canvas, ctx;
    let width = 0, height = 0, dpr = 1;
    let activeTab = 'pendulum'; // 'pendulum' | 'lorenz'
    let playing = true;
    let rafId = null;
    let lastTime = 0;

    // Double pendulum parameters
    const G = 9.81;
    let m1 = 1.0, m2 = 1.0;
    let l1 = 1.0, l2 = 1.0;
    let initTh1Rad = (120 * Math.PI) / 180;
    let initTh2Rad = (120 * Math.PI) / 180;
    const DELTA_TH1 = 0.001; // 0.001 rad initial perturbation

    let pendA = { th1: initTh1Rad, th2: initTh2Rad, w1: 0, w2: 0 };
    let pendB = { th1: initTh1Rad + DELTA_TH1, th2: initTh2Rad, w1: 0, w2: 0 };
    let trailA = [];
    let trailB = [];
    const MAX_PEND_TRAIL = 260;

    // Lorenz attractor parameters & state
    let sigma = 10.0;
    let rho = 28.0;
    let beta = 8 / 3;
    let lorenzState = { x: 0.1, y: 0.0, z: 0.0 };
    let lorenzTrail = [];
    const MAX_LORENZ_TRAIL = 2600;

    // 3D camera state for Lorenz attractor
    const DEFAULT_VIEW = { yaw: 0.65, pitch: 0.35, zoom: 1.0 };
    let viewYaw = DEFAULT_VIEW.yaw;
    let viewPitch = DEFAULT_VIEW.pitch;
    let viewZoom = DEFAULT_VIEW.zoom;
    let isDragging = false;
    let dragLastX = 0;
    let dragLastY = 0;

    function isAngleSliderDegrees(el) {
      if (!el) return true;
      const maxVal = Number(el.max);
      return Number.isFinite(maxVal) && maxVal > 10;
    }

    function readSliderNumber(id, fallback) {
      const el = document.getElementById(id);
      if (!el) return fallback;
      const v = Number(el.value);
      return Number.isFinite(v) ? v : fallback;
    }

    function formatAngleValue(el, rawVal) {
      if (isAngleSliderDegrees(el)) {
        return `${Math.round(rawVal)}°`;
      }
      return `${rawVal.toFixed(2)} rad`;
    }

    function sliderToRad(el, rawVal) {
      return isAngleSliderDegrees(el) ? (rawVal * Math.PI) / 180 : rawVal;
    }

    function syncControlLabels() {
      const setTxt = (id, text) => {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
      };
      const th1El = document.getElementById('chaos-th1');
      const th2El = document.getElementById('chaos-th2');

      setTxt('chaos-m1-val', m1.toFixed(1));
      setTxt('chaos-m2-val', m2.toFixed(1));
      setTxt('chaos-l1-val', l1 >= 10 ? String(Math.round(l1)) : l1.toFixed(2));
      setTxt('chaos-l2-val', l2 >= 10 ? String(Math.round(l2)) : l2.toFixed(2));

      if (th1El) {
        setTxt('chaos-th1-val', formatAngleValue(th1El, Number(th1El.value)));
      } else {
        setTxt('chaos-th1-val', `${Math.round((initTh1Rad * 180) / Math.PI)}°`);
      }
      if (th2El) {
        setTxt('chaos-th2-val', formatAngleValue(th2El, Number(th2El.value)));
      } else {
        setTxt('chaos-th2-val', `${Math.round((initTh2Rad * 180) / Math.PI)}°`);
      }

      setTxt('chaos-sigma-val', sigma.toFixed(1));
      setTxt('chaos-rho-val', rho.toFixed(1));
      setTxt('chaos-beta-val', beta.toFixed(2));
    }

    function getPhysLength(rawL) {
      return rawL > 10 ? rawL / 100 : Math.max(0.2, rawL);
    }

    // Exact Lagrangian ODE for double pendulum
    function pendulumDerivs(s) {
      const L1 = getPhysLength(l1);
      const L2 = getPhysLength(l2);
      const d = s.th1 - s.th2;
      const sinD = Math.sin(d);
      const cosD = Math.cos(d);
      const denom = 2 * m1 + m2 - m2 * Math.cos(2 * d);

      const a1 = (
        -G * (2 * m1 + m2) * Math.sin(s.th1)
        - m2 * G * Math.sin(s.th1 - 2 * s.th2)
        - 2 * sinD * m2 * (s.w2 * s.w2 * L2 + s.w1 * s.w1 * L1 * cosD)
      ) / (L1 * denom);

      const a2 = (
        2 * sinD * (
          s.w1 * s.w1 * L1 * (m1 + m2)
          + G * (m1 + m2) * Math.cos(s.th1)
          + s.w2 * s.w2 * L2 * m2 * cosD
        )
      ) / (L2 * denom);

      return { dth1: s.w1, dth2: s.w2, dw1: a1, dw2: a2 };
    }

    function rk4PendulumStep(s, dt) {
      const k1 = pendulumDerivs(s);
      const s2 = {
        th1: s.th1 + 0.5 * dt * k1.dth1,
        th2: s.th2 + 0.5 * dt * k1.dth2,
        w1: s.w1 + 0.5 * dt * k1.dw1,
        w2: s.w2 + 0.5 * dt * k1.dw2
      };
      const k2 = pendulumDerivs(s2);
      const s3 = {
        th1: s.th1 + 0.5 * dt * k2.dth1,
        th2: s.th2 + 0.5 * dt * k2.dth2,
        w1: s.w1 + 0.5 * dt * k2.dw1,
        w2: s.w2 + 0.5 * dt * k2.dw2
      };
      const k3 = pendulumDerivs(s3);
      const s4 = {
        th1: s.th1 + dt * k3.dth1,
        th2: s.th2 + dt * k3.dth2,
        w1: s.w1 + dt * k3.dw1,
        w2: s.w2 + dt * k3.dw2
      };
      const k4 = pendulumDerivs(s4);

      s.th1 += (dt / 6) * (k1.dth1 + 2 * k2.dth1 + 2 * k3.dth1 + k4.dth1);
      s.th2 += (dt / 6) * (k1.dth2 + 2 * k2.dth2 + 2 * k3.dth2 + k4.dth2);
      s.w1 += (dt / 6) * (k1.dw1 + 2 * k2.dw1 + 2 * k3.dw1 + k4.dw1);
      s.w2 += (dt / 6) * (k1.dw2 + 2 * k2.dw2 + 2 * k3.dw2 + k4.dw2);
    }

    // Lorenz system ODE
    function lorenzDerivs(s) {
      return {
        dx: sigma * (s.y - s.x),
        dy: s.x * (rho - s.z) - s.y,
        dz: s.x * s.y - beta * s.z
      };
    }

    function rk4LorenzStep(s, dt) {
      const k1 = lorenzDerivs(s);
      const s2 = {
        x: s.x + 0.5 * dt * k1.dx,
        y: s.y + 0.5 * dt * k1.dy,
        z: s.z + 0.5 * dt * k1.dz
      };
      const k2 = lorenzDerivs(s2);
      const s3 = {
        x: s.x + 0.5 * dt * k2.dx,
        y: s.y + 0.5 * dt * k2.dy,
        z: s.z + 0.5 * dt * k2.dz
      };
      const k3 = lorenzDerivs(s3);
      const s4 = {
        x: s.x + dt * k3.dx,
        y: s.y + dt * k3.dy,
        z: s.z + dt * k3.dz
      };
      const k4 = lorenzDerivs(s4);

      s.x += (dt / 6) * (k1.dx + 2 * k2.dx + 2 * k3.dx + k4.dx);
      s.y += (dt / 6) * (k1.dy + 2 * k2.dy + 2 * k3.dy + k4.dy);
      s.z += (dt / 6) * (k1.dz + 2 * k2.dz + 2 * k3.dz + k4.dz);

      // Guard against numeric divergence under extreme parameters
      if (!Number.isFinite(s.x) || !Number.isFinite(s.y) || !Number.isFinite(s.z) ||
          Math.abs(s.x) > 1e4 || Math.abs(s.y) > 1e4 || Math.abs(s.z) > 1e4) {
        s.x = 0.1;
        s.y = 0.0;
        s.z = 0.0;
      }
    }

    function resetPendulum() {
      pendA = { th1: initTh1Rad, th2: initTh2Rad, w1: 0, w2: 0 };
      pendB = { th1: initTh1Rad + DELTA_TH1, th2: initTh2Rad, w1: 0, w2: 0 };
      trailA = [];
      trailB = [];
      updateStatusBadge();
    }

    function resetLorenz() {
      lorenzState = { x: 0.1, y: 0.0, z: 0.0 };
      lorenzTrail = [];
      for (let i = 0; i < 160; i++) {
        rk4LorenzStep(lorenzState, 0.005);
        lorenzTrail.push({ x: lorenzState.x, y: lorenzState.y, z: lorenzState.z });
      }
      updateStatusBadge();
    }

    function reset() {
      if (activeTab === 'pendulum') {
        resetPendulum();
      } else {
        resetLorenz();
      }
      render();
    }

    function resetLorenzView() {
      viewYaw = DEFAULT_VIEW.yaw;
      viewPitch = DEFAULT_VIEW.pitch;
      viewZoom = DEFAULT_VIEW.zoom;
      if (activeTab === 'lorenz') render();
    }

    function updateStatusBadge() {
      const badge = document.getElementById('chaos-status-badge');
      if (!badge) return;
      if (activeTab === 'pendulum') {
        const d1 = Math.abs(pendA.th1 - pendB.th1);
        const d2 = Math.abs(pendA.th2 - pendB.th2);
        const sep = Math.hypot(d1, d2);
        badge.textContent = `初始偏差 0.001 rad · 当前角偏离 Δθ = ${sep.toFixed(4)} rad`;
      } else {
        badge.textContent = `σ=${sigma.toFixed(1)} · ρ=${rho.toFixed(1)} · β=${beta.toFixed(2)} · 轨迹 ${lorenzTrail.length} 点（拖拽旋转 / 滚轮缩放）`;
      }
    }

    function setTab(tab) {
      activeTab = tab === 'lorenz' ? 'lorenz' : 'pendulum';
      document.querySelectorAll('.chaos-tab-btn[data-ctab]').forEach(btn => {
        const active = btn.dataset.ctab === activeTab;
        btn.className = active
          ? 'chaos-tab-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold transition bg-white dark:bg-slate-700 text-cyan-600 dark:text-cyan-300 shadow-xs'
          : 'chaos-tab-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold transition text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200';
      });
      const pendCtrl = document.getElementById('chaos-pendulum-controls');
      const lorCtrl = document.getElementById('chaos-lorenz-controls');
      if (pendCtrl) pendCtrl.classList.toggle('hidden', activeTab !== 'pendulum');
      if (lorCtrl) lorCtrl.classList.toggle('hidden', activeTab !== 'lorenz');
      if (wrap) wrap.style.cursor = activeTab === 'lorenz' ? 'grab' : 'default';
      updateStatusBadge();
      render();
    }

    function togglePlay() {
      playing = !playing;
      const btn = document.getElementById('chaos-play-btn');
      if (btn) btn.textContent = playing ? '暂停' : '继续';
    }

    function resize() {
      if (!wrap || !canvas || !ctx) return;
      const rect = wrap.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      render();
    }

    function drawBackground() {
      const grad = ctx.createRadialGradient(
        width * 0.5, height * 0.45, 20,
        width * 0.5, height * 0.5, Math.max(width, height) * 0.72
      );
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(1, '#050814');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Subtle background grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
      ctx.lineWidth = 1;
      const step = 40;
      ctx.beginPath();
      for (let x = step; x < width; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let y = step; y < height; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();
    }

    function getPendulumCoords(s, pivotX, pivotY, scale) {
      const L1 = getPhysLength(l1) * scale;
      const L2 = getPhysLength(l2) * scale;
      const x1 = pivotX + L1 * Math.sin(s.th1);
      const y1 = pivotY + L1 * Math.cos(s.th1);
      const x2 = x1 + L2 * Math.sin(s.th2);
      const y2 = y1 + L2 * Math.cos(s.th2);
      return { x1, y1, x2, y2 };
    }

    function drawPendulumTrail(trail, rgbStr) {
      if (trail.length < 2) return;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const n = trail.length;
      for (let i = 1; i < n; i++) {
        const t = i / n;
        ctx.strokeStyle = `rgba(${rgbStr}, ${(t * t * 0.85).toFixed(3)})`;
        ctx.lineWidth = 1.0 + t * 2.4;
        ctx.beginPath();
        ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
        ctx.lineTo(trail[i].x, trail[i].y);
        ctx.stroke();
      }
    }

    function drawPendulumArm(coords, pivotX, pivotY, color, glowColor) {
      const r1 = 6 + Math.min(8, m1 * 2.2);
      const r2 = 6 + Math.min(8, m2 * 2.2);

      // Rods
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(pivotX, pivotY);
      ctx.lineTo(coords.x1, coords.y1);
      ctx.lineTo(coords.x2, coords.y2);
      ctx.stroke();

      // Bobs with subtle glow
      ctx.save();
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 14;
      ctx.fillStyle = color;

      ctx.beginPath();
      ctx.arc(coords.x1, coords.y1, r1, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(coords.x2, coords.y2, r2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Inner bright core
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(coords.x1, coords.y1, r1 * 0.35, 0, Math.PI * 2);
      ctx.arc(coords.x2, coords.y2, r2 * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }

    function renderPendulum() {
      const pivotX = width * 0.5;
      const pivotY = height * 0.36;
      const totalL = getPhysLength(l1) + getPhysLength(l2);
      const maxReach = Math.min(width * 0.42, height * 0.56);
      const scale = maxReach / Math.max(0.5, totalL);

      const coordsA = getPendulumCoords(pendA, pivotX, pivotY, scale);
      const coordsB = getPendulumCoords(pendB, pivotX, pivotY, scale);

      // Trails
      drawPendulumTrail(trailB, '244, 63, 94');
      drawPendulumTrail(trailA, '34, 211, 238');

      // Pendulum arms
      drawPendulumArm(coordsB, pivotX, pivotY, '#f43f5e', 'rgba(244, 63, 94, 0.75)');
      drawPendulumArm(coordsA, pivotX, pivotY, '#22d3ee', 'rgba(34, 211, 238, 0.75)');

      // Pivot anchor
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(pivotX, pivotY, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Legend overlay (positioned cleanly below #chaos-status-badge pill)
      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#22d3ee';
      ctx.fillText('● 摆 A (θ₁)', 16, 52);
      ctx.fillStyle = '#f43f5e';
      ctx.fillText('● 摆 B (θ₁ + 0.001 rad)', 16, 70);
    }

    function project3D(x, y, z) {
      const cx = x;
      const cy = y;
      const cz = z - (rho - 1);

      const cosY = Math.cos(viewYaw);
      const sinY = Math.sin(viewYaw);
      const x1 = cx * cosY - cy * sinY;
      const y1 = cx * sinY + cy * cosY;

      const cosP = Math.cos(viewPitch);
      const sinP = Math.sin(viewPitch);
      const y2 = y1 * cosP - cz * sinP;
      const z2 = y1 * sinP + cz * cosP;

      const cameraDist = 92;
      const depth = Math.max(12, cameraDist + y2);
      const baseScale = Math.min(width, height) * 0.0145 * viewZoom;
      const persp = (cameraDist / depth) * baseScale;

      return {
        sx: width * 0.5 + x1 * persp,
        sy: height * 0.52 - z2 * persp,
        depth
      };
    }

    function renderLorenz() {
      // Subtle 3D reference axes centered around attractor
      const origin = project3D(0, 0, rho - 1);
      const axisLen = 18;
      const axes = [
        { p: project3D(axisLen, 0, rho - 1), label: 'X', color: 'rgba(56, 189, 248, 0.35)' },
        { p: project3D(0, axisLen, rho - 1), label: 'Y', color: 'rgba(168, 85, 247, 0.35)' },
        { p: project3D(0, 0, rho - 1 + axisLen), label: 'Z', color: 'rgba(244, 63, 94, 0.35)' }
      ];
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      axes.forEach(ax => {
        ctx.strokeStyle = ax.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(origin.sx, origin.sy);
        ctx.lineTo(ax.p.sx, ax.p.sy);
        ctx.stroke();
        ctx.fillStyle = ax.color;
        ctx.fillText(ax.label, ax.p.sx + 4, ax.p.sy + 3);
      });

      const n = lorenzTrail.length;
      if (n < 2) return;

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      let prev = project3D(lorenzTrail[0].x, lorenzTrail[0].y, lorenzTrail[0].z);
      for (let i = 1; i < n; i++) {
        const pt = lorenzTrail[i];
        const curr = project3D(pt.x, pt.y, pt.z);
        const t = i / n;
        const hue = (190 + t * 155) % 360;
        const alpha = 0.08 + t * t * 0.88;

        ctx.strokeStyle = `hsla(${hue.toFixed(1)}, 92%, 62%, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 0.8 + t * 1.9;
        ctx.beginPath();
        ctx.moveTo(prev.sx, prev.sy);
        ctx.lineTo(curr.sx, curr.sy);
        ctx.stroke();
        prev = curr;
      }

      // Glowing head particle
      ctx.save();
      ctx.shadowColor = '#f43f5e';
      ctx.shadowBlur = 16;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(prev.sx, prev.sy, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function render() {
      if (!ctx || width === 0 || height === 0) return;
      drawBackground();
      if (activeTab === 'pendulum') {
        renderPendulum();
      } else {
        renderLorenz();
      }
    }

    function stepSimulation(dtSec) {
      if (activeTab === 'pendulum') {
        const substeps = 4;
        const subDt = dtSec / substeps;
        for (let i = 0; i < substeps; i++) {
          rk4PendulumStep(pendA, subDt);
          rk4PendulumStep(pendB, subDt);
        }

        if (width > 0 && height > 0) {
          const pivotX = width * 0.5;
          const pivotY = height * 0.36;
          const totalL = getPhysLength(l1) + getPhysLength(l2);
          const maxReach = Math.min(width * 0.42, height * 0.56);
          const scale = maxReach / Math.max(0.5, totalL);
          const cA = getPendulumCoords(pendA, pivotX, pivotY, scale);
          const cB = getPendulumCoords(pendB, pivotX, pivotY, scale);
          trailA.push({ x: cA.x2, y: cA.y2 });
          trailB.push({ x: cB.x2, y: cB.y2 });
          if (trailA.length > MAX_PEND_TRAIL) trailA.shift();
          if (trailB.length > MAX_PEND_TRAIL) trailB.shift();
        }
      } else {
        const substeps = 7;
        const subDt = 0.005;
        for (let i = 0; i < substeps; i++) {
          rk4LorenzStep(lorenzState, subDt);
          lorenzTrail.push({ x: lorenzState.x, y: lorenzState.y, z: lorenzState.z });
          if (lorenzTrail.length > MAX_LORENZ_TRAIL) lorenzTrail.shift();
        }
        if (!isDragging) {
          viewYaw += 0.0018;
        }
      }
      updateStatusBadge();
    }

    function loop(ts) {
      if (!lastTime) lastTime = ts;
      const dtSec = Math.min(0.033, Math.max(0.004, (ts - lastTime) / 1000));
      lastTime = ts;

      if (playing) {
        stepSimulation(dtSec);
      }
      render();
      rafId = requestAnimationFrame(loop);
    }

    function bindSlider(id, onChange) {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', e => {
        onChange(Number(e.target.value), el);
      });
    }

    function init() {
      wrap = document.getElementById('chaos-canvas-wrap');
      canvas = document.getElementById('chaos-canvas');
      if (!wrap || !canvas) return;
      ctx = canvas.getContext('2d');

      // Read initial slider values if present in DOM
      m1 = readSliderNumber('chaos-m1', m1);
      m2 = readSliderNumber('chaos-m2', m2);
      l1 = readSliderNumber('chaos-l1', l1);
      l2 = readSliderNumber('chaos-l2', l2);
      const th1El = document.getElementById('chaos-th1');
      const th2El = document.getElementById('chaos-th2');
      if (th1El) initTh1Rad = sliderToRad(th1El, Number(th1El.value));
      if (th2El) initTh2Rad = sliderToRad(th2El, Number(th2El.value));
      sigma = readSliderNumber('chaos-sigma', sigma);
      rho = readSliderNumber('chaos-rho', rho);
      beta = readSliderNumber('chaos-beta', beta);

      syncControlLabels();

      // Tab buttons
      document.querySelectorAll('.chaos-tab-btn[data-ctab]').forEach(btn => {
        btn.addEventListener('click', () => setTab(btn.dataset.ctab));
      });

      // Pendulum sliders
      bindSlider('chaos-m1', v => { m1 = Math.max(0.1, v); syncControlLabels(); });
      bindSlider('chaos-m2', v => { m2 = Math.max(0.1, v); syncControlLabels(); });
      bindSlider('chaos-l1', v => { l1 = Math.max(0.2, v); trailA = []; trailB = []; syncControlLabels(); });
      bindSlider('chaos-l2', v => { l2 = Math.max(0.2, v); trailA = []; trailB = []; syncControlLabels(); });
      bindSlider('chaos-th1', (v, el) => {
        initTh1Rad = sliderToRad(el, v);
        syncControlLabels();
        resetPendulum();
        render();
      });
      bindSlider('chaos-th2', (v, el) => {
        initTh2Rad = sliderToRad(el, v);
        syncControlLabels();
        resetPendulum();
        render();
      });

      // Lorenz sliders
      bindSlider('chaos-sigma', v => { sigma = v; syncControlLabels(); updateStatusBadge(); });
      bindSlider('chaos-rho', v => { rho = v; syncControlLabels(); updateStatusBadge(); });
      bindSlider('chaos-beta', v => { beta = v; syncControlLabels(); updateStatusBadge(); });

      // 3D drag rotation & wheel zoom for Lorenz view
      canvas.addEventListener('mousedown', e => {
        if (activeTab !== 'lorenz' || e.button !== 0) return;
        isDragging = true;
        dragLastX = e.clientX;
        dragLastY = e.clientY;
        if (wrap) wrap.style.cursor = 'grabbing';
      });
      window.addEventListener('mousemove', e => {
        if (!isDragging) return;
        const dx = e.clientX - dragLastX;
        const dy = e.clientY - dragLastY;
        dragLastX = e.clientX;
        dragLastY = e.clientY;
        viewYaw += dx * 0.008;
        viewPitch += dy * 0.008;
        if (!playing) render();
      });
      window.addEventListener('mouseup', () => {
        if (!isDragging) return;
        isDragging = false;
        if (wrap && activeTab === 'lorenz') wrap.style.cursor = 'grab';
      });

      canvas.addEventListener('wheel', e => {
        if (activeTab !== 'lorenz') return;
        e.preventDefault();
        const factor = e.deltaY > 0 ? 0.92 : 1.08;
        viewZoom = Math.max(0.35, Math.min(3.5, viewZoom * factor));
        if (!playing) render();
      }, { passive: false });

      // Touch drag support for Lorenz view
      canvas.addEventListener('touchstart', e => {
        if (activeTab !== 'lorenz' || e.touches.length !== 1) return;
        e.preventDefault();
        isDragging = true;
        dragLastX = e.touches[0].clientX;
        dragLastY = e.touches[0].clientY;
      }, { passive: false });
      canvas.addEventListener('touchmove', e => {
        if (!isDragging || e.touches.length !== 1) return;
        e.preventDefault();
        const dx = e.touches[0].clientX - dragLastX;
        const dy = e.touches[0].clientY - dragLastY;
        dragLastX = e.touches[0].clientX;
        dragLastY = e.touches[0].clientY;
        viewYaw += dx * 0.008;
        viewPitch += dy * 0.008;
        if (!playing) render();
      }, { passive: false });
      canvas.addEventListener('touchend', () => { isDragging = false; });

      resetPendulum();
      resetLorenz();
      setTab('pendulum');
    }

    function onShow() {
      resize();
      lastTime = 0;
      if (!rafId) rafId = requestAnimationFrame(loop);
    }

    function cleanup() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      isDragging = false;
    }

    return {
      init,
      onShow,
      cleanup,
      resize,
      setTab,
      togglePlay,
      reset,
      resetLorenzView
    };
  })();

  global.ChaosLab = ChaosLab;
  Lab.register('chaos', {
    init: ChaosLab.init,
    mount: ChaosLab.onShow,
    unmount: ChaosLab.cleanup,
    resize: ChaosLab.resize
  });
})(window);
