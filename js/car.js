/* car.js - Vật lý xe (kiểu arcade), va chạm, người lái máy và mô hình 3D của xe. */
(function (R) {
  'use strict';

  // Thông số xe. Đơn vị: mét, giây.
  const ENGINE = 17;          // gia tốc động cơ
  const BRAKE = 34;           // lực phanh
  const REVERSE_ACCEL = 9;
  const REVERSE_MAX = 11;
  const AIR_DRAG = 0.0041;    // sức cản gió, quyết định tốc độ tối đa (~210 km/h)
  const ROLL_DRAG = 0.05;
  const GRASS_DRAG = 0.55;    // chạy trên cỏ bị ì lại
  const WHEELBASE = 2.6;
  const MAX_STEER = 0.5;      // góc đánh lái tối đa (rad)
  const LATERAL_LIMIT = 30;   // gia tốc ngang tối đa khi vào cua
  const GRIP = 9;             // độ bám: càng lớn càng ít trượt
  const GRIP_DRIFT = 2.4;     // độ bám khi kéo phanh tay
  const GRIP_GRASS = 5;
  const HALF_WIDTH = 1.05;
  const HALF_LENGTH = 2.15;
  const BODY_CIRCLES = [1.15, -1.15]; // mỗi xe là 2 hình tròn đặt trước/sau
  const BODY_RADIUS = 1.15;

  function createCar(options) {
    return Object.assign({
      x: 0, z: 0, heading: 0, vx: 0, vz: 0,
      steer: 0, speed: 0, slip: 0, wheelSpin: 0,
      trackIndex: 0, trackS: 0, lateral: 0, offroad: false, braking: false,
      progress: 0,            // tổng quãng đường dọc tim đường, tính từ vạch xuất phát
      lapsDone: 0, lapStart: 0, bestLap: null, finishTime: null,
      wallHit: 0,             // lực va tường ở bước gần nhất (để phát tiếng và rung)
      stuckTime: 0,
      input: { throttle: 0, brake: 0, steer: 0, handbrake: false },
    }, options);
  }

  /** Đặt xe lên đường tại mẫu `index`; `progress` cho biết đã đi được bao xa. */
  function placeCar(car, track, index, lateral, progress) {
    const p = track.pointAt(index, lateral);
    car.x = p.x; car.z = p.z; car.heading = p.heading;
    car.vx = car.vz = car.speed = car.steer = car.slip = 0;
    const proj = track.project(car.x, car.z);
    car.trackIndex = proj.index; car.trackS = proj.s; car.lateral = proj.lateral;
    car.offroad = car.braking = false; car.stuckTime = 0; car.wallHit = 0;
    car.progress = progress;
  }

  /** Đưa xe về giữa đường tại chỗ đang đứng, không cho lợi thêm quãng đường. */
  function resetToTrack(car, track) {
    placeCar(car, track, car.trackIndex, 0, car.progress);
  }

  function stepCar(car, track, dt) {
    const input = car.input;
    // Vô lăng xoay dần chứ không đổi ngay; thả phím thì trả lái nhanh hơn lúc bẻ lái.
    car.steer += (R.clamp(input.steer, -1, 1) - car.steer) * R.damp(input.steer === 0 ? 12 : 8, dt);

    let fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    let forward = car.vx * fx + car.vz * fz;

    // --- Dọc theo thân xe: ga, phanh, sức cản
    let accel = input.throttle * ENGINE;
    car.braking = false;
    if (input.brake > 0) {
      if (forward > 0.5) { accel -= input.brake * BRAKE; car.braking = true; }
      else if (forward > -REVERSE_MAX) accel -= input.brake * REVERSE_ACCEL;
    }
    accel -= AIR_DRAG * forward * Math.abs(forward) + ROLL_DRAG * forward;
    if (car.offroad) accel -= GRASS_DRAG * forward;
    if (input.handbrake) accel -= Math.sign(forward) * Math.min(7, Math.abs(forward) / dt);
    car.vx += fx * accel * dt;
    car.vz += fz * accel * dt;

    // --- Đánh lái: mô hình xe đạp, giới hạn bởi lực bám ngang
    forward = car.vx * fx + car.vz * fz;
    const limit = LATERAL_LIMIT * (input.handbrake ? 1.45 : 1) * (car.offroad ? 0.7 : 1);
    const maxYaw = Math.min(2.6, limit / Math.max(1, Math.abs(forward)));
    const yaw = R.clamp((Math.tan(car.steer * MAX_STEER) / WHEELBASE) * forward, -maxYaw, maxYaw);
    // Khi bị giới hạn, lái nhẹ vẫn phải khác lái hết cỡ.
    car.heading = R.wrapAngle(car.heading + R.clamp(yaw, -maxYaw * Math.abs(car.steer), maxYaw * Math.abs(car.steer)) * dt);

    // --- Trượt ngang: lốp triệt tiêu dần vận tốc ngang
    fx = Math.sin(car.heading); fz = Math.cos(car.heading);
    forward = car.vx * fx + car.vz * fz;
    let side = car.vx * fz - car.vz * fx;
    const grip = input.handbrake ? GRIP_DRIFT : car.offroad ? GRIP_GRASS : GRIP;
    side *= Math.exp(-grip * dt);
    car.vx = fx * forward + fz * side;
    car.vz = fz * forward - fx * side;
    car.slip = side;
    car.speed = forward;
    car.wheelSpin += forward * dt / 0.42;

    car.x += car.vx * dt;
    car.z += car.vz * dt;
    updateTrackPosition(car, track);
  }

  /** Cập nhật vị trí trên đường, chặn ở hàng rào và cộng dồn quãng đường. */
  function updateTrackPosition(car, track) {
    const p = track.project(car.x, car.z, car.trackIndex);
    // Xe đứng xiên thì đầu hoặc đuôi chạm tường trước, nên phải chặn sớm hơn.
    const turn = car.heading - track.heading[p.index];
    const limit = track.wallOffset - HALF_WIDTH * Math.abs(Math.cos(turn)) - HALF_LENGTH * Math.abs(Math.sin(turn));
    car.wallHit = 0;
    if (Math.abs(p.lateral) > limit) {
      const sign = Math.sign(p.lateral);
      const nx = track.tz[p.index] * sign, nz = -track.tx[p.index] * sign; // hướng ra ngoài
      const excess = Math.abs(p.lateral) - limit;
      car.x -= nx * excess; car.z -= nz * excess;
      p.lateral = sign * limit;
      const out = car.vx * nx + car.vz * nz;
      if (out > 0) {
        car.vx -= nx * out * 1.25; car.vz -= nz * out * 1.25;
        const scrub = 1 - Math.min(0.3, out * 0.018);
        car.vx *= scrub; car.vz *= scrub;
        car.wallHit = out;
        // Xoay nhẹ đầu xe dọc theo tường để không bị kẹt.
        const along = Math.cos(R.wrapAngle(car.heading - track.heading[p.index])) >= 0 ? 0 : Math.PI;
        car.heading += R.wrapAngle(track.heading[p.index] + along - car.heading) * Math.min(0.12, out * 0.02);
      }
    }
    let delta = p.s - car.trackS;
    if (delta > track.length / 2) delta -= track.length;
    else if (delta < -track.length / 2) delta += track.length;
    car.progress += delta;
    car.trackS = p.s; car.trackIndex = p.index; car.lateral = p.lateral;
    car.offroad = Math.abs(p.lateral) > track.roadHalf + track.curbWidth;
  }

  /** Xử lý va chạm giữa mọi cặp xe. Trả về lực va mạnh nhất có liên quan tới `watch`. */
  function collideCars(cars, watch) {
    let strongest = 0;
    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i], b = cars[j];
        if (Math.abs(a.x - b.x) > 6 || Math.abs(a.z - b.z) > 6) continue;
        for (const oa of BODY_CIRCLES) for (const ob of BODY_CIRCLES) {
          let dx = b.x + Math.sin(b.heading) * ob - a.x - Math.sin(a.heading) * oa;
          let dz = b.z + Math.cos(b.heading) * ob - a.z - Math.cos(a.heading) * oa;
          let d = Math.hypot(dx, dz);
          if (d >= BODY_RADIUS * 2) continue;
          if (d < 1e-4) { dx = 1; dz = 0; d = 1; }
          const nx = dx / d, nz = dz / d, push = (BODY_RADIUS * 2 - Math.min(d, BODY_RADIUS * 2)) / 2;
          a.x -= nx * push; a.z -= nz * push;
          b.x += nx * push; b.z += nz * push;
          const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
          if (closing > 0) {
            const impulse = closing * 0.62;
            a.vx -= nx * impulse; a.vz -= nz * impulse;
            b.vx += nx * impulse; b.vz += nz * impulse;
            if (a === watch || b === watch) strongest = Math.max(strongest, closing);
          }
        }
      }
    }
    return strongest;
  }

  /**
   * Người lái máy: nhìn tới một điểm phía trước để đánh lái, chạy theo tốc độ
   * hợp lý của đường, tránh xe phía trước. `pace` là hệ số tốc độ (1 = hết sức).
   */
  function driveAI(car, track, cars, pace, dt) {
    const ahead = Math.round((7 + Math.max(0, car.speed) * 0.38) / track.ds);

    let lane = car.lane;
    for (const other of cars) {
      if (other === car) continue;
      const gap = other.progress - car.progress;
      // Lấy phần dư vì xe phía trước có thể hơn hoặc kém một vòng.
      const near = gap - Math.round(gap / track.length) * track.length;
      if (near > 0 && near < 8 + car.speed * 0.35 && Math.abs(other.lateral - car.lateral) < 2.8 && other.speed < car.speed + 2) {
        lane = other.lateral > 0 ? other.lateral - 3.6 : other.lateral + 3.6;
      }
    }
    car.laneNow += (R.clamp(lane, -5, 5) - car.laneNow) * R.damp(1.8, dt);

    const target = track.pointAt(car.trackIndex + ahead, car.laneNow);
    const angle = R.wrapAngle(Math.atan2(target.x - car.x, target.z - car.z) - car.heading);
    const input = car.input;
    input.steer = R.clamp(angle * 3.2, -1, 1);
    input.handbrake = false;

    const wanted = track.idealSpeed[(car.trackIndex + 2) % track.n] * pace;
    input.throttle = car.speed < wanted ? 1 : 0;
    input.brake = car.speed > wanted + 2.5 ? R.clamp((car.speed - wanted) / 10, 0.2, 1) : 0;

    // Bị kẹt (đâm tường, xe khác chặn) thì tự về đường, ở làn đang muốn đi để không kẹt lại chỗ cũ.
    car.stuckTime = Math.abs(car.speed) < 2.5 ? car.stuckTime + dt : 0;
    if (car.stuckTime > 2.5) placeCar(car, track, car.trackIndex, R.clamp(lane, -5, 5), car.progress);
  }

  // ---------------------------------------------------------------- mô hình 3D

  /** Tạo khối từ hình bóng nhìn ngang [z, y], dày `width` theo trục x. */
  function sideProfile(points, width, bevel) {
    const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2,
    });
    return g.rotateY(-Math.PI / 2).translate(width / 2 - bevel, 0, 0);
  }

  function buildCarModel(color) {
    const root = new THREE.Group(), body = new THREE.Group();
    root.add(body);
    const paint = new THREE.MeshPhongMaterial({ color, shininess: 90, specular: 0x888888 });
    const dark = new THREE.MeshPhongMaterial({ color: 0x1b1e25, shininess: 40 });
    const glass = new THREE.MeshPhongMaterial({ color: 0x162334, shininess: 160, specular: 0xaaccff });
    const white = new THREE.MeshPhongMaterial({ color: 0xffffff, shininess: 60 });
    const add = (geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      body.add(m);
      return m;
    };

    add(sideProfile([[-2.05, 0.42], [2.1, 0.36], [2.15, 0.6], [1.2, 0.88], [-1.5, 0.98], [-2.1, 0.9]], 1.9, 0.08), paint, 0, 0, 0);
    add(sideProfile([[-1.45, 0.95], [0.95, 0.88], [0.2, 1.36], [-0.75, 1.4]], 1.5, 0.08), glass, 0, 0, 0);
    add(new THREE.BoxGeometry(1.3, 0.07, 0.85), paint, 0, 1.47, -0.27);         // nóc
    add(new THREE.BoxGeometry(0.34, 0.03, 0.9), white, 0, 1.52, -0.27);         // sọc nóc
    add(new THREE.BoxGeometry(0.34, 0.03, 1.02), white, 0, 0.853, 1.62).rotation.x = 0.29; // sọc nắp ca-pô
    add(new THREE.BoxGeometry(2.02, 0.16, 4.1), dark, 0, 0.32, 0);              // gầm
    add(new THREE.BoxGeometry(1.85, 0.07, 0.42), paint, 0, 1.36, -1.95);        // cánh gió
    for (const x of [-0.65, 0.65]) add(new THREE.BoxGeometry(0.08, 0.4, 0.25), dark, x, 1.16, -1.92);

    const lamp = new THREE.MeshBasicMaterial({ color: 0xfff6d0 });
    const brake = new THREE.MeshBasicMaterial({ color: 0x8c1212 });
    for (const x of [-0.68, 0.68]) {
      add(new THREE.BoxGeometry(0.42, 0.14, 0.08), lamp, x, 0.62, 2.19).castShadow = false;
      add(new THREE.BoxGeometry(0.46, 0.15, 0.08), brake, x, 0.76, -2.17).castShadow = false;
    }

    const tyreGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.36, 18).rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.38, 6).rotateZ(Math.PI / 2);
    const tyreMat = new THREE.MeshLambertMaterial({ color: 0x17181b });
    const rimMat = new THREE.MeshPhongMaterial({ color: 0xc9ced6, shininess: 80, flatShading: true });
    const wheels = [], pivots = [];
    for (const [x, z] of [[-0.95, 1.32], [0.95, 1.32], [-0.95, -1.32], [0.95, -1.32]]) {
      const pivot = new THREE.Group(), wheel = new THREE.Group();
      const tyre = new THREE.Mesh(tyreGeo, tyreMat);
      tyre.castShadow = true;
      wheel.add(tyre, new THREE.Mesh(rimGeo, rimMat));
      pivot.add(wheel);
      pivot.position.set(x, 0.42, z);
      root.add(pivot);
      wheels.push(wheel);
      if (z > 0) pivots.push(pivot);
    }

    let brakeLit = 0; // giữ đèn phanh sáng thêm một chút cho khỏi nhấp nháy
    return {
      root,
      /** Chép trạng thái vật lý sang mô hình, kèm độ nghiêng thân xe khi cua và phanh. */
      sync(car, dt) {
        root.position.set(car.x, 0.04, car.z);
        root.rotation.y = car.heading;
        for (const w of wheels) w.rotation.x = car.wheelSpin % (Math.PI * 2);
        for (const p of pivots) p.rotation.y = car.steer * 0.45;
        const k = R.damp(8, dt);
        const roll = R.clamp(car.steer * car.speed * 0.0016, -0.07, 0.07);
        const pitch = car.braking ? 0.025 : car.input.throttle > 0 && car.speed < 40 ? -0.018 : 0;
        body.rotation.z += (roll - body.rotation.z) * k;
        body.rotation.x += (pitch - body.rotation.x) * k;
        brakeLit = car.braking || car.input.handbrake ? 0.15 : brakeLit - dt;
        brake.color.setHex(brakeLit > 0 ? 0xff2a2a : 0x8c1212);
      },
    };
  }

  Object.assign(R, { createCar, placeCar, resetToTrack, stepCar, collideCars, driveAI, buildCarModel });
})(window.Racing);
