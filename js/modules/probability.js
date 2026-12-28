/* =========================================================
   js/modules/probability.js - 概率与统计可视化实验室（高尔顿钉板 + 蒙特卡洛求 π）
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

  const ProbabilityLab = (() => {
    let wrap, canvas, ctx;
    let width = 0, height = 0, dpr = 1;
    let activeTab = 'galton'; // 'galton' | 'montecarlo'
    let playing = true;
    let rafId = null;
    let lastTime = 0;

    // Galton board state
    let rows = 12;
    let dropRate = 8; // balls per second
    let spawnAccum = 0;
    let bins = [];
    let galtonTotal = 0;
    let balls = [];
    let pegFlashes = Object.create(null); // key: "r,c" -> intensity [0..1]
    const MAX_ACTIVE_BALLS = 160;

    // Monte Carlo Pi state
    let mcTotal = 0;
    let mcInside = 0;
    let mcPoints = []; // { x, y, inside } in [-1, 1]^2
    let mcHistory = []; // { n, pi }
    const MAX_STORED_POINTS = 12000;
    const MAX_HISTORY_POINTS = 400;

    function readSliderInt(id, fallback, minVal, maxVal) {
      const el = document.getElementById(id);
      if (!el) return fallback;
      const v = Math.round(Number(el.value));
      if (!Number.isFinite(v)) return fallback;
      return Math.max(minVal, Math.min(maxVal, v));
    }

    function syncGaltonUI() {
      const rowsVal = document.getElementById('prob-rows-val');
      const rateVal = document.getElementById('prob-rate-val');
      const totalEl = document.getElementById('prob-galton-total');
      if (rowsVal) rowsVal.textContent = String(rows);
      if (rateVal) rateVal.textContent = `${dropRate}/s`;
      if (totalEl) totalEl.textContent = String(galtonTotal);
    }

    function syncMonteCarloUI() {
      const totalEl = document.getElementById('prob-mc-total');
      const insideEl = document.getElementById('prob-mc-inside');
      const piEl = document.getElementById('prob-mc-pi');
      const errEl = document.getElementById('prob-mc-err');
      if (totalEl) totalEl.textContent = String(mcTotal);
      if (insideEl) insideEl.textContent = String(mcInside);
      if (mcTotal > 0) {
        const piEst = (4 * mcInside) / mcTotal;
        const absErr = Math.abs(piEst - Math.PI);
        if (piEl) piEl.textContent = piEst.toFixed(5);
        if (errEl) errEl.textContent = `${absErr.toFixed(5)} (${((absErr / Math.PI) * 100).toFixed(2)}%)`;
      } else {
        if (piEl) piEl.textContent = '0.00000';
        if (errEl) errEl.textContent = '--';
      }
    }

    function resetGalton() {
      bins = new Array(rows + 1).fill(0);
      galtonTotal = 0;
      balls = [];
      pegFlashes = Object.create(null);
      spawnAccum = 0;
      syncGaltonUI();
    }

    function resetMonteCarlo() {
      mcTotal = 0;
      mcInside = 0;
      mcPoints = [];
      mcHistory = [];
      syncMonteCarloUI();
    }

    function reset() {
      if (activeTab === 'galton') {
        resetGalton();
      } else {
        resetMonteCarlo();
      }
      render();
    }

    function spawnGaltonBall(initialDelay = 0) {
      const path = new Array(rows);
      let bin = 0;
      for (let i = 0; i < rows; i++) {
        const dir = Math.random() < 0.5 ? 0 : 1;
        path[i] = dir;
        bin += dir;
      }
      balls.push({
        path,
        bin,
        row: -1, // -1: falling into row 0, 0..rows-1: hopping between pegs, rows: dropping into bin
        t: -initialDelay,
        col: 0,
        dir: 0
      });
    }

    function fastSimulateGaltonBall() {
      let bin = 0;
      for (let i = 0; i < rows; i++) {
        if (Math.random() < 0.5) bin++;
      }
      bins[bin]++;
      galtonTotal++;
    }

    function burstGalton(n = 100) {
      const count = Math.max(1, Math.round(Number(n) || 100));
      if (!playing) {
        for (let i = 0; i < count; i++) fastSimulateGaltonBall();
        syncGaltonUI();
        render();
        return;
      }
      const animCount = Math.min(count, Math.max(0, MAX_ACTIVE_BALLS - balls.length), 45);
      const instantCount = count - animCount;
      for (let i = 0; i < instantCount; i++) {
        fastSimulateGaltonBall();
      }
      for (let i = 0; i < animCount; i++) {
        spawnGaltonBall(i * 0.08);
      }
      syncGaltonUI();
      render();
    }

    function sampleMonteCarloPoints(count) {
      const n = Math.max(1, Math.round(Number(count) || 1));
      const recordStride = Math.max(1, Math.floor(n / 25));

      for (let i = 0; i < n; i++) {
        const x = Math.random() * 2 - 1;
        const y = Math.random() * 2 - 1;
        const inside = x * x + y * y <= 1;
        mcTotal++;
        if (inside) mcInside++;

        if (mcPoints.length < MAX_STORED_POINTS) {
          mcPoints.push({ x, y, inside });
        } else {
          // Reservoir-style replacement keeps visual density uniform
          const idx = Math.floor(Math.random() * MAX_STORED_POINTS);
          mcPoints[idx] = { x, y, inside };
        }

        if (i === n - 1 || i % recordStride === 0) {
          mcHistory.push({ n: mcTotal, pi: (4 * mcInside) / mcTotal });
        }
      }

      if (mcHistory.length > MAX_HISTORY_POINTS) {
        const decimated = [];
        const step = mcHistory.length / MAX_HISTORY_POINTS;
        for (let i = 0; i < MAX_HISTORY_POINTS - 1; i++) {
          decimated.push(mcHistory[Math.floor(i * step)]);
        }
        decimated.push(mcHistory[mcHistory.length - 1]);
        mcHistory = decimated;
      }

      syncMonteCarloUI();
    }

    function burstMonteCarlo(n = 1000) {
      sampleMonteCarloPoints(n);
      render();
    }

    function setTab(tab) {
      activeTab = tab === 'montecarlo' ? 'montecarlo' : 'galton';
      document.querySelectorAll('.prob-tab-btn[data-ptab]').forEach(btn => {
        const active = btn.dataset.ptab === activeTab;
        btn.className = active
          ? 'prob-tab-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold transition bg-white dark:bg-slate-700 text-cyan-600 dark:text-cyan-300 shadow-xs'
          : 'prob-tab-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold transition text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200';
      });
      const galtonCtrl = document.getElementById('prob-galton-controls');
      const mcCtrl = document.getElementById('prob-mc-controls');
      if (galtonCtrl) galtonCtrl.classList.toggle('hidden', activeTab !== 'galton');
      if (mcCtrl) mcCtrl.classList.toggle('hidden', activeTab !== 'montecarlo');
      render();
    }

    function togglePlay() {
      playing = !playing;
      const btn = document.getElementById('prob-play-btn');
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
        width * 0.5, height * 0.4, 20,
        width * 0.5, height * 0.5, Math.max(width, height) * 0.72
      );
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(1, '#050814');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    function getGaltonLayout() {
      const topPad = 32;
      const bottomPad = 30;
      const boardHeight = Math.max(120, height - topPad - bottomPad);
      const pegRegionTop = topPad + 16;
      const pegRegionH = boardHeight * 0.54;
      const histTop = pegRegionTop + pegRegionH + 14;
      const histBottom = height - bottomPad;
      const histH = Math.max(60, histBottom - histTop);

      const maxSpanW = Math.min(width - 48, 680);
      const spacingX = maxSpanW / (rows + 1);
      const spacingY = pegRegionH / Math.max(1, rows);
      const centerX = width * 0.5;

      return {
        centerX,
        pegRegionTop,
        spacingX,
        spacingY,
        histTop,
        histBottom,
        histH
      };
    }

    function pegPos(layout, r, c) {
      return {
        x: layout.centerX + (c - r * 0.5) * layout.spacingX,
        y: layout.pegRegionTop + r * layout.spacingY
      };
    }

    function binCenterX(layout, k) {
      return layout.centerX + (k - rows * 0.5) * layout.spacingX;
    }

    function stepGalton(dtSec) {
      // Decay peg flash glow
      for (const key in pegFlashes) {
        pegFlashes[key] -= dtSec * 3.2;
        if (pegFlashes[key] <= 0) delete pegFlashes[key];
      }

      // Spawn new balls at configured rate
      spawnAccum += dropRate * dtSec;
      while (spawnAccum >= 1) {
        spawnAccum -= 1;
        if (balls.length < MAX_ACTIVE_BALLS) {
          spawnGaltonBall(0);
        } else {
          fastSimulateGaltonBall();
        }
      }

      const hopSpeed = 7.5; // rows per second
      let landed = false;
      for (let i = balls.length - 1; i >= 0; i--) {
        const b = balls[i];
        b.t += dtSec * hopSpeed;
        if (b.t < 0) continue;

        while (b.t >= 1) {
          b.t -= 1;
          if (b.row === -1) {
            b.row = 0;
            b.col = 0;
            b.dir = b.path[0];
            pegFlashes['0,0'] = 1.0;
          } else if (b.row < rows - 1) {
            b.col += b.dir;
            b.row += 1;
            b.dir = b.path[b.row];
            pegFlashes[`${b.row},${b.col}`] = 1.0;
          } else if (b.row === rows - 1) {
            b.col += b.dir;
            b.row = rows;
          } else {
            bins[b.bin]++;
            galtonTotal++;
            landed = true;
            balls.splice(i, 1);
            break;
          }
        }
      }

      if (landed) syncGaltonUI();
    }

    function renderGalton() {
      const layout = getGaltonLayout();
      const pegR = Math.max(2.2, Math.min(4.5, layout.spacingX * 0.13));
      const ballR = Math.max(2.8, Math.min(5.2, layout.spacingX * 0.17));

      // Draw pegs
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c <= r; c++) {
          const p = pegPos(layout, r, c);
          const flash = pegFlashes[`${r},${c}`] || 0;
          if (flash > 0) {
            ctx.save();
            ctx.shadowColor = '#22d3ee';
            ctx.shadowBlur = 10 * flash;
            ctx.fillStyle = `rgba(34, 211, 238, ${(0.45 + 0.55 * flash).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, pegR + flash * 1.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          } else {
            ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
            ctx.beginPath();
            ctx.arc(p.x, p.y, pegR, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Draw bin dividers & histogram bars
      const mu = rows * 0.5;
      const sigma = Math.sqrt(rows * 0.25);
      const peakTheoretical = galtonTotal > 0
        ? galtonTotal / (sigma * Math.sqrt(2 * Math.PI))
        : 1;
      let maxBin = 1;
      for (let k = 0; k <= rows; k++) {
        if (bins[k] > maxBin) maxBin = bins[k];
      }
      const scaleMax = Math.max(maxBin, peakTheoretical * 1.08, 4);

      // Baseline
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(binCenterX(layout, 0) - layout.spacingX * 0.5, layout.histBottom);
      ctx.lineTo(binCenterX(layout, rows) + layout.spacingX * 0.5, layout.histBottom);
      ctx.stroke();

      const barW = Math.max(4, layout.spacingX * 0.72);
      for (let k = 0; k <= rows; k++) {
        const cx = binCenterX(layout, k);
        const barH = (bins[k] / scaleMax) * (layout.histH - 8);

        // Subtle slot divider
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.beginPath();
        ctx.moveTo(cx - layout.spacingX * 0.5, layout.histTop);
        ctx.lineTo(cx - layout.spacingX * 0.5, layout.histBottom);
        ctx.stroke();

        if (barH > 0.5) {
          const barGrad = ctx.createLinearGradient(0, layout.histBottom - barH, 0, layout.histBottom);
          barGrad.addColorStop(0, '#22d3ee');
          barGrad.addColorStop(1, '#6366f1');
          ctx.fillStyle = barGrad;
          ctx.fillRect(cx - barW * 0.5, layout.histBottom - barH, barW, barH);
        }

        // Bin count label when wide enough
        if (layout.spacingX >= 24 && bins[k] > 0) {
          ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
          ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.textAlign = 'center';
          ctx.fillText(String(bins[k]), cx, layout.histBottom - barH - 5);
        }
      }
      // Rightmost divider
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.beginPath();
      ctx.moveTo(binCenterX(layout, rows) + layout.spacingX * 0.5, layout.histTop);
      ctx.lineTo(binCenterX(layout, rows) + layout.spacingX * 0.5, layout.histBottom);
      ctx.stroke();

      // Theoretical Normal distribution curve overlay
      if (galtonTotal > 0) {
        const samples = 120;
        const leftK = -0.5;
        const rightK = rows + 0.5;
        ctx.save();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2.4;
        ctx.shadowColor = 'rgba(245, 158, 11, 0.65)';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        for (let i = 0; i <= samples; i++) {
          const k = leftK + ((rightK - leftK) * i) / samples;
          const z = (k - mu) / sigma;
          const expected = galtonTotal * (1 / (sigma * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * z * z);
          const x = binCenterX(layout, k);
          const y = layout.histBottom - (expected / scaleMax) * (layout.histH - 8);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Draw falling balls
      ctx.fillStyle = '#38bdf8';
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (b.t < 0) continue;
        let bx, by;
        if (b.row === -1) {
          const p0 = pegPos(layout, 0, 0);
          bx = p0.x;
          by = p0.y - (1 - b.t) * Math.min(26, layout.spacingY * 1.1);
        } else if (b.row < rows) {
          const pStart = pegPos(layout, b.row, b.col);
          const nextX = pStart.x + (b.dir === 1 ? 0.5 : -0.5) * layout.spacingX;
          const nextY = pStart.y + layout.spacingY;
          const arcLift = Math.sin(b.t * Math.PI) * Math.min(8, layout.spacingY * 0.28);
          bx = pStart.x + (nextX - pStart.x) * b.t;
          by = pStart.y + (nextY - pStart.y) * (b.t * b.t) - arcLift;
        } else {
          const targetX = binCenterX(layout, b.bin);
          const startY = layout.pegRegionTop + rows * layout.spacingY;
          const endY = layout.histBottom - (bins[b.bin] / scaleMax) * (layout.histH - 8) - ballR;
          bx = targetX;
          by = startY + (Math.max(startY, endY) - startY) * b.t;
        }
        ctx.beginPath();
        ctx.arc(bx, by, ballR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Legend
      ctx.textAlign = 'left';
      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#22d3ee';
      ctx.fillText('■ 实测落球分布', 16, 22);
      ctx.fillStyle = '#f59e0b';
      ctx.fillText('━ 理论正态曲线 N(μ, σ²)', 130, 22);
    }

    function renderMonteCarlo() {
      const pad = 22;
      const isNarrow = width < 560;
      let sqSize, sqX, sqY, chartX, chartY, chartW, chartH;

      if (isNarrow) {
        sqSize = Math.min(width - pad * 2, height * 0.48 - pad);
        sqX = (width - sqSize) * 0.5;
        sqY = pad;
        chartX = pad + 26;
        chartY = sqY + sqSize + 24;
        chartW = Math.max(80, width - pad * 2 - 26);
        chartH = Math.max(60, height - chartY - pad - 14);
      } else {
        const halfW = width * 0.5;
        sqSize = Math.min(halfW - pad * 1.8, height - pad * 2.4);
        sqX = (halfW - sqSize) * 0.5;
        sqY = (height - sqSize) * 0.5;
        chartX = halfW + 32;
        chartY = pad + 18;
        chartW = Math.max(100, halfW - 32 - pad);
        chartH = Math.max(80, height - pad * 2 - 36);
      }

      // Left half: square & inscribed circle
      const cx = sqX + sqSize * 0.5;
      const cy = sqY + sqSize * 0.5;
      const r = sqSize * 0.5;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(sqX, sqY, sqSize, sqSize);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(sqX, sqY, sqSize, sqSize);

      ctx.strokeStyle = 'rgba(34, 211, 238, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      // Scatter points
      const ptSize = mcPoints.length > 4000 ? 1.6 : 2.1;
      for (let i = 0; i < mcPoints.length; i++) {
        const p = mcPoints[i];
        const px = cx + p.x * r;
        const py = cy - p.y * r;
        ctx.fillStyle = p.inside ? 'rgba(34, 211, 238, 0.85)' : 'rgba(244, 63, 94, 0.75)';
        ctx.fillRect(px - ptSize * 0.5, py - ptSize * 0.5, ptSize, ptSize);
      }

      // Right half: Pi convergence curve
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.fillRect(chartX, chartY, chartW, chartH);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(chartX, chartY, chartW, chartH);

      const yMin = 2.6;
      const yMax = 3.7;
      const mapY = val => {
        const clamped = Math.max(yMin, Math.min(yMax, val));
        return chartY + chartH - ((clamped - yMin) / (yMax - yMin)) * chartH;
      };

      // Y-axis ticks
      ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.75)';
      ctx.textAlign = 'right';
      [2.8, 3.0, 3.2, 3.4, 3.6].forEach(tick => {
        const ty = mapY(tick);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
        ctx.beginPath();
        ctx.moveTo(chartX, ty);
        ctx.lineTo(chartX + chartW, ty);
        ctx.stroke();
        ctx.fillText(tick.toFixed(1), chartX - 6, ty + 3);
      });

      // Dashed horizontal line at Math.PI
      const piY = mapY(Math.PI);
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(chartX, piY);
      ctx.lineTo(chartX + chartW, piY);
      ctx.stroke();
      ctx.restore();

      ctx.textAlign = 'right';
      ctx.fillStyle = '#f59e0b';
      ctx.fillText(`π ≈ ${Math.PI.toFixed(4)}`, chartX + chartW - 6, piY - 6);

      // Convergence curve
      if (mcHistory.length >= 2) {
        const maxN = Math.max(1, mcHistory[mcHistory.length - 1].n);
        ctx.save();
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 2;
        ctx.shadowColor = 'rgba(34, 211, 238, 0.55)';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        for (let i = 0; i < mcHistory.length; i++) {
          const item = mcHistory[i];
          const x = chartX + (item.n / maxN) * chartW;
          const y = mapY(item.pi);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();

        const last = mcHistory[mcHistory.length - 1];
        const lx = chartX + chartW;
        const ly = mapY(last.pi);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(lx, ly, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Chart title & footer
      ctx.textAlign = 'left';
      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText('π 估计值收敛曲线', chartX, chartY - 6);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.75)';
      ctx.textAlign = 'right';
      ctx.fillText(`样本数 N = ${mcTotal}`, chartX + chartW, chartY + chartH + 14);
    }

    function render() {
      if (!ctx || width === 0 || height === 0) return;
      drawBackground();
      if (activeTab === 'galton') {
        renderGalton();
      } else {
        renderMonteCarlo();
      }
    }

    function loop(ts) {
      if (!lastTime) lastTime = ts;
      const dtSec = Math.min(0.05, Math.max(0.004, (ts - lastTime) / 1000));
      lastTime = ts;

      if (playing) {
        if (activeTab === 'galton') {
          stepGalton(dtSec);
        } else {
          sampleMonteCarloPoints(18);
        }
      }

      render();
      rafId = requestAnimationFrame(loop);
    }

    function init() {
      wrap = document.getElementById('prob-canvas-wrap');
      canvas = document.getElementById('prob-canvas');
      if (!wrap || !canvas) return;
      ctx = canvas.getContext('2d');

      rows = readSliderInt('prob-rows-slider', rows, 6, 16);
      dropRate = readSliderInt('prob-rate-slider', dropRate, 1, 60);

      document.querySelectorAll('.prob-tab-btn[data-ptab]').forEach(btn => {
        btn.addEventListener('click', () => setTab(btn.dataset.ptab));
      });

      const rowsSlider = document.getElementById('prob-rows-slider');
      if (rowsSlider) {
        rowsSlider.addEventListener('input', e => {
          const next = Math.max(6, Math.min(16, Math.round(Number(e.target.value) || 12)));
          if (next !== rows) {
            rows = next;
            resetGalton();
            render();
          } else {
            syncGaltonUI();
          }
        });
      }

      const rateSlider = document.getElementById('prob-rate-slider');
      if (rateSlider) {
        rateSlider.addEventListener('input', e => {
          dropRate = Math.max(1, Math.min(60, Math.round(Number(e.target.value) || 8)));
          syncGaltonUI();
        });
      }

      resetGalton();
      resetMonteCarlo();
      setTab('galton');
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
    }

    return {
      init,
      onShow,
      cleanup,
      resize,
      setTab,
      togglePlay,
      reset,
      burstGalton,
      burstMonteCarlo
    };
  })();

  global.ProbabilityLab = ProbabilityLab;
  Lab.register('probability', {
    init: ProbabilityLab.init,
    mount: ProbabilityLab.onShow,
    unmount: ProbabilityLab.cleanup,
    resize: ProbabilityLab.resize
  });
})(window);
