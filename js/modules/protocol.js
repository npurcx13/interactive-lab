/* =========================================================
   js/modules/protocol.js - Hardware Protocol Timing Oscilloscope (UART / SPI / I2C)
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

  const ProtocolLab = (() => {
    const MIN_ZOOM = 0.6;
    const MAX_ZOOM = 2.5;

    let activeTab = 'uart';
    let zoom = 1.0;
    let panX = 0;
    let isDragging = false;
    let dragStartX = 0;
    let dragStartPan = 0;

    let wrap = null;
    let canvas = null;
    let ctx = null;
    let width = 0;
    let height = 0;
    let dpr = 1;

    let hoverX = -1;
    let hoverY = -1;
    let hitSegments = [];
    let currentContentWidth = 0;

    function clamp(val, min, max) {
      return Math.max(min, Math.min(max, val));
    }

    function parseHexByte(raw, fallback) {
      const s = String(raw || '').trim();
      if (!s) return fallback;
      const mHex = s.match(/^0[xX]([0-9a-fA-F]+)$/);
      if (mHex) return parseInt(mHex[1], 16) & 0xFF;
      const mBin = s.match(/^0[bB]([01]+)$/);
      if (mBin) return parseInt(mBin[1], 2) & 0xFF;
      if (/^[0-9a-fA-F]{1,2}$/.test(s)) return parseInt(s, 16) & 0xFF;
      const num = parseInt(s, 10);
      if (!isNaN(num)) return num & 0xFF;
      return fallback;
    }

    function parseUartByte(raw, bits) {
      const s = String(raw || '').trim();
      const mask = bits === 7 ? 0x7F : 0xFF;
      if (!s) return 0x5A & mask;

      const quoted = s.match(/^['"](.)['"]$/);
      if (quoted) return quoted[1].charCodeAt(0) & mask;

      const mHex = s.match(/^0[xX]([0-9a-fA-F]+)$/);
      if (mHex) return parseInt(mHex[1], 16) & mask;

      const mBin = s.match(/^0[bB]([01]+)$/);
      if (mBin) return parseInt(mBin[1], 2) & mask;

      if (s.length === 1) {
        return s.charCodeAt(0) & mask;
      }

      if (/^[0-9a-fA-F]{1,2}$/.test(s)) {
        return parseInt(s, 16) & mask;
      }

      return s.charCodeAt(0) & mask;
    }

    function parseI2cDataBytes(raw) {
      const s = String(raw || '').trim();
      if (!s) return [0xAE];
      const tokens = s.split(/[\s,;]+/).filter(Boolean);
      const bytes = [];
      for (let i = 0; i < tokens.length && bytes.length < 2; i++) {
        bytes.push(parseHexByte(tokens[i], 0x00));
      }
      return bytes.length ? bytes : [0xAE];
    }

    function toHex2(v) {
      return '0x' + (v & 0xFF).toString(16).toUpperCase().padStart(2, '0');
    }

    function formatDuration(sec) {
      if (sec >= 1e-3) return `${(sec * 1e3).toFixed(2)} ms`;
      if (sec >= 1e-6) return `${(sec * 1e6).toFixed(2)} μs`;
      return `${(sec * 1e9).toFixed(0)} ns`;
    }

    function getElVal(id, fallback) {
      const el = document.getElementById(id);
      return el ? el.value : fallback;
    }

    function setSummary(text) {
      const el = document.getElementById('proto-summary-text');
      if (el) el.textContent = text;
    }

    function setHoverInfo(text) {
      const el = document.getElementById('proto-hover-info');
      if (el) el.textContent = text;
    }

    function updateZoomLabel() {
      const el = document.getElementById('proto-zoom-label');
      if (el) el.textContent = `${zoom.toFixed(1)}×`;
    }

    function clampPan() {
      const padL = 78;
      const padR = 24;
      const viewW = Math.max(100, width - padL - padR);
      const maxPan = Math.max(0, currentContentWidth - viewW);
      panX = clamp(panX, -maxPan, 0);
    }

    function drawBackground(padL, padT, viewW, viewH) {
      ctx.fillStyle = '#060b14';
      ctx.fillRect(0, 0, width, height);

      // Subtle oscilloscope grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const stepX = Math.max(36, viewW / 12);
      for (let x = padL; x <= padL + viewW + 0.5; x += stepX) {
        ctx.moveTo(Math.round(x) + 0.5, padT);
        ctx.lineTo(Math.round(x) + 0.5, padT + viewH);
      }
      const rows = 4;
      for (let r = 0; r <= rows; r++) {
        const y = padT + (viewH * r) / rows;
        ctx.moveTo(padL, Math.round(y) + 0.5);
        ctx.lineTo(padL + viewW, Math.round(y) + 0.5);
      }
      ctx.stroke();

      // Axis border
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.strokeRect(padL + 0.5, padT + 0.5, viewW, viewH);
    }

    function drawChannelLabel(label, subLabel, yMid, color, padL) {
      ctx.save();
      ctx.fillStyle = color;
      ctx.font = 'bold 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = subLabel ? 'bottom' : 'middle';
      ctx.fillText(label, padL - 12, subLabel ? yMid + 1 : yMid);
      if (subLabel) {
        ctx.fillStyle = '#64748b';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textBaseline = 'top';
        ctx.fillText(subLabel, padL - 12, yMid + 3);
      }
      ctx.restore();
    }

    function drawDigitalWave(points, color, glowColor) {
      if (points.length < 2) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.shadowColor = glowColor || color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        const prev = points[i - 1];
        const curr = points[i];
        if (Math.abs(prev.y - curr.y) > 0.5 && Math.abs(curr.x - prev.x) > 0.01) {
          ctx.lineTo(curr.x, prev.y);
        }
        ctx.lineTo(curr.x, curr.y);
      }
      ctx.stroke();
      ctx.restore();
    }

    function drawHoverOverlay(padL, padT, viewW, viewH) {
      if (hoverX < padL || hoverX > padL + viewW || hoverY < padT || hoverY > padT + viewH) {
        return null;
      }
      let matched = null;
      for (let i = 0; i < hitSegments.length; i++) {
        const seg = hitSegments[i];
        if (hoverX >= seg.x0 && hoverX <= seg.x1) {
          matched = seg;
          break;
        }
      }
      if (!matched) return null;

      const x0 = Math.max(padL, matched.x0);
      const x1 = Math.min(padL + viewW, matched.x1);
      if (x1 > x0) {
        ctx.save();
        ctx.fillStyle = 'rgba(56, 189, 248, 0.13)';
        ctx.fillRect(x0, padT, x1 - x0, viewH);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(x0, padT);
        ctx.lineTo(x0, padT + viewH);
        ctx.moveTo(x1, padT);
        ctx.lineTo(x1, padT + viewH);
        ctx.stroke();
        ctx.restore();
      }
      return matched;
    }

    function drawUart(padL, padT, viewW, viewH) {
      const rawData = getElVal('proto-uart-data', '0x5A');
      const baud = Math.max(300, parseInt(getElVal('proto-uart-baud', '115200'), 10) || 115200);
      const dataBits = parseInt(getElVal('proto-uart-bits', '8'), 10) === 7 ? 7 : 8;
      const parity = getElVal('proto-uart-parity', 'none');
      const stopBits = parseInt(getElVal('proto-uart-stop', '1'), 10) === 2 ? 2 : 1;

      const val = parseUartByte(rawData, dataBits);
      const charDisp = (val >= 32 && val <= 126) ? ` '${String.fromCharCode(val)}'` : '';

      const slots = [];
      slots.push({ name: 'IDLE', short: 'IDLE', val: 1, weight: 1.2, color: '#64748b', bg: 'rgba(100,116,139,0.08)' });
      slots.push({ name: 'START', short: 'ST', val: 0, weight: 1, color: '#f59e0b', bg: 'rgba(245,158,11,0.14)' });

      let ones = 0;
      for (let i = 0; i < dataBits; i++) {
        const bit = (val >> i) & 1;
        ones += bit;
        slots.push({
          name: `D${i} (LSB+${i})`,
          short: `D${i}`,
          val: bit,
          weight: 1,
          color: '#38bdf8',
          bg: 'rgba(56,189,248,0.09)'
        });
      }

      if (parity === 'even' || parity === 'odd') {
        const pBit = parity === 'even' ? (ones % 2) : (1 - (ones % 2));
        slots.push({
          name: `PARITY (${parity === 'even' ? '偶校验' : '奇校验'})`,
          short: 'P',
          val: pBit,
          weight: 1,
          color: '#a78bfa',
          bg: 'rgba(167,139,250,0.14)'
        });
      }

      for (let s = 0; s < stopBits; s++) {
        slots.push({
          name: stopBits > 1 ? `STOP${s + 1}` : 'STOP',
          short: stopBits > 1 ? `SP${s + 1}` : 'SP',
          val: 1,
          weight: 1,
          color: '#10b981',
          bg: 'rgba(16,185,129,0.14)'
        });
      }
      slots.push({ name: 'IDLE', short: 'IDLE', val: 1, weight: 1.2, color: '#64748b', bg: 'rgba(100,116,139,0.08)' });

      const totalWeight = slots.reduce((acc, s) => acc + s.weight, 0);
      const baseContentW = viewW;
      currentContentWidth = baseContentW * zoom;
      clampPan();
      const unitW = currentContentWidth / totalWeight;

      const frameBits = 1 + dataBits + (parity === 'none' ? 0 : 1) + stopBits;
      const bitTime = 1 / baud;
      const frameTime = frameBits * bitTime;
      const parityCode = parity === 'even' ? 'E' : parity === 'odd' ? 'O' : 'N';
      setSummary(`UART ${baud} bps (${dataBits}${parityCode}${stopBits}) · ${toHex2(val)}${charDisp} · ${frameBits} 位/帧 · 单帧 ${formatDuration(frameTime)} (${formatDuration(bitTime)}/位)`);

      const yHigh = padT + viewH * 0.30;
      const yLow = padT + viewH * 0.72;
      const yMid = (yHigh + yLow) / 2;

      drawChannelLabel('TX / RX', `${dataBits}${parityCode}${stopBits}`, yMid, '#38bdf8', padL);

      // Voltage guide labels
      ctx.save();
      ctx.fillStyle = '#475569';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText('H (1)', padL - 12, yHigh);
      ctx.fillText('L (0)', padL - 12, yLow);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(padL, padT, viewW, viewH);
      ctx.clip();

      const wavePoints = [];
      let curX = padL + panX;
      hitSegments = [];

      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        const w = slot.weight * unitW;
        const x0 = curX;
        const x1 = curX + w;
        const y = slot.val ? yHigh : yLow;

        // Slot shading
        ctx.fillStyle = slot.bg;
        ctx.fillRect(x0, padT + 26, w, viewH - 52);

        // Slot divider
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(x0, padT + 26);
        ctx.lineTo(x0, padT + viewH - 24);
        ctx.stroke();
        ctx.setLineDash([]);

        // Labels
        const cx = (x0 + x1) / 2;
        ctx.fillStyle = slot.color;
        ctx.font = 'bold 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(slot.short, cx, padT + 14);

        ctx.fillStyle = slot.val ? '#e2e8f0' : '#94a3b8';
        ctx.font = 'bold 12px "JetBrains Mono", monospace';
        ctx.fillText(String(slot.val), cx, padT + viewH - 13);

        // Bit index marker at sample center
        if (slot.short !== 'IDLE') {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
          ctx.beginPath();
          ctx.arc(cx, y, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }

        wavePoints.push({ x: x0, y });
        wavePoints.push({ x: x1, y });

        hitSegments.push({
          x0,
          x1,
          info: `UART · ${slot.name} · 电平 ${slot.val ? 'HIGH (1)' : 'LOW (0)'} · ${formatDuration(slot.short === 'IDLE' ? bitTime * slot.weight : bitTime)}`
        });

        curX = x1;
      }

      // Draw wave on top
      drawDigitalWave(wavePoints, '#38bdf8', 'rgba(56, 189, 248, 0.65)');

      // LSB-first hint
      ctx.fillStyle = '#64748b';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText('LSB 先发 (D0 → D' + (dataBits - 1) + ')', padL + 10, padT + viewH + 16);

      ctx.restore();
    }

    function drawSpi(padL, padT, viewW, viewH) {
      const mosi = parseHexByte(getElVal('proto-spi-mosi', '0xA5'), 0xA5);
      const miso = parseHexByte(getElVal('proto-spi-miso', '0x3C'), 0x3C);
      const cpol = parseInt(getElVal('proto-spi-cpol', '0'), 10) ? 1 : 0;
      const cpha = parseInt(getElVal('proto-spi-cpha', '0'), 10) ? 1 : 0;
      const mode = (cpol << 1) | cpha;

      const sampleEdgeDesc = ((cpol ^ cpha) === 0) ? '上升沿采样' : '下降沿采样';
      setSummary(`SPI Mode ${mode} (CPOL=${cpol}, CPHA=${cpha}) · ${sampleEdgeDesc} · MOSI=${toHex2(mosi)} · MISO=${toHex2(miso)} · MSB 先发`);

      // Timeline in half-cycles:
      // 0..1: CS high idle (2 half-cycles)
      // 2: CS falling setup (1 half-cycle)
      // 3..18: 8 bits (16 half-cycles, 2 half-cycles per bit)
      // 19: CS hold (1 half-cycle)
      // 20..21: CS high idle (2 half-cycles)
      const totalHalf = 22;
      currentContentWidth = viewW * zoom;
      clampPan();
      const hw = currentContentWidth / totalHalf;

      const laneH = (viewH - 26) / 4;
      const topOff = padT + 22;

      const laneY = idx => {
        const y0 = topOff + idx * laneH;
        return {
          high: y0 + laneH * 0.24,
          low: y0 + laneH * 0.78,
          mid: y0 + laneH * 0.51
        };
      };

      const csY = laneY(0);
      const sckY = laneY(1);
      const mosiY = laneY(2);
      const misoY = laneY(3);

      drawChannelLabel('CS', 'Active L', csY.mid, '#f472b6', padL);
      drawChannelLabel('SCK', `Mode ${mode}`, sckY.mid, '#38bdf8', padL);
      drawChannelLabel('MOSI', toHex2(mosi), mosiY.mid, '#a78bfa', padL);
      drawChannelLabel('MISO', toHex2(miso), misoY.mid, '#2dd4bf', padL);

      // Legend on top bar
      ctx.save();
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textBaseline = 'middle';
      const ly = padT + 11;
      ctx.fillStyle = '#10b981';
      ctx.fillRect(padL + 8, ly - 1.5, 14, 3);
      ctx.fillText('采样边沿 (Sample)', padL + 26, ly);

      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(padL + 150, ly - 1.5, 14, 3);
      ctx.fillText('移位/切换边沿 (Shift)', padL + 168, ly);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(padL, padT, viewW, viewH);
      ctx.clip();

      const xAt = h => padL + panX + h * hw;

      // Channel separator lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
      ctx.lineWidth = 1;
      for (let l = 1; l < 4; l++) {
        const y = topOff + l * laneH;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + viewW, y);
        ctx.stroke();
      }

      const csPts = [
        { x: xAt(0), y: csY.high },
        { x: xAt(2), y: csY.high },
        { x: xAt(2), y: csY.low },
        { x: xAt(20), y: csY.low },
        { x: xAt(20), y: csY.high },
        { x: xAt(totalHalf), y: csY.high }
      ];

      const sckPts = [];
      const idleSckY = cpol ? sckY.high : sckY.low;
      const activeSckY = cpol ? sckY.low : sckY.high;
      sckPts.push({ x: xAt(0), y: idleSckY });
      sckPts.push({ x: xAt(3), y: idleSckY });

      const mosiPts = [{ x: xAt(0), y: mosiY.mid }, { x: xAt(2), y: mosiY.mid }];
      const misoPts = [{ x: xAt(0), y: misoY.mid }, { x: xAt(2), y: misoY.mid }];

      hitSegments = [
        { x0: xAt(0), x1: xAt(2), info: `SPI · CS 空闲 (HIGH) · SCK=${cpol}` },
        { x0: xAt(2), x1: xAt(3), info: `SPI · CS 拉低建立 · ${cpha === 0 ? '首位数据提前输出' : '等待首边沿移位'}` }
      ];

      const sampleEdges = [];
      const shiftEdges = [];

      for (let i = 0; i < 8; i++) {
        const bitIdx = 7 - i;
        const mosiBit = (mosi >> bitIdx) & 1;
        const misoBit = (miso >> bitIdx) & 1;

        const hStart = 3 + i * 2;
        const hMid = hStart + 1;
        const hEnd = hStart + 2;

        // SCK pulse: leading edge at hStart, trailing edge at hMid
        sckPts.push({ x: xAt(hStart), y: activeSckY });
        sckPts.push({ x: xAt(hMid), y: activeSckY });
        sckPts.push({ x: xAt(hMid), y: idleSckY });
        sckPts.push({ x: xAt(hEnd), y: idleSckY });

        // Data window depending on CPHA
        const dStart = cpha === 0 ? (i === 0 ? 2 : hStart - 1) : hStart;
        const dEnd = cpha === 0 ? hMid : hEnd;
        const mY = mosiBit ? mosiY.high : mosiY.low;
        const sY = misoBit ? misoY.high : misoY.low;

        mosiPts.push({ x: xAt(dStart), y: mY });
        mosiPts.push({ x: xAt(dEnd), y: mY });
        misoPts.push({ x: xAt(dStart), y: sY });
        misoPts.push({ x: xAt(dEnd), y: sY });

        // Sample & shift edge x positions
        const sampleX = cpha === 0 ? xAt(hStart) : xAt(hMid);
        const shiftX = cpha === 0 ? xAt(hMid) : xAt(hStart);
        sampleEdges.push({ x: sampleX, mosiBit, misoBit, bitIdx });
        shiftEdges.push({ x: shiftX });

        // Bit labels
        const labelX = cpha === 0 ? xAt(hStart) : xAt(hMid);
        ctx.fillStyle = '#c4b5fd';
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`b${bitIdx}:${mosiBit}`, labelX, mosiY.mid - (mosiBit ? 1 : 0));

        ctx.fillStyle = '#5eead4';
        ctx.fillText(`b${bitIdx}:${misoBit}`, labelX, misoY.mid - (misoBit ? 1 : 0));

        hitSegments.push({
          x0: xAt(hStart),
          x1: xAt(hEnd),
          info: `SPI Bit ${bitIdx} · MOSI=${mosiBit} · MISO=${misoBit} · ${sampleEdgeDesc}`
        });
      }

      sckPts.push({ x: xAt(totalHalf), y: idleSckY });
      mosiPts.push({ x: xAt(20), y: mosiY.mid }, { x: xAt(totalHalf), y: mosiY.mid });
      misoPts.push({ x: xAt(20), y: misoY.mid }, { x: xAt(totalHalf), y: misoY.mid });

      hitSegments.push(
        { x0: xAt(19), x1: xAt(20), info: 'SPI · CS 保持结束' },
        { x0: xAt(20), x1: xAt(totalHalf), info: `SPI · CS 释放空闲 (HIGH) · SCK=${cpol}` }
      );

      // Vertical Shift Edge guides (amber)
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([3, 3]);
      shiftEdges.forEach(e => {
        ctx.beginPath();
        ctx.moveTo(e.x, topOff);
        ctx.lineTo(e.x, topOff + laneH * 4);
        ctx.stroke();
      });
      ctx.restore();

      // Vertical Sample Edge guides (emerald)
      ctx.save();
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.65)';
      ctx.lineWidth = 1.3;
      ctx.setLineDash([4, 3]);
      sampleEdges.forEach(e => {
        ctx.beginPath();
        ctx.moveTo(e.x, topOff);
        ctx.lineTo(e.x, topOff + laneH * 4);
        ctx.stroke();
      });
      ctx.restore();

      // Draw waveforms
      drawDigitalWave(csPts, '#f472b6', 'rgba(244, 114, 182, 0.55)');
      drawDigitalWave(sckPts, '#38bdf8', 'rgba(56, 189, 248, 0.6)');
      drawDigitalWave(mosiPts, '#a78bfa', 'rgba(167, 139, 250, 0.55)');
      drawDigitalWave(misoPts, '#2dd4bf', 'rgba(45, 212, 191, 0.55)');

      // Glowing sample dots
      sampleEdges.forEach(e => {
        const sy = cpha === 0 ? (cpol ? sckY.low : sckY.high) : (cpol ? sckY.high : sckY.low);
        const my = e.mosiBit ? mosiY.high : mosiY.low;
        const iy = e.misoBit ? misoY.high : misoY.low;
        [sy, my, iy].forEach(py => {
          ctx.save();
          ctx.fillStyle = '#10b981';
          ctx.shadowColor = '#10b981';
          ctx.shadowBlur = 7;
          ctx.beginPath();
          ctx.arc(e.x, py, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        });
      });

      ctx.restore();
    }

    function drawI2c(padL, padT, viewW, viewH) {
      const addr = parseHexByte(getElVal('proto-i2c-addr', '0x3C'), 0x3C) & 0x7F;
      const rw = parseInt(getElVal('proto-i2c-rw', '0'), 10) ? 1 : 0;
      const bytes = parseI2cDataBytes(getElVal('proto-i2c-data', '0xAE 0x20'));

      const rwStr = rw ? 'Read (1)' : 'Write (0)';
      const addr8 = (addr << 1) | rw;
      setSummary(`I2C · 7位地址 ${toHex2(addr)} (字节 ${toHex2(addr8)}) · ${rwStr} · 数据 ${bytes.map(toHex2).join(' ')} · START → ADDR → R/W → ACK → DATA → ACK → STOP`);

      // Build ordered protocol segments
      const segs = [];
      segs.push({ type: 'idle', label: 'IDLE', short: 'IDLE', sda: 1, sclMode: 'high', color: '#64748b', bg: 'rgba(100,116,139,0.06)', weight: 0.9 });
      segs.push({ type: 'start', label: 'START 条件 (SCL=1 时 SDA 下降)', short: 'S', sda: 0, sclMode: 'high', color: '#10b981', bg: 'rgba(16,185,129,0.16)', weight: 1.1 });

      for (let i = 6; i >= 0; i--) {
        const b = (addr >> i) & 1;
        segs.push({ type: 'addr', label: `ADDR A${i}`, short: `A${i}`, sda: b, sclMode: 'pulse', color: '#38bdf8', bg: 'rgba(56,189,248,0.09)', weight: 1 });
      }
      segs.push({ type: 'rw', label: `R/W (${rw ? '读 Read' : '写 Write'})`, short: rw ? 'R' : 'W', sda: rw, sclMode: 'pulse', color: '#f59e0b', bg: 'rgba(245,158,11,0.14)', weight: 1 });
      segs.push({ type: 'ack', label: 'ACK (从机拉低应答)', short: 'ACK', sda: 0, sclMode: 'pulse', color: '#10b981', bg: 'rgba(16,185,129,0.14)', weight: 1.05 });

      bytes.forEach((byteVal, bIdx) => {
        for (let i = 7; i >= 0; i--) {
          const b = (byteVal >> i) & 1;
          segs.push({
            type: 'data',
            label: `DATA${bIdx + 1} (${toHex2(byteVal)}) D${i}`,
            short: `D${i}`,
            sda: b,
            sclMode: 'pulse',
            color: '#a78bfa',
            bg: bIdx % 2 === 0 ? 'rgba(167,139,250,0.10)' : 'rgba(129,140,248,0.12)',
            weight: 1
          });
        }
        segs.push({ type: 'ack', label: `ACK (DATA${bIdx + 1} 应答)`, short: 'ACK', sda: 0, sclMode: 'pulse', color: '#10b981', bg: 'rgba(16,185,129,0.14)', weight: 1.05 });
      });

      segs.push({ type: 'stop', label: 'STOP 条件 (SCL=1 时 SDA 上升)', short: 'P', sda: 1, sclMode: 'high', color: '#fb7185', bg: 'rgba(251,113,133,0.16)', weight: 1.1 });
      segs.push({ type: 'idle', label: 'IDLE', short: 'IDLE', sda: 1, sclMode: 'high', color: '#64748b', bg: 'rgba(100,116,139,0.06)', weight: 0.9 });

      const totalWeight = segs.reduce((acc, s) => acc + s.weight, 0);
      const minComfortW = Math.max(viewW, segs.length * 28);
      currentContentWidth = minComfortW * zoom;
      clampPan();
      const unitW = currentContentWidth / totalWeight;

      const topOff = padT + 28;
      const laneH = (viewH - 46) / 2;
      const sclY = { high: topOff + laneH * 0.24, low: topOff + laneH * 0.78, mid: topOff + laneH * 0.51 };
      const sdaY = { high: topOff + laneH + laneH * 0.24, low: topOff + laneH + laneH * 0.78, mid: topOff + laneH + laneH * 0.51 };

      drawChannelLabel('SCL', 'Clock', sclY.mid, '#38bdf8', padL);
      drawChannelLabel('SDA', 'Data', sdaY.mid, '#facc15', padL);

      ctx.save();
      ctx.beginPath();
      ctx.rect(padL, padT, viewW, viewH);
      ctx.clip();

      const sclPts = [];
      const sdaPts = [];
      let curX = padL + panX;
      hitSegments = [];

      // Lane divider
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, topOff + laneH);
      ctx.lineTo(padL + viewW, topOff + laneH);
      ctx.stroke();

      for (let i = 0; i < segs.length; i++) {
        const seg = segs[i];
        const w = seg.weight * unitW;
        const x0 = curX;
        const x1 = curX + w;
        const cx = (x0 + x1) / 2;

        // Shading
        ctx.fillStyle = seg.bg;
        ctx.fillRect(x0, topOff - 4, w, laneH * 2 + 8);

        // Divider
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.15)';
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(x0, topOff - 4);
        ctx.lineTo(x0, topOff + laneH * 2 + 4);
        ctx.stroke();
        ctx.setLineDash([]);

        // Header label
        ctx.fillStyle = seg.color;
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(seg.short, cx, padT + 13);

        // Bottom bit value
        if (seg.type !== 'idle' && seg.type !== 'start' && seg.type !== 'stop') {
          ctx.fillStyle = seg.sda ? '#fef08a' : '#94a3b8';
          ctx.font = 'bold 10px "JetBrains Mono", monospace';
          ctx.fillText(String(seg.sda), cx, topOff + laneH * 2 + 11);
        } else if (seg.type === 'start') {
          ctx.fillStyle = '#10b981';
          ctx.font = 'bold 10px "JetBrains Mono", monospace';
          ctx.fillText('↓', cx, topOff + laneH * 2 + 11);
        } else if (seg.type === 'stop') {
          ctx.fillStyle = '#fb7185';
          ctx.font = 'bold 10px "JetBrains Mono", monospace';
          ctx.fillText('↑', cx, topOff + laneH * 2 + 11);
        }

        // Wave points
        if (seg.type === 'start') {
          sclPts.push({ x: x0, y: sclY.high }, { x: x1, y: sclY.high });
          sdaPts.push({ x: x0, y: sdaY.high }, { x: cx, y: sdaY.high }, { x: cx, y: sdaY.low }, { x: x1, y: sdaY.low });
        } else if (seg.type === 'stop') {
          sclPts.push({ x: x0, y: sclY.low }, { x: x0 + w * 0.25, y: sclY.low }, { x: x0 + w * 0.25, y: sclY.high }, { x: x1, y: sclY.high });
          sdaPts.push({ x: x0, y: sdaY.low }, { x: cx + w * 0.08, y: sdaY.low }, { x: cx + w * 0.08, y: sdaY.high }, { x: x1, y: sdaY.high });
        } else if (seg.sclMode === 'high') {
          sclPts.push({ x: x0, y: sclY.high }, { x: x1, y: sclY.high });
          const sy = seg.sda ? sdaY.high : sdaY.low;
          sdaPts.push({ x: x0, y: sy }, { x: x1, y: sy });
        } else {
          // SCL pulse: low 0..0.25, high 0.25..0.75, low 0.75..1.0
          sclPts.push(
            { x: x0, y: sclY.low },
            { x: x0 + w * 0.24, y: sclY.low },
            { x: x0 + w * 0.24, y: sclY.high },
            { x: x0 + w * 0.76, y: sclY.high },
            { x: x0 + w * 0.76, y: sclY.low },
            { x: x1, y: sclY.low }
          );
          const sy = seg.sda ? sdaY.high : sdaY.low;
          sdaPts.push({ x: x0, y: sy }, { x: x1, y: sy });
        }

        hitSegments.push({
          x0,
          x1,
          info: `I2C · ${seg.label} · SDA=${seg.sda}`
        });

        curX = x1;
      }

      drawDigitalWave(sclPts, '#38bdf8', 'rgba(56, 189, 248, 0.6)');
      drawDigitalWave(sdaPts, '#facc15', 'rgba(250, 204, 21, 0.55)');

      ctx.restore();
    }

    function draw() {
      if (!ctx || width === 0 || height === 0) return;
      const padL = 78;
      const padR = 24;
      const padT = 18;
      const padB = 26;
      const viewW = Math.max(80, width - padL - padR);
      const viewH = Math.max(100, height - padT - padB);

      drawBackground(padL, padT, viewW, viewH);

      if (activeTab === 'uart') {
        drawUart(padL, padT, viewW, viewH);
      } else if (activeTab === 'spi') {
        drawSpi(padL, padT, viewW, viewH);
      } else {
        drawI2c(padL, padT, viewW, viewH);
      }

      const hovered = drawHoverOverlay(padL, padT, viewW, viewH);
      if (hovered) {
        setHoverInfo(hovered.info);
      } else {
        setHoverInfo('悬停波形查看位定义与电平 · 拖动平移时序');
      }
      updateZoomLabel();
    }

    function setTab(tab) {
      if (!['uart', 'spi', 'i2c'].includes(tab)) return;
      activeTab = tab;
      panX = 0;

      document.querySelectorAll('.proto-tab-btn').forEach(btn => {
        const isActive = btn.dataset.ptab === tab;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
        if (isActive) {
          btn.className = 'proto-tab-btn active px-4 py-1.5 rounded-xl text-sm font-semibold transition-all bg-white dark:bg-slate-700 text-sky-600 dark:text-sky-300 shadow-xs';
        } else {
          btn.className = 'proto-tab-btn px-4 py-1.5 rounded-xl text-sm font-semibold transition-all text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200';
        }
      });

      const panels = {
        uart: document.getElementById('proto-uart-controls'),
        spi: document.getElementById('proto-spi-controls'),
        i2c: document.getElementById('proto-i2c-controls')
      };
      Object.keys(panels).forEach(key => {
        if (panels[key]) panels[key].classList.toggle('hidden', key !== tab);
      });

      draw();
    }

    function zoomBy(delta) {
      zoom = clamp(Math.round((zoom + delta) * 10) / 10, MIN_ZOOM, MAX_ZOOM);
      clampPan();
      draw();
    }

    function resetZoom() {
      zoom = 1.0;
      panX = 0;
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

    function bindInputRedraw(id, evt) {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener(evt, draw);
    }

    function init() {
      wrap = document.getElementById('proto-canvas-wrap');
      canvas = document.getElementById('proto-canvas');
      if (!wrap || !canvas) return;
      ctx = canvas.getContext('2d');

      document.querySelectorAll('.proto-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          setTab(btn.dataset.ptab);
        });
      });

      bindInputRedraw('proto-uart-data', 'input');
      bindInputRedraw('proto-uart-baud', 'change');
      bindInputRedraw('proto-uart-bits', 'change');
      bindInputRedraw('proto-uart-parity', 'change');
      bindInputRedraw('proto-uart-stop', 'change');

      bindInputRedraw('proto-spi-mosi', 'input');
      bindInputRedraw('proto-spi-miso', 'input');
      bindInputRedraw('proto-spi-cpol', 'change');
      bindInputRedraw('proto-spi-cpha', 'change');

      bindInputRedraw('proto-i2c-addr', 'input');
      bindInputRedraw('proto-i2c-rw', 'change');
      bindInputRedraw('proto-i2c-data', 'input');

      canvas.style.cursor = 'crosshair';

      canvas.addEventListener('pointerdown', e => {
        isDragging = true;
        dragStartX = e.clientX;
        dragStartPan = panX;
        canvas.style.cursor = 'grabbing';
        if (canvas.setPointerCapture) {
          try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
        }
      });

      canvas.addEventListener('pointermove', e => {
        const rect = canvas.getBoundingClientRect();
        hoverX = e.clientX - rect.left;
        hoverY = e.clientY - rect.top;
        if (isDragging) {
          panX = dragStartPan + (e.clientX - dragStartX);
          clampPan();
        }
        draw();
      });

      const endDrag = e => {
        if (!isDragging) return;
        isDragging = false;
        canvas.style.cursor = 'crosshair';
        if (canvas.releasePointerCapture) {
          try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
        }
      };
      canvas.addEventListener('pointerup', endDrag);
      canvas.addEventListener('pointercancel', endDrag);
      canvas.addEventListener('pointerleave', () => {
        if (!isDragging) {
          hoverX = -1;
          hoverY = -1;
          draw();
        }
      });

      canvas.addEventListener('wheel', e => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          zoomBy(e.deltaY < 0 ? 0.2 : -0.2);
        }
      }, { passive: false });

      setTab('uart');
      resize();
    }

    function onShow() {
      resize();
    }

    function cleanup() {
      isDragging = false;
    }

    return { init, onShow, cleanup, resize, setTab, zoomBy, resetZoom };
  })();

  global.ProtocolLab = ProtocolLab;
  Lab.register('protocol', {
    init: ProtocolLab.init,
    mount: ProtocolLab.onShow,
    unmount: ProtocolLab.cleanup,
    resize: ProtocolLab.resize
  });
})(window);
