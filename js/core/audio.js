/* =========================================================
   js/core/audio.js - 全局音频播放引擎、Web Audio 分析器、IndexedDB 歌单与迷你控制条
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

const MusicLab = (() => {
  let visMode = 'bars';
  let audioCtx = null;
  let analyser = null;
  let liveStream = null;
  let liveSource = null;
  let liveAnalyser = null;
  let liveFreqData = null;
  let liveMode = null; // null | 'system' | 'mic'
  let masterGain = null;
  let audioEl = null;
  let mediaSource = null;
  let objectUrl = null;
  let isDemoMode = false;
  let demoPlaying = false;
  let demoTimer = null;
  let demoOscs = [];
  let isLoop = false;

  let playlist = [];
  let currentTrackId = null;
  let db = null;
  let dbAvailable = false;
  const DB_NAME = 'InteractiveLabMusicDB';
  const STORE_NAME = 'tracks';
  const LAST_TRACK_KEY = 'interactive-lab-last-track';

  let canvas, ctx, dropzone;
  let width = 0, height = 0, dpr = 1;
  let rafId = null;
  let freqData = null;
  let idlePhase = 0;

  function openDatabase() {
    return new Promise(resolve => {
      if (!('indexedDB' in window)) { resolve(false); return; }
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = e => {
          const database = e.target.result;
          if (!database.objectStoreNames.contains(STORE_NAME)) {
            database.createObjectStore(STORE_NAME, { keyPath: 'id' });
          }
        };
        req.onsuccess = e => { db = e.target.result; dbAvailable = true; resolve(true); };
        req.onerror = () => resolve(false);
      } catch (_) { resolve(false); }
    });
  }

  function dbGetAll() {
    return new Promise(resolve => {
      if (!dbAvailable || !db) { resolve([]); return; }
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      } catch (_) { resolve([]); }
    });
  }

  function dbPut(record) {
    return new Promise(resolve => {
      if (!dbAvailable || !db) { resolve(false); return; }
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(record);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) { resolve(false); }
    });
  }

  function dbDelete(id) {
    return new Promise(resolve => {
      if (!dbAvailable || !db) { resolve(false); return; }
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) { resolve(false); }
    });
  }

  function dbClear() {
    return new Promise(resolve => {
      if (!dbAvailable || !db) { resolve(false); return; }
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) { resolve(false); }
    });
  }

  function saveLastTrackId(id) {
    try {
      if (id) localStorage.setItem(LAST_TRACK_KEY, id);
      else localStorage.removeItem(LAST_TRACK_KEY);
    } catch (_) {}
  }

  function getLastTrackId() {
    try { return localStorage.getItem(LAST_TRACK_KEY); } catch (_) { return null; }
  }

  function formatSize(bytes) {
    if (!bytes) return '0 KB';
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.round(bytes / 1024)} KB`;
  }

  function updateStorageBadge() {
    const badge = document.getElementById('music-storage-badge');
    const notice = document.getElementById('music-storage-notice');
    if (dbAvailable) {
      badge.textContent = 'IndexedDB 本地持久化';
      badge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-300';
      notice.classList.add('hidden');
    } else {
      badge.textContent = '仅当前会话（受限模式）';
      badge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-300';
      notice.classList.remove('hidden');
    }
  }

  function syncMiniPlayer() {
    const panel = document.getElementById('global-mini-player');
    const titleEl = document.getElementById('mini-player-title');
    const statusEl = document.getElementById('mini-player-status');
    const dotEl = document.getElementById('mini-player-dot');
    const iconPlay = document.getElementById('mini-icon-play');
    const iconPause = document.getElementById('mini-icon-pause');
    if (!panel) return;

    const hasTrack = isDemoMode || (currentTrackId !== null && playlist.some(t => t.id === currentTrackId));
    if (!hasTrack) {
      panel.classList.add('hidden');
      return;
    }
    panel.classList.remove('hidden');

    const isPlayingNow = isDemoMode ? demoPlaying : Boolean(audioEl && !audioEl.paused);
    const curTrack = playlist.find(t => t.id === currentTrackId);
    titleEl.textContent = isDemoMode ? '内置氛围和弦 · Ambient' : (curTrack ? curTrack.name : '本地音频');
    statusEl.textContent = isPlayingNow ? '正在后台播放' : '已暂停';
    dotEl.className = isPlayingNow
      ? 'w-2 h-2 rounded-full bg-fuchsia-500 animate-pulse shrink-0'
      : 'w-2 h-2 rounded-full bg-slate-400 shrink-0';

    iconPlay.classList.toggle('hidden', isPlayingNow);
    iconPause.classList.toggle('hidden', !isPlayingNow);
  }

  function renderPlaylist() {
    const listEl = document.getElementById('music-playlist-list');
    const countEl = document.getElementById('music-playlist-count');
    countEl.textContent = `${playlist.length} 首`;

    if (playlist.length === 0) {
      listEl.innerHTML = `<div class="py-6 text-center text-xs text-slate-400 dark:text-slate-500">歌单还是空的，拖入或点击上传多首 MP3 / WAV 音频即可自动保存到本地歌单。</div>`;
      return;
    }

    listEl.innerHTML = '';
    playlist.forEach((track, idx) => {
      const isCurrent = !isDemoMode && track.id === currentTrackId;
      const row = document.createElement('div');
      row.className = `group flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl border transition cursor-pointer ${
        isCurrent
          ? 'bg-fuchsia-50/90 dark:bg-fuchsia-500/15 border-fuchsia-300/80 dark:border-fuchsia-500/40'
          : 'bg-slate-50/80 dark:bg-slate-800/45 border-slate-200/60 dark:border-slate-800 hover:bg-slate-100/90 dark:hover:bg-slate-800/80'
      }`;

      row.innerHTML = `
        <div class="flex items-center gap-3 min-w-0 flex-1">
          <span class="w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-mono font-bold shrink-0 ${
            isCurrent
              ? 'bg-fuchsia-500 text-white'
              : 'bg-slate-200/80 dark:bg-slate-700 text-slate-500 dark:text-slate-300'
          }">${idx + 1}</span>
          <div class="min-w-0 flex-1">
            <div class="text-xs sm:text-sm font-semibold truncate ${isCurrent ? 'text-fuchsia-700 dark:text-fuchsia-200' : 'text-slate-700 dark:text-slate-200'}"></div>
            <div class="text-[11px] font-mono text-slate-400">${formatSize(track.size)} ${isCurrent ? '· 当前曲目' : ''}</div>
          </div>
        </div>
        <button type="button" title="从歌单删除" class="btn-press shrink-0 px-2.5 py-1 rounded-xl text-[11px] font-semibold text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition">
          删除
        </button>
      `;

      row.querySelector('.truncate').textContent = track.name;
      row.addEventListener('click', () => selectTrack(track.id, true));
      row.querySelector('button').addEventListener('click', e => {
        e.stopPropagation();
        deleteTrack(track.id);
      });
      listEl.appendChild(row);
    });
  }

  function ensureAudioContext() {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioContextClass();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;
      masterGain = audioCtx.createGain();
      masterGain.gain.value = parseFloat(document.getElementById('music-volume').value || '0.75');
      analyser.connect(masterGain);
      masterGain.connect(audioCtx.destination);
      freqData = new Uint8Array(analyser.frequencyBinCount);
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
  }

  function ensureAudioElement() {
    if (!audioEl) {
      audioEl = new Audio();
      audioEl.crossOrigin = 'anonymous';
      audioEl.loop = isLoop;
      audioEl.addEventListener('timeupdate', () => {
        if (!audioEl.duration) return;
        const pct = (audioEl.currentTime / audioEl.duration) * 100;
        document.getElementById('music-progress').value = pct;
        document.getElementById('music-time-cur').textContent = fmtTime(audioEl.currentTime);
        document.getElementById('music-time-dur').textContent = fmtTime(audioEl.duration);
      });
      audioEl.addEventListener('loadedmetadata', () => {
        if (audioEl.duration) {
          document.getElementById('music-time-dur').textContent = fmtTime(audioEl.duration);
        }
      });
      audioEl.addEventListener('ended', () => {
        if (isLoop) return;
        const idx = playlist.findIndex(t => t.id === currentTrackId);
        if (playlist.length > 1 && idx !== -1) {
          const nextTrackItem = playlist[(idx + 1) % playlist.length];
          selectTrack(nextTrackItem.id, true);
        } else {
          document.getElementById('music-play-label').textContent = '播放';
          syncMiniPlayer();
        }
      });
    }
    if (audioCtx && !mediaSource) {
      mediaSource = audioCtx.createMediaElementSource(audioEl);
      mediaSource.connect(analyser);
    }
  }

  function stopDemoNodes() {
    if (demoTimer) { clearInterval(demoTimer); demoTimer = null; }
    demoOscs.forEach(o => { try { o.stop(); o.disconnect(); } catch (_) {} });
    demoOscs = [];
    demoPlaying = false;
  }

  function playChordStep(freqs) {
    if (!audioCtx || !demoPlaying) return;
    const now = audioCtx.currentTime;
    freqs.forEach((f, idx) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.11 / freqs.length, now + 0.5);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);

      osc.connect(gain);
      gain.connect(analyser);
      osc.start(now);
      osc.stop(now + 3.3);
      demoOscs.push(osc);
    });
    if (demoOscs.length > 24) demoOscs = demoOscs.slice(-16);
  }

  function stopLiveCapture(silent = false) {
    if (liveSource) {
      try { liveSource.disconnect(); } catch (_) {}
      liveSource = null;
    }
    if (liveStream) {
      liveStream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
      liveStream = null;
    }
    const wasLive = Boolean(liveMode);
    liveMode = null;
    const stopBtn = document.getElementById('music-stop-live-btn');
    if (stopBtn) stopBtn.classList.add('hidden');
    if (wasLive && !silent) {
      document.getElementById('music-track-title').textContent = '已停止实时音频捕获';
      document.getElementById('music-play-label').textContent = '播放';
      document.getElementById('music-time-cur').textContent = '00:00';
      document.getElementById('music-time-dur').textContent = '00:00';
      showToast('已停止实时音频捕获', 'info');
    }
  }

  async function startLiveCapture(mode) {
    if (!navigator.mediaDevices) {
      showToast('当前环境不支持媒体捕获（请使用 localhost 或 HTTPS 打开）', 'warn');
      return;
    }
    ensureAudioContext();
    if (audioEl) audioEl.pause();
    stopDemoNodes();
    isDemoMode = false;
    stopLiveCapture(true);

    try {
      let stream;
      if (mode === 'system') {
        if (!navigator.mediaDevices.getDisplayMedia) {
          showToast('当前浏览器不支持系统/标签页音频捕获，请尝试 Chrome / Edge 桌面端或使用麦克风律动', 'warn');
          return;
        }
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false
          }
        });
        const audioTracks = stream.getAudioTracks();
        // 仅保留音频轨，立即释放视频轨以节省性能
        stream.getVideoTracks().forEach(t => { try { t.stop(); } catch (_) {} });
        if (!audioTracks.length) {
          stream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
          showToast('未检测到音频轨！请在系统弹窗中勾选「同时共享系统音频 / 共享标签页音频」', 'warn');
          return;
        }
        audioTracks[0].addEventListener('ended', () => stopLiveCapture(false));
      } else {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false
          }
        });
      }

      liveStream = stream;
      liveMode = mode;
      if (!liveAnalyser) {
        liveAnalyser = audioCtx.createAnalyser();
        liveAnalyser.fftSize = 256;
        liveAnalyser.smoothingTimeConstant = 0.8;
        liveFreqData = new Uint8Array(liveAnalyser.frequencyBinCount);
      }
      // 独立接入 liveAnalyser，不接 audioCtx.destination，杜绝回声啸叫
      liveSource = audioCtx.createMediaStreamSource(stream);
      liveSource.connect(liveAnalyser);

      document.getElementById('music-empty-overlay').classList.add('opacity-0', 'pointer-events-none');
      document.getElementById('music-track-title').textContent = mode === 'system'
        ? '实时捕获 · 系统 / 外部播放器音频（无回声频谱联动）'
        : '实时捕获 · 麦克风环境声波律动';
      document.getElementById('music-play-label').textContent = '停止捕获';
      document.getElementById('music-time-cur').textContent = 'LIVE';
      document.getElementById('music-time-dur').textContent = '∞';
      const stopBtn = document.getElementById('music-stop-live-btn');
      if (stopBtn) stopBtn.classList.remove('hidden');
      renderPlaylist();
      syncMiniPlayer();
      showToast(mode === 'system' ? '已开启系统音频频谱联动！现在打开酷狗播放即可跟着跳动' : '已开启麦克风声波律动！', 'success');
    } catch (err) {
      if (err && err.name === 'NotAllowedError') {
        showToast('已取消音频捕获授权', 'info');
      } else {
        showToast(`音频捕获启动失败：${err?.message || '请检查浏览器权限'}`, 'warn');
      }
    }
  }

  function startAmbientDemo() {
    ensureAudioContext();
    stopLiveCapture(true);
    if (audioEl) audioEl.pause();
    stopDemoNodes();

    isDemoMode = true;
    demoPlaying = true;
    document.getElementById('music-empty-overlay').classList.add('opacity-0', 'pointer-events-none');
    document.getElementById('music-track-title').textContent = '内置氛围和弦 · Warm Ambient Pad (Web Audio)';
    document.getElementById('music-play-label').textContent = '暂停';
    document.getElementById('music-time-cur').textContent = 'LIVE';
    document.getElementById('music-time-dur').textContent = '∞';
    renderPlaylist();
    syncMiniPlayer();

    const chords = [
      [261.63, 329.63, 392.00, 493.88],
      [220.00, 261.63, 329.63, 392.00],
      [174.61, 220.00, 261.63, 329.63],
      [196.00, 246.94, 293.66, 392.00]
    ];
    let step = 0;
    playChordStep(chords[0]);
    demoTimer = setInterval(() => {
      step = (step + 1) % chords.length;
      playChordStep(chords[step]);
    }, 2800);
  }

  function selectTrack(id, autoPlay = true) {
    const track = playlist.find(t => t.id === id);
    if (!track) return;

    stopDemoNodes();
    stopLiveCapture(true);
    isDemoMode = false;
    currentTrackId = track.id;
    saveLastTrackId(track.id);

    if (autoPlay) ensureAudioContext();
    ensureAudioElement();

    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(track.blob);
    audioEl.src = objectUrl;
    document.getElementById('music-empty-overlay').classList.add('opacity-0', 'pointer-events-none');
    document.getElementById('music-track-title').textContent = track.name;
    document.getElementById('music-progress').value = 0;
    document.getElementById('music-time-cur').textContent = '00:00';
    renderPlaylist();

    if (autoPlay) {
      audioEl.play().then(() => {
        document.getElementById('music-play-label').textContent = '暂停';
        syncMiniPlayer();
      }).catch(() => {
        document.getElementById('music-play-label').textContent = '播放';
        syncMiniPlayer();
        showToast('音频已就绪，请点击「播放」按钮开始', 'info');
      });
    } else {
      document.getElementById('music-play-label').textContent = '播放';
      syncMiniPlayer();
    }
  }

  function prevTrack() {
    if (playlist.length === 0) {
      showToast('歌单暂无本地曲目，可先上传音频', 'info');
      return;
    }
    const idx = playlist.findIndex(t => t.id === currentTrackId);
    const prevIdx = idx <= 0 ? playlist.length - 1 : idx - 1;
    selectTrack(playlist[prevIdx].id, true);
  }

  function nextTrack() {
    if (playlist.length === 0) {
      showToast('歌单暂无本地曲目，可先上传音频', 'info');
      return;
    }
    const idx = playlist.findIndex(t => t.id === currentTrackId);
    const nextIdx = (idx + 1) % playlist.length;
    selectTrack(playlist[nextIdx].id, true);
  }

  async function addFiles(fileList) {
    const validFiles = Array.from(fileList || []).filter(f => f && (f.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac)$/i.test(f.name)));
    if (validFiles.length === 0) {
      showToast('请上传有效的 MP3 / WAV 音频文件', 'warn');
      return;
    }

    let firstAddedId = null;
    let persistFailed = false;

    for (const file of validFiles) {
      const record = {
        id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        name: file.name,
        size: file.size,
        type: file.type || 'audio/mpeg',
        blob: file,
        createdAt: Date.now()
      };
      playlist.push(record);
      if (!firstAddedId) firstAddedId = record.id;
      if (dbAvailable) {
        const ok = await dbPut(record);
        if (!ok) persistFailed = true;
      }
    }

    if (persistFailed) {
      dbAvailable = false;
      updateStorageBadge();
    }

    renderPlaylist();
    if (firstAddedId) selectTrack(firstAddedId, true);
    showToast(
      dbAvailable
        ? `已添加 ${validFiles.length} 首音频并保存至本地歌单`
        : `已添加 ${validFiles.length} 首音频（仅当前会话有效）`,
      'success'
    );
  }

  async function deleteTrack(id) {
    const idx = playlist.findIndex(t => t.id === id);
    if (idx === -1) return;
    playlist.splice(idx, 1);
    await dbDelete(id);

    if (currentTrackId === id) {
      if (audioEl) { audioEl.pause(); audioEl.removeAttribute('src'); }
      if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
      currentTrackId = null;
      saveLastTrackId(null);

      if (playlist.length > 0) {
        const next = playlist[Math.min(idx, playlist.length - 1)];
        selectTrack(next.id, false);
      } else {
        document.getElementById('music-track-title').textContent = '尚未选择音频';
        document.getElementById('music-play-label').textContent = '播放';
        document.getElementById('music-progress').value = 0;
        document.getElementById('music-time-cur').textContent = '00:00';
        document.getElementById('music-time-dur').textContent = '00:00';
        document.getElementById('music-empty-overlay').classList.remove('opacity-0', 'pointer-events-none');
      }
    }
    renderPlaylist();
    syncMiniPlayer();
  }

  async function clearPlaylist() {
    if (playlist.length === 0) return;
    playlist = [];
    await dbClear();
    if (audioEl) { audioEl.pause(); audioEl.removeAttribute('src'); }
    if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
    currentTrackId = null;
    saveLastTrackId(null);
    document.getElementById('music-track-title').textContent = '尚未选择音频';
    document.getElementById('music-play-label').textContent = '播放';
    document.getElementById('music-progress').value = 0;
    document.getElementById('music-time-cur').textContent = '00:00';
    document.getElementById('music-time-dur').textContent = '00:00';
    if (!demoPlaying) {
      document.getElementById('music-empty-overlay').classList.remove('opacity-0', 'pointer-events-none');
    }
    renderPlaylist();
    syncMiniPlayer();
    showToast('已清空本地歌单', 'info');
  }

  function fmtTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function togglePlay() {
    if (liveMode) {
      stopLiveCapture(false);
      return;
    }
    if (isDemoMode) {
      if (demoPlaying) {
        stopDemoNodes();
        document.getElementById('music-play-label').textContent = '播放';
        syncMiniPlayer();
      } else {
        startAmbientDemo();
      }
      return;
    }
    if (!currentTrackId && playlist.length > 0) {
      selectTrack(playlist[0].id, true);
      return;
    }
    if (!audioEl || !audioEl.src) {
      startAmbientDemo();
      return;
    }
    ensureAudioContext();
    ensureAudioElement();
    if (audioEl.paused) {
      audioEl.play().then(() => {
        document.getElementById('music-play-label').textContent = '暂停';
        syncMiniPlayer();
      }).catch(() => {});
    } else {
      audioEl.pause();
      document.getElementById('music-play-label').textContent = '播放';
      syncMiniPlayer();
    }
  }

  function toggleLoop() {
    isLoop = !isLoop;
    if (audioEl) audioEl.loop = isLoop;
    const btn = document.getElementById('music-loop-btn');
    btn.textContent = `单曲循环：${isLoop ? '开' : '关'}`;
    btn.className = isLoop
      ? 'btn-press px-3.5 py-2.5 rounded-2xl text-xs font-semibold border border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-300 transition'
      : 'btn-press px-3.5 py-2.5 rounded-2xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 transition';
  }

  function setVisMode(mode) {
    visMode = mode;
    document.querySelectorAll('.music-vis-btn').forEach(btn => {
      const active = btn.dataset.mvis === mode;
      btn.className = active
        ? 'music-vis-btn px-3.5 py-1.5 rounded-xl text-sm font-semibold bg-white dark:bg-slate-700 text-fuchsia-600 dark:text-fuchsia-300 shadow-sm transition-all'
        : 'music-vis-btn px-3.5 py-1.5 rounded-xl text-sm font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-all';
    });
  }

  function resize() {
    if (!dropzone || !canvas) return;
    const rect = dropzone.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawLoop() {
    rafId = requestAnimationFrame(drawLoop);
    if (!ctx || width === 0) return;
    idlePhase += 0.025;

    ctx.fillStyle = '#070a14';
    ctx.fillRect(0, 0, width, height);

    const bars = 64;
    const vals = new Float32Array(bars);
    const active = (audioEl && !audioEl.paused) || demoPlaying || Boolean(liveMode);

    if (liveMode && liveAnalyser && liveFreqData) {
      liveAnalyser.getByteFrequencyData(liveFreqData);
      for (let i = 0; i < bars; i++) vals[i] = liveFreqData[i] / 255;
    } else if (analyser && freqData && active) {
      analyser.getByteFrequencyData(freqData);
      for (let i = 0; i < bars; i++) vals[i] = freqData[i] / 255;
    } else {
      for (let i = 0; i < bars; i++) {
        vals[i] = 0.08 + 0.06 * Math.sin(idlePhase + i * 0.25);
      }
    }

    if (visMode === 'bars') {
      const pad = 28;
      const totalW = width - pad * 2;
      const barW = totalW / bars;
      const grad = ctx.createLinearGradient(0, height, 0, 40);
      grad.addColorStop(0, '#6366f1');
      grad.addColorStop(0.5, '#d946ef');
      grad.addColorStop(1, '#38bdf8');
      ctx.fillStyle = grad;

      for (let i = 0; i < bars; i++) {
        const h = Math.max(6, vals[i] * (height * 0.78));
        const x = pad + i * barW + 2;
        const y = height - 24 - h;
        ctx.beginPath();
        ctx.roundRect(x, y, Math.max(3, barW - 4), h, [4, 4, 0, 0]);
        ctx.fill();
      }
    } else {
      const cx = width / 2;
      const cy = height / 2;
      const baseR = Math.min(width, height) * 0.24;

      ctx.save();
      ctx.shadowColor = 'rgba(217, 70, 239, 0.55)';
      ctx.shadowBlur = 18;
      for (let i = 0; i < bars; i++) {
        const angle = (i / bars) * Math.PI * 2 - Math.PI / 2;
        const amp = vals[i] * Math.min(width, height) * 0.22;
        const r1 = baseR;
        const r2 = baseR + Math.max(6, amp);
        const hue = (260 + (i / bars) * 110) % 360;
        ctx.strokeStyle = `hsl(${hue}, 90%, 66%)`;
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
        ctx.lineTo(cx + Math.cos(angle) * r2, cy + Math.sin(angle) * r2);
        ctx.stroke();
      }
      ctx.restore();

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR - 6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  async function restoreFromDB() {
    await openDatabase();
    updateStorageBadge();
    if (!dbAvailable) {
      renderPlaylist();
      return;
    }
    const saved = await dbGetAll();
    saved.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    playlist = saved;
    renderPlaylist();

    if (playlist.length > 0) {
      const lastId = getLastTrackId();
      const target = playlist.find(t => t.id === lastId) || playlist[0];
      selectTrack(target.id, false);
    }
  }

  function init() {
    canvas = document.getElementById('music-canvas');
    dropzone = document.getElementById('music-dropzone');
    ctx = canvas.getContext('2d');

    document.getElementById('music-file-input').addEventListener('change', e => {
      if (e.target.files && e.target.files.length > 0) {
        addFiles(e.target.files);
        e.target.value = '';
      }
    });

    dropzone.addEventListener('dragover', e => {
      e.preventDefault();
      dropzone.classList.add('ring-2', 'ring-fuchsia-500');
    });
    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('ring-2', 'ring-fuchsia-500');
    });
    dropzone.addEventListener('drop', e => {
      e.preventDefault();
      dropzone.classList.remove('ring-2', 'ring-fuchsia-500');
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        addFiles(e.dataTransfer.files);
      }
    });

    document.getElementById('music-progress').addEventListener('input', e => {
      if (audioEl && audioEl.duration) {
        audioEl.currentTime = (parseFloat(e.target.value) / 100) * audioEl.duration;
      }
    });

    document.getElementById('music-volume').addEventListener('input', e => {
      if (masterGain) masterGain.gain.value = parseFloat(e.target.value);
    });

    setVisMode('bars');
    restoreFromDB();
  }

  function onShow() {
    resize();
    syncMiniPlayer();
    if (!rafId) drawLoop();
  }

  function pauseVisualizer() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
  }

  return { init, onShow, resize, pauseVisualizer, setVisMode, togglePlay, toggleLoop, startAmbientDemo, startLiveCapture, stopLiveCapture, clearPlaylist, prevTrack, nextTrack };
})();


  Lab.audio = MusicLab;
  global.MusicLab = MusicLab;
})(window);
