/* =========================================================
   js/modules/pathfinding.js - 展区一 · 迷宫生成与寻路算法可视化实验室
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

  const PathfindingLab = (() => {
    const COLS = 33;
    const ROWS = 19;
    const TOTAL = COLS * ROWS;

    const ALGO_NAMES = {
      astar: 'A* 启发式搜索',
      dijkstra: 'Dijkstra 最短路',
      bfs: 'BFS 广度优先'
    };

    let wrap = null;
    let canvas = null;
    let ctx = null;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let cellSize = 20;
    let offsetX = 0;
    let offsetY = 0;

    let algo = 'astar';
    let heuristic = 'manhattan';
    let speed = 65; // 1..100

    let startCell = { c: 3, r: 9 };
    let endCell = { c: 29, r: 9 };

    // 0: empty, 1: wall
    const walls = new Uint8Array(TOTAL);
    // 可视化状态: visitedSet / pathSet 存储出现帧号用于渐显动画
    const visitedStamp = new Float32Array(TOTAL);
    const pathStamp = new Float32Array(TOTAL);

    let visitedOrder = [];
    let pathOrder = [];
    let visitedCursor = 0;
    let pathCursor = 0;
    let animPhase = 'idle'; // 'idle' | 'exploring' | 'tracing' | 'done'
    let rafId = null;
    let animTick = 0;

    let dragMode = null; // null | 'wall' | 'erase' | 'start' | 'end'

    function idx(c, r) {
      return r * COLS + c;
    }

    function isDarkMode() {
      return !!(global.AppState && global.AppState.isDark);
    }

    function inBounds(c, r) {
      return c >= 0 && c < COLS && r >= 0 && r < ROWS;
    }

    function isStart(c, r) {
      return c === startCell.c && r === startCell.r;
    }

    function isEnd(c, r) {
      return c === endCell.c && r === endCell.r;
    }

    function updateStats(visitedCount, pathLen, steps, statusText) {
      const vEl = document.getElementById('path-visited-val');
      const lEl = document.getElementById('path-length-val');
      const sEl = document.getElementById('path-steps-val');
      const tEl = document.getElementById('path-status-text');
      if (vEl && visitedCount !== undefined) vEl.textContent = String(visitedCount);
      if (lEl && pathLen !== undefined) lEl.textContent = String(pathLen);
      if (sEl && steps !== undefined) sEl.textContent = String(steps);
      if (tEl && statusText !== undefined) tEl.textContent = statusText;
    }

    function stop() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (animPhase === 'exploring' || animPhase === 'tracing') {
        animPhase = 'idle';
        updateStats(undefined, undefined, undefined, '已暂停搜索');
      }
    }

    function resetSearchOverlay() {
      visitedStamp.fill(0);
      pathStamp.fill(0);
      visitedOrder = [];
      pathOrder = [];
      visitedCursor = 0;
      pathCursor = 0;
      animPhase = 'idle';
      animTick = 0;
    }

    function clearPath() {
      stop();
      resetSearchOverlay();
      updateStats(0, '-', 0, '已清除路径，点击“开始寻路”重新运行');
      draw();
    }

    function clearAll() {
      stop();
      walls.fill(0);
      startCell = { c: 3, r: 9 };
      endCell = { c: 29, r: 9 };
      resetSearchOverlay();
      updateStats(0, '-', 0, '画布已重置，可绘制障碍物或生成迷宫');
      draw();
    }

    function setAlgo(name) {
      if (!ALGO_NAMES[name]) return;
      algo = name;
      document.querySelectorAll('.path-algo-btn[data-palgo]').forEach(btn => {
        const active = btn.dataset.palgo === algo;
        btn.className = active
          ? 'path-algo-btn px-3 py-1.5 rounded-xl text-xs font-semibold transition bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-400/40'
          : 'path-algo-btn px-3 py-1.5 rounded-xl text-xs font-semibold transition bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700';
      });
      const hSel = document.getElementById('path-heuristic-select');
      if (hSel) {
        hSel.disabled = algo !== 'astar';
        hSel.classList.toggle('opacity-50', algo !== 'astar');
      }
      updateStats(undefined, undefined, undefined, `已切换算法：${ALGO_NAMES[algo]}`);
    }

    function setHeuristic(name) {
      heuristic = name === 'euclidean' ? 'euclidean' : 'manhattan';
      const hSel = document.getElementById('path-heuristic-select');
      if (hSel && hSel.value !== heuristic) hSel.value = heuristic;
    }

    function calcHeuristic(c1, r1, c2, r2) {
      const dc = Math.abs(c1 - c2);
      const dr = Math.abs(r1 - r2);
      return heuristic === 'euclidean' ? Math.hypot(dc, dr) : dc + dr;
    }

    // 最小堆用于 A* / Dijkstra
    function createMinHeap() {
      const heap = [];
      function push(node) {
        heap.push(node);
        let i = heap.length - 1;
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (heap[p].f < heap[i].f || (heap[p].f === heap[i].f && heap[p].h <= heap[i].h)) break;
          const tmp = heap[p];
          heap[p] = heap[i];
          heap[i] = tmp;
          i = p;
        }
      }
      function pop() {
        const top = heap[0];
        const last = heap.pop();
        if (heap.length > 0) {
          heap[0] = last;
          let i = 0;
          const n = heap.length;
          while (true) {
            let best = i;
            const l = (i << 1) + 1;
            const r = l + 1;
            if (l < n && (heap[l].f < heap[best].f || (heap[l].f === heap[best].f && heap[l].h < heap[best].h))) {
              best = l;
            }
            if (r < n && (heap[r].f < heap[best].f || (heap[r].f === heap[best].f && heap[r].h < heap[best].h))) {
              best = r;
            }
            if (best === i) break;
            const tmp = heap[i];
            heap[i] = heap[best];
            heap[best] = tmp;
            i = best;
          }
        }
        return top;
      }
      return {
        push,
        pop,
        get size() { return heap.length; }
      };
    }

    function computePath() {
      const startIdx = idx(startCell.c, startCell.r);
      const endIdx = idx(endCell.c, endCell.r);

      const cameFrom = new Int32Array(TOTAL).fill(-1);
      const visited = [];
      const DIRS = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ];

      let found = false;

      if (algo === 'bfs') {
        const seen = new Uint8Array(TOTAL);
        const queue = new Int32Array(TOTAL);
        let head = 0;
        let tail = 0;
        queue[tail++] = startIdx;
        seen[startIdx] = 1;

        while (head < tail) {
          const cur = queue[head++];
          visited.push(cur);
          if (cur === endIdx) {
            found = true;
            break;
          }
          const cc = cur % COLS;
          const cr = (cur - cc) / COLS;
          for (let d = 0; d < 4; d++) {
            const nc = cc + DIRS[d][0];
            const nr = cr + DIRS[d][1];
            if (!inBounds(nc, nr)) continue;
            const nIdx = idx(nc, nr);
            if (seen[nIdx] || walls[nIdx]) continue;
            seen[nIdx] = 1;
            cameFrom[nIdx] = cur;
            queue[tail++] = nIdx;
          }
        }
      } else {
        const gScore = new Float64Array(TOTAL).fill(Infinity);
        const closed = new Uint8Array(TOTAL);
        const pq = createMinHeap();
        const useHeuristic = algo === 'astar';

        gScore[startIdx] = 0;
        const h0 = useHeuristic ? calcHeuristic(startCell.c, startCell.r, endCell.c, endCell.r) : 0;
        pq.push({ id: startIdx, f: h0, h: h0 });

        while (pq.size > 0) {
          const node = pq.pop();
          const cur = node.id;
          if (closed[cur]) continue;
          closed[cur] = 1;
          visited.push(cur);

          if (cur === endIdx) {
            found = true;
            break;
          }

          const cc = cur % COLS;
          const cr = (cur - cc) / COLS;
          const nextG = gScore[cur] + 1;

          for (let d = 0; d < 4; d++) {
            const nc = cc + DIRS[d][0];
            const nr = cr + DIRS[d][1];
            if (!inBounds(nc, nr)) continue;
            const nIdx = idx(nc, nr);
            if (closed[nIdx] || walls[nIdx]) continue;
            if (nextG < gScore[nIdx]) {
              gScore[nIdx] = nextG;
              cameFrom[nIdx] = cur;
              const h = useHeuristic ? calcHeuristic(nc, nr, endCell.c, endCell.r) : 0;
              pq.push({ id: nIdx, f: nextG + h, h });
            }
          }
        }
      }

      const path = [];
      if (found) {
        let cur = endIdx;
        while (cur !== -1) {
          path.push(cur);
          if (cur === startIdx) break;
          cur = cameFrom[cur];
        }
        path.reverse();
      }

      return { visited, path, found };
    }

    function stepAnimation() {
      animTick += 1;

      if (animPhase === 'exploring') {
        const batch = Math.max(1, Math.round(1 + (speed / 100) * 14));
        for (let i = 0; i < batch && visitedCursor < visitedOrder.length; i++) {
          const cellId = visitedOrder[visitedCursor++];
          visitedStamp[cellId] = animTick;
        }
        updateStats(
          visitedCursor,
          '-',
          visitedCursor,
          `${ALGO_NAMES[algo]} 搜索中...`
        );

        if (visitedCursor >= visitedOrder.length) {
          if (pathOrder.length > 0) {
            animPhase = 'tracing';
            pathCursor = 0;
          } else {
            animPhase = 'done';
            updateStats(visitedCursor, '∞', visitedCursor, '未找到可行路径（终点被障碍封闭）');
            draw();
            rafId = null;
            return;
          }
        }
      } else if (animPhase === 'tracing') {
        const pathBatch = Math.max(1, Math.round(1 + (speed / 100) * 4));
        for (let i = 0; i < pathBatch && pathCursor < pathOrder.length; i++) {
          const cellId = pathOrder[pathCursor++];
          pathStamp[cellId] = animTick;
        }
        const curLen = Math.max(0, pathCursor - 1);
        updateStats(
          visitedOrder.length,
          curLen,
          visitedOrder.length + pathCursor,
          '正在回溯最短路径...'
        );

        if (pathCursor >= pathOrder.length) {
          animPhase = 'done';
          const finalLen = Math.max(0, pathOrder.length - 1);
          updateStats(
            visitedOrder.length,
            finalLen,
            visitedOrder.length + pathOrder.length,
            `寻路完成 · 最短路径 ${finalLen} 步`
          );
          draw();
          rafId = null;
          return;
        }
      }

      draw();
      rafId = requestAnimationFrame(stepAnimation);
    }

    function run() {
      stop();
      resetSearchOverlay();
      walls[idx(startCell.c, startCell.r)] = 0;
      walls[idx(endCell.c, endCell.r)] = 0;

      const result = computePath();
      visitedOrder = result.visited;
      pathOrder = result.path;
      visitedCursor = 0;
      pathCursor = 0;
      animPhase = 'exploring';
      animTick = 0;
      updateStats(0, '-', 0, `${ALGO_NAMES[algo]} 启动中...`);
      rafId = requestAnimationFrame(stepAnimation);
    }

    function carveConnectToOddGrid(cell) {
      walls[idx(cell.c, cell.r)] = 0;
      if ((cell.c & 1) === 1 && (cell.r & 1) === 1) return;
      const targetC = (cell.c & 1) === 1 ? cell.c : (cell.c < COLS - 1 ? cell.c + 1 : cell.c - 1);
      const targetR = (cell.r & 1) === 1 ? cell.r : (cell.r < ROWS - 1 ? cell.r + 1 : cell.r - 1);
      walls[idx(targetC, cell.r)] = 0;
      walls[idx(targetC, targetR)] = 0;
    }

    function generateMaze() {
      stop();
      resetSearchOverlay();
      walls.fill(1);

      // 随机递归回溯迷宫（在奇数网格点上挖通生成树）
      const stack = [];
      const startC = 1;
      const startR = 1;
      walls[idx(startC, startR)] = 0;
      stack.push([startC, startR]);

      const STEP_DIRS = [
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2]
      ];

      while (stack.length > 0) {
        const [cc, cr] = stack[stack.length - 1];
        const neighbors = [];
        for (let i = 0; i < 4; i++) {
          const nc = cc + STEP_DIRS[i][0];
          const nr = cr + STEP_DIRS[i][1];
          if (nc > 0 && nc < COLS - 1 && nr > 0 && nr < ROWS - 1 && walls[idx(nc, nr)] === 1) {
            neighbors.push([nc, nr, cc + STEP_DIRS[i][0] / 2, cr + STEP_DIRS[i][1] / 2]);
          }
        }
        if (neighbors.length === 0) {
          stack.pop();
        } else {
          const pick = neighbors[Math.floor(Math.random() * neighbors.length)];
          walls[idx(pick[2], pick[3])] = 0;
          walls[idx(pick[0], pick[1])] = 0;
          stack.push([pick[0], pick[1]]);
        }
      }

      // 随机打开少量额外通道，让多条路径对比更直观
      for (let i = 0; i < 14; i++) {
        const rc = 1 + Math.floor(Math.random() * (COLS - 2));
        const rr = 1 + Math.floor(Math.random() * (ROWS - 2));
        if (walls[idx(rc, rr)] === 1) {
          const horiz = walls[idx(rc - 1, rr)] === 0 && walls[idx(rc + 1, rr)] === 0;
          const vert = walls[idx(rc, rr - 1)] === 0 && walls[idx(rc, rr + 1)] === 0;
          if (horiz || vert) walls[idx(rc, rr)] = 0;
        }
      }

      // 确保起点和终点连通到主迷宫
      carveConnectToOddGrid(startCell);
      carveConnectToOddGrid(endCell);

      updateStats(0, '-', 0, '已生成可解迷宫，点击“开始寻路”观察探索过程');
      draw();
    }

    function drawRoundedCell(x, y, size, radius, fillStyle) {
      ctx.fillStyle = fillStyle;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, size, size, radius);
      } else {
        ctx.rect(x, y, size, size);
      }
      ctx.fill();
    }

    function draw() {
      if (!ctx || width <= 0 || height <= 0) return;

      const dark = isDarkMode();
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = dark ? '#0b1120' : '#f1f5f9';
      ctx.fillRect(0, 0, width, height);

      const gridW = COLS * cellSize;
      const gridH = ROWS * cellSize;

      // 网格底板
      ctx.fillStyle = dark ? '#0f172a' : '#ffffff';
      ctx.fillRect(offsetX, offsetY, gridW, gridH);

      const gap = cellSize >= 18 ? 1.5 : 1;
      const rad = Math.max(2, Math.min(5, cellSize * 0.2));

      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const id = idx(c, r);
          const x = offsetX + c * cellSize + gap * 0.5;
          const y = offsetY + r * cellSize + gap * 0.5;
          const sz = cellSize - gap;

          if (walls[id]) {
            drawRoundedCell(x, y, sz, rad, dark ? '#334155' : '#1e293b');
          } else if (pathStamp[id] > 0) {
            const age = Math.min(1, (animTick - pathStamp[id] + 1) / 8);
            const scale = 0.72 + 0.28 * age;
            const pad = (sz * (1 - scale)) * 0.5;
            drawRoundedCell(x + pad, y + pad, sz * scale, rad, '#f59e0b');
          } else if (visitedStamp[id] > 0) {
            const age = Math.min(1, (animTick - visitedStamp[id] + 1) / 14);
            const scale = 0.55 + 0.45 * age;
            const pad = (sz * (1 - scale)) * 0.5;
            const color = age < 0.45
              ? (dark ? 'rgba(56, 189, 248, 0.85)' : 'rgba(14, 165, 233, 0.75)')
              : (dark ? 'rgba(99, 102, 241, 0.42)' : 'rgba(56, 189, 248, 0.34)');
            drawRoundedCell(x + pad, y + pad, sz * scale, rad, color);
          } else {
            // 细微网格线框
            ctx.strokeStyle = dark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.75)';
            ctx.lineWidth = 0.8;
            ctx.strokeRect(x, y, sz, sz);
          }
        }
      }

      // 绘制金色最短路径连线（增强视觉连贯性）
      if (pathCursor > 1 && pathOrder.length > 1) {
        ctx.save();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = Math.max(2.5, cellSize * 0.22);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        const limit = Math.min(pathCursor, pathOrder.length);
        for (let i = 0; i < limit; i++) {
          const id = pathOrder[i];
          const c = id % COLS;
          const r = (id - c) / COLS;
          const cx = offsetX + (c + 0.5) * cellSize;
          const cy = offsetY + (r + 0.5) * cellSize;
          if (i === 0) ctx.moveTo(cx, cy);
          else ctx.lineTo(cx, cy);
        }
        ctx.stroke();
        ctx.restore();
      }

      // 绘制起点（翠绿）与终点（玫红）
      drawSpecialCell(startCell.c, startCell.r, '#10b981', 'S');
      drawSpecialCell(endCell.c, endCell.r, '#f43f5e', 'E');

      // 外框
      ctx.strokeStyle = dark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(offsetX, offsetY, gridW, gridH);
    }

    function drawSpecialCell(c, r, color, label) {
      const gap = cellSize >= 18 ? 1.5 : 1;
      const x = offsetX + c * cellSize + gap * 0.5;
      const y = offsetY + r * cellSize + gap * 0.5;
      const sz = cellSize - gap;
      const rad = Math.max(3, Math.min(6, cellSize * 0.25));

      drawRoundedCell(x, y, sz, rad, color);

      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.max(10, Math.floor(cellSize * 0.52))}px ui-sans-serif, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + sz / 2, y + sz / 2 + 0.5);
      ctx.restore();
    }

    function clientToCell(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const c = Math.floor((px - offsetX) / cellSize);
      const r = Math.floor((py - offsetY) / cellSize);
      if (!inBounds(c, r)) return null;
      return { c, r };
    }

    function applyDragAt(cell) {
      if (!cell || !dragMode) return;
      const { c, r } = cell;

      if (dragMode === 'start') {
        if (!isEnd(c, r) && (c !== startCell.c || r !== startCell.r)) {
          startCell = { c, r };
          walls[idx(c, r)] = 0;
          resetSearchOverlay();
          draw();
        }
      } else if (dragMode === 'end') {
        if (!isStart(c, r) && (c !== endCell.c || r !== endCell.r)) {
          endCell = { c, r };
          walls[idx(c, r)] = 0;
          resetSearchOverlay();
          draw();
        }
      } else if (dragMode === 'wall') {
        if (!isStart(c, r) && !isEnd(c, r) && walls[idx(c, r)] !== 1) {
          walls[idx(c, r)] = 1;
          resetSearchOverlay();
          draw();
        }
      } else if (dragMode === 'erase') {
        if (walls[idx(c, r)] !== 0) {
          walls[idx(c, r)] = 0;
          resetSearchOverlay();
          draw();
        }
      }
    }

    function handlePointerDown(clientX, clientY) {
      const cell = clientToCell(clientX, clientY);
      if (!cell) return;
      stop();

      if (isStart(cell.c, cell.r)) {
        dragMode = 'start';
      } else if (isEnd(cell.c, cell.r)) {
        dragMode = 'end';
      } else if (walls[idx(cell.c, cell.r)] === 1) {
        dragMode = 'erase';
        applyDragAt(cell);
      } else {
        dragMode = 'wall';
        applyDragAt(cell);
      }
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

      const pad = 12;
      cellSize = Math.max(8, Math.floor(Math.min((width - pad * 2) / COLS, (height - pad * 2) / ROWS)));
      offsetX = Math.floor((width - COLS * cellSize) / 2);
      offsetY = Math.floor((height - ROWS * cellSize) / 2);
      draw();
    }

    function init() {
      wrap = document.getElementById('path-canvas-wrap');
      canvas = document.getElementById('path-canvas');
      if (!wrap || !canvas) return;
      ctx = canvas.getContext('2d');

      document.querySelectorAll('.path-algo-btn[data-palgo]').forEach(btn => {
        btn.addEventListener('click', () => {
          setAlgo(btn.dataset.palgo);
        });
      });

      const hSel = document.getElementById('path-heuristic-select');
      if (hSel) {
        hSel.addEventListener('change', e => {
          setHeuristic(e.target.value);
        });
      }

      const speedSlider = document.getElementById('path-speed-slider');
      const speedVal = document.getElementById('path-speed-val');
      if (speedSlider) {
        speed = Math.max(1, Math.min(100, Number(speedSlider.value) || 65));
        if (speedVal) speedVal.textContent = String(speed);
        speedSlider.addEventListener('input', e => {
          speed = Math.max(1, Math.min(100, Number(e.target.value) || 1));
          if (speedVal) speedVal.textContent = String(speed);
        });
      }

      canvas.addEventListener('mousedown', e => {
        if (e.button !== 0) return;
        handlePointerDown(e.clientX, e.clientY);
      });

      window.addEventListener('mousemove', e => {
        if (!dragMode) return;
        applyDragAt(clientToCell(e.clientX, e.clientY));
      });

      window.addEventListener('mouseup', () => {
        dragMode = null;
      });

      canvas.addEventListener('touchstart', e => {
        if (e.touches.length !== 1) return;
        e.preventDefault();
        handlePointerDown(e.touches[0].clientX, e.touches[0].clientY);
      }, { passive: false });

      canvas.addEventListener('touchmove', e => {
        if (!dragMode || e.touches.length !== 1) return;
        e.preventDefault();
        applyDragAt(clientToCell(e.touches[0].clientX, e.touches[0].clientY));
      }, { passive: false });

      canvas.addEventListener('touchend', () => {
        dragMode = null;
      });

      setAlgo('astar');
      setHeuristic('manhattan');
      updateStats(0, '-', 0, '左键绘制障碍或拖动起终点，点击“开始寻路”');
    }

    function onShow() {
      resize();
    }

    function cleanup() {
      stop();
      dragMode = null;
    }

    return {
      init,
      onShow,
      cleanup,
      resize,
      setAlgo,
      setHeuristic,
      run,
      stop,
      generateMaze,
      clearPath,
      clearAll
    };
  })();

  global.PathfindingLab = PathfindingLab;
  Lab.register('pathfinding', {
    init: PathfindingLab.init,
    mount: PathfindingLab.onShow,
    unmount: PathfindingLab.cleanup,
    onThemeChange: () => PathfindingLab.resize(),
    resize: PathfindingLab.resize
  });
})(window);
