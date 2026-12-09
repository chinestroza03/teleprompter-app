/**
 * prompter.js — Motor de desplazamiento subpíxel (60/120 Hz), modos de espejo,
 * cuenta regresiva y gestos táctiles para soporte físico de teleprompter.
 */

export const FONT_PRESETS = Object.freeze({
  sans: {
    family: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    weight: '600',
    spacing: '0em'
  },
  bold: {
    family: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    weight: '800',
    spacing: '0.015em'
  },
  geometric: {
    family: '"Avenir Next", Avenir, "Century Gothic", Futura, system-ui, sans-serif',
    weight: '600',
    spacing: '0.01em'
  },
  serif: {
    family: 'Georgia, "Iowan Old Style", "Times New Roman", serif',
    weight: '500',
    spacing: '0.005em'
  },
  mono: {
    family: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
    weight: '600',
    spacing: '-0.01em'
  }
});

export class TeleprompterEngine {
  constructor({
    viewEl,
    stageEl,
    viewportEl,
    trackEl,
    textEl,
    progressBarEl,
    countdownOverlayEl,
    countdownNumberEl,
    tapFeedbackEl,
    readingGuideEl,
    onStateChange
  }) {
    this.viewEl = viewEl;
    this.stageEl = stageEl;
    this.viewportEl = viewportEl;
    this.trackEl = trackEl;
    this.textEl = textEl;
    this.progressBarEl = progressBarEl;
    this.countdownOverlayEl = countdownOverlayEl;
    this.countdownNumberEl = countdownNumberEl;
    this.tapFeedbackEl = tapFeedbackEl;
    this.readingGuideEl = readingGuideEl;
    this.onStateChange = onStateChange || (() => {});

    this.offsetY = 0;
    this.maxOffset = 0;
    this.isPlaying = false;
    this.isCountingDown = false;
    this.hudHidden = false;

    this.settings = {
      mirrorMode: 'horizontal',
      fontSize: 46,
      speed: 30,
      textWidth: 80,
      fontFamily: 'sans',
      lineHeight: 1.45,
      countdown: 3,
      textAlign: 'left',
      textColor: '#ffffff',
      showGuide: true
    };

    this._rafId = null;
    this._lastFrameTs = 0;
    this._countdownTimer = null;
    this._feedbackTimer = null;

    // Estado de gestos táctiles
    this._pointerId = null;
    this._startY = 0;
    this._lastY = 0;
    this._startTs = 0;
    this._isDragging = false;
    this._wasPlayingBeforeDrag = false;

    this._bindGestures();
    this._setupResizeObserver();
  }

  /* ========================================================================
     VELOCIDAD Y MÉTRICAS DE DESPLAZAMIENTO
     ======================================================================== */

  speedToPixelsPerSecond(speed) {
    // Curva progresiva: vel 1 ≈ 11.5 px/s, vel 30 ≈ 71 px/s, vel 50 ≈ 130 px/s, vel 100 ≈ 340 px/s
    const s = Math.max(1, Math.min(100, Number(speed) || 30));
    return 10 + 1.5 * s + 0.018 * s * s;
  }

  recalculateBounds(preserveRatio = false) {
    const prevMax = this.maxOffset;
    const ratio = prevMax > 0 ? this.offsetY / prevMax : 0;

    const trackHeight = this.trackEl.scrollHeight;
    const stageHeight = this.stageEl.clientHeight;
    this.maxOffset = Math.max(0, trackHeight - stageHeight);

    if (preserveRatio && prevMax > 0) {
      this.offsetY = ratio * this.maxOffset;
    } else {
      this.offsetY = Math.min(this.maxOffset, Math.max(0, this.offsetY));
    }

    this._renderTransform();
  }

  _renderTransform() {
    this.trackEl.style.transform = `translate3d(0, ${-this.offsetY}px, 0)`;
    const pct = this.maxOffset > 0 ? Math.min(100, (this.offsetY / this.maxOffset) * 100) : 0;
    if (this.progressBarEl) {
      this.progressBarEl.style.width = `${pct.toFixed(2)}%`;
    }
  }

  /* ========================================================================
     CARGA DE TEXTO Y APLICACIÓN DE AJUSTES EN VIVO
     ======================================================================== */

  loadText(content = '') {
    const cleanText = content.trim()
      ? content
      : 'Este guion está vacío.\n\nVuelve al editor para escribir tu texto.';
    this.textEl.textContent = cleanText;
    this.pause({ showHud: true });
    this.offsetY = 0;
    requestAnimationFrame(() => {
      this.recalculateBounds(false);
    });
  }

  applySettings(nextSettings, { preserveProgress = true } = {}) {
    this.settings = { ...this.settings, ...nextSettings };
    const rootStyle = document.documentElement.style;

    rootStyle.setProperty('--tp-font-size', `${this.settings.fontSize}px`);
    rootStyle.setProperty('--tp-text-width', `${this.settings.textWidth}%`);
    rootStyle.setProperty('--tp-line-height', String(this.settings.lineHeight));
    rootStyle.setProperty('--tp-text-align', this.settings.textAlign);
    rootStyle.setProperty('--tp-text-color', this.settings.textColor);

    const fontPreset = FONT_PRESETS[this.settings.fontFamily] || FONT_PRESETS.sans;
    rootStyle.setProperty('--tp-font-family', fontPreset.family);
    rootStyle.setProperty('--tp-font-weight', fontPreset.weight);
    rootStyle.setProperty('--tp-letter-spacing', fontPreset.spacing);

    this.viewEl.dataset.mirror = this.settings.mirrorMode;
    this.viewportEl.dataset.mirror = this.settings.mirrorMode;
    this.countdownOverlayEl.dataset.mirror = this.settings.mirrorMode;

    if (this.readingGuideEl) {
      this.readingGuideEl.hidden = !this.settings.showGuide;
    }

    requestAnimationFrame(() => {
      this.recalculateBounds(preserveProgress);
    });
  }

  /* ========================================================================
     CONTROL DE REPRODUCCIÓN Y CUENTA REGRESIVA
     ======================================================================== */

  setHudHidden(hidden) {
    this.hudHidden = Boolean(hidden);
    this.viewEl.dataset.hudHidden = this.hudHidden ? 'true' : 'false';
  }

  start({ useCountdown = true } = {}) {
    if (this.isPlaying || this.isCountingDown) return;

    // Si ya llegó al final, reiniciar desde arriba automáticamente
    if (this.maxOffset > 0 && this.offsetY >= this.maxOffset - 2) {
      this.offsetY = 0;
      this._renderTransform();
    }

    const seconds = useCountdown ? Number(this.settings.countdown) || 0 : 0;
    this.setHudHidden(true);

    if (seconds > 0) {
      this._runCountdown(seconds);
    } else {
      this._beginScrollLoop();
    }
  }

  _runCountdown(seconds) {
    this._clearCountdown();
    this.isCountingDown = true;
    let remaining = seconds;

    this.countdownNumberEl.textContent = String(remaining);
    this.countdownOverlayEl.hidden = false;
    this._emitState();

    this._countdownTimer = window.setInterval(() => {
      remaining -= 1;
      if (remaining > 0) {
        this.countdownNumberEl.textContent = String(remaining);
      } else {
        this._clearCountdown();
        this._beginScrollLoop();
      }
    }, 1000);
  }

  _clearCountdown() {
    if (this._countdownTimer) {
      clearInterval(this._countdownTimer);
      this._countdownTimer = null;
    }
    this.isCountingDown = false;
    this.countdownOverlayEl.hidden = true;
  }

  _beginScrollLoop() {
    this.recalculateBounds(false);
    this.isPlaying = true;
    this._lastFrameTs = performance.now();
    this._emitState();

    const tick = (now) => {
      if (!this.isPlaying) return;

      // Limitar deltaTime a 100ms para evitar saltos bruscos al volver de otra pestaña
      const dt = Math.min(0.1, Math.max(0, (now - this._lastFrameTs) / 1000));
      this._lastFrameTs = now;

      const velocity = this.speedToPixelsPerSecond(this.settings.speed);
      this.offsetY += velocity * dt;

      if (this.offsetY >= this.maxOffset) {
        this.offsetY = this.maxOffset;
        this._renderTransform();
        this.pause({ showHud: true });
        return;
      }

      this._renderTransform();
      this._rafId = requestAnimationFrame(tick);
    };

    this._rafId = requestAnimationFrame(tick);
  }

  pause({ showHud = true } = {}) {
    this._clearCountdown();
    this.isPlaying = false;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (showHud) {
      this.setHudHidden(false);
    }
    this._emitState();
  }

  togglePlayFromButton() {
    if (this.isPlaying || this.isCountingDown) {
      this.pause({ showHud: true });
    } else {
      this.start({ useCountdown: true });
    }
  }

  togglePlayFromTap() {
    if (this.isCountingDown) {
      this.pause({ showHud: true });
      this._flashTapFeedback('⏸');
      return;
    }

    if (this.isPlaying) {
      this.pause({ showHud: true });
      this._flashTapFeedback('⏸');
    } else {
      // Toque directo en pantalla reanuda sin esperar countdown para pausas breves
      this.start({ useCountdown: false });
      this._flashTapFeedback('▶');
    }
  }

  reset() {
    this.pause({ showHud: true });
    this.offsetY = 0;
    this._renderTransform();
  }

  nudgeByLines(lineCount = 1) {
    const stepPx = this.settings.fontSize * this.settings.lineHeight * lineCount;
    this.offsetY = Math.min(this.maxOffset, Math.max(0, this.offsetY + stepPx));
    this._renderTransform();
  }

  destroy() {
    this.pause({ showHud: true });
  }

  _flashTapFeedback(symbol) {
    if (!this.tapFeedbackEl) return;
    if (this._feedbackTimer) {
      clearTimeout(this._feedbackTimer);
    }
    this.tapFeedbackEl.textContent = symbol;
    this.tapFeedbackEl.hidden = true;
    // Reiniciar animación CSS
    void this.tapFeedbackEl.offsetWidth;
    this.tapFeedbackEl.hidden = false;

    this._feedbackTimer = window.setTimeout(() => {
      this.tapFeedbackEl.hidden = true;
    }, 460);
  }

  _emitState() {
    this.onStateChange({
      isPlaying: this.isPlaying,
      isCountingDown: this.isCountingDown,
      hudHidden: this.hudHidden
    });
  }

  /* ========================================================================
     GESTOS TÁCTILES (TOQUE = PLAY/PAUSA, ARRASTRE = SCRUB MANUAL)
     ======================================================================== */

  _bindGestures() {
    this.stageEl.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      this._pointerId = e.pointerId;
      this._startY = e.clientY;
      this._lastY = e.clientY;
      this._startTs = performance.now();
      this._isDragging = false;
      this._wasPlayingBeforeDrag = this.isPlaying;
      this.stageEl.setPointerCapture(e.pointerId);
    });

    this.stageEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this._pointerId) return;
      const totalDy = e.clientY - this._startY;

      if (!this._isDragging && Math.abs(totalDy) > 10) {
        this._isDragging = true;
        if (this.isPlaying || this.isCountingDown) {
          this.pause({ showHud: false });
        }
      }

      if (this._isDragging) {
        const dy = e.clientY - this._lastY;
        this._lastY = e.clientY;

        // Si hay espejo vertical activo, invertir delta para que el texto siga al dedo
        const verticalFlipped =
          this.settings.mirrorMode === 'vertical' ||
          this.settings.mirrorMode === 'both';
        const signedDelta = verticalFlipped ? dy : -dy;

        this.offsetY = Math.min(this.maxOffset, Math.max(0, this.offsetY + signedDelta));
        this._renderTransform();
      }
    });

    const finishPointer = (e) => {
      if (e.pointerId !== this._pointerId) return;
      if (this.stageEl.hasPointerCapture(e.pointerId)) {
        this.stageEl.releasePointerCapture(e.pointerId);
      }
      this._pointerId = null;

      if (this._isDragging) {
        this._isDragging = false;
        if (this._wasPlayingBeforeDrag) {
          this.start({ useCountdown: false });
        }
        return;
      }

      // Fue un toque corto
      const elapsed = performance.now() - this._startTs;
      if (elapsed < 450) {
        this.togglePlayFromTap();
      }
    };

    this.stageEl.addEventListener('pointerup', finishPointer);
    this.stageEl.addEventListener('pointercancel', finishPointer);

    // Soporte de rueda de mouse / trackpad si se prueba en computadora
    this.stageEl.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.offsetY = Math.min(this.maxOffset, Math.max(0, this.offsetY + e.deltaY));
        this._renderTransform();
      },
      { passive: false }
    );
  }

  _setupResizeObserver() {
    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(() => {
        if (!this.viewEl.hidden) {
          this.recalculateBounds(true);
        }
      });
      ro.observe(this.stageEl);
      ro.observe(this.trackEl);
    } else {
      window.addEventListener('resize', () => {
        if (!this.viewEl.hidden) {
          this.recalculateBounds(true);
        }
      });
    }
  }
}
