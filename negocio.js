/* "¿Cómo va el negocio?" y "Sin movimiento" (versión Pro).
   La compu principal arma el resumen y lo deja en la nube (_meta/negocio); el celu solo lo lee y lo muestra.
   Se entra con la clave de seguridad del dueño (la misma de Control de stock). */
'use strict';

const NegCel = {
  abierto: false, datos: null, error: '', cargando: false,
  pro() { return typeof FaltCel !== 'undefined' ? FaltCel.pro() : ((S.meta || {}).lic || {}).nivel === 'pro'; },
  plata(n) { return '$ ' + Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 }); },
  async entrar() {
    if (!this.pro()) { if (typeof FaltCel !== 'undefined') FaltCel.cartel('¿Cómo va el negocio?'); return; }
    // en el celu del dueño la clave se pone una sola vez
    const dueno = typeof AvisosCel !== 'undefined' && AvisosCel.dueno();
    if (!this.abierto && !dueno) {
      if (!(await Stock.verificar('ver cómo va el negocio'))) return;
      if (typeof AvisosCel !== 'undefined') { AvisosCel.setDueno(true); AvisosCel.campana(); }
    }
    this.abierto = true;
    this.cargar();
    Pant.ir('negocio');
  },
  async cargar() {
    if (this.cargando) return;
    this.cargando = true; this.error = '';
    try {
      if (!Nube.user) throw new Error('sin cuenta');
      const d = await FB.getDoc(FB.doc(Nube._col('_meta'), 'negocio'));
      this.datos = d.exists() ? d.data() : null;
      if (!this.datos) this.error = 'La compu del kiosco todavía no mandó datos. Actualizá el programa de la compu y dejalo abierto unos minutos.';
    } catch (e) { console.error(e); this.error = 'No se pudo traer el resumen. Fijate la conexión y tocá Actualizar.'; }
    this.cargando = false;
    if (Pant.actual && ['negocio', 'sinMov'].includes(Pant.actual.nombre)) Pant.redibujar();
  },
  hace(ts) {
    const m = Math.round((Date.now() - num(ts)) / 60000);
    return m < 1 ? 'recién' : m < 60 ? 'hace ' + m + ' min' : m < 1440 ? 'hace ' + Math.round(m / 60) + ' h' : 'hace ' + Math.round(m / 1440) + ' días';
  },
  estado(main) {
    const d = this.datos;
    const act = h('button', { class: 'falt-b', onclick: () => { this.cargar(); toast('Actualizando…'); } }, '🔄 Actualizar');
    if (this.cargando && !d) { add(main, h('div', { class: 'card' }, 'Trayendo los datos de la compu…')); return false; }
    if (!d) { add(main, h('div', { class: 'card' }, h('p', null, this.error || 'Sin datos todavía.'), act)); return false; }
    const viejo = Date.now() - num(d.ts) > 15 * 60000;
    add(main, h('div', { class: 'neg-est' + (viejo ? ' viejo' : '') },
      h('span', null, (viejo ? '⚠️ ' : '🟢 ') + 'Datos de la compu ' + this.hace(d.ts) + (viejo ? ' · puede estar apagada o sin internet' : '')), act));
    return true;
  }
};

document.head.append(h('style', null, `
.neg-est { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 0 8px; padding: 8px 10px; border-radius: 10px; background: #dcfce7; color: #166534; font-size: 14px; font-weight: 600; }
.neg-est.viejo { background: #fef3c7; color: #92400e; }
.neg-c { background: #fff; border-radius: 14px; padding: 12px 14px; margin: 0 0 10px; box-shadow: 0 1px 3px #0001; }
.neg-c h3 { margin: 0 0 8px; font-size: 15px; color: #475569; }
.neg-big { font-size: 30px; font-weight: 800; color: #0f172a; }
.neg-sub { color: #64748b; font-size: 14px; }
.neg-cmp { margin-top: 6px; font-size: 15px; font-weight: 700; }
.neg-cmp.sube { color: #16a34a; } .neg-cmp.baja { color: #dc2626; } .neg-cmp.igual { color: #64748b; }
.neg-row { display: flex; justify-content: space-between; gap: 8px; padding: 6px 0; border-bottom: 1px solid #eef2f6; font-size: 15px; }
.neg-row:last-child { border-bottom: 0; }
.neg-row b { white-space: nowrap; }
.neg-row .n { color: #1e3a8a; font-weight: 800; min-width: 54px; }
.neg-tabs { display: flex; gap: 6px; margin-bottom: 6px; }
.neg-tabs button { flex: 1; border: 2px solid #cbd5e1; background: #fff; border-radius: 10px; padding: 7px; font-weight: 700; }
.neg-tabs button.on { border-color: #2563eb; background: #dbeafe; color: #1e3a8a; }
.neg-vos { background: #ecfdf5; border-radius: 10px; padding: 10px; margin-top: 6px; }
.neg-vos .neg-big { color: #047857; font-size: 26px; }
`));

Vistas.negocio = function (main) {
  titulo('¿Cómo va el negocio?');
  if (!NegCel.pro()) { add(main, h('div', { class: 'card' }, '🔒 Es de la versión Pro.')); return; }
  if (!NegCel.estado(main)) return;
  const d = NegCel.datos, P = (n) => NegCel.plata(n);
  // vendido hoy y comparación con el mismo día de la semana pasada (a la misma hora)
  const hoy = num(d.hoy && d.hoy.total), ant = num(d.pasada && d.pasada.hastaAhora);
  let cmp;
  if (!ant && !hoy) cmp = h('div', { class: 'neg-cmp igual' }, 'Todavía sin ventas, igual que la semana pasada a esta hora');
  else if (!ant) cmp = h('div', { class: 'neg-cmp sube' }, '▲ La semana pasada a esta hora no habías vendido nada');
  else {
    const pct = Math.round((hoy / ant - 1) * 100);
    cmp = h('div', { class: 'neg-cmp ' + (pct > 0 ? 'sube' : pct < 0 ? 'baja' : 'igual') }, (pct > 0 ? '▲ ' : pct < 0 ? '▼ ' : '= ') + Math.abs(pct) + '% ' + (pct >= 0 ? 'más' : 'menos') + ' que el ' + fmtDate(d.pasada.dia) + ' a esta hora (' + P(ant) + ')');
  }
  add(main, h('div', { class: 'neg-c' }, h('h3', null, '💰 Vendido hoy'),
    h('div', { class: 'neg-big' }, P(hoy)), h('div', { class: 'neg-sub' }, num(d.hoy && d.hoy.n) + ' venta(s) · hasta las ' + (d.hora || '')), cmp,
    h('div', { class: 'neg-sub', style: 'margin-top:4px' }, 'El ' + fmtDate(d.pasada.dia) + ' completo: ' + P(d.pasada.total) + ' en ' + num(d.pasada.n) + ' venta(s)')));
  // lo más vendido
  const lista = (xs) => xs && xs.length ? xs.map((x, i) => h('div', { class: 'neg-row' }, h('span', null, (i + 1) + '. ' + x.d), h('b', null, qty(x.c)))) : [h('div', { class: 'neg-sub' }, 'Sin ventas todavía')];
  const cont = h('div');
  const ver = (k) => { cont.innerHTML = ''; lista(k === 'hoy' ? d.topHoy : d.topSemana).forEach((e) => cont.append(e)); tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.k === k)); };
  const tabs = h('div', { class: 'neg-tabs' }, h('button', { 'data-k': 'hoy', onclick: () => ver('hoy') }, 'Hoy'), h('button', { 'data-k': 'sem', onclick: () => ver('sem') }, 'Últimos 7 días'));
  add(main, h('div', { class: 'neg-c' }, h('h3', null, '🏆 Lo más vendido'), tabs, cont));
  ver('hoy');
  // por forma de pago
  const nombres = { EFECTIVO: '💵 Efectivo', TARJETA: '💳 Tarjeta', 'MERCADO PAGO': '🤝 Mercado Pago', QR: '📲 QR', TRANSFERENCIA: '🏦 Transferencia', 'CUENTA CORRIENTE': '📒 Cuenta corriente' };
  add(main, h('div', { class: 'neg-c' }, h('h3', null, '🧾 Cobrado hoy por forma de pago'),
    (d.formas || []).length ? d.formas.map((f) => h('div', { class: 'neg-row' }, h('span', null, nombres[f.f] || f.f), h('b', null, P(f.m)))) : h('div', { class: 'neg-sub' }, 'Sin ventas todavía')));
  // cajas abiertas
  add(main, h('div', { class: 'neg-c' }, h('h3', null, '🗃 Cajas abiertas'),
    (d.cajas || []).length ? d.cajas.map((c) => h('div', { class: 'neg-row' }, h('span', null, 'Caja ' + c.n + (c.usuario ? ' · ' + c.usuario : '') + ' · ' + c.tickets + ' venta(s)'), h('b', null, P(c.total))))
      : h('div', { class: 'neg-sub' }, 'No hay ninguna caja abierta')));
  // ganancia y lo que corresponde retirar
  const g = d.gan || {};
  add(main, h('div', { class: 'neg-c' }, h('h3', null, '📈 Ganancia de hoy'),
    h('div', { class: 'neg-row' }, h('span', null, 'Ganancia (vendido − costo)'), h('b', null, P(g.ganancia))),
    num(g.gasto) ? h('div', { class: 'neg-row' }, h('span', null, 'Gastos fijos del día'), h('b', null, '− ' + P(g.gasto))) : null,
    num(g.pct) ? h('div', { class: 'neg-row' }, h('span', null, 'Queda en el negocio'), h('b', null, g.pct + '%')) : null,
    h('div', { class: 'neg-vos' }, h('div', { class: 'neg-sub' }, num(g.vos) >= 0 ? 'Te corresponde retirar' : 'Hoy todavía no cubre los gastos'), h('div', { class: 'neg-big' }, P(g.vos)))));
  add(main, h('button', { class: 'btn', style: 'width:100%;margin-bottom:16px', onclick: () => Pant.ir('sinMov') }, '😴 Productos sin movimiento (' + (d.sinmov || []).length + ')'));
};

Vistas.sinMov = function (main) {
  titulo('Sin movimiento');
  if (!NegCel.pro()) { add(main, h('div', { class: 'card' }, '🔒 Es de la versión Pro.')); return; }
  if (!NegCel.estado(main)) return;
  const xs = NegCel.datos.sinmov || [];
  const plata = xs.reduce((s, x) => s + num(x.v), 0);
  add(main, h('div', { class: 'neg-c' }, h('div', { class: 'neg-sub' }, 'No se vendieron en 30 días o más (con stock). Para ponerlos en oferta o no volver a comprarlos.'),
    h('div', { class: 'neg-row' }, h('span', null, xs.length + ' producto(s) · plata parada'), h('b', null, NegCel.plata(plata)))));
  if (!xs.length) { add(main, h('div', { class: 'card' }, '¡Bien! No hay productos parados.')); return; }
  add(main, h('div', { class: 'neg-c' }, xs.map((x) => h('div', { class: 'neg-row' },
    h('span', null, h('b', null, x.d), h('br'), h('small', { class: 'neg-sub' }, (x.m ? x.m + ' · ' : '') + 'hay ' + (x.kg ? fmtN(x.s, 3) + ' kg' : qty(x.s)) + ' · ' + (x.f ? 'última venta hace ' + x.dias + ' días' : 'nunca se vendió'))),
    h('b', null, NegCel.plata(x.v))))));
};

/* ---------- en el menú de arriba ---------- */
const _menuAbrirNeg = MenuTop.abrir.bind(MenuTop);
MenuTop.abrir = function () {
  _menuAbrirNeg();
  try {
    const m = document.querySelector('.menu-desp'); if (!m) return;
    const pro = NegCel.pro();
    const b = h('button', { type: 'button', style: 'font-weight:700', onclick: () => { this.cerrar(); NegCel.entrar(); } }, (pro ? '📊 ' : '🔒 ') + '¿Cómo va el negocio?');
    const qs = m.querySelectorAll('.quien');
    const ult = qs[qs.length - 1];
    if (ult) ult.after(b); else m.prepend(b);
  } catch (e) { console.error(e); }
};
