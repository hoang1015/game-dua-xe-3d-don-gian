/* game.js - Vòng lặp chính: trạng thái cuộc đua, camera, hiệu ứng và menu. */
(function (R) {
  'use strict';

  const LAPS = 3;
  const STEP = 1 / 120;           // bước vật lý dài nhất; khung hình dài hơn thì chia nhỏ ra
  const BEST_KEY = 'racing3d.bestLap';
  const RACERS = [
    { name: 'Bạn', color: 0xe02d2d, css: '#ff4b4b' },
    { name: 'Tia Chớp', color: 0x2468e0, css: '#4f8dff', skill: 1.0, lane: 2.6 },
    { name: 'Báo Đen', color: 0x23262e, css: '#8d96a8', skill: 0.965, lane: -2.6 },
    { name: 'Gió Lốc', color: 0xf2a516, css: '#ffc043', skill: 0.93, lane: 0.6 },
  ];
  const DIFFICULTY = { easy: 0.8, normal: 0.9, hard: 1.0 };
  const CAMERAS = [
    { back: 7.2, up: 2.9, look: 5, height: 1.2 },
    { back: 11.5, up: 5, look: 6, height: 1 },
    { back: -1, up: 1.32, look: 20, height: 1.05, fixed: true }, // nhìn từ nắp ca-pô
  ];

  const $ = (id) => document.getElementById(id);

  function loadBest() {
    try {
      const v = parseFloat(localStorage.getItem(BEST_KEY));
      return isFinite(v) && v > 0 ? v : null;
    } catch (e) { return null; }
  }
  function saveBest(v) {
    try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) { /* chế độ riêng tư: bỏ qua */ }
  }

  function createGame() {
    // ------------------------------------------------------------ dựng cảnh
    const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xdcefff, 220, 760);
    const camera = new THREE.PerspectiveCamera(65, 1, 0.3, 1800);

    scene.add(new THREE.HemisphereLight(0xe4f2ff, 0x6f8f55, 1.9));
    const sun = new THREE.DirectionalLight(0xfff3da, 2.6);
    const sunOffset = new THREE.Vector3(70, 110, 45);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.05;
    Object.assign(sun.shadow.camera, { left: -65, right: 65, top: 65, bottom: -65, near: 20, far: 260 });
    scene.add(sun, sun.target);

    const track = R.createTrack();
    scene.add(R.buildTrackScene(track));

    const cars = RACERS.map((r) => R.createCar(Object.assign({ laneNow: 0 }, r)));
    const player = cars[0];
    const models = cars.map((c) => R.buildCarModel(c.color));
    models.forEach((m) => scene.add(m.root));

    const particles = createParticles(scene);
    const audio = R.createAudio();
    const hud = R.createHud(track);
    const input = R.createInput(onAction);

    // ------------------------------------------------------------ trạng thái
    const state = {
      mode: 'menu', // menu | countdown | racing | finished
      paused: false, laps: LAPS, cars, player,
      raceTime: 0, countdown: 0, position: 1, wrongWay: false,
      bestLap: loadBest(), difficulty: 'normal',
    };
    let cameraIndex = 0, shake = 0, wrongTime = 0, bumpCooldown = 0, menuAngle = 0;
    const camLook = new THREE.Vector3();
    let camHeading = 0;

    function lineUp() {
      // Người chơi xuất phát cuối cùng; hai hàng xe so le phía sau vạch.
      const grid = [cars[1], cars[2], cars[3], player];
      grid.forEach((car, slot) => {
        const back = Math.round((7 + slot * 7) / track.ds);
        R.placeCar(car, track, track.n - back, slot % 2 ? -3 : 3, 0);
        car.progress = car.trackS - track.length; // âm vì còn ở sau vạch
        Object.assign(car, { lapsDone: 0, lapStart: 0, bestLap: null, finishTime: null, wheelSpin: 0 });
        Object.assign(car.input, { throttle: 0, brake: 0, steer: 0, handbrake: false });
        car.laneNow = car.lateral;
      });
      state.raceTime = 0; state.position = cars.length; state.wrongWay = false;
      wrongTime = 0; shake = 0;
      camHeading = player.heading;
      placeCamera(1);
    }

    // ------------------------------------------------------------ menu và phím bấm
    function show(screen) {
      for (const id of ['menu', 'pause', 'finish']) $(id).hidden = id !== screen;
      document.body.classList.toggle('in-race', state.mode !== 'menu');
    }

    function startRace() {
      audio.start();
      input.clear();
      // Đọc thẳng từ menu vì trình duyệt có thể tự khôi phục lựa chọn cũ khi bấm Back.
      state.difficulty = document.querySelector('input[name=difficulty]:checked').value;
      state.mode = 'countdown'; state.paused = false; state.countdown = 3.6;
      lineUp();
      show(null);
      if (document.activeElement) document.activeElement.blur();
      hud.message('', 0);
    }

    function openMenu() {
      state.mode = 'menu'; state.paused = false;
      hud.message('', 0);
      lineUp();
      show('menu');
      $('start').focus();
    }

    function setPaused(on) {
      if (state.mode !== 'racing' && state.mode !== 'countdown') return;
      state.paused = on;
      input.clear();
      show(on ? 'pause' : null);
      if (on) $('resume').focus();
      else { audio.start(); if (document.activeElement) document.activeElement.blur(); }
    }

    function toggleMute() {
      const muted = audio.toggleMute();
      $('mute').textContent = muted ? 'Bật tiếng' : 'Tắt tiếng';
    }

    function nextCamera() { cameraIndex = (cameraIndex + 1) % CAMERAS.length; }

    function resetPlayer() {
      if (state.mode === 'racing' && !state.paused) R.resetToTrack(player, track);
    }

    function onAction(code, e) {
      const onButton = e.target instanceof HTMLButtonElement;
      if (code === 'Enter' && !onButton) {
        if (state.mode === 'menu' || state.mode === 'finished') startRace();
        else if (state.paused) setPaused(false);
      } else if (code === 'KeyP' || code === 'Escape') setPaused(!state.paused);
      else if (code === 'KeyM') toggleMute();
      else if (code === 'KeyC') nextCamera();
      else if (code === 'KeyR') resetPlayer();
    }

    $('start').addEventListener('click', startRace);
    $('resume').addEventListener('click', () => setPaused(false));
    $('restart').addEventListener('click', startRace);
    $('quit').addEventListener('click', openMenu);
    $('again').addEventListener('click', startRace);
    $('toMenu').addEventListener('click', openMenu);
    $('mute').addEventListener('click', toggleMute);
    $('touchPause').addEventListener('click', () => setPaused(true));
    $('touchCamera').addEventListener('click', nextCamera);
    $('touchReset').addEventListener('click', resetPlayer);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      setPaused(true);
      audio.update(player, false); // tab ẩn thì không còn khung hình nào để tắt tiếng máy
    });
    window.addEventListener('blur', () => setPaused(true));

    // ------------------------------------------------------------ luật đua
    /** Hạng: xe về đích xếp theo thời gian, còn lại xếp theo quãng đường. */
    function ranking() {
      return cars.slice().sort((a, b) => {
        if (a.finishTime !== null && b.finishTime !== null) return a.finishTime - b.finishTime;
        if (a.finishTime !== null) return -1;
        if (b.finishTime !== null) return 1;
        return b.progress - a.progress;
      });
    }

    function updateLaps(car) {
      if (car.finishTime !== null || car.progress < (car.lapsDone + 1) * track.length) return;
      const lap = state.raceTime - car.lapStart;
      car.lapsDone++;
      car.lapStart = state.raceTime;
      if (car.bestLap === null || lap < car.bestLap) car.bestLap = lap;
      const done = car.lapsDone >= LAPS;
      if (done) car.finishTime = state.raceTime;

      if (car === player) {
        const record = state.bestLap === null || lap < state.bestLap;
        if (record) { state.bestLap = lap; saveBest(lap); }
        audio.lap();
        if (done) finishRace();
        else if (record) hud.message('Kỷ lục vòng! ' + R.formatTime(lap), 2);
        else hud.message(car.lapsDone === LAPS - 1 ? 'Vòng cuối!' : 'Vòng ' + (car.lapsDone + 1), 1.6);
      }
      if (state.mode === 'finished') hud.results(ranking(), player);
    }

    function finishRace() {
      state.mode = 'finished';
      state.wrongWay = false;
      player.lane = 0; player.laneNow = player.lateral;
      hud.message('', 0);
      show('finish');
      // Không tự chọn nút "Đua lại": phím cách là phanh tay, lỡ bấm sẽ mất bảng kết quả.
      if (document.activeElement) document.activeElement.blur();
    }

    function updateWrongWay(dt) {
      const facing = Math.cos(R.wrapAngle(player.heading - track.heading[player.trackIndex]));
      wrongTime = facing < -0.3 && player.speed > 3 ? wrongTime + dt : 0;
      state.wrongWay = wrongTime > 0.6;
    }

    /** Một bước mô phỏng. Tách khỏi phần vẽ nên có thể chạy nhanh khi kiểm thử. */
    function step(dt) {
      if (state.mode === 'menu') return;
      if (state.mode === 'countdown') {
        const before = Math.ceil(state.countdown);
        state.countdown -= dt;
        const now = Math.ceil(state.countdown);
        if (now !== before && now >= 1) { hud.message(String(now), 0); audio.beep(false); }
        if (state.countdown > 0) return;
        state.mode = 'racing';
        hud.message('CHẠY!', 1); audio.beep(true);
      }

      state.raceTime += dt;
      const base = DIFFICULTY[state.difficulty];
      for (const car of cars) {
        if (car === player && state.mode === 'racing') input.apply(player.input);
        else {
          // Đối thủ chờ bạn một chút khi dẫn xa, cố hơn một chút khi bị bỏ lại.
          const lead = (car.progress - player.progress) / track.length;
          const rubber = 1 - R.clamp(lead * 0.3, -0.06, 0.1);
          const pace = car.finishTime !== null ? 0.6 : base * car.skill * rubber;
          R.driveAI(car, track, cars, pace, dt);
        }
        R.stepCar(car, track, dt);
      }
      const hit = R.collideCars(cars, player);
      cars.forEach(updateLaps);

      state.position = ranking().indexOf(player) + 1;
      if (state.mode === 'racing') updateWrongWay(dt);

      bumpCooldown -= dt;
      const force = Math.max(hit, player.wallHit);
      if (force > 2 && bumpCooldown <= 0) {
        bumpCooldown = 0.25;
        audio.bump(force);
        shake = Math.min(0.5, force * 0.03);
      }
    }

    // ------------------------------------------------------------ hình ảnh mỗi khung
    function placeCamera(k) {
      const view = CAMERAS[cameraIndex];
      camHeading += R.wrapAngle(player.heading - camHeading) * (view.fixed ? 1 : k);
      const fx = Math.sin(camHeading), fz = Math.cos(camHeading);
      camera.position.set(player.x - fx * view.back, view.up, player.z - fz * view.back);
      // Không để camera lọt vào khán đài hay hàng cây phía sau hàng rào.
      const p = track.project(camera.position.x, camera.position.z, player.trackIndex);
      const over = p.lateral - R.clamp(p.lateral, -14.5, 14.5);
      camera.position.x -= track.tz[p.index] * over;
      camera.position.z += track.tx[p.index] * over;
      camLook.set(player.x + fx * view.look, view.height, player.z + fz * view.look);
      camera.lookAt(camLook);
    }

    function updateCamera(dt) {
      if (state.mode === 'menu') {
        menuAngle += dt * 0.16;
        const cx = (cars[1].x + player.x) / 2, cz = (cars[1].z + player.z) / 2;
        camera.position.set(cx + Math.sin(menuAngle) * 17, 5.5, cz + Math.cos(menuAngle) * 17);
        camera.lookAt(cx, 1, cz);
      } else {
        placeCamera(R.damp(5.5, dt));
        shake *= Math.exp(-7 * dt);
        if (dt > 0 && shake > 0.004) {
          const amount = CAMERAS[cameraIndex].fixed ? shake * 0.3 : shake;
          camera.position.x += (Math.random() - 0.5) * amount;
          camera.position.y += (Math.random() - 0.5) * amount;
        }
      }
      const base = camera.aspect < 1 ? 78 : 62; // màn hình dọc cần góc rộng hơn
      const fov = base + (state.mode === 'menu' ? 0 : R.clamp(player.speed / 58, 0, 1) * 18);
      if (Math.abs(camera.fov - fov) > 0.05) {
        camera.fov += (fov - camera.fov) * R.damp(4, dt);
        camera.updateProjectionMatrix();
      }
    }

    function updateEffects(dt) {
      for (const car of cars) {
        const sliding = Math.abs(car.slip) > 4.2 && Math.abs(car.speed) > 6;
        const dusty = car.offroad && Math.abs(car.speed) > 7;
        if (sliding || dusty) {
          const side = Math.random() > 0.5 ? 0.9 : -0.9;
          const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
          particles.emit(car.x - fx * 1.5 + fz * side, car.z - fz * 1.5 - fx * side, dusty, dt);
        }
      }
      particles.update(dt);
    }

    function render(dt) {
      cars.forEach((car, i) => models[i].sync(car, dt));
      updateEffects(dt);
      updateCamera(dt);
      sun.position.set(player.x, 0, player.z).add(sunOffset);
      sun.target.position.set(player.x, 0, player.z);
      hud.update(state);
      audio.update(player, state.mode !== 'menu' && !state.paused);
      renderer.render(scene, camera);
    }

    function resize() {
      const w = window.innerWidth, h = window.innerHeight;
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    }
    window.addEventListener('resize', resize);

    let last = performance.now();
    function frame(now) {
      requestAnimationFrame(frame);
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      if (!state.paused) {
        // Chia đều khung hình thành các bước nhỏ, nên xe đi đúng bằng thời gian đã trôi qua và không bị giật.
        const n = Math.ceil(dt / STEP - 0.05);
        for (let i = 0; i < n; i++) step(dt / n);
      }
      render(state.paused ? 0 : dt);
    }

    resize();
    openMenu();
    requestAnimationFrame(frame);
    return { state, track, step, startRace, setPaused, renderer };
  }

  /** Khói lốp và bụi cỏ: một nhóm sprite dùng đi dùng lại. */
  function createParticles(scene) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d'), g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
    g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(c);
    const pool = Array.from({ length: 70 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
      s.visible = false;
      scene.add(s);
      return { s, life: 0, max: 1 };
    });
    let next = 0, budget = 0;
    return {
      emit(x, z, dusty, dt) {
        budget = Math.min(3, budget + dt * 60); // tối đa khoảng 60 hạt mỗi giây cho mỗi xe
        if (budget < 1) return;
        budget -= 1;
        const p = pool[next];
        next = (next + 1) % pool.length;
        p.life = p.max = dusty ? 0.6 : 0.85;
        p.s.position.set(x, 0.35, z);
        p.s.material.color.setHex(dusty ? 0xa98f5e : 0xf1f3f6);
        p.s.visible = true;
      },
      update(dt) {
        for (const p of pool) {
          if (p.life <= 0) continue;
          p.life -= dt;
          if (p.life <= 0) { p.s.visible = false; continue; }
          const t = 1 - p.life / p.max;
          p.s.position.y += dt * 1.1;
          p.s.scale.setScalar(0.7 + t * 2.4);
          p.s.material.opacity = 0.5 * (1 - t);
        }
      },
    };
  }

  try {
    R.game = createGame();
  } catch (err) {
    console.error(err);
    $('menu').hidden = true;
    $('error').hidden = false;
  }
})(window.Racing);
