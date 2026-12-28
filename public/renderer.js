(function (global) {
  'use strict';

  const RAINBOW_COLORS = [
    '#00f5ff', // 0 Cyan
    '#ff2e93', // 1 Hot Pink
    '#ffe600', // 2 Yellow
    '#39ff14', // 3 Neon Green
    '#ff7b00', // 4 Orange
    '#b967ff', // 5 Violet
    '#00ffa2', // 6 Mint
    '#ff3b3b', // 7 Red
    '#4da6ff', // 8 Sky Blue
    '#ff66d9'  // 9 Magenta
  ];

  function hexToRgba(hex, alpha) {
    const clean = (hex || '#00f5ff').replace('#', '');
    const full = clean.length === 3
      ? clean.split('').map((c) => c + c).join('')
      : clean.padEnd(6, '0').slice(0, 6);
    const n = parseInt(full, 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function transformPoint(x, y, cfg) {
    let rx = x;
    let ry = y;
    const rot = ((Number(cfg.rotation) || 0) % 360 + 360) % 360;
    if (rot === 90) {
      rx = y;
      ry = 1 - x;
    } else if (rot === 180) {
      rx = 1 - x;
      ry = 1 - y;
    } else if (rot === 270) {
      rx = 1 - y;
      ry = x;
    }
    if (cfg.flipX) rx = 1 - rx;
    if (cfg.flipY) ry = 1 - ry;
    return { x: rx, y: ry };
  }

  function createTouchRenderer(canvas, options = {}) {
    const ctx = canvas.getContext('2d', { alpha: true });
    let config = {
      rotation: 90,
      flipX: false,
      flipY: false,
      delayMs: 50,
      color: '#00f5ff',
      fillAlpha: 0.22,
      radius: 34,
      strokeWidth: 5,
      opacity: 0.95,
      darkOutline: true,
      glow: true,
      tapRipple: true,
      rippleScale: 2.1,
      rippleDurationMs: 260,
      trailDurationMs: 160,
      trailWidth: 16,
      showSlotNumber: false,
      showAlignment: false,
      rainbowPerFinger: false
    };

    const queue = [];
    let activeTouches = [];
    const trails = new Map();
    const ripples = [];

    let width = 1920;
    let height = 1200;
    let dpr = 1;

    function resize() {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.round(rect.width || window.innerWidth));
      height = Math.max(1, Math.round(rect.height || window.innerHeight));
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function colorForSlot(slot) {
      if (config.rainbowPerFinger) {
        return RAINBOW_COLORS[((slot % RAINBOW_COLORS.length) + RAINBOW_COLORS.length) % RAINBOW_COLORS.length];
      }
      return config.color || '#00f5ff';
    }

    function setConfig(next) {
      config = { ...config, ...next };
    }

    function pushFrame(frame) {
      const delay = options.ignoreDelay ? 0 : Math.max(0, Number(config.delayMs) || 0);
      queue.push({
        deliverAt: performance.now() + delay,
        frame
      });
    }

    function applyFrame(frame, now) {
      const nextActive = [];
      const touches = frame.touches || [];
      for (const t of touches) {
        const pt = transformPoint(t.x, t.y, config);
        const col = colorForSlot(t.slot);
        const entry = { slot: t.slot, id: t.id, x: pt.x, y: pt.y, p: t.p, color: col };
        nextActive.push(entry);

        if ((config.trailDurationMs || 0) > 0) {
          let tr = trails.get(t.id);
          if (!tr) {
            tr = { color: col, points: [] };
            trails.set(t.id, tr);
          }
          tr.color = col;
          const pts = tr.points;
          const last = pts[pts.length - 1];
          if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 0.0012) {
            pts.push({ x: pt.x, y: pt.y, t: now });
          } else {
            last.t = now;
          }
        }
      }
      activeTouches = nextActive;

      if (config.tapRipple && frame.downs && frame.downs.length > 0) {
        for (const d of frame.downs) {
          const pt = transformPoint(d.x, d.y, config);
          ripples.push({
            x: pt.x,
            y: pt.y,
            color: colorForSlot(d.slot),
            bornAt: now
          });
        }
      }
    }

    function drawAlignmentOverlay(scale) {
      const pad = 14 * scale;
      const arm = 54 * scale;
      ctx.save();
      ctx.strokeStyle = 'rgba(0, 245, 255, 0.9)';
      ctx.lineWidth = Math.max(2, 4 * scale);

      ctx.save();
      ctx.setLineDash([12 * scale, 8 * scale]);
      ctx.strokeRect(2, 2, width - 4, height - 4);
      ctx.restore();

      ctx.lineWidth = Math.max(3, 6 * scale);
      const corners = [
        [pad, pad, 1, 1, 'TL'],
        [width - pad, pad, -1, 1, 'TR'],
        [pad, height - pad, 1, -1, 'BL'],
        [width - pad, height - pad, -1, -1, 'BR']
      ];
      ctx.font = `700 ${Math.max(12, Math.round(22 * scale))}px system-ui, sans-serif`;
      ctx.textBaseline = 'middle';

      for (const [cx, cy, dx, dy, label] of corners) {
        ctx.beginPath();
        ctx.moveTo(cx + dx * arm, cy);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx, cy + dy * arm);
        ctx.stroke();

        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.textAlign = dx > 0 ? 'left' : 'right';
        ctx.fillText(label, cx + dx * 16 * scale + 1, cy + dy * 24 * scale + 1);
        ctx.fillStyle = '#00f5ff';
        ctx.fillText(label, cx + dx * 16 * scale, cy + dy * 24 * scale);
      }

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = Math.max(1, 2 * scale);
      ctx.beginPath();
      ctx.moveTo(width / 2 - 28 * scale, height / 2);
      ctx.lineTo(width / 2 + 28 * scale, height / 2);
      ctx.moveTo(width / 2, height / 2 - 28 * scale);
      ctx.lineTo(width / 2, height / 2 + 28 * scale);
      ctx.stroke();
      ctx.restore();
    }

    function render(now) {
      while (queue.length > 0 && queue[0].deliverAt <= now) {
        const item = queue.shift();
        applyFrame(item.frame, now);
      }

      ctx.clearRect(0, 0, width, height);

      const scale = width / 1920;
      const opacity = Math.min(1, Math.max(0.05, Number(config.opacity) || 0.95));
      const baseRadius = (Number(config.radius) || 34) * scale;
      const strokeW = Math.max(1.5, (Number(config.strokeWidth) || 5) * scale);
      const trailDur = Math.max(0, Number(config.trailDurationMs) || 0);
      const trailW = Math.max(2, (Number(config.trailWidth) || 16) * scale);

      if (config.showAlignment) {
        drawAlignmentOverlay(scale);
      }

      if (trailDur > 0 && trails.size > 0) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const [id, tr] of trails.entries()) {
          while (tr.points.length > 0 && now - tr.points[0].t > trailDur) {
            tr.points.shift();
          }
          if (tr.points.length === 0) {
            trails.delete(id);
            continue;
          }
          if (tr.points.length < 2) continue;

          for (let i = 1; i < tr.points.length; i++) {
            const p0 = tr.points[i - 1];
            const p1 = tr.points[i];
            const age = (now - p1.t) / trailDur;
            const life = Math.max(0, 1 - age);
            const segW = Math.max(1, trailW * life);

            const x0 = p0.x * width;
            const y0 = p0.y * height;
            const x1 = p1.x * width;
            const y1 = p1.y * height;

            if (config.darkOutline) {
              ctx.strokeStyle = `rgba(0, 0, 0, ${(0.55 * life * opacity).toFixed(3)})`;
              ctx.lineWidth = segW + strokeW * 0.9;
              ctx.beginPath();
              ctx.moveTo(x0, y0);
              ctx.lineTo(x1, y1);
              ctx.stroke();
            }

            ctx.strokeStyle = hexToRgba(tr.color, 0.78 * life * opacity);
            ctx.lineWidth = segW;
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
            ctx.stroke();
          }
        }
        ctx.restore();
      } else if (trailDur === 0 && trails.size > 0) {
        trails.clear();
      }

      const rippleDur = Math.max(60, Number(config.rippleDurationMs) || 260);
      const rippleScale = Math.max(1.2, Number(config.rippleScale) || 2.1);
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        const progress = (now - rp.bornAt) / rippleDur;
        if (progress >= 1) {
          ripples.splice(i, 1);
          continue;
        }
        const eased = 1 - Math.pow(1 - progress, 3);
        const r = baseRadius * (0.85 + (rippleScale - 0.85) * eased);
        const a = (1 - progress) * opacity;
        const cx = rp.x * width;
        const cy = rp.y * height;

        ctx.save();
        if (config.darkOutline) {
          ctx.strokeStyle = `rgba(0, 0, 0, ${(0.65 * a).toFixed(3)})`;
          ctx.lineWidth = strokeW * (1.5 - 0.6 * progress) + 2 * scale;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.strokeStyle = hexToRgba(rp.color, 0.9 * a);
        ctx.lineWidth = Math.max(1, strokeW * (1.2 - 0.7 * progress));
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const t of activeTouches) {
        const cx = t.x * width;
        const cy = t.y * height;

        ctx.save();

        const fillA = Math.min(0.8, Math.max(0, Number(config.fillAlpha) || 0.22)) * opacity;
        if (fillA > 0) {
          ctx.fillStyle = hexToRgba(t.color, fillA);
          ctx.beginPath();
          ctx.arc(cx, cy, baseRadius, 0, Math.PI * 2);
          ctx.fill();
        }

        if (config.darkOutline) {
          ctx.strokeStyle = `rgba(0, 0, 0, ${(0.88 * opacity).toFixed(3)})`;
          ctx.lineWidth = strokeW + Math.max(3, 5.5 * scale);
          ctx.beginPath();
          ctx.arc(cx, cy, baseRadius, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (config.glow) {
          ctx.shadowColor = t.color;
          ctx.shadowBlur = Math.max(8, 18 * scale);
        }
        ctx.strokeStyle = hexToRgba(t.color, opacity);
        ctx.lineWidth = strokeW;
        ctx.beginPath();
        ctx.arc(cx, cy, baseRadius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.shadowBlur = 0;
        if (config.showSlotNumber) {
          const fontSize = Math.max(11, Math.round(baseRadius * 0.75));
          ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          if (config.darkOutline) {
            ctx.lineWidth = Math.max(2, 4 * scale);
            ctx.strokeStyle = `rgba(0, 0, 0, ${(0.9 * opacity).toFixed(3)})`;
            ctx.strokeText(String(t.slot + 1), cx, cy + 1);
          }
          ctx.fillStyle = `rgba(255, 255, 255, ${opacity})`;
          ctx.fillText(String(t.slot + 1), cx, cy + 1);
        } else {
          const dotR = Math.max(2.5, baseRadius * 0.19);
          if (config.darkOutline) {
            ctx.fillStyle = `rgba(0, 0, 0, ${(0.85 * opacity).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(cx, cy, dotR + Math.max(1.5, 2.2 * scale), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = `rgba(255, 255, 255, ${opacity})`;
          ctx.beginPath();
          ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      }

      requestAnimationFrame(render);
    }

    resize();
    window.addEventListener('resize', resize);
    requestAnimationFrame(render);

    return {
      setConfig,
      pushFrame,
      resize
    };
  }

  global.createTouchRenderer = createTouchRenderer;
})(window);
