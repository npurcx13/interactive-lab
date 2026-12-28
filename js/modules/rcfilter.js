/* =========================================================
   js/modules/rcfilter.js - RC Filter & Charge/Discharge Lab
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

  const RcFilterLab = (() => {
    const V_HIGH = 5.0;
    const V_LOW = 0.0;
    const FIN_RATIO_MAX = 20;

    let filterType = 'lpf'; // 'lpf' | 'hpf'
    let rVal = 10;
    let rUnit = 1000;
    let cVal = 100;
    let cUnit = 1e-9;
    let finSliderVal = 400;

    let timeWrap, timeCanvas, timeCtx;
    let timeW = 0, timeH = 0, timeDpr = 1;

    let bodeWrap, bodeCanvas, bodeCtx;
    let bodeW = 0, bodeH = 0, bodeDpr = 1;
    let hoverFreqRatio = null; // null when pointer not hovering

    let elRSlider, elRUnit, elRVal;
    let elCSlider, elCUnit, elCVal;
    let elFinSlider, elFinVal;
    let elTauVal, elFcVal, elWcVal, elFormulaText;
    let elBodeHover;
    let typeButtons = [];

    function getParams() {
      const R = Math.max(1e-3, rVal * rUnit);
      const C = Math.max(1e-15, cVal * cUnit);
      const tau = R * C;
      const wc = 1 / tau;
      const fc = wc / (2 * Math.PI);
      const fin = fc * Math.pow(FIN_RATIO_MAX, (finSliderVal - 500) / 500);
      return { R, C, tau, wc, fc, fin };
    }

    function formatTime(sec) {
      if (sec < 1e-6) return `${(sec * 1e9).toFixed(sec * 1e9 >= 100 ? 0 : 1)} ns`;
      if (sec < 1e-3) return `${(sec * 1e6).toFixed(sec * 1e6 >= 100 ? 0 : 2)} μs`;
      if (sec < 1) return `${(sec * 1e3).toFixed(sec * 1e3 >= 100 ? 1 : 2)} ms`;
      return `${sec.toFixed(sec >= 100 ? 1 : 2)} s`;
    }

    function formatFreq(hz) {
      if (hz >= 1e6) return `${(hz / 1e6).toFixed(hz >= 1e8 ? 1 : 2)} MHz`;
      if (hz >= 1e3) return `${(hz / 1e3).toFixed(hz >= 1e5 ? 1 : 2)} kHz`;
      if (hz >= 1) return `${hz.toFixed(hz >= 100 ? 1 : 2)} Hz`;
      return `${hz.toFixed(3)} Hz`;
    }

    function formatOmega(rad) {
      if (rad >= 1e6) return `${(rad / 1e6).toFixed(2)} Mrad/s`;
      if (rad >= 1e3) return `${(rad / 1e3).toFixed(2)} krad/s`;
      return `${rad.toFixed(rad >= 100 ? 1 : 2)} rad/s`;
    }

    function formatR(ohm) {
      if (ohm >= 1e6) return `${(ohm / 1e6).toFixed(ohm % 1e6 === 0 ? 0 : 2)} MΩ`;
      if (ohm >= 1e3) return `${(ohm / 1e3).toFixed(ohm % 1e3 === 0 ? 0 : 2)} kΩ`;
      return `${ohm.toFixed(ohm % 1 === 0 ? 0 : 1)} Ω`;
    }

    function formatC(farad) {
      if (farad >= 1e-6) return `${(farad * 1e6).toFixed(Math.abs(farad * 1e6 - Math.round(farad * 1e6)) < 1e-6 ? 0 : 2)} μF`;
      if (farad >= 1e-9) return `${(farad * 1e9).toFixed(Math.abs(farad * 1e9 - Math.round(farad * 1e9)) < 1e-6 ? 0 : 2)} nF`;
      return `${(farad * 1e12).toFixed(Math.abs(farad * 1e12 - Math.round(farad * 1e12)) < 1e-6 ? 0 : 1)} pF`;
    }

    function evalTransfer(f, fc) {
      const ratio = f / fc;
      if (filterType === 'lpf') {
        const magDb = -10 * Math.log10(1 + ratio * ratio);
        const phaseDeg = -Math.atan(ratio) * (180 / Math.PI);
        return { magDb, phaseDeg };
      }
      const magDb = 20 * Math.log10(ratio / Math.sqrt(1 + ratio * ratio));
      const phaseDeg = Math.atan(1 / ratio) * (180 / Math.PI);
      return { magDb, phaseDeg };
    }

    function evalVout(tLocal, halfT, tau) {
      const E = Math.exp(-halfT / tau);
      const v0Lpf = (V_HIGH * E) / (1 + E);
      const v1Lpf = V_HIGH / (1 + E);
      if (tLocal < halfT) {
        const vLpf = V_HIGH - (V_HIGH - v0Lpf) * Math.exp(-tLocal / tau);
        return filterType === 'lpf' ? vLpf : V_HIGH - vLpf;
      }
      const vLpf = v1Lpf * Math.exp(-(tLocal - halfT) / tau);
      return filterType === 'lpf' ? vLpf : V_LOW - vLpf;
    }

    function resizeOne(wrap, canvas, ctx) {
      if (!wrap || !canvas || !ctx) return null;
      const rect = wrap.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = rect.width;
      const h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w, h, dpr };
    }

    function resize() {
      const tSize = resizeOne(timeWrap, timeCanvas, timeCtx);
      if (tSize) {
        timeW = tSize.w;
        timeH = tSize.h;
        timeDpr = tSize.dpr;
      }
      const bSize = resizeOne(bodeWrap, bodeCanvas, bodeCtx);
      if (bSize) {
        bodeW = bSize.w;
        bodeH = bSize.h;
        bodeDpr = bSize.dpr;
      }
      draw();
    }

    function drawTimeDomain(params) {
      if (!timeCtx || timeW === 0 || timeH === 0) return;
      const ctx = timeCtx;
      const w = timeW;
      const h = timeH;

      ctx.fillStyle = '#060b14';
      ctx.fillRect(0, 0, w, h);

      const padL = 48;
      const padR = 18;
      const padT = 26;
      const padB = 30;
      const gw = w - padL - padR;
      const gh = h - padT - padB;
      if (gw <= 0 || gh <= 0) return;

      const isLpf = filterType === 'lpf';
      const vMin = isLpf ? -0.35 : -5.5;
      const vMax = isLpf ? 5.65 : 5.5;
      const yOf = (v) => padT + ((vMax - v) / (vMax - vMin)) * gh;

      const periods = 2;
      const T = 1 / params.fin;
      const halfT = T / 2;
      const totalT = periods * T;
      const xOf = (t) => padL + (t / totalT) * gw;

      // Grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i <= 8; i++) {
        const x = padL + (gw * i) / 8;
        ctx.moveTo(x, padT);
        ctx.lineTo(x, padT + gh);
      }
      const vTicks = isLpf ? [0, 2.5, 5] : [-5, -2.5, 0, 2.5, 5];
      for (const vt of vTicks) {
        const y = yOf(vt);
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + gw, y);
      }
      ctx.stroke();

      // Emphasize 0V axis
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, yOf(0));
      ctx.lineTo(padL + gw, yOf(0));
      ctx.stroke();

      // Y-axis labels
      ctx.fillStyle = '#64748b';
      ctx.font = '11px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (const vt of vTicks) {
        ctx.fillText(`${vt.toFixed(1)}V`, padL - 7, yOf(vt));
      }

      // X-axis time labels
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let i = 0; i <= 4; i++) {
        const t = (totalT * i) / 4;
        ctx.fillText(formatTime(t), xOf(t), padT + gh + 8);
      }

      // Square-wave input Vin (dashed slate/sky)
      ctx.save();
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.6)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      for (let p = 0; p < periods; p++) {
        const t0 = p * T;
        const tMid = t0 + halfT;
        const tEnd = t0 + T;
        if (p === 0) ctx.moveTo(xOf(t0), yOf(V_LOW));
        ctx.lineTo(xOf(t0), yOf(V_HIGH));
        ctx.lineTo(xOf(tMid), yOf(V_HIGH));
        ctx.lineTo(xOf(tMid), yOf(V_LOW));
        ctx.lineTo(xOf(tEnd), yOf(V_LOW));
      }
      ctx.stroke();
      ctx.restore();

      // Output waveform Vout (glowing emerald for LPF, rose/amber for HPF)
      const strokeColor = isLpf ? '#34d399' : '#fb7185';
      const glowColor = isLpf ? '#10b981' : '#f43f5e';
      const steps = Math.max(240, Math.min(800, Math.round(gw * 1.5)));

      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2.4;
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      for (let p = 0; p < periods; p++) {
        const segSteps = Math.max(60, Math.floor(steps / (periods * 2)));
        // High half-period
        for (let s = 0; s <= segSteps; s++) {
          const tl = (halfT * s) / segSteps;
          const x = xOf(p * T + tl);
          const y = yOf(evalVout(tl, halfT, params.tau));
          if (p === 0 && s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        // Low half-period
        for (let s = 0; s <= segSteps; s++) {
          const tl = halfT + (halfT * s) / segSteps;
          const x = xOf(p * T + tl);
          const y = yOf(evalVout(Math.min(tl, T - 1e-12), halfT, params.tau));
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
      ctx.restore();

      // 1tau (63.2%), 3tau (95.0%), 5tau (99.3%) markers on the first rising edge
      const markers = [
        { k: 1, label: '1τ (63.2%)' },
        { k: 3, label: '3τ (95.0%)' },
        { k: 5, label: '5τ (99.3%)' }
      ];
      ctx.font = '10px "JetBrains Mono", monospace';
      for (const m of markers) {
        const tm = m.k * params.tau;
        if (tm > halfT) continue;
        const x = xOf(tm);
        const v = evalVout(tm, halfT, params.tau);
        const y = yOf(v);

        ctx.save();
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(x, padT);
        ctx.lineTo(x, padT + gh);
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.fillStyle = '#fbbf24';
        ctx.shadowColor = '#f59e0b';
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.arc(x, y, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Place label with collision avoidance near right edge / top
        const textW = ctx.measureText(m.label).width;
        const alignRight = x + textW + 8 > padL + gw;
        const lx = alignRight ? x - 6 : x + 6;
        const ly = isLpf ? Math.max(padT + 10, y - 10) : Math.min(padT + gh - 12, y - 12);
        ctx.fillStyle = '#fde68a';
        ctx.textAlign = alignRight ? 'right' : 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(m.label, lx, ly);
      }

      // Legend
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#7dd3fc';
      ctx.fillText('-- Vin (0–5V)', padL + 4, 12);
      ctx.fillStyle = strokeColor;
      ctx.fillText(`— Vout (${isLpf ? 'LPF' : 'HPF'})`, padL + 108, 12);
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'right';
      ctx.fillText(`T/2 = ${(halfT / params.tau).toFixed(2)}τ`, padL + gw, 12);
    }

    function drawBodePlot(params) {
      if (!bodeCtx || bodeW === 0 || bodeH === 0) return;
      const ctx = bodeCtx;
      const w = bodeW;
      const h = bodeH;

      ctx.fillStyle = '#060b14';
      ctx.fillRect(0, 0, w, h);

      const padL = 48;
      const padR = 46;
      const padT = 26;
      const padB = 30;
      const gw = w - padL - padR;
      const gh = h - padT - padB;
      if (gw <= 0 || gh <= 0) return;

      const fMin = params.fc / 100;
      const fMax = params.fc * 100;
      const logMin = Math.log10(fMin);
      const logMax = Math.log10(fMax);
      const xOfF = (f) => padL + ((Math.log10(f) - logMin) / (logMax - logMin)) * gw;

      const dbMin = -45;
      const dbMax = 5;
      const yOfDb = (db) => padT + ((dbMax - db) / (dbMax - dbMin)) * gh;

      const isLpf = filterType === 'lpf';
      const phMin = isLpf ? -90 : 0;
      const phMax = isLpf ? 0 : 90;
      const yOfPh = (deg) => padT + ((phMax - deg) / (phMax - phMin)) * gh;

      // Grid: vertical decades
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let d = -2; d <= 2; d++) {
        const f = params.fc * Math.pow(10, d);
        const x = xOfF(f);
        ctx.moveTo(x, padT);
        ctx.lineTo(x, padT + gh);
      }
      // Horizontal dB ticks
      const dbTicks = [0, -10, -20, -30, -40];
      for (const db of dbTicks) {
        const y = yOfDb(db);
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + gw, y);
      }
      ctx.stroke();

      // Minor log ticks inside each decade
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
      ctx.beginPath();
      for (let d = -2; d < 2; d++) {
        for (let k = 2; k <= 9; k++) {
          const f = params.fc * Math.pow(10, d) * k;
          const x = xOfF(f);
          ctx.moveTo(x, padT);
          ctx.lineTo(x, padT + gh);
        }
      }
      ctx.stroke();

      // Left axis: Magnitude (dB)
      ctx.fillStyle = '#22d3ee';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (const db of dbTicks) {
        ctx.fillText(`${db} dB`, padL - 6, yOfDb(db));
      }

      // Right axis: Phase (deg)
      const phTicks = isLpf ? [0, -45, -90] : [90, 45, 0];
      ctx.fillStyle = '#fbbf24';
      ctx.textAlign = 'left';
      for (const deg of phTicks) {
        ctx.fillText(`${deg > 0 ? '+' : ''}${deg}°`, padL + gw + 6, yOfPh(deg));
      }

      // Bottom axis: Frequency labels
      ctx.fillStyle = '#64748b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let d = -2; d <= 2; d++) {
        const f = params.fc * Math.pow(10, d);
        ctx.fillText(formatFreq(f), xOfF(f), padT + gh + 8);
      }

      // -3 dB reference line & fc vertical dashed line
      const xFc = xOfF(params.fc);
      const y3dB = yOfDb(-3);
      ctx.save();
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(xFc, padT);
      ctx.lineTo(xFc, padT + gh);
      ctx.moveTo(padL, y3dB);
      ctx.lineTo(padL + gw, y3dB);
      ctx.stroke();
      ctx.restore();

      // Phase curve (amber)
      const samples = Math.max(180, Math.round(gw));
      ctx.save();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.8;
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = 5;
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const frac = i / samples;
        const f = fMin * Math.pow(fMax / fMin, frac);
        const { phaseDeg } = evalTransfer(f, params.fc);
        const x = padL + frac * gw;
        const y = yOfPh(phaseDeg);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      // Magnitude curve (cyan)
      ctx.save();
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.4;
      ctx.shadowColor = '#06b6d4';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const frac = i / samples;
        const f = fMin * Math.pow(fMax / fMin, frac);
        const { magDb } = evalTransfer(f, params.fc);
        const clampedDb = Math.max(dbMin, Math.min(dbMax, magDb));
        const x = padL + frac * gw;
        const y = yOfDb(clampedDb);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      // -3 dB glowing cutoff dot at fc
      ctx.save();
      ctx.fillStyle = '#fb7185';
      ctx.shadowColor = '#f43f5e';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(xFc, y3dB, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = '#fda4af';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = isLpf ? 'right' : 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`fc = ${formatFreq(params.fc)} (-3 dB)`, isLpf ? xFc - 8 : xFc + 8, y3dB - 6);

      // -20 dB/dec roll-off slope annotation
      const slopeF = isLpf ? params.fc * 14 : params.fc / 14;
      const slopePt = evalTransfer(slopeF, params.fc);
      const slopeX = xOfF(slopeF);
      const slopeY = yOfDb(Math.max(dbMin + 4, Math.min(dbMax - 4, slopePt.magDb)));
      ctx.fillStyle = '#67e8f9';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(isLpf ? '-20 dB/dec' : '+20 dB/dec (-20 dB/dec roll-off)', slopeX, Math.max(padT + 14, slopeY - 12));

      // Legend
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#22d3ee';
      ctx.fillText('— Gain (dB)', padL + 4, 12);
      ctx.fillStyle = '#fbbf24';
      ctx.fillText('— Phase (°)', padL + 90, 12);

      // Hover crosshair
      if (hoverFreqRatio !== null) {
        const clampedRatio = Math.max(0.01, Math.min(100, hoverFreqRatio));
        const fHover = params.fc * clampedRatio;
        const { magDb, phaseDeg } = evalTransfer(fHover, params.fc);
        const hx = xOfF(fHover);
        const hyMag = yOfDb(Math.max(dbMin, Math.min(dbMax, magDb)));
        const hyPh = yOfPh(phaseDeg);

        ctx.save();
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(hx, padT);
        ctx.lineTo(hx, padT + gh);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = '#22d3ee';
        ctx.beginPath();
        ctx.arc(hx, hyMag, 3.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(hx, hyPh, 3.5, 0, Math.PI * 2);
        ctx.fill();

        if (elBodeHover) {
          elBodeHover.textContent = `f = ${formatFreq(fHover)} | Gain = ${magDb.toFixed(2)} dB | Phase = ${phaseDeg > 0 ? '+' : ''}${phaseDeg.toFixed(1)}°`;
        }
      }
    }

    function draw() {
      const params = getParams();
      drawTimeDomain(params);
      drawBodePlot(params);
    }

    function updateTypeButtons() {
      typeButtons.forEach((btn) => {
        const active = btn.dataset.rctype === filterType;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }

    function updateUI() {
      const params = getParams();
      if (elRVal) elRVal.textContent = formatR(params.R);
      if (elCVal) elCVal.textContent = formatC(params.C);
      if (elFinVal) elFinVal.textContent = formatFreq(params.fin);
      if (elTauVal) elTauVal.textContent = formatTime(params.tau);
      if (elFcVal) elFcVal.textContent = formatFreq(params.fc);
      if (elWcVal) elWcVal.textContent = formatOmega(params.wc);
      if (elFormulaText) {
        if (filterType === 'lpf') {
          elFormulaText.textContent = 'H(jω) = 1 / (1 + jωRC)  |  LPF: Vout(t) = Vin·(1 - e^(-t/τ))';
        } else {
          elFormulaText.textContent = 'H(jω) = jωRC / (1 + jωRC)  |  HPF: Vout(t) = Vin·e^(-t/τ)';
        }
      }
      updateTypeButtons();
      draw();
    }

    function setType(type) {
      if (type !== 'lpf' && type !== 'hpf') return;
      filterType = type;
      updateUI();
    }

    function handleBodeMove(e) {
      if (!bodeCanvas || bodeW === 0) return;
      const rect = bodeCanvas.getBoundingClientRect();
      const padL = 48;
      const padR = 46;
      const gw = bodeW - padL - padR;
      const x = e.clientX - rect.left;
      if (x < padL || x > padL + gw || gw <= 0) {
        handleBodeLeave();
        return;
      }
      const frac = (x - padL) / gw;
      hoverFreqRatio = Math.pow(10, -2 + frac * 4);
      drawBodePlot(getParams());
    }

    function handleBodeLeave() {
      hoverFreqRatio = null;
      if (elBodeHover) elBodeHover.textContent = '悬停波特图查看频率 / 增益 / 相位';
      drawBodePlot(getParams());
    }

    function init() {
      timeWrap = document.getElementById('rc-time-wrap');
      timeCanvas = document.getElementById('rc-time-canvas');
      bodeWrap = document.getElementById('rc-bode-wrap');
      bodeCanvas = document.getElementById('rc-bode-canvas');
      if (!timeWrap || !timeCanvas || !bodeWrap || !bodeCanvas) return;

      timeCtx = timeCanvas.getContext('2d');
      bodeCtx = bodeCanvas.getContext('2d');

      elRSlider = document.getElementById('rc-r-slider');
      elRUnit = document.getElementById('rc-r-unit');
      elRVal = document.getElementById('rc-r-val');

      elCSlider = document.getElementById('rc-c-slider');
      elCUnit = document.getElementById('rc-c-unit');
      elCVal = document.getElementById('rc-c-val');

      elFinSlider = document.getElementById('rc-fin-slider');
      elFinVal = document.getElementById('rc-fin-val');

      elTauVal = document.getElementById('rc-tau-val');
      elFcVal = document.getElementById('rc-fc-val');
      elWcVal = document.getElementById('rc-wc-val');
      elFormulaText = document.getElementById('rc-formula-text');
      elBodeHover = document.getElementById('rc-bode-hover');

      typeButtons = Array.from(document.querySelectorAll('.rc-type-btn[data-rctype]'));
      typeButtons.forEach((btn) => {
        btn.addEventListener('click', () => setType(btn.dataset.rctype));
      });

      if (elRSlider) {
        rVal = parseFloat(elRSlider.value) || 10;
        elRSlider.addEventListener('input', (e) => {
          rVal = parseFloat(e.target.value) || 1;
          updateUI();
        });
      }
      if (elRUnit) {
        rUnit = parseFloat(elRUnit.value) || 1000;
        elRUnit.addEventListener('change', (e) => {
          rUnit = parseFloat(e.target.value) || 1;
          updateUI();
        });
      }
      if (elCSlider) {
        cVal = parseFloat(elCSlider.value) || 100;
        elCSlider.addEventListener('input', (e) => {
          cVal = parseFloat(e.target.value) || 1;
          updateUI();
        });
      }
      if (elCUnit) {
        cUnit = parseFloat(elCUnit.value) || 1e-9;
        elCUnit.addEventListener('change', (e) => {
          cUnit = parseFloat(e.target.value) || 1e-12;
          updateUI();
        });
      }
      if (elFinSlider) {
        const parsed = parseFloat(elFinSlider.value);
        if (!Number.isNaN(parsed)) finSliderVal = parsed;
        elFinSlider.addEventListener('input', (e) => {
          finSliderVal = parseFloat(e.target.value);
          updateUI();
        });
      }

      bodeCanvas.addEventListener('mousemove', handleBodeMove);
      bodeCanvas.addEventListener('mouseleave', handleBodeLeave);

      updateUI();
    }

    function onShow() {
      resize();
      updateUI();
    }

    function cleanup() {
      hoverFreqRatio = null;
    }

    return { init, onShow, cleanup, resize, draw, setType };
  })();

  global.RcFilterLab = RcFilterLab;
  Lab.register('rcfilter', {
    init: RcFilterLab.init,
    mount: RcFilterLab.onShow,
    unmount: RcFilterLab.cleanup,
    onThemeChange: () => RcFilterLab.draw(),
    resize: RcFilterLab.resize
  });
})(window);
