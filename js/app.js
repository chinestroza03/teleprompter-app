/**
 * app.js — Controlador principal de vistas, controles en vivo, modales y PWA
 */

import {
  getScripts,
  getScriptById,
  createScript,
  updateScript,
  duplicateScript,
  deleteScript,
  getSettings,
  saveSettings,
  countWords,
  estimateDurationFormatted,
  formatShortDate
} from './storage.js';

import { TeleprompterEngine } from './prompter.js';
import {
  enableWakeLock,
  disableWakeLock,
  toggleFullscreen,
  isFullscreenSupported
} from './wake-lock.js';

/* ==========================================================================
   REFERENCIAS DEL DOM
   ========================================================================== */

const views = {
  library: document.getElementById('view-library'),
  editor: document.getElementById('view-editor'),
  prompter: document.getElementById('view-prompter')
};

// Biblioteca
const scriptsListEl = document.getElementById('scripts-list');
const emptyStateEl = document.getElementById('empty-state');
const btnNewScript = document.getElementById('btn-new-script');
const btnEmptyNew = document.getElementById('btn-empty-new');
const btnInstallPwa = document.getElementById('btn-install-pwa');

// Editor
const btnEditorBack = document.getElementById('btn-editor-back');
const btnEditorDelete = document.getElementById('btn-editor-delete');
const saveStatusEl = document.getElementById('save-status');
const inputTitle = document.getElementById('input-script-title');
const inputContent = document.getElementById('input-script-content');
const editorStatsEl = document.getElementById('editor-stats');
const btnOpenPrompter = document.getElementById('btn-open-prompter');

// Teleprompter HUD
const btnPrompterBack = document.getElementById('btn-prompter-back');
const btnQuickMirror = document.getElementById('btn-quick-mirror');
const labelQuickMirror = document.getElementById('label-quick-mirror');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnOpenSettings = document.getElementById('btn-open-settings');
const btnPrompterReset = document.getElementById('btn-prompter-reset');
const btnPrompterPlay = document.getElementById('btn-prompter-play');
const iconPlayState = document.getElementById('icon-play-state');
const btnSpeedDown = document.getElementById('btn-speed-down');
const btnSpeedUp = document.getElementById('btn-speed-up');
const btnSpeedBadge = document.getElementById('btn-speed-badge');
const labelQuickSpeed = document.getElementById('label-quick-speed');
const widthGuidesEl = document.getElementById('width-guides');

// Modales (<dialog>)
const dialogSettings = document.getElementById('dialog-settings');
const dialogConfirmDelete = document.getElementById('dialog-confirm-delete');
const dialogIosInstall = document.getElementById('dialog-ios-install');

// Controles del panel de Ajustes
const valMirrorEl = document.getElementById('val-mirror');
const valSpeedEl = document.getElementById('val-speed');
const valFontsizeEl = document.getElementById('val-fontsize');
const valWidthEl = document.getElementById('val-width');
const valLineheightEl = document.getElementById('val-lineheight');

const sliderSpeed = document.getElementById('slider-speed');
const sliderFontsize = document.getElementById('slider-fontsize');
const sliderWidth = document.getElementById('slider-width');
const sliderLineheight = document.getElementById('slider-lineheight');
const btnToggleGuide = document.getElementById('btn-toggle-guide');

/* ==========================================================================
   ESTADO DE LA APLICACIÓN
   ========================================================================== */

let currentView = 'library';
let activeScriptId = null;
let previousViewBeforePrompter = 'library';
let pendingDeleteId = null;
let saveDebounceTimer = null;
let widthGuideTimer = null;
let deferredInstallPrompt = null;
let settings = getSettings();

const MIRROR_LABELS = {
  none: { short: 'Normal', full: 'Normal (sin espejo)' },
  horizontal: { short: 'Espejo ↔', full: 'Horizontal (↔)' },
  vertical: { short: 'Espejo ↕', full: 'Vertical (↕)' },
  both: { short: 'Ambos ↔↕', full: 'Ambos ejes (↔↕)' }
};

/* ==========================================================================
   INSTANCIA DEL MOTOR DEL TELEPROMPTER
   ========================================================================== */

const engine = new TeleprompterEngine({
  viewEl: views.prompter,
  stageEl: document.getElementById('prompter-stage'),
  viewportEl: document.getElementById('prompter-viewport'),
  trackEl: document.getElementById('prompter-track'),
  textEl: document.getElementById('prompter-text'),
  progressBarEl: document.getElementById('prompter-progress-bar'),
  countdownOverlayEl: document.getElementById('countdown-overlay'),
  countdownNumberEl: document.getElementById('countdown-number'),
  tapFeedbackEl: document.getElementById('tap-feedback'),
  readingGuideEl: document.getElementById('reading-guide'),
  onStateChange: ({ isPlaying, isCountingDown }) => {
    const active = isPlaying || isCountingDown;
    iconPlayState.textContent = active ? '⏸' : '▶';
    btnPrompterPlay.setAttribute(
      'aria-label',
      active ? 'Pausar desplazamiento' : 'Iniciar desplazamiento'
    );
  }
});

/* ==========================================================================
   NAVEGACIÓN ENTRE VISTAS
   ========================================================================== */

function switchView(target) {
  currentView = target;
  views.library.hidden = target !== 'library';
  views.editor.hidden = target !== 'editor';
  views.prompter.hidden = target !== 'prompter';

  if (target === 'library') {
    disableWakeLock();
    renderLibrary();
  } else if (target === 'editor') {
    disableWakeLock();
  } else if (target === 'prompter') {
    enableWakeLock();
  }
}

/* ==========================================================================
   VISTA 1: BIBLIOTECA DE GUIONES
   ========================================================================== */

function renderLibrary() {
  const scripts = getScripts();
  scriptsListEl.replaceChildren();

  if (scripts.length === 0) {
    scriptsListEl.hidden = true;
    emptyStateEl.hidden = false;
    return;
  }

  scriptsListEl.hidden = false;
  emptyStateEl.hidden = true;

  for (const script of scripts) {
    const card = document.createElement('article');
    card.className = 'script-card';
    card.setAttribute('role', 'listitem');

    const body = document.createElement('div');
    body.className = 'script-card-body';
    body.addEventListener('click', () => openEditor(script.id));

    const titleEl = document.createElement('h2');
    titleEl.className = 'script-card-title';
    titleEl.textContent = script.title.trim() || 'Guion sin título';

    const previewEl = document.createElement('p');
    previewEl.className = 'script-card-preview';
    previewEl.textContent = script.content.trim() || 'Sin contenido todavía...';

    const words = countWords(script.content);
    const duration = estimateDurationFormatted(words, settings.speed);

    const metaEl = document.createElement('div');
    metaEl.className = 'script-card-meta';

    const statsSpan = document.createElement('span');
    statsSpan.textContent = `${words} palabras · ${duration}`;

    const dateSpan = document.createElement('span');
    dateSpan.textContent = formatShortDate(script.updatedAt);

    metaEl.append(statsSpan, dateSpan);
    body.append(titleEl, previewEl, metaEl);

    const actions = document.createElement('div');
    actions.className = 'script-card-actions';

    const btnPlayDirect = document.createElement('button');
    btnPlayDirect.type = 'button';
    btnPlayDirect.className = 'btn btn-primary btn-sm';
    btnPlayDirect.textContent = '▶ Grabar';
    btnPlayDirect.addEventListener('click', () => {
      openPrompter(script.id, 'library');
    });

    const subActions = document.createElement('div');
    subActions.className = 'script-card-subactions';

    const btnEdit = document.createElement('button');
    btnEdit.type = 'button';
    btnEdit.className = 'btn btn-ghost btn-sm';
    btnEdit.textContent = 'Editar';
    btnEdit.addEventListener('click', () => openEditor(script.id));

    const btnDup = document.createElement('button');
    btnDup.type = 'button';
    btnDup.className = 'btn btn-ghost btn-sm';
    btnDup.setAttribute('aria-label', 'Duplicar guion');
    btnDup.title = 'Duplicar';
    btnDup.textContent = '⧉';
    btnDup.addEventListener('click', () => {
      duplicateScript(script.id);
      renderLibrary();
    });

    const btnDel = document.createElement('button');
    btnDel.type = 'button';
    btnDel.className = 'btn btn-ghost btn-sm';
    btnDel.setAttribute('aria-label', 'Eliminar guion');
    btnDel.title = 'Eliminar';
    btnDel.textContent = '🗑';
    btnDel.addEventListener('click', () => promptDeleteScript(script.id));

    subActions.append(btnEdit, btnDup, btnDel);
    actions.append(btnPlayDirect, subActions);
    card.append(body, actions);

    scriptsListEl.append(card);
  }
}

/* ==========================================================================
   VISTA 2: EDITOR CON AUTOGUARDADO
   ========================================================================== */

function openEditor(scriptId) {
  const script = getScriptById(scriptId);
  if (!script) return;

  activeScriptId = script.id;
  inputTitle.value = script.title;
  inputContent.value = script.content;
  saveStatusEl.textContent = 'Guardado';
  updateEditorMetrics();
  switchView('editor');
}

function handleCreateNewScript() {
  const created = createScript({ title: '', content: '' });
  openEditor(created.id);
  inputTitle.focus();
}

function updateEditorMetrics() {
  const words = countWords(inputContent.value);
  const duration = estimateDurationFormatted(words, settings.speed);
  editorStatsEl.textContent = `${words} palabras · ${duration}`;
}

function flushEditorSave() {
  if (saveDebounceTimer) {
    clearTimeout(saveDebounceTimer);
    saveDebounceTimer = null;
  }
  if (!activeScriptId) return;
  updateScript(activeScriptId, {
    title: inputTitle.value,
    content: inputContent.value
  });
  saveStatusEl.textContent = 'Guardado';
}

function scheduleEditorSave() {
  saveStatusEl.textContent = 'Guardando...';
  updateEditorMetrics();
  if (saveDebounceTimer) clearTimeout(saveDebounceTimer);
  saveDebounceTimer = window.setTimeout(() => {
    flushEditorSave();
  }, 280);
}

/* ==========================================================================
   VISTA 3: MODO TELEPROMPTER Y SINCRONIZACIÓN DE CONTROLES
   ========================================================================== */

function openPrompter(scriptId, fromView = 'library') {
  flushEditorSave();
  const script = getScriptById(scriptId);
  if (!script) return;

  activeScriptId = script.id;
  previousViewBeforePrompter = fromView;

  switchView('prompter');
  engine.applySettings(settings, { preserveProgress: false });
  engine.loadText(script.content);
  syncSettingsUI();
}

function updateSettings(partial, { highlightWidthGuides = false } = {}) {
  settings = saveSettings(partial);
  engine.applySettings(settings, { preserveProgress: true });
  syncSettingsUI();

  if (highlightWidthGuides) {
    showTemporaryWidthGuides();
  }
}

function showTemporaryWidthGuides() {
  if (!widthGuidesEl) return;
  widthGuidesEl.dataset.active = 'true';
  if (widthGuideTimer) clearTimeout(widthGuideTimer);
  widthGuideTimer = window.setTimeout(() => {
    widthGuidesEl.dataset.active = 'false';
  }, 900);
}

function syncSettingsUI() {
  const mirrorInfo = MIRROR_LABELS[settings.mirrorMode] || MIRROR_LABELS.horizontal;

  // Botón rápido de espejo en barra superior
  labelQuickMirror.textContent = mirrorInfo.short;
  btnQuickMirror.dataset.active = settings.mirrorMode !== 'none' ? 'true' : 'false';

  // Velocidad rápida en barra inferior
  labelQuickSpeed.textContent = String(settings.speed);

  // Etiquetas del panel de ajustes
  valMirrorEl.textContent = mirrorInfo.full;
  valSpeedEl.textContent = String(settings.speed);
  valFontsizeEl.textContent = `${settings.fontSize} px`;
  valWidthEl.textContent = `${settings.textWidth}%`;
  valLineheightEl.textContent = `${Number(settings.lineHeight).toFixed(2)}×`;

  // Valores de sliders
  sliderSpeed.value = String(settings.speed);
  sliderFontsize.value = String(settings.fontSize);
  sliderWidth.value = String(settings.textWidth);
  sliderLineheight.value = String(settings.lineHeight);

  updateRangeFallbackProgress(sliderSpeed);
  updateRangeFallbackProgress(sliderFontsize);
  updateRangeFallbackProgress(sliderWidth);
  updateRangeFallbackProgress(sliderLineheight);

  // Botones segmentados activos
  for (const btn of document.querySelectorAll('[data-mirror-opt]')) {
    btn.dataset.selected = btn.dataset.mirrorOpt === settings.mirrorMode ? 'true' : 'false';
  }

  for (const btn of document.querySelectorAll('[data-font-opt]')) {
    btn.dataset.selected = btn.dataset.fontOpt === settings.fontFamily ? 'true' : 'false';
  }

  for (const btn of document.querySelectorAll('[data-countdown-opt]')) {
    btn.dataset.selected = Number(btn.dataset.countdownOpt) === settings.countdown ? 'true' : 'false';
  }

  for (const btn of document.querySelectorAll('[data-align-opt]')) {
    btn.dataset.selected = btn.dataset.alignOpt === settings.textAlign ? 'true' : 'false';
  }

  for (const btn of document.querySelectorAll('[data-color-opt]')) {
    btn.dataset.selected =
      btn.dataset.colorOpt.toLowerCase() === settings.textColor.toLowerCase()
        ? 'true'
        : 'false';
  }

  btnToggleGuide.setAttribute('aria-pressed', settings.showGuide ? 'true' : 'false');

  // Ocultar botón Fullscreen si el navegador no soporta la API (ej. iOS Safari ya instalado)
  if (!isFullscreenSupported()) {
    btnFullscreen.hidden = true;
  }
}

/* ==========================================================================
   ELIMINACIÓN DE GUIONES CON <dialog> NATIVO
   ========================================================================== */

function promptDeleteScript(scriptId) {
  pendingDeleteId = scriptId;
  dialogConfirmDelete.returnValue = '';
  dialogConfirmDelete.showModal();
}

dialogConfirmDelete.addEventListener('close', () => {
  const action = dialogConfirmDelete.returnValue;
  dialogConfirmDelete.returnValue = '';

  if (action === 'delete' && pendingDeleteId) {
    deleteScript(pendingDeleteId);
    if (activeScriptId === pendingDeleteId) {
      activeScriptId = null;
    }
    if (currentView === 'editor') {
      switchView('library');
    } else {
      renderLibrary();
    }
  }
  pendingDeleteId = null;
});

/* ==========================================================================
   ENLACE DE EVENTOS DE INTERFAZ
   ========================================================================== */

// Biblioteca y Editor
btnNewScript.addEventListener('click', handleCreateNewScript);
btnEmptyNew.addEventListener('click', handleCreateNewScript);

btnEditorBack.addEventListener('click', () => {
  flushEditorSave();
  switchView('library');
});

btnEditorDelete.addEventListener('click', () => {
  if (activeScriptId) promptDeleteScript(activeScriptId);
});

inputTitle.addEventListener('input', scheduleEditorSave);
inputContent.addEventListener('input', scheduleEditorSave);

btnOpenPrompter.addEventListener('click', () => {
  if (activeScriptId) {
    openPrompter(activeScriptId, 'editor');
  }
});

// Teleprompter HUD
btnPrompterBack.addEventListener('click', () => {
  engine.pause({ showHud: true });
  if (dialogSettings.open) dialogSettings.close();
  switchView(previousViewBeforePrompter);
});

btnQuickMirror.addEventListener('click', () => {
  // Alternancia rápida de 1 toque entre Espejo Horizontal (estándar) y Normal;
  // si estaba en vertical/both, pasa a Normal.
  const nextMirror = settings.mirrorMode === 'none' ? 'horizontal' : 'none';
  updateSettings({ mirrorMode: nextMirror });
});

btnFullscreen.addEventListener('click', () => {
  toggleFullscreen(document.documentElement);
});

btnOpenSettings.addEventListener('click', () => {
  if (!dialogSettings.open) {
    dialogSettings.showModal();
  }
});

btnSpeedBadge.addEventListener('click', () => {
  if (!dialogSettings.open) {
    dialogSettings.showModal();
  }
});

btnPrompterReset.addEventListener('click', () => {
  engine.reset();
});

btnPrompterPlay.addEventListener('click', () => {
  engine.togglePlayFromButton();
});

btnSpeedDown.addEventListener('click', () => {
  updateSettings({ speed: Math.max(1, settings.speed - 2) });
});

btnSpeedUp.addEventListener('click', () => {
  updateSettings({ speed: Math.min(100, settings.speed + 2) });
});

// Sliders en vivo dentro del panel de Ajustes
sliderSpeed.addEventListener('input', (e) => {
  updateSettings({ speed: Number(e.target.value) });
});

sliderFontsize.addEventListener('input', (e) => {
  updateSettings({ fontSize: Number(e.target.value) });
});

sliderWidth.addEventListener('input', (e) => {
  updateSettings(
    { textWidth: Number(e.target.value) },
    { highlightWidthGuides: true }
  );
});

sliderLineheight.addEventListener('input', (e) => {
  updateSettings({ lineHeight: Number(e.target.value) });
});

// Botones +/- junto a los sliders
for (const stepBtn of document.querySelectorAll('[data-step-target]')) {
  stepBtn.addEventListener('click', () => {
    const slider = document.getElementById(stepBtn.dataset.stepTarget);
    if (!slider) return;
    const delta = Number(stepBtn.dataset.stepDelta) || 0;
    const min = Number(slider.min);
    const max = Number(slider.max);
    const nextVal = Math.min(max, Math.max(min, Number(slider.value) + delta));
    slider.value = String(nextVal);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

// Opciones discretas en el panel de Ajustes
for (const btn of document.querySelectorAll('[data-mirror-opt]')) {
  btn.addEventListener('click', () => {
    updateSettings({ mirrorMode: btn.dataset.mirrorOpt });
  });
}

for (const btn of document.querySelectorAll('[data-font-opt]')) {
  btn.addEventListener('click', () => {
    updateSettings({ fontFamily: btn.dataset.fontOpt });
  });
}

for (const btn of document.querySelectorAll('[data-countdown-opt]')) {
  btn.addEventListener('click', () => {
    updateSettings({ countdown: Number(btn.dataset.countdownOpt) });
  });
}

for (const btn of document.querySelectorAll('[data-align-opt]')) {
  btn.addEventListener('click', () => {
    updateSettings({ textAlign: btn.dataset.alignOpt });
  });
}

for (const btn of document.querySelectorAll('[data-color-opt]')) {
  btn.addEventListener('click', () => {
    updateSettings({ textColor: btn.dataset.colorOpt });
  });
}

btnToggleGuide.addEventListener('click', () => {
  updateSettings({ showGuide: !settings.showGuide });
});

/* ==========================================================================
   ATAJOS DE TECLADO / CONTROL REMOTO BLUETOOTH
   ========================================================================== */

window.addEventListener('keydown', (e) => {
  if (currentView !== 'prompter') return;
  if (dialogSettings.open || dialogConfirmDelete.open) return;

  switch (e.code) {
    case 'Space':
      e.preventDefault();
      engine.togglePlayFromTap();
      break;
    case 'ArrowUp':
      e.preventDefault();
      updateSettings({ speed: Math.min(100, settings.speed + 2) });
      break;
    case 'ArrowDown':
      e.preventDefault();
      updateSettings({ speed: Math.max(1, settings.speed - 2) });
      break;
    case 'ArrowLeft':
      e.preventDefault();
      engine.nudgeByLines(-1.5);
      break;
    case 'ArrowRight':
      e.preventDefault();
      engine.nudgeByLines(1.5);
      break;
    case 'KeyR':
      e.preventDefault();
      engine.reset();
      break;
    case 'KeyM':
      e.preventDefault();
      updateSettings({
        mirrorMode: settings.mirrorMode === 'none' ? 'horizontal' : 'none'
      });
      break;
    default:
      break;
  }
});

/* ==========================================================================
   FALLBACKS DE MODERN WEB GUIDANCE (<dialog closedby="any"> Y accent-color)
   ========================================================================== */

if (!('closedBy' in HTMLDialogElement.prototype)) {
  const isOutsideDialog = (e, dialog) => {
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutsideDialog(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutsideDialog(e, dialog)) {
        dialog.close();
      }
    });
  }
}

function updateRangeFallbackProgress(slider) {
  if (!slider) return;
  if (typeof CSS !== 'undefined' && CSS.supports && CSS.supports('accent-color', '#38bdf8')) {
    return;
  }
  const min = Number(slider.min) || 0;
  const max = Number(slider.max) || 100;
  const val = Number(slider.value) || 0;
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
  slider.style.setProperty('--progress', `${pct.toFixed(1)}%`);
}

/* ==========================================================================
   INSTALACIÓN PWA Y SERVICE WORKER OFFLINE
   ========================================================================== */

function setupPwaInstall() {
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

  if (isStandalone) return;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    btnInstallPwa.hidden = false;
  });

  // En iOS Safari no existe beforeinstallprompt: mostrar botón de ayuda si es dispositivo iOS
  const isIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
  if (isIos) {
    btnInstallPwa.hidden = false;
  }

  btnInstallPwa.addEventListener('click', async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      btnInstallPwa.hidden = true;
    } else {
      dialogIosInstall.showModal();
    }
  });

  window.addEventListener('appinstalled', () => {
    btnInstallPwa.hidden = true;
    deferredInstallPrompt = null;
  });
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Silencioso si se abre desde file:// en lugar de http(s)://
    });
  });
}

/* ==========================================================================
   ARRANQUE INICIAL
   ========================================================================== */

setupPwaInstall();
syncSettingsUI();
renderLibrary();
