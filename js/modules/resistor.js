/* =========================================================
   js/modules/resistor.js - 展区三 · 电阻色环计算器与 SMD 解码
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

const ResistorLab = (() => {
  const COLORS = [
    { key: 'black',  name: '黑', hex: '#111827', digit: 0, mult: 1,        tol: null },
    { key: 'brown',  name: '棕', hex: '#78350f', digit: 1, mult: 10,       tol: 1 },
    { key: 'red',    name: '红', hex: '#dc2626', digit: 2, mult: 100,      tol: 2 },
    { key: 'orange', name: '橙', hex: '#f97316', digit: 3, mult: 1000,     tol: null },
    { key: 'yellow', name: '黄', hex: '#eab308', digit: 4, mult: 10000,    tol: null },
    { key: 'green',  name: '绿', hex: '#16a34a', digit: 5, mult: 100000,   tol: 0.5 },
    { key: 'blue',   name: '蓝', hex: '#2563eb', digit: 6, mult: 1000000,  tol: 0.25 },
    { key: 'violet', name: '紫', hex: '#7c3aed', digit: 7, mult: 10000000, tol: 0.1 },
    { key: 'gray',   name: '灰', hex: '#6b7280', digit: 8, mult: null,     tol: 0.05 },
    { key: 'white',  name: '白', hex: '#f8fafc', digit: 9, mult: null,     tol: null },
    { key: 'gold',   name: '金', hex: '#d4af37', digit: null, mult: 0.1,   tol: 5 },
    { key: 'silver', name: '银', hex: '#cbd5e1', digit: null, mult: 0.01,  tol: 10 }
  ];

  // Full 96-entry EIA-96 base code lookup table (01..96)
  const EIA96_TABLE = {
    '01': 100, '02': 102, '03': 105, '04': 107, '05': 110, '06': 113,
    '07': 115, '08': 118, '09': 121, '10': 124, '11': 127, '12': 130,
    '13': 133, '14': 137, '15': 140, '16': 143, '17': 147, '18': 150,
    '19': 154, '20': 158, '21': 162, '22': 165, '23': 169, '24': 174,
    '25': 178, '26': 182, '27': 187, '28': 191, '29': 196, '30': 200,
    '31': 205, '32': 210, '33': 215, '34': 221, '35': 226, '36': 232,
    '37': 237, '38': 243, '39': 249, '40': 255, '41': 261, '42': 267,
    '43': 274, '44': 280, '45': 287, '46': 294, '47': 301, '48': 309,
    '49': 316, '50': 324, '51': 332, '52': 340, '53': 348, '54': 357,
    '55': 365, '56': 374, '57': 383, '58': 392, '59': 402, '60': 412,
    '61': 422, '62': 432, '63': 442, '64': 453, '65': 464, '66': 475,
    '67': 487, '68': 499, '69': 511, '70': 523, '71': 536, '72': 549,
    '73': 562, '74': 576, '75': 590, '76': 604, '77': 619, '78': 634,
    '79': 649, '80': 665, '81': 681, '82': 698, '83': 715, '84': 732,
    '85': 750, '86': 768, '87': 787, '88': 806, '89': 825, '90': 845,
    '91': 866, '92': 887, '93': 909, '94': 931, '95': 953, '96': 976
  };

  const EIA96_MULT = {
    Z: 0.001,
    Y: 0.01,
    R: 0.01,
    X: 0.1,
    S: 0.1,
    A: 1,
    B: 10,
    H: 10,
    C: 100,
    D: 1000,
    E: 10000,
    F: 100000
  };

  // E24 standard series base values
  const E24_BASE = [
    1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0,
    2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3,
    4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1
  ];

  let activeTab = 'bands'; // 'bands' | 'smd' | 'led'
  let bandCount = 4;
  let selected = ['brown', 'black', 'orange', 'gold']; // 10kOhm +-5%

  function byKey(k) { return COLORS.find(c => c.key === k) || COLORS[0]; }

  function formatOhm(v) {
    if (!Number.isFinite(v)) return '--';
    if (v >= 1_000_000) return `${parseFloat((v / 1_000_000).toFixed(3))} MΩ`;
    if (v >= 1_000) return `${parseFloat((v / 1_000).toFixed(3))} kΩ`;
    return `${parseFloat(v.toFixed(3))} Ω`;
  }

  function setTab(tab) {
    activeTab = (tab === 'smd' || tab === 'led') ? tab : 'bands';
    document.querySelectorAll('.res-tab-btn[data-rtab]').forEach(btn => {
      const active = btn.dataset.rtab === activeTab;
      btn.className = active
        ? 'res-tab-btn px-4 py-1.5 rounded-xl text-sm font-semibold transition-all bg-white dark:bg-slate-700 text-amber-600 dark:text-amber-300 shadow-xs'
        : 'res-tab-btn px-4 py-1.5 rounded-xl text-sm font-semibold transition-all text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200';
    });
    ['bands', 'smd', 'led'].forEach(t => {
      const panel = document.getElementById(`res-tab-${t}`);
      if (panel) panel.classList.toggle('hidden', t !== activeTab);
    });
    if (activeTab === 'smd') decodeSmdTab();
    if (activeTab === 'led') {
      calcLed();
      calcDivider();
    }
  }

  function setBandCount(count) {
    bandCount = count;
    selected = count === 4
      ? ['brown', 'black', 'orange', 'gold']
      : ['brown', 'black', 'black', 'red', 'brown'];

    document.querySelectorAll('.res-mode-btn').forEach(btn => {
      const active = Number(btn.dataset.rbands) === count;
      btn.className = active
        ? 'res-mode-btn px-4 py-1.5 rounded-xl text-sm font-semibold transition-all bg-white dark:bg-slate-700 text-amber-600 dark:text-amber-300 shadow-xs'
        : 'res-mode-btn px-4 py-1.5 rounded-xl text-sm font-semibold transition-all text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200';
    });

    const body = document.getElementById('res-svg-body');
    if (body) body.setAttribute('fill', count === 4 ? 'url(#body-4band)' : 'url(#body-5band)');
    renderSelectors();
    updateResult();
  }

  function renderSelectors() {
    const grid = document.getElementById('res-selectors-grid');
    if (!grid) return;
    grid.className = bandCount === 4
      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4'
      : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4';

    const slots = bandCount === 4
      ? [
          { title: '第 1 环 (十位)', list: COLORS.filter(c => c.digit !== null && c.digit > 0) },
          { title: '第 2 环 (个位)', list: COLORS.filter(c => c.digit !== null) },
          { title: '第 3 环 (倍率)', list: COLORS.filter(c => c.mult !== null) },
          { title: '第 4 环 (误差)', list: COLORS.filter(c => c.tol !== null) }
        ]
      : [
          { title: '第 1 环 (百位)', list: COLORS.filter(c => c.digit !== null && c.digit > 0) },
          { title: '第 2 环 (十位)', list: COLORS.filter(c => c.digit !== null) },
          { title: '第 3 环 (个位)', list: COLORS.filter(c => c.digit !== null) },
          { title: '第 4 环 (倍率)', list: COLORS.filter(c => c.mult !== null) },
          { title: '第 5 环 (误差)', list: COLORS.filter(c => c.tol !== null) }
        ];

    grid.innerHTML = '';
    slots.forEach((slot, i) => {
      const card = document.createElement('div');
      card.className = 'rounded-2xl p-3.5 bg-white/85 dark:bg-slate-900/75 border border-slate-200/75 dark:border-slate-800/80 shadow-xs space-y-2';
      const title = document.createElement('div');
      title.className = 'text-xs font-bold text-slate-700 dark:text-slate-200';
      title.textContent = slot.title;
      card.appendChild(title);

      const listEl = document.createElement('div');
      listEl.className = 'grid grid-cols-2 gap-1.5';
      slot.list.forEach(c => {
        const btn = document.createElement('button');
        btn.type = 'button';
        const active = selected[i] === c.key;
        btn.className = active
          ? 'flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-semibold bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 border border-indigo-400/70 shadow-xs'
          : 'flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border border-transparent hover:bg-slate-100 dark:hover:bg-slate-800';
        const dot = document.createElement('span');
        dot.className = 'w-3 h-3 rounded-full shrink-0 border border-black/15';
        dot.style.backgroundColor = c.hex;
        const txt = document.createElement('span');
        const isTol = i === slots.length - 1;
        const isMult = i === slots.length - 2;
        txt.textContent = isTol
          ? `${c.name} ±${c.tol}%`
          : isMult
            ? `${c.name} ×${c.mult >= 1e6 ? (c.mult / 1e6) + 'M' : c.mult >= 1e3 ? (c.mult / 1e3) + 'k' : c.mult}`
            : `${c.name} ${c.digit}`;
        btn.appendChild(dot);
        btn.appendChild(txt);
        btn.addEventListener('click', () => {
          selected[i] = c.key;
          renderSelectors();
          updateResult();
        });
        listEl.appendChild(btn);
      });
      card.appendChild(listEl);
      grid.appendChild(card);
    });
  }

  function updateResult() {
    const bandsGroup = document.getElementById('res-svg-bands');
    if (bandsGroup) {
      const xs = bandCount === 4 ? [205, 255, 305, 415] : [195, 238, 281, 324, 420];
      bandsGroup.innerHTML = selected.map((k, idx) => {
        const c = byKey(k);
        return `<rect x="${xs[idx]}" y="36" width="22" height="88" fill="${c.hex}" />`;
      }).join('');
    }

    let sig = 0;
    let mult = 1;
    let tol = 5;
    if (bandCount === 4) {
      sig = (byKey(selected[0]).digit ?? 1) * 10 + (byKey(selected[1]).digit ?? 0);
      mult = byKey(selected[2]).mult ?? 1;
      tol = byKey(selected[3]).tol ?? 5;
    } else {
      sig = (byKey(selected[0]).digit ?? 1) * 100 + (byKey(selected[1]).digit ?? 0) * 10 + (byKey(selected[2]).digit ?? 0);
      mult = byKey(selected[3]).mult ?? 1;
      tol = byKey(selected[4]).tol ?? 5;
    }
    const ohms = sig * mult;
    const minO = ohms * (1 - tol / 100);
    const maxO = ohms * (1 + tol / 100);
    const ohmEl = document.getElementById('res-ohm-display');
    const tolEl = document.getElementById('res-tol-display');
    const rangeEl = document.getElementById('res-range-display');
    if (ohmEl) ohmEl.textContent = formatOhm(ohms);
    if (tolEl) tolEl.textContent = `±${tol}%`;
    if (rangeEl) rangeEl.textContent = `允许范围：${formatOhm(minO)} ~ ${formatOhm(maxO)}`;
  }

  function parseResistance(raw) {
    const s = raw.trim().toUpperCase().replace(/Ω|OHM|OHMS/g, '').replace(/\s+/g, '');
    if (!s) return null;
    const shorthand = s.match(/^(\d+)([RKM])(\d+)$/);
    if (shorthand) {
      const factor = shorthand[2] === 'M' ? 1e6 : shorthand[2] === 'K' ? 1e3 : 1;
      return parseFloat(`${shorthand[1]}.${shorthand[3]}`) * factor;
    }
    const normal = s.match(/^(\d+(?:\.\d+)?)([RKM])?$/);
    if (!normal) return null;
    const factor = normal[2] === 'M' ? 1e6 : normal[2] === 'K' ? 1e3 : 1;
    return parseFloat(normal[1]) * factor;
  }

  function reverseLookup() {
    const input = document.getElementById('res-reverse-input');
    const val = parseResistance(input ? input.value : '');
    if (!val || val <= 0) {
      showToast('请输入有效阻值，如 220、4.7k、4k7、1M', 'warn');
      return;
    }
    const digitsCount = bandCount === 4 ? 2 : 3;
    const minSig = digitsCount === 2 ? 10 : 100;
    const maxSig = digitsCount === 2 ? 99 : 999;
    let multPow = Math.floor(Math.log10(val)) - (digitsCount - 1);
    multPow = Math.max(-2, Math.min(7, multPow));
    let sig = Math.round(val / Math.pow(10, multPow));
    if (sig > maxSig) { sig = Math.round(sig / 10); multPow++; }
    if (sig < minSig) { sig = Math.round(sig * 10); multPow--; }
    const multVal = Math.pow(10, multPow);
    const multColor = COLORS.find(c => c.mult !== null && Math.abs(c.mult - multVal) / multVal < 1e-6);
    if (!multColor) {
      showToast('该阻值超出标准色环倍率范围', 'warn');
      return;
    }
    const digitsStr = String(Math.max(minSig, Math.min(maxSig, sig)));
    const next = digitsStr.split('').map(d => COLORS.find(c => c.digit === Number(d)).key);
    next.push(multColor.key);
    next.push(bandCount === 4 ? 'gold' : 'brown');
    selected = next;
    renderSelectors();
    updateResult();
    showToast(`已匹配色环：${formatOhm(Number(digitsStr) * multVal)}`, 'success');
  }

  function parseSmdCode(raw) {
    const s = (raw || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!s) return null;

    if (s === '0' || s === '00' || s === '000' || s === '0000') {
      return {
        code: s,
        ohms: 0,
        tol: '跳线',
        detail: '零欧姆贴片跳线电阻 (Jumper)'
      };
    }

    // EIA-96: 2 digits (01..96) + 1 multiplier letter
    const eiaMatch = s.match(/^(\d{2})([ZYRXSABHCDEF])$/);
    if (eiaMatch) {
      const base = EIA96_TABLE[eiaMatch[1]];
      const mult = EIA96_MULT[eiaMatch[2]];
      if (base !== undefined && mult !== undefined) {
        return {
          code: s,
          ohms: base * mult,
          tol: '±1%',
          detail: `EIA-96 精密编码：${eiaMatch[1]} → ${base}，${eiaMatch[2]} → ×${mult}`
        };
      }
    }

    // 3-digit standard SMD (e.g. 103 -> 10k)
    if (/^\d{3}$/.test(s)) {
      const sig = parseInt(s.slice(0, 2), 10);
      const pow = parseInt(s[2], 10);
      return {
        code: s,
        ohms: sig * Math.pow(10, pow),
        tol: '±5%',
        detail: `3 位数字编码：${sig} × 10^${pow}`
      };
    }

    // 4-digit precision SMD (e.g. 4701 -> 4.7k)
    if (/^\d{4}$/.test(s)) {
      const sig = parseInt(s.slice(0, 3), 10);
      const pow = parseInt(s[3], 10);
      return {
        code: s,
        ohms: sig * Math.pow(10, pow),
        tol: '±1%',
        detail: `4 位数字编码：${sig} × 10^${pow}`
      };
    }

    // R/K/M decimal shorthand (e.g. 4R7, R22, 2K2)
    if (/^\d*[RKM]\d+$/.test(s)) {
      const m = s.match(/^(\d*)([RKM])(\d+)$/);
      const intPart = m[1] || '0';
      const factor = m[2] === 'M' ? 1e6 : m[2] === 'K' ? 1e3 : 1;
      const ohms = parseFloat(`${intPart}.${m[3]}`) * factor;
      return {
        code: s,
        ohms,
        tol: '±1% / ±5%',
        detail: `小数点字符编码：${m[2]} 代表小数点${factor > 1 ? ` (×${factor})` : ''}`
      };
    }

    return null;
  }

  function decodeSmd() {
    const input = document.getElementById('res-smd-input');
    const out = document.getElementById('res-smd-result');
    const parsed = parseSmdCode(input ? input.value : '');
    if (!parsed) {
      if (out) out.textContent = '无效';
      showToast('支持 3位(103)、4位(4701)、R小数(4R7/R22)、EIA-96(01C)', 'warn');
      return;
    }
    const formatted = formatOhm(parsed.ohms);
    if (out) out.textContent = formatted;
    const revInput = document.getElementById('res-reverse-input');
    if (revInput && parsed.ohms > 0) {
      revInput.value = parsed.ohms >= 1e6 ? `${parsed.ohms / 1e6}M` : parsed.ohms >= 1e3 ? `${parsed.ohms / 1e3}k` : `${parsed.ohms}`;
    }
    showToast(`SMD 丝印 ${parsed.code} = ${formatted} (${parsed.tol})`, 'success');
  }

  function decodeSmdTab() {
    const input = document.getElementById('res-smd2-input');
    const ohmEl = document.getElementById('res-smd2-ohm');
    const tolEl = document.getElementById('res-smd2-tol');
    const detailEl = document.getElementById('res-smd2-detail');
    const raw = input ? input.value.trim() : '';

    if (!raw) {
      if (ohmEl) ohmEl.textContent = '--';
      if (tolEl) tolEl.textContent = '--';
      if (detailEl) detailEl.textContent = '支持 3位(103)、4位(4701)、R小数(4R7/R22)、EIA-96(01C)';
      return;
    }

    const parsed = parseSmdCode(raw);
    if (!parsed) {
      if (ohmEl) ohmEl.textContent = '无法识别';
      if (tolEl) tolEl.textContent = '--';
      if (detailEl) detailEl.textContent = '格式示例：103、4701、4R7、R22、01C、68X';
      return;
    }

    if (ohmEl) ohmEl.textContent = formatOhm(parsed.ohms);
    if (tolEl) tolEl.textContent = parsed.tol;
    if (detailEl) detailEl.textContent = parsed.detail;
  }

  function nearestE24(targetOhms) {
    if (!Number.isFinite(targetOhms) || targetOhms <= 0) return 0;
    const minExp = -1;
    const maxExp = 7;
    let best = targetOhms;
    let bestErr = Infinity;
    for (let exp = minExp; exp <= maxExp; exp++) {
      const mul = Math.pow(10, exp);
      for (const b of E24_BASE) {
        const cand = b * mul;
        const err = Math.abs(cand - targetOhms) / targetOhms;
        if (err < bestErr) {
          bestErr = err;
          best = cand;
        }
      }
    }
    return best;
  }

  function calcLed() {
    const vccEl = document.getElementById('led-vcc');
    const vfEl = document.getElementById('led-vf');
    const ifEl = document.getElementById('led-if');

    const vcc = vccEl ? parseFloat(vccEl.value) : 5;
    const vf = vfEl ? parseFloat(vfEl.value) : 2.0;
    const ifMa = ifEl ? parseFloat(ifEl.value) : 20;

    const exactEl = document.getElementById('led-r-exact');
    const e24El = document.getElementById('led-r-e24');
    const pwrEl = document.getElementById('led-power');
    const tipEl = document.getElementById('led-watt-tip');

    if (!Number.isFinite(vcc) || !Number.isFinite(vf) || !Number.isFinite(ifMa) || ifMa <= 0 || vcc <= vf) {
      if (exactEl) exactEl.textContent = '--';
      if (e24El) e24El.textContent = '--';
      if (pwrEl) pwrEl.textContent = '--';
      if (tipEl) tipEl.textContent = vcc <= vf ? '电源电压需大于 LED 正向压降' : '请输入有效参数';
      return;
    }

    const iAmp = ifMa / 1000;
    const rExact = (vcc - vf) / iAmp;
    const rE24 = nearestE24(rExact);
    const iActual = (vcc - vf) / rE24;
    const powerW = iActual * iActual * rE24;

    if (exactEl) exactEl.textContent = formatOhm(rExact);
    if (e24El) e24El.textContent = formatOhm(rE24);
    if (pwrEl) {
      pwrEl.textContent = powerW >= 1 ? `${powerW.toFixed(2)} W` : `${(powerW * 1000).toFixed(1)} mW`;
    }

    // Recommend wattage rating with 2x safety margin
    const safeW = powerW * 2;
    let tip = '建议 1/8W (0.125W)';
    if (safeW > 0.5) tip = '建议 1W+ 功率电阻';
    else if (safeW > 0.25) tip = '建议 1/2W (0.5W)';
    else if (safeW > 0.125) tip = '建议 1/4W (0.25W)';
    if (tipEl) tipEl.textContent = tip;
  }

  function calcDivider() {
    const vinEl = document.getElementById('div-vin');
    const r1El = document.getElementById('div-r1');
    const r2El = document.getElementById('div-r2');

    const vin = vinEl ? parseFloat(vinEl.value) : 5;
    const r1 = r1El ? parseFloat(r1El.value) : 10;
    const r2 = r2El ? parseFloat(r2El.value) : 10;

    const voutEl = document.getElementById('div-vout');
    const ratioEl = document.getElementById('div-ratio');

    if (!Number.isFinite(vin) || !Number.isFinite(r1) || !Number.isFinite(r2) || r1 < 0 || r2 < 0 || (r1 + r2) <= 0) {
      if (voutEl) voutEl.textContent = '--';
      if (ratioEl) ratioEl.textContent = '--';
      return;
    }

    const ratio = r2 / (r1 + r2);
    const vout = vin * ratio;
    if (voutEl) voutEl.textContent = `${vout.toFixed(3)} V`;
    if (ratioEl) ratioEl.textContent = `${(ratio * 100).toFixed(2)}% (1 : ${(1 / Math.max(ratio, 1e-9)).toFixed(2)})`;
  }

  function init() {
    const input = document.getElementById('res-reverse-input');
    if (input) {
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') reverseLookup();
      });
    }
    const smdInput = document.getElementById('res-smd-input');
    if (smdInput) {
      smdInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') decodeSmd();
      });
    }
    const smd2Input = document.getElementById('res-smd2-input');
    if (smd2Input) {
      smd2Input.addEventListener('input', decodeSmdTab);
      smd2Input.addEventListener('keydown', e => {
        if (e.key === 'Enter') decodeSmdTab();
      });
    }

    ['led-vcc', 'led-vf', 'led-if'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', calcLed);
    });
    ['div-vin', 'div-r1', 'div-r2'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', calcDivider);
    });

    setBandCount(4);
    decodeSmdTab();
    calcLed();
    calcDivider();
  }

  function trySmdExample(code) {
    const input = document.getElementById('res-smd2-input');
    if (input) input.value = code;
    decodeSmdTab();
  }

  function onShow() {}

  return {
    init,
    onShow,
    setTab,
    setBandCount,
    reverseLookup,
    decodeSmd,
    decodeSmdTab,
    trySmdExample,
    calcLed,
    calcDivider
  };
})();


  global.ResistorLab = ResistorLab;
  Lab.register('resistor', {
    init: ResistorLab.init,
    mount: ResistorLab.onShow,
    unmount: ResistorLab.cleanup,
    resize: ResistorLab.resize
  });
})(window);
