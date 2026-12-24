/* utils.js - Vài hàm nhỏ dùng chung. Mọi thứ của game nằm trong window.Racing. */
window.Racing = window.Racing || {};

(function (R) {
  'use strict';

  R.clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /** Đưa góc về khoảng [-PI, PI]. */
  R.wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  /** Hệ số làm mượt không phụ thuộc tốc độ khung hình. */
  R.damp = (rate, dt) => 1 - Math.exp(-rate * dt);

  /** Số ngẫu nhiên có hạt giống, để cảnh vật lần nào cũng giống nhau. */
  R.seededRandom = function (seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  /** 83.456 -> "1:23.45" */
  R.formatTime = function (seconds) {
    if (seconds === null || seconds === undefined || !isFinite(seconds)) return '--:--.--';
    const cs = Math.floor(seconds * 100 + 1e-6);
    const m = Math.floor(cs / 6000), s = Math.floor(cs / 100) % 60, c = cs % 100;
    return m + ':' + String(s).padStart(2, '0') + '.' + String(c).padStart(2, '0');
  };
})(window.Racing);
