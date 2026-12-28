/* =========================================================
   js/modules/linear.js - 展区一 · 2D 线性变换与特征向量可视化实验室
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

  const LinearLab = (() => {
    const PRESETS = {
      identity: [1, 0, 0, 1],
      rot90: [0, -1, 1, 0],
      shear: [1, 1, 0, 1],
      reflect: [-1, 0, 0, 1],
      scale: [1.8, 0, 0, 0.6],
      singular: [1, 2, 0.5, 1]
    };

    const PRESET_NAMES = {
      identity: '单位矩阵 I',
      rot90: '逆时针旋转 90°',
      shear: '水平错切 (Shear)',
      reflect: 'Y 轴镜像反射',
      scale: '非均匀缩放',
      singular: '奇异降维矩阵 (det = 0)'
    };

    // 当前渲染矩阵 [[a, b], [c, d]]，其中 i-hat = (a, c), j-hat = (b, d)
    let mat = [1, 0, 0, 1];
    let targetMat = [1, 0, 0, 1];
    let showEigenvectors = false;

    let wrap = null;
    let canvas = null;
    let ctx = null;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let unitPx = 56;

    let dragging = null; // null | 'i' | 'j'
    let hovering = null; // null | 'i' | 'j'
    let rafId = null;

    const inputIds = ['lin-a', 'lin-b', 'lin-c', 'lin-d'];

    function isDarkMode() {
      return !!(global.AppState && global.AppState.isDark);
    }

    function fmtNum(v, digits = 2) {
      if (!Number.isFinite(v)) return '0';
      const cleaned = Math.abs(v) < 1e-6 ? 0 : v;
      const fixed = cleaned.toFixed(digits);
      return fixed.replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
    }

    function worldToScreen(wx, wy) {
      return {
        x: width / 2 + wx * unitPx,
        y: height / 2 - wy * unitPx
      };
    }

    function screenToWorld(sx, sy) {
      return {
        x: (sx - width / 2) / unitPx,
        y: (height / 2 - sy) / unitPx
      };
    }

    function getCanvasPos(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    }

    function cancelAnim() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    function syncInputsFromMatrix(m) {
      for (let i = 0; i < 4; i++) {
        const el = document.getElementById(inputIds[i]);
        if (el) {
          el.value = fmtNum(m[i], 2);
        }
      }
    }

    function readMatrixFromInputs() {
      const next = mat.slice();
      for (let i = 0; i < 4; i++) {
        const el = document.getElementById(inputIds[i]);
        if (el) {
          const parsed = parseFloat(el.value);
          if (Number.isFinite(parsed)) {
            next[i] = Math.max(-6, Math.min(6, parsed));
          }
        }
      }
      return next;
    }

    function computeEigen(m) {
      const [a, b, c, d] = m;
      const tr = a + d;
      const det = a * d - b * c;
      const disc = tr * tr - 4 * det;

      if (disc < -1e-7) {
        return { hasReal: false, isScalar: false, values: [], vectors: [] };
      }

      if (Math.abs(a - d) < 1e-5 && Math.abs(b) < 1e-5 && Math.abs(c) < 1e-5) {
        return {
          hasReal: true,
          isScalar: true,
          values: [a],
          vectors: [
            { x: 1, y: 0, lambda: a },
            { x: 0, y: 1, lambda: a }
          ]
        };
      }

      const sqrtD = Math.sqrt(Math.max(0, disc));
      const l1 = (tr + sqrtD) / 2;
      const l2 = (tr - sqrtD) / 2;
      const distinct = Math.abs(l1 - l2) > 1e-5;
      const lambdas = distinct ? [l1, l2] : [l1];
      const vectors = [];

      for (let k = 0; k < lambdas.length; k++) {
        const lam = lambdas[k];
        const r1x = a - lam;
        const r1y = b;
        const r2x = c;
        const r2y = d - lam;
        const n1 = r1x * r1x + r1y * r1y;
        const n2 = r2x * r2x + r2y * r2y;

        let vx = 1;
        let vy = 0;
        if (n1 >= n2 && n1 > 1e-12) {
          vx = -r1y;
          vy = r1x;
        } else if (n2 > 1e-12) {
          vx = r2y;
          vy = -r2x;
        }
        const len = Math.hypot(vx, vy);
        if (len > 1e-12) {
          vectors.push({ x: vx / len, y: vy / len, lambda: lam });
        }
      }

      return { hasReal: true, isScalar: false, values: lambdas, vectors };
    }

    function updateReadouts() {
      const [a, b, c, d] = mat;
      const det = a * d - b * c;
      const detEl = document.getElementById('lin-det-val');
      const descEl = document.getElementById('lin-det-desc');
      const eigenEl = document.getElementById('lin-eigen-val');
      const eigenBtn = document.getElementById('lin-eigen-btn');

      if (detEl) {
        detEl.textContent = fmtNum(det, 2);
        detEl.classList.remove('text-emerald-600', 'dark:text-emerald-400', 'text-rose-600', 'dark:text-rose-400', 'text-amber-600', 'dark:text-amber-400');
        if (Math.abs(det) < 1e-6) {
          detEl.classList.add('text-amber-600', 'dark:text-amber-400');
        } else if (det > 0) {
          detEl.classList.add('text-emerald-600', 'dark:text-emerald-400');
        } else {
          detEl.classList.add('text-rose-600', 'dark:text-rose-400');
        }
      }

      if (descEl) {
        if (Math.abs(det) < 1e-6) {
          descEl.textContent = '奇异变换 · 空间降维塌缩（面积归零）';
        } else if (det < 0) {
          descEl.textContent = `定向翻转 · 面积缩放 ${fmtNum(Math.abs(det), 2)}×`;
        } else if (Math.abs(det - 1) < 1e-4) {
          descEl.textContent = '保定向 · 保面积变换';
        } else {
          descEl.textContent = `保定向 · 面积缩放 ${fmtNum(det, 2)}×`;
        }
      }

      const eigen = computeEigen(mat);
      if (eigenEl) {
        if (!eigen.hasReal) {
          eigenEl.textContent = '无实特征向量（旋转分量）';
        } else if (eigen.isScalar) {
          eigenEl.textContent = `λ = ${fmtNum(eigen.values[0], 2)}（任意方向均为特征方向）`;
        } else if (eigen.values.length === 1) {
          eigenEl.textContent = `λ = ${fmtNum(eigen.values[0], 2)}（重根）`;
        } else {
          eigenEl.textContent = `λ₁ = ${fmtNum(eigen.values[0], 2)}, λ₂ = ${fmtNum(eigen.values[1], 2)}`;
        }
      }

      if (eigenBtn) {
        eigenBtn.setAttribute('aria-pressed', showEigenvectors ? 'true' : 'false');
        eigenBtn.classList.toggle('ring-2', showEigenvectors);
        eigenBtn.classList.toggle('ring-amber-400/70', showEigenvectors);
      }
    }

    function animateMatrix(from, to, durationMs) {
      cancelAnim();
      const start = performance.now();
      const duration = Math.max(120, durationMs);

      function step(now) {
        const rawT = Math.min(1, (now - start) / duration);
        // easeInOutCubic
        const t = rawT < 0.5
          ? 4 * rawT * rawT * rawT
          : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

        for (let i = 0; i < 4; i++) {
          mat[i] = from[i] + (to[i] - from[i]) * t;
        }
        draw();

        if (rawT < 1) {
          rafId = requestAnimationFrame(step);
        } else {
          mat = to.slice();
          rafId = null;
          draw();
        }
      }

      rafId = requestAnimationFrame(step);
    }

    function applyPreset(name) {
      const preset = PRESETS[name];
      if (!preset) return;
      targetMat = preset.slice();
      syncInputsFromMatrix(targetMat);
      if (width > 0 && height > 0) {
        animateMatrix(mat.slice(), targetMat, 480);
      } else {
        mat = targetMat.slice();
        updateReadouts();
      }
      if (Lab && typeof Lab.showToast === 'function' && PRESET_NAMES[name]) {
        Lab.showToast(`已应用预设：${PRESET_NAMES[name]}`, 'info');
      }
    }

    function animateFromIdentity() {
      targetMat = readMatrixFromInputs();
      syncInputsFromMatrix(targetMat);
      animateMatrix([1, 0, 0, 1], targetMat, 750);
    }

    function toggleEigenvectors() {
      showEigenvectors = !showEigenvectors;
      draw();
    }

    function drawArrow(x1, y1, x2, y2, color, lineWidth, isHighlighted) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);

      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = isHighlighted ? lineWidth + 1.2 : lineWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (len < 2) {
        ctx.beginPath();
        ctx.arc(x1, y1, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      const headLen = Math.min(14, Math.max(8, len * 0.22));
      const angle = Math.atan2(dy, dx);
      const shaftEndX = x2 - Math.cos(angle) * (headLen * 0.65);
      const shaftEndY = y2 - Math.sin(angle) * (headLen * 0.65);

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(shaftEndX, shaftEndY);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(
        x2 - headLen * Math.cos(angle - Math.PI / 6),
        y2 - headLen * Math.sin(angle - Math.PI / 6)
      );
      ctx.lineTo(
        x2 - headLen * Math.cos(angle + Math.PI / 6),
        y2 - headLen * Math.sin(angle + Math.PI / 6)
      );
      ctx.closePath();
      ctx.fill();

      // 可拖拽手柄圆环
      ctx.beginPath();
      ctx.arc(x2, y2, isHighlighted ? 8.5 : 6, 0, Math.PI * 2);
      ctx.fillStyle = isDarkMode() ? 'rgba(15, 23, 42, 0.75)' : 'rgba(255, 255, 255, 0.85)';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = color;
      ctx.stroke();

      ctx.restore();
    }

    function drawVectorLabel(sx, sy, text, color, offsetX, offsetY) {
      const dark = isDarkMode();
      ctx.save();
      ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
      const padX = 7;
      const h = 22;
      const w = ctx.measureText(text).width + padX * 2;
      let bx = sx + offsetX;
      let by = sy + offsetY;
      bx = Math.max(8, Math.min(width - w - 8, bx));
      by = Math.max(8, Math.min(height - h - 8, by));

      ctx.fillStyle = dark ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.92)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(bx, by, w, h, 7);
      } else {
        ctx.rect(bx, by, w, h);
      }
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + padX, by + h / 2 + 0.5);
      ctx.restore();
    }

    function draw() {
      if (!ctx || width <= 0 || height <= 0) return;

      const dark = isDarkMode();
      const [a, b, c, d] = mat;
      const det = a * d - b * c;
      const origin = worldToScreen(0, 0);

      // 1. 清空画布背景
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = dark ? '#0b1120' : '#f8fafc';
      ctx.fillRect(0, 0, width, height);

      const maxUnitsX = Math.ceil(width / (2 * unitPx)) + 2;
      const maxUnitsY = Math.ceil(height / (2 * unitPx)) + 2;
      const gridRange = Math.max(maxUnitsX, maxUnitsY, 10);

      // 2. 绘制浅色原始参考网格
      ctx.save();
      ctx.strokeStyle = dark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(100, 116, 139, 0.14)';
      ctx.lineWidth = 1;
      for (let i = -maxUnitsX; i <= maxUnitsX; i++) {
        const p = worldToScreen(i, 0);
        ctx.beginPath();
        ctx.moveTo(p.x, 0);
        ctx.lineTo(p.x, height);
        ctx.stroke();
      }
      for (let j = -maxUnitsY; j <= maxUnitsY; j++) {
        const p = worldToScreen(0, j);
        ctx.beginPath();
        ctx.moveTo(0, p.y);
        ctx.lineTo(width, p.y);
        ctx.stroke();
      }

      // 原始坐标轴
      ctx.strokeStyle = dark ? 'rgba(148, 163, 184, 0.3)' : 'rgba(100, 116, 139, 0.32)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, origin.y);
      ctx.lineTo(width, origin.y);
      ctx.moveTo(origin.x, 0);
      ctx.lineTo(origin.x, height);
      ctx.stroke();

      // 原始单位正方形虚线轮廓
      const u10 = worldToScreen(1, 0);
      const u11 = worldToScreen(1, 1);
      const u01 = worldToScreen(0, 1);
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = dark ? 'rgba(148, 163, 184, 0.32)' : 'rgba(100, 116, 139, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(origin.x, origin.y);
      ctx.lineTo(u10.x, u10.y);
      ctx.lineTo(u11.x, u11.y);
      ctx.lineTo(u01.x, u01.y);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // 3. 绘制变换后的网格
      ctx.save();
      const span = gridRange + 4;
      for (let i = -span; i <= span; i++) {
        const isAxis = i === 0;
        const pStart = worldToScreen(a * i + b * (-span), c * i + d * (-span));
        const pEnd = worldToScreen(a * i + b * span, c * i + d * span);
        ctx.strokeStyle = isAxis
          ? (dark ? 'rgba(56, 189, 248, 0.62)' : 'rgba(14, 165, 233, 0.65)')
          : (dark ? 'rgba(56, 189, 248, 0.22)' : 'rgba(14, 165, 233, 0.24)');
        ctx.lineWidth = isAxis ? 1.8 : 1;
        ctx.beginPath();
        ctx.moveTo(pStart.x, pStart.y);
        ctx.lineTo(pEnd.x, pEnd.y);
        ctx.stroke();
      }
      for (let j = -span; j <= span; j++) {
        const isAxis = j === 0;
        const pStart = worldToScreen(a * (-span) + b * j, c * (-span) + d * j);
        const pEnd = worldToScreen(a * span + b * j, c * span + d * j);
        ctx.strokeStyle = isAxis
          ? (dark ? 'rgba(129, 140, 248, 0.62)' : 'rgba(99, 102, 241, 0.65)')
          : (dark ? 'rgba(129, 140, 248, 0.22)' : 'rgba(99, 102, 241, 0.24)');
        ctx.lineWidth = isAxis ? 1.8 : 1;
        ctx.beginPath();
        ctx.moveTo(pStart.x, pStart.y);
        ctx.lineTo(pEnd.x, pEnd.y);
        ctx.stroke();
      }
      ctx.restore();

      // 4. 绘制实特征向量方向线（开启时）
      if (showEigenvectors) {
        const eigen = computeEigen(mat);
        if (eigen.hasReal && eigen.vectors.length > 0) {
          ctx.save();
          const diag = Math.hypot(width, height) / unitPx + 2;
          const colors = ['#f59e0b', '#a855f7'];
          eigen.vectors.forEach((vec, idx) => {
            const p1 = worldToScreen(-vec.x * diag, -vec.y * diag);
            const p2 = worldToScreen(vec.x * diag, vec.y * diag);
            const col = colors[idx % colors.length];

            ctx.strokeStyle = col;
            ctx.lineWidth = 2;
            ctx.setLineDash([8, 6]);
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
            ctx.setLineDash([]);

            // 特征方向单位提示箭头
            const tip = worldToScreen(vec.x * 1.4, vec.y * 1.4);
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.arc(tip.x, tip.y, 4, 0, Math.PI * 2);
            ctx.fill();

            ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
            const tag = eigen.isScalar
              ? `λ=${fmtNum(vec.lambda, 2)}`
              : `λ${idx + 1}=${fmtNum(vec.lambda, 2)}`;
            ctx.fillText(tag, tip.x + 8, tip.y - 6);
          });
          ctx.restore();
        }
      }

      // 5. 绘制变换后的单位平行四边形
      const pI = worldToScreen(a, c);
      const pJ = worldToScreen(b, d);
      const pIJ = worldToScreen(a + b, c + d);

      let polyFill, polyStroke;
      if (Math.abs(det) < 1e-6) {
        polyFill = dark ? 'rgba(245, 158, 11, 0.25)' : 'rgba(245, 158, 11, 0.22)';
        polyStroke = '#f59e0b';
      } else if (det > 0) {
        polyFill = dark ? 'rgba(16, 185, 129, 0.24)' : 'rgba(16, 185, 129, 0.20)';
        polyStroke = '#10b981';
      } else {
        polyFill = dark ? 'rgba(244, 63, 94, 0.24)' : 'rgba(244, 63, 94, 0.20)';
        polyStroke = '#f43f5e';
      }

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(origin.x, origin.y);
      ctx.lineTo(pI.x, pI.y);
      ctx.lineTo(pIJ.x, pIJ.y);
      ctx.lineTo(pJ.x, pJ.y);
      ctx.closePath();
      ctx.fillStyle = polyFill;
      ctx.fill();
      ctx.strokeStyle = polyStroke;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();

      // 6. 绘制基向量 i-hat (emerald) 和 j-hat (rose)
      drawArrow(origin.x, origin.y, pI.x, pI.y, '#10b981', 3.2, dragging === 'i' || hovering === 'i');
      drawArrow(origin.x, origin.y, pJ.x, pJ.y, '#f43f5e', 3.2, dragging === 'j' || hovering === 'j');

      // 原点圆点
      ctx.save();
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = dark ? '#e2e8f0' : '#1e293b';
      ctx.fill();
      ctx.restore();

      // 基向量标签
      drawVectorLabel(pI.x, pI.y, `î (${fmtNum(a, 2)}, ${fmtNum(c, 2)})`, '#10b981', 10, -28);
      drawVectorLabel(pJ.x, pJ.y, `ĵ (${fmtNum(b, 2)}, ${fmtNum(d, 2)})`, '#f43f5e', 10, 8);

      updateReadouts();
    }

    function hitTestHandle(px, py) {
      const pI = worldToScreen(mat[0], mat[2]);
      const pJ = worldToScreen(mat[1], mat[3]);
      const distI = Math.hypot(px - pI.x, py - pI.y);
      const distJ = Math.hypot(px - pJ.x, py - pJ.y);
      const threshold = 22;
      if (distI <= threshold && distI <= distJ) return 'i';
      if (distJ <= threshold) return 'j';
      return null;
    }

    function updateFromPointer(px, py, snapToGrid) {
      if (!dragging) return;
      const w = screenToWorld(px, py);
      let wx = Math.max(-6, Math.min(6, w.x));
      let wy = Math.max(-6, Math.min(6, w.y));
      if (snapToGrid) {
        wx = Math.round(wx * 2) / 2;
        wy = Math.round(wy * 2) / 2;
      } else {
        wx = Math.round(wx * 20) / 20;
        wy = Math.round(wy * 20) / 20;
      }

      if (dragging === 'i') {
        mat[0] = wx;
        mat[2] = wy;
      } else if (dragging === 'j') {
        mat[1] = wx;
        mat[3] = wy;
      }
      targetMat = mat.slice();
      syncInputsFromMatrix(mat);
      draw();
    }

    function resize() {
      if (!wrap || !canvas || !ctx) return;
      const rect = wrap.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      width = rect.width;
      height = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      unitPx = Math.max(36, Math.min(72, Math.min(width, height) / 7.5));
      draw();
    }

    function init() {
      wrap = document.getElementById('linear-canvas-wrap');
      canvas = document.getElementById('linear-canvas');
      if (!wrap || !canvas) return;
      ctx = canvas.getContext('2d');

      inputIds.forEach((id, idx) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('input', () => {
          const val = parseFloat(el.value);
          if (!Number.isFinite(val)) return;
          cancelAnim();
          mat[idx] = Math.max(-6, Math.min(6, val));
          targetMat = mat.slice();
          draw();
        });
      });

      canvas.addEventListener('mousedown', e => {
        if (e.button !== 0) return;
        const pos = getCanvasPos(e.clientX, e.clientY);
        const hit = hitTestHandle(pos.x, pos.y);
        if (hit) {
          cancelAnim();
          dragging = hit;
          canvas.style.cursor = 'grabbing';
          draw();
        }
      });

      window.addEventListener('mousemove', e => {
        if (dragging) {
          const pos = getCanvasPos(e.clientX, e.clientY);
          updateFromPointer(pos.x, pos.y, e.shiftKey);
        } else if (canvas && wrap && !wrap.closest('.hidden')) {
          const rect = canvas.getBoundingClientRect();
          if (
            e.clientX >= rect.left &&
            e.clientX <= rect.right &&
            e.clientY >= rect.top &&
            e.clientY <= rect.bottom
          ) {
            const hit = hitTestHandle(e.clientX - rect.left, e.clientY - rect.top);
            if (hit !== hovering) {
              hovering = hit;
              canvas.style.cursor = hit ? 'grab' : 'default';
              draw();
            }
          } else if (hovering !== null) {
            hovering = null;
            canvas.style.cursor = 'default';
            draw();
          }
        }
      });

      window.addEventListener('mouseup', () => {
        if (dragging) {
          dragging = null;
          canvas.style.cursor = hovering ? 'grab' : 'default';
          draw();
        }
      });

      canvas.addEventListener('touchstart', e => {
        if (e.touches.length !== 1) return;
        const pos = getCanvasPos(e.touches[0].clientX, e.touches[0].clientY);
        const hit = hitTestHandle(pos.x, pos.y);
        if (hit) {
          e.preventDefault();
          cancelAnim();
          dragging = hit;
          draw();
        }
      }, { passive: false });

      canvas.addEventListener('touchmove', e => {
        if (!dragging || e.touches.length !== 1) return;
        e.preventDefault();
        const pos = getCanvasPos(e.touches[0].clientX, e.touches[0].clientY);
        updateFromPointer(pos.x, pos.y, false);
      }, { passive: false });

      canvas.addEventListener('touchend', () => {
        if (dragging) {
          dragging = null;
          draw();
        }
      });

      syncInputsFromMatrix(mat);
      updateReadouts();
    }

    function onShow() {
      resize();
    }

    function cleanup() {
      cancelAnim();
      dragging = null;
      hovering = null;
    }

    return {
      init,
      onShow,
      cleanup,
      resize,
      draw,
      applyPreset,
      animateFromIdentity,
      toggleEigenvectors
    };
  })();

  global.LinearLab = LinearLab;
  Lab.register('linear', {
    init: LinearLab.init,
    mount: LinearLab.onShow,
    unmount: LinearLab.cleanup,
    onThemeChange: () => LinearLab.draw(),
    resize: LinearLab.resize
  });
})(window);
