/* input.js - Bàn phím và nút cảm ứng. */
(function (R) {
  'use strict';

  const KEYS = {
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    Space: 'handbrake',
  };

  /** `onAction(code)` nhận các phím bấm một lần như C, R, P, M, Enter. */
  function createInput(onAction) {
    const keys = new Set();    // mã phím đang giữ
    const touches = new Map(); // pointerId -> tên nút

    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (KEYS[e.code]) {
        // Đang chọn nút trong menu thì để phím cách bấm nút như bình thường.
        if (e.code === 'Space' && e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        keys.add(e.code);
      } else if (!e.repeat) {
        onAction(e.code, e);
      }
    });
    window.addEventListener('keyup', (e) => keys.delete(e.code));
    window.addEventListener('blur', () => { keys.clear(); touches.clear(); });

    for (const btn of document.querySelectorAll('[data-hold]')) {
      const press = (e) => { e.preventDefault(); touches.set(e.pointerId, btn.dataset.hold); };
      const release = (e) => touches.delete(e.pointerId);
      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('lostpointercapture', release);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    return {
      /** Chép trạng thái phím hiện tại vào input của xe. */
      apply(input) {
        const held = new Set(touches.values());
        for (const code of keys) held.add(KEYS[code]);
        input.throttle = held.has('up') ? 1 : 0;
        input.brake = held.has('down') ? 1 : 0;
        input.steer = (held.has('left') ? 1 : 0) - (held.has('right') ? 1 : 0);
        input.handbrake = held.has('handbrake');
      },
      clear() { keys.clear(); touches.clear(); },
    };
  }

  R.createInput = createInput;
})(window.Racing);
