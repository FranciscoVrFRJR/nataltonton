// js-dos Right-Click on Single Tap Patch (Memorizei Games)
// Solução para toque simples disparar botão direito (button: 2) no canvas do js-dos
// sem quebrar o menu/HUD nem o arrastar do joystick.

(function () {
  'use strict';

  const CONFIG = {
    tapMoveThresholdPx: 12,     // Tolerância de movimento para considerar "um toque"
    tapMaxDurationMs: 260,      // Tempo máximo para considerar toque rápido
    doubleTapWindowMs: 280,     // Evita conflito com duplo toque / zoom
    dedupeWindowMs: 140,        // Evita disparo duplicado pointerup + touchend
    rightClickMode: 'toggle',   // 'always' = todo toque vira direito | 'toggle' = respeita botão/modo se existir
    blockContextMenu: true
  };

  let lastRightClickAt = 0;
  let activeTouch = null;

  function isHudOrControl(target) {
    if (!target || !(target instanceof Element)) return false;
    return Boolean(
      target.closest(
        'button, a, input, select, textarea, [role="button"], .hud, .controls, .dpad, .joystick, .touch-controls, #controls, .topbar, .header'
      )
    );
  }

  function findDosCanvas(target) {
    if (target && target.tagName === 'CANVAS') return target;
    const canvases = Array.from(document.querySelectorAll('canvas'));
    if (!canvases.length) return null;
    // Pega o maior canvas visível (normalmente o do js-dos)
    canvases.sort((a, b) => (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight));
    return canvases[0];
  }

  function isRightClickEnabled() {
    // Se o portal tiver algum toggle global de clique direito, respeita; caso contrário, ativo por padrão
    if (typeof window.MEMORIZEI_RIGHT_CLICK_TAP === 'boolean') {
      return window.MEMORIZEI_RIGHT_CLICK_TAP;
    }
    const toggleBtn = document.querySelector('[data-right-click-toggle], #btn-right-click, .right-click-toggle');
    if (toggleBtn) {
      const pressed = toggleBtn.getAttribute('aria-pressed');
      const active = toggleBtn.classList.contains('active') || toggleBtn.dataset.active === 'true';
      if (pressed !== null) return pressed === 'true';
      return active;
    }
    return CONFIG.rightClickMode === 'always' || true;
  }

  function dispatchMouseRightClick(canvas, clientX, clientY) {
    const now = performance.now();
    if (now - lastRightClickAt < CONFIG.dedupeWindowMs) return;
    lastRightClickAt = now;

    const rect = canvas.getBoundingClientRect();
    const x = Math.max(rect.left, Math.min(rect.right, clientX));
    const y = Math.max(rect.top, Math.min(rect.bottom, clientY));

    const commonInit = {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX: x,
      clientY: y,
      screenX: x,
      screenY: y,
      button: 2,
      buttons: 2,
      which: 3
    };

    // 1) Pointer Events (js-dos v7 / Emscripten modernos)
    if (window.PointerEvent) {
      canvas.dispatchEvent(new PointerEvent('pointermove', { ...commonInit, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 0 }));
      canvas.dispatchEvent(new PointerEvent('pointerdown', { ...commonInit, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 2 }));
    }

    // 2) Mouse Events clássicos (DOSBox / SDL / js-dos v6)
    canvas.dispatchEvent(new MouseEvent('mousemove', { ...commonInit, buttons: 0 }));
    canvas.dispatchEvent(new MouseEvent('mousedown', commonInit));

    setTimeout(() => {
      const upInit = { ...commonInit, buttons: 0 };
      if (window.PointerEvent) {
        canvas.dispatchEvent(new PointerEvent('pointerup', { ...upInit, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
      }
      canvas.dispatchEvent(new MouseEvent('mouseup', upInit));
      canvas.dispatchEvent(new MouseEvent('contextmenu', upInit));
    }, 35);
  }

  function onTouchStart(e) {
    if (!isRightClickEnabled()) return;
    if (e.touches.length !== 1) {
      activeTouch = null;
      return;
    }
    if (isHudOrControl(e.target)) {
      activeTouch = null;
      return;
    }
    const canvas = findDosCanvas(e.target);
    if (!canvas) return;

    const t = e.touches[0];
    activeTouch = {
      id: t.identifier,
      startX: t.clientX,
      startY: t.clientY,
      lastX: t.clientX,
      lastY: t.clientY,
      startTime: performance.now(),
      moved: false,
      canvas
    };
  }

  function onTouchMove(e) {
    if (!activeTouch) return;
    const t = Array.from(e.changedTouches).find(touch => touch.identifier === activeTouch.id);
    if (!t) return;
    activeTouch.lastX = t.clientX;
    activeTouch.lastY = t.clientY;
    const dist = Math.hypot(t.clientX - activeTouch.startX, t.clientY - activeTouch.startY);
    if (dist > CONFIG.tapMoveThresholdPx) {
      activeTouch.moved = true;
    }
  }

  function onTouchEnd(e) {
    if (!activeTouch) return;
    const t = Array.from(e.changedTouches).find(touch => touch.identifier === activeTouch.id);
    const state = activeTouch;
    activeTouch = null;
    if (!t) return;

    const elapsed = performance.now() - state.startTime;
    const dist = Math.hypot(t.clientX - state.startX, t.clientY - state.startY);

    if (!state.moved && dist <= CONFIG.tapMoveThresholdPx && elapsed <= CONFIG.tapMaxDurationMs) {
      if (e.cancelable) e.preventDefault();
      dispatchMouseRightClick(state.canvas, t.clientX, t.clientY);
    }
  }

  function install() {
    if (CONFIG.blockContextMenu) {
      document.addEventListener('contextmenu', (e) => {
        if (findDosCanvas(e.target)) {
          e.preventDefault();
        }
      }, { capture: true });
    }

    document.addEventListener('touchstart', onTouchStart, { passive: true, capture: true });
    document.addEventListener('touchmove', onTouchMove, { passive: true, capture: true });
    document.addEventListener('touchend', onTouchEnd, { passive: false, capture: true });
    document.addEventListener('touchcancel', () => { activeTouch = null; }, { passive: true, capture: true });

    // Expõe helper para testes no console
    window.memorizeiRightClickAt = (x, y) => {
      const c = findDosCanvas(null);
      if (c) dispatchMouseRightClick(c, x, y);
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', install);
  } else {
    install();
  }
})();
