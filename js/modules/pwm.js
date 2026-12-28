/* =========================================================
   js/modules/pwm.js - 展区三 · PWM 波形与定时器模拟器
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

const PwmLab = (() => {
  let sysclk = 72_000_000;
  const MIN_FREQ = 50;
  const MAX_FREQ = 20000;

  let freq = 50;
  let duty = 7.5;
  let codeStyle = 'hal'; // 'hal' | 'std'
  let lastCodeOutput = '';
  let lastSolution = { psc: 71, arr: 19999, ccr: 1500, actualFreq: 50, actualDuty: 7.5, err: 0, tickHz: 1_000_000 };
  let wrap, canvas, ctx;
  let width = 0, height = 0, dpr = 1;

  function sliderToFreq(v) {
    return MIN_FREQ * Math.pow(MAX_FREQ / MIN_FREQ, v / 1000);
  }

  function freqToSlider(f) {
    const clamped = Math.max(MIN_FREQ, Math.min(MAX_FREQ, f));
    return Math.round(1000 * Math.log(clamped / MIN_FREQ) / Math.log(MAX_FREQ / MIN_FREQ));
  }

  function formatFreq(f) {
    if (f >= 1_000_000) return `${(f / 1_000_000).toFixed(3)} MHz`;
    if (f >= 1000) return `${(f / 1000).toFixed(2)} kHz`;
    return `${f >= 100 ? Math.round(f) : f.toFixed(2)} Hz`;
  }

  function formatTimeMs(ms) {
    if (ms >= 1) return `${ms.toFixed(2)} ms`;
    return `${(ms * 1000).toFixed(1)} μs`;
  }

  function solveCandidates(targetFreq, targetDuty) {
    const idealTotal = sysclk / Math.max(0.01, targetFreq);
    const pscSet = new Set([
      Math.max(0, Math.round(sysclk / 1_000_000) - 1),
      Math.max(0, Math.round(sysclk / 10_000_000) - 1),
      Math.max(0, Math.round(sysclk / 100_000) - 1),
      0,
      Math.max(0, Math.ceil(idealTotal / 65536) - 1),
      Math.max(0, Math.ceil(idealTotal / 20000) - 1),
      Math.max(0, Math.ceil(idealTotal / 10000) - 1),
      Math.max(0, Math.ceil(idealTotal / 1000) - 1)
    ]);

    // Add fine local search around minimum valid PSC for minimal frequency error
    const minPsc = Math.max(0, Math.ceil(idealTotal / 65536) - 1);
    if (minPsc <= 65535) {
      for (let d = 0; d <= 128; d++) {
        const p = minPsc + d;
        if (p <= 65535) pscSet.add(p);
      }
      const step = Math.max(1, Math.floor((Math.min(65535, Math.ceil(idealTotal / 2)) - minPsc) / 64));
      for (let p = minPsc; p <= 65535; p += step) {
        pscSet.add(p);
        if (idealTotal / (p + 1) < 2) break;
      }
    }

    const list = [];
    for (const psc of pscSet) {
      if (psc < 0 || psc > 65535) continue;
      const arr = Math.max(1, Math.min(65535, Math.round(idealTotal / (psc + 1)) - 1));
      const actualFreq = sysclk / ((psc + 1) * (arr + 1));
      const err = Math.abs(actualFreq - targetFreq) / targetFreq;
      const ccr = Math.max(0, Math.min(arr + 1, Math.round((targetDuty / 100) * (arr + 1))));
      const actualDuty = (ccr / (arr + 1)) * 100;
      const tickHz = sysclk / (psc + 1);
      list.push({ psc, arr, ccr, actualFreq, actualDuty, err, tickHz });
    }
    list.sort((a, b) => (a.err - b.err) || (b.arr - a.arr));
    return list.slice(0, 3);
  }

  function buildCodeTemplate(sol, style) {
    const mhz = (sysclk / 1_000_000).toFixed(sysclk % 1_000_000 === 0 ? 0 : 2);
    if (style === 'std') {
      return [
        `// STM32 Standard Peripheral Library (${mhz} MHz SYSCLK)`,
        `// Target: ${formatFreq(freq)}, Actual: ${formatFreq(sol.actualFreq)} (Err ${(sol.err * 100).toFixed(3)}%)`,
        `TIM_TimeBaseInitTypeDef TIM_TimeBaseStruct;`,
        `TIM_OCInitTypeDef TIM_OCInitStruct;`,
        ``,
        `TIM_TimeBaseStruct.TIM_Prescaler = ${sol.psc};`,
        `TIM_TimeBaseStruct.TIM_Period = ${sol.arr};`,
        `TIM_TimeBaseStruct.TIM_CounterMode = TIM_CounterMode_Up;`,
        `TIM_TimeBaseStruct.TIM_ClockDivision = TIM_CKD_DIV1;`,
        `TIM_TimeBaseInit(TIM1, &TIM_TimeBaseStruct);`,
        ``,
        `TIM_OCInitStruct.TIM_OCMode = TIM_OCMode_PWM1;`,
        `TIM_OCInitStruct.TIM_OutputState = TIM_OutputState_Enable;`,
        `TIM_OCInitStruct.TIM_Pulse = ${sol.ccr}; // Duty ${sol.actualDuty.toFixed(2)}%`,
        `TIM_OCInitStruct.TIM_OCPolarity = TIM_OCPolarity_High;`,
        `TIM_OC1Init(TIM1, &TIM_OCInitStruct);`,
        `TIM_OC1PreloadConfig(TIM1, TIM_OCPreload_Enable);`,
        `TIM_Cmd(TIM1, ENABLE);`
      ].join('\n');
    }
    return [
      `// STM32 HAL Library (${mhz} MHz SYSCLK)`,
      `// Target: ${formatFreq(freq)}, Actual: ${formatFreq(sol.actualFreq)} (Err ${(sol.err * 100).toFixed(3)}%)`,
      `htim1.Instance = TIM1;`,
      `htim1.Init.Prescaler = ${sol.psc};`,
      `htim1.Init.CounterMode = TIM_COUNTERMODE_UP;`,
      `htim1.Init.Period = ${sol.arr};`,
      `htim1.Init.ClockDivision = TIM_CLOCKDIVISION_DIV1;`,
      `htim1.Init.AutoReloadPreload = TIM_AUTORELOAD_PRELOAD_ENABLE;`,
      `HAL_TIM_PWM_Init(&htim1);`,
      ``,
      `TIM_OC_InitTypeDef sConfigOC = {0};`,
      `sConfigOC.OCMode = TIM_OCMODE_PWM1;`,
      `sConfigOC.Pulse = ${sol.ccr}; // Duty ${sol.actualDuty.toFixed(2)}%`,
      `sConfigOC.OCPolarity = TIM_OCPOLARITY_HIGH;`,
      `HAL_TIM_PWM_ConfigChannel(&htim1, &sConfigOC, TIM_CHANNEL_1);`,
      `HAL_TIM_PWM_Start(&htim1, TIM_CHANNEL_1);`,
      `// Runtime duty update:`,
      `__HAL_TIM_SET_COMPARE(&htim1, TIM_CHANNEL_1, ${sol.ccr});`
    ].join('\n');
  }

  function renderCodeOutput() {
    lastCodeOutput = buildCodeTemplate(lastSolution, codeStyle);
    const outEl = document.getElementById('pwm-code-output');
    if (outEl) {
      if (outEl.tagName === 'TEXTAREA' || outEl.tagName === 'INPUT') {
        outEl.value = lastCodeOutput;
      } else {
        outEl.textContent = lastCodeOutput;
      }
    }
    const snippetEl = document.getElementById('pwm-hal-snippet');
    if (snippetEl) {
      snippetEl.textContent = codeStyle === 'std'
        ? `TIM_SetCompare1(TIM1, ${lastSolution.ccr});`
        : `__HAL_TIM_SET_COMPARE(&htim1, TIM_CHANNEL_1, ${lastSolution.ccr});`;
    }
  }

  function setCodeStyle(style) {
    codeStyle = style === 'std' ? 'std' : 'hal';
    document.querySelectorAll('.pwm-code-btn[data-pcode]').forEach(btn => {
      const active = btn.dataset.pcode === codeStyle;
      btn.className = active
        ? 'pwm-code-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold transition bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-300 shadow-xs'
        : 'pwm-code-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold transition text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200';
    });
    renderCodeOutput();
  }

  function copyHalCode() {
    if (!lastCodeOutput) renderCodeOutput();
    const copyText = lastCodeOutput;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(copyText)
        .then(() => showToast(`${codeStyle === 'std' ? '标准库' : 'HAL 库'}初始化代码已复制！`, 'success'))
        .catch(() => fallbackCopy(copyText));
    } else {
      fallbackCopy(copyText);
    }
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(`${codeStyle === 'std' ? '标准库' : 'HAL 库'}初始化代码已复制！`, 'success');
    } catch (e) {
      showToast('复制失败，请手动复制', 'warn');
    }
    document.body.removeChild(ta);
  }

  function applyTargetInput() {
    const freqInput = document.getElementById('pwm-target-freq');
    const dutyInput = document.getElementById('pwm-target-duty');
    const parsedFreq = freqInput ? parseFloat(freqInput.value) : freq;
    const parsedDuty = dutyInput ? parseFloat(dutyInput.value) : duty;

    if (!Number.isFinite(parsedFreq) || parsedFreq <= 0) {
      showToast('请输入有效的目标频率 (> 0 Hz)', 'warn');
      return;
    }
    if (!Number.isFinite(parsedDuty) || parsedDuty < 0 || parsedDuty > 100) {
      showToast('请输入有效的占空比 (0 ~ 100%)', 'warn');
      return;
    }

    freq = Math.max(1, Math.min(sysclk / 2, parsedFreq));
    duty = Math.max(0, Math.min(100, parsedDuty));

    const freqSlider = document.getElementById('pwm-freq-slider');
    const dutySlider = document.getElementById('pwm-duty-slider');
    if (freqSlider) freqSlider.value = freqToSlider(freq);
    if (dutySlider) dutySlider.value = duty;

    updateUI();
    showToast(`已反推最优参数：PSC=${lastSolution.psc}, ARR=${lastSolution.arr}, 误差 ${(lastSolution.err * 100).toFixed(3)}%`, 'success');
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
    draw();
  }

  function draw() {
    if (!ctx || width === 0) return;
    ctx.fillStyle = '#060b14';
    ctx.fillRect(0, 0, width, height);

    const padL = 44, padR = 20, padT = 28, padB = 34;
    const gw = width - padL - padR;
    const gh = height - padT - padB;
    const yHigh = padT + gh * 0.16;
    const yLow = padT + gh * 0.86;

    // Grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= 10; i++) {
      const x = padL + (gw * i) / 10;
      ctx.moveTo(x, padT); ctx.lineTo(x, padT + gh);
    }
    for (let j = 0; j <= 4; j++) {
      const y = padT + (gh * j) / 4;
      ctx.moveTo(padL, y); ctx.lineTo(padL + gw, y);
    }
    ctx.stroke();

    // Axis labels
    ctx.fillStyle = '#64748b';
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('3.3V', padL - 8, yHigh);
    ctx.fillText('0.0V', padL - 8, yLow);

    const cycles = 3;
    const cycleW = gw / cycles;
    const frac = Math.max(0, Math.min(1, duty / 100));

    // Fill area
    ctx.fillStyle = 'rgba(16, 185, 129, 0.11)';
    ctx.beginPath();
    for (let c = 0; c < cycles; c++) {
      const x0 = padL + c * cycleW;
      const xFall = x0 + cycleW * frac;
      if (frac > 0) {
        ctx.rect(x0, yHigh, Math.max(0, xFall - x0), yLow - yHigh);
      }
    }
    ctx.fill();

    // Waveform stroke
    ctx.save();
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2.5;
    ctx.shadowColor = '#10b981';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    for (let c = 0; c < cycles; c++) {
      const x0 = padL + c * cycleW;
      const xFall = x0 + cycleW * frac;
      const xEnd = x0 + cycleW;
      if (c === 0) ctx.moveTo(x0, frac > 0 ? yHigh : yLow);
      if (frac === 0) {
        ctx.lineTo(xEnd, yLow);
      } else if (frac === 1) {
        ctx.lineTo(xEnd, yHigh);
      } else {
        ctx.lineTo(x0, yHigh);
        ctx.lineTo(xFall, yHigh);
        ctx.lineTo(xFall, yLow);
        ctx.lineTo(xEnd, yLow);
      }
    }
    ctx.stroke();
    ctx.restore();

    // Period marker
    const tMs = 1000 / freq;
    const yDim = height - 14;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padL, yDim); ctx.lineTo(padL + cycleW, yDim);
    ctx.moveTo(padL, yDim - 4); ctx.lineTo(padL, yDim + 4);
    ctx.moveTo(padL + cycleW, yDim - 4); ctx.lineTo(padL + cycleW, yDim + 4);
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.textAlign = 'center';
    ctx.fillText(`T = ${formatTimeMs(tMs)}`, padL + cycleW / 2, yDim - 10);
  }

  function updateUI() {
    const tMs = 1000 / freq;
    const tonMs = tMs * (duty / 100);
    const setTxt = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    setTxt('pwm-freq-val', formatFreq(freq));
    setTxt('pwm-duty-val', `${duty.toFixed(1)}%`);
    setTxt('pwm-period-readout', formatTimeMs(tMs));
    setTxt('pwm-ton-readout', formatTimeMs(tonMs));

    const targetFreqEl = document.getElementById('pwm-target-freq');
    if (targetFreqEl && document.activeElement !== targetFreqEl) {
      targetFreqEl.value = freq >= 100 ? String(Math.round(freq)) : freq.toFixed(1);
    }
    const targetDutyEl = document.getElementById('pwm-target-duty');
    if (targetDutyEl && document.activeElement !== targetDutyEl) {
      targetDutyEl.value = duty.toFixed(1);
    }

    // LED brightness feedback
    const norm = duty / 100;
    const glow = document.getElementById('pwm-led-glow');
    const bulb = document.getElementById('pwm-led-bulb');
    if (glow) {
      glow.style.opacity = (norm * 0.92).toFixed(2);
      glow.style.transform = `scale(${(0.7 + norm * 0.65).toFixed(2)})`;
    }
    if (bulb) {
      bulb.style.background = `radial-gradient(circle at 35% 35%, rgba(224,242,254,${0.35 + norm * 0.65}), rgba(56,189,248,${0.15 + norm * 0.85}))`;
      bulb.style.boxShadow = norm > 0.01 ? `0 0 ${Math.round(8 + norm * 28)}px rgba(56,189,248,${(norm * 0.9).toFixed(2)})` : 'none';
    }
    setTxt('pwm-led-pct', `${duty.toFixed(1)}%`);

    // Servo feedback
    const isServoBand = freq >= 45 && freq <= 55;
    const badge = document.getElementById('pwm-servo-badge');
    if (badge) {
      badge.textContent = isServoBand ? '50Hz 激活' : '需 50Hz 驱动';
      badge.className = isServoBand
        ? 'text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 font-semibold'
        : 'text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-500 font-semibold';
    }
    const angle = Math.max(0, Math.min(180, ((tonMs - 0.5) / 2.0) * 180));
    const arm = document.getElementById('pwm-servo-arm');
    if (arm) arm.setAttribute('transform', `rotate(${(angle - 90).toFixed(1)} 90 95)`);
    setTxt('pwm-servo-readout', `${angle.toFixed(1)}° (${tonMs.toFixed(2)} ms)`);

    // STM32 timer parameters & Top 3 candidates
    const candidates = solveCandidates(freq, duty);
    const sol = candidates[0];
    lastSolution = sol;

    const mhzLabel = sysclk % 1_000_000 === 0
      ? String(sysclk / 1_000_000)
      : (sysclk / 1_000_000).toFixed(2);
    setTxt('pwm-timer-title', `STM32 定时器推荐参数 (${mhzLabel} MHz)`);
    setTxt('pwm-psc-val', String(sol.psc));
    setTxt('pwm-arr-val', String(sol.arr));
    setTxt('pwm-ccr-val', String(sol.ccr));
    const tickStr = sol.tickHz >= 1_000_000
      ? `${(sol.tickHz / 1_000_000).toFixed(2)} MHz`
      : `${(sol.tickHz / 1000).toFixed(1)} kHz`;
    setTxt('pwm-tick-val', `计数 ${tickStr}`);
    setTxt('pwm-actual-duty', `实际 ${sol.actualDuty.toFixed(2)}%`);
    setTxt('pwm-actual-freq', formatFreq(sol.actualFreq));
    setTxt('pwm-freq-err', `${(sol.err * 100).toFixed(3)}%`);

    renderCodeOutput();

    const tbody = document.getElementById('pwm-candidates-body');
    if (tbody) {
      tbody.innerHTML = candidates.map((c, idx) =>
        `<tr class="border-b border-slate-100 dark:border-slate-800/60 ${idx === 0 ? 'text-emerald-600 dark:text-emerald-300 font-semibold' : ''}">` +
        `<td class="py-1 pr-2">${idx === 0 ? '推荐' : `#${idx + 1}`}</td>` +
        `<td class="py-1 px-2">${c.psc}</td>` +
        `<td class="py-1 px-2">${c.arr}</td>` +
        `<td class="py-1 px-2">${formatFreq(c.actualFreq)}</td>` +
        `<td class="py-1 pl-2 text-right">${(c.err * 100).toFixed(3)}%</td></tr>`
      ).join('');
    }

    draw();
  }

  function applyPreset(name) {
    if (name === 'servo') { freq = 50; duty = 7.5; }
    else if (name === 'led') { freq = 1000; duty = 35; }
    else if (name === 'motor') { freq = 20000; duty = 50; }
    const fs = document.getElementById('pwm-freq-slider');
    const ds = document.getElementById('pwm-duty-slider');
    if (fs) fs.value = freqToSlider(freq);
    if (ds) ds.value = duty;
    updateUI();
  }

  function setServoAngle(deg) {
    freq = 50;
    const tonMs = 0.5 + (deg / 180) * 2.0;
    duty = (tonMs / 20.0) * 100;
    const fs = document.getElementById('pwm-freq-slider');
    const ds = document.getElementById('pwm-duty-slider');
    if (fs) fs.value = freqToSlider(freq);
    if (ds) ds.value = duty;
    updateUI();
  }

  function applyCustomSysclk() {
    const customInput = document.getElementById('pwm-sysclk-custom');
    if (!customInput) return;
    const mhz = parseFloat(customInput.value);
    if (Number.isFinite(mhz) && mhz >= 0.1 && mhz <= 1000) {
      sysclk = Math.round(mhz * 1_000_000);
      updateUI();
    }
  }

  function init() {
    wrap = document.getElementById('pwm-canvas-wrap');
    canvas = document.getElementById('pwm-canvas');
    if (!wrap || !canvas) return;
    ctx = canvas.getContext('2d');

    const fs = document.getElementById('pwm-freq-slider');
    if (fs) {
      fs.addEventListener('input', e => {
        freq = sliderToFreq(parseFloat(e.target.value));
        updateUI();
      });
    }
    const ds = document.getElementById('pwm-duty-slider');
    if (ds) {
      ds.addEventListener('input', e => {
        duty = parseFloat(e.target.value);
        updateUI();
      });
    }

    const sysSel = document.getElementById('pwm-sysclk-select');
    const sysCustom = document.getElementById('pwm-sysclk-custom');
    if (sysSel) {
      sysSel.addEventListener('change', e => {
        const val = e.target.value;
        if (val === 'custom') {
          if (sysCustom) {
            sysCustom.classList.remove('hidden');
            if (!sysCustom.value) sysCustom.value = String(Math.round(sysclk / 1_000_000));
            applyCustomSysclk();
          }
          showToast('请输入自定义 SYSCLK (MHz)', 'info');
        } else {
          if (sysCustom) sysCustom.classList.add('hidden');
          sysclk = Number(val) || 72_000_000;
          updateUI();
          showToast(`已切换主频至 ${Math.round(sysclk / 1_000_000)} MHz`, 'info');
        }
      });
    }
    if (sysCustom) {
      sysCustom.addEventListener('input', applyCustomSysclk);
      sysCustom.addEventListener('keydown', e => {
        if (e.key === 'Enter') applyCustomSysclk();
      });
    }

    const targetFreq = document.getElementById('pwm-target-freq');
    if (targetFreq) {
      targetFreq.addEventListener('keydown', e => {
        if (e.key === 'Enter') applyTargetInput();
      });
    }
    const targetDuty = document.getElementById('pwm-target-duty');
    if (targetDuty) {
      targetDuty.addEventListener('keydown', e => {
        if (e.key === 'Enter') applyTargetInput();
      });
    }

    setCodeStyle('hal');
    updateUI();
  }

  function onShow() { resize(); updateUI(); }
  function cleanup() {}

  return {
    init,
    onShow,
    resize,
    cleanup,
    applyPreset,
    setServoAngle,
    applyTargetInput,
    setCodeStyle,
    copyHalCode
  };
})();


  global.PwmLab = PwmLab;
  Lab.register('pwm', {
    init: PwmLab.init,
    mount: PwmLab.onShow,
    unmount: PwmLab.cleanup,
    resize: PwmLab.resize
  });
})(window);
