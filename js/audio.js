'use strict';
/* 零依赖程序化音效引擎（Web Audio API）：电单车电机、滴滴喇叭、雨声白噪、摆渡车铃、打卡与脚步 */
window.XSH = window.XSH || {};

window.XSH.createAudio = function () {
  let ctx = null;
  let muted = false;
  let motorOsc = null, motorSub = null, motorGain = null, motorFilter = null;
  let rainGain = null;
  let stepAcc = 0;

  function ensure() {
    if (muted) return false;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      // 共享电单车电机音轨
      motorOsc = ctx.createOscillator();
      motorSub = ctx.createOscillator();
      motorFilter = ctx.createBiquadFilter();
      motorGain = ctx.createGain();
      motorOsc.type = 'sawtooth';
      motorSub.type = 'triangle';
      motorOsc.frequency.value = 95;
      motorSub.frequency.value = 47.5;
      motorFilter.type = 'lowpass';
      motorFilter.frequency.value = 320;
      motorGain.gain.value = 0.0001;
      motorOsc.connect(motorFilter);
      motorSub.connect(motorFilter);
      motorFilter.connect(motorGain);
      motorGain.connect(ctx.destination);
      motorOsc.start();
      motorSub.start();

      // 雨声柔和环境音（循环滤波噪声）
      const sr = ctx.sampleRate;
      const buf = ctx.createBuffer(1, sr * 2, sr);
      const ch = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < ch.length; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        ch[i] = (b0 + b1 + b2 + w * 0.025) * 1.4;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1150;
      bp.Q.value = 0.65;
      rainGain = ctx.createGain();
      rainGain.gain.value = 0.0001;
      noise.connect(bp);
      bp.connect(rainGain);
      rainGain.connect(ctx.destination);
      noise.start();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return true;
  }

  function tone(freq, dur, type, vol, delay, slideTo) {
    if (!ensure()) return;
    const t0 = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol || 0.08, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.onended = () => { try { osc.disconnect(); g.disconnect(); } catch (_) {} };
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  return {
    unlock() { ensure(); },
    isMuted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (muted && ctx) {
        if (motorGain) motorGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04);
        if (rainGain) rainGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.06);
      }
      return muted;
    },
    playHorn() {
      tone(587, 0.11, 'square', 0.055, 0.0);
      tone(740, 0.11, 'sawtooth', 0.035, 0.0);
      tone(587, 0.14, 'square', 0.055, 0.15);
      tone(740, 0.14, 'sawtooth', 0.035, 0.15);
    },
    playBusBell() {
      tone(880, 0.16, 'sine', 0.07, 0.0);
      tone(1108.7, 0.24, 'sine', 0.07, 0.12);
    },
    playMeow() {
      // 可爱的校园小橘猫叫声“喵~”
      tone(640, 0.16, 'triangle', 0.075, 0.0, 920);
      tone(920, 0.24, 'sine', 0.07, 0.14, 540);
    },
    playMount(on) {
      if (on) {
        tone(660, 0.09, 'sine', 0.08, 0.0);
        tone(880, 0.12, 'sine', 0.08, 0.09);
        tone(1174, 0.16, 'sine', 0.07, 0.18);
      } else {
        tone(880, 0.09, 'sine', 0.07, 0.0);
        tone(587, 0.14, 'sine', 0.07, 0.09);
      }
    },
    playCheckin(allDone) {
      const notes = allDone ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => tone(n, 0.28, 'triangle', 0.09, i * 0.08));
    },
    playJump() { tone(150, 0.11, 'sine', 0.05, 0.0, 290); },
    playLand() { tone(120, 0.09, 'triangle', 0.055, 0.0, 55); },
    playTick(urgent) {
      tone(urgent ? 980 : 720, urgent ? 0.06 : 0.04, 'square', urgent ? 0.045 : 0.025, 0);
    },
    playFail() {
      tone(392, 0.18, 'sawtooth', 0.06, 0.0, 330);
      tone(330, 0.22, 'sawtooth', 0.06, 0.18, 262);
      tone(246.9, 0.42, 'triangle', 0.07, 0.38, 174.6);
    },
    playReadWord() {
      tone(660 + Math.random() * 240, 0.08, 'sine', 0.04, 0);
    },
    playShopUnlock() {
      [587.3, 739.9, 880, 1174.6, 1479.9].forEach((n, i) => tone(n, 0.24, 'triangle', 0.085, i * 0.065));
    },
    playFireworkLaunch() {
      tone(240, 0.48, 'sine', 0.045, 0.0, 960);
    },
    playFireworkBurst() {
      if (!ensure()) return;
      tone(140, 0.32, 'triangle', 0.095, 0.0, 46);
      [1046, 1318, 1568, 2093].forEach((n, i) => tone(n, 0.22, 'sine', 0.032, 0.03 + i * 0.04));
      // 短促礼花空气爆裂白噪
      const sr = ctx.sampleRate;
      const b = ctx.createBuffer(1, Math.floor(sr * 0.28), sr);
      const ch = b.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.065));
      const src = ctx.createBufferSource();
      src.buffer = b;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.085, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.27);
      src.connect(g);
      g.connect(ctx.destination);
      src.onended = () => { try { src.disconnect(); g.disconnect(); } catch (_) {} };
      src.start();
    },
    playEasterEgg() {
      [659.25, 830.6, 987.77, 1318.5, 1661.2, 1975.5].forEach((n, i) => tone(n, 0.32, 'sine', 0.075, i * 0.075));
    },
    updateRain(rainAmt) {
      if (!ctx || !rainGain) return;
      const target = muted ? 0.0001 : Math.max(0.0001, rainAmt * 0.065);
      rainGain.gain.setTargetAtTime(target, ctx.currentTime, 0.25);
    },
    updateMotor(speed, wheelie, active) {
      if (!ctx || !motorGain) return;
      const now = ctx.currentTime;
      if (!active || muted) {
        motorGain.gain.setTargetAtTime(0.0001, now, 0.08);
        return;
      }
      const sp = Math.abs(speed);
      const baseF = 88 + sp * 14.5 + (wheelie ? 38 : 0);
      motorOsc.frequency.setTargetAtTime(baseF, now, 0.05);
      motorSub.frequency.setTargetAtTime(baseF * 0.5, now, 0.05);
      motorFilter.frequency.setTargetAtTime(220 + sp * 42 + (wheelie ? 180 : 0), now, 0.05);
      const vol = Math.min(0.042, 0.004 + sp * 0.0028 + (wheelie ? 0.01 : 0));
      motorGain.gain.setTargetAtTime(vol, now, 0.06);
    },
    updateSteps(moving, running, onGround, dt) {
      if (!moving || !onGround || muted || !ctx) { stepAcc = 0; return; }
      stepAcc += dt * (running ? 2.85 : 1.95);
      if (stepAcc >= 1) {
        stepAcc -= 1;
        tone(running ? 115 : 95, 0.045, 'triangle', running ? 0.028 : 0.018, 0, 52);
      }
    }
  };
};
