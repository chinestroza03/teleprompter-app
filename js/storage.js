/**
 * storage.js — Persistencia local offline (localStorage) para guiones y calibración
 */

const SCRIPTS_KEY = 'tp_scripts_v1';
const SETTINGS_KEY = 'tp_settings_v1';

export const DEFAULT_SETTINGS = Object.freeze({
  mirrorMode: 'horizontal', // 'none' | 'horizontal' | 'vertical' | 'both'
  fontSize: 46,             // 22 - 96 px
  speed: 30,                // 1 - 100
  textWidth: 80,            // 35 - 100 %
  fontFamily: 'sans',       // 'sans' | 'bold' | 'geometric' | 'serif' | 'mono'
  lineHeight: 1.45,         // 1.15 - 2.0
  countdown: 3,             // 0 | 3 | 5 | 10 s
  textAlign: 'left',        // 'left' | 'center'
  textColor: '#ffffff',     // '#ffffff' | '#fef08a' | '#67e8f9' | '#86efac'
  showGuide: true           // boolean
});

const WELCOME_SCRIPT = {
  id: 'scr_welcome_01',
  title: 'Guion de prueba — Calibración de Espejo',
  content: `¡Hola! Este es tu nuevo Teleprompter móvil diseñado para soporte con cristal espejo.

Coloca tu celular en la bandeja del soporte y verifica que el texto se lea al derecho en el espejo. Si tu soporte refleja en otro eje, toca "Ajustes" y prueba entre Espejo Horizontal (↔) o Espejo Vertical (↕).

Consejos rápidos para grabar mirando al lente:
1. Reduce el "Ancho del área de texto" entre 65% y 80% para que tus ojos no se muevan de lado a lado.
2. Ajusta el tamaño de letra y la velocidad para hablar con naturalidad.
3. Durante la grabación, toca una vez en cualquier parte del texto para pausar o reanudar, o desliza con el dedo para retroceder una frase.

¡Mucho éxito en tu grabación!`,
  updatedAt: Date.now()
};

function safeReadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function safeWriteJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('No se pudo guardar en localStorage:', err);
  }
}

function generateId() {
  return `scr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/* ==========================================================================
   CRUD DE GUIONES
   ========================================================================== */

export function getScripts() {
  const stored = safeReadJSON(SCRIPTS_KEY, []);
  if (stored === null) {
    const initial = [{ ...WELCOME_SCRIPT, updatedAt: Date.now() }];
    safeWriteJSON(SCRIPTS_KEY, initial);
    return initial;
  }
  if (!Array.isArray(stored)) return [];
  return [...stored].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function getScriptById(id) {
  return getScripts().find((s) => s.id === id) || null;
}

export function createScript({ title = '', content = '' } = {}) {
  const scripts = getScripts();
  const newScript = {
    id: generateId(),
    title: title.trim(),
    content,
    updatedAt: Date.now()
  };
  scripts.unshift(newScript);
  safeWriteJSON(SCRIPTS_KEY, scripts);
  return newScript;
}

export function updateScript(id, patch = {}) {
  const scripts = getScripts();
  const idx = scripts.findIndex((s) => s.id === id);
  if (idx === -1) return null;

  const updated = {
    ...scripts[idx],
    ...(typeof patch.title === 'string' ? { title: patch.title } : {}),
    ...(typeof patch.content === 'string' ? { content: patch.content } : {}),
    updatedAt: Date.now()
  };

  scripts[idx] = updated;
  safeWriteJSON(SCRIPTS_KEY, scripts);
  return updated;
}

export function duplicateScript(id) {
  const original = getScriptById(id);
  if (!original) return null;
  const baseTitle = original.title.trim() || 'Guion sin título';
  return createScript({
    title: `${baseTitle} (copia)`,
    content: original.content
  });
}

export function deleteScript(id) {
  const scripts = getScripts().filter((s) => s.id !== id);
  safeWriteJSON(SCRIPTS_KEY, scripts);
  return scripts;
}

/* ==========================================================================
   AJUSTES DEL TELEPROMPTER
   ========================================================================== */

function clamp(num, min, max, fallback) {
  const parsed = Number(num);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function getSettings() {
  const stored = safeReadJSON(SETTINGS_KEY, null);
  if (!stored || typeof stored !== 'object') {
    return { ...DEFAULT_SETTINGS };
  }

  const validMirrors = ['none', 'horizontal', 'vertical', 'both'];
  const validFonts = ['sans', 'bold', 'geometric', 'serif', 'mono'];
  const validAligns = ['left', 'center'];
  const validCountdowns = [0, 3, 5, 10];

  return {
    mirrorMode: validMirrors.includes(stored.mirrorMode) ? stored.mirrorMode : DEFAULT_SETTINGS.mirrorMode,
    fontSize: clamp(stored.fontSize, 22, 96, DEFAULT_SETTINGS.fontSize),
    speed: clamp(stored.speed, 1, 100, DEFAULT_SETTINGS.speed),
    textWidth: clamp(stored.textWidth, 35, 100, DEFAULT_SETTINGS.textWidth),
    fontFamily: validFonts.includes(stored.fontFamily) ? stored.fontFamily : DEFAULT_SETTINGS.fontFamily,
    lineHeight: clamp(stored.lineHeight, 1.15, 2.0, DEFAULT_SETTINGS.lineHeight),
    countdown: validCountdowns.includes(Number(stored.countdown)) ? Number(stored.countdown) : DEFAULT_SETTINGS.countdown,
    textAlign: validAligns.includes(stored.textAlign) ? stored.textAlign : DEFAULT_SETTINGS.textAlign,
    textColor: typeof stored.textColor === 'string' && stored.textColor.startsWith('#')
      ? stored.textColor
      : DEFAULT_SETTINGS.textColor,
    showGuide: typeof stored.showGuide === 'boolean' ? stored.showGuide : DEFAULT_SETTINGS.showGuide
  };
}

export function saveSettings(partial) {
  const current = getSettings();
  const next = { ...current, ...partial };
  safeWriteJSON(SETTINGS_KEY, next);
  return getSettings();
}

/* ==========================================================================
   UTILIDADES DE MÉTRICAS Y TIEMPO ESTIMADO
   ========================================================================== */

export function countWords(text = '') {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function estimateDurationFormatted(wordCount, speed = 30) {
  if (wordCount <= 0) return '~0:00';
  // Escala aproximada: vel 1 -> ~70 WPM, vel 30 -> ~135 WPM, vel 100 -> ~290 WPM
  const wpm = 68 + speed * 2.22;
  const totalSeconds = Math.max(1, Math.round((wordCount / wpm) * 60));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (mins === 0) return `~${secs}s`;
  return `~${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function formatShortDate(timestamp) {
  if (!timestamp) return '';
  try {
    return new Intl.DateTimeFormat('es', {
      day: '2-digit',
      month: 'short'
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}
