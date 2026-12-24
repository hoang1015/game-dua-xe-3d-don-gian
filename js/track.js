/*
 * track.js - Đường đua: phần toán học (vị trí, hướng, độ cong) và phần hình ảnh.
 *
 * Quy ước hướng dùng trong cả game:
 *   - heading = 0 nghĩa là nhìn về +z; hướng tiến = (sin(heading), cos(heading)).
 *   - "lateral" (độ lệch ngang) dương = lệch sang TRÁI so với tim đường.
 */
(function (R) {
  'use strict';

  // Các điểm điều khiển [x, z] của đường đua (mét). Sửa ở đây để đổi hình dạng đường.
  const CONTROL_POINTS = [
    [-70, 120], [0, 122], [75, 120], [140, 100], [165, 45],
    [135, -5], [78, -22], [55, -63], [76, -106], [60, -155],
    [0, -170], [-60, -145], [-75, -90], [-60, -35], [-95, 10],
    [-155, 25], [-175, 75], [-135, 115],
  ];

  const ROAD_HALF = 7;      // nửa bề rộng mặt đường
  const CURB_WIDTH = 1.1;   // bề rộng gờ đỏ trắng
  const WALL_OFFSET = 13.5; // khoảng cách từ tim đường tới hàng rào
  const SAMPLES = 900;      // số mẫu chia đều dọc đường

  /** Tính sẵn mọi số liệu của đường đua. Không phụ thuộc vào phần hình ảnh. */
  function createTrack() {
    const curve = new THREE.CatmullRomCurve3(
      CONTROL_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
    curve.arcLengthDivisions = 4000;

    const n = SAMPLES;
    const pts = curve.getSpacedPoints(n);
    pts.length = n; // điểm cuối trùng điểm đầu
    const length = curve.getLength();
    const ds = length / n;

    const px = new Float64Array(n), pz = new Float64Array(n);
    const tx = new Float64Array(n), tz = new Float64Array(n);
    const heading = new Float64Array(n), curvature = new Float64Array(n);

    for (let i = 0; i < n; i++) { px[i] = pts[i].x; pz[i] = pts[i].z; }
    for (let i = 0; i < n; i++) {
      const a = (i - 1 + n) % n, b = (i + 1) % n;
      const dx = px[b] - px[a], dz = pz[b] - pz[a];
      const len = Math.hypot(dx, dz);
      tx[i] = dx / len; tz[i] = dz / len;
      heading[i] = Math.atan2(tx[i], tz[i]);
    }
    // Độ cong lấy trên cửa sổ vài mẫu cho đỡ nhiễu. Dương = cua trái.
    const W = 3;
    for (let i = 0; i < n; i++) {
      const d = R.wrapAngle(heading[(i + W) % n] - heading[(i - W + n) % n]);
      curvature[i] = d / (2 * W * ds);
    }

    const track = {
      n, ds, length, px, pz, tx, tz, heading, curvature,
      roadHalf: ROAD_HALF, curbWidth: CURB_WIDTH, wallOffset: WALL_OFFSET,

      /** Tọa độ thế giới tại mẫu i, lệch ngang `lateral`. */
      pointAt(i, lateral) {
        i = ((i % n) + n) % n;
        return { x: px[i] + tz[i] * lateral, z: pz[i] - tx[i] * lateral, heading: heading[i] };
      },

      /** Mẫu gần nhất. Có `hint` thì chỉ tìm quanh đó, nên xe không "nhảy" sang đoạn đường khác. */
      nearest(x, z, hint) {
        let best = 0, bestD = Infinity;
        const from = hint === undefined ? 0 : hint - 15;
        const to = hint === undefined ? n - 1 : hint + 15;
        for (let k = from; k <= to; k++) {
          const i = ((k % n) + n) % n;
          const dx = x - px[i], dz = z - pz[i], d = dx * dx + dz * dz;
          if (d < bestD) { bestD = d; best = i; }
        }
        return best;
      },

      /** Chiếu một điểm lên đường: s = quãng đường dọc tim đường, lateral = độ lệch ngang. */
      project(x, z, hint) {
        const i = this.nearest(x, z, hint);
        const dx = x - px[i], dz = z - pz[i];
        const along = R.clamp(dx * tx[i] + dz * tz[i], -ds, ds);
        return { index: i, s: i * ds + along, lateral: dx * tz[i] - dz * tx[i] };
      },
    };

    track.idealSpeed = buildSpeedProfile(track);
    return track;
  }

  /** Tốc độ hợp lý tại từng điểm: giới hạn bởi khúc cua rồi lùi dần để có chỗ phanh. */
  function buildSpeedProfile(track) {
    const LATERAL = 21, BRAKING = 15, TOP = 60;
    const v = new Float64Array(track.n);
    for (let i = 0; i < track.n; i++) {
      v[i] = Math.min(TOP, Math.sqrt(LATERAL / Math.max(1e-4, Math.abs(track.curvature[i]))));
    }
    for (let k = 2 * track.n - 1; k >= 0; k--) {
      const i = k % track.n, next = (i + 1) % track.n;
      v[i] = Math.min(v[i], Math.sqrt(v[next] * v[next] + 2 * BRAKING * track.ds));
    }
    return v;
  }

  // ---------------------------------------------------------------- hình ảnh

  function canvasTexture(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  }

  function speckle(ctx, w, h, count, rng, light, dark, alpha) {
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = rng() > 0.5 ? light : dark;
      ctx.globalAlpha = alpha * rng();
      ctx.fillRect(rng() * w, rng() * h, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Dải băng chạy dọc đường giữa hai độ lệch ngang a (trái) và b (phải).
   * ya/yb là độ cao hai mép: cùng một độ lệch nhưng khác độ cao thì thành bức tường.
   */
  function ribbon(track, a, b, ya, yb, repeats) {
    const n = track.n, pos = [], uv = [], idx = [];
    for (let k = 0; k <= n; k++) {
      const l = track.pointAt(k, a), r = track.pointAt(k, b);
      pos.push(l.x, ya, l.z, r.x, yb, r.z);
      const v = (k / n) * repeats;
      uv.push(0, v, 1, v);
      if (k < n) {
        const i = k * 2;
        idx.push(i, i + 1, i + 3, i, i + 3, i + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function buildRoad(track, group, rng) {
    const roadTex = canvasTexture(256, 512, (ctx, w, h) => {
      ctx.fillStyle = '#4a4d54'; ctx.fillRect(0, 0, w, h);
      speckle(ctx, w, h, 5000, rng, '#6d7078', '#2f3136', 0.5);
      ctx.fillStyle = '#f2f2f2';
      ctx.fillRect(7, 0, 6, h); ctx.fillRect(w - 13, 0, 6, h);
      ctx.fillRect(w / 2 - 3, 0, 6, h * 0.4);
    });
    const road = new THREE.Mesh(
      ribbon(track, ROAD_HALF, -ROAD_HALF, 0.04, 0.04, Math.round(track.length / 14)),
      new THREE.MeshLambertMaterial({ map: roadTex }));
    road.receiveShadow = true;
    group.add(road);

    const curbTex = canvasTexture(4, 64, (ctx, w, h) => {
      ctx.fillStyle = '#e23b3b'; ctx.fillRect(0, 0, w, h / 2);
      ctx.fillStyle = '#fafafa'; ctx.fillRect(0, h / 2, w, h / 2);
    });
    const curbMat = new THREE.MeshLambertMaterial({ map: curbTex });
    const outer = ROAD_HALF + CURB_WIDTH;
    for (const [a, b, ya, yb] of [[outer, ROAD_HALF, 0.05, 0.1], [-ROAD_HALF, -outer, 0.1, 0.05]]) {
      const curb = new THREE.Mesh(ribbon(track, a, b, ya, yb, Math.round(track.length / 4)), curbMat);
      curb.receiveShadow = true;
      group.add(curb);
    }

    const wallTex = canvasTexture(64, 128, (ctx, w, h) => {
      ctx.fillStyle = '#f4f6fa'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#2b62d9'; ctx.fillRect(0, 0, w, h / 2);
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(0, 0, 8, h);
    });
    const wallMat = new THREE.MeshLambertMaterial({ map: wallTex, side: THREE.DoubleSide });
    for (const side of [WALL_OFFSET, -WALL_OFFSET]) {
      const wall = new THREE.Mesh(ribbon(track, side, side, 0, 1, Math.round(track.length / 10)), wallMat);
      wall.castShadow = true;
      group.add(wall);
    }
  }

  function buildStartLine(track, group) {
    const checker = canvasTexture(224, 32, (ctx, w, h) => {
      const s = 16;
      for (let y = 0; y < h / s; y++) for (let x = 0; x < w / s; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#111' : '#fff';
        ctx.fillRect(x * s, y * s, s, s);
      }
    });
    const line = new THREE.Mesh(
      new THREE.PlaneGeometry(ROAD_HALF * 2, 2).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ map: checker }));
    const gate = new THREE.Group();
    line.position.y = 0.07;
    line.receiveShadow = true;
    gate.add(line);

    const steel = new THREE.MeshLambertMaterial({ color: 0x39404d });
    for (const x of [-14.2, 14.2]) { // ngoài hàng rào, để xe không chạy xuyên cột
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.7, 8, 0.7), steel);
      post.position.set(x, 4, 0);
      post.castShadow = true;
      gate.add(post);
    }
    const banner = canvasTexture(1472, 96, (ctx, w, h) => {
      ctx.fillStyle = '#101828'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = (i % 4 < 2) === (i % 2 === 0) ? '#fff' : '#000';
        ctx.fillRect((i % 6) * 16, Math.floor(i / 6) * 48, 16, 48);
        ctx.fillRect(w - 96 + (i % 6) * 16, Math.floor(i / 6) * 48, 16, 48);
      }
      ctx.fillStyle = '#ffd23f';
      ctx.font = '900 62px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('XUẤT PHÁT  •  VỀ ĐÍCH', w / 2, h / 2 + 4);
    });
    const face = new THREE.MeshBasicMaterial({ map: banner });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(29.1, 1.9, 0.95), [steel, steel, steel, steel, face, face]);
    beam.position.y = 7.4;
    beam.castShadow = true;
    gate.add(beam);

    const p = track.pointAt(0, 0);
    gate.position.set(p.x, 0, p.z);
    gate.rotation.y = p.heading;
    group.add(gate);
  }

  function buildGround(group, rng) {
    const tex = canvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#5fa443'; ctx.fillRect(0, 0, w, h);
      speckle(ctx, w, h, 6000, rng, '#7cc257', '#467f31', 0.5);
    });
    tex.repeat.set(140, 140);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ map: tex }));
    ground.receiveShadow = true;
    group.add(ground);
  }

  /** Rải cây ngẫu nhiên, tránh đường đua và khán đài. */
  function buildTrees(track, group, rng, blocked) {
    const spots = [];
    for (let tries = 0; tries < 6000 && spots.length < 420; tries++) {
      const x = (rng() - 0.5) * 620, z = (rng() - 0.5) * 620;
      const i = track.nearest(x, z);
      if (Math.hypot(x - track.px[i], z - track.pz[i]) < WALL_OFFSET + 6) continue;
      if (blocked.some((b) => Math.hypot(x - b.x, z - b.z) < b.r)) continue;
      spots.push({ x, z, s: 0.8 + rng() * 0.9, r: rng() * Math.PI });
    }
    const parts = [
      [new THREE.CylinderGeometry(0.35, 0.5, 2.4, 6).translate(0, 1.2, 0), 0x7a5230],
      [new THREE.ConeGeometry(2.6, 4.2, 7).translate(0, 4, 0), 0x2f7d3b],
      [new THREE.ConeGeometry(1.9, 3.6, 7).translate(0, 6.2, 0), 0x3c9549],
    ];
    const m = new THREE.Object3D(), color = new THREE.Color();
    for (const [geo, hex] of parts) {
      const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ flatShading: true }), spots.length);
      spots.forEach((p, i) => {
        m.position.set(p.x, 0, p.z); m.rotation.y = p.r; m.scale.setScalar(p.s);
        m.updateMatrix();
        mesh.setMatrixAt(i, m.matrix);
        mesh.setColorAt(i, color.setHex(hex).offsetHSL(0, 0, ((i * 37) % 10 - 5) / 100));
      });
      mesh.castShadow = true;
      group.add(mesh);
    }
  }

  /** Khán đài cạnh vạch xuất phát, trả về vùng cần tránh trồng cây. */
  function buildGrandstand(track, group, rng) {
    const stand = new THREE.Group();
    const concrete = new THREE.MeshLambertMaterial({ color: 0xb9c0cb });
    const people = [];
    for (let row = 0; row < 6; row++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(46, 1 + row, 1.8), concrete);
      step.position.set(0, (1 + row) / 2, row * 1.8);
      step.castShadow = step.receiveShadow = true;
      stand.add(step);
      for (let k = 0; k < 38; k++) if (rng() > 0.2) people.push([-22 + k * 1.19, 1.45 + row, row * 1.8]);
    }
    const crowd = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.6, 0.95, 0.5), new THREE.MeshLambertMaterial(), people.length);
    const m = new THREE.Matrix4(), color = new THREE.Color();
    people.forEach((p, i) => {
      crowd.setMatrixAt(i, m.makeTranslation(p[0], p[1], p[2]));
      crowd.setColorAt(i, color.setHSL(rng(), 0.75, 0.6));
    });
    stand.add(crowd);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(48, 0.4, 13), new THREE.MeshLambertMaterial({ color: 0xd94141 }));
    roof.position.set(0, 11, 4.6); roof.rotation.x = -0.08; roof.castShadow = true;
    stand.add(roof);
    for (const x of [-23, 0, 23]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 11, 0.5), concrete);
      post.position.set(x, 5.5, 10.2);
      stand.add(post);
    }
    // Đặt bên trái đường, mặt khán đài (phía -z của nó) quay về đường.
    const i = 14, p = track.pointAt(i, WALL_OFFSET + 4);
    stand.position.set(p.x, 0, p.z);
    stand.rotation.y = Math.atan2(track.tz[i], -track.tx[i]);
    group.add(stand);
    return { x: p.x, z: p.z, r: 32 };
  }

  function buildBackdrop(group, rng) {
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(850, 24, 16),
      new THREE.MeshBasicMaterial({
        side: THREE.BackSide, fog: false, depthWrite: false,
        map: canvasTexture(4, 256, (ctx, w, h) => {
          const g = ctx.createLinearGradient(0, 0, 0, h);
          g.addColorStop(0, '#2f7fd6'); g.addColorStop(0.36, '#86c5f2');
          g.addColorStop(0.5, '#dcefFA'); g.addColorStop(1, '#dcefFA');
          ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
        }),
      }));
    group.add(sky);

    const hills = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1, 1, 6), new THREE.MeshLambertMaterial({ flatShading: true }), 46);
    const clouds = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), 66);
    const m = new THREE.Object3D(), color = new THREE.Color();
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2 + rng() * 0.1, r = 430 + rng() * 170, h = 45 + rng() * 85;
      m.position.set(Math.cos(a) * r, h / 2 - 3, Math.sin(a) * r);
      m.rotation.set(0, rng() * 3, 0); m.scale.set(60 + rng() * 60, h, 60 + rng() * 60);
      m.updateMatrix(); hills.setMatrixAt(i, m.matrix);
      hills.setColorAt(i, color.setHSL(0.33 + rng() * 0.06, 0.32, 0.38 + rng() * 0.12));
    }
    for (let c = 0; c < 22; c++) {
      const a = rng() * Math.PI * 2, r = 260 + rng() * 380, y = 130 + rng() * 90, s = 10 + rng() * 12;
      for (let k = 0; k < 3; k++) {
        m.position.set(Math.cos(a) * r + (k - 1) * s * 1.2, y + (k === 1 ? s * 0.25 : 0), Math.sin(a) * r);
        m.rotation.set(0, 0, 0); m.scale.set(s * (k === 1 ? 1.2 : 0.9), s * 0.45, s * 0.8);
        m.updateMatrix(); clouds.setMatrixAt(c * 3 + k, m.matrix);
      }
    }
    group.add(hills, clouds);
  }

  function buildTrackScene(track) {
    const rng = R.seededRandom(20233);
    const group = new THREE.Group();
    buildGround(group, rng);
    buildRoad(track, group, rng);
    buildStartLine(track, group);
    const stand = buildGrandstand(track, group, rng);
    buildTrees(track, group, rng, [stand]);
    buildBackdrop(group, rng);
    return group;
  }

  R.createTrack = createTrack;
  R.buildTrackScene = buildTrackScene;
})(window.Racing);
