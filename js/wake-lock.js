/**
 * wake-lock.js — Gestión de Screen Wake Lock API (pantalla siempre encendida)
 * y Fullscreen API con soporte multiplataforma (Android / iOS PWA).
 */

let wakeLockSentinel = null;
let shouldKeepAwake = false;

async function requestNativeWakeLock() {
  if (!('wakeLock' in navigator)) return false;
  try {
    wakeLockSentinel = await navigator.wakeLock.request('screen');
    wakeLockSentinel.addEventListener('release', () => {
      wakeLockSentinel = null;
    });
    return true;
  } catch {
    return false;
  }
}

export async function enableWakeLock() {
  shouldKeepAwake = true;
  if (!wakeLockSentinel) {
    await requestNativeWakeLock();
  }
}

export async function disableWakeLock() {
  shouldKeepAwake = false;
  if (wakeLockSentinel) {
    try {
      await wakeLockSentinel.release();
    } catch {
      // Ignorar errores al liberar
    }
    wakeLockSentinel = null;
  }
}

// Re-adquirir automáticamente si el usuario bloquea/cambia de pestaña y vuelve
document.addEventListener('visibilitychange', () => {
  if (shouldKeepAwake && document.visibilityState === 'visible' && !wakeLockSentinel) {
    requestNativeWakeLock();
  }
});

/* ==========================================================================
   FULLSCREEN API
   ========================================================================== */

export function isFullscreenActive() {
  return Boolean(
    document.fullscreenElement ||
    document.webkitFullscreenElement
  );
}

export function isFullscreenSupported() {
  return Boolean(
    document.documentElement.requestFullscreen ||
    document.documentElement.webkitRequestFullscreen
  );
}

export async function toggleFullscreen(element = document.documentElement) {
  try {
    if (isFullscreenActive()) {
      if (document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
      return false;
    }

    if (element.requestFullscreen) {
      await element.requestFullscreen();
      return true;
    }
    if (element.webkitRequestFullscreen) {
      element.webkitRequestFullscreen();
      return true;
    }
  } catch {
    // En iOS Safari la pantalla completa real se logra instalando la PWA en Inicio
  }
  return false;
}
