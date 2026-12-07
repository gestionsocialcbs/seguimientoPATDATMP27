/**
 * API del Seguimiento PAT DATMP 2027
 * ----------------------------------
 * Atiende a la página publicada en GitHub Pages:
 *   - login        verifica usuario y contraseña contra cat_usuarios (columnas Usuario y PASS)
 *   - cambiarPass  cada usuario cambia su propia contraseña (se guarda cifrada en PASS)
 *   - datos        devuelve los avances de los indicadores a cargo del usuario
 *   - guardar      registra un avance y actualiza «Control de indicadores PAT DATMP 2027»
 *
 * Implementación: Implementar > Nueva implementación > Aplicación web
 *   Ejecutar como: Yo · Quién tiene acceso: Cualquier persona
 */

const CFG = {
  CONTROL_ID: '1jz3mj1IwUvPTIUAvJ12Mk07eQ9n81hCifcT9ORrJ6kQ', // Control de indicadores PAT DATMP 2027
  USUARIOS_ID: '1czApN12cGzz4l_LQEXn7qIFjgDC6J2GYGDeCe5IBFkk', // cat_usuarios
  HOJA_CONTROL: 'Control de indicadores',
  HOJA_REGISTROS: 'Registros',
  HORAS_SESION: 12,
  INTENTOS_MAX: 5,       // intentos fallidos antes de bloquear
  MINUTOS_BLOQUEO: 15,
  RONDAS_HASH: 1000
};

// Fila de cada indicador en «Control de indicadores» y área responsable.
const IND = {
  '1.1': { fila: 6,  area: 'PSPPI',  t: 'acum' },
  '1.2': { fila: 7,  area: 'PSPPI',  t: 'acum' },
  '1.3': { fila: 8,  area: 'DATMP',  t: 'acum' },
  '1.4': { fila: 9,  area: 'AN·AEP', t: 'per'  },
  '1.5': { fila: 10, area: 'AN·AEP', t: 'per'  },
  '2.1': { fila: 11, area: 'AO',     t: 'pct'  },
  '3.1': { fila: 12, area: 'AO',     t: 'per'  },
  '3.2': { fila: 13, area: 'AO',     t: 'pct'  },
  '3.3': { fila: 14, area: 'AO',     t: 'acum' },
  '4.1': { fila: 15, area: 'PSPPI',  t: 'acum' },
  '4.2': { fila: 16, area: 'PSPPI',  t: 'acum' }
};
// Área de cat_usuarios → área de indicadores (null = todos)
const SCOPE = { DATMP: null, AO: 'AO', AN: 'AN·AEP', AEP: 'AN·AEP', PSPPI: 'PSPPI' };
const Q = ['T1', 'T2', 'T3', 'T4'];
// Fecha en que se habilita la captura de cada trimestre (hora de la Ciudad de México). Debe coincidir con index.html.
const APERTURA = ['2026-01-01', '2027-04-01', '2027-07-01', '2027-10-01'];
function trimestresAbiertos() {
  const hoy = Utilities.formatDate(new Date(), 'America/Mexico_City', 'yyyy-MM-dd');
  return Math.max(1, APERTURA.filter(d => hoy >= d).length);
}
const COL_ALCANZADO = [12, 16, 20, 24]; // L, P, T, X
const COL_ESTATUS = 29, COL_OBS = 31, COL_FECHA = 32; // AC, AE, AF
const ENCABEZADOS = ['Clave', 'Indicador', 'Trimestre', 'Alcanzado', 'Avance cualitativo',
  'Problemática y acciones de mejora', 'Evidencia', 'Usuario', 'Nombre', 'Fecha (ms)', 'Fecha'];

/* ------------------------------ Entrada ------------------------------ */

function doGet() {
  return salida({ ok: true, servicio: 'Seguimiento PAT DATMP 2027' });
}

function doPost(e) {
  let r;
  try {
    const b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    switch (b.action) {
      case 'login':       r = login(b.usuario, b.pass); break;
      case 'cambiarPass': r = cambiarPass(b.usuario, b.actual, b.nueva); break;
      case 'datos':       r = datos(autenticar(b.token)); break;
      case 'guardar':     r = guardar(autenticar(b.token), b); break;
      default: falla('accion', 'Acción no válida.');
    }
  } catch (err) {
    r = { ok: false, code: err.code || 'error', error: err.code ? err.message : 'Error del servidor: ' + err.message };
  }
  return salida(r);
}

function salida(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function falla(code, msg) { const e = new Error(msg); e.code = code; throw e; }

/* ------------------------------ Usuarios ------------------------------ */

function norm(s) {
  return String(s == null ? '' : s).trim().toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function leerUsuarios() {
  const sh = SpreadsheetApp.openById(CFG.USUARIOS_ID).getSheets()[0];
  const v = sh.getDataRange().getValues();
  const h = v[0].map(norm);
  const c = n => h.indexOf(n);
  const iu = c('usuario'), ip = c('pass'), ia = c('area'), inom = c('nombre'), im = c('matricula');
  if (iu < 0 || ip < 0) falla('config', 'cat_usuarios debe tener las columnas Usuario y PASS.');
  return v.slice(1).map((r, k) => ({
    fila: k + 2, colPass: ip + 1,
    u: norm(r[iu]), pass: String(r[ip]).trim(),
    a: String(ia >= 0 ? r[ia] : '').trim().toUpperCase(),
    n: String(inom >= 0 ? r[inom] : '').trim(),
    mat: String(im >= 0 ? r[im] : '').trim()
  })).filter(x => x.u);
}

function buscarUsuario(u) {
  return leerUsuarios().find(x => x.u === norm(u)) || null;
}

function hex(bytes) { return bytes.map(b => ('0' + (b & 255).toString(16)).slice(-2)).join(''); }

function hashPass(u, p, sal) {
  let h = hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sal + '|' + u + '|' + p, Utilities.Charset.UTF_8));
  for (let i = 1; i < CFG.RONDAS_HASH; i++) {
    h = hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + sal, Utilities.Charset.UTF_8));
  }
  return h;
}

// PASS puede estar en texto (contraseña inicial que captura la administración) o cifrada: sha256$sal$hash
function verificar(rec, p) {
  if (rec.pass.indexOf('sha256$') === 0) {
    const parts = rec.pass.split('$');
    return hashPass(rec.u, p, parts[1]) === parts[2];
  }
  return rec.pass !== '' && rec.pass === p;
}

function controlIntentos(u, fallo) {
  const cache = CacheService.getScriptCache(), k = 'fallos_' + u;
  const n = Number(cache.get(k) || 0);
  if (fallo === undefined) {
    if (n >= CFG.INTENTOS_MAX) falla('bloqueado', 'Demasiados intentos fallidos. Espera ' + CFG.MINUTOS_BLOQUEO + ' minutos e inténtalo de nuevo.');
    return;
  }
  if (fallo) cache.put(k, String(n + 1), CFG.MINUTOS_BLOQUEO * 60);
  else cache.remove(k);
}

/* ------------------------------ Sesión ------------------------------ */

function secreto() {
  const p = PropertiesService.getScriptProperties();
  let s = p.getProperty('SECRETO');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('SECRETO', s); }
  return s;
}
function firmar(t) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(t, secreto())); }
// Si la contraseña cambia, las sesiones anteriores dejan de valer.
function versionPass(rec) { return firmar('v|' + rec.pass).slice(0, 12); }

function emitirToken(rec) {
  const datos = [rec.u, Date.now() + CFG.HORAS_SESION * 3600000, versionPass(rec)].join('|');
  return Utilities.base64EncodeWebSafe(datos, Utilities.Charset.UTF_8) + '.' + firmar(datos);
}

function autenticar(token) {
  const malo = () => falla('auth', 'Tu sesión terminó. Vuelve a entrar.');
  if (!token || String(token).indexOf('.') < 0) malo();
  const [b64, firma] = String(token).split('.');
  let datos;
  try { datos = Utilities.newBlob(Utilities.base64DecodeWebSafe(b64)).getDataAsString(); } catch (e) { malo(); }
  if (firmar(datos) !== firma) malo();
  const [u, exp, ver] = datos.split('|');
  if (Date.now() > Number(exp)) malo();
  const rec = buscarUsuario(u);
  if (!rec || versionPass(rec) !== ver || !(rec.a in SCOPE)) malo();
  return rec;
}

function puedeVer(rec, id) {
  const s = SCOPE[rec.a];
  return s === null || (IND[id] && IND[id].area === s);
}

function publico(rec) {
  return { u: rec.u, n: rec.n, a: rec.a, inicial: rec.pass.indexOf('sha256$') !== 0 };
}

/* ------------------------------ Acciones ------------------------------ */

function login(u, p) {
  u = norm(u); p = String(p || '').trim();
  if (!u || !p) falla('credenciales', 'Escribe tu usuario y tu contraseña.');
  controlIntentos(u);
  const rec = buscarUsuario(u);
  if (!rec || !verificar(rec, p)) { controlIntentos(u, true); falla('credenciales', 'Usuario o contraseña incorrectos.'); }
  controlIntentos(u, false);
  if (!(rec.a in SCOPE)) falla('area', 'Tu área no tiene indicadores asignados en el PAT.');
  return { ok: true, token: emitirToken(rec), usuario: publico(rec) };
}

function cambiarPass(u, actual, nueva) {
  u = norm(u); actual = String(actual || '').trim(); nueva = String(nueva || '').trim();
  if (!u) falla('usuario', 'Escribe tu usuario.');
  controlIntentos(u);
  const rec = buscarUsuario(u);
  if (!rec || !verificar(rec, actual)) { controlIntentos(u, true); falla('actual', 'El usuario o la contraseña actual no son correctos.'); }
  controlIntentos(u, false);
  if (nueva.length < 8) falla('nueva', 'La nueva contraseña debe tener al menos 8 caracteres.');
  if (nueva === actual) falla('nueva', 'La nueva contraseña debe ser distinta de la actual.');
  if (rec.mat && nueva === rec.mat) falla('nueva', 'No uses tu matrícula como contraseña.');
  const sal = Utilities.getUuid().replace(/-/g, '');
  const valor = 'sha256$' + sal + '$' + hashPass(rec.u, nueva, sal);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    SpreadsheetApp.openById(CFG.USUARIOS_ID).getSheets()[0].getRange(rec.fila, rec.colPass).setValue(valor);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  rec.pass = valor;
  return { ok: true, token: emitirToken(rec) };
}

function hojaRegistros() {
  const ss = SpreadsheetApp.openById(CFG.CONTROL_ID);
  let sh = ss.getSheetByName(CFG.HOJA_REGISTROS);
  if (!sh) {
    sh = ss.insertSheet(CFG.HOJA_REGISTROS);
    sh.getRange(1, 1, 1, ENCABEZADOS.length).setValues([ENCABEZADOS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function leerRegistros(sh) {
  const n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, ENCABEZADOS.length).getValues().map((r, k) => ({
    fila: k + 2, clave: String(r[0]), ind: String(r[1]), q: Q.indexOf(String(r[2])),
    real: Number(r[3]), coment: String(r[4]), acciones: String(r[5]), evid: String(r[6]),
    usuario: String(r[7]), quien: String(r[8]), at: Number(r[9])
  })).filter(x => x.clave && IND[x.ind] && x.q >= 0);
}

function datos(rec) {
  const avances = {};
  leerRegistros(hojaRegistros()).forEach(x => {
    if (puedeVer(rec, x.ind)) avances[x.clave] = aCliente(x);
  });
  return { ok: true, avances: avances, usuario: publico(rec) };
}

function aCliente(x) {
  return { ind: x.ind, q: x.q, real: x.real, coment: x.coment, acciones: x.acciones, evid: x.evid, quien: x.quien, at: x.at };
}

// Evita que un texto capturado se interprete como fórmula en la hoja.
function texto(s, max) {
  return String(s == null ? '' : s).replace(/\r/g, '').trim().slice(0, max);
}
function seguro(s) { return /^[=+\-@]/.test(s) ? "'" + s : s; }

function guardar(rec, b) {
  const id = String(b.ind || ''), q = Number(b.q), real = Number(b.real);
  if (!IND[id]) falla('dato', 'Indicador no válido.');
  if (!puedeVer(rec, id)) falla('permiso', 'Este indicador no está a tu cargo.');
  if (!(q >= 0 && q <= 3 && Math.floor(q) === q)) falla('dato', 'Trimestre no válido.');
  if (q >= trimestresAbiertos()) falla('periodo', Q[q] + ' todavía no está habilitado para captura (se abre el ' + APERTURA[q].split('-').reverse().join('/') + ').');
  if (!isFinite(real) || real < 0) falla('dato', 'Captura el valor alcanzado (un número igual o mayor que cero).');
  const ahora = Date.now();
  const x = {
    clave: id.replace('.', '-') + '_' + Q[q], ind: id, q: q, real: real,
    coment: texto(b.coment, 1500), acciones: texto(b.acciones, 1500), evid: texto(b.evid, 400),
    usuario: rec.u, quien: rec.n, at: ahora
  };
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const sh = hojaRegistros();
    const regs = leerRegistros(sh);
    const fila = (regs.find(r => r.clave === x.clave) || {}).fila || sh.getLastRow() + 1;
    sh.getRange(fila, 1, 1, ENCABEZADOS.length).setValues([[x.clave, x.ind, Q[q], x.real, seguro(x.coment), seguro(x.acciones),
      seguro(x.evid), x.usuario, x.quien, x.at, new Date(ahora)]]);

    // Hoja «Control de indicadores»: solo celdas de captura; las fórmulas calculan el resto.
    const ctl = SpreadsheetApp.openById(CFG.CONTROL_ID).getSheetByName(CFG.HOJA_CONTROL);
    const f = IND[id].fila;
    ctl.getRange(f, COL_ALCANZADO[q]).setValue(IND[id].t === 'pct' ? real / 100 : real);

    const delInd = leerRegistros(sh).filter(r => r.ind === id).sort((a, c) => a.q - c.q);
    const obs = delInd.map(r => {
      const p = [r.coment, r.acciones && ('Acciones: ' + r.acciones), r.evid && ('Evidencia: ' + r.evid)].filter(Boolean).join(' · ');
      return p ? Q[r.q] + ': ' + p : '';
    }).filter(Boolean).join(' | ');
    const ultima = new Date(Math.max.apply(null, delInd.map(r => r.at)));
    ctl.getRange(f, COL_ESTATUS).setValue('Registrado');
    ctl.getRange(f, COL_OBS).setValue(seguro(texto(obs, 5000)));
    ctl.getRange(f, COL_FECHA).setValue(ultima).setNumberFormat('dd/mm/yyyy');
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  return { ok: true, avance: aCliente(x) };
}

/* ------------------------------ Utilidad ------------------------------ */

// Ejecútala una vez desde el editor para autorizar el acceso a las dos hojas y comprobar la configuración.
function probarConfiguracion() {
  const us = leerUsuarios();
  hojaRegistros();
  const ctl = SpreadsheetApp.openById(CFG.CONTROL_ID).getSheetByName(CFG.HOJA_CONTROL);
  if (!ctl) throw new Error('No encuentro la pestaña «' + CFG.HOJA_CONTROL + '».');
  Logger.log('Usuarios en cat_usuarios: ' + us.length + ' · Pestaña de control: OK · Pestaña Registros: OK');
}
