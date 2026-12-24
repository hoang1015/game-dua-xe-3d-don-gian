/* audio.js - Âm thanh tổng hợp bằng WebAudio, không cần file nhạc nào. */
(function (R) {
  'use strict';

  function createAudio() {
    let ctx = null, master, engineGain, engineFilter, oscA, oscB, skidGain;
    let muted = false;

    function applyVolume() {
      if (ctx) master.gain.setTargetAtTime(muted ? 0 : 0.5, ctx.currentTime, 0.02);
    }

    /** Trình duyệt chỉ cho phát tiếng sau thao tác của người dùng, nên gọi hàm này khi bấm nút. */
    function start() {
      if (ctx) { ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);

      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineFilter.connect(engineGain).connect(master);
      oscA = ctx.createOscillator(); oscA.type = 'sawtooth';
      oscB = ctx.createOscillator(); oscB.type = 'square';
      const half = ctx.createGain(); half.gain.value = 0.4;
      oscA.connect(engineFilter);
      oscB.connect(half).connect(engineFilter);
      oscA.start(); oscB.start();

      // Tiếng rít lốp = nhiễu trắng qua bộ lọc dải.
      const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buf; noise.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass'; band.frequency.value = 1500; band.Q.value = 2.5;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      noise.connect(band).connect(skidGain).connect(master);
      noise.start();
      applyVolume();
    }

    /** Gọi mỗi khung hình. `active` = false thì tắt dần tiếng máy. */
    function update(car, active) {
      if (!ctx) return;
      const now = ctx.currentTime, v = Math.abs(car.speed);
      // Giả lập hộp số: tua máy lên rồi tụt xuống mỗi khi sang số.
      const gearTops = [14, 26, 39, 51, 70];
      let g = 0;
      while (g < gearTops.length - 1 && v > gearTops[g]) g++;
      const low = g ? gearTops[g - 1] : 0;
      const rpm = 0.35 + 0.65 * ((v - low * 0.55) / (gearTops[g] - low * 0.55));
      const freq = 45 + rpm * 125;
      oscA.frequency.setTargetAtTime(freq, now, 0.04);
      oscB.frequency.setTargetAtTime(freq / 2, now, 0.04);
      engineFilter.frequency.setTargetAtTime(350 + rpm * 900 + car.input.throttle * 500, now, 0.05);
      engineGain.gain.setTargetAtTime(active ? 0.12 + car.input.throttle * 0.1 : 0, now, 0.08);
      const skid = active && !car.offroad ? R.clamp((Math.abs(car.slip) - 3.6) / 9, 0, 1) : 0;
      skidGain.gain.setTargetAtTime(skid * 0.5, now, 0.05);
    }

    function tone(freq, length, volume, type) {
      if (!ctx) return;
      const o = ctx.createOscillator(), g = ctx.createGain(), now = ctx.currentTime;
      o.type = type || 'square';
      o.frequency.value = freq;
      g.gain.setValueAtTime(volume, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + length);
      o.connect(g).connect(master);
      o.start(now); o.stop(now + length);
    }

    return {
      start, update,
      beep: (go) => tone(go ? 880 : 440, go ? 0.6 : 0.22, 0.25),
      bump: (force) => tone(70, 0.18, R.clamp(force / 18, 0.08, 0.6), 'triangle'),
      lap: () => { tone(660, 0.15, 0.2); setTimeout(() => tone(990, 0.3, 0.2), 120); },
      toggleMute() { muted = !muted; applyVolume(); return muted; },
    };
  }

  R.createAudio = createAudio;
})(window.Racing);
