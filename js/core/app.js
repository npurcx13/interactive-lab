/* =========================================================
   js/core/app.js - 全局命名空间、路由生命周期、主题与 Ctrl+K 命令面板
   ========================================================= */
(function (global) {
  const AppState = {
    currentView: 'home',
    isDark: false
  };

  const registry = Object.create(null);

  function register(viewName, mod) {
    registry[viewName] = mod;
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    const colorMap = {
      info: 'bg-slate-900/90 dark:bg-slate-800/95 text-white border-slate-700/80',
      success: 'bg-emerald-600/95 text-white border-emerald-400/40',
      warn: 'bg-amber-500/95 text-slate-950 border-amber-300/60'
    };
    el.className = `pointer-events-auto px-4 py-2.5 rounded-2xl text-xs font-semibold shadow-lg border backdrop-blur-xl transition-all duration-300 translate-y-[-6px] opacity-0 ${colorMap[type] || colorMap.info}`;
    el.textContent = message;
    container.appendChild(el);
    requestAnimationFrame(() => {
      el.classList.remove('translate-y-[-6px]', 'opacity-0');
    });
    setTimeout(() => {
      el.classList.add('opacity-0', 'translate-y-[-6px]');
      setTimeout(() => el.remove(), 300);
    }, 2600);
  }

  function applyTheme(dark) {
    AppState.isDark = dark;
    document.documentElement.classList.toggle('dark', dark);
    const label = document.getElementById('theme-label');
    if (label) label.textContent = dark ? '切换浅色模式' : '切换深色模式';
    try { localStorage.setItem('interactive-lab-theme', dark ? 'dark' : 'light'); } catch (_) {}
    const active = registry[AppState.currentView];
    if (active && typeof active.onThemeChange === 'function') active.onThemeChange(dark);
  }

  function toggleTheme() {
    applyTheme(!AppState.isDark);
  }

  function toggleMobileSidebar(open) {
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    if (!sidebar || !backdrop) return;
    if (open) {
      sidebar.classList.remove('-translate-x-full');
      backdrop.classList.remove('hidden');
    } else {
      sidebar.classList.add('-translate-x-full');
      backdrop.classList.add('hidden');
    }
  }

  function switchView(viewName, skipHash = false) {
    const prevMod = registry[AppState.currentView];
    if (prevMod && typeof prevMod.unmount === 'function') prevMod.unmount();

    const validViews = ['home', 'taylor', 'sorting', 'fourier', 'linear', 'pathfinding', 'chaos', 'probability', 'music', 'stardust', 'oled', 'pwm', 'resistor', 'bitwise', 'protocol', 'pinout', 'rcfilter', 'aichat'];
    if (!validViews.includes(viewName)) viewName = 'home';
    AppState.currentView = viewName;
    document.body.dataset.view = viewName;
    if (!skipHash) {
      const nextHash = `#${viewName}`;
      if (location.hash !== nextHash) history.replaceState(null, '', nextHash);
    }

    document.querySelectorAll('.view-section').forEach(sec => {
      sec.classList.add('hidden');
      sec.classList.remove('view-animate');
    });
    const target = document.getElementById(`view-${viewName}`);
    if (target) {
      target.classList.remove('hidden');
      void target.offsetWidth;
      target.classList.add('view-animate');
    }

    document.querySelectorAll('.nav-item').forEach(btn => {
      const active = btn.dataset.nav === viewName;
      btn.className = active
        ? 'nav-item w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-r from-indigo-500/12 to-sky-500/10 dark:from-indigo-500/25 dark:to-sky-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-500/30 shadow-xs transition-all'
        : 'nav-item w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100/90 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent transition-all';
    });

    toggleMobileSidebar(false);

    requestAnimationFrame(() => {
      const nextMod = registry[viewName];
      if (nextMod && typeof nextMod.mount === 'function') nextMod.mount();
    });
  }

const CommandPalette = (() => {
  const ITEMS = [
    { label: '实验室首页', tag: '导航', action: () => switchView('home') },
    { label: '泰勒展开动态逼近演示器', tag: '展区一 · 数学', action: () => switchView('taylor') },
    { label: '排序算法可视化实验室', tag: '展区一 · 算法', action: () => switchView('sorting') },
    { label: '傅里叶级数旋转圆画波器', tag: '展区一 · 数学', action: () => switchView('fourier') },
    { label: '2D 线性变换与矩阵空间', tag: '展区一 · NEW', action: () => switchView('linear') },
    { label: '迷宫寻路算法沙盒 (A*/Dijkstra/BFS)', tag: '展区一 · NEW', action: () => switchView('pathfinding') },
    { label: '混沌系统实验室 (双摆 / 洛伦兹)', tag: '展区一 · NEW', action: () => switchView('chaos') },
    { label: '高尔顿钉板与蒙特卡洛估算 π', tag: '展区一 · NEW', action: () => switchView('probability') },
    { label: '氛围感音乐频谱播放器', tag: '展区二 · 声光', action: () => switchView('music') },
    { label: '星尘粒子解压画板', tag: '展区二 · 粒子', action: () => switchView('stardust') },
    { label: '128×64 OLED 像素画板 & 取模', tag: '展区三 · 硬件', action: () => switchView('oled') },
    { label: 'PWM 波形 & 定时器模拟器', tag: '展区三 · 硬件', action: () => switchView('pwm') },
    { label: '电阻色环计算器 & SMD 解码', tag: '展区三 · 硬件', action: () => switchView('resistor') },
    { label: '进制 & 位运算寄存器工作台', tag: '展区三 · 硬件', action: () => switchView('bitwise') },
    { label: '通信协议时序示波器 (UART/SPI/I2C)', tag: '展区三 · NEW', action: () => switchView('protocol') },
    { label: 'STM32F103C8T6 交互式引脚速查图', tag: '展区三 · NEW', action: () => switchView('pinout') },
    { label: 'RC 滤波器 & 充放电实验室', tag: '展区三 · NEW', action: () => switchView('rcfilter') },
    { label: 'AI 灵感对话 (Gemini BYOK)', tag: '展区四 · NEW', action: () => switchView('aichat') },
    { label: '切换深色 / 浅色主题', tag: '操作', action: () => toggleTheme() }
  ];
  let filtered = [...ITEMS];
  let activeIdx = 0;

  function renderList() {
    const list = document.getElementById('cmd-palette-list');
    if (!list) return;
    list.innerHTML = filtered.map((item, idx) =>
      `<button type="button" data-cmd-idx="${idx}" class="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-left text-sm transition ${idx === activeIdx ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 font-semibold' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'}">` +
      `<span>${item.label}</span><span class="text-[11px] font-mono text-slate-400">${item.tag}</span></button>`
    ).join('') || '<div class="py-6 text-center text-xs text-slate-400">未找到匹配项</div>';
    list.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = filtered[Number(btn.dataset.cmdIdx)];
        close();
        if (target) target.action();
      });
    });
  }

  function open() {
    const modal = document.getElementById('cmd-palette');
    const input = document.getElementById('cmd-palette-input');
    if (!modal || !input) return;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    input.value = '';
    filtered = [...ITEMS];
    activeIdx = 0;
    renderList();
    setTimeout(() => input.focus(), 10);
  }

  function close() {
    const modal = document.getElementById('cmd-palette');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  function init() {
    const modal = document.getElementById('cmd-palette');
    const input = document.getElementById('cmd-palette-input');
    if (modal) {
      modal.addEventListener('click', e => { if (e.target === modal) close(); });
    }
    if (input) {
      input.addEventListener('input', e => {
        const q = e.target.value.trim().toLowerCase();
        filtered = ITEMS.filter(it => it.label.toLowerCase().includes(q) || it.tag.toLowerCase().includes(q));
        activeIdx = 0;
        renderList();
      });
      input.addEventListener('keydown', e => {
        if (e.key === 'ArrowDown') { e.preventDefault(); activeIdx = (activeIdx + 1) % Math.max(1, filtered.length); renderList(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); activeIdx = (activeIdx - 1 + Math.max(1, filtered.length)) % Math.max(1, filtered.length); renderList(); }
        else if (e.key === 'Enter' && filtered[activeIdx]) { e.preventDefault(); const t = filtered[activeIdx]; close(); t.action(); }
        else if (e.key === 'Escape') { close(); }
      });
    }
    window.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const isOpen = modal && !modal.classList.contains('hidden');
        if (isOpen) close(); else open();
      } else if (e.key === 'Escape') {
        close();
      }
    });
  }

  return { init, open, close };
})();


  const Lab = {
    state: AppState,
    modules: registry,
    register,
    showToast,
    applyTheme,
    toggleTheme,
    toggleMobileSidebar,
    switchView,
    CommandPalette
  };

  global.InteractiveLab = Lab;
  global.AppState = AppState;
  global.showToast = showToast;
  global.applyTheme = applyTheme;
  global.toggleTheme = toggleTheme;
  global.toggleMobileSidebar = toggleMobileSidebar;
  global.switchView = switchView;
  global.CommandPalette = CommandPalette;

  document.addEventListener('DOMContentLoaded', () => {
    let savedDark = false;
    try {
      savedDark = localStorage.getItem('interactive-lab-theme') === 'dark';
    } catch (_) {}
    applyTheme(savedDark);

    if (Lab.audio && typeof Lab.audio.init === 'function') Lab.audio.init();
    Object.keys(registry).forEach(key => {
      const mod = registry[key];
      if (mod && typeof mod.init === 'function') mod.init();
    });
    CommandPalette.init();

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const active = registry[AppState.currentView];
        if (active && typeof active.resize === 'function') active.resize();
      }, 80);
    });

    window.addEventListener('hashchange', () => {
      const h = location.hash.replace('#', '') || 'home';
      switchView(h, true);
    });

    const initialView = location.hash.replace('#', '') || 'home';
    switchView(initialView, true);
  });
})(window);
