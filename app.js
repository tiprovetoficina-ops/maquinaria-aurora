/* Horas de máquina AURORA: funciona sin señal. Cada carga se guarda primero en el celular y se borra de ahí
   recién cuando la planilla confirma que la recibió. Acá no hay nombres, tarifas ni claves: todo viene de la planilla. */
'use strict';
const $ = s => document.querySelector(s);
const leer = (k, d) => { try { const v = JSON.parse(localStorage.getItem('maq_' + k)); return v == null ? d : v; } catch (e) { return d; } };
const guardar = (k, v) => localStorage.setItem('maq_' + k, JSON.stringify(v));
const coma = n => String(Math.round(n * 100) / 100).replace('.', ',');
const hoy = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const fechaCorta = f => f.slice(8, 10) + '/' + f.slice(5, 7);
const SIN = 'SIN IMPLEMENTO';
let datos = leer('datos', null), potrero = null, enviando = false, bajando = false, problema = '', formas = {}, recien = false;

/** 1306,3 · 1306.3 · 10.392 (punto de miles) → número; NaN si no se entiende. Igual que en la planilla. */
function num(v) {
  let s = String(v).replace(/\s/g, '');
  if (!/^\d[\d.,]*$/.test(s)) return NaN;
  const dec = Math.max(s.lastIndexOf('.'), s.lastIndexOf(',')), mezcla = s.includes('.') && s.includes(',');
  if (dec >= 0 && (mezcla || !/^\d{1,3}([.,]\d{3})+$/.test(s))) s = s.slice(0, dec).replace(/[.,]/g, '') + '.' + s.slice(dec + 1);
  else s = s.replace(/[.,]/g, '');
  return Number(s);
}

/* ---------- Comunicación con la planilla ---------- */
async function pedir(cuerpo) {
  if (window.CONFIG.enviar) return window.CONFIG.enviar(cuerpo);          // solo en la prueba de la PC
  const corte = new AbortController(), reloj = setTimeout(() => corte.abort(), 60000);
  try {
    const r = await fetch(window.CONFIG.API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(cuerpo), signal: corte.signal });
    return await r.json();
  } finally { clearTimeout(reloj); }
}

async function bajarDatos() {
  const codigo = leer('codigo', '');
  if (!codigo) return;
  let r;
  bajando = true; if (!datos) pintarTodo();
  try { r = await pedir({ accion: 'datos', codigo }); } catch (e) { bajando = false; if (!datos) pintarTodo(); return; }   // sin señal: se sigue con lo último que bajó
  bajando = false;
  if (r && r.ok) { datos = r; guardar('datos', r); problema = ''; pintarTodo(); }
  else if (r && r.error === 'codigo') { problema = 'codigo'; pintarTodo(); }
}

async function sincronizar() {
  if (enviando) return;
  enviando = true; pintarAviso();
  let alguna = false;
  try {
    for (const c of leer('cola', [])) {
      const r = await pedir({ accion: 'cargar', codigo: c.codigo, carga: c });
      if (!r || !r.ok) { problema = r && r.error === 'codigo' ? 'codigo' : ''; break; }
      problema = '';
      guardar('cola', leer('cola', []).filter(x => x.id !== c.id));       // borra SOLO la confirmada
      guardar('historial', leer('historial', []).map(x => x.id === c.id ? { ...x, enviada: Date.now() } : x));
      guardar('ultimo', Date.now()); alguna = recien = true;
      pintarAviso(); pintarMias();
    }
  } catch (e) { /* sin señal: queda en la cola */ }
  enviando = false; pintarAviso();
  if (alguna) bajarDatos();
}

/* ---------- Pantalla ---------- */
function pintarAviso() {
  const n = leer('cola', []).length, a = $('#aviso'), ultimo = leer('ultimo', 0), b = $('#reenviar');
  const poner = (clase, t, s) => { a.className = clase; a.querySelector('b').textContent = t; a.querySelector('span').textContent = s; a.hidden = false; };
  b.hidden = !n; b.disabled = enviando; b.textContent = enviando ? 'ENVIANDO…' : 'ENVIAR AHORA';
  if (problema === 'codigo' && datos) poner('error', 'TU ENLACE NO ESTÁ ACTIVO', (n ? 'Tenés ' + n + ' sin enviar. ' : '') + 'Hablá con la oficina.');
  else if (n) poner('pendiente', n === 1 ? '1 CARGA PENDIENTE DE ENVÍO' : n + ' CARGAS PENDIENTES DE ENVÍO', 'Buscá señal y dejá esto abierto. Si sigue así, acercate a la oficina.');
  else if (ultimo) poner(recien ? 'enviado' : 'quieto', '✔ REGISTRO ENVIADO', 'No tenés nada pendiente. Último envío: ' + new Date(ultimo).toLocaleString('es-PY', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }));
  else a.hidden = true;
}

function opciones(caja, nombre, valores) {
  const antes = valor(nombre);
  $(caja).replaceChildren(...valores.map(v => {
    const l = document.createElement('label'), i = document.createElement('input'), s = document.createElement('span');
    l.className = 'op'; i.type = 'radio'; i.name = nombre; i.value = v; i.checked = v === antes; s.textContent = v;
    l.append(i, s); return l;
  }));
}
const valor = n => { const e = document.querySelector('input[name=' + n + ']:checked'); return e ? e.value : ''; };

function pintarTodo() {
  const codigo = leer('codigo', '');
  $('#alta').hidden = !!(codigo && datos);
  $('#carga').hidden = !(codigo && datos);
  $('#quien').textContent = datos ? datos.nombre : '';
  if (codigo && !datos) $('#altaTexto').textContent = problema === 'codigo' ? 'Ese código no está activo. Revisalo o hablá con la oficina.' : bajando ? 'Bajando tus datos, esperá unos segundos…' : 'No pude bajar tus datos. Buscá señal y tocá ENTRAR.';
  if (datos) {
    opciones('#maquinas', 'maquina', datos.maquinas);
    opciones('#tipos', 'tipo', ['TRABAJO COMÚN', 'SIEMBRA']);
    opciones('#implementos', 'implemento', datos.implementos);
    pintarPotreros(); cascada();
  }
  pintarAviso(); pintarMias();
}

function pintarMias() {
  const h = leer('historial', []);
  $('#mias').hidden = !h.length;
  $('#mias tbody').replaceChildren(...h.map(c => {
    const tr = document.createElement('tr'), a = document.createElement('td'), b = document.createElement('td');
    a.textContent = fechaCorta(c.fecha) + ' · ' + c.maquina + ' · ' + coma(c.hora_final - c.hora_inicial) + ' h' + (c.tipo === 'SIEMBRA' ? ' · ' + c.potrero + ' · ' + coma(c.hectareas) + ' ha' : c.implemento === SIN ? '' : ' · ' + c.implemento);
    b.textContent = c.enviada ? '✔ Enviada' : 'Pendiente'; b.className = c.enviada ? 'ok' : 'pen';
    tr.append(a, b); return tr;
  }));
}

function cascada() {
  const t = valor('tipo');
  $('#secImplemento').hidden = t !== 'TRABAJO COMÚN';
  const abre = t === 'SIEMBRA' && $('#secPotrero').hidden;
  $('#secPotrero').hidden = $('#secHa').hidden = t !== 'SIEMBRA';
  if (abre) requestAnimationFrame(() => potrero ? enfocar(potrero) : verTodo());
}

function pintarHoras() {
  const a = num($('#ini').value), b = num($('#fin').value), p = $('#horas');
  p.hidden = isNaN(a) || isNaN(b);
  if (p.hidden) return;
  const h = b - a;
  p.className = 'nota ' + (h <= 0 || h > 23 ? 'alerta' : 'fuerte');
  p.textContent = h <= 0 ? 'La hora final tiene que ser mayor que la inicial.' : 'Trabajaste ' + coma(h) + ' horas' + (h > 23 ? '. Es mucho: revisá los números.' : '');
}

/* ---------- Potreros y mapa ---------- */
const mapa = $('#mapa svg'), NS = 'http://www.w3.org/2000/svg';
let vista = { x: 0, y: 0, w: 100, h: 100 }, total = null;

/** Hectáreas ya sembradas: las de la planilla + las que esperan en este celular. */
function sembradas(p) { return p[2] + leer('cola', []).filter(c => c.tipo === 'SIEMBRA' && c.id_potrero === p[4]).reduce((s, c) => s + c.hectareas, 0); }
/** Sin sembrar: transparente, se ve el satélite. Sembrado: verde, más fuerte cuanto más avanzó. Completo: naranja. */
const color = pct => pct <= 0 ? 'transparent' : pct < 100 ? 'hsl(110 75% 45% / ' + (.25 + pct * .004) + ')' : 'rgb(224 110 40 / .6)';

function pintarPotreros() {
  const l = $('#lista'), op = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; };
  l.replaceChildren(op('', 'Elegí de la lista…'), ...datos.potreros.map(p => op(p[0], p[0] + ' · ' + coma(p[1]) + ' ha')));
  formas = {};
  const caja = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of datos.potreros) {
    if (!p[3]) continue;
    const anillos = p[3].split('|').map(a => a.split(' ').map(q => q.split(',').map(Number)));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, area = 0;
    for (const a of anillos) for (let i = 0; i < a.length; i++) {
      const [x, y] = a[i], [u, v] = a[(i + 1) % a.length];
      area += x * v - u * y; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const f = document.createElementNS(NS, 'path');
    f.setAttribute('d', anillos.map(a => 'M' + a.map(q => q.join(' ')).join('L') + 'Z').join(''));
    f.style.fill = color(sembradas(p) / p[1] * 100); f.dataset.n = p[0];
    formas[p[0]] = { f, x0, y0, x1, y1, area: Math.abs(area) };
    caja[0] = Math.min(caja[0], x0); caja[1] = Math.min(caja[1], y0); caja[2] = Math.max(caja[2], x1); caja[3] = Math.max(caja[3], y1);
  }
  // los grandes abajo, los lotes arriba: se puede tocar cualquiera
  $('#formas').replaceChildren(...Object.values(formas).sort((a, b) => b.area - a.area).map(o => o.f));
  const nuevo = !total; total = caja;
  if (nuevo) verTodo();
  if (potrero && !datos.potreros.some(p => p[0] === potrero)) potrero = null;
  elegir(potrero, false); nombres();
}

function verTodo() { ver((total[0] + total[2]) / 2, (total[1] + total[3]) / 2, (total[2] - total[0]) * 1.04, (total[3] - total[1]) * 1.04); }
function enfocar(n) { const o = formas[n]; if (o) ver((o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2, (o.x1 - o.x0) * 3, (o.y1 - o.y0) * 3); }
/** Centra en (cx, cy) mostrando al menos w × h. */
function ver(cx, cy, w, h) {
  const r = mapa.getBoundingClientRect(), prop = r.width ? r.height / r.width : .9;
  const an = Math.min(Math.max(w, h / prop, 90), (total[2] - total[0]) * 1.6);
  vista = { w: an, h: an * prop, x: cx - an / 2, y: cy - an * prop / 2 };
  mover();
}
function mover() {
  vista.x = Math.min(Math.max(vista.x, total[0] - vista.w / 2), total[2] - vista.w / 2);
  vista.y = Math.min(Math.max(vista.y, total[1] - vista.h / 2), total[3] - vista.h / 2);
  mapa.setAttribute('viewBox', [vista.x, vista.y, vista.w, vista.h].join(' '));
  clearTimeout(mover.t); mover.t = setTimeout(nombres, 80);
}
/** Escribe el nombre solo en los potreros donde entra. */
function nombres() {
  const px = vista.w / (mapa.clientWidth || 340), letra = 11 * px, hechos = [], cajas = [];
  const orden = Object.keys(formas).sort((a, b) => (b === potrero) - (a === potrero) || formas[b].area - formas[a].area);
  for (const n of orden) {
    const o = formas[n], an = o.x1 - o.x0, cx = (o.x0 + o.x1) / 2, cy = (o.y0 + o.y1) / 2, mitad = n.length * 3.6 * px;
    if (o.x1 < vista.x || o.x0 > vista.x + vista.w || o.y1 < vista.y || o.y0 > vista.y + vista.h) continue;
    if (n !== potrero && an / px < n.length * 5.2) continue;
    if (cajas.some(c => Math.abs(c[0] - cx) < c[2] + mitad && Math.abs(c[1] - cy) < letra * 1.2)) continue;   // que no se pisen
    cajas.push([cx, cy, mitad]);
    const t = document.createElementNS(NS, 'text');
    t.setAttribute('x', (o.x0 + o.x1) / 2); t.setAttribute('y', (o.y0 + o.y1) / 2); t.style.fontSize = letra + 'px'; t.style.strokeWidth = 3 * px + 'px';
    t.textContent = n; hechos.push(t);
  }
  $('#nombres').replaceChildren(...hechos);
}

function elegir(n, acercar) {
  if (potrero && formas[potrero]) formas[potrero].f.classList.remove('elegido');
  potrero = n; $('#lista').value = n || '';
  const p = n && datos.potreros.find(x => x[0] === n), f = $('#ficha');
  f.hidden = !p;
  if (p) {
    const pct = Math.round(sembradas(p) / p[1] * 100);
    f.querySelector('b').textContent = p[0] + ' · ' + coma(p[1]) + ' ha';
    f.querySelector('span').textContent = 'Ya sembrado: ' + coma(sembradas(p)) + ' ha (' + pct + ' %). Disponible: ' + Math.max(0, 100 - pct) + ' %.';
    if (formas[n]) { formas[n].f.classList.add('elegido'); if (acercar) enfocar(n); }
  }
  nombres(); avisarHa();
}
function avisarHa() {
  const p = potrero && datos.potreros.find(x => x[0] === potrero), h = num($('#ha').value), a = $('#haAviso');
  a.hidden = !(p && h > 0 && sembradas(p) + h > p[1] + .001);
  if (!a.hidden) a.textContent = 'Con esto el potrero pasa del 100 %. Podés enviar igual; la oficina recibe un aviso.';
}

function zoom(k, cx, cy) {
  const max = (total[2] - total[0]) * 1.6, an = Math.min(Math.max(vista.w * k, 90), max), q = an / vista.w;
  if (cx == null) { cx = vista.x + vista.w / 2; cy = vista.y + vista.h / 2; }
  vista = { x: cx - (cx - vista.x) * q, y: cy - (cy - vista.y) * q, w: an, h: vista.h * q };
  mover();
}
const dedos = new Map(); let arrastre = 0;
const enMapa = (x, y) => { const r = mapa.getBoundingClientRect(); return [vista.x + (x - r.left) / r.width * vista.w, vista.y + (y - r.top) / r.height * vista.h]; };
mapa.addEventListener('pointerdown', e => { if (!dedos.size) arrastre = 0; else arrastre = 99; dedos.set(e.pointerId, [e.clientX, e.clientY]); mapa.setPointerCapture(e.pointerId); });
mapa.addEventListener('pointermove', e => {
  const a = dedos.get(e.pointerId); if (!a) return;
  const b = [e.clientX, e.clientY], otro = [...dedos].find(d => d[0] !== e.pointerId);
  if (otro) {
    const d = p => Math.hypot(p[0] - otro[1][0], p[1] - otro[1][1]);
    if (d(b) > 5) zoom(d(a) / d(b), ...enMapa((b[0] + otro[1][0]) / 2, (b[1] + otro[1][1]) / 2));
  } else {
    arrastre += Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (arrastre > 8) { const k = vista.w / mapa.clientWidth; vista.x -= (b[0] - a[0]) * k; vista.y -= (b[1] - a[1]) * k; mover(); }
  }
  dedos.set(e.pointerId, b);
});
mapa.addEventListener('pointerup', e => {
  const era = dedos.delete(e.pointerId);
  if (!era || dedos.size || arrastre > 8) return;
  const el = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.dataset && x.dataset.n);
  if (el) elegir(el.dataset.n, false);
});
mapa.addEventListener('pointercancel', e => dedos.delete(e.pointerId));
mapa.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.25 : .8, ...enMapa(e.clientX, e.clientY)); }, { passive: false });
$('#mas').onclick = () => zoom(.55); $('#menos').onclick = () => zoom(1.8);

/* ---------- Enviar ---------- */
/** El cartel verde es de la carga anterior: al empezar otra o al volver a entrar, queda en una línea chica. */
function cartelVisto() { if (recien) { recien = false; pintarAviso(); } }
/** Deja el formulario vacío y arriba de todo. */
function empezar() {
  $('#carga').reset(); potrero = null; $('#fecha').value = hoy(); $('#horas').hidden = true;
  document.querySelectorAll('.falta').forEach(s => s.classList.remove('falta'));
  pintarTodo(); scrollTo(0, 0);
}
const vacio = () => !valor('maquina') && !valor('tipo') && !$('#ini').value && !$('#fin').value && !$('#actividad').value.trim();
$('#limpiar').onclick = () => { if (vacio() || confirm('¿Borrar lo que escribiste y empezar de nuevo?')) empezar(); };
function armar() {
  const c = { fecha: $('#fecha').value, maquina: valor('maquina'), hora_inicial: num($('#ini').value), hora_final: num($('#fin').value), tipo: valor('tipo'), actividad: $('#actividad').value.trim() };
  const faltan = [];
  if (!c.fecha || c.fecha > hoy()) faltan.push('fecha');
  if (!c.maquina) faltan.push('maquina');
  if (!(c.hora_final > c.hora_inicial)) faltan.push('horas');
  if (!c.tipo) faltan.push('tipo');
  if (c.tipo === 'TRABAJO COMÚN') { c.implemento = valor('implemento'); if (!c.implemento) faltan.push('implemento'); }
  if (c.tipo === 'SIEMBRA') {
    c.potrero = potrero; c.id_potrero = (datos.potreros.find(p => p[0] === potrero) || [])[4]; c.hectareas = num($('#ha').value);
    if (!potrero) faltan.push('potrero');
    if (!(c.hectareas > 0)) faltan.push('hectareas');
  }
  if (!c.actividad) faltan.push('actividad');
  return { c, faltan };
}

$('#carga').addEventListener('submit', e => {
  e.preventDefault();
  const { c, faltan } = armar();
  document.querySelectorAll('[data-campo]').forEach(s => s.classList.toggle('falta', faltan.includes(s.dataset.campo)));
  if (faltan.length) { document.querySelector('.falta').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  c.id = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  c.codigo = leer('codigo', ''); c.guardada = new Date().toISOString();
  try {
    guardar('cola', [...leer('cola', []), c]);
  } catch (err) { alert('No se pudo guardar en el celular. No cierres esto y avisá a la oficina.'); return; }
  const pend = leer('cola', []).map(x => x.id);
  const hist = [c, ...leer('historial', [])];
  guardar('historial', hist.filter((x, i) => i < 15 || pend.includes(x.id)));
  empezar(); sincronizar();
});
$('#carga').addEventListener('change', e => {
  cartelVisto();
  const s = e.target.closest('[data-campo]'); if (s) s.classList.remove('falta');
  if (e.target.name === 'tipo') cascada();
  if (e.target.id === 'lista') elegir(e.target.value || null, true);
});
$('#carga').addEventListener('input', e => { cartelVisto(); if (e.target.id === 'ini' || e.target.id === 'fin') pintarHoras(); if (e.target.id === 'ha') avisarHa(); });
$('#reenviar').onclick = sincronizar;
$('#alta').addEventListener('submit', async e => {
  e.preventDefault();
  let c = $('#codigo').value.trim();
  const m = c.match(/[?&]u=([\w-]+)/); if (m) c = m[1];                  // también sirve pegar el enlace entero
  if (c) { guardar('codigo', c.toUpperCase()); problema = ''; }
  $('#altaTexto').textContent = 'Entrando…';
  await bajarDatos(); pintarTodo();
});

/* ---------- Instalar como app ---------- */
// Android a veces deja instalar con un botón; iPhone nunca: ahí se explica cómo hacerlo a mano.
const esIphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
let ofrecer = null;
function pintarInstalar() {
  const instalada = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  $('#instalar').hidden = instalada || leer('instalada', false) || !/Android|iPhone|iPad|iPod/.test(navigator.userAgent);
  $('#instalarYa').hidden = !ofrecer;
  $('#instalarTexto').textContent = 'Queda con su ícono y abre sin señal. ' + (esIphone ? 'Abrí este enlace en Safari, tocá Compartir (el cuadrado con la flecha) y después “Agregar a inicio”.'
    : ofrecer ? 'Tocá INSTALAR.' : 'Abrí este enlace en Chrome, tocá los tres puntos ⋮ de arriba y después “Agregar a la pantalla principal” o “Instalar app”.');
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); ofrecer = e; pintarInstalar(); });
addEventListener('appinstalled', () => { guardar('instalada', true); pintarInstalar(); });
$('#instalarYa').onclick = async () => { const o = ofrecer; ofrecer = null; if (o) { o.prompt(); await o.userChoice; } pintarInstalar(); };
$('#instalarNo').onclick = () => { guardar('instalada', true); pintarInstalar(); };

/* ---------- Arranque ---------- */
// iPhone: el ícono instalado no comparte memoria con Safari. Sin manifest, guarda la dirección completa, con el código adentro.
if (esIphone) document.querySelector('link[rel=manifest]').remove();
const deEnlace = new URLSearchParams(location.search).get('u');
if (deEnlace && deEnlace.toUpperCase() !== leer('codigo', '')) {
  guardar('codigo', deEnlace.toUpperCase()); datos = null; guardar('datos', null); guardar('historial', leer('historial', []).filter(x => !x.enviada)); guardar('ultimo', 0);
}
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';      // siempre abre arriba, en una carga nueva
$('#fecha').max = hoy(); empezar(); pintarInstalar();
bajarDatos(); sincronizar();
addEventListener('online', sincronizar);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  $('#fecha').max = hoy();
  cartelVisto(); if (vacio()) empezar();                                                      // a medio llenar no se toca
  sincronizar(); bajarDatos();
});
setInterval(() => { if (leer('cola', []).length) sincronizar(); }, 60000);
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
if ('serviceWorker' in navigator && !window.CONFIG.enviar) navigator.serviceWorker.register('sw.js');
