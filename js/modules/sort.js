/* =========================================================
   js/modules/sort.js - 展区一 · 排序算法可视化实验室（含归并/堆排序与性能看板）
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

const SortingLab = (() => {
  const COMPLEXITY_MAP = {
    bubble: 'O(n²)',
    insertion: 'O(n²)',
    quick: 'O(n log n)',
    merge: 'O(n log n)',
    heap: 'O(n log n)'
  };

  let algo = 'bubble';
  let size = 28;
  let speed = 65;
  let baseArray = [];
  let frames = [];
  let frameIndex = 0;
  let timerId = null;
  let clockId = null;
  let isPlaying = false;
  let elapsedMs = 0;
  let playStartAt = 0;

  function randomArray(n) {
    const arr = [];
    for (let i = 0; i < n; i++) arr.push(Math.floor(Math.random() * 88) + 12);
    return arr;
  }

  function buildFrames(source) {
    const arr = [...source];
    const list = [];
    const sortedSet = new Set();
    let cmp = 0, swp = 0;

    const push = (comparing = [], swapping = [], pivot = -1, text = '') => {
      list.push({
        arr: [...arr],
        comparing: [...comparing],
        swapping: [...swapping],
        pivot,
        sorted: [...sortedSet],
        cmp,
        swp,
        text
      });
    };

    push([], [], -1, '准备就绪');

    if (algo === 'bubble') {
      const n = arr.length;
      for (let i = 0; i < n - 1; i++) {
        for (let j = 0; j < n - 1 - i; j++) {
          cmp++;
          push([j, j + 1], [], -1, `比较索引 ${j} (${arr[j]}) 与 ${j + 1} (${arr[j + 1]})`);
          if (arr[j] > arr[j + 1]) {
            [arr[j], arr[j + 1]] = [arr[j + 1], arr[j]];
            swp++;
            push([], [j, j + 1], -1, `交换索引 ${j} 与 ${j + 1}`);
          }
        }
        sortedSet.add(n - 1 - i);
      }
      sortedSet.add(0);
    } else if (algo === 'insertion') {
      const n = arr.length;
      sortedSet.add(0);
      for (let i = 1; i < n; i++) {
        let j = i;
        while (j > 0) {
          cmp++;
          push([j - 1, j], [], i, `将元素 ${arr[j]} 与左侧有序区比较`);
          if (arr[j - 1] > arr[j]) {
            [arr[j - 1], arr[j]] = [arr[j], arr[j - 1]];
            swp++;
            push([], [j - 1, j], i, `元素左移交换位置`);
            j--;
          } else {
            break;
          }
        }
        for (let k = 0; k <= i; k++) sortedSet.add(k);
      }
    } else if (algo === 'quick') {
      function qs(lo, hi) {
        if (lo > hi) return;
        if (lo === hi) { sortedSet.add(lo); return; }
        const pivotVal = arr[hi];
        let i = lo;
        for (let j = lo; j < hi; j++) {
          cmp++;
          push([j, hi], [], hi, `以 ${pivotVal} 为基准分区扫描`);
          if (arr[j] < pivotVal) {
            if (i !== j) {
              [arr[i], arr[j]] = [arr[j], arr[i]];
              swp++;
              push([], [i, j], hi, `小于基准，交换至左侧分区`);
            }
            i++;
          }
        }
        if (i !== hi) {
          [arr[i], arr[hi]] = [arr[hi], arr[i]];
          swp++;
          push([], [i, hi], i, `基准值 ${pivotVal} 归位到索引 ${i}`);
        }
        sortedSet.add(i);
        qs(lo, i - 1);
        qs(i + 1, hi);
      }
      qs(0, arr.length - 1);
    } else if (algo === 'merge') {
      function mergeSort(l, r) {
        if (l >= r) return;
        const m = Math.floor((l + r) / 2);
        mergeSort(l, m);
        mergeSort(m + 1, r);

        const left = arr.slice(l, m + 1);
        const right = arr.slice(m + 1, r + 1);
        let i = 0, j = 0, k = l;
        while (i < left.length && j < right.length) {
          cmp++;
          push([l + i, m + 1 + j], [], m, `归并区间 [${l}..${r}]：比较 ${left[i]} 与 ${right[j]}`);
          if (left[i] <= right[j]) {
            arr[k] = left[i++];
          } else {
            arr[k] = right[j++];
          }
          swp++;
          push([], [k], m, `写入归并结果至索引 ${k}`);
          k++;
        }
        while (i < left.length) {
          arr[k] = left[i++];
          swp++;
          push([], [k], m, `回填左侧剩余元素至索引 ${k}`);
          k++;
        }
        while (j < right.length) {
          arr[k] = right[j++];
          swp++;
          push([], [k], m, `回填右侧剩余元素至索引 ${k}`);
          k++;
        }
        if (l === 0 && r === arr.length - 1) {
          for (let idx = l; idx <= r; idx++) sortedSet.add(idx);
        }
      }
      mergeSort(0, arr.length - 1);
    } else if (algo === 'heap') {
      const n = arr.length;
      function siftDown(heapSize, root) {
        let largest = root;
        const left = 2 * root + 1;
        const right = 2 * root + 2;
        if (left < heapSize) {
          cmp++;
          push([largest, left], [], root, `堆调整：比较父节点 ${arr[largest]} 与左子节点 ${arr[left]}`);
          if (arr[left] > arr[largest]) largest = left;
        }
        if (right < heapSize) {
          cmp++;
          push([largest, right], [], root, `堆调整：比较当前最大 ${arr[largest]} 与右子节点 ${arr[right]}`);
          if (arr[right] > arr[largest]) largest = right;
        }
        if (largest !== root) {
          [arr[root], arr[largest]] = [arr[largest], arr[root]];
          swp++;
          push([], [root, largest], root, `下沉交换索引 ${root} 与 ${largest}`);
          siftDown(heapSize, largest);
        }
      }
      for (let i = Math.floor(n / 2) - 1; i >= 0; i--) siftDown(n, i);
      for (let end = n - 1; end > 0; end--) {
        [arr[0], arr[end]] = [arr[end], arr[0]];
        swp++;
        push([], [0, end], 0, `堆顶最大值 ${arr[end]} 交换至末尾索引 ${end}`);
        sortedSet.add(end);
        siftDown(end, 0);
      }
      sortedSet.add(0);
    }

    for (let k = 0; k < arr.length; k++) sortedSet.add(k);
    push([], [], -1, '排序完成！全部元素已归位');
    return list;
  }

  function updateElapsedDisplay() {
    const el = document.getElementById('sort-elapsed-time');
    if (!el) return;
    const total = isPlaying ? elapsedMs + (performance.now() - playStartAt) : elapsedMs;
    el.textContent = `${(total / 1000).toFixed(2)} s`;
  }

  function renderFrame(idx) {
    const frame = frames[idx] || frames[0];
    if (!frame) return;
    const container = document.getElementById('sort-bars-container');
    container.innerHTML = '';

    const cmpSet = new Set(frame.comparing);
    const swpSet = new Set(frame.swapping);
    const srtSet = new Set(frame.sorted);
    const showNum = frame.arr.length <= 24;

    frame.arr.forEach((val, i) => {
      const bar = document.createElement('div');
      let bg = 'bg-indigo-400 dark:bg-indigo-500';
      if (srtSet.has(i)) bg = 'bg-emerald-500';
      if (i === frame.pivot) bg = 'bg-violet-500';
      if (cmpSet.has(i)) bg = 'bg-amber-400';
      if (swpSet.has(i)) bg = 'bg-rose-500';

      bar.className = `flex-1 rounded-t-lg transition-all duration-75 flex items-end justify-center ${bg}`;
      bar.style.height = `${val}%`;
      if (showNum) {
        bar.innerHTML = `<span class="text-[10px] font-mono font-bold text-white/95 pb-1 select-none">${val}</span>`;
      }
      container.appendChild(bar);
    });

    document.getElementById('sort-cmp-count').textContent = frame.cmp;
    document.getElementById('sort-swap-count').textContent = frame.swp;
    document.getElementById('sort-status-text').textContent = frame.text;
    const prog = document.getElementById('sort-frame-progress');
    if (prog) prog.textContent = `帧 ${idx} / ${Math.max(0, frames.length - 1)}`;
    updateElapsedDisplay();
  }

  function getDelayMs() { return Math.round(270 - speed * 2.6); }

  function scheduleNext() {
    if (!isPlaying) return;
    if (frameIndex >= frames.length - 1) { stopPlay(); return; }
    timerId = setTimeout(() => {
      frameIndex++;
      renderFrame(frameIndex);
      scheduleNext();
    }, getDelayMs());
  }

  function stopPlay() {
    if (isPlaying) {
      elapsedMs += performance.now() - playStartAt;
    }
    isPlaying = false;
    if (timerId) { clearTimeout(timerId); timerId = null; }
    if (clockId) { clearInterval(clockId); clockId = null; }
    const playText = document.getElementById('sort-play-text');
    if (playText) playText.textContent = '开始排序';
    updateElapsedDisplay();
  }

  function togglePlay() {
    if (isPlaying) {
      stopPlay();
    } else {
      if (frameIndex >= frames.length - 1) {
        frameIndex = 0;
        elapsedMs = 0;
      }
      isPlaying = true;
      playStartAt = performance.now();
      document.getElementById('sort-play-text').textContent = '暂停';
      clockId = setInterval(updateElapsedDisplay, 60);
      scheduleNext();
    }
  }

  function stepOnce() {
    stopPlay();
    if (frameIndex < frames.length - 1) { frameIndex++; renderFrame(frameIndex); }
  }

  function resetArray() {
    stopPlay();
    elapsedMs = 0;
    frames = buildFrames(baseArray);
    frameIndex = 0;
    renderFrame(0);
  }

  function generateNew() {
    stopPlay();
    elapsedMs = 0;
    baseArray = randomArray(size);
    frames = buildFrames(baseArray);
    frameIndex = 0;
    renderFrame(0);
  }

  function setAlgorithm(name) {
    algo = name;
    document.querySelectorAll('.sort-algo-btn').forEach(btn => {
      const active = btn.dataset.salgo === name;
      btn.className = active
        ? 'sort-algo-btn px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold bg-white dark:bg-slate-700 text-sky-600 dark:text-sky-300 shadow-sm transition-all'
        : 'sort-algo-btn px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-all';
    });
    const badge = document.getElementById('sort-complexity-badge');
    if (badge) badge.textContent = COMPLEXITY_MAP[name] || 'O(n²)';
    resetArray();
  }

  function init() {
    document.getElementById('sort-size-slider').addEventListener('input', e => {
      size = parseInt(e.target.value, 10);
      document.getElementById('sort-size-val').textContent = `${size} 个元素`;
      generateNew();
    });
    document.getElementById('sort-speed-slider').addEventListener('input', e => {
      speed = parseInt(e.target.value, 10);
      const label = speed < 30 ? '慢速观察' : speed < 75 ? '标准' : '极速';
      document.getElementById('sort-speed-val').textContent = label;
    });
    baseArray = randomArray(size);
    setAlgorithm('bubble');
  }

  function onShow() { renderFrame(frameIndex); }
  function cleanup() { stopPlay(); }

  return { init, onShow, cleanup, setAlgorithm, togglePlay, stepOnce, resetArray, generateNew };
})();

  global.SortingLab = SortingLab;
  Lab.register('sorting', {
    init: SortingLab.init,
    mount: SortingLab.onShow,
    unmount: SortingLab.cleanup,
    resize: SortingLab.resize
  });
})(window);
