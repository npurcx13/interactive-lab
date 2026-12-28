/* =========================================================
   js/modules/taylor.js - 展区一 · 泰勒展开动态逼近演示器
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

const TaylorLab = (() => {
  const MAX_ORDER = 15;
  let exprText = 'sin(x)';
  let compiledAst = null;
  let coeffs = new Float64Array(MAX_ORDER + 1);
  let order = 3;
  let centerA = 0;
  let x0 = 2.0;
  let canvas, ctx, wrap;
  let width = 0, height = 0, dpr = 1;
  let dragMode = null; // null | 'x0' | 'pan'
  let panStart = { clientX: 0, clientY: 0, xMin: 0, xMax: 0, yMin: 0, yMax: 0 };

  const DEFAULT_VIEW = {
    xMin: -2 * Math.PI - 0.5,
    xMax: 2 * Math.PI + 0.5,
    yMin: -3.8,
    yMax: 3.8
  };
  let viewXMin = DEFAULT_VIEW.xMin;
  let viewXMax = DEFAULT_VIEW.xMax;
  let viewYMin = DEFAULT_VIEW.yMin;
  let viewYMax = DEFAULT_VIEW.yMax;

  /* ---------- 截断泰勒级数运算 (Jet Arithmetic) ---------- */
  const Jet = {
    constVal(c, N) {
      const r = new Float64Array(N + 1);
      r[0] = c;
      return r;
    },
    variable(N, center = 0) {
      const r = new Float64Array(N + 1);
      r[0] = center;
      if (N >= 1) r[1] = 1;
      return r;
    },
    add(a, b) {
      const N = a.length - 1, r = new Float64Array(N + 1);
      for (let i = 0; i <= N; i++) r[i] = a[i] + b[i];
      return r;
    },
    sub(a, b) {
      const N = a.length - 1, r = new Float64Array(N + 1);
      for (let i = 0; i <= N; i++) r[i] = a[i] - b[i];
      return r;
    },
    neg(a) {
      const N = a.length - 1, r = new Float64Array(N + 1);
      for (let i = 0; i <= N; i++) r[i] = -a[i];
      return r;
    },
    mul(a, b) {
      const N = a.length - 1, r = new Float64Array(N + 1);
      for (let i = 0; i <= N; i++) {
        let s = 0;
        for (let j = 0; j <= i; j++) s += a[j] * b[i - j];
        r[i] = s;
      }
      return r;
    },
    div(a, b) {
      if (Math.abs(b[0]) < 1e-12) {
        throw new Error('函数在展开点 x = 0 处出现除以 0（无定义），无法在此展开');
      }
      const N = a.length - 1, r = new Float64Array(N + 1);
      r[0] = a[0] / b[0];
      for (let i = 1; i <= N; i++) {
        let s = a[i];
        for (let j = 1; j <= i; j++) s -= b[j] * r[i - j];
        r[i] = s / b[0];
      }
      return r;
    },
    deriv(a) {
      const N = a.length - 1, r = new Float64Array(N + 1);
      for (let i = 0; i < N; i++) r[i] = (i + 1) * a[i + 1];
      return r;
    },
    integ(a, c0) {
      const N = a.length - 1, r = new Float64Array(N + 1);
      r[0] = c0;
      for (let i = 1; i <= N; i++) r[i] = a[i - 1] / i;
      return r;
    },
    exp(u) {
      const N = u.length - 1, y = new Float64Array(N + 1);
      y[0] = Math.exp(u[0]);
      if (!isFinite(y[0])) throw new Error('exp() 在 x = 0 处数值溢出');
      for (let k = 1; k <= N; k++) {
        let s = 0;
        for (let j = 1; j <= k; j++) s += j * u[j] * y[k - j];
        y[k] = s / k;
      }
      return y;
    },
    ln(u) {
      if (u[0] <= 1e-12) {
        throw new Error('对数函数 ln() 在展开点 x = 0 处自变量非正（无定义），可尝试 ln(1+x)');
      }
      const N = u.length - 1, y = new Float64Array(N + 1);
      y[0] = Math.log(u[0]);
      for (let k = 1; k <= N; k++) {
        let s = 0;
        for (let j = 1; j < k; j++) s += j * y[j] * u[k - j];
        y[k] = (u[k] - s / k) / u[0];
      }
      return y;
    },
    sinCos(u) {
      const N = u.length - 1;
      const s = new Float64Array(N + 1);
      const c = new Float64Array(N + 1);
      s[0] = Math.sin(u[0]);
      c[0] = Math.cos(u[0]);
      for (let k = 1; k <= N; k++) {
        let sumS = 0, sumC = 0;
        for (let j = 1; j <= k; j++) {
          sumS += j * u[j] * c[k - j];
          sumC -= j * u[j] * s[k - j];
        }
        s[k] = sumS / k;
        c[k] = sumC / k;
      }
      return { s, c };
    },
    sqrt(u) {
      if (u[0] < 0) throw new Error('平方根 sqrt() 在展开点 x = 0 处内部为负数（无定义）');
      if (Math.abs(u[0]) < 1e-12) throw new Error('sqrt() 在 x = 0 处导数发散，可尝试 sqrt(1+x)');
      const N = u.length - 1, y = new Float64Array(N + 1);
      y[0] = Math.sqrt(u[0]);
      for (let k = 1; k <= N; k++) {
        let s = 0;
        for (let j = 1; j < k; j++) s += y[j] * y[k - j];
        y[k] = (u[k] - s) / (2 * y[0]);
      }
      return y;
    },
    atan(u) {
      const N = u.length - 1;
      const one = Jet.constVal(1, N);
      const denom = Jet.add(one, Jet.mul(u, u));
      return Jet.integ(Jet.div(Jet.deriv(u), denom), Math.atan(u[0]));
    },
    asin(u) {
      if (Math.abs(u[0]) >= 1 - 1e-12) {
        throw new Error('asin() 在展开点 x = 0 处需满足 |u(0)| < 1');
      }
      const N = u.length - 1;
      const one = Jet.constVal(1, N);
      const denom = Jet.sqrt(Jet.sub(one, Jet.mul(u, u)));
      return Jet.integ(Jet.div(Jet.deriv(u), denom), Math.asin(u[0]));
    },
    pow(a, b) {
      const N = a.length - 1;
      let isConstExp = true;
      for (let i = 1; i <= N; i++) {
        if (Math.abs(b[i]) > 1e-12) { isConstExp = false; break; }
      }
      if (isConstExp && Math.abs(b[0] - Math.round(b[0])) < 1e-12) {
        const m = Math.round(b[0]);
        if (m === 0) return Jet.constVal(1, N);
        let base = a, exp = Math.abs(m);
        let res = Jet.constVal(1, N);
        while (exp > 0) {
          if (exp & 1) res = Jet.mul(res, base);
          base = Jet.mul(base, base);
          exp >>= 1;
        }
        return m < 0 ? Jet.div(Jet.constVal(1, N), res) : res;
      }
      if (a[0] <= 1e-12) {
        throw new Error('非整数次幂的底数在 x = 0 处必须严格大于 0');
      }
      return Jet.exp(Jet.mul(b, Jet.ln(a)));
    }
  };

  /* ---------- 词法分析 + 递归下降表达式解析器 ---------- */
  function tokenize(input) {
    const str = input.replace(/\*\*/g, '^').replace(/π/g, 'pi').trim();
    if (!str) throw new Error('请输入函数表达式，例如 sin(x) 或 exp(-x^2)');
    const tokens = [];
    let i = 0;
    while (i < str.length) {
      const ch = str[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (/[0-9.]/.test(ch)) {
        let numStr = '';
        while (i < str.length && /[0-9.]/.test(str[i])) numStr += str[i++];
        if (isNaN(Number(numStr))) throw new Error(`无法识别的数字格式：${numStr}`);
        tokens.push({ type: 'num', value: Number(numStr) });
        continue;
      }
      if (/[a-zA-Z]/.test(ch)) {
        let id = '';
        while (i < str.length && /[a-zA-Z0-9_]/.test(str[i])) id += str[i++];
        tokens.push({ type: 'id', value: id.toLowerCase() });
        continue;
      }
      if ('+-*/^()'.includes(ch)) {
        tokens.push({ type: 'op', value: ch });
        i++;
        continue;
      }
      throw new Error(`包含无法识别的字符「${ch}」`);
    }
    const out = [];
    const isValEnd = t => t.type === 'num' || (t.type === 'id' && (t.value === 'x' || t.value === 'pi' || t.value === 'e')) || (t.type === 'op' && t.value === ')');
    const isValStart = t => t.type === 'num' || t.type === 'id' || (t.type === 'op' && t.value === '(');
    for (let k = 0; k < tokens.length; k++) {
      if (k > 0 && isValEnd(tokens[k - 1]) && isValStart(tokens[k])) {
        out.push({ type: 'op', value: '*' });
      }
      out.push(tokens[k]);
    }
    return out;
  }

  const SUPPORTED_FUNCS = new Set(['sin', 'cos', 'tan', 'exp', 'ln', 'log', 'sqrt', 'atan', 'arctan', 'asin', 'arcsin', 'acos', 'arccos', 'sinh', 'cosh', 'tanh']);

  function parseExpression(input) {
    const tokens = tokenize(input);
    let pos = 0;
    const peek = () => tokens[pos] || null;
    const consume = () => tokens[pos++];

    function parseAddSub() {
      let node = parseMulDiv();
      while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = consume().value;
        node = { type: 'bin', op, left: node, right: parseMulDiv() };
      }
      return node;
    }
    function parseMulDiv() {
      let node = parseUnary();
      while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
        const op = consume().value;
        node = { type: 'bin', op, left: node, right: parseUnary() };
      }
      return node;
    }
    function parseUnary() {
      if (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = consume().value;
        const operand = parseUnary();
        return op === '-' ? { type: 'neg', arg: operand } : operand;
      }
      return parsePow();
    }
    function parsePow() {
      let base = parsePrimary();
      if (peek() && peek().type === 'op' && peek().value === '^') {
        consume();
        const exp = parseUnary();
        return { type: 'bin', op: '^', left: base, right: exp };
      }
      return base;
    }
    function parsePrimary() {
      const t = peek();
      if (!t) throw new Error('表达式不完整，请检查括号或运算符');
      if (t.type === 'num') { consume(); return { type: 'num', value: t.value }; }
      if (t.type === 'id') {
        consume();
        if (t.value === 'x') return { type: 'var' };
        if (t.value === 'pi') return { type: 'num', value: Math.PI };
        if (t.value === 'e') return { type: 'num', value: Math.E };
        if (SUPPORTED_FUNCS.has(t.value)) {
          if (!peek() || peek().value !== '(') {
            throw new Error(`函数 ${t.value} 后需要紧跟括号，例如 ${t.value}(x)`);
          }
          consume();
          const arg = parseAddSub();
          if (!peek() || peek().value !== ')') throw new Error(`函数 ${t.value}(...) 缺少右括号 )`);
          consume();
          return { type: 'call', name: t.value, arg };
        }
        throw new Error(`不支持的函数或变量名「${t.value}」（自变量请使用 x）`);
      }
      if (t.type === 'op' && t.value === '(') {
        consume();
        const inner = parseAddSub();
        if (!peek() || peek().value !== ')') throw new Error('括号未正确闭合，缺少右括号 )');
        consume();
        return inner;
      }
      throw new Error(`语法错误：意外的符号「${t.value}」`);
    }

    const ast = parseAddSub();
    if (pos < tokens.length) throw new Error(`语法错误：多余的符号「${tokens[pos].value}」`);
    return ast;
  }

  function evalAstNumeric(node, x) {
    switch (node.type) {
      case 'num': return node.value;
      case 'var': return x;
      case 'neg': return -evalAstNumeric(node.arg, x);
      case 'bin': {
        const l = evalAstNumeric(node.left, x);
        const r = evalAstNumeric(node.right, x);
        if (node.op === '+') return l + r;
        if (node.op === '-') return l - r;
        if (node.op === '*') return l * r;
        if (node.op === '/') return l / r;
        if (node.op === '^') return Math.pow(l, r);
        return NaN;
      }
      case 'call': {
        const v = evalAstNumeric(node.arg, x);
        switch (node.name) {
          case 'sin': return Math.sin(v);
          case 'cos': return Math.cos(v);
          case 'tan': return Math.tan(v);
          case 'exp': return Math.exp(v);
          case 'ln': case 'log': return Math.log(v);
          case 'sqrt': return Math.sqrt(v);
          case 'atan': case 'arctan': return Math.atan(v);
          case 'asin': case 'arcsin': return Math.asin(v);
          case 'acos': case 'arccos': return Math.acos(v);
          case 'sinh': return Math.sinh(v);
          case 'cosh': return Math.cosh(v);
          case 'tanh': return Math.tanh(v);
        }
      }
    }
    return NaN;
  }

  function evalAstJet(node, N, center = 0) {
    switch (node.type) {
      case 'num': return Jet.constVal(node.value, N);
      case 'var': return Jet.variable(N, center);
      case 'neg': return Jet.neg(evalAstJet(node.arg, N, center));
      case 'bin': {
        const l = evalAstJet(node.left, N, center);
        const r = evalAstJet(node.right, N, center);
        if (node.op === '+') return Jet.add(l, r);
        if (node.op === '-') return Jet.sub(l, r);
        if (node.op === '*') return Jet.mul(l, r);
        if (node.op === '/') return Jet.div(l, r);
        if (node.op === '^') return Jet.pow(l, r);
        return Jet.constVal(0, N);
      }
      case 'call': {
        const u = evalAstJet(node.arg, N, center);
        switch (node.name) {
          case 'sin': return Jet.sinCos(u).s;
          case 'cos': return Jet.sinCos(u).c;
          case 'tan': { const sc = Jet.sinCos(u); return Jet.div(sc.s, sc.c); }
          case 'exp': return Jet.exp(u);
          case 'ln': case 'log': return Jet.ln(u);
          case 'sqrt': return Jet.sqrt(u);
          case 'atan': case 'arctan': return Jet.atan(u);
          case 'asin': case 'arcsin': return Jet.asin(u);
          case 'acos': case 'arccos': return Jet.sub(Jet.constVal(Math.PI / 2, N), Jet.asin(u));
          case 'sinh': {
            const ep = Jet.exp(u), em = Jet.exp(Jet.neg(u));
            return Jet.mul(Jet.sub(ep, em), Jet.constVal(0.5, N));
          }
          case 'cosh': {
            const ep = Jet.exp(u), em = Jet.exp(Jet.neg(u));
            return Jet.mul(Jet.add(ep, em), Jet.constVal(0.5, N));
          }
          case 'tanh': {
            const ep = Jet.exp(u), em = Jet.exp(Jet.neg(u));
            return Jet.div(Jet.sub(ep, em), Jet.add(ep, em));
          }
        }
      }
    }
    return Jet.constVal(0, N);
  }

  /* ---------- 连分数有理化 + KaTeX / HTML 公式排版 ---------- */
  function toRational(val) {
    const abs = Math.abs(val);
    if (Math.abs(abs - Math.round(abs)) < 1e-10) {
      return { p: Math.round(abs), q: 1, exact: true };
    }
    const maxDen = 500000;
    let h1 = 1, h2 = 0, k1 = 0, k2 = 1;
    let b = abs;
    for (let iter = 0; iter < 18; iter++) {
      const a = Math.floor(b);
      const h = a * h1 + h2;
      const k = a * k1 + k2;
      if (k > maxDen) break;
      h2 = h1; h1 = h;
      k2 = k1; k1 = k;
      if (Math.abs(abs - h1 / k1) < 1e-9 * Math.max(1, abs)) {
        return { p: h1, q: k1, exact: true };
      }
      const rem = b - a;
      if (rem < 1e-12) break;
      b = 1 / rem;
    }
    return { p: abs, q: 1, exact: false };
  }

  function buildFormulaOutputs() {
    const latexTerms = [];
    const htmlTerms = [];

    const hasCenter = Math.abs(centerA) >= 1e-6;
    const aAbsStr = parseFloat(Math.abs(centerA).toFixed(2)).toString();
    const baseLatex = !hasCenter ? 'x' : (centerA > 0 ? `(x - ${aAbsStr})` : `(x + ${aAbsStr})`);
    const baseHtml = !hasCenter ? 'x' : (centerA > 0 ? `(x − ${aAbsStr})` : `(x + ${aAbsStr})`);

    for (let k = 0; k <= order; k++) {
      const c = coeffs[k];
      if (!isFinite(c) || Math.abs(c) < 1e-11) continue;
      const sign = c < 0 ? '-' : '+';
      const rat = toRational(c);
      const xLatex = k === 0 ? '' : (k === 1 ? baseLatex : `${baseLatex}^{${k}}`);
      const xHtml = k === 0 ? '' : (k === 1 ? baseHtml : `${baseHtml}<sup>${k}</sup>`);

      let lBody = '', hBody = '';
      if (rat.exact) {
        if (rat.q === 1) {
          if (k === 0) {
            lBody = `${rat.p}`;
            hBody = `${rat.p}`;
          } else {
            lBody = rat.p === 1 ? xLatex : `${rat.p}${xLatex}`;
            hBody = rat.p === 1 ? xHtml : `${rat.p}${xHtml}`;
          }
        } else {
          const numL = k === 0 ? `${rat.p}` : (rat.p === 1 ? xLatex : `${rat.p}${xLatex}`);
          const numH = k === 0 ? `${rat.p}` : (rat.p === 1 ? xHtml : `${rat.p}${xHtml}`);
          lBody = `\\frac{${numL}}{${rat.q}}`;
          hBody = `<span class="math-frac"><span class="math-num">${numH}</span><span class="math-den">${rat.q}</span></span>`;
        }
      } else {
        const dec = parseFloat(rat.p.toPrecision(4)).toString();
        lBody = k === 0 ? dec : `${dec}${xLatex}`;
        hBody = k === 0 ? dec : `${dec}${xHtml}`;
      }

      if (latexTerms.length === 0) {
        latexTerms.push(sign === '-' ? `-${lBody}` : lBody);
        htmlTerms.push(sign === '-' ? `<span>−${hBody}</span>` : `<span>${hBody}</span>`);
      } else {
        latexTerms.push(`${sign} ${lBody}`);
        htmlTerms.push(`<span>${sign === '-' ? '−' : '+'}</span><span>${hBody}</span>`);
      }
    }

    if (latexTerms.length === 0) {
      return {
        latex: `P_{${order}}(x) = 0`,
        html: `<span class="math-fallback font-mono"><span>P<sub>${order}</sub>(x) = 0</span></span>`
      };
    }
    return {
      latex: `P_{${order}}(x) = ${latexTerms.join(' ')}`,
      html: `<span class="math-fallback font-mono"><span>P<sub>${order}</sub>(x) =</span> ${htmlTerms.join(' ')}</span>`
    };
  }

  function renderFormula() {
    const el = document.getElementById('taylor-formula');
    const badge = document.getElementById('taylor-render-badge');
    const { latex, html } = buildFormulaOutputs();
    if (window.katex && typeof window.katex.render === 'function') {
      try {
        window.katex.render(latex, el, { displayMode: true, throwOnError: false });
        badge.textContent = 'KaTeX';
        return;
      } catch (_) {}
    }
    el.innerHTML = html;
    badge.textContent = 'HTML 回退';
  }

  function exactValue(x) {
    if (!compiledAst) return NaN;
    try { return evalAstNumeric(compiledAst, x); } catch (_) { return NaN; }
  }

  function taylorValue(x, n) {
    const dx = x - centerA;
    let sum = 0;
    let xPow = 1;
    for (let k = 0; k <= n; k++) {
      sum += coeffs[k] * xPow;
      xPow *= dx;
    }
    return sum;
  }

  function mapX(x) { return ((x - viewXMin) / (viewXMax - viewXMin)) * width; }
  function mapY(y) { return height - ((y - viewYMin) / (viewYMax - viewYMin)) * height; }
  function unmapX(px) { return viewXMin + (px / width) * (viewXMax - viewXMin); }
  function unmapY(py) { return viewYMax - (py / height) * (viewYMax - viewYMin); }

  function niceStep(rawStep) {
    if (!isFinite(rawStep) || rawStep <= 0) return 1;
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / mag;
    if (norm < 1.5) return mag;
    if (norm < 3.5) return 2 * mag;
    if (norm < 7.5) return 5 * mag;
    return 10 * mag;
  }

  function formatTick(v, step) {
    if (Math.abs(v) < step * 1e-6) return '0';
    if (step >= 1) return String(Math.round(v));
    const decimals = Math.min(4, Math.max(1, -Math.floor(Math.log10(step)) + 1));
    return parseFloat(v.toFixed(decimals)).toString();
  }

  function zoomAt(factor, pivotPx, pivotPy) {
    const spanX = viewXMax - viewXMin;
    const spanY = viewYMax - viewYMin;
    const nextSpanX = spanX * factor;
    const nextSpanY = spanY * factor;
    if (nextSpanX < 0.35 || nextSpanX > 180 || nextSpanY < 0.2 || nextSpanY > 120) return;

    const wx = unmapX(pivotPx);
    const wy = unmapY(pivotPy);
    const rx = pivotPx / width;
    const ry = (height - pivotPy) / height;

    viewXMin = wx - rx * nextSpanX;
    viewXMax = viewXMin + nextSpanX;
    viewYMin = wy - ry * nextSpanY;
    viewYMax = viewYMin + nextSpanY;
    draw();
  }

  function zoomBy(factor) {
    if (!width || !height) return;
    zoomAt(factor, width / 2, height / 2);
  }

  function resetView() {
    viewXMin = DEFAULT_VIEW.xMin;
    viewXMax = DEFAULT_VIEW.xMax;
    viewYMin = DEFAULT_VIEW.yMin;
    viewYMax = DEFAULT_VIEW.yMax;
    draw();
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
    const dark = AppState.isDark;
    ctx.clearRect(0, 0, width, height);

    const spanX = viewXMax - viewXMin;
    const spanY = viewYMax - viewYMin;
    const stepX = niceStep(spanX / Math.max(5, width / 85));
    const stepY = niceStep(spanY / Math.max(4, height / 65));

    ctx.strokeStyle = dark ? 'rgba(148, 163, 184, 0.11)' : 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const firstGX = Math.ceil(viewXMin / stepX) * stepX;
    for (let gx = firstGX; gx <= viewXMax + stepX * 1e-6; gx += stepX) {
      const px = Math.round(mapX(gx)) + 0.5;
      ctx.moveTo(px, 0); ctx.lineTo(px, height);
    }
    const firstGY = Math.ceil(viewYMin / stepY) * stepY;
    for (let gy = firstGY; gy <= viewYMax + stepY * 1e-6; gy += stepY) {
      const py = Math.round(mapY(gy)) + 0.5;
      ctx.moveTo(0, py); ctx.lineTo(width, py);
    }
    ctx.stroke();

    const ox = mapX(0), oy = mapY(0);
    ctx.strokeStyle = dark ? 'rgba(203, 213, 225, 0.38)' : 'rgba(71, 85, 105, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (oy >= 0 && oy <= height) { ctx.moveTo(0, oy); ctx.lineTo(width, oy); }
    if (ox >= 0 && ox <= width) { ctx.moveTo(ox, 0); ctx.lineTo(ox, height); }
    ctx.stroke();

    ctx.fillStyle = dark ? '#94a3b8' : '#64748b';
    ctx.font = '11px "JetBrains Mono", monospace';
    const xLabelY = Math.max(14, Math.min(height - 6, oy + 15));
    ctx.textAlign = 'center';
    for (let gx = firstGX; gx <= viewXMax + stepX * 1e-6; gx += stepX) {
      if (Math.abs(gx) < stepX * 1e-5) continue;
      const px = mapX(gx);
      if (px > 18 && px < width - 18) ctx.fillText(formatTick(gx, stepX), px, xLabelY);
    }
    const yLabelX = Math.max(30, Math.min(width - 8, ox - 6));
    ctx.textAlign = 'right';
    for (let gy = firstGY; gy <= viewYMax + stepY * 1e-6; gy += stepY) {
      if (Math.abs(gy) < stepY * 1e-5) continue;
      const py = mapY(gy);
      if (py > 14 && py < height - 10) ctx.fillText(formatTick(gy, stepY), yLabelX, py + 4);
    }

    const yClampPad = spanY * 1.6;
    ctx.strokeStyle = '#0ea5e9';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    let started = false;
    let prevY = null;
    for (let px = 0; px <= width; px += 2) {
      const x = unmapX(px);
      const y = exactValue(x);
      if (!isFinite(y) || y < viewYMin - yClampPad || y > viewYMax + yClampPad || (prevY !== null && Math.abs(y - prevY) > spanY * 1.4)) {
        started = false;
        prevY = isFinite(y) ? y : null;
        continue;
      }
      const py = mapY(y);
      if (!started) { ctx.moveTo(px, py); started = true; }
      else ctx.lineTo(px, py);
      prevY = y;
    }
    ctx.stroke();

    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    started = false;
    for (let px = 0; px <= width; px += 2) {
      const x = unmapX(px);
      const y = taylorValue(x, order);
      if (!isFinite(y) || y < viewYMin - yClampPad * 1.5 || y > viewYMax + yClampPad * 1.5) { started = false; continue; }
      const py = mapY(y);
      if (!started) { ctx.moveTo(px, py); started = true; }
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // 展开中心 a 的标注线与锚点
    const pxA = mapX(centerA);
    const yCenter = exactValue(centerA);
    if (pxA >= -20 && pxA <= width + 20) {
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(pxA, 0); ctx.lineTo(pxA, height);
      ctx.stroke();
      ctx.restore();

      if (isFinite(yCenter)) {
        const pyA = mapY(Math.max(viewYMin - spanY, Math.min(viewYMax + spanY, yCenter)));
        ctx.fillStyle = '#10b981';
        ctx.beginPath(); ctx.arc(pxA, pyA, 6.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();

        ctx.fillStyle = dark ? '#34d399' : '#059669';
        ctx.font = 'bold 11px "JetBrains Mono", monospace';
        ctx.textAlign = pxA > width - 80 ? 'right' : 'left';
        ctx.fillText(`a=${centerA.toFixed(2)}`, pxA + (pxA > width - 80 ? -10 : 10), Math.max(18, pyA - 10));
      }
    }

    const px0 = mapX(x0);
    const yExact = exactValue(x0);
    const yApprox = taylorValue(x0, order);

    if (px0 >= -20 && px0 <= width + 20) {
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px0, 0); ctx.lineTo(px0, height);
      ctx.stroke();
      ctx.restore();

      const pyApprox = mapY(Math.max(viewYMin - spanY, Math.min(viewYMax + spanY, yApprox)));
      if (isFinite(yExact)) {
        const pyExact = mapY(Math.max(viewYMin - spanY, Math.min(viewYMax + spanY, yExact)));
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(px0, pyExact);
        ctx.lineTo(px0, pyApprox);
        ctx.stroke();

        ctx.fillStyle = '#0ea5e9';
        ctx.beginPath(); ctx.arc(px0, pyExact, 6, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.8; ctx.stroke();
      }

      if (isFinite(yApprox)) {
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath(); ctx.arc(px0, pyApprox, 6.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
      }
    }

    document.getElementById('taylor-order-val').textContent = `n = ${order}`;
    document.getElementById('taylor-x-val').textContent = `x₀ = ${x0.toFixed(2)}`;
    const aValEl = document.getElementById('taylor-a-val');
    if (aValEl) aValEl.textContent = `a = ${centerA.toFixed(2)}`;
    const aLabelEl = document.getElementById('taylor-center-label');
    if (aLabelEl) aLabelEl.textContent = `展开中心 a = ${centerA.toFixed(2)}`;
    renderFormula();

    document.getElementById('taylor-exact-val').textContent = isFinite(yExact) ? yExact.toFixed(4) : '无定义';
    document.getElementById('taylor-approx-val').textContent = isFinite(yApprox) ? yApprox.toFixed(4) : '溢出';
    if (isFinite(yExact) && isFinite(yApprox)) {
      const err = Math.abs(yExact - yApprox);
      document.getElementById('taylor-error-val').textContent = err < 0.0001 && err > 0 ? err.toExponential(2) : err.toFixed(4);
    } else {
      document.getElementById('taylor-error-val').textContent = '--';
    }
  }

  function showError(msg) {
    const banner = document.getElementById('taylor-error-banner');
    if (!msg) {
      banner.classList.add('hidden');
      banner.textContent = '';
    } else {
      banner.textContent = `⚠ ${msg}`;
      banner.classList.remove('hidden');
    }
  }

  function updatePresetHighlight(activeExpr) {
    const normalized = activeExpr.replace(/\s+/g, '').toLowerCase();
    document.querySelectorAll('.taylor-fn-btn').forEach(btn => {
      const active = btn.dataset.tfunc.toLowerCase() === normalized;
      btn.className = active
        ? 'taylor-fn-btn px-3 py-1.5 rounded-xl text-xs sm:text-sm font-mono font-semibold bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm transition-all'
        : 'taylor-fn-btn px-3 py-1.5 rounded-xl text-xs sm:text-sm font-mono font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-all';
    });
  }

  function compileAndRender(rawExpr) {
    try {
      const ast = parseExpression(rawExpr);
      const jet = evalAstJet(ast, MAX_ORDER, centerA);
      for (let i = 0; i <= MAX_ORDER; i++) {
        if (!isFinite(jet[i])) throw new Error(`函数或其高阶导数在展开中心 a = ${centerA.toFixed(2)} 处无定义或发散`);
      }
      exprText = rawExpr.trim();
      compiledAst = ast;
      coeffs = jet;
      showError('');
      updatePresetHighlight(exprText);
      draw();
    } catch (err) {
      showError(err.message || '表达式解析失败，请检查输入格式');
    }
  }

  function resetCenter() {
    centerA = 0;
    const slider = document.getElementById('taylor-a-slider');
    if (slider) slider.value = '0';
    compileAndRender(exprText);
  }

  function setPreset(expr) {
    document.getElementById('taylor-expr-input').value = expr;
    if (expr === 'ln(1+x)' || expr === '1/(1-x)' || expr === 'atan(x)' || expr === 'sqrt(1+x)') {
      x0 = 0.60;
      document.getElementById('taylor-x-slider').value = '0.60';
    }
    compileAndRender(expr);
  }

  function applyCustomExpr() {
    const val = document.getElementById('taylor-expr-input').value;
    compileAndRender(val);
  }

  function insertToken(token, cursorBackOffset = 0) {
    const input = document.getElementById('taylor-expr-input');
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    input.value = input.value.slice(0, start) + token + input.value.slice(end);
    const nextPos = start + token.length - cursorBackOffset;
    input.focus();
    input.setSelectionRange(nextPos, nextPos);
  }

  function clearExpr() {
    const input = document.getElementById('taylor-expr-input');
    input.value = '';
    showError('');
    input.focus();
  }

  function isNearObservationPoint(px, py) {
    const px0 = mapX(x0);
    const yApprox = taylorValue(x0, order);
    const yExact = exactValue(x0);
    if (isFinite(yApprox) && Math.hypot(px - px0, py - mapY(yApprox)) <= 18) return true;
    if (isFinite(yExact) && Math.hypot(px - px0, py - mapY(yExact)) <= 18) return true;
    return false;
  }

  function updateX0FromClient(clientX) {
    const rect = canvas.getBoundingClientRect();
    const relX = Math.max(0, Math.min(rect.width, clientX - rect.left));
    x0 = unmapX(relX);
    const slider = document.getElementById('taylor-x-slider');
    slider.value = Math.max(-6.28, Math.min(6.28, x0)).toFixed(2);
    draw();
  }

  function init() {
    canvas = document.getElementById('taylor-canvas');
    wrap = document.getElementById('taylor-canvas-wrap');
    ctx = canvas.getContext('2d');

    document.getElementById('taylor-order-slider').addEventListener('input', e => {
      order = parseInt(e.target.value, 10);
      draw();
    });
    const aSlider = document.getElementById('taylor-a-slider');
    if (aSlider) {
      aSlider.addEventListener('input', e => {
        centerA = parseFloat(e.target.value);
        if (Math.abs(centerA) < 0.025) centerA = 0;
        compileAndRender(exprText);
      });
    }
    document.getElementById('taylor-x-slider').addEventListener('input', e => {
      x0 = parseFloat(e.target.value);
      draw();
    });
    document.getElementById('taylor-expr-input').addEventListener('keydown', e => {
      if (e.key === 'Enter') applyCustomExpr();
    });

    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const factor = e.deltaY > 0 ? 1.12 : 1 / 1.12;
      zoomAt(factor, px, py);
    }, { passive: false });

    canvas.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      if (isNearObservationPoint(px, py)) {
        dragMode = 'x0';
        wrap.style.cursor = 'ew-resize';
        updateX0FromClient(e.clientX);
      } else {
        dragMode = 'pan';
        wrap.style.cursor = 'grabbing';
        panStart = {
          clientX: e.clientX, clientY: e.clientY,
          xMin: viewXMin, xMax: viewXMax, yMin: viewYMin, yMax: viewYMax
        };
      }
    });

    window.addEventListener('mousemove', e => {
      if (dragMode === 'x0') {
        updateX0FromClient(e.clientX);
      } else if (dragMode === 'pan') {
        const dxPx = e.clientX - panStart.clientX;
        const dyPx = e.clientY - panStart.clientY;
        const dxWorld = -(dxPx / width) * (panStart.xMax - panStart.xMin);
        const dyWorld = (dyPx / height) * (panStart.yMax - panStart.yMin);
        viewXMin = panStart.xMin + dxWorld;
        viewXMax = panStart.xMax + dxWorld;
        viewYMin = panStart.yMin + dyWorld;
        viewYMax = panStart.yMax + dyWorld;
        draw();
      } else if (AppState.currentView === 'taylor' && canvas) {
        const rect = canvas.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        if (px >= 0 && px <= rect.width && py >= 0 && py <= rect.height) {
          wrap.style.cursor = isNearObservationPoint(px, py) ? 'ew-resize' : 'grab';
        }
      }
    });

    window.addEventListener('mouseup', () => {
      if (dragMode) {
        dragMode = null;
        wrap.style.cursor = 'grab';
      }
    });

    canvas.addEventListener('touchstart', e => {
      if (e.touches.length) { dragMode = 'x0'; updateX0FromClient(e.touches[0].clientX); }
    }, { passive: true });
    canvas.addEventListener('touchmove', e => {
      if (dragMode === 'x0' && e.touches.length) updateX0FromClient(e.touches[0].clientX);
    }, { passive: true });
    canvas.addEventListener('touchend', () => { dragMode = null; });

    compileAndRender('sin(x)');
    setTimeout(() => { if (compiledAst) renderFormula(); }, 600);
  }

  function onShow() { resize(); }

  return { init, onShow, resize, draw, setPreset, applyCustomExpr, insertToken, clearExpr, zoomBy, resetView, resetCenter };
})();


  global.TaylorLab = TaylorLab;
  Lab.register('taylor', {
    init: TaylorLab.init,
    mount: TaylorLab.onShow,
    unmount: TaylorLab.cleanup,
    onThemeChange() { if (typeof TaylorLab.draw === 'function') TaylorLab.draw(); },
    resize: TaylorLab.resize
  });
})(window);
