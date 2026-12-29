(() => {
  "use strict";

  let audioCtx = null;
  let muted = false;
  let bgTimer = null;
  let bgStep = 0;

  function ensureContext() {
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      audioCtx = new AudioContext();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, duration, type = "sine", volume = 0.12, delay = 0, endFreq = null) {
    if (muted) return;
    const ctx = ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  const Sound = {
    isMuted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (muted) {
        this.stopMusic();
      } else {
        ensureContext();
        this.startMusic();
      }
      return muted;
    },
    unlock() {
      ensureContext();
    },
    startMusic() {
      if (bgTimer || muted) return;
      // Gentle looping ambient progression
      const notes = [261.63, 329.63, 392.0, 329.63, 220.0, 261.63, 329.63, 293.66];
      bgTimer = window.setInterval(() => {
        if (muted || !audioCtx || audioCtx.state !== "running") return;
        const note = notes[bgStep % notes.length];
        bgStep += 1;
        playTone(note, 0.42, "triangle", 0.035);
        if (bgStep % 4 === 1) {
          playTone(note * 0.5, 0.85, "sine", 0.03);
        }
      }, 480);
    },
    stopMusic() {
      if (bgTimer) {
        clearInterval(bgTimer);
        bgTimer = null;
      }
    },
    boatMove() {
      playTone(92, 0.09, "sawtooth", 0.018, 0, 78);
    },
    pickup() {
      playTone(523.25, 0.11, "sine", 0.11, 0);
      playTone(659.25, 0.14, "sine", 0.11, 0.08);
    },
    delivery() {
      playTone(523.25, 0.12, "triangle", 0.12, 0);
      playTone(659.25, 0.12, "triangle", 0.12, 0.08);
      playTone(783.99, 0.22, "triangle", 0.13, 0.16);
    },
    switchOpen() {
      playTone(392.0, 0.09, "square", 0.06, 0);
      playTone(587.33, 0.18, "triangle", 0.1, 0.08);
    },
    warning() {
      playTone(880, 0.08, "square", 0.06, 0);
    },
    hit() {
      playTone(150, 0.2, "sawtooth", 0.12, 0, 55);
    },
    win() {
      playTone(523.25, 0.14, "triangle", 0.13, 0);
      playTone(659.25, 0.14, "triangle", 0.13, 0.12);
      playTone(783.99, 0.16, "triangle", 0.13, 0.24);
      playTone(1046.5, 0.38, "triangle", 0.15, 0.36);
    },
    lose() {
      playTone(330, 0.18, "sawtooth", 0.09, 0, 260);
      playTone(260, 0.22, "sawtooth", 0.09, 0.18, 190);
      playTone(190, 0.36, "sawtooth", 0.1, 0.38, 110);
    },
  };

  window.GameSound = Sound;
})();
