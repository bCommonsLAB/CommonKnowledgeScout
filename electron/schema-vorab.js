/**
 * @fileoverview Rechte des http-Schemas vor `app.ready` festlegen (Welle O3)
 *
 * `next-electron-rsc` ruft in `createHandler()` `protocol.registerSchemesAsPrivileged`
 * auf; Electron erlaubt das nur vor `app.ready`. Seit O3 legt die App den
 * Handler aber erst an, nachdem die Datenbank-Migrationen eingespielt sind
 * (`electron/datenbank-start.js`), und das kann nach `app.ready` sein.
 *
 * Darum registriert die App das Schema hier selbst, synchron beim Laden von
 * main.js, mit genau den Rechten, die `next-electron-rsc` 0.3 verlangt. Der
 * spaetere Aufruf aus der Bibliothek prueft nur noch, dass er dasselbe will;
 * verlangt eine neue Version andere Rechte, startet die App laut nicht.
 */

/** Rechte wie in next-electron-rsc/build/index.js (createHandler) */
const HTTP_SCHEMA = Object.freeze([
  Object.freeze({
    scheme: 'http',
    privileges: Object.freeze({ standard: true, secure: true, supportFetchAPI: true }),
  }),
]);

/**
 * @param {Pick<import('electron').Protocol, 'registerSchemesAsPrivileged'>} protocol
 */
function registriereSchemaVorab(protocol) {
  protocol.registerSchemesAsPrivileged(HTTP_SCHEMA.map((s) => ({ ...s, privileges: { ...s.privileges } })));
  const erwartet = JSON.stringify(HTTP_SCHEMA);
  protocol.registerSchemesAsPrivileged = (schemes) => {
    const verlangt = JSON.stringify(schemes);
    if (verlangt !== erwartet) {
      throw new Error(
        `next-electron-rsc verlangt andere Schema-Rechte als vorab registriert: ${verlangt} statt ${erwartet} ` +
          '(electron/schema-vorab.js anpassen).'
      );
    }
  };
}

module.exports = { HTTP_SCHEMA, registriereSchemaVorab };
