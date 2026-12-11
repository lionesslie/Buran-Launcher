(() => {
  const TOP_INSET = 36;
  const BOTTOM_INSET = 32;
  const MAX_FLAKES = 54;
  const BANK_SEGMENT = 8;
  const MELT_PER_SECOND = 0.002;
  const SNOW_SPREAD_PER_SECOND = 0.16;
  const CURSOR_RADIUS = 46;
  let canvas = null;
  let context = null;
  let flakes = [];
  let snowBank = [];
  let width = 0;
  let height = 0;
  let pixelRatio = 1;
  let frame = 0;
  let lastTime = 0;
  let settingEnabled = true;
  let snowfallSpeed = 'normal';
  let customSnowSpeed = 75;
  let winterSeason = false;
  let seasonTimer = 0;
  const cursor = { active: false, x: 0, y: 0, direction: 0, speed: 0, movedAt: 0 };

  const isWinter = () => [11, 0, 1].includes(new Date().getMonth());
  window.isSnowfallSeason = isWinter;

  function random(min, max) {
    return min + Math.random() * (max - min);
  }

  function flakeSpeed(layer) {
    const ranges = [[14, 25], [32, 48], [58, 82]];
    const presetScale = { slow: 0.55, normal: 1, fast: 1.65 }[snowfallSpeed];
    const scale = snowfallSpeed === 'custom' ? customSnowSpeed / 75 : presetScale;
    return random(...ranges[layer]) * scale;
  }

  function createFlake(initial = false) {
    const layer = Math.floor(Math.random() * 3);
    return {
      x: random(0, width),
      y: initial ? random(0, height) : random(-24, -4),
      size: layer === 0 ? random(1.1, 1.9) : layer === 1 ? random(1.8, 3.1) : random(2.8, 4.4),
      layer,
      speed: flakeSpeed(layer),
      drift: random(-5, 5),
      sway: layer === 0 ? random(2, 5) : random(4, 10),
      phase: random(0, Math.PI * 2),
      rotation: random(0, Math.PI * 2),
      rotationSpeed: random(-0.65, 0.65),
      alpha: layer === 0 ? random(0.2, 0.38) : random(0.3, 0.66),
      sprite: Math.floor(random(0, 3))
    };
  }

  function resize() {
    if (!canvas) return;
    const oldWidth = width;
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = Math.max(1, window.innerHeight - TOP_INSET - BOTTOM_INSET);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    context = canvas.getContext('2d');
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    canvas.style.top = `${TOP_INSET}px`;
    canvas.style.bottom = `${BOTTOM_INSET}px`;
    const segmentCount = Math.ceil(width / BANK_SEGMENT);
    if (!snowBank.length) snowBank = Array(segmentCount).fill(0);
    else if (oldWidth && oldWidth !== width) {
      const old = snowBank;
      snowBank = Array(segmentCount).fill(0).map((_, i) => old[Math.min(old.length - 1, Math.floor(i * old.length / segmentCount))] || 0);
    }
    if (flakes.length) flakes.forEach(flake => { flake.x = Math.min(flake.x, width); });
  }

  function drawSprite(flake) {
    context.save();
    context.translate(flake.x, flake.y);
    context.rotate(flake.rotation);
    context.globalAlpha = flake.alpha;
    context.fillStyle = '#f2f7fb';
    context.strokeStyle = '#f2f7fb';
    context.lineWidth = Math.max(0.65, flake.size * 0.22);
    context.lineCap = 'round';

    if (flake.layer === 0 || flake.sprite === 0) {
      context.beginPath();
      context.arc(0, 0, Math.max(0.7, flake.size * 0.42), 0, Math.PI * 2);
      context.fill();
    } else {
      const arm = flake.size * 1.05;
      context.beginPath();
      for (let spoke = 0; spoke < 3; spoke++) {
        const angle = spoke * Math.PI / 3;
        const dx = Math.cos(angle) * arm;
        const dy = Math.sin(angle) * arm;
        context.moveTo(-dx, -dy);
        context.lineTo(dx, dy);
        if (flake.size >= 2.6) {
          for (const side of [-1, 1]) {
            const branchX = Math.cos(angle) * arm * 0.48;
            const branchY = Math.sin(angle) * arm * 0.48;
            const branchAngle = angle + side * 0.72;
            context.moveTo(branchX, branchY);
            context.lineTo(branchX - Math.cos(branchAngle) * arm * 0.34, branchY - Math.sin(branchAngle) * arm * 0.34);
            context.moveTo(-branchX, -branchY);
            context.lineTo(-branchX + Math.cos(branchAngle) * arm * 0.34, -branchY + Math.sin(branchAngle) * arm * 0.34);
          }
        }
      }
      context.stroke();
      context.beginPath();
      context.arc(0, 0, Math.max(0.45, flake.size * 0.13), 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  function applyCursorSnowPhysics(delta) {
    if (!cursor.active || !snowBank.length) return;
    if (performance.now() - cursor.movedAt > 1800) {
      cursor.active = false;
      return;
    }
    const original = snowBank;
    const changes = Array(original.length).fill(0);
    const movement = Math.min(1, cursor.speed / 1200);
    const seconds = Math.min(delta, 0.05);
    let movedAny = false;

    for (let i = 0; i < original.length; i++) {
      const depth = original[i];
      if (depth < 0.2) continue;
      const centerX = (i + 0.5) * BANK_SEGMENT;
      const offset = centerX - cursor.x;
      const distance = Math.abs(offset);
      if (distance >= CURSOR_RADIUS) continue;
      const surfaceY = height - Math.min(depth, height);
      const verticalOverlap = Math.max(0, Math.min(1, (cursor.y + CURSOR_RADIUS - surfaceY) / (CURSOR_RADIUS * 1.6)));
      if (!verticalOverlap) continue;

      const radial = 1 - distance / CURSOR_RADIUS;
      const contact = radial * radial * verticalOverlap;
      const fraction = Math.min(0.14, (0.018 + movement * 0.11) * contact * seconds * 60);
      const displaced = Math.min(depth, depth * fraction);
      if (displaced < 0.005) continue;

      changes[i] -= displaced;
      const pushDirection = cursor.direction || (offset < 0 ? -1 : 1);
      const shoveDistance = cursor.direction ? CURSOR_RADIUS * 0.9 : CURSOR_RADIUS * 0.72;
      const targetX = Math.max(0, Math.min(width - 1, cursor.x + pushDirection * shoveDistance));
      const target = Math.max(0, Math.min(original.length - 1, Math.floor(targetX / BANK_SEGMENT)));
      const deposits = [[target, 0.58], [target - 1, 0.21], [target + 1, 0.21]]
        .filter(([index]) => index >= 0 && index < original.length);
      const weight = deposits.reduce((total, [, part]) => total + part, 0);
      deposits.forEach(([index, part]) => { changes[index] += displaced * part / weight; });
      movedAny = true;
    }

    if (movedAny) {
      for (let i = 0; i < original.length; i++) snowBank[i] = Math.max(0, original[i] + changes[i]);
    }
  }

  function drawSnowBank(delta) {
    if (!snowBank.length) return false;
    let remaining = false;
    for (let i = 0; i < snowBank.length; i++) {
      if (snowBank[i] > 0) snowBank[i] = Math.max(0, snowBank[i] - MELT_PER_SECOND * delta);
      if (snowBank[i] > 0) remaining = true;
    }
    // Snow slowly settles into nearby segments, softening sharp piles without losing volume.
    const spread = Math.min(0.02, SNOW_SPREAD_PER_SECOND * delta);
    const beforeSpread = snowBank.slice();
    for (let i = 0; i < beforeSpread.length - 1; i++) {
      const transfer = (beforeSpread[i] - beforeSpread[i + 1]) * spread;
      snowBank[i] -= transfer;
      snowBank[i + 1] += transfer;
    }

    context.fillStyle = 'rgba(226, 237, 246, 0.58)';
    context.beginPath();
    context.moveTo(0, height);
    const points = snowBank.map((depth, i) => ({
      x: Math.min(width, i * BANK_SEGMENT),
      y: height - Math.min(depth, height)
    }));
    if (points.length) {
      context.lineTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        const midpointX = (points[i - 1].x + points[i].x) / 2;
        const midpointY = (points[i - 1].y + points[i].y) / 2;
        context.quadraticCurveTo(points[i - 1].x, points[i - 1].y, midpointX, midpointY);
      }
      const last = points[points.length - 1];
      context.quadraticCurveTo(last.x, last.y, width, last.y);
    }
    context.lineTo(width, height);
    context.closePath();
    context.fill();
    if (points.length) {
      context.beginPath();
      context.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        const midpointX = (points[i - 1].x + points[i].x) / 2;
        const midpointY = (points[i - 1].y + points[i].y) / 2;
        context.quadraticCurveTo(points[i - 1].x, points[i - 1].y, midpointX, midpointY);
      }
      const last = points[points.length - 1];
      context.quadraticCurveTo(last.x, last.y, width, last.y);
      context.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      context.lineWidth = 1;
      context.lineCap = 'round';
      context.stroke();
    }

    return remaining;
  }

  function animate(time) {
    frame = 0;
    if (!context || document.hidden) return;
    const delta = lastTime ? Math.min((time - lastTime) / 1000, 0.05) : 0;
    lastTime = time;
    context.clearRect(0, 0, width, height);
    const snowing = settingEnabled && winterSeason;
    if (snowing) {
      for (const flake of flakes) {
        flake.phase += delta * 0.7;
        flake.rotation += flake.rotationSpeed * delta;
        flake.x += (flake.drift + Math.sin(flake.phase) * flake.sway) * delta;
        flake.y += flake.speed * delta;
        const index = Math.max(0, Math.min(snowBank.length - 1, Math.floor(flake.x / BANK_SEGMENT)));
        const snowSurface = height - Math.min(snowBank[index] || 0, height);
        if (flake.y + flake.size >= snowSurface) {
          const accumulation = random(0.16, 0.3);
          const speedBoost = snowfallSpeed === 'fast' ? 3 : snowfallSpeed === 'custom' ? Math.min(12, Math.max(1, customSnowSpeed / 75)) : 1;
          const deposit = accumulation * speedBoost;
          snowBank[index] += deposit * 0.58;
          if (index > 0) snowBank[index - 1] += deposit * 0.21;
          if (index + 1 < snowBank.length) snowBank[index + 1] += deposit * 0.21;
          Object.assign(flake, createFlake());
          continue;
        }
        drawSprite(flake);
        if (flake.x < -12 || flake.x > width + 12) Object.assign(flake, createFlake());
      }
    }
    applyCursorSnowPhysics(delta);
    const hasSnow = drawSnowBank(delta);
    if (snowing || hasSnow) frame = requestAnimationFrame(animate);
    else if (canvas) canvas.hidden = true;
  }

  function stop(clear = false) {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    lastTime = 0;
    if (clear && context) context.clearRect(0, 0, width, height);
  }

  function refreshSeason() {
    const nowWinter = isWinter();
    const changed = nowWinter !== winterSeason;
    winterSeason = nowWinter;
    const checkbox = document.querySelector('#s-snowfall');
    if (checkbox) {
      checkbox.disabled = !winterSeason;
      checkbox.title = winterSeason ? '' : 'Kar efekti yalnızca kış aylarında kullanılabilir.';
    }
    if (changed || settingEnabled) updateAnimation();
  }

  function updateAnimation() {
    if (!canvas && !(settingEnabled && winterSeason)) return;
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'snowfall-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      document.body.appendChild(canvas);
      window.addEventListener('resize', resize, { passive: true });
      resize();
      document.addEventListener('pointermove', event => {
        if (event.pointerType === 'touch') return;
        const rect = canvas.getBoundingClientRect();
        const x = Math.max(0, Math.min(width, event.clientX - rect.left));
        const y = Math.max(0, Math.min(height, event.clientY - rect.top));
        const now = performance.now();
        const elapsed = Math.max(0.008, (now - cursor.movedAt) / 1000);
        const dx = x - cursor.x;
        cursor.direction = Math.sign(dx) || cursor.direction;
        cursor.speed = Math.min(1800, Math.abs(dx) / elapsed);
        cursor.x = x;
        cursor.y = y;
        cursor.movedAt = now;
        cursor.active = true;
        if (snowBank.some(depth => depth > 0) && !frame) frame = requestAnimationFrame(animate);
      }, { passive: true });
      window.addEventListener('blur', () => { cursor.active = false; });
    }
    if (!flakes.length) flakes = Array.from({ length: MAX_FLAKES }, () => createFlake(true));
    const shouldAnimate = (settingEnabled && winterSeason) || snowBank.some(depth => depth > 0);
    canvas.hidden = !shouldAnimate;
    if (!document.hidden && !frame && shouldAnimate) frame = requestAnimationFrame(animate);
  }

  window.setSnowfallEnabled = function (value) {
    settingEnabled = Boolean(value);
    updateAnimation();
  };

  window.setSnowfallSpeed = function (value, customValue = customSnowSpeed) {
    snowfallSpeed = ['slow', 'normal', 'fast', 'custom'].includes(value) ? value : 'normal';
    customSnowSpeed = Math.max(1, Math.min(9999, Math.round(Number(customValue) || 75)));
    for (const flake of flakes) flake.speed = flakeSpeed(flake.layer);
    updateAnimation();
  };

  refreshSeason();
  seasonTimer = window.setInterval(refreshSeason, 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else refreshSeason();
  });
})();
