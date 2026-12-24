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
      const onButton = e.target instanceof HTMLButtonElement;
      // Phím đang giữ từ trước không được tự bấm nút vừa hiện ra
      // (ví dụ giữ phanh tay lúc cán đích rồi lỡ bấm "Đua lại").
      if (e.repeat && onButton && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); return; }
      if (KEYS[e.code]) {
        // Trong menu, phím cách bấm nút và mũi tên chọn độ khó như bình thường.
        if ((onButton && e.code === 'Space') || e.target instanceof HTMLInputElement) return;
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
      // Trượt ngón tay sang nút khác thì đổi theo nút đó; lệch ra ngoài thì vẫn giữ nút cũ.
      btn.addEventListener('pointermove', (e) => {
        if (!touches.has(e.pointerId)) return;
        const over = document.elementFromPoint(e.clientX, e.clientY);
        if (over && over.dataset.hold) touches.set(e.pointerId, over.dataset.hold);
      });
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
