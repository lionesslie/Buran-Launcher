(() => {
  const TOP_INSET = 36;
  const BOTTOM_INSET = 32;
  const MAX_FLAKES = 54;
  const BANK_SEGMENT = 8;
  const MELT_PER_SECOND = 0.002;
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
  let winterSeason = false;
  let seasonTimer = 0;

  const isWinter = () => [11, 0, 1].includes(new Date().getMonth());
  window.isSnowfallSeason = isWinter;

  function random(min, max) {
    return min + Math.random() * (max - min);
  }

  function createFlake(initial = false) {
    const layer = Math.floor(Math.random() * 3);
    const speeds = [[14, 25], [32, 48], [58, 82]];
    const speedScale = { slow: 0.55, normal: 1, fast: 1.65 }[snowfallSpeed] || 1;
    return {
      x: random(0, width),
      y: initial ? random(0, height) : random(-24, -4),
      size: Math.round(random(2, 5)),
      layer,
      speed: random(...speeds[layer]) * speedScale,
      drift: random(-7, 7),
      sway: random(3, 9),
      phase: random(0, Math.PI * 2),
      alpha: random(0.24, 0.62),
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
    const size = flake.size;
    const pixel = size >= 4 ? 1.5 : 1;
    context.fillStyle = `rgba(238, 245, 250, ${flake.alpha})`;
    if (flake.sprite === 0) {
      context.fillRect(Math.round(flake.x), Math.round(flake.y), pixel, pixel);
      if (size >= 4) {
        context.fillRect(Math.round(flake.x - pixel), Math.round(flake.y), pixel, pixel);
        context.fillRect(Math.round(flake.x + pixel), Math.round(flake.y), pixel, pixel);
        context.fillRect(Math.round(flake.x), Math.round(flake.y - pixel), pixel, pixel);
        context.fillRect(Math.round(flake.x), Math.round(flake.y + pixel), pixel, pixel);
      }
    } else if (flake.sprite === 1) {
      context.fillRect(Math.round(flake.x - pixel), Math.round(flake.y), pixel * 3, pixel);
      context.fillRect(Math.round(flake.x), Math.round(flake.y - pixel), pixel, pixel * 3);
      if (size >= 4) {
        context.fillRect(Math.round(flake.x - pixel), Math.round(flake.y - pixel), pixel, pixel);
        context.fillRect(Math.round(flake.x + pixel), Math.round(flake.y + pixel), pixel, pixel);
      }
    } else {
      context.fillRect(Math.round(flake.x), Math.round(flake.y), pixel * 2, pixel * 2);
      context.fillRect(Math.round(flake.x - pixel * 2), Math.round(flake.y + pixel), pixel, pixel);
      context.fillRect(Math.round(flake.x + pixel * 2), Math.round(flake.y + pixel), pixel, pixel);
    }
  }

  function drawSnowBank(delta) {
    if (!snowBank.length) return false;
    let remaining = false;
    for (let i = 0; i < snowBank.length; i++) {
      if (snowBank[i] > 0) snowBank[i] = Math.max(0, snowBank[i] - MELT_PER_SECOND * delta);
      if (snowBank[i] > 0) remaining = true;
    }
    context.fillStyle = 'rgba(226, 237, 246, 0.5)';
    context.beginPath();
    context.moveTo(0, height);
    snowBank.forEach((depth, i) => context.lineTo(Math.min(width, i * BANK_SEGMENT), height - Math.min(depth, 10)));
    context.lineTo(width, height);
    context.closePath();
    context.fill();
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
        flake.phase += delta * 0.8;
        flake.x += (flake.drift + Math.sin(flake.phase) * flake.sway) * delta;
        flake.y += flake.speed * delta;
        if (flake.y >= height) {
          const index = Math.max(0, Math.min(snowBank.length - 1, Math.floor(flake.x / BANK_SEGMENT)));
          snowBank[index] = Math.min(10, snowBank[index] + random(0.16, 0.3));
          Object.assign(flake, createFlake());
          continue;
        }
        drawSprite(flake);
        if (flake.x < -12 || flake.x > width + 12) Object.assign(flake, createFlake());
      }
    }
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

  window.setSnowfallSpeed = function (value) {
    snowfallSpeed = ['slow', 'normal', 'fast'].includes(value) ? value : 'normal';
    const speeds = [[14, 25], [32, 48], [58, 82]];
    const speedScale = { slow: 0.55, normal: 1, fast: 1.65 }[snowfallSpeed];
    for (const flake of flakes) flake.speed = random(...speeds[flake.layer]) * speedScale;
  };

  refreshSeason();
  seasonTimer = window.setInterval(refreshSeason, 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else refreshSeason();
  });
})();
