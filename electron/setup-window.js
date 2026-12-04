/**
 * Renderer-Logik für setup-window.html (kein Node — nur setupApi aus setup-preload.js).
 * Geheime Werte kommen nie aus dem Main-Prozess zurück; das Fenster sieht nur,
 * ob ein Wert gesetzt ist.
 */
(function () {
  const introEl = document.getElementById('intro');
  const missingEl = document.getElementById('missing');
  const fieldsEl = document.getElementById('fields');
  const revealCb = document.getElementById('reveal');
  const pathEl = document.getElementById('path');
  const generalErrorEl = document.getElementById('general-error');
  const statusEl = document.getElementById('status');
  const importBtn = document.getElementById('import');
  const openFolderBtn = document.getElementById('open-folder');
  const closeBtn = document.getElementById('close');
  const saveBtn = document.getElementById('save');

  const api = window.setupApi;
  /** @type {{ key: string, secret: boolean }[]} */
  let currentFields = [];

  function setBusy(busy) {
    for (const b of [importBtn, openFolderBtn, closeBtn, saveBtn]) b.disabled = busy;
  }

  function renderState(state) {
    const missing = state.mode === 'missing';
    introEl.textContent = missing
      ? 'Die Desktop-App bringt aus Sicherheitsgründen keine Zugangsdaten mit. Bitte tragen Sie die Werte ein, die Sie von der Betreuung Ihrer Installation bekommen haben, oder laden Sie eine fertige Konfigurationsdatei.'
      : 'Hier ändern Sie die Zugangsdaten dieser Installation. Leere Felder behalten ihren bisherigen Wert.';
    closeBtn.textContent = missing ? 'Beenden' : 'Abbrechen';

    missingEl.hidden = state.missingKeys.length === 0;
    missingEl.replaceChildren(document.createTextNode('Ohne diese Werte kann die App nicht starten: '));
    state.missingKeys.forEach((key, i) => {
      if (i > 0) missingEl.appendChild(document.createTextNode(', '));
      const code = document.createElement('code');
      code.textContent = key;
      missingEl.appendChild(code);
    });

    pathEl.replaceChildren(document.createTextNode('Gespeichert wird in: '));
    const code = document.createElement('code');
    code.textContent = state.configPath;
    pathEl.appendChild(code);

    currentFields = state.fields;
    fieldsEl.replaceChildren();
    for (const f of state.fields) {
      const wrap = document.createElement('div');
      wrap.className = 'field';
      wrap.dataset.key = f.key;
      const label = document.createElement('label');
      label.htmlFor = `f-${f.key}`;
      label.textContent = f.label;
      const keySpan = document.createElement('span');
      keySpan.className = 'key';
      keySpan.textContent = f.key;
      label.appendChild(keySpan);
      const input = document.createElement('input');
      input.id = `f-${f.key}`;
      input.type = f.secret && !revealCb.checked ? 'password' : 'text';
      input.spellcheck = false;
      input.value = f.value;
      if (f.external) {
        input.disabled = true;
        input.placeholder = 'kommt aus den Umgebungsvariablen des Systems';
      } else if (f.secret && f.hasValue) {
        input.placeholder = 'gesetzt — leer lassen, um den Wert zu behalten';
      }
      const hint = document.createElement('div');
      hint.className = 'hint';
      hint.textContent = f.hint;
      const error = document.createElement('div');
      error.className = 'error';
      wrap.append(label, input, hint, error);
      fieldsEl.appendChild(wrap);
    }
  }

  /**
   * @param {Record<string, string>} errors je Schlüssel, `_file` für Datei-Fehler
   * @param {boolean} fromImport Fehler stammen aus einer geladenen Datei
   */
  function showErrors(errors, fromImport) {
    const fieldErrors = Object.keys(errors).filter((k) => k !== '_file');
    if (errors._file) {
      generalErrorEl.textContent = errors._file;
    } else if (fromImport && fieldErrors.length > 0) {
      generalErrorEl.textContent = `Die geladene Datei wurde nicht übernommen. Fehlend oder ungültig: ${fieldErrors.join(', ')}`;
    } else {
      generalErrorEl.textContent = '';
    }
    for (const wrap of fieldsEl.querySelectorAll('.field')) {
      const message = errors[wrap.dataset.key] || '';
      wrap.classList.toggle('invalid', message !== '');
      wrap.querySelector('.error').textContent = message;
      // Die Fehlermeldung nennt den Hinweis schon — nicht doppelt anzeigen
      wrap.querySelector('.hint').hidden = message !== '';
    }
  }

  async function afterSave(result, fromImport) {
    if (!result.ok) {
      if (!result.canceled) showErrors(result.errors || {}, fromImport);
      setBusy(false);
      return;
    }
    showErrors({}, false);
    statusEl.textContent = 'Gespeichert. Knowledge Scout startet neu …';
    await api.restart();
  }

  async function load() {
    const state = await api.getState();
    renderState(state);
  }

  saveBtn.addEventListener('click', async () => {
    setBusy(true);
    statusEl.textContent = '';
    const values = {};
    for (const f of currentFields) {
      const input = document.getElementById(`f-${f.key}`);
      if (input && !input.disabled) values[f.key] = input.value;
    }
    afterSave(await api.save(values), false).catch((e) => {
      generalErrorEl.textContent = String(e && e.message ? e.message : e);
      setBusy(false);
    });
  });

  importBtn.addEventListener('click', async () => {
    setBusy(true);
    statusEl.textContent = '';
    afterSave(await api.importFile(), true).catch((e) => {
      generalErrorEl.textContent = String(e && e.message ? e.message : e);
      setBusy(false);
    });
  });

  openFolderBtn.addEventListener('click', async () => {
    const result = await api.openFolder();
    if (!result.ok) generalErrorEl.textContent = `Ordner ließ sich nicht öffnen: ${result.error}`;
  });

  closeBtn.addEventListener('click', () => {
    api.close();
  });

  revealCb.addEventListener('change', () => {
    for (const f of currentFields) {
      const input = document.getElementById(`f-${f.key}`);
      if (input && f.secret) input.type = revealCb.checked ? 'text' : 'password';
    }
  });

  load().catch((e) => {
    generalErrorEl.textContent = `Einrichtung konnte nicht geladen werden: ${String(e && e.message ? e.message : e)}`;
  });
})();
