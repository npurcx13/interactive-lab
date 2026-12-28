/* =========================================================
   js/modules/particles.js - 展区二 · 星尘粒子解压画板
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

const StardustLab = (() => {
  let mode = 'trail';
  let theme = 'aurora';
  const themes = {
    aurora: ['#6366f1', '#38bdf8', '#34d399', '#a78bfa'],
    sunset: ['#f43f5e', '#fb923c', '#facc15', '#fda4af'],
    neon: ['#e879f9', '#a855f7', '#22d3ee', '#f472b6'],
    galaxy: ['#3b82f6', '#38bdf8', '#e0f2fe', '#818cf8']
  };

  let canvas, ctx, stage;
  let width = 0, height = 0, dpr = 1;
  let rafId = null;
  let particles = [];
  let pointer = { x: 0, y: 0, down: false, active: false };
  let isFullscreen = false;

  function pickColor() {
    const pal = themes[theme] || themes.aurora;
    return pal[Math.floor(Math.random() * pal.length)];
  }

  function spawn(x, y, count = 4, burst = false) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = burst ? (Math.random() * 5.2 + 1.2) : (Math.random() * 2.2 + 0.3);
      particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: Math.random() * 3.2 + 1.2,
        alpha: 1,
        decay: Math.random() * 0.015 + 0.008,
        color: pickColor()
      });
    }
    if (particles.length > 650) particles = particles.slice(-650);
  }

  function resize() {
    if (!stage || !canvas) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#050712';
    ctx.fillRect(0, 0, width, height);
  }

  function loop() {
    rafId = requestAnimationFrame(loop);
    if (!ctx || width === 0) return;

    ctx.fillStyle = 'rgba(5, 7, 18, 0.16)';
    ctx.fillRect(0, 0, width, height);

    if (pointer.down && mode === 'gravity') {
      spawn(pointer.x + (Math.random() - 0.5) * 90, pointer.y + (Math.random() - 0.5) * 90, 4, false);
    }

    ctx.globalCompositeOperation = 'lighter';
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      if (mode === 'gravity' && pointer.active) {
        const dx = pointer.x - p.x;
        const dy = pointer.y - p.y;
        const dist = Math.hypot(dx, dy) + 12;
        p.vx += (dx / dist) * 0.32;
        p.vy += (dy / dist) * 0.32;
        p.vx *= 0.96;
        p.vy *= 0.96;
      } else if (mode === 'firework') {
        p.vy += 0.055;
        p.vx *= 0.985;
        p.vy *= 0.985;
      } else {
        p.vx *= 0.975;
        p.vy *= 0.975;
      }

      p.x += p.vx;
      p.y += p.vy;
      p.alpha -= p.decay;

      if (p.alpha <= 0.02) {
        particles.splice(i, 1);
        continue;
      }

      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    document.getElementById('stardust-count').textContent = particles.length;
  }

  function setMode(m) {
    mode = m;
    document.querySelectorAll('.stardust-mode-btn').forEach(btn => {
      const active = btn.dataset.smode === m;
      btn.className = active
        ? 'stardust-mode-btn px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/20 text-white shadow-sm transition'
        : 'stardust-mode-btn px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white transition';
    });
  }

  function setTheme(t) {
    theme = t;
    document.querySelectorAll('.stardust-theme-btn').forEach(btn => {
      btn.classList.toggle('ring-white', btn.dataset.stheme === t);
      btn.classList.toggle('ring-transparent', btn.dataset.stheme !== t);
    });
  }

  function clear() {
    particles = [];
    if (ctx) {
      ctx.fillStyle = '#050712';
      ctx.fillRect(0, 0, width, height);
    }
  }

  function toggleFullscreen() {
    isFullscreen = !isFullscreen;
    stage.classList.toggle('stardust-fullscreen', isFullscreen);
    document.getElementById('stardust-fs-btn').textContent = isFullscreen ? '退出全屏画布' : '展开全屏画布';
    requestAnimationFrame(resize);
  }

  function getPos(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  function init() {
    canvas = document.getElementById('stardust-canvas');
    stage = document.getElementById('stardust-stage');
    ctx = canvas.getContext('2d');

    canvas.addEventListener('mousedown', e => {
      const pt = getPos(e.clientX, e.clientY);
      pointer = { x: pt.x, y: pt.y, down: true, active: true };
      spawn(pt.x, pt.y, mode === 'firework' ? 36 : 12, mode === 'firework');
    });
    canvas.addEventListener('mousemove', e => {
      const pt = getPos(e.clientX, e.clientY);
      pointer.x = pt.x; pointer.y = pt.y; pointer.active = true;
      if (mode === 'trail') spawn(pt.x, pt.y, pointer.down ? 7 : 3, false);
      else if (mode === 'firework' && pointer.down) spawn(pt.x, pt.y, 10, true);
    });
    window.addEventListener('mouseup', () => { pointer.down = false; });

    canvas.addEventListener('touchstart', e => {
      if (!e.touches.length) return;
      const pt = getPos(e.touches[0].clientX, e.touches[0].clientY);
      pointer = { x: pt.x, y: pt.y, down: true, active: true };
      spawn(pt.x, pt.y, mode === 'firework' ? 32 : 10, mode === 'firework');
    }, { passive: true });
    canvas.addEventListener('touchmove', e => {
      if (!e.touches.length) return;
      const pt = getPos(e.touches[0].clientX, e.touches[0].clientY);
      pointer.x = pt.x; pointer.y = pt.y; pointer.active = true;
      spawn(pt.x, pt.y, 5, mode === 'firework');
    }, { passive: true });
    canvas.addEventListener('touchend', () => { pointer.down = false; });

    setMode('trail');
    setTheme('aurora');
  }

  function onShow() {
    resize();
    if (!rafId) loop();
  }

  function cleanup() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    if (isFullscreen) toggleFullscreen();
  }

  return { init, onShow, resize, cleanup, setMode, setTheme, clear, toggleFullscreen };
})();


  global.StardustLab = StardustLab;
  Lab.register('stardust', {
    init: StardustLab.init,
    mount: StardustLab.onShow,
    unmount: StardustLab.cleanup,
    resize: StardustLab.resize
  });
})(window);
