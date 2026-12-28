/* =========================================================
   js/modules/aichat.js - 展区四 · AI 灵感对话（多 Key / 多模态）
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

const AiChatLab = (() => {
  const SETTINGS_KEY = 'interactive-lab-ai-settings';
  const KEYS_KEY = 'interactive-lab-ai-keys';
  const SESSIONS_KEY = 'interactive-lab-ai-sessions';
  const DEFAULT_BASE_URLS = {
    gemini: 'https://generativelanguage.googleapis.com/v1beta',
    openai: 'https://api.openai.com/v1'
  };
  const SYSTEM_PRESETS = {
    study: '你是一位聪明、耐心且表达清晰的学习搭档，擅长用直观的比喻、分步骤讲解和清晰的 Markdown/LaTeX 公式帮助我理解数学、算法与嵌入式硬件知识。回答尽量简洁有重点。',
    tutor: '你是一位严谨、专业的计算机与电子工程技术助教。请先给出准确结论，再给出分步推导、边界条件或可验证的代码/公式示例。不要编造未验证的 API 或参数。',
    blank: ''
  };

  let keys = [];
  let settings = {
    activeKeyId: '',
    activeModelId: '',
    systemPrompt: SYSTEM_PRESETS.study,
    temperature: 0.7
  };
  let editingKeyId = null;
  let editingMsgIdx = null;
  let pendingImages = [];
  const MAX_IMAGES = 4;
  let currentTab = 'keys';
  let sessions = [];
  let activeSessionId = null;
  let isGenerating = false;
  let abortController = null;
  let codeBlockStore = [];

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function renderTex(tex, displayMode) {
    if (window.katex && typeof window.katex.renderToString === 'function') {
      try {
        return window.katex.renderToString(tex, { displayMode, throwOnError: false });
      } catch (_) {}
    }
    return displayMode
      ? `<div class="my-2 p-2 rounded-xl bg-slate-100 dark:bg-slate-800/70 font-mono text-xs overflow-x-auto text-center">${escapeHtml(tex)}</div>`
      : `<code class="ai-inline-code">${escapeHtml(tex)}</code>`;
  }

  function formatInlineMarkdown(text) {
    let out = escapeHtml(text);
    out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    out = out.replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    return out;
  }

  function renderMarkdown(raw) {
    codeBlockStore = [];
    const tokens = [];
    const saveToken = html => {
      const id = `\u0000TOK${tokens.length}\u0000`;
      tokens.push(html);
      return id;
    };

    let text = String(raw || '').replace(/\r\n/g, '\n');

    // 1. 代码块 ```lang\n...\n```
    text = text.replace(/```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
      const cleanCode = code.replace(/\n$/, '');
      const idx = codeBlockStore.length;
      codeBlockStore.push(cleanCode);
      const label = (lang || 'code').toUpperCase();
      return saveToken(
        `<div class="my-2.5 rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 shadow-xs">` +
          `<div class="flex items-center justify-between px-3 py-1.5 bg-slate-900 border-b border-slate-800 text-[10px] font-mono text-slate-400">` +
            `<span>${escapeHtml(label)}</span>` +
            `<button type="button" onclick="AiChatLab.copyCodeBlock(${idx})" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 transition">复制代码</button>` +
          `</div>` +
          `<pre class="p-3 overflow-x-auto text-xs font-mono leading-relaxed text-slate-100"><code>${escapeHtml(cleanCode)}</code></pre>` +
        `</div>`
      );
    });

    // 2. 行内代码 `...`
    text = text.replace(/`([^`\n]+)`/g, (_, code) => saveToken(`<code class="ai-inline-code">${escapeHtml(code)}</code>`));

    // 3. 块级数学公式 $$...$$ / \[...\]
    text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => saveToken(renderTex(tex.trim(), true)));
    text = text.replace(/\\\[([\s\S]+?)\\\]/g, (_, tex) => saveToken(renderTex(tex.trim(), true)));

    // 4. 行内数学公式 $...$ / \(...\)
    text = text.replace(/\\\((.+?)\\\)/g, (_, tex) => saveToken(renderTex(tex.trim(), false)));
    text = text.replace(/(?<!\\)\$([^$\n]+?)(?<!\\)\$/g, (_, tex) => saveToken(renderTex(tex.trim(), false)));

    // 5. 逐行块级解析
    const lines = text.split('\n');
    const out = [];
    let listType = null;
    let inQuote = false;
    let paraBuf = [];

    const flushPara = () => {
      if (paraBuf.length) {
        out.push(`<p>${paraBuf.map(l => formatInlineMarkdown(l)).join('<br>')}</p>`);
        paraBuf = [];
      }
    };
    const closeList = () => {
      if (listType) { out.push(`</${listType}>`); listType = null; }
    };
    const closeQuote = () => {
      if (inQuote) { out.push('</blockquote>'); inQuote = false; }
    };

    for (const line of lines) {
      const trimmed = line.trim();
      if (/^\u0000TOK\d+\u0000$/.test(trimmed)) {
        flushPara(); closeList(); closeQuote();
        out.push(trimmed);
        continue;
      }
      if (!trimmed) {
        flushPara(); closeList(); closeQuote();
        continue;
      }
      const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
      if (hMatch) {
        flushPara(); closeList(); closeQuote();
        const lv = hMatch[1].length;
        out.push(`<h${lv}>${formatInlineMarkdown(hMatch[2])}</h${lv}>`);
        continue;
      }
      if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
        flushPara(); closeList(); closeQuote();
        out.push('<hr>');
        continue;
      }
      const qMatch = line.match(/^>\s?(.*)$/);
      if (qMatch) {
        flushPara(); closeList();
        if (!inQuote) { out.push('<blockquote>'); inQuote = true; }
        out.push(`<p>${formatInlineMarkdown(qMatch[1])}</p>`);
        continue;
      } else {
        closeQuote();
      }
      const ulMatch = line.match(/^[-*+]\s+(.+)$/);
      if (ulMatch) {
        flushPara();
        if (listType !== 'ul') { closeList(); out.push('<ul>'); listType = 'ul'; }
        out.push(`<li>${formatInlineMarkdown(ulMatch[1])}</li>`);
        continue;
      }
      const olMatch = line.match(/^\d+\.\s+(.+)$/);
      if (olMatch) {
        flushPara();
        if (listType !== 'ol') { closeList(); out.push('<ol>'); listType = 'ol'; }
        out.push(`<li>${formatInlineMarkdown(olMatch[1])}</li>`);
        continue;
      }
      closeList();
      paraBuf.push(line);
    }
    flushPara(); closeList(); closeQuote();

    let html = out.join('\n');
    html = html.replace(/\u0000TOK(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] || '');
    return html;
  }

  function copyCodeBlock(idx) {
    const code = codeBlockStore[idx];
    if (code === undefined) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code)
        .then(() => showToast('代码已复制到剪贴板！', 'success'))
        .catch(() => showToast('复制失败，请手动复制', 'warn'));
    } else {
      showToast('当前环境不支持自动复制', 'warn');
    }
  }

  function maskSecret(s) {
    if (!s) return '未填写';
    if (s.length <= 8) return '••••' + s.slice(-2);
    return s.slice(0, 4) + '••••' + s.slice(-4);
  }

  function normalizeBaseUrl(provider, raw) {
    const cleaned = (raw || '').trim().replace(/\/+$/, '');
    return cleaned || DEFAULT_BASE_URLS[provider] || DEFAULT_BASE_URLS.gemini;
  }

  function getEffectiveModels(keyObj) {
    const map = new Map();
    (keyObj.models || []).forEach(m => {
      if (m && m.id) map.set(m.id, { id: m.id, label: m.label || m.id });
    });
    (keyObj.manualModels || []).forEach(id => {
      const clean = String(id || '').trim();
      if (clean && !map.has(clean)) map.set(clean, { id: clean, label: clean });
    });
    return Array.from(map.values());
  }

  function getActiveSelection() {
    let keyObj = keys.find(k => k.id === settings.activeKeyId);
    if (!keyObj && keys.length) keyObj = keys[0];
    if (!keyObj) return { keyObj: null, modelObj: null };
    const list = getEffectiveModels(keyObj);
    let modelObj = list.find(m => m.id === settings.activeModelId);
    if (!modelObj && list.length) modelObj = list[0];
    return { keyObj, modelObj };
  }

  function loadState() {
    try {
      const savedKeys = JSON.parse(localStorage.getItem(KEYS_KEY) || '[]');
      if (Array.isArray(savedKeys)) keys = savedKeys;
    } catch (_) {}

    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
      if (s && typeof s === 'object') {
        settings = {
          activeKeyId: typeof s.activeKeyId === 'string' ? s.activeKeyId : '',
          activeModelId: typeof s.activeModelId === 'string' ? s.activeModelId : '',
          systemPrompt: typeof s.systemPrompt === 'string' ? s.systemPrompt : SYSTEM_PRESETS.study,
          temperature: typeof s.temperature === 'number' && !isNaN(s.temperature) ? Math.max(0, Math.min(2, s.temperature)) : 0.7
        };
        // 自动迁移 v2.3 单 Key 配置
        if (typeof s.apiKey === 'string' && s.apiKey.trim() && keys.length === 0) {
          const migratedId = 'k_' + Date.now();
          const migratedModel = (typeof s.model === 'string' && s.model.trim()) ? s.model.trim() : 'gemini-2.5-flash';
          keys.push({
            id: migratedId,
            name: '默认 Gemini Key',
            provider: 'gemini',
            baseUrl: DEFAULT_BASE_URLS.gemini,
            apiKey: s.apiKey.trim(),
            models: [{ id: migratedModel, label: migratedModel }],
            manualModels: [migratedModel]
          });
          settings.activeKeyId = migratedId;
          settings.activeModelId = migratedModel;
          saveKeys();
          saveSettings();
        }
      }
    } catch (_) {}

    try {
      const arr = JSON.parse(localStorage.getItem(SESSIONS_KEY) || '[]');
      if (Array.isArray(arr)) sessions = arr;
    } catch (_) {}
    if (sessions.length === 0) createSessionObject(true);
    else activeSessionId = sessions[0].id;
  }

  function saveKeys() {
    try { localStorage.setItem(KEYS_KEY, JSON.stringify(keys)); } catch (_) {}
  }

  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (_) {}
    updateHeaderStatus();
  }

  function saveSessions() {
    try {
      localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
    } catch (err) {
      showToast('本地存储空间接近上限，建议清理旧的含图会话', 'warn');
    }
  }

  function compressImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.onload = ev => {
        const img = new Image();
        img.onerror = () => reject(new Error('图片格式不支持'));
        img.onload = () => {
          const maxSide = 1280;
          let w = img.width, h = img.height;
          if (w > maxSide || h > maxSide) {
            const ratio = Math.min(maxSide / w, maxSide / h);
            w = Math.round(w * ratio);
            h = Math.round(h * ratio);
          }
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          const mimeType = file.type === 'image/png' && w * h < 400000 ? 'image/png' : 'image/jpeg';
          const dataUrl = c.toDataURL(mimeType, 0.85);
          const base64 = dataUrl.split(',')[1] || '';
          resolve({ mimeType, data: base64, dataUrl, name: file.name || 'image' });
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function addImageFiles(fileList) {
    const files = Array.from(fileList || []).filter(f => f && f.type && f.type.startsWith('image/'));
    if (!files.length) return;
    for (const f of files) {
      if (pendingImages.length >= MAX_IMAGES) {
        showToast(`单条消息最多附带 ${MAX_IMAGES} 张图片`, 'warn');
        break;
      }
      try {
        const item = await compressImageFile(f);
        pendingImages.push(item);
      } catch (e) {
        showToast(e.message || '图片处理失败', 'warn');
      }
    }
    renderPendingImages();
  }

  function removePendingImage(idx) {
    pendingImages.splice(idx, 1);
    renderPendingImages();
  }

  function renderPendingImages() {
    const bar = document.getElementById('ai-pending-images');
    if (!bar) return;
    if (!pendingImages.length) {
      bar.classList.add('hidden');
      bar.classList.remove('flex');
      bar.innerHTML = '';
      return;
    }
    bar.classList.remove('hidden');
    bar.classList.add('flex');
    bar.innerHTML = '';
    pendingImages.forEach((im, idx) => {
      const item = document.createElement('div');
      item.className = 'relative w-16 h-16 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shadow-xs shrink-0';
      item.innerHTML = `<img src="${im.dataUrl}" alt="待发送图片" class="w-full h-full object-cover" />`;
      const del = document.createElement('button');
      del.type = 'button';
      del.title = '移除图片';
      del.className = 'absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-slate-900/75 hover:bg-rose-600 text-white text-xs flex items-center justify-center leading-none';
      del.textContent = '×';
      del.addEventListener('click', () => removePendingImage(idx));
      item.appendChild(del);
      bar.appendChild(item);
    });
  }

  function createSessionObject(makeActive = true) {
    const s = {
      id: 's_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      title: '新对话',
      createdAt: Date.now(),
      messages: []
    };
    sessions.unshift(s);
    if (makeActive) activeSessionId = s.id;
    saveSessions();
    return s;
  }

  function getActiveSession() {
    let s = sessions.find(it => it.id === activeSessionId);
    if (!s) s = createSessionObject(true);
    return s;
  }

  function renderChatModelSelector() {
    const sel = document.getElementById('ai-chat-model-select');
    if (!sel) return;
    sel.innerHTML = '';
    let totalOptions = 0;

    keys.forEach(k => {
      const list = getEffectiveModels(k);
      if (!list.length) return;
      const group = document.createElement('optgroup');
      group.label = `${k.name} (${k.provider === 'gemini' ? 'Gemini' : 'OpenAI 兼容'})`;
      list.forEach(m => {
        const opt = document.createElement('option');
        opt.value = `${k.id}::${m.id}`;
        opt.textContent = m.label !== m.id ? `[${k.name}] ${m.label}` : `[${k.name}] ${m.id}`;
        group.appendChild(opt);
        totalOptions++;
      });
      sel.appendChild(group);
    });

    if (totalOptions === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = keys.length ? '请先刷新或补充模型' : '尚未添加 API Key';
      sel.appendChild(opt);
      sel.disabled = true;
      return;
    }

    sel.disabled = false;
    const { keyObj, modelObj } = getActiveSelection();
    if (keyObj && modelObj) {
      settings.activeKeyId = keyObj.id;
      settings.activeModelId = modelObj.id;
      sel.value = `${keyObj.id}::${modelObj.id}`;
    }
  }

  function updateHeaderStatus() {
    renderChatModelSelector();
    const { keyObj, modelObj } = getActiveSelection();
    const badge = document.getElementById('ai-active-model-badge');
    if (badge) {
      badge.textContent = keyObj && modelObj
        ? `${keyObj.name} · ${modelObj.label}`
        : '未配置 Key / 模型';
    }
    const hint = document.getElementById('ai-key-status-hint');
    if (hint) {
      hint.textContent = keys.length
        ? `已管理 ${keys.length} 个本地 Key`
        : '未配置 API Key';
      hint.className = keys.length
        ? 'font-mono text-emerald-600 dark:text-emerald-400'
        : 'font-mono text-amber-600 dark:text-amber-400';
    }
  }

  function renderSessionList() {
    const listEl = document.getElementById('ai-session-list');
    const countEl = document.getElementById('ai-session-count');
    if (countEl) countEl.textContent = String(sessions.length);
    if (!listEl) return;
    listEl.innerHTML = '';
    sessions.forEach(s => {
      const active = s.id === activeSessionId;
      const row = document.createElement('div');
      row.className = active
        ? 'group flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold bg-indigo-500/12 text-indigo-700 dark:text-indigo-200 border border-indigo-400/30 cursor-pointer'
        : 'group flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 border border-transparent cursor-pointer';
      const title = document.createElement('span');
      title.className = 'truncate flex-1';
      title.textContent = s.title || '新对话';
      const del = document.createElement('button');
      del.type = 'button';
      del.title = '删除此会话';
      del.className = 'opacity-60 hover:opacity-100 p-0.5 rounded text-slate-400 hover:text-rose-500 transition shrink-0';
      del.textContent = '×';
      del.addEventListener('click', e => {
        e.stopPropagation();
        deleteSession(s.id);
      });
      row.appendChild(title);
      row.appendChild(del);
      row.addEventListener('click', () => switchSession(s.id));
      listEl.appendChild(row);
    });
  }

  function renderMessages() {
    const box = document.getElementById('ai-messages-container');
    if (!box) return;
    const session = getActiveSession();
    const { keyObj, modelObj } = getActiveSelection();
    if (!session.messages.length) {
      box.innerHTML = `
        <div class="h-full flex flex-col items-center justify-center text-center px-4 py-10 space-y-3">
          <div class="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500/15 to-fuchsia-500/15 flex items-center justify-center text-indigo-600 dark:text-indigo-300">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z"/></svg>
          </div>
          <div class="space-y-1 max-w-md">
            <h3 class="text-base font-bold text-slate-800 dark:text-slate-100">开始一场新的灵感对话</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              ${keyObj && modelObj
                ? `当前已选：${escapeHtml(keyObj.name)} · ${escapeHtml(modelObj.label)}，随时可在上方下拉框切换任意 Key 下的模型。`
                : '首次使用请先点击右上角「Key 管理」新增你的 API Key（支持 Gemini 原生与 OpenAI 兼容协议），保存后自动解析可用模型。'}
            </p>
          </div>
          ${!(keyObj && modelObj) ? '<button type="button" onclick="AiChatLab.openSettings(\'keys\')" class="btn-press px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-indigo-500 to-sky-500 shadow-sm">打开 Key 管理</button>' : ''}
        </div>`;
      return;
    }

    box.innerHTML = '';
    session.messages.forEach((msg, idx) => {
      const isUser = msg.role === 'user';
      const wrap = document.createElement('div');
      wrap.className = isUser ? 'flex flex-col items-end gap-1 group' : 'flex flex-col items-start gap-1 group';

      if (!isUser && msg.modelTag) {
        const tag = document.createElement('span');
        tag.className = 'text-[10px] font-mono text-slate-400 dark:text-slate-500 pl-1';
        tag.textContent = msg.modelTag;
        wrap.appendChild(tag);
      }

      if (isUser && editingMsgIdx === idx) {
        const editBox = document.createElement('div');
        editBox.className = 'ai-edit-box w-full max-w-[90%] sm:max-w-[78%] p-3 rounded-2xl bg-white dark:bg-slate-900 border-2 border-indigo-400 dark:border-indigo-500 shadow-md space-y-2';
        if (Array.isArray(msg.images) && msg.images.length) {
          const imgRow = document.createElement('div');
          imgRow.className = 'flex flex-wrap gap-1.5';
          msg.images.forEach(im => {
            const imgEl = document.createElement('img');
            imgEl.src = im.dataUrl;
            imgEl.className = 'w-14 h-14 rounded-lg object-cover border border-slate-200 dark:border-slate-700';
            imgRow.appendChild(imgEl);
          });
          editBox.appendChild(imgRow);
        }
        const ta = document.createElement('textarea');
        ta.id = 'ai-edit-msg-textarea';
        ta.rows = 3;
        ta.value = msg.text || '';
        ta.className = 'w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 resize-y';
        ta.addEventListener('keydown', e => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); commitEditMessage(idx); }
          else if (e.key === 'Escape') { cancelEditMessage(); }
        });
        editBox.appendChild(ta);

        const btns = document.createElement('div');
        btns.className = 'flex items-center justify-end gap-2';
        btns.innerHTML =
          `<button type="button" onclick="AiChatLab.cancelEditMessage()" class="btn-press px-3 py-1 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">取消</button>` +
          `<button type="button" onclick="AiChatLab.commitEditMessage(${idx})" class="btn-press px-3.5 py-1 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-indigo-500 to-sky-500 shadow-xs">保存并重发</button>`;
        editBox.appendChild(btns);
        wrap.appendChild(editBox);
        box.appendChild(wrap);
        setTimeout(() => ta.focus(), 10);
        return;
      }

      const bubble = document.createElement('div');
      if (isUser) {
        bubble.className = 'ai-bubble-user max-w-[85%] sm:max-w-[75%] px-4 py-2.5 rounded-2xl rounded-tr-md bg-gradient-to-r from-indigo-500 to-sky-500 text-white text-sm leading-relaxed shadow-sm space-y-2';
        if (Array.isArray(msg.images) && msg.images.length) {
          const grid = document.createElement('div');
          grid.className = 'flex flex-wrap gap-2';
          msg.images.forEach(im => {
            const a = document.createElement('a');
            a.href = im.dataUrl;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.title = '点击查看大图';
            const imgEl = document.createElement('img');
            imgEl.src = im.dataUrl;
            imgEl.alt = '上传的图片';
            imgEl.className = 'max-h-40 max-w-[200px] rounded-xl object-cover border border-white/25 hover:opacity-95 transition';
            a.appendChild(imgEl);
            grid.appendChild(a);
          });
          bubble.appendChild(grid);
        }
        if (msg.text) {
          const txtEl = document.createElement('div');
          txtEl.className = 'whitespace-pre-wrap';
          txtEl.textContent = msg.text;
          bubble.appendChild(txtEl);
        }
      } else if (msg.error) {
        bubble.className = 'ai-bubble-model max-w-[92%] sm:max-w-[82%] px-4 py-3 rounded-2xl rounded-tl-md bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-200 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap';
        bubble.textContent = msg.text;
      } else {
        const streamingNow = isGenerating && idx === session.messages.length - 1;
        bubble.className = `ai-bubble-model max-w-[92%] sm:max-w-[82%] px-4 py-3 rounded-2xl rounded-tl-md bg-slate-100/90 dark:bg-slate-800/85 border border-slate-200/70 dark:border-slate-700/60 text-slate-800 dark:text-slate-100 ai-md ${streamingNow ? 'ai-cursor' : ''}`;
        bubble.innerHTML = msg.text ? renderMarkdown(msg.text) : '<span class="text-xs text-slate-400">正在思考...</span>';
      }
      wrap.appendChild(bubble);

      // 消息操作栏（非流式生成时显示）
      if (!isGenerating) {
        const bar = document.createElement('div');
        bar.className = 'ai-msg-actions flex items-center gap-2 px-1 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity';
        if (isUser) {
          bar.innerHTML = `<button type="button" onclick="AiChatLab.startEditMessage(${idx})" class="text-[11px] font-medium text-slate-400 hover:text-indigo-500 transition">编辑重发</button>`;
        } else {
          bar.innerHTML =
            `<button type="button" onclick="AiChatLab.copyMessageText(${idx})" class="text-[11px] font-medium text-slate-400 hover:text-indigo-500 transition">复制</button>` +
            `<button type="button" onclick="AiChatLab.regenerateReply(${idx})" class="text-[11px] font-medium text-slate-400 hover:text-indigo-500 transition">重新生成</button>`;
        }
        wrap.appendChild(bar);
      }

      box.appendChild(wrap);
    });
    box.scrollTop = box.scrollHeight;
  }

  function setGeneratingUI(busy) {
    isGenerating = busy;
    const sendBtn = document.getElementById('ai-send-btn');
    const stopBtn = document.getElementById('ai-stop-btn');
    if (sendBtn) sendBtn.classList.toggle('hidden', busy);
    if (stopBtn) stopBtn.classList.toggle('hidden', !busy);
  }

  function friendlyError(status, detail, modelLabel) {
    if (status === 400) return `请求参数错误或 API Key 格式无效（HTTP 400）。${detail ? '\n详情：' + detail : ''}`;
    if (status === 401 || status === 403) return `API Key 无效或无权限访问该模型（HTTP ${status}）。请检查「Key 管理」中的 Key 与网络环境。`;
    if (status === 404) return `找不到模型「${modelLabel || ''}」（HTTP 404）。请尝试在「Key 管理」中刷新可用模型列表。`;
    if (status === 429) return '已触发频率限制或额度已用尽（HTTP 429）。请稍等一会儿再试，或切换其他 Key 下的模型。';
    if (status) return `API 请求失败（HTTP ${status}）。${detail ? '\n详情：' + detail : ''}`;
    return `网络异常或请求被拦截：${detail || '请检查网络连接或 Base URL CORS 设置后重试。'}`;
  }

  async function fetchModelsForKey(keyObj) {
    const base = normalizeBaseUrl(keyObj.provider, keyObj.baseUrl);
    if (keyObj.provider === 'gemini') {
      const all = [];
      let pageToken = '';
      for (let page = 0; page < 3; page++) {
        const url = `${base}/models?key=${encodeURIComponent(keyObj.apiKey)}&pageSize=100${pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : ''}`;
        const res = await fetch(url);
        if (!res.ok) {
          let msg = `HTTP ${res.status}`;
          try { const j = await res.json(); if (j?.error?.message) msg = j.error.message; } catch (_) {}
          throw new Error(msg);
        }
        const data = await res.json();
        const items = Array.isArray(data.models) ? data.models : [];
        items.forEach(m => {
          const methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
          if (!methods.length || methods.includes('generateContent')) {
            const id = String(m.name || '').replace(/^models\//, '');
            if (id) all.push({ id, label: m.displayName || id });
          }
        });
        if (!data.nextPageToken) break;
        pageToken = data.nextPageToken;
      }
      return all;
    } else {
      const res = await fetch(`${base}/models`, {
        headers: { 'Authorization': `Bearer ${keyObj.apiKey}` }
      });
      if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try { const j = await res.json(); if (j?.error?.message) msg = j.error.message; } catch (_) {}
        throw new Error(msg);
      }
      const data = await res.json();
      const items = Array.isArray(data.data) ? data.data : [];
      return items
        .map(m => ({ id: String(m.id || ''), label: String(m.id || '') }))
        .filter(m => m.id)
        .sort((a, b) => a.id.localeCompare(b.id));
    }
  }

  function buildGeminiParts(m) {
    const parts = [];
    if (Array.isArray(m.images)) {
      m.images.forEach(im => {
        if (im && im.data) parts.push({ inlineData: { mimeType: im.mimeType || 'image/jpeg', data: im.data } });
      });
    }
    if (m.text) parts.push({ text: m.text });
    return parts.length ? parts : [{ text: ' ' }];
  }

  function buildOpenAIContent(m) {
    if (!Array.isArray(m.images) || !m.images.length) return m.text || '';
    const arr = [];
    if (m.text) arr.push({ type: 'text', text: m.text });
    m.images.forEach(im => {
      if (im && im.dataUrl) arr.push({ type: 'image_url', image_url: { url: im.dataUrl } });
    });
    return arr;
  }

  async function requestStreamReply(session, historyMsgs) {
    const { keyObj, modelObj } = getActiveSelection();
    if (!keyObj || !modelObj) {
      session.messages.push({ role: 'model', text: '尚未配置可用的 API Key 或模型哦！请点击右上角「Key 管理」添加 Key（保存后会自动解析可用模型）。', error: true });
      saveSessions();
      renderSessionList();
      renderMessages();
      return;
    }

    const replyMsg = {
      role: 'model',
      text: '',
      modelTag: `${keyObj.name} · ${modelObj.label}`
    };
    session.messages.push(replyMsg);
    saveSessions();
    renderSessionList();
    setGeneratingUI(true);
    renderMessages();

    const base = normalizeBaseUrl(keyObj.provider, keyObj.baseUrl);
    abortController = new AbortController();

    try {
      let res;
      if (keyObj.provider === 'gemini') {
        const contents = historyMsgs.map(m => ({ role: m.role, parts: buildGeminiParts(m) }));
        const body = { contents, generationConfig: { temperature: settings.temperature } };
        if (settings.systemPrompt.trim()) {
          body.systemInstruction = { parts: [{ text: settings.systemPrompt.trim() }] };
        }
        const url = `${base}/models/${encodeURIComponent(modelObj.id)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(keyObj.apiKey)}`;
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: abortController.signal
        });
      } else {
        const messages = [];
        if (settings.systemPrompt.trim()) messages.push({ role: 'system', content: settings.systemPrompt.trim() });
        historyMsgs.forEach(m => messages.push({
          role: m.role === 'model' ? 'assistant' : 'user',
          content: buildOpenAIContent(m)
        }));
        res = await fetch(`${base}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${keyObj.apiKey}`
          },
          body: JSON.stringify({
            model: modelObj.id,
            messages,
            temperature: settings.temperature,
            stream: true
          }),
          signal: abortController.signal
        });
      }

      if (!res.ok) {
        let errDetail = '';
        try {
          const errJson = await res.json();
          errDetail = errJson?.error?.message || '';
        } catch (_) {}
        replyMsg.text = friendlyError(res.status, errDetail, modelObj.id);
        replyMsg.error = true;
        return;
      }

      if (!res.body || !res.body.getReader) {
        replyMsg.text = '当前浏览器不支持流式读取响应，请更换新版 Chrome / Edge / Safari。';
        replyMsg.error = true;
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const payload = trimmed.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const json = JSON.parse(payload);
            let chunk = '';
            if (keyObj.provider === 'gemini') {
              const parts = json?.candidates?.[0]?.content?.parts;
              if (Array.isArray(parts)) chunk = parts.map(p => p.text || '').join('');
            } else {
              const delta = json?.choices?.[0]?.delta;
              if (delta && typeof delta.content === 'string') chunk = delta.content;
            }
            if (chunk) {
              replyMsg.text += chunk;
              renderMessages();
            }
          } catch (_) {}
        }
      }

      if (!replyMsg.text) {
        replyMsg.text = '（模型未返回文本内容，可能触发了安全过滤或当前模型响应为空）';
        replyMsg.error = true;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        if (!replyMsg.text) {
          replyMsg.text = '（已停止生成）';
          replyMsg.error = true;
        }
      } else {
        replyMsg.text = friendlyError(0, err?.message || '无法连接到目标 API', modelObj.id);
        replyMsg.error = true;
      }
    } finally {
      abortController = null;
      setGeneratingUI(false);
      saveSessions();
      renderMessages();
    }
  }

  async function sendMessage() {
    if (isGenerating) return;
    const input = document.getElementById('ai-user-input');
    const text = (input ? input.value : '').trim();
    const imgs = pendingImages.slice();
    if (!text && !imgs.length) return;

    const session = getActiveSession();
    editingMsgIdx = null;
    if (session.title === '新对话') session.title = (text || '[图片对话]').slice(0, 18);

    const userMsg = { role: 'user', text };
    if (imgs.length) userMsg.images = imgs;
    session.messages.push(userMsg);

    input.value = '';
    input.style.height = 'auto';
    pendingImages = [];
    renderPendingImages();

    const historyMsgs = session.messages.filter(m => !m.error && (m.role === 'user' || m.role === 'model') && (m.text || (m.images && m.images.length)));
    await requestStreamReply(session, historyMsgs);
  }

  function startEditMessage(idx) {
    if (isGenerating) return;
    editingMsgIdx = idx;
    renderMessages();
  }

  function cancelEditMessage() {
    editingMsgIdx = null;
    renderMessages();
  }

  async function commitEditMessage(idx) {
    if (isGenerating) return;
    const session = getActiveSession();
    const target = session.messages[idx];
    if (!target || target.role !== 'user') return;
    const ta = document.getElementById('ai-edit-msg-textarea');
    const nextText = (ta ? ta.value : '').trim();
    if (!nextText && !(target.images && target.images.length)) {
      showToast('消息内容不能为空', 'warn');
      return;
    }
    target.text = nextText;
    // 截断该条消息之后的所有旧回复，重新生成
    session.messages = session.messages.slice(0, idx + 1);
    if (idx === 0) session.title = (nextText || '[图片对话]').slice(0, 18);
    editingMsgIdx = null;
    const historyMsgs = session.messages.filter(m => !m.error && (m.role === 'user' || m.role === 'model') && (m.text || (m.images && m.images.length)));
    await requestStreamReply(session, historyMsgs);
  }

  async function regenerateReply(idx) {
    if (isGenerating) return;
    const session = getActiveSession();
    if (idx <= 0 || !session.messages[idx]) return;
    // 找到该回复之前的最近一条用户消息并截断其后的旧回复
    let userIdx = idx - 1;
    while (userIdx >= 0 && session.messages[userIdx].role !== 'user') userIdx--;
    if (userIdx < 0) return;
    session.messages = session.messages.slice(0, userIdx + 1);
    editingMsgIdx = null;
    const historyMsgs = session.messages.filter(m => !m.error && (m.role === 'user' || m.role === 'model') && (m.text || (m.images && m.images.length)));
    await requestStreamReply(session, historyMsgs);
  }

  function copyMessageText(idx) {
    const session = getActiveSession();
    const msg = session.messages[idx];
    if (!msg || !msg.text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(msg.text)
        .then(() => showToast('已复制回复内容！', 'success'))
        .catch(() => showToast('复制失败', 'warn'));
    }
  }

  function stopGeneration() {
    if (abortController) {
      abortController.abort();
      showToast('已停止生成', 'info');
    }
  }

  function newSession() {
    if (isGenerating) stopGeneration();
    createSessionObject(true);
    renderSessionList();
    renderMessages();
    closeHistoryDrawer();
  }

  function switchSession(id) {
    if (isGenerating) stopGeneration();
    activeSessionId = id;
    renderSessionList();
    renderMessages();
    closeHistoryDrawer();
  }

  function deleteSession(id) {
    if (isGenerating && id === activeSessionId) stopGeneration();
    sessions = sessions.filter(s => s.id !== id);
    if (sessions.length === 0) createSessionObject(true);
    else if (activeSessionId === id) activeSessionId = sessions[0].id;
    saveSessions();
    renderSessionList();
    renderMessages();
  }

  function clearCurrentSession() {
    if (isGenerating) stopGeneration();
    const s = getActiveSession();
    s.messages = [];
    s.title = '新对话';
    saveSessions();
    renderSessionList();
    renderMessages();
    showToast('已清空当前对话', 'info');
  }

  function exportMarkdown() {
    const s = getActiveSession();
    if (!s.messages.length) {
      showToast('当前对话为空，没有可导出的内容', 'warn');
      return;
    }
    const { keyObj, modelObj } = getActiveSelection();
    const lines = [
      `# ${s.title || 'AI 灵感对话'}`,
      '',
      `> 当前模型：\`${keyObj && modelObj ? `${keyObj.name} / ${modelObj.id}` : '未知'}\`  `,
      `> 导出时间：${new Date().toLocaleString()}`,
      ''
    ];
    s.messages.forEach(m => {
      lines.push(m.role === 'user' ? '## 我' : `## AI${m.modelTag ? ` (${m.modelTag})` : ''}`);
      lines.push('');
      lines.push(m.text);
      lines.push('');
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(s.title || 'ai-chat').replace(/[\\/:*?"<>|]/g, '_')}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('已导出 Markdown 文件！', 'success');
  }

  function openHistoryDrawer() {
    const panel = document.getElementById('ai-history-panel');
    const backdrop = document.getElementById('ai-history-backdrop');
    if (!panel) return;
    closeMoreMenu();
    panel.classList.add('ai-drawer-open');
    if (backdrop) backdrop.classList.add('ai-drawer-open');
  }

  function closeHistoryDrawer() {
    const panel = document.getElementById('ai-history-panel');
    const backdrop = document.getElementById('ai-history-backdrop');
    if (panel) panel.classList.remove('ai-drawer-open');
    if (backdrop) backdrop.classList.remove('ai-drawer-open');
  }

  function toggleHistoryDrawer() {
    const panel = document.getElementById('ai-history-panel');
    if (!panel) return;
    if (panel.classList.contains('ai-drawer-open')) closeHistoryDrawer();
    else openHistoryDrawer();
  }

  function closeMoreMenu() {
    const menu = document.getElementById('ai-more-menu');
    const btn = document.getElementById('ai-more-btn');
    if (menu) menu.classList.add('hidden');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function toggleMoreMenu(e) {
    if (e) e.stopPropagation();
    const menu = document.getElementById('ai-more-menu');
    const btn = document.getElementById('ai-more-btn');
    if (!menu) return;
    const willOpen = menu.classList.contains('hidden');
    if (willOpen) {
      closeHistoryDrawer();
      menu.classList.remove('hidden');
      if (btn) btn.setAttribute('aria-expanded', 'true');
    } else {
      closeMoreMenu();
    }
  }

  /* ---------- Key 管理与设置弹窗 ---------- */
  function switchSettingsTab(tab) {
    currentTab = tab === 'params' ? 'params' : 'keys';
    document.querySelectorAll('.ai-tab-btn').forEach(btn => {
      const active = btn.dataset.aitab === currentTab;
      btn.className = active
        ? 'ai-tab-btn px-4 py-1.5 rounded-xl text-xs font-semibold transition bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-xs'
        : 'ai-tab-btn px-4 py-1.5 rounded-xl text-xs font-semibold transition text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200';
    });
    const tabKeys = document.getElementById('ai-tab-keys');
    const tabParams = document.getElementById('ai-tab-params');
    if (tabKeys) tabKeys.classList.toggle('hidden', currentTab !== 'keys');
    if (tabParams) tabParams.classList.toggle('hidden', currentTab !== 'params');
  }

  function renderKeysList() {
    const listEl = document.getElementById('ai-keys-list');
    if (!listEl) return;
    if (!keys.length) {
      listEl.innerHTML = '<div class="p-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-400">暂无已保存的 Key，请在下方表单新增一个 API Key。</div>';
      return;
    }
    listEl.innerHTML = '';
    keys.forEach(k => {
      const count = getEffectiveModels(k).length;
      const card = document.createElement('div');
      card.className = 'p-3 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5';
      const info = document.createElement('div');
      info.className = 'min-w-0 space-y-0.5';
      info.innerHTML =
        `<div class="flex items-center gap-2 flex-wrap">` +
          `<span class="text-xs font-bold text-slate-800 dark:text-slate-100">${escapeHtml(k.name)}</span>` +
          `<span class="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold ${k.provider === 'gemini' ? 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-300' : 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'}">${k.provider === 'gemini' ? 'Gemini' : 'OpenAI 兼容'}</span>` +
          `<span class="text-[10px] font-mono text-slate-400">${count} 个可用模型</span>` +
        `</div>` +
        `<div class="text-[11px] font-mono text-slate-400 truncate">${escapeHtml(maskSecret(k.apiKey))} · ${escapeHtml(normalizeBaseUrl(k.provider, k.baseUrl))}</div>`;

      const actions = document.createElement('div');
      actions.className = 'flex items-center gap-1.5 shrink-0';
      actions.innerHTML =
        `<button type="button" data-act="refresh" class="btn-press px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 hover:bg-sky-100">刷新模型</button>` +
        `<button type="button" data-act="edit" class="btn-press px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200">编辑</button>` +
        `<button type="button" data-act="del" class="btn-press px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 hover:bg-rose-100">删除</button>`;

      actions.querySelector('[data-act="refresh"]').addEventListener('click', () => refreshKeyModels(k.id));
      actions.querySelector('[data-act="edit"]').addEventListener('click', () => editKey(k.id));
      actions.querySelector('[data-act="del"]').addEventListener('click', () => deleteKey(k.id));

      card.appendChild(info);
      card.appendChild(actions);
      listEl.appendChild(card);
    });
  }

  function resetKeyForm() {
    editingKeyId = null;
    document.getElementById('ai-key-form-title').textContent = '新增 API Key';
    document.getElementById('ai-key-cancel-edit').classList.add('hidden');
    document.getElementById('ai-k-name').value = '';
    document.getElementById('ai-k-provider').value = 'gemini';
    document.getElementById('ai-k-baseurl').value = DEFAULT_BASE_URLS.gemini;
    document.getElementById('ai-k-secret').value = '';
    document.getElementById('ai-k-secret').type = 'password';
    document.getElementById('ai-key-toggle-btn').textContent = '显示';
    document.getElementById('ai-k-manual-models').value = '';
  }

  function startAddKey() {
    resetKeyForm();
    const nameInput = document.getElementById('ai-k-name');
    if (nameInput) nameInput.focus();
  }

  function fillBaseUrlPreset(kind) {
    const prov = document.getElementById('ai-k-provider');
    const url = document.getElementById('ai-k-baseurl');
    const name = document.getElementById('ai-k-name');
    if (kind === 'gemini') {
      prov.value = 'gemini';
      url.value = DEFAULT_BASE_URLS.gemini;
      if (!name.value.trim()) name.value = 'AI Studio 赠金';
    } else if (kind === 'deepseek') {
      prov.value = 'openai';
      url.value = 'https://api.deepseek.com/v1';
      if (!name.value.trim()) name.value = 'DeepSeek';
    } else if (kind === 'openrouter') {
      prov.value = 'openai';
      url.value = 'https://openrouter.ai/api/v1';
      if (!name.value.trim()) name.value = 'OpenRouter';
    }
  }

  function editKey(id) {
    const k = keys.find(it => it.id === id);
    if (!k) return;
    editingKeyId = id;
    document.getElementById('ai-key-form-title').textContent = `编辑 Key：${k.name}`;
    document.getElementById('ai-key-cancel-edit').classList.remove('hidden');
    document.getElementById('ai-k-name').value = k.name;
    document.getElementById('ai-k-provider').value = k.provider;
    document.getElementById('ai-k-baseurl').value = k.baseUrl || DEFAULT_BASE_URLS[k.provider];
    document.getElementById('ai-k-secret').value = k.apiKey;
    document.getElementById('ai-k-secret').type = 'password';
    document.getElementById('ai-key-toggle-btn').textContent = '显示';
    document.getElementById('ai-k-manual-models').value = (k.manualModels || []).join(', ');
    document.getElementById('ai-k-name').focus();
  }

  function deleteKey(id) {
    keys = keys.filter(it => it.id !== id);
    if (editingKeyId === id) resetKeyForm();
    if (settings.activeKeyId === id) {
      settings.activeKeyId = '';
      settings.activeModelId = '';
    }
    saveKeys();
    saveSettings();
    renderKeysList();
    renderMessages();
    showToast('已删除该 API Key', 'info');
  }

  async function refreshKeyModels(id) {
    const k = keys.find(it => it.id === id);
    if (!k) return;
    showToast(`正在解析「${k.name}」的可用模型...`, 'info');
    try {
      const discovered = await fetchModelsForKey(k);
      k.models = discovered;
      saveKeys();
      if (!settings.activeKeyId || settings.activeKeyId === k.id) {
        const list = getEffectiveModels(k);
        if (list.length && !list.some(m => m.id === settings.activeModelId)) {
          settings.activeKeyId = k.id;
          settings.activeModelId = list[0].id;
        }
      }
      saveSettings();
      renderKeysList();
      renderMessages();
      showToast(`已解析到 ${discovered.length} 个可用模型！`, 'success');
    } catch (err) {
      showToast(`自动解析失败：${err?.message || '请检查 Key 或网络'}（可使用手动补充模型）`, 'warn');
    }
  }

  async function saveKeyFromForm() {
    const name = (document.getElementById('ai-k-name').value || '').trim();
    const provider = document.getElementById('ai-k-provider').value === 'openai' ? 'openai' : 'gemini';
    const baseUrl = normalizeBaseUrl(provider, document.getElementById('ai-k-baseurl').value);
    const apiKey = (document.getElementById('ai-k-secret').value || '').trim();
    const manualRaw = document.getElementById('ai-k-manual-models').value || '';
    const manualModels = manualRaw.split(/[\n,，]+/).map(s => s.trim()).filter(Boolean);

    if (!name) { showToast('请先给这个 Key 起个名字', 'warn'); return; }
    if (!apiKey) { showToast('请填写 API Key', 'warn'); return; }

    let target;
    if (editingKeyId) {
      target = keys.find(k => k.id === editingKeyId);
    }
    if (target) {
      target.name = name;
      target.provider = provider;
      target.baseUrl = baseUrl;
      target.apiKey = apiKey;
      target.manualModels = manualModels;
    } else {
      target = {
        id: 'k_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        name,
        provider,
        baseUrl,
        apiKey,
        models: [],
        manualModels
      };
      keys.push(target);
    }

    const saveBtn = document.getElementById('ai-key-save-btn');
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '正在解析可用模型...'; }

    let parsedCount = 0;
    let parseErr = '';
    try {
      const discovered = await fetchModelsForKey(target);
      target.models = discovered;
      parsedCount = discovered.length;
    } catch (err) {
      parseErr = err?.message || '网络或权限限制';
    } finally {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = '保存并自动解析模型'; }
    }

    saveKeys();
    const eff = getEffectiveModels(target);
    if (eff.length && (!settings.activeKeyId || settings.activeKeyId === target.id)) {
      settings.activeKeyId = target.id;
      if (!eff.some(m => m.id === settings.activeModelId)) settings.activeModelId = eff[0].id;
    }
    saveSettings();
    renderKeysList();
    renderMessages();
    resetKeyForm();

    if (parsedCount > 0) {
      showToast(`已保存「${name}」，自动解析出 ${parsedCount} 个模型！`, 'success');
    } else if (manualModels.length > 0) {
      showToast(`已保存「${name}」（自动解析未返回：${parseErr}，已启用手动模型）`, 'info');
    } else {
      showToast(`Key 已保存，但自动解析失败（${parseErr}），可编辑手动补充模型 ID`, 'warn');
    }
  }

  function openSettings(tab = 'keys') {
    const modal = document.getElementById('ai-settings-modal');
    if (!modal) return;
    renderKeysList();
    if (!editingKeyId) resetKeyForm();
    document.getElementById('ai-system-input').value = settings.systemPrompt;
    document.getElementById('ai-temp-slider').value = String(settings.temperature);
    document.getElementById('ai-temp-val').textContent = settings.temperature.toFixed(1);
    switchSettingsTab(tab);
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }

  function closeSettings() {
    const modal = document.getElementById('ai-settings-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  function toggleKeyVisibility() {
    const input = document.getElementById('ai-k-secret');
    const btn = document.getElementById('ai-key-toggle-btn');
    if (!input || !btn) return;
    const hidden = input.type === 'password';
    input.type = hidden ? 'text' : 'password';
    btn.textContent = hidden ? '隐藏' : '显示';
  }

  function applySystemPreset(kind) {
    const ta = document.getElementById('ai-system-input');
    if (!ta) return;
    ta.value = SYSTEM_PRESETS[kind] ?? '';
  }

  function saveParamsFromModal() {
    settings.systemPrompt = document.getElementById('ai-system-input').value || '';
    const t = parseFloat(document.getElementById('ai-temp-slider').value);
    settings.temperature = isNaN(t) ? 0.7 : Math.max(0, Math.min(2, t));
    saveSettings();
    closeSettings();
    showToast('对话参数已保存到本地！', 'success');
  }

  function init() {
    loadState();
    updateHeaderStatus();
    renderSessionList();
    renderMessages();

    const modal = document.getElementById('ai-settings-modal');
    if (modal) modal.addEventListener('click', e => { if (e.target === modal) closeSettings(); });

    const provSel = document.getElementById('ai-k-provider');
    const urlInput = document.getElementById('ai-k-baseurl');
    if (provSel && urlInput) {
      provSel.addEventListener('change', () => {
        const p = provSel.value === 'openai' ? 'openai' : 'gemini';
        urlInput.placeholder = DEFAULT_BASE_URLS[p];
        if (!urlInput.value.trim() || urlInput.value.trim() === DEFAULT_BASE_URLS.gemini || urlInput.value.trim() === DEFAULT_BASE_URLS.openai) {
          urlInput.value = DEFAULT_BASE_URLS[p];
        }
      });
    }

    const chatSel = document.getElementById('ai-chat-model-select');
    if (chatSel) {
      chatSel.addEventListener('change', e => {
        const val = e.target.value || '';
        const sep = val.indexOf('::');
        if (sep > 0) {
          settings.activeKeyId = val.slice(0, sep);
          settings.activeModelId = val.slice(sep + 2);
          saveSettings();
          renderMessages();
        }
      });
    }

    const tempSlider = document.getElementById('ai-temp-slider');
    if (tempSlider) {
      tempSlider.addEventListener('input', e => {
        document.getElementById('ai-temp-val').textContent = parseFloat(e.target.value).toFixed(1);
      });
    }

    const imgInput = document.getElementById('ai-img-input');
    if (imgInput) {
      imgInput.addEventListener('change', e => {
        if (e.target.files && e.target.files.length) addImageFiles(e.target.files);
        e.target.value = '';
      });
    }

    const inputWrap = document.getElementById('ai-input-wrap');
    if (inputWrap) {
      inputWrap.addEventListener('dragover', e => { e.preventDefault(); inputWrap.classList.add('ring-2', 'ring-indigo-400/60'); });
      inputWrap.addEventListener('dragleave', () => { inputWrap.classList.remove('ring-2', 'ring-indigo-400/60'); });
      inputWrap.addEventListener('drop', e => {
        e.preventDefault();
        inputWrap.classList.remove('ring-2', 'ring-indigo-400/60');
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) addImageFiles(e.dataTransfer.files);
      });
    }

    const userInput = document.getElementById('ai-user-input');
    if (userInput) {
      userInput.addEventListener('paste', e => {
        const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
        const imgFiles = items.filter(it => it.type && it.type.startsWith('image/')).map(it => it.getAsFile()).filter(Boolean);
        if (imgFiles.length) addImageFiles(imgFiles);
      });
      userInput.addEventListener('input', () => {
        const maxH = window.innerWidth <= 768 ? 120 : 144;
        userInput.style.height = 'auto';
        const nextH = Math.min(maxH, userInput.scrollHeight);
        userInput.style.height = nextH + 'px';
        userInput.style.overflowY = userInput.scrollHeight > maxH ? 'auto' : 'hidden';
      });
      userInput.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          sendMessage();
        }
      });
    }
    syncInputPlaceholder();

    document.addEventListener('click', e => {
      const menu = document.getElementById('ai-more-menu');
      const btn = document.getElementById('ai-more-btn');
      if (!menu || menu.classList.contains('hidden')) return;
      if (!menu.contains(e.target) && (!btn || !btn.contains(e.target))) {
        closeMoreMenu();
      }
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        closeMoreMenu();
        closeHistoryDrawer();
      }
    });
  }

  function syncInputPlaceholder() {
    const userInput = document.getElementById('ai-user-input');
    if (!userInput) return;
    userInput.placeholder = window.innerWidth <= 768
      ? '输入消息...'
      : '输入消息或 Ctrl+V 粘贴图片...（Enter 发送，Shift+Enter 换行）';
  }

  function onShow() {
    syncInputPlaceholder();
    updateHeaderStatus();
    renderSessionList();
    renderMessages();
  }

  function cleanup() {
    closeHistoryDrawer();
    closeMoreMenu();
  }

  function resize() {
    syncInputPlaceholder();
    if (window.innerWidth > 768) {
      closeHistoryDrawer();
      closeMoreMenu();
    }
  }

  return {
    init, onShow, cleanup, resize, sendMessage, stopGeneration,
    startEditMessage, cancelEditMessage, commitEditMessage, regenerateReply, copyMessageText,
    newSession, switchSession, deleteSession, clearCurrentSession, exportMarkdown,
    toggleHistoryDrawer, openHistoryDrawer, closeHistoryDrawer,
    toggleMoreMenu, closeMoreMenu,
    openSettings, closeSettings, switchSettingsTab,
    startAddKey, resetKeyForm, fillBaseUrlPreset, saveKeyFromForm,
    toggleKeyVisibility, applySystemPreset, saveParamsFromModal,
    copyCodeBlock
  };
})();


  global.AiChatLab = AiChatLab;
  Lab.register('aichat', {
    init: AiChatLab.init,
    mount: AiChatLab.onShow,
    unmount: AiChatLab.cleanup,
    resize: AiChatLab.resize
  });
})(window);
