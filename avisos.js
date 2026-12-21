/* 🔔 Avisos del dueño (versión Pro): ventas anuladas, stock corregido a mano y cierres de caja que manda la compu.
   - La campanita está arriba, al lado del nombre de la app. Titila con el número cuando llegan avisos nuevos.
   - La clave se pone UNA sola vez: ese celular queda como "celu del dueño" y desde ahí entra directo.
     Los celulares que no pusieron la clave no reciben avisos (la campanita no titila).
   - Se guardan como mucho 50 y duran 72 horas; después se borran solos. */
'use strict';

const AvisosCel = {
  TIPOS: [['anulacion', '❌ Ventas anuladas'], ['stock', '✏️ Stock corregido a mano'], ['cierre', '🔒 Cierres de caja']],
  MAX: 50, HORAS: 72,
  pro() { return typeof FaltCel !== 'undefined' ? FaltCel.pro() : ((S.meta || {}).lic || {}).nivel === 'pro'; },
  k(x) { return 'fp_av_' + x + '_' + S.uid; },
  dueno() { return localStorage.getItem(this.k('dueno')) === '1'; },
  setDueno(on) { if (on) localStorage.setItem(this.k('dueno'), '1'); else localStorage.removeItem(this.k('dueno')); },
  vigente(a) { const t = new Date(String(a.fecha || '').replace(' ', 'T')).getTime(); return !t || Date.now() - t < this.HORAS * 3600000; },
  lista() { let l = []; try { l = JSON.parse(localStorage.getItem(this.k('lista'))) || []; } catch (_) {} return l.filter((a) => this.vigente(a)).slice(0, this.MAX); },
  guardar(l) { localStorage.setItem(this.k('lista'), JSON.stringify(l.filter((a) => this.vigente(a)).slice(0, this.MAX))); },
  cfg() { const c = (S.meta || {}).avisos_cfg || {}; return { anulacion: c.anulacion !== 0, stock: c.stock !== 0, cierre: c.cierre !== 0 }; },
  activo(t) { return this.cfg()[t] !== false; },
  visibles() { return this.lista().filter((a) => !a.del && this.activo(a.tipo)); },
  vistos() { return num(localStorage.getItem(this.k('visto'))); },
  nuevos() { const v = this.vistos(); return this.visibles().filter((a) => num(a.srv) > v).length; },
  async traer() {
    if (!this.pro() || !this.dueno() || !Nube.user || this._trayendo) return;
    this._trayendo = true;
    try {
      const desde = num(localStorage.getItem(this.k('srv')));
      const rows = await Nube.bajar('avisos', desde);
      if (rows.length) {
        const l = this.lista(); const ids = new Set(l.map((a) => a.id));
        for (const r of rows) if (!ids.has(r.id) && this.vigente(r)) l.push(r);
        l.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
        this.guardar(l);
        localStorage.setItem(this.k('srv'), String(Math.max(desde, ...rows.map((r) => num(r.srv)))));
        if (Pant.actual && Pant.actual.nombre === 'avisos') Pant.redibujar();
      }
    } catch (e) { console.error('avisos', e); }
    this._trayendo = false;
    this.campana();
  },
  /* ---------- la campanita de arriba ---------- */
  campana() {
    const top = document.getElementById('top'); if (!top) return;
    let b = document.getElementById('avCampana');
    const menu = document.getElementById('menuBtn');
    const ver = !(menu && menu.hidden) && !!Nube.user;
    if (!b) {
      b = h('button', { id: 'avCampana', type: 'button', 'aria-label': 'Avisos', onclick: () => this.entrar() }, h('span', { class: 'av-ic' }, '🔔'), h('span', { class: 'av-n' }));
      const t = document.getElementById('titulo');
      if (t) t.after(b); else top.append(b);
    }
    b.hidden = !ver;
    const pro = this.pro(), n = pro && this.dueno() ? this.nuevos() : 0;
    b.querySelector('.av-ic').textContent = pro ? '🔔' : '🔒';
    b.querySelector('.av-n').textContent = n ? String(n) : '';
    b.classList.toggle('titila', n > 0);
  },
  async entrar() {
    if (!this.pro()) { if (typeof FaltCel !== 'undefined') FaltCel.cartel('Avisos'); return; }
    if (!this.dueno()) {
      if (!(await Stock.verificar('recibir los avisos en este celular'))) return;
      this.setDueno(true);
      localStorage.setItem(this.k('srv'), '0');
      toast('Listo: este es el celu del dueño. Desde ahora recibe los avisos');
    }
    Pant.ir('avisos');
    this.traer();
  },
  cambiarCfg(t, on) {
    const c = Object.assign({}, (S.meta || {}).avisos_cfg || {}, { [t]: on ? 1 : 0 });
    S.meta = Object.assign({}, S.meta, { avisos_cfg: c });
    try { localStorage.setItem(S.k('meta'), JSON.stringify(S.meta)); } catch (_) {}
    Nube.guardarMeta({ avisos_cfg: c }).catch((e) => console.error(e));
    Pant.redibujar(); this.campana();
  }
};

document.head.append(h('style', null, `
#avCampana { position: relative; background: transparent; border: 0; font-size: 20px; padding: 2px 8px; margin-left: 4px; line-height: 1; color: inherit; }
#avCampana .av-n:empty { display: none; }
#avCampana .av-n { position: absolute; top: -4px; right: -2px; min-width: 18px; height: 18px; padding: 0 4px; border-radius: 9px; background: #ef4444; color: #fff; font-size: 12px; font-weight: 800; line-height: 18px; text-align: center; }
#avCampana.titila .av-ic { display: inline-block; animation: avTit 1s ease-in-out infinite; }
@keyframes avTit { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .25; transform: scale(1.15); } }
.av-cfg { background: #fff; border-radius: 10px; padding: 6px 10px; margin: 0 0 8px; font-size: 14px; }
.av-cfg summary { font-weight: 700; color: #475569; }
.av-cfg label { display: flex; align-items: center; gap: 8px; padding: 5px 0; }
.av-cfg input { width: 18px; height: 18px; }
.av { background: #fff; border-radius: 10px; padding: 6px 10px; margin: 0 0 5px; border-left: 4px solid #94a3b8; font-size: 13px; }
.av.anulacion { border-left-color: #ef4444; } .av.stock { border-left-color: #f59e0b; } .av.cierre { border-left-color: #2563eb; }
.av.nuevo { background: #fffbeb; }
.av .av-1 { display: flex; justify-content: space-between; gap: 6px; }
.av .av-1 b { font-size: 14px; }
.av .av-1 small { color: #94a3b8; white-space: nowrap; }
.av .av-t { color: #475569; }
.av .av-p { color: #334155; }
.av .av-mas { color: #2563eb; font-weight: 700; }
.av-pie { text-align: center; font-size: 12px; color: #94a3b8; margin: 8px 0 14px; }
.av-pie a { color: #64748b; }
`));

Vistas.avisos = function (main) {
  titulo('Avisos');
  if (!AvisosCel.pro()) { add(main, h('div', { class: 'card' }, '🔒 Es de la versión Pro.')); return; }
  const c = AvisosCel.cfg();
  add(main, h('details', { class: 'av-cfg' }, h('summary', null, '⚙️ Qué avisos recibir'),
    AvisosCel.TIPOS.map(([t, txt]) => h('label', null, h('input', { type: 'checkbox', checked: c[t] ? true : null, onchange: (e) => AvisosCel.cambiarCfg(t, e.target.checked) }), txt))));
  const v = AvisosCel.vistos();
  const xs = AvisosCel.visibles();
  if (!xs.length) add(main, h('div', { class: 'card' }, 'No hay avisos de las últimas 72 horas.'));
  for (const a of xs) {
    const ps = a.productos || [];
    const det = h('div', { class: 'av-p' });
    const poner = (todos) => {
      det.innerHTML = '';
      const ver = todos ? ps : ps.slice(0, 2);
      if (ver.length) det.append(ver.join(' · '));
      if (!todos && ps.length > 2) det.append(' ', h('span', { class: 'av-mas', onclick: () => poner(true) }, '+' + (ps.length - 2) + ' más'));
    };
    poner(false);
    add(main, h('div', { class: 'av ' + a.tipo + (num(a.srv) > v ? ' nuevo' : '') },
      h('div', { class: 'av-1' }, h('b', null, a.titulo || ''), h('small', null, String(a.fecha || '').slice(11, 16) + ' ' + fmtDate(String(a.fecha || '')).slice(0, 5))),
      h('div', { class: 'av-t' }, (a.texto || '') + (a.quien ? ' · ' + a.quien : '')), ps.length ? det : null));
  }
  add(main, h('div', { class: 'av-pie' }, 'Se guardan los últimos 50 avisos de las últimas 72 horas. ',
    h('br'), h('a', { href: '#', onclick: async (e) => { e.preventDefault(); if (await preguntar('¿Dejar de recibir los avisos en este celular?', 'Sí, dejar de recibir', 'No')) { AvisosCel.setDueno(false); AvisosCel.campana(); Pant.atras(); } } }, 'Dejar de recibir avisos en este celu')));
  // al verlos, dejan de ser nuevos
  const max = Math.max(v, ...AvisosCel.lista().map((a) => num(a.srv)));
  localStorage.setItem(AvisosCel.k('visto'), String(max));
  AvisosCel.campana();
};

setInterval(() => AvisosCel.traer(), 60 * 1000);
setInterval(() => AvisosCel.campana(), 3000);
setTimeout(() => { AvisosCel.traer(); AvisosCel.campana(); }, 5000);
