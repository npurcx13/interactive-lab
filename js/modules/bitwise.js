/* =========================================================
   js/modules/bitwise.js - 展区三 · 进制与位运算寄存器工作台
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

const BitwiseLab = (() => {
  let val = 0x000000A5 >>> 0;

  function toHex(v) {
    return '0x' + (v >>> 0).toString(16).toUpperCase().padStart(8, '0');
  }

  function popcount(v) {
    let n = v >>> 0, c = 0;
    while (n) { n &= n - 1; c++; }
    return c;
  }

  function render() {
    const hexInput = document.getElementById('bit-hex-input');
    const decInput = document.getElementById('bit-dec-input');
    const signedEl = document.getElementById('bit-signed-val');
    const popEl = document.getElementById('bit-popcount-val');
    const snippetEl = document.getElementById('bit-c-snippet');
    if (hexInput && document.activeElement !== hexInput) hexInput.value = toHex(val);
    if (decInput && document.activeElement !== decInput) decInput.value = String(val >>> 0);
    if (signedEl) signedEl.textContent = String(val | 0);
    if (popEl) popEl.textContent = `1 的个数: ${popcount(val)}`;
    if (snippetEl) snippetEl.textContent = `REG = ${toHex(val)}U;`;

    const grid = document.getElementById('bit-grid');
    if (!grid) return;
    grid.innerHTML = '';
    for (let byteIdx = 3; byteIdx >= 0; byteIdx--) {
      const byteBox = document.createElement('div');
      byteBox.className = 'p-2.5 rounded-2xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 space-y-1.5';
      const high = byteIdx * 8 + 7;
      const low = byteIdx * 8;
      const header = document.createElement('div');
      header.className = 'flex justify-between text-[10px] font-mono text-slate-400 px-0.5';
      header.innerHTML = `<span>BYTE ${byteIdx} (bits ${high}..${low})</span><span>0x${((val >>> low) & 0xff).toString(16).toUpperCase().padStart(2, '0')}</span>`;
      byteBox.appendChild(header);

      const row = document.createElement('div');
      row.className = 'grid grid-cols-8 gap-1';
      for (let b = high; b >= low; b--) {
        const on = ((val >>> b) & 1) === 1;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = on
          ? 'flex flex-col items-center justify-center py-1.5 rounded-lg bg-gradient-to-b from-amber-500 to-orange-500 text-white font-mono shadow-xs transition active:scale-95'
          : 'flex flex-col items-center justify-center py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-mono hover:border-amber-400 transition active:scale-95';
        btn.innerHTML = `<span class="text-xs font-bold leading-none">${on ? 1 : 0}</span><span class="text-[9px] opacity-70 mt-0.5">${b}</span>`;
        btn.addEventListener('click', () => {
          val = (val ^ (1 << b)) >>> 0;
          const lastOp = document.getElementById('bit-last-op');
          if (lastOp) lastOp.textContent = on ? `REG &= ~(1U << ${b});` : `REG |= (1U << ${b});`;
          render();
        });
        row.appendChild(btn);
      }
      byteBox.appendChild(row);
      grid.appendChild(byteBox);
    }
  }

  function applyOp(op) {
    if (op === 'not') val = (~val) >>> 0;
    else if (op === 'shl') val = (val << 1) >>> 0;
    else if (op === 'shr') val = val >>> 1;
    else if (op === 'all1') val = 0xFFFFFFFF >>> 0;
    else if (op === 'clear') val = 0;
    render();
  }

  function copySnippet() {
    const text = `REG = ${toHex(val)}U;`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast('已复制寄存器赋值代码！', 'success')).catch(() => showToast('复制失败', 'warn'));
    }
  }

  function init() {
    const hexInput = document.getElementById('bit-hex-input');
    const decInput = document.getElementById('bit-dec-input');
    if (hexInput) {
      hexInput.addEventListener('input', e => {
        const raw = e.target.value.trim().replace(/^0x/i, '');
        if (/^[0-9a-fA-F]{1,8}$/.test(raw)) {
          val = parseInt(raw, 16) >>> 0;
          render();
        }
      });
    }
    if (decInput) {
      decInput.addEventListener('input', e => {
        const raw = e.target.value.trim();
        if (/^\d+$/.test(raw)) {
          val = Number(raw) >>> 0;
          render();
        }
      });
    }
    render();
  }

  function onShow() { render(); }

  return { init, onShow, applyOp, copySnippet };
})();


  global.BitwiseLab = BitwiseLab;
  Lab.register('bitwise', {
    init: BitwiseLab.init,
    mount: BitwiseLab.onShow,
    unmount: BitwiseLab.cleanup,
    resize: BitwiseLab.resize
  });
})(window);
