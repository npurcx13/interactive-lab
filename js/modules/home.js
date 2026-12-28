/* =========================================================
   js/modules/home.js - 实验室首页动态随机推荐与全部模块目录
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

  const MODULES_CATALOG = [
    { id: 'taylor',      cat: 'math',     zone: '数学与算法', accent: 'indigo', title: '泰勒展开动态逼近演示器',     desc: '自定义函数 + Jet 自动微分，支持任意展开中心 a 与 KaTeX 渲染。' },
    { id: 'sorting',     cat: 'math',     zone: '数学与算法', accent: 'sky',    title: '排序算法可视化实验室',       desc: '冒泡、插入、快排、归并、堆排序五合一，附带实时性能看板。' },
    { id: 'fourier',     cat: 'math',     zone: '数学与算法', accent: 'cyan',   title: '傅里叶旋转圆画波器',         desc: '预设波形叠加与手绘任意封闭图形自动 DFT 旋转圆重建。' },
    { id: 'linear',      cat: 'math',     zone: '数学与算法', accent: 'emerald',title: '2D 线性变换与矩阵空间',      desc: '拖拽基向量实时形变网格，直观感受行列式面积与特征向量。' },
    { id: 'pathfinding', cat: 'math',     zone: '数学与算法', accent: 'sky',    title: '迷宫寻路算法沙盒',           desc: '手绘障碍或一键生成迷宫，动画对比 A*、Dijkstra 与 BFS。' },
    { id: 'chaos',       cat: 'math',     zone: '数学与算法', accent: 'rose',   title: '混沌系统实验室',             desc: 'RK4 双摆蝴蝶效应对比，以及可 360° 旋转的 3D 洛伦兹吸引子。' },
    { id: 'probability', cat: 'math',     zone: '数学与算法', accent: 'amber',  title: '高尔顿钉板与蒙特卡洛',       desc: '正态分布落球直方图对照理论曲线，以及随机撒点估算 π。' },
    { id: 'music',       cat: 'creative', zone: '创意与摸鱼', accent: 'fuchsia',title: '氛围感音乐频谱播放器',       desc: '本地 IndexedDB 歌单、跨页后台播放、系统/麦克风无回声频谱联动。' },
    { id: 'stardust',    cat: 'creative', zone: '创意与摸鱼', accent: 'violet', title: '星尘粒子解压画板',           desc: '沉浸式深色画布，星尘拖尾、烟花爆裂与引力汇聚三种解压模式。' },
    { id: 'oled',        cat: 'hardware', zone: '电子与硬件', accent: 'amber',  title: '128×64 OLED 画板 & 取模器',  desc: '几何绘图、图片二值化与 Floyd-Steinberg 抖动，支持三种 C 数组取模。' },
    { id: 'pwm',         cat: 'hardware', zone: '电子与硬件', accent: 'emerald',title: 'PWM 波形 & 定时器模拟器',    desc: '多主频与精确反推 PSC/ARR/CCR，联动虚拟 LED/舵机与 HAL/StdPeriph 代码。' },
    { id: 'resistor',    cat: 'hardware', zone: '电子与硬件', accent: 'amber',  title: '电阻色环、SMD 与 LED 速算',  desc: '四/五环电阻、EIA-96 贴片丝印解码、LED 限流 E24 推荐与分压计算。' },
    { id: 'bitwise',     cat: 'hardware', zone: '电子与硬件', accent: 'orange', title: '进制 & 位运算寄存器工作台',  desc: '32 位可点击翻转比特位，HEX/DEC 联动与 C 寄存器掩码生成。' },
    { id: 'protocol',    cat: 'hardware', zone: '电子与硬件', accent: 'cyan',   title: '通信协议时序示波器',         desc: 'UART / SPI (Mode 0~3) / I2C 波形绘制、采样沿标注与悬停查位。' },
    { id: 'pinout',      cat: 'hardware', zone: '电子与硬件', accent: 'indigo', title: 'STM32F103C8T6 引脚速查图',   desc: '40-Pin Blue Pill 交互板图，外设筛选高亮与引脚复用/避坑指南。' },
    { id: 'rcfilter',    cat: 'hardware', zone: '电子与硬件', accent: 'sky',    title: 'RC 滤波器 & 充放电实验室',   desc: 'LPF/HPF 时域 1τ/3τ/5τ 响应与对数波特图（幅频/相频）双视角联动。' },
    { id: 'aichat',      cat: 'ai',       zone: 'AI 灵感对话', accent: 'fuchsia',title: 'AI 灵感对话 (多 Key / 多模态)', desc: 'BYOK 纯前端直连 Gemini/OpenAI，自动解析模型、传图、编辑重发。' }
  ];

  const ACCENT_CLASSES = {
    indigo:  { badge: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300', hover: 'group-hover:text-indigo-600 dark:group-hover:text-indigo-300', border: 'hover:border-indigo-300/80 dark:hover:border-indigo-500/40' },
    sky:     { badge: 'bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-300',             hover: 'group-hover:text-sky-600 dark:group-hover:text-sky-300',       border: 'hover:border-sky-300/80 dark:hover:border-sky-500/40' },
    cyan:    { badge: 'bg-cyan-50 dark:bg-cyan-500/15 text-cyan-600 dark:text-cyan-300',         hover: 'group-hover:text-cyan-600 dark:group-hover:text-cyan-300',     border: 'hover:border-cyan-300/80 dark:hover:border-cyan-500/40' },
    emerald: { badge: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-300', hover: 'group-hover:text-emerald-600 dark:group-hover:text-emerald-300', border: 'hover:border-emerald-300/80 dark:hover:border-emerald-500/40' },
    rose:    { badge: 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300',         hover: 'group-hover:text-rose-600 dark:group-hover:text-rose-300',     border: 'hover:border-rose-300/80 dark:hover:border-rose-500/40' },
    amber:   { badge: 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-300',     hover: 'group-hover:text-amber-600 dark:group-hover:text-amber-300',   border: 'hover:border-amber-300/80 dark:hover:border-amber-500/40' },
    orange:  { badge: 'bg-orange-50 dark:bg-orange-500/15 text-orange-600 dark:text-orange-300', hover: 'group-hover:text-orange-600 dark:group-hover:text-orange-300', border: 'hover:border-orange-300/80 dark:hover:border-orange-500/40' },
    fuchsia: { badge: 'bg-fuchsia-50 dark:bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-300', hover: 'group-hover:text-fuchsia-600 dark:group-hover:text-fuchsia-300', border: 'hover:border-fuchsia-300/80 dark:hover:border-fuchsia-500/40' },
    violet:  { badge: 'bg-violet-50 dark:bg-violet-500/15 text-violet-600 dark:text-violet-300', hover: 'group-hover:text-violet-600 dark:group-hover:text-violet-300', border: 'hover:border-violet-300/80 dark:hover:border-violet-500/40' }
  };

  const FEATURED_COUNT = 5;
  let viewMode = 'featured'; // 'featured' | 'all'
  let activeCategory = 'all';
  let currentFeatured = [];

  function pickRandomFeatured() {
    const pool = MODULES_CATALOG.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    // 尽量覆盖不同展区，让每次推荐更有层次感
    const picked = [];
    const seenCats = new Set();
    for (const item of pool) {
      if (picked.length < 4 && !seenCats.has(item.cat)) {
        picked.push(item);
        seenCats.add(item.cat);
      }
    }
    for (const item of pool) {
      if (picked.length >= FEATURED_COUNT) break;
      if (!picked.includes(item)) picked.push(item);
    }
    return picked;
  }

  function createModuleCard(item) {
    const st = ACCENT_CLASSES[item.accent] || ACCENT_CLASSES.indigo;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `bento-card text-left group rounded-3xl p-5 sm:p-6 bg-white/85 dark:bg-slate-900/75 backdrop-blur-xl border border-slate-200/75 dark:border-slate-800/80 ${st.border} shadow-bento dark:shadow-bento-dark hover:shadow-bento-hover hover:-translate-y-0.5 transition-all flex flex-col justify-between`;
    btn.innerHTML =
      `<div>` +
        `<div class="flex items-center justify-between gap-2 mb-3.5">` +
          `<span class="px-2.5 py-1 rounded-full text-[11px] font-semibold ${st.badge}">${item.zone}</span>` +
          `<span class="text-xs font-mono text-slate-300 dark:text-slate-600 ${st.hover} transition">→</span>` +
        `</div>` +
        `<h3 class="text-base sm:text-lg font-bold text-slate-900 dark:text-white ${st.hover} transition">${item.title}</h3>` +
        `<p class="mt-1.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">${item.desc}</p>` +
      `</div>`;
    btn.addEventListener('click', () => Lab.switchView(item.id));
    return btn;
  }

  function createMoreCard() {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'home-more-card';
    btn.className = 'bento-card text-left group rounded-3xl p-5 sm:p-6 bg-gradient-to-br from-indigo-500/10 via-sky-500/8 to-fuchsia-500/10 dark:from-indigo-500/15 dark:via-sky-500/10 dark:to-fuchsia-500/15 backdrop-blur-xl border border-dashed border-indigo-300/90 dark:border-indigo-500/40 shadow-bento dark:shadow-bento-dark hover:shadow-bento-hover hover:-translate-y-0.5 transition-all flex flex-col justify-between';
    btn.innerHTML =
      `<div>` +
        `<div class="flex items-center justify-between gap-2 mb-3.5">` +
          `<span class="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">全部目录</span>` +
          `<span class="w-8 h-8 rounded-xl bg-white/80 dark:bg-slate-800/80 flex items-center justify-center text-indigo-600 dark:text-indigo-300 font-bold group-hover:translate-x-0.5 transition">→</span>` +
        `</div>` +
        `<h3 class="text-base sm:text-lg font-bold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-300 transition">更多 · 探索全部 ${MODULES_CATALOG.length} 个模块</h3>` +
        `<p class="mt-1.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">展开按展区分类的完整实验室清单，一键直达所有数学、创意、硬件与 AI 工具。</p>` +
      `</div>`;
    btn.addEventListener('click', showAll);
    return btn;
  }

  function updateCategoryButtons() {
    document.querySelectorAll('.home-cat-btn').forEach(btn => {
      const active = btn.dataset.hcat === activeCategory;
      btn.className = active
        ? 'home-cat-btn px-3 py-1.5 rounded-full text-xs font-semibold transition bg-indigo-500 text-white shadow-xs'
        : 'home-cat-btn px-3 py-1.5 rounded-full text-xs font-semibold transition bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-indigo-500/15';
    });
  }

  function render() {
    const grid = document.getElementById('home-bento-grid');
    if (!grid) return;
    const titleEl = document.getElementById('home-grid-title');
    const subEl = document.getElementById('home-grid-subtitle');
    const shuffleBtn = document.getElementById('home-shuffle-btn');
    const backBtn = document.getElementById('home-back-btn');
    const catBar = document.getElementById('home-cat-bar');

    grid.innerHTML = '';

    if (viewMode === 'featured') {
      if (titleEl) titleEl.textContent = '随机精选推荐';
      if (subEl) subEl.textContent = `每次进入首页随机抽取 ${FEATURED_COUNT} 个模块`;
      if (shuffleBtn) shuffleBtn.classList.remove('hidden');
      if (backBtn) backBtn.classList.add('hidden');
      if (catBar) { catBar.classList.add('hidden'); catBar.classList.remove('flex'); }

      if (!currentFeatured.length) currentFeatured = pickRandomFeatured();
      currentFeatured.forEach(item => grid.appendChild(createModuleCard(item)));
      grid.appendChild(createMoreCard());
    } else {
      if (titleEl) titleEl.textContent = `全部交互模块 (${MODULES_CATALOG.length})`;
      if (subEl) subEl.textContent = '按展区筛选或点击任意卡片进入';
      if (shuffleBtn) shuffleBtn.classList.add('hidden');
      if (backBtn) backBtn.classList.remove('hidden');
      if (catBar) { catBar.classList.remove('hidden'); catBar.classList.add('flex'); }
      updateCategoryButtons();

      const list = activeCategory === 'all'
        ? MODULES_CATALOG
        : MODULES_CATALOG.filter(m => m.cat === activeCategory);
      list.forEach(item => grid.appendChild(createModuleCard(item)));
    }
  }

  function shuffle() {
    viewMode = 'featured';
    currentFeatured = pickRandomFeatured();
    render();
  }

  function showAll() {
    viewMode = 'all';
    activeCategory = 'all';
    render();
  }

  function showFeatured() {
    viewMode = 'featured';
    render();
  }

  function setCategory(cat) {
    activeCategory = cat;
    render();
  }

  function init() {
    currentFeatured = pickRandomFeatured();
    render();
  }

  function mount() {
    // 每次回到首页自动随机刷新推荐，保持清爽新鲜感
    viewMode = 'featured';
    currentFeatured = pickRandomFeatured();
    render();
  }

  const HomeLab = { init, mount, shuffle, showAll, showFeatured, setCategory };
  global.HomeLab = HomeLab;

  Lab.register('home', {
    init: HomeLab.init,
    mount: HomeLab.mount,
    unmount() {}
  });
})(window);
