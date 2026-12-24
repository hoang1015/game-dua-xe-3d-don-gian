/* hud.js - Thông tin trên màn hình: vòng, hạng, đồng hồ, bản đồ nhỏ, bảng kết quả. */
(function (R) {
  'use strict';

  const $ = (id) => document.getElementById(id);

  /** Chỉ ghi vào DOM khi nội dung thực sự đổi. */
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  function createHud(track) {
    const el = {};
    for (const id of ['lap', 'position', 'time', 'best', 'speed', 'speedBar', 'message', 'wrongWay', 'results', 'resultTitle'])
      el[id] = $(id);
    const map = createMinimap(track, $('minimap'));
    let messageTimer = 0;

    return {
      update(state) {
        const p = state.player;
        setText(el.lap, Math.min(state.laps, p.lapsDone + 1) + '/' + state.laps);
        setText(el.position, state.position + '/' + state.cars.length);
        setText(el.time, R.formatTime(p.finishTime !== null ? p.finishTime : state.raceTime));
        setText(el.best, R.formatTime(state.bestLap));
        const kmh = Math.round(Math.abs(p.speed) * 3.6);
        setText(el.speed, String(kmh));
        el.speedBar.style.transform = 'scaleX(' + R.clamp(kmh / 220, 0, 1).toFixed(3) + ')';
        el.wrongWay.hidden = !state.wrongWay;
        map(state.cars, p);
      },

      /** Hiện chữ lớn giữa màn hình trong `seconds` giây (0 = giữ nguyên). */
      message(text, seconds) {
        clearTimeout(messageTimer);
        el.message.textContent = text;
        el.message.classList.remove('pop');
        void el.message.offsetWidth; // chạy lại hiệu ứng
        el.message.classList.add('pop');
        if (seconds) messageTimer = setTimeout(() => { el.message.textContent = ''; }, seconds * 1000);
      },

      results(ranking, player) {
        const place = ranking.indexOf(player) + 1;
        setText(el.resultTitle, place === 1 ? 'Bạn về nhất!' : 'Bạn về thứ ' + place);
        el.results.replaceChildren(...ranking.map((car, i) => {
          const row = document.createElement('tr');
          if (car === player) row.className = 'me';
          const cells = [
            String(i + 1), car.name,
            car.finishTime === null ? 'đang chạy' : R.formatTime(car.finishTime),
            R.formatTime(car.bestLap),
          ];
          cells.forEach((text, k) => {
            const td = document.createElement('td');
            if (k === 1) {
              const dot = document.createElement('i');
              dot.style.background = car.css;
              td.append(dot);
            }
            td.append(text);
            row.append(td);
          });
          return row;
        }));
      },
    };
  }

  function createMinimap(track, canvas) {
    const size = 180, dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = canvas.height = size * dpr;
    const ctx = canvas.getContext('2d');

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < track.n; i++) {
      minX = Math.min(minX, track.px[i]); maxX = Math.max(maxX, track.px[i]);
      minZ = Math.min(minZ, track.pz[i]); maxZ = Math.max(maxZ, track.pz[i]);
    }
    const scale = (size - 28) / Math.max(maxX - minX, maxZ - minZ);
    const toX = (x) => size / 2 + (x - (minX + maxX) / 2) * scale;
    const toY = (z) => size / 2 + (z - (minZ + maxZ) / 2) * scale;

    const path = new Path2D();
    for (let i = 0; i < track.n; i += 4) path.lineTo(toX(track.px[i]), toY(track.pz[i]));
    path.closePath();

    return function draw(cars, player) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(8,12,22,.75)'; ctx.lineWidth = 11; ctx.stroke(path);
      ctx.strokeStyle = '#eef2f8'; ctx.lineWidth = 6; ctx.stroke(path);
      const a = track.pointAt(0, 11), b = track.pointAt(0, -11);
      ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(toX(a.x), toY(a.z)); ctx.lineTo(toX(b.x), toY(b.z)); ctx.stroke();
      // Vẽ xe của người chơi sau cùng để luôn nằm trên.
      for (const car of [...cars.filter((c) => c !== player), player]) {
        ctx.beginPath();
        ctx.arc(toX(car.x), toY(car.z), car === player ? 6 : 4.5, 0, Math.PI * 2);
        ctx.fillStyle = car.css; ctx.fill();
        ctx.lineWidth = car === player ? 2.5 : 1.5;
        ctx.strokeStyle = car === player ? '#fff' : '#0b1020'; ctx.stroke();
      }
    };
  }

  R.createHud = createHud;
})(window.Racing);
