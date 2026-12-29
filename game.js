(() => {
  "use strict";

  const CANVAS_WIDTH = 1280;
  const CANVAS_HEIGHT = 720;

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  // Preload placeholder SVG assets (fallback drawing is used if unavailable)
  const assets = {
    boat: loadImage("assets/boat.svg"),
    survivor: loadImage("assets/survivor.svg"),
    debris: loadImage("assets/debris.svg"),
  };

  function loadImage(src) {
    const img = new Image();
    img.src = src;
    return img;
  }

  // Game state
  const state = {
    mode: "title", // "title" | "playing" | "gameover"
    score: 0,
    rescued: 0,
    lives: 3,
    time: 0,
    spawnTimer: 0,
    debrisTimer: 0,
    lastTimestamp: 0,
    hitCooldown: 0,
  };

  // Player rescue boat
  const player = {
    x: 160,
    y: CANVAS_HEIGHT / 2,
    width: 64,
    height: 36,
    speed: 320,
    angle: 0,
  };

  // Safe dock zone on the left
  const safeZone = {
    x: 0,
    y: 0,
    width: 110,
    height: CANVAS_HEIGHT,
  };

  // Entity pools
  let survivors = [];
  let debrisList = [];
  let ripples = [];

  // Input tracking
  const keys = new Set();

  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " ", "enter"].includes(key)) {
      event.preventDefault();
    }
    keys.add(key);

    if ((key === "enter" || key === " ") && state.mode !== "playing") {
      startGame();
    }
  });

  window.addEventListener("keyup", (event) => {
    keys.delete(event.key.toLowerCase());
  });

  function initRipples() {
    ripples = [];
    for (let i = 0; i < 24; i++) {
      ripples.push({
        x: Math.random() * CANVAS_WIDTH,
        y: Math.random() * CANVAS_HEIGHT,
        length: 30 + Math.random() * 55,
        speed: 40 + Math.random() * 55,
        alpha: 0.08 + Math.random() * 0.14,
      });
    }
  }

  function startGame() {
    state.mode = "playing";
    state.score = 0;
    state.rescued = 0;
    state.lives = 3;
    state.time = 0;
    state.spawnTimer = 0.5;
    state.debrisTimer = 1.0;
    state.hitCooldown = 0;

    player.x = 180;
    player.y = CANVAS_HEIGHT / 2;
    player.angle = 0;

    survivors = [];
    debrisList = [];

    spawnSurvivor();
    spawnSurvivor();
  }

  function spawnSurvivor() {
    const radius = 20;
    survivors.push({
      x: 280 + Math.random() * (CANVAS_WIDTH - 360),
      y: 70 + Math.random() * (CANVAS_HEIGHT - 140),
      radius,
      bobOffset: Math.random() * Math.PI * 2,
    });
  }

  function spawnDebris() {
    const size = 34 + Math.random() * 20;
    debrisList.push({
      x: CANVAS_WIDTH + size,
      y: 60 + Math.random() * (CANVAS_HEIGHT - 120),
      size,
      speed: 140 + Math.random() * 140 + state.time * 1.5,
      rotation: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 1.8,
    });
  }

  function update(dt) {
    state.time += dt;

    // Animate water ripples in all modes
    for (const r of ripples) {
      r.x -= r.speed * dt;
      if (r.x + r.length < 0) {
        r.x = CANVAS_WIDTH + 20;
        r.y = Math.random() * CANVAS_HEIGHT;
      }
    }

    if (state.mode !== "playing") {
      return;
    }

    if (state.hitCooldown > 0) {
      state.hitCooldown = Math.max(0, state.hitCooldown - dt);
    }

    // Player movement
    let dx = 0;
    let dy = 0;
    if (keys.has("arrowleft") || keys.has("a")) dx -= 1;
    if (keys.has("arrowright") || keys.has("d")) dx += 1;
    if (keys.has("arrowup") || keys.has("w")) dy -= 1;
    if (keys.has("arrowdown") || keys.has("s")) dy += 1;

    if (dx !== 0 || dy !== 0) {
      const length = Math.hypot(dx, dy);
      dx /= length;
      dy /= length;
      player.x += dx * player.speed * dt;
      player.y += dy * player.speed * dt;
      player.angle = Math.atan2(dy, dx);
    }

    // Keep player inside canvas bounds
    const halfW = player.width / 2;
    const halfH = player.height / 2;
    player.x = Math.max(halfW, Math.min(CANVAS_WIDTH - halfW, player.x));
    player.y = Math.max(halfH, Math.min(CANVAS_HEIGHT - halfH, player.y));

    // Spawning
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0 && survivors.length < 5) {
      spawnSurvivor();
      state.spawnTimer = 2.6;
    }

    state.debrisTimer -= dt;
    if (state.debrisTimer <= 0) {
      spawnDebris();
      state.debrisTimer = Math.max(0.75, 1.8 - state.time * 0.015);
    }

    // Check survivor rescues
    for (let i = survivors.length - 1; i >= 0; i--) {
      const s = survivors[i];
      const dist = Math.hypot(player.x - s.x, player.y - s.y);
      if (dist < s.radius + 26) {
        survivors.splice(i, 1);
        state.rescued += 1;
        state.score += 100;
      }
    }

    // Update debris & check collisions
    for (let i = debrisList.length - 1; i >= 0; i--) {
      const d = debrisList[i];
      d.x -= d.speed * dt;
      d.rotation += d.spin * dt;

      if (d.x + d.size < 0) {
        debrisList.splice(i, 1);
        continue;
      }

      const dist = Math.hypot(player.x - d.x, player.y - d.y);
      if (state.hitCooldown <= 0 && dist < d.size * 0.45 + 20) {
        debrisList.splice(i, 1);
        state.lives -= 1;
        state.hitCooldown = 1.2;

        if (state.lives <= 0) {
          state.mode = "gameover";
        }
      }
    }
  }

  function drawWaterBackground() {
    const gradient = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
    gradient.addColorStop(0, "#174c70");
    gradient.addColorStop(0.5, "#113a58");
    gradient.addColorStop(1, "#0d2a42");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Subtle current lines
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    for (const r of ripples) {
      ctx.strokeStyle = `rgba(173, 216, 240, ${r.alpha})`;
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x + r.length, r.y);
      ctx.stroke();
    }
  }

  function drawSafeZone() {
    ctx.fillStyle = "#5c4b3b";
    ctx.fillRect(safeZone.x, safeZone.y, safeZone.width, safeZone.height);

    ctx.fillStyle = "#7a6450";
    for (let y = 0; y < CANVAS_HEIGHT; y += 64) {
      ctx.fillRect(0, y, safeZone.width - 8, 56);
    }

    ctx.strokeStyle = "#f4c95d";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(safeZone.width, 0);
    ctx.lineTo(safeZone.width, CANVAS_HEIGHT);
    ctx.stroke();

    ctx.save();
    ctx.translate(46, CANVAS_HEIGHT / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "#f0f6fc";
    ctx.font = "bold 20px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("SAFE DOCK", 0, 0);
    ctx.restore();
  }

  function drawSurvivors() {
    for (const s of survivors) {
      const bob = Math.sin(state.time * 4 + s.bobOffset) * 4;
      const drawY = s.y + bob;

      if (assets.survivor.complete && assets.survivor.naturalWidth > 0) {
        ctx.drawImage(assets.survivor, s.x - 22, drawY - 22, 44, 44);
      } else {
        // Fallback placeholder circle
        ctx.fillStyle = "#ff8c42";
        ctx.beginPath();
        ctx.arc(s.x, drawY, s.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }
  }

  function drawDebris() {
    for (const d of debrisList) {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rotation);

      if (assets.debris.complete && assets.debris.naturalWidth > 0) {
        ctx.drawImage(assets.debris, -d.size / 2, -d.size / 2, d.size, d.size);
      } else {
        ctx.fillStyle = "#4d5c66";
        ctx.fillRect(-d.size / 2, -d.size / 2, d.size, d.size);
        ctx.strokeStyle = "#2b363d";
        ctx.lineWidth = 2;
        ctx.strokeRect(-d.size / 2, -d.size / 2, d.size, d.size);
      }

      ctx.restore();
    }
  }

  function drawPlayer() {
    const blink = state.hitCooldown > 0 && Math.floor(state.time * 16) % 2 === 0;
    if (blink) return;

    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.angle);

    if (assets.boat.complete && assets.boat.naturalWidth > 0) {
      ctx.drawImage(assets.boat, -player.width / 2, -player.height / 2, player.width, player.height);
    } else {
      ctx.fillStyle = "#e63946";
      ctx.fillRect(-player.width / 2, -player.height / 2, player.width, player.height);
    }

    ctx.restore();
  }

  function drawHUD() {
    ctx.fillStyle = "rgba(11, 22, 34, 0.72)";
    ctx.fillRect(130, 18, 420, 46);

    ctx.fillStyle = "#f0f6fc";
    ctx.font = "bold 20px Segoe UI, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`Score: ${state.score}`, 148, 48);
    ctx.fillText(`Rescued: ${state.rescued}`, 290, 48);
    ctx.fillText(`Lives: ${state.lives}`, 445, 48);
  }

  function drawOverlay(title, subtitle, prompt) {
    ctx.fillStyle = "rgba(7, 18, 30, 0.68)";
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    ctx.textAlign = "center";
    ctx.fillStyle = "#f4c95d";
    ctx.font = "bold 64px Segoe UI, sans-serif";
    ctx.fillText(title, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 48);

    ctx.fillStyle = "#f0f6fc";
    ctx.font = "24px Segoe UI, sans-serif";
    ctx.fillText(subtitle, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 10);

    ctx.fillStyle = "#9ad1f5";
    ctx.font = "bold 22px Segoe UI, sans-serif";
    ctx.fillText(prompt, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 64);
  }

  function render() {
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    drawWaterBackground();
    drawSafeZone();
    drawSurvivors();
    drawDebris();
    drawPlayer();
    drawHUD();

    if (state.mode === "title") {
      drawOverlay(
        "FLOOD RESCUE",
        "Use WASD or Arrow Keys to steer the rescue boat and avoid debris.",
        "Press ENTER or SPACE to Start"
      );
    } else if (state.mode === "gameover") {
      drawOverlay(
        "GAME OVER",
        `Final Score: ${state.score}  |  Survivors Rescued: ${state.rescued}`,
        "Press ENTER or SPACE to Play Again"
      );
    }
  }

  function gameLoop(timestamp) {
    if (!state.lastTimestamp) {
      state.lastTimestamp = timestamp;
    }
    const dt = Math.min((timestamp - state.lastTimestamp) / 1000, 0.05);
    state.lastTimestamp = timestamp;

    update(dt);
    render();
    requestAnimationFrame(gameLoop);
  }

  initRipples();
  requestAnimationFrame(gameLoop);
})();
