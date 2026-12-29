(() => {
  "use strict";

  const CANVAS_WIDTH = 1280;
  const CANVAS_HEIGHT = 720;

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const restartBtn = document.getElementById("restartBtn");
  const playAgainBtn = document.getElementById("playAgainBtn");
  const muteBtn = document.getElementById("muteBtn");
  const sound = window.GameSound || null;
  let lastWarningSecond = -1;
  let boatSoundCooldown = 0;

  if (muteBtn && sound) {
    muteBtn.addEventListener("click", () => {
      const isMuted = sound.toggleMute();
      muteBtn.textContent = isMuted ? "Sound: OFF" : "Sound: ON";
      muteBtn.blur();
    });
  }

  function syncButtons() {
    if (restartBtn) {
      restartBtn.hidden = state.mode !== "playing";
    }
    if (playAgainBtn) {
      const showEndBtn = state.mode === "levelcomplete" || state.mode === "gameover";
      playAgainBtn.hidden = !showEndBtn;
      playAgainBtn.textContent = state.mode === "gameover" ? "Try Again" : "Play Again";
    }
  }

  if (restartBtn) {
    restartBtn.addEventListener("click", () => {
      startGame();
      restartBtn.blur();
    });
  }

  if (playAgainBtn) {
    playAgainBtn.addEventListener("click", () => {
      startGame();
      playAgainBtn.blur();
    });
  }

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
    mode: "title", // "title" | "playing" | "transition" | "levelcomplete" | "gameover"
    level: 1,
    score: 0,
    rescued: 0,
    lives: 3,
    time: 0,
    timeRemaining: 90,
    transitionTimer: 0,
    tutorialGoal: 3,
    gameOverReason: "", // "time" | "lives"
    spawnTimer: 0,
    debrisTimer: 0,
    timePenaltyTimer: 0,
    lastBonusText: "",
    lastTimestamp: 0,
    hitCooldown: 0,
  };

  // Player rescue boat
  const player = {
    x: 180,
    y: CANVAS_HEIGHT / 2,
    vx: 0,
    vy: 0,
    width: 64,
    height: 36,
    accel: 1200,
    maxSpeed: 330,
    drag: 4.5,
    angle: 0,
    wakeTimer: 0,
    carrying: 0,
    capacity: 3,
    fuel: 100,
    maxFuel: 100,
    fuelBurnRate: 2.8,
    fullMsgCooldown: 0,
  };

  let wakeParticles = [];
  let floatingMessages = [];
  let particles = [];
  let hudPulse = 0;

  function spawnBurst(x, y, color, count, speed = 130, size = 4.5) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = speed * (0.45 + Math.random() * 0.75);
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        size: size * (0.65 + Math.random() * 0.7),
        color,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
      });
    }
  }

  // Safe land & dock zone on the left
  const safeZone = {
    x: 0,
    y: 0,
    width: 145,
    height: CANVAS_HEIGHT,
  };

  // Flooded terrain patches (submerged sandbars / low ground)
  const floodedTerrain = [
    { x: 310, y: 150, rx: 115, ry: 68 },
    { x: 640, y: 540, rx: 150, ry: 74 },
    { x: 980, y: 210, rx: 120, ry: 80 },
    { x: 1080, y: 520, rx: 95, ry: 60 },
  ];

  // Rescue zones (buoyed pickup areas near flooded structures)
  const rescueZones = [
    { id: "A", x: 350, y: 185, r: 58 },
    { id: "B", x: 680, y: 515, r: 62 },
    { id: "C", x: 1010, y: 245, r: 60 },
  ];

  // Damaged structures (half-submerged buildings)
  const structures = [
    { x: 255, y: 78, w: 96, h: 66, roof: "#8d493a", tilt: -0.04, damaged: true },
    { x: 560, y: 530, w: 112, h: 74, roof: "#6c584c", tilt: 0.05, damaged: true },
    { x: 930, y: 105, w: 108, h: 70, roof: "#7f5539", tilt: -0.03, damaged: true },
    { x: 1045, y: 495, w: 84, h: 62, roof: "#5c677d", tilt: 0.06, damaged: true },
  ];

  // Static obstacles (fallen trees, rocks, submerged posts)
  const staticObstacles = [
    { type: "rock", x: 475, y: 310, r: 22 },
    { type: "rock", x: 820, y: 375, r: 26 },
    { type: "log", x: 520, y: 135, w: 72, h: 16, angle: 0.25 },
    { type: "log", x: 865, y: 585, w: 80, h: 18, angle: -0.3 },
    { type: "post", x: 235, y: 455, r: 10 },
    { type: "post", x: 265, y: 495, r: 10 },
    { type: "post", x: 1165, y: 350, r: 12 },
  ];

  // Additional obstacles introduced in Level 2
  const level2Obstacles = [
    { type: "rock", x: 355, y: 430, r: 24 },
    { type: "rock", x: 645, y: 240, r: 28 },
    { type: "rock", x: 965, y: 420, r: 24 },
    { type: "log", x: 745, y: 175, w: 86, h: 18, angle: -0.4 },
    { type: "log", x: 470, y: 605, w: 84, h: 18, angle: 0.35 },
    { type: "log", x: 1085, y: 255, w: 74, h: 16, angle: 0.55 },
    { type: "post", x: 585, y: 395, r: 12 },
    { type: "post", x: 905, y: 255, r: 12 },
  ];

  // Environmental switches & barriers for Level 2
  const level2Switches = [
    {
      id: "S1",
      label: "NORTH GATE",
      x: 520,
      y: 265,
      r: 18,
      active: false,
      barrier: { x: 785, y: 155, w: 22, h: 175, openProgress: 0 },
    },
    {
      id: "S2",
      label: "SOUTH GATE",
      x: 415,
      y: 540,
      r: 18,
      active: false,
      barrier: { x: 785, y: 560, w: 22, h: 190, openProgress: 0 },
    },
  ];

  function resetLevel2Switches() {
    for (const sw of level2Switches) {
      sw.active = false;
      sw.barrier.openProgress = 0;
    }
  }

  function getActiveObstacles() {
    return state.level >= 2 ? staticObstacles.concat(level2Obstacles) : staticObstacles;
  }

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
      if (state.mode === "transition") {
        startLevel(2);
      } else {
        startGame();
      }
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

  function startLevel(level) {
    state.mode = "playing";
    state.level = level;
    state.time = 0;
    state.transitionTimer = 0;
    state.gameOverReason = "";
    state.timePenaltyTimer = 0;
    state.lastBonusText = "";
    state.hitCooldown = 0;
    lastWarningSecond = -1;
    boatSoundCooldown = 0;
    if (sound) {
      sound.unlock();
      sound.startMusic();
    }

    player.x = 200;
    player.y = CANVAS_HEIGHT / 2;
    player.vx = 0;
    player.vy = 0;
    player.angle = 0;
    player.wakeTimer = 0;
    player.carrying = 0;
    player.fuel = player.maxFuel;

    survivors = [];
    debrisList = [];
    wakeParticles = [];
    floatingMessages = [];
    particles = [];
    hudPulse = 0;

    if (level === 1) {
      state.score = 0;
      state.rescued = 0;
      state.lives = 3;
      state.timeRemaining = 90;
      state.tutorialGoal = 3;
      state.spawnTimer = 999;
      state.debrisTimer = 999;

      // Level 1 guided tutorial: simple, easy-to-reach resident placement
      survivors.push(
        { x: 350, y: 360, radius: 20, bobOffset: 0, waveSpeed: 4.5, pingTimer: 0 },
        { x: 420, y: 205, radius: 20, bobOffset: 1.4, waveSpeed: 5.0, pingTimer: 0.35 },
        { x: 640, y: 470, radius: 20, bobOffset: 2.8, waveSpeed: 4.2, pingTimer: 0.7 }
      );
    } else {
      // Level 2: 8 residents across the map with extra obstacles, switches & faster moving debris
      resetLevel2Switches();
      state.timeRemaining = 85;
      state.debrisTimer = 1.2;
      state.spawnTimer = 999;
      for (let i = 0; i < 8; i++) {
        spawnSurvivor();
      }
    }
  }

  function startGame() {
    startLevel(1);
  }

  const playerRadius = 22;

  function resolveCircleVsCircle(cx, cy, cr) {
    const dx = player.x - cx;
    const dy = player.y - cy;
    const dist = Math.hypot(dx, dy);
    const minDist = playerRadius + cr;
    if (dist < minDist) {
      const nx = dist > 0.0001 ? dx / dist : 1;
      const ny = dist > 0.0001 ? dy / dist : 0;
      const overlap = minDist - dist;
      player.x += nx * overlap;
      player.y += ny * overlap;

      const vn = player.vx * nx + player.vy * ny;
      if (vn < 0) {
        player.vx -= vn * nx;
        player.vy -= vn * ny;
      }
    }
  }

  function resolveCircleVsOBB(cx, cy, w, h, angle) {
    const cos = Math.cos(-angle);
    const sin = Math.sin(-angle);
    const dx = player.x - cx;
    const dy = player.y - cy;

    // Transform boat center into box local space
    const localX = dx * cos - dy * sin;
    const localY = dx * sin + dy * cos;

    const hw = w / 2;
    const hh = h / 2;
    const closestX = Math.max(-hw, Math.min(hw, localX));
    const closestY = Math.max(-hh, Math.min(hh, localY));

    const distX = localX - closestX;
    const distY = localY - closestY;
    const dist = Math.hypot(distX, distY);

    if (dist < playerRadius) {
      let lnx = 0;
      let lny = 0;
      let overlap = 0;

      if (dist > 0.0001) {
        lnx = distX / dist;
        lny = distY / dist;
        overlap = playerRadius - dist;
      } else {
        // Center is inside box; push out along shallowest axis
        const penX = hw - Math.abs(localX);
        const penY = hh - Math.abs(localY);
        if (penX < penY) {
          lnx = localX >= 0 ? 1 : -1;
          overlap = penX + playerRadius;
        } else {
          lny = localY >= 0 ? 1 : -1;
          overlap = penY + playerRadius;
        }
      }

      // Rotate normal back to world space
      const wCos = Math.cos(angle);
      const wSin = Math.sin(angle);
      const nx = lnx * wCos - lny * wSin;
      const ny = lnx * wSin + lny * wCos;

      player.x += nx * overlap;
      player.y += ny * overlap;

      const vn = player.vx * nx + player.vy * ny;
      if (vn < 0) {
        player.vx -= vn * nx;
        player.vy -= vn * ny;
      }
    }
  }

  function resolveSolidCollisions() {
    // Damaged buildings / structures
    for (const st of structures) {
      resolveCircleVsOBB(st.x + st.w / 2, st.y + st.h / 2, st.w, st.h, st.tilt);
    }

    // Static flooded obstacles (rocks, logs, posts)
    for (const obs of getActiveObstacles()) {
      if (obs.type === "rock" || obs.type === "post") {
        resolveCircleVsCircle(obs.x, obs.y, obs.r);
      } else if (obs.type === "log") {
        resolveCircleVsOBB(obs.x, obs.y, obs.w, obs.h, obs.angle);
      }
    }

    // Closed Level 2 barriers act as solid obstacles
    if (state.level >= 2) {
      for (const sw of level2Switches) {
        if (sw.barrier.openProgress < 0.85) {
          resolveCircleVsOBB(sw.barrier.x, sw.barrier.y, sw.barrier.w, sw.barrier.h, 0);
        }
      }
    }
  }

  function isPointClear(x, y, radius) {
    if (x < safeZone.width + radius + 16 || x > CANVAS_WIDTH - radius - 24) return false;
    if (y < radius + 24 || y > CANVAS_HEIGHT - radius - 24) return false;

    for (const st of structures) {
      const cx = st.x + st.w / 2;
      const cy = st.y + st.h / 2;
      if (Math.hypot(x - cx, y - cy) < Math.hypot(st.w, st.h) / 2 + radius + 12) {
        return false;
      }
    }

    for (const obs of getActiveObstacles()) {
      if (obs.type === "rock" || obs.type === "post") {
        if (Math.hypot(x - obs.x, y - obs.y) < obs.r + radius + 12) return false;
      } else if (obs.type === "log") {
        if (Math.hypot(x - obs.x, y - obs.y) < obs.w / 2 + radius + 12) return false;
      }
    }

    return true;
  }

  function spawnSurvivor() {
    const radius = 20;
    let x = 0;
    let y = 0;
    let placed = false;

    // Prefer spawning near rescue zones first
    for (let attempt = 0; attempt < 25; attempt++) {
      if (attempt < 12 && rescueZones.length > 0) {
        const z = rescueZones[Math.floor(Math.random() * rescueZones.length)];
        const angle = Math.random() * Math.PI * 2;
        const dist = Math.random() * (z.r - 12);
        x = z.x + Math.cos(angle) * dist;
        y = z.y + Math.sin(angle) * dist;
      } else {
        x = 240 + Math.random() * (CANVAS_WIDTH - 320);
        y = 64 + Math.random() * (CANVAS_HEIGHT - 128);
      }

      if (isPointClear(x, y, radius)) {
        placed = true;
        break;
      }
    }

    if (!placed) return;

    survivors.push({
      x,
      y,
      radius,
      bobOffset: Math.random() * Math.PI * 2,
      waveSpeed: 4 + Math.random() * 2.5,
      pingTimer: Math.random() * 1.5,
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

    if (state.mode === "transition") {
      state.transitionTimer -= dt;
      if (state.transitionTimer <= 0) {
        startLevel(2);
      }
      return;
    }

    if (state.mode !== "playing") {
      return;
    }

    // Countdown level timer & small deduction for wasted time
    state.timeRemaining = Math.max(0, state.timeRemaining - dt);
    state.timePenaltyTimer += dt;
    if (state.timePenaltyTimer >= 2) {
      state.timePenaltyTimer -= 2;
      state.score = Math.max(0, state.score - 5);
    }
    if (state.timeRemaining <= 10 && state.timeRemaining > 0) {
      const sec = Math.ceil(state.timeRemaining);
      if (sec !== lastWarningSecond) {
        lastWarningSecond = sec;
        if (sound) sound.warning();
      }
    }
    if (state.timeRemaining <= 0 && (survivors.length > 0 || player.carrying > 0)) {
      state.gameOverReason = "time";
      state.mode = "gameover";
      if (sound) sound.lose();
      return;
    }

    if (state.hitCooldown > 0) {
      state.hitCooldown = Math.max(0, state.hitCooldown - dt);
    }
    if (player.fullMsgCooldown > 0) {
      player.fullMsgCooldown = Math.max(0, player.fullMsgCooldown - dt);
    }

    // Smooth player movement with acceleration and water drag
    let ix = 0;
    let iy = 0;
    if (keys.has("arrowleft") || keys.has("a")) ix -= 1;
    if (keys.has("arrowright") || keys.has("d")) ix += 1;
    if (keys.has("arrowup") || keys.has("w")) iy -= 1;
    if (keys.has("arrowdown") || keys.has("s")) iy += 1;

    if (ix !== 0 || iy !== 0) {
      const length = Math.hypot(ix, iy);
      ix /= length;
      iy /= length;
      player.vx += ix * player.accel * dt;
      player.vy += iy * player.accel * dt;

      // Consume fuel strictly on movement input
      player.fuel = Math.max(0, player.fuel - player.fuelBurnRate * dt);
      boatSoundCooldown -= dt;
      if (boatSoundCooldown <= 0) {
        boatSoundCooldown = 0.12;
        if (sound) sound.boatMove();
      }
      if (player.fuel <= 0 && (survivors.length > 0 || player.carrying > 0)) {
        state.gameOverReason = "fuel";
        state.mode = "gameover";
        if (sound) sound.lose();
        return;
      }
    }

    // Apply water drag
    const damping = Math.exp(-player.drag * dt);
    player.vx *= damping;
    player.vy *= damping;

    // Clamp to max speed
    const speed = Math.hypot(player.vx, player.vy);
    if (speed > player.maxSpeed) {
      const scale = player.maxSpeed / speed;
      player.vx *= scale;
      player.vy *= scale;
    } else if (speed < 4 && ix === 0 && iy === 0) {
      player.vx = 0;
      player.vy = 0;
    }

    // Move boat
    player.x += player.vx * dt;
    player.y += player.vy * dt;

    // Resolve solid collisions with buildings, flooded objects, and obstacles
    resolveSolidCollisions();

    if (hudPulse > 0) {
      hudPulse = Math.max(0, hudPulse - dt * 2.5);
    }

    // Update burst particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
      }
    }

    // Activate Level 2 environmental switches & animate barriers
    if (state.level >= 2) {
      for (const sw of level2Switches) {
        if (!sw.active && Math.hypot(player.x - sw.x, player.y - sw.y) < sw.r + playerRadius + 4) {
          sw.active = true;
          spawnBurst(sw.x, sw.y, "#6ee7b7", 14, 150, 5);
          if (sound) sound.switchOpen();
          floatingMessages.push({
            x: sw.x,
            y: sw.y - 26,
            text: `${sw.label} OPENED!`,
            color: "#6ee7b7",
            life: 1.5,
            maxLife: 1.5,
          });
        }
        if (sw.active && sw.barrier.openProgress < 1) {
          sw.barrier.openProgress = Math.min(1, sw.barrier.openProgress + dt * 1.8);
        }
      }
    }

    // Smoothly rotate boat toward travel direction
    if (speed > 12) {
      const targetAngle = Math.atan2(player.vy, player.vx);
      let diff = targetAngle - player.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      player.angle += diff * Math.min(1, dt * 10);
    }

    // Stop cleanly at canvas boundaries and safe land shoreline
    const halfW = player.width / 2;
    const halfH = player.height / 2;
    const minWaterX = safeZone.width - 18 + playerRadius;
    if (player.x < minWaterX) {
      player.x = minWaterX;
      if (player.vx < 0) player.vx = 0;
    } else if (player.x > CANVAS_WIDTH - halfW) {
      player.x = CANVAS_WIDTH - halfW;
      if (player.vx > 0) player.vx = 0;
    }
    if (player.y < halfH) {
      player.y = halfH;
      if (player.vy < 0) player.vy = 0;
    } else if (player.y > CANVAS_HEIGHT - halfH) {
      player.y = CANVAS_HEIGHT - halfH;
      if (player.vy > 0) player.vy = 0;
    }

    // Emit wake foam particles when moving
    if (speed > 30) {
      player.wakeTimer -= dt;
      if (player.wakeTimer <= 0) {
        const sternX = player.x - Math.cos(player.angle) * (player.width * 0.45);
        const sternY = player.y - Math.sin(player.angle) * (player.width * 0.45);
        wakeParticles.push({
          x: sternX + (Math.random() - 0.5) * 6,
          y: sternY + (Math.random() - 0.5) * 6,
          radius: 5 + Math.random() * 4,
          alpha: 0.45,
          life: 0.6,
          maxLife: 0.6,
        });
        player.wakeTimer = 0.045;
      }
    }

    // Update wake particles
    for (let i = wakeParticles.length - 1; i >= 0; i--) {
      const p = wakeParticles[i];
      p.life -= dt;
      p.radius += 26 * dt;
      p.alpha = Math.max(0, (p.life / p.maxLife) * 0.42);
      if (p.life <= 0) {
        wakeParticles.splice(i, 1);
      }
    }

    // Spawning (Level 1 tutorial keeps obstacles minimal and residents fixed)
    if (state.level > 1) {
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
    }

    // Check survivor pickups (auto-pickup when boat reaches them)
    for (let i = survivors.length - 1; i >= 0; i--) {
      const s = survivors[i];
      s.pingTimer = (s.pingTimer + dt * 0.9) % 1;
      const dist = Math.hypot(player.x - s.x, player.y - s.y);
      if (dist < s.radius + playerRadius + 10) {
        if (player.carrying < player.capacity) {
          survivors.splice(i, 1);
          player.carrying += 1;
          state.score += 25;
          hudPulse = 1;
          spawnBurst(s.x, s.y, "#ffd166", 12, 125, 4.5);
          if (sound) sound.pickup();
          floatingMessages.push({
            x: player.x,
            y: player.y - 34,
            text: player.carrying === player.capacity ? "BOAT FULL! (+25)" : "ON BOARD! (+25)",
            color: player.carrying === player.capacity ? "#fbbf24" : "#6ee7b7",
            life: 1.3,
            maxLife: 1.3,
          });
        } else if (player.fullMsgCooldown <= 0) {
          player.fullMsgCooldown = 1.2;
          floatingMessages.push({
            x: player.x,
            y: player.y - 34,
            text: "BOAT FULL! UNLOAD FIRST",
            color: "#f87171",
            life: 1.1,
            maxLife: 1.1,
          });
        }
      }
    }

    // Check safe zone drop-off (unload carried residents at the dock)
    const atSafeDock =
      player.x <= safeZone.width + 62 &&
      player.y >= 220 &&
      player.y <= 500;
    if (player.carrying > 0 && atSafeDock) {
      const dropped = player.carrying;
      const fullBoatBonus = dropped === player.capacity ? 50 : 0;
      const points = dropped * 100 + fullBoatBonus;
      player.carrying = 0;
      state.rescued += dropped;
      state.score += points;
      hudPulse = 1;
      spawnBurst(player.x, player.y, "#6ee7b7", 16, 155, 5);
      spawnBurst(safeZone.width - 6, 360, "#f4c95d", 10, 110, 4);
      if (sound) sound.delivery();
      floatingMessages.push({
        x: player.x + 30,
        y: player.y - 36,
        text: fullBoatBonus > 0 ? `DELIVERED ${dropped}! +${points} (FULL BONUS)` : `DELIVERED ${dropped}! +${points}`,
        color: "#f4c95d",
        life: 1.5,
        maxLife: 1.5,
      });

      // Check level completion & award fast completion + fuel efficiency bonuses
      if (survivors.length === 0 && player.carrying === 0) {
        const timeBonus = Math.floor(state.timeRemaining) * 10;
        const fuelBonus = Math.floor(player.fuel) * 5;
        state.score += timeBonus + fuelBonus;
        state.lastBonusText = `Time Bonus +${timeBonus}  •  Fuel Bonus +${fuelBonus}`;
        if (state.level === 1) {
          state.mode = "transition";
          state.transitionTimer = 2.6;
          if (sound) sound.win();
        } else {
          state.mode = "levelcomplete";
          if (sound) sound.win();
        }
      }
    }

    // Update floating feedback messages
    for (let i = floatingMessages.length - 1; i >= 0; i--) {
      const msg = floatingMessages[i];
      msg.y -= 28 * dt;
      msg.life -= dt;
      if (msg.life <= 0) {
        floatingMessages.splice(i, 1);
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
        hudPulse = 1;
        spawnBurst(player.x, player.y, "#f87171", 14, 150, 5);
        if (sound) sound.hit();

        if (state.lives <= 0) {
          state.gameOverReason = "lives";
          state.mode = "gameover";
          if (sound) sound.lose();
        }
      }
    }
  }

  function drawWaterBackground() {
    const gradient = ctx.createLinearGradient(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    gradient.addColorStop(0, "#1c5d85");
    gradient.addColorStop(0.5, "#134263");
    gradient.addColorStop(1, "#0d2b44");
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

    // Subtle wave shimmer bands
    ctx.strokeStyle = "rgba(186, 230, 253, 0.09)";
    ctx.lineWidth = 2;
    for (let y = 70; y < CANVAS_HEIGHT; y += 110) {
      ctx.beginPath();
      for (let x = 0; x <= CANVAS_WIDTH; x += 64) {
        const wy = y + Math.sin(x * 0.012 + state.time * 2.2 + y * 0.05) * 6;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
  }

  function drawFloodedTerrain() {
    for (const patch of floodedTerrain) {
      // Shallow water ring
      ctx.fillStyle = "rgba(66, 138, 168, 0.35)";
      ctx.beginPath();
      ctx.ellipse(patch.x, patch.y, patch.rx + 18, patch.ry + 14, 0, 0, Math.PI * 2);
      ctx.fill();

      // Muddy submerged terrain
      ctx.fillStyle = "rgba(92, 107, 87, 0.55)";
      ctx.beginPath();
      ctx.ellipse(patch.x, patch.y, patch.rx, patch.ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Higher exposed patch
      ctx.fillStyle = "rgba(122, 138, 102, 0.65)";
      ctx.beginPath();
      ctx.ellipse(patch.x - 10, patch.y - 6, patch.rx * 0.6, patch.ry * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawSafeZone() {
    // Elevated safe land (grass + soil embankment)
    ctx.fillStyle = "#3f6a3e";
    ctx.fillRect(0, 0, safeZone.width - 28, safeZone.height);

    // Concrete/road strip on safe land
    ctx.fillStyle = "#4d565f";
    ctx.fillRect(16, 0, 56, safeZone.height);
    ctx.strokeStyle = "#d9c562";
    ctx.lineWidth = 3;
    ctx.setLineDash([22, 18]);
    ctx.beginPath();
    ctx.moveTo(44, 0);
    ctx.lineTo(44, safeZone.height);
    ctx.stroke();
    ctx.setLineDash([]);

    // Embankment shoreline edge
    ctx.fillStyle = "#8a7a5c";
    ctx.fillRect(safeZone.width - 30, 0, 14, safeZone.height);

    // Wooden rescue dock
    ctx.fillStyle = "#6e5239";
    ctx.fillRect(safeZone.width - 18, 250, 42, 220);
    ctx.strokeStyle = "#3e2c1d";
    ctx.lineWidth = 2;
    for (let y = 262; y < 465; y += 22) {
      ctx.beginPath();
      ctx.moveTo(safeZone.width - 18, y);
      ctx.lineTo(safeZone.width + 24, y);
      ctx.stroke();
    }

    // Yellow safety line
    ctx.strokeStyle = "#f4c95d";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(safeZone.width - 18, 0);
    ctx.lineTo(safeZone.width - 18, safeZone.height);
    ctx.stroke();

    ctx.save();
    ctx.translate(96, 120);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "#f0f6fc";
    ctx.font = "bold 18px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("SAFE LAND", 0, 0);
    ctx.restore();

    // Rescue Shelter building on safe land next to the dock
    const shelterX = 18;
    const shelterY = 278;
    const shelterW = 92;
    const shelterH = 164;

    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.fillRect(shelterX + 5, shelterY + 6, shelterW, shelterH);

    ctx.fillStyle = "#e8f5e9";
    ctx.fillRect(shelterX, shelterY, shelterW, shelterH);
    ctx.strokeStyle = "#2d6a4f";
    ctx.lineWidth = 4;
    ctx.strokeRect(shelterX, shelterY, shelterW, shelterH);

    // Red/green rescue cross emblem on roof
    const cx = shelterX + shelterW / 2;
    const cy = shelterY + 62;
    ctx.fillStyle = "#d90429";
    ctx.fillRect(cx - 8, cy - 22, 16, 44);
    ctx.fillRect(cx - 22, cy - 8, 44, 16);

    ctx.fillStyle = "#1b4332";
    ctx.font = "bold 14px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("RESCUE", cx, shelterY + 118);
    ctx.fillText("SHELTER", cx, shelterY + 136);

    // Highlighted drop-off zone in front of the dock
    const dropHighlight = player.carrying > 0;
    const dropPulse = 0.45 + Math.sin(state.time * 5) * 0.25;
    ctx.save();
    ctx.fillStyle = dropHighlight
      ? `rgba(110, 231, 183, ${dropPulse * 0.55})`
      : "rgba(110, 231, 183, 0.14)";
    ctx.strokeStyle = dropHighlight
      ? `rgba(110, 231, 183, ${0.7 + dropPulse * 0.3})`
      : "rgba(167, 243, 208, 0.5)";
    ctx.lineWidth = dropHighlight ? 3.5 : 2;
    ctx.setLineDash([8, 6]);
    ctx.fillRect(safeZone.width - 18, 220, 80, 280);
    ctx.strokeRect(safeZone.width - 18, 220, 80, 280);
    ctx.setLineDash([]);

    if (dropHighlight) {
      ctx.fillStyle = "#a7f3d0";
      ctx.font = "bold 13px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("DROP OFF", safeZone.width + 22, 242);
    }
    ctx.restore();
  }

  function drawRescueZones() {
    const pulse = 0.55 + Math.sin(state.time * 3.5) * 0.25;
    for (const z of rescueZones) {
      ctx.save();
      ctx.strokeStyle = `rgba(110, 231, 183, ${pulse})`;
      ctx.fillStyle = "rgba(16, 185, 129, 0.14)";
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "#a7f3d0";
      ctx.font = "bold 14px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`ZONE ${z.id}`, z.x, z.y + z.r + 16);
      ctx.restore();
    }
  }

  function drawDamagedStructures() {
    for (const st of structures) {
      ctx.save();
      ctx.translate(st.x + st.w / 2, st.y + st.h / 2);
      ctx.rotate(st.tilt);

      // Shadow / water reflection
      ctx.fillStyle = "rgba(6, 20, 34, 0.45)";
      ctx.fillRect(-st.w / 2 + 6, -st.h / 2 + 8, st.w, st.h);

      // Damaged roof body
      ctx.fillStyle = st.roof;
      ctx.fillRect(-st.w / 2, -st.h / 2, st.w, st.h);
      ctx.strokeStyle = "#2b1d17";
      ctx.lineWidth = 3;
      ctx.strokeRect(-st.w / 2, -st.h / 2, st.w, st.h);

      // Roof ridge line
      ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-st.w / 2 + 8, 0);
      ctx.lineTo(st.w / 2 - 8, 0);
      ctx.stroke();

      // Cracks / hole indicating damage
      if (st.damaged) {
        ctx.fillStyle = "#1f2933";
        ctx.beginPath();
        ctx.moveTo(6, -12);
        ctx.lineTo(24, -6);
        ctx.lineTo(18, 12);
        ctx.lineTo(2, 6);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    }
  }

  function drawStaticObstacles() {
    for (const obs of getActiveObstacles()) {
      ctx.save();
      if (obs.type === "rock") {
        // Water foam ring
        ctx.strokeStyle = "rgba(210, 238, 255, 0.4)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(obs.x, obs.y, obs.r + 5, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = "#5c6b73";
        ctx.beginPath();
        ctx.arc(obs.x, obs.y, obs.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#7a8a93";
        ctx.beginPath();
        ctx.arc(obs.x - obs.r * 0.25, obs.y - obs.r * 0.25, obs.r * 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else if (obs.type === "log") {
        ctx.translate(obs.x, obs.y);
        ctx.rotate(obs.angle);
        ctx.fillStyle = "#6c4829";
        ctx.fillRect(-obs.w / 2, -obs.h / 2, obs.w, obs.h);
        ctx.strokeStyle = "#3e2716";
        ctx.lineWidth = 2;
        ctx.strokeRect(-obs.w / 2, -obs.h / 2, obs.w, obs.h);
      } else if (obs.type === "post") {
        ctx.fillStyle = "#4b382a";
        ctx.beginPath();
        ctx.arc(obs.x, obs.y, obs.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#f4c95d";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawSurvivors() {
    for (const s of survivors) {
      const bob = Math.sin(state.time * 4 + s.bobOffset) * 4;
      const drawY = s.y + bob;
      const wave = Math.sin(state.time * s.waveSpeed + s.bobOffset);

      // Expanding distress ripple ring
      const pingR = s.radius + s.pingTimer * 28;
      const pingAlpha = (1 - s.pingTimer) * 0.55;
      ctx.strokeStyle = `rgba(255, 195, 113, ${pingAlpha})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(s.x, drawY, pingR, 0, Math.PI * 2);
      ctx.stroke();

      // Draw survivor sprite or fallback
      if (assets.survivor.complete && assets.survivor.naturalWidth > 0) {
        ctx.drawImage(assets.survivor, s.x - 22, drawY - 22, 44, 44);
      } else {
        ctx.fillStyle = "#ff8c42";
        ctx.beginPath();
        ctx.arc(s.x, drawY, s.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // Waving arms animation
      ctx.strokeStyle = "#ffe5d0";
      ctx.lineWidth = 3.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(s.x - 10, drawY - 4);
      ctx.lineTo(s.x - 20, drawY - 16 + wave * 6);
      ctx.moveTo(s.x + 10, drawY - 4);
      ctx.lineTo(s.x + 20, drawY - 16 - wave * 6);
      ctx.stroke();

      // Pulsing "HELP!" callout badge
      const badgeAlpha = 0.7 + Math.sin(state.time * 6 + s.bobOffset) * 0.3;
      ctx.save();
      ctx.globalAlpha = badgeAlpha;
      ctx.fillStyle = "rgba(230, 57, 70, 0.9)";
      ctx.fillRect(s.x - 24, drawY - 44, 48, 17);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("HELP!", s.x, drawY - 32);
      ctx.restore();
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

  function drawWake() {
    for (const p of wakeParticles) {
      ctx.strokeStyle = `rgba(215, 240, 255, ${p.alpha})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawPlayer() {
    const blink = state.hitCooldown > 0 && Math.floor(state.time * 16) % 2 === 0;
    if (blink) return;

    const speed = Math.hypot(player.vx, player.vy);
    const bobOffset = Math.sin(state.time * (speed > 20 ? 10 : 3.5)) * (speed > 20 ? 2 : 1.5);
    const sway = Math.sin(state.time * 8) * (speed / player.maxSpeed) * 0.04;

    ctx.save();
    ctx.translate(player.x, player.y + bobOffset);
    ctx.rotate(player.angle + sway);

    // Subtle bow wave when moving
    if (speed > 40) {
      ctx.strokeStyle = `rgba(225, 245, 255, ${Math.min(0.65, speed / player.maxSpeed)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(player.width * 0.34, 0, 14, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();
    }

    if (assets.boat.complete && assets.boat.naturalWidth > 0) {
      ctx.drawImage(assets.boat, -player.width / 2, -player.height / 2, player.width, player.height);
    } else {
      ctx.fillStyle = "#e63946";
      ctx.fillRect(-player.width / 2, -player.height / 2, player.width, player.height);
    }

    // Draw carried residents inside the boat
    for (let i = 0; i < player.carrying; i++) {
      const rx = -14 + i * 11;
      const ry = i % 2 === 0 ? -4 : 4;
      ctx.fillStyle = "#ff8c42";
      ctx.beginPath();
      ctx.arc(rx, ry, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawParticles() {
    for (const p of particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawFloatingMessages() {
    for (const msg of floatingMessages) {
      const alpha = Math.max(0, msg.life / msg.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = "bold 16px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#0b1622";
      ctx.fillText(msg.text, msg.x + 1, msg.y + 1);
      ctx.fillStyle = msg.color;
      ctx.fillText(msg.text, msg.x, msg.y);
      ctx.restore();
    }
  }

  function formatTime(seconds) {
    const total = Math.max(0, Math.floor(seconds));
    const mins = String(Math.floor(total / 60)).padStart(2, "0");
    const secs = String(total % 60).padStart(2, "0");
    return `${mins}:${secs}`;
  }

  function drawHUD() {
    const isFull = player.carrying >= player.capacity;
    const remaining = survivors.length + player.carrying;
    const hudX = 160;
    const hudY = 16;
    const hudW = CANVAS_WIDTH - hudX - 18;
    const hudH = 52;

    // Clean translucent top bar with subtle pulse feedback on score/rescue events
    const pulseScale = 1 + hudPulse * 0.015;
    ctx.save();
    ctx.translate(hudX + hudW / 2, hudY + hudH / 2);
    ctx.scale(pulseScale, pulseScale);
    ctx.translate(-(hudX + hudW / 2), -(hudY + hudH / 2));
    ctx.fillStyle = "rgba(11, 22, 34, 0.86)";
    ctx.strokeStyle = hudPulse > 0.1 ? "rgba(110, 231, 183, 0.65)" : "rgba(148, 197, 232, 0.35)";
    ctx.lineWidth = hudPulse > 0.1 ? 2 : 1.5;
    ctx.beginPath();
    ctx.roundRect(hudX, hudY, hudW, hudH, 10);
    ctx.fill();
    ctx.stroke();

    const fuelPct = Math.ceil((player.fuel / player.maxFuel) * 100);
    const items = [
      { label: "LEVEL", value: `${state.level}`, color: "#9ad1f5", w: 92 },
      { label: "RESCUED", value: `${state.rescued}`, color: "#6ee7b7", w: 120 },
      { label: "REMAINING", value: `${remaining}`, color: "#fcd34d", w: 128 },
      {
        label: "BOAT",
        value: `${player.carrying}/${player.capacity}${isFull ? " FULL" : ""}`,
        color: isFull ? "#fbbf24" : "#f0f6fc",
        w: 145,
      },
      {
        label: "FUEL",
        value: `${fuelPct}%`,
        color: fuelPct <= 18 ? "#f87171" : fuelPct <= 35 ? "#fbbf24" : "#6ee7b7",
        w: 108,
      },
      { label: "SCORE", value: `${state.score}`, color: "#f0f6fc", w: 132 },
      {
        label: "TIME",
        value: formatTime(state.timeRemaining),
        color: state.timeRemaining <= 10 ? "#f87171" : state.timeRemaining <= 20 ? "#fbbf24" : "#f0f6fc",
        w: 118,
      },
      { label: "LIVES", value: `${state.lives}`, color: state.lives <= 1 ? "#f87171" : "#f0f6fc", w: 95 },
    ];

    let x = hudX + 18;
    ctx.textAlign = "left";
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      ctx.fillStyle = "rgba(203, 213, 225, 0.78)";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.fillText(item.label, x, hudY + 19);

      ctx.fillStyle = item.color;
      ctx.font = "bold 19px Segoe UI, sans-serif";
      ctx.fillText(item.value, x, hudY + 41);

      x += item.w;
      if (i < items.length - 1) {
        ctx.strokeStyle = "rgba(148, 197, 232, 0.2)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x - 16, hudY + 10);
        ctx.lineTo(x - 16, hudY + hudH - 10);
        ctx.stroke();
      }
    }

    ctx.restore();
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

  function drawTutorialGuide() {
    if (state.mode !== "playing" || state.level !== 1) return;

    const pulse = 0.65 + Math.sin(state.time * 5) * 0.35;
    let tip = "";
    let targetX = null;
    let targetY = null;

    if (player.carrying === 0 && survivors.length > 0) {
      // Point to nearest waiting resident
      let nearest = survivors[0];
      let bestDist = Infinity;
      for (const s of survivors) {
        const d = Math.hypot(s.x - player.x, s.y - player.y);
        if (d < bestDist) {
          bestDist = d;
          nearest = s;
        }
      }
      tip = "TUTORIAL  •  Use WASD / Arrow Keys to reach the waving resident";
      targetX = nearest.x;
      targetY = nearest.y;
    } else if (player.carrying > 0) {
      tip = "TUTORIAL  •  Carry residents back to the glowing RESCUE SHELTER dock";
      targetX = safeZone.width + 20;
      targetY = 360;
    }

    // Bottom instruction banner
    if (tip) {
      ctx.save();
      ctx.fillStyle = "rgba(11, 22, 34, 0.86)";
      ctx.strokeStyle = "rgba(110, 231, 183, 0.65)";
      ctx.lineWidth = 1.5;
      const bw = 640;
      const bh = 38;
      const bx = (CANVAS_WIDTH - bw) / 2;
      const by = CANVAS_HEIGHT - 54;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#e8f5e9";
      ctx.font = "bold 16px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(tip, CANVAS_WIDTH / 2, by + 24);
      ctx.restore();
    }

    // Animated guide arrow near target
    if (targetX !== null && targetY !== null) {
      const dist = Math.hypot(targetX - player.x, targetY - player.y);
      if (dist > 60) {
        const angle = Math.atan2(targetY - player.y, targetX - player.x);
        const ax = player.x + Math.cos(angle) * 58;
        const ay = player.y + Math.sin(angle) * 58;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(angle);
        ctx.globalAlpha = pulse;
        ctx.fillStyle = player.carrying > 0 ? "#6ee7b7" : "#fcd34d";
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(-8, -8);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-8, 8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  function drawEndScreen(isWin) {
    ctx.save();
    ctx.fillStyle = "rgba(7, 18, 30, 0.78)";
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    const cardW = 540;
    const cardH = 310;
    const cardX = (CANVAS_WIDTH - cardW) / 2;
    const cardY = (CANVAS_HEIGHT - cardH) / 2;
    const accent = isWin ? "#6ee7b7" : "#f87171";

    ctx.fillStyle = "rgba(15, 30, 46, 0.96)";
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 14);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = accent;
    ctx.font = "bold 46px Segoe UI, sans-serif";
    ctx.fillText(isWin ? "RESCUE COMPLETE!" : "MISSION FAILED", CANVAS_WIDTH / 2, cardY + 64);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "19px Segoe UI, sans-serif";
    const subtitle = isWin
      ? (state.lastBonusText || "Every stranded resident reached the shelter safely!")
      : state.gameOverReason === "time"
        ? "Time ran out before everyone was rescued."
        : state.gameOverReason === "fuel"
          ? "Your rescue boat ran out of fuel."
          : "Your rescue boat took too much damage.";
    ctx.fillText(subtitle, CANVAS_WIDTH / 2, cardY + 102);

    // Stats grid
    const remaining = survivors.length + player.carrying;
    const stats = isWin
      ? [
          { label: "LEVEL", value: `${state.level}` },
          { label: "RESCUED", value: `${state.rescued}` },
          { label: "TIME LEFT", value: formatTime(state.timeRemaining) },
          { label: "SCORE", value: `${state.score}` },
        ]
      : [
          { label: "LEVEL", value: `${state.level}` },
          { label: "RESCUED", value: `${state.rescued}` },
          { label: "REMAINING", value: `${remaining}` },
          { label: "SCORE", value: `${state.score}` },
        ];

    const colW = cardW / stats.length;
    for (let i = 0; i < stats.length; i++) {
      const sx = cardX + colW * i + colW / 2;
      ctx.fillStyle = "rgba(148, 163, 184, 0.85)";
      ctx.font = "bold 12px Segoe UI, sans-serif";
      ctx.fillText(stats[i].label, sx, cardY + 166);

      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 26px Segoe UI, sans-serif";
      ctx.fillText(stats[i].value, sx, cardY + 200);
    }

    ctx.fillStyle = "#9ad1f5";
    ctx.font = "bold 20px Segoe UI, sans-serif";
    ctx.fillText(
      isWin ? "Press ENTER or SPACE to Play Again" : "Press ENTER or SPACE to Try Again",
      CANVAS_WIDTH / 2,
      cardY + 268
    );

    ctx.restore();
  }

  function drawLevel2Switches() {
    if (state.level < 2) return;

    const pulse = 0.65 + Math.sin(state.time * 5) * 0.35;
    for (const sw of level2Switches) {
      const b = sw.barrier;

      // Dashed link line from switch to barrier
      ctx.save();
      ctx.strokeStyle = sw.active ? "rgba(110, 231, 183, 0.3)" : `rgba(251, 191, 36, ${pulse * 0.45})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(sw.x, sw.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Barrier gate (fades and shrinks as it lowers)
      const scale = 1 - b.openProgress;
      if (scale > 0.05) {
        ctx.fillStyle = "#b45309";
        ctx.strokeStyle = "#fde68a";
        ctx.lineWidth = 2.5;
        ctx.globalAlpha = 0.45 + scale * 0.55;
        const drawH = b.h * scale;
        ctx.fillRect(b.x - b.w / 2, b.y - drawH / 2, b.w, drawH);
        ctx.strokeRect(b.x - b.w / 2, b.y - drawH / 2, b.w, drawH);
        ctx.globalAlpha = 1;
      }

      // Switch buoy pad
      ctx.fillStyle = sw.active ? "#10b981" : "#f59e0b";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#0b1622";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(sw.active ? "ON" : "SW", sw.x, sw.y + 4);

      ctx.fillStyle = sw.active ? "#a7f3d0" : "#fde68a";
      ctx.font = "bold 10px Segoe UI, sans-serif";
      ctx.fillText(sw.label, sw.x, sw.y + sw.r + 13);
      ctx.restore();
    }
  }

  function render() {
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    drawWaterBackground();
    drawFloodedTerrain();
    drawSafeZone();
    drawRescueZones();
    drawDamagedStructures();
    drawStaticObstacles();
    drawLevel2Switches();
    drawSurvivors();
    drawDebris();
    drawWake();
    drawPlayer();
    drawParticles();
    drawFloatingMessages();
    drawTutorialGuide();
    drawHUD();

    if (state.mode === "title") {
      drawOverlay(
        "FLOOD RESCUE",
        "Use WASD or Arrow Keys to steer the rescue boat and save everyone.",
        "Press ENTER or SPACE to Start Level 1 (Tutorial)"
      );
    } else if (state.mode === "transition") {
      drawOverlay(
        "LEVEL 1 COMPLETE!",
        `${state.lastBonusText || "Great job!"}  •  Score: ${state.score}`,
        `Loading Level 2 in ${Math.max(1, Math.ceil(state.transitionTimer))}...  (Press ENTER to skip)`
      );
    } else if (state.mode === "levelcomplete") {
      drawEndScreen(true);
    } else if (state.mode === "gameover") {
      drawEndScreen(false);
    }
  }

  function gameLoop(timestamp) {
    if (!state.lastTimestamp) {
      state.lastTimestamp = timestamp;
    }
    const dt = Math.min((timestamp - state.lastTimestamp) / 1000, 0.05);
    state.lastTimestamp = timestamp;

    update(dt);
    syncButtons();
    render();
    requestAnimationFrame(gameLoop);
  }

  initRipples();
  requestAnimationFrame(gameLoop);
})();
