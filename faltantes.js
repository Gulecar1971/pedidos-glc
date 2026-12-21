/* Faltantes en el celular (versión Pro) y nivel de la licencia en el menú.
   - El botón de stock del inicio titila y muestra un numerito con la cantidad de faltantes (como WhatsApp).
   - Al tocarlo se abre la lista (sin clave): para pedir (de lo más urgente a lo menos), por vencer y ya encargados.
     Contar o corregir stock sigue pidiendo la clave, como siempre.
   - Un producto falta cuando llega al stock mínimo; si no tiene mínimo, cuando baja de la mitad del ideal. Por peso: en kilos.
   - Renglones chicos. Se tocan los productos para elegirlos y abajo aparece "✔ Ya los encargué" (así no se saca nada sin querer).
   - "💬 Enviar pedido" manda por WhatsApp los elegidos (o todos, si no elegiste ninguno).
   - Tocando "pedir …" se cambia la cantidad y si va por Unidad, Pack, Caja o Bulto (los de peso, en kilos).
   - La unidad (Unidad/Pack/Caja/Bulto) que se cambia en el celu viaja a la compu (uni_pide) y la que se cambia en la compu llega al celu.
   - "🖨 Imprimir en el local" manda la lista a la térmica de la compu del kiosco: un ticket por rubro, eligiendo cuáles.
     La compu lo imprime cuando está libre (sin venta a medio cargar ni ventanas abiertas). Viaja en la ficha de un producto (imp_pide).
   - El encargo viaja en la ficha del producto (enc_pide) y lo aplica la compu del kiosco.
   - En el menú ☰ aparece "⭐ Versión Pro" o "Versión básica" (lo que dice la compu del kiosco).
   - Solo funciona si la compu ya tiene esta versión. Nada de lo que ya existía cambia. */
'use strict';

const FaltCel = {
  WSP: '5491150636412',
  pro() { return !!(S.meta && S.meta.lic && S.meta.lic.nivel === 'pro'); },
  compuNueva() { return num(S.meta && S.meta.pro_v) >= 2; },
  activo() { return this.pro() && this.compuNueva(); },

  /* ---------- encargos hechos en este celular que la compu todavía no aplicó ---------- */
  pend() { try { return JSON.parse(localStorage.getItem('fp_enc_pend_' + S.uid)) || {}; } catch (_) { return {}; } },
  guardarPend(p) { localStorage.setItem('fp_enc_pend_' + S.uid, JSON.stringify(p)); },
  /** ¿Está encargado? (lo que dice la compu, o lo que se marcó acá y todavía no llegó a la compu) */
  encargado(a) {
    const p = this.pend()[a.id];
    if (p && Date.now() - num(p.ts) < 2 * 86400000) {
      if (p.accion === 'encargar') return true;
      if (p.accion === 'quitar') return false;
    }
    return num(a.enc_cant) > 0;
  },
  limpiarPend() {
    const p = this.pend(); let cambio = false;
    for (const [id, x] of Object.entries(p)) {
      const a = S.arts[id];
      const listo = !a || Date.now() - num(x.ts) > 2 * 86400000 || (x.ok && (x.accion === 'encargar' ? num(a.enc_cant) > 0 && String(a.enc_fecha || '') >= String(x.fecha || '').slice(0, 10) : num(a.enc_cant) <= 0));
      if (listo) { delete p[id]; cambio = true; }
    }
    if (cambio) this.guardarPend(p);
  },
  mandar(id) {
    const p = this.pend(); const x = p[id]; if (!x || x.ok) return;
    Nube.subir('articulos', [{ id, enc_pide: { id: x.pid, accion: x.accion, cant: x.cant, unidad: x.unidad || '', quien: x.quien, fecha: x.fecha } }])
      .then(() => { const q = this.pend(); if (q[id] && q[id].pid === x.pid) { q[id].ok = 1; this.guardarPend(q); } })
      .catch((e) => console.error(e));
  },
  reintentar() { try { if (!Nube.user) return; for (const id of Object.keys(this.pend())) this.mandar(id); } catch (_) {} },
  marcar(a, accion, cant, unidad) {
    const p = this.pend();
    p[a.id] = { pid: uuid(), accion, cant: num(cant), unidad: unidad || '', quien: Vend.nombre(), fecha: isoNow(), ts: Date.now() };
    this.guardarPend(p);
    this.mandar(a.id);
  },

  /* ---------- cálculos (los mismos que en la compu) ---------- */
  obj(a) { return num(a.stock_ideal) > 0 ? num(a.stock_ideal) : num(a.stock_min) * 2; },
  esFaltante(a) {
    const st = num(a.stock), min = num(a.stock_min), ideal = num(a.stock_ideal);
    if (min > 0) return st <= min;
    if (ideal > 0) return st < ideal / 2;
    return false;
  },
  pedir(a) {
    const f = this.obj(a) - num(a.stock);
    const r = porKg(a) ? Math.ceil(round2(f) * 10 - 1e-9) / 10 : Math.ceil(f - 1e-9);
    return Math.max(porKg(a) ? 0.1 : 1, r);
  },
  urgencia(a) { const o = this.obj(a) || 1; return num(a.stock) <= 0 ? -1000 + num(a.stock) / o : num(a.stock) / o; },
  cant(a, n) { return porKg(a) ? fmtN(n, 3) + ' kg' : qty(n); },

  /* ---------- cómo se pide: Unidad, Pack, Caja o Bulto (los de peso, en kilos) ----------
     La compu manda lo que se eligió allá (ped_unidad); lo que se cambia en este celular queda guardado acá. */
  UNIDADES: [['un', 'Unidad'], ['pack', 'Pack'], ['caja', 'Caja'], ['bulto', 'Bulto'], ['tira', 'Tira']],
  ov() { try { return JSON.parse(localStorage.getItem('fp_ped_' + S.uid)) || {}; } catch (_) { return {}; } },
  guardarOv(o) { localStorage.setItem('fp_ped_' + S.uid, JSON.stringify(o)); },
  unidad(a, u) { return porKg(a) ? 'kg' : (u || (this.ov()[a.id] || {}).u || a.ped_unidad || 'un'); },
  cantPed(a) { const o = this.ov()[a.id]; return o && o.n != null && o.n > 0 ? o.n : this.pedir(a); },
  cantTxt(a, n, u) {
    u = this.unidad(a, u);
    if (u === 'kg') return fmtN(n, 1) + ' kg';
    if (u === 'un') return qty(n) + ' u';
    const nom = { pack: ['pack', 'packs'], caja: ['caja', 'cajas'], bulto: ['bulto', 'bultos'], tira: ['tira', 'tiras'] }[u] || [u, u];
    return qty(n) + ' ' + (num(n) === 1 ? nom[0] : nom[1]);
  },
  async editar(a) {
    let u = this.unidad(a);
    const i = h('input', { type: 'text', inputmode: 'decimal', value: String(this.cantPed(a)).replace('.', ','), class: 'cant-in' });
    const bs = porKg(a) ? null : h('div', { class: 'falt-unis' }, this.UNIDADES.map(([k, t]) => h('button', { type: 'button', class: 'falt-uni' + (k === u ? ' on' : ''),
      onclick: (e) => { u = k; e.target.parentNode.querySelectorAll('.falt-uni').forEach((x) => x.classList.remove('on')); e.target.classList.add('on'); } }, t)));
    const r = await dialogo(a.descripcion, h('div', null, h('div', { class: 'muted' }, porKg(a) ? '¿Cuántos kilos pedís?' : '¿Cuánto pedís y cómo?'), i, bs),
      [['Cancelar', null, ''], ['Aceptar', () => ({ n: num(i.value), u }), 'ok']]);
    if (!r || !(r.n > 0)) return;
    const o = this.ov(); const antes = o[a.id] || {};
    o[a.id] = { n: r.n, u: porKg(a) || r.u === (a.ped_unidad || 'un') ? '' : r.u };
    if (!porKg(a) && r.u !== (a.ped_unidad || 'un')) Object.assign(o[a.id], { pid: antes.u === r.u && antes.pid ? antes.pid : uuid(), ok: antes.u === r.u ? antes.ok : 0, ts: Date.now() });
    this.guardarOv(o);
    this.mandarUni(a.id);
    Pant.redibujar();
  },
  lista(rubro) {
    this.limpiarPend();
    const arts = artsVivos().filter((a) => !rubro || (rubro === '__sin' ? !String(a.rubro || '').trim() : String(a.rubro || '').trim() === rubro));
    const falt = arts.filter((a) => this.esFaltante(a) && !this.encargado(a)).sort((a, b) => this.urgencia(a) - this.urgencia(b));
    const enc = arts.filter((a) => this.encargado(a)).sort((a, b) => String(a.descripcion).localeCompare(String(b.descripcion)));
    const dias = num(S.meta && S.meta.dias_vto) || 30;
    const lim = addDays(today(), dias);
    const vtos = arts.filter((a) => a.vto && String(a.vto).slice(0, 10) <= lim && num(a.stock) > 0).sort((a, b) => (a.vto < b.vto ? -1 : 1));
    return { falt, enc, vtos, dias };
  },

  cartel(funcion) {
    dialogo('🔒 Función de la versión Pro', h('div', null,
      h('p', null, h('b', null, '«' + funcion + '»'), ' es de la versión Pro.'),
      h('p', null, 'Para pasarte, comunicate al WhatsApp ', h('b', null, '+54 9 11 5063-6412'), '.'),
      h('p', { class: 'muted' }, 'Pasarte es fácil: no se instala nada y no se pierde ningún dato.')),
    [['Cerrar', false, ''], ['💬 WhatsApp', true, 'ok']]).then((si) => { if (si) wa(this.WSP, 'Hola Gustavo, quiero pasarme a la versión Pro del Sistema Facturador GLC.'); });
  }
};

/* ---------- estilos del numerito y del titileo ---------- */
document.head.append(h('style', null, `
.tile.k-stk { position: relative; }
.falt-num { position: absolute; top: 6px; right: 8px; min-width: 26px; height: 26px; padding: 0 7px; border-radius: 13px; background: #e11d48; color: #fff;
  font-size: 15px; font-weight: 800; display: flex; align-items: center; justify-content: center; box-shadow: 0 1px 3px rgba(0,0,0,.3); line-height: 1; }
@keyframes falt-titila { 0%, 100% { filter: none; transform: scale(1); } 50% { filter: brightness(1.25) saturate(1.3); transform: scale(1.04); } }
.tile.falt-titila { animation: falt-titila 1.2s ease-in-out infinite; }
.falt-sin { color: #be123c; font-weight: 700; }
.falt-bar { display: flex; gap: 8px; margin-bottom: 6px; }
.falt-b { flex: 1; border: 0; border-radius: 10px; padding: 10px 8px; font-size: 15px; font-weight: 700; background: #e2e8f0; color: #0f172a; }
.falt-b.wa { background: #16a34a; color: #fff; }
.falt-b.ok { background: #2563eb; color: #fff; flex: 4; }
.falt-g { font-weight: 700; color: #1e3a8a; margin: 10px 2px 4px; font-size: 14px; text-transform: uppercase; }
.falt-g small { text-transform: none; color: #64748b; font-weight: 400; }
.falt-row { display: flex; align-items: center; gap: 8px; background: #fff; color: #0f172a; padding: 6px 10px; border-bottom: 1px solid #e2e8f0; min-height: 44px; }
.falt-row.on { background: #dbeafe; }
.falt-ck { font-size: 20px; color: #2563eb; width: 22px; flex: none; }
.falt-d { flex: 1; min-width: 0; }
.falt-n { font-size: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.falt-i { font-size: 12px; color: #64748b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.falt-p { flex: none; font-size: 13px; color: #334155; text-align: right; }
.falt-p b { font-size: 16px; color: #0f172a; }
.falt-p.edit { padding: 6px 4px 6px 10px; border-left: 1px dashed #cbd5e1; }
.falt-unis { display: flex; gap: 6px; margin-top: 10px; flex-wrap: wrap; }
.falt-uni { flex: 1; border: 2px solid #cbd5e1; background: #fff; color: #0f172a; border-radius: 10px; padding: 10px 4px; font-size: 15px; font-weight: 700; }
.falt-uni.on { border-color: #2563eb; background: #dbeafe; color: #1e3a8a; }
.falt-pie { position: fixed; left: 0; right: 0; bottom: 0; display: flex; gap: 8px; padding: 10px; background: #fff; box-shadow: 0 -2px 8px rgba(0,0,0,.15); z-index: 50; }
`));

/* ---------- inicio: el botón de stock titila con el numerito ---------- */
const _inicioFalt = Vistas.inicio;
Vistas.inicio = function (main, arg) {
  _inicioFalt.call(this, main, arg);
  try {
    if (!FaltCel.activo()) return;
    const btn = main.querySelector('.tile.k-stk'); if (!btn) return;
    const n = FaltCel.lista().falt.length;
    if (!n) return;
    btn.classList.add('falt-titila');
    btn.append(h('span', { class: 'falt-num' }, n > 99 ? '99+' : String(n)));
    btn.addEventListener('click', (e) => { e.stopImmediatePropagation(); e.preventDefault(); Pant.ir('faltantes'); }, true);
  } catch (e) { console.error('faltantes', e); }
};

/* ---------- la lista (renglones chicos: se ven 10 o más productos) ----------
   Se toca un producto para elegirlo (☑) y abajo aparece el botón para marcarlos encargados: así no se saca nada sin querer. */
FaltCel.elegidos = new Set();
FaltCel.elegidosEnc = new Set();
FaltCel.texto = function (arts) {
  const m = S.meta || {};
  return 'Hola! Pedido' + (m.empresa_nombre ? ' de ' + m.empresa_nombre : '') + ':\n' + arts.map((a) => '• ' + this.cantTxt(a, this.cantPed(a)) + ' x ' + a.descripcion + (a.marca ? ' (' + a.marca + ')' : '')).join('\n') + '\nGracias!';
};
Vistas.faltantes = function (main) {
  titulo('Faltantes');
  if (!FaltCel.activo()) {
    add(main, h('div', { class: 'card' }, h('b', null, '🔒 Lista de faltantes'), h('p', { class: 'muted' }, 'Es de la versión Pro.')),
      h('button', { class: 'btn', onclick: () => FaltCel.cartel('Lista de faltantes') }, '¿Cómo me paso a Pro?'));
    return;
  }
  const L = FaltCel.lista(FaltCel.rubro || '');
  const vivosIds = new Set(L.falt.map((a) => a.id)), encIds = new Set(L.enc.map((a) => a.id));
  for (const id of [...FaltCel.elegidos]) if (!vivosIds.has(id)) FaltCel.elegidos.delete(id);
  for (const id of [...FaltCel.elegidosEnc]) if (!encIds.has(id)) FaltCel.elegidosEnc.delete(id);
  const E = FaltCel.elegidos, EE = FaltCel.elegidosEnc;
  const fila = (a, info, der, set) => {
    const on = set && set.has(a.id);
    return h('div', { class: 'falt-row' + (on ? ' on' : ''), onclick: set ? () => { if (set.has(a.id)) set.delete(a.id); else set.add(a.id); Pant.redibujar(); } : null },
      set ? h('span', { class: 'falt-ck' }, on ? '☑' : '☐') : null,
      h('div', { class: 'falt-d' }, h('div', { class: 'falt-n' }, a.descripcion), h('div', { class: 'falt-i' }, info)),
      h('div', { class: 'falt-p' + (set === E ? ' edit' : ''), onclick: set === E ? (e) => { e.stopPropagation(); FaltCel.editar(a); } : null }, der));
  };
  const elegidosArts = () => L.falt.filter((a) => E.has(a.id));
  add(main,
    h('div', { class: 'falt-bar' },
      h('button', { class: 'falt-b wa', onclick: () => {
        const arts = E.size ? elegidosArts() : L.falt;
        if (!arts.length) { toast('No hay nada para pedir', 'err'); return; }
        FaltCel.enviarImagen(arts);
      } }, '💬 Enviar pedido'),
      h('button', { class: 'falt-b', onclick: () => Stock.entrar() }, '🔢 Contar stock')),
    FaltCel.selRubro(),
    h('div', { class: 'falt-g' }, `🛒 Para pedir (${L.falt.length})`, L.falt.length ? h('small', null, E.size ? ` · ${E.size} elegido(s)` : ' · tocá para elegir') : null),
    L.falt.length ? null : h('div', { class: 'vacio' }, '🎉 No falta nada'),
    L.falt.map((a) => fila(a,
      [num(a.stock) <= 0 ? h('span', { class: 'falt-sin' }, '🔴 sin stock') : '🟠 bajo', ' · hay ', FaltCel.cant(a, a.stock), ' · ideal ', FaltCel.cant(a, FaltCel.obj(a))],
      ['pedir ', h('b', null, FaltCel.cantTxt(a, FaltCel.cantPed(a))), ' ✎'], E)),
    L.vtos.length ? h('div', { class: 'falt-g' }, `⏰ Por vencer (${L.vtos.length})`) : null,
    L.vtos.map((a) => fila(a, [String(a.vto).slice(0, 10) < today() ? h('span', { class: 'falt-sin' }, 'VENCIDO ') : 'vence ', fmtDate(a.vto)], ['hay ', h('b', null, FaltCel.cant(a, a.stock))], null)),
    L.enc.length ? h('div', { class: 'falt-g' }, `📦 Ya encargados (${L.enc.length})`, h('small', null, EE.size ? ` · ${EE.size} elegido(s)` : ' · tocá para elegir')) : null,
    L.enc.map((a) => fila(a, [a.enc_quien ? a.enc_quien : 'encargado'], [(() => { const p = FaltCel.pend()[a.id]; const n = num(a.enc_cant) > 0 ? num(a.enc_cant) : num(p && p.cant); return n > 0 ? h('b', null, FaltCel.cantTxt(a, n, a.enc_unidad || (p || {}).unidad)) : ''; })()], EE)),
    E.size || EE.size ? h('div', { style: 'height:70px' }) : null,
    E.size ? h('div', { class: 'falt-pie' },
      h('button', { class: 'falt-b ok', onclick: async () => {
        const arts = elegidosArts();
        if (!(await preguntar(`¿Marcar ${arts.length} producto(s) como encargados? Salen de la lista hasta que llegue la mercadería.`, 'Sí, ya los encargué', 'Volver'))) return;
        const o = FaltCel.ov();
        for (const a of arts) { FaltCel.marcar(a, 'encargar', FaltCel.cantPed(a), FaltCel.unidad(a)); if (o[a.id]) delete o[a.id].n; }
        FaltCel.guardarOv(o);
        E.clear(); toast('Marcados como encargados ✔'); Pant.redibujar();
      } }, `✔ Ya los encargué (${E.size})`),
      h('button', { class: 'falt-b', onclick: () => { E.clear(); Pant.redibujar(); } }, '✖')) : null,
    !E.size && EE.size ? h('div', { class: 'falt-pie' },
      h('button', { class: 'falt-b', onclick: async () => {
        const arts = L.enc.filter((a) => EE.has(a.id));
        if (!(await preguntar(`¿Sacar ${arts.length} producto(s) de los encargados?`, 'Sacar', 'Volver'))) return;
        for (const a of arts) FaltCel.marcar(a, 'quitar', 0);
        EE.clear(); Pant.redibujar();
      } }, `↩ Sacar de encargados (${EE.size})`),
      h('button', { class: 'falt-b', onclick: () => { EE.clear(); Pant.redibujar(); } }, '✖')) : null);
};

/* ---------- menú ☰: nivel de la licencia ---------- */
const _menuAbrirFalt = MenuTop.abrir.bind(MenuTop);
MenuTop.abrir = function () {
  _menuAbrirFalt();
  try {
    const m = document.querySelector('.menu-desp'); if (!m || !S.meta || !S.meta.lic) return;
    const q = m.querySelector('.quien');
    const pro = FaltCel.pro();
    const linea = h('div', { class: 'quien', style: pro ? 'color:#b45309;font-weight:700' : '', onclick: pro ? null : () => { this.cerrar(); FaltCel.cartel('Versión Pro'); } },
      pro ? '⭐ Versión Pro' : 'Versión básica · tocá para ver la Pro');
    if (q) q.after(linea); else m.prepend(linea);
  } catch (e) { console.error(e); }
};

setInterval(() => FaltCel.reintentar(), 60 * 1000);

/* ---------- 🖨 Imprimir la lista en la térmica de la compu (un ticket por rubro) ---------- */
FaltCel.compuImprime = function () { return num(S.meta && S.meta.pro_v) >= 3; };
FaltCel.imprimir = async function (arts) {
  if (!arts.length) { toast('No hay nada para imprimir', 'err'); return; }
  if (!this.compuImprime()) { toast('Primero actualizá el programa de la compu del kiosco', 'err'); return; }
  const rub = (a) => String(a.rubro || '').trim() || 'Sin rubro';
  const grupos = new Map();
  for (const a of arts) { const r = rub(a); if (!grupos.has(r)) grupos.set(r, []); grupos.get(r).push(a); }
  const nombres = [...grupos.keys()].sort((x, y) => (x === 'Sin rubro') - (y === 'Sin rubro') || x.localeCompare(y));
  const elegidos = new Set(nombres);
  const cks = nombres.map((r) => h('label', { class: 'imp-rub' },
    h('input', { type: 'checkbox', checked: true, onchange: (e) => { if (e.target.checked) elegidos.add(r); else elegidos.delete(r); } }),
    h('span', null, r), h('small', null, String(grupos.get(r).length))));
  const todos = h('button', { type: 'button', class: 'falt-b', style: 'margin-top:8px;width:100%', onclick: () => {
    const marcar = elegidos.size < nombres.length;
    cks.forEach((l, i) => { const c = l.querySelector('input'); c.checked = marcar; if (marcar) elegidos.add(nombres[i]); else elegidos.delete(nombres[i]); });
  } }, 'Marcar / desmarcar todos');
  // si el negocio tiene varias cajas, se elige en qué térmica sale
  const nCajas = Math.min(4, Math.max(1, Math.round(num(S.meta && S.meta.cajas)) || 1));
  let caja = 1;
  const cajaSel = nCajas > 1 ? h('div', null, h('div', { class: 'muted', style: 'margin-top:10px' }, '¿En qué caja sale?'),
    h('div', { class: 'falt-unis' }, Array.from({ length: nCajas }, (_, i) => h('button', { type: 'button', class: 'falt-uni' + (i === 0 ? ' on' : ''),
      onclick: (e) => { caja = i + 1; e.target.parentNode.querySelectorAll('.falt-uni').forEach((x) => x.classList.remove('on')); e.target.classList.add('on'); } }, 'Caja ' + (i + 1))))) : null;
  const ok = await dialogo('🖨 Imprimir en el local', h('div', null,
    h('div', { class: 'muted' }, 'Sale un ticket por rubro en la térmica de la compu del kiosco. Elegí cuáles:'),
    h('div', { class: 'imp-rubs' }, cks), todos, cajaSel),
    [['Cancelar', null, ''], ['Imprimir', () => true, 'ok']]);
  if (!ok) return;
  if (!elegidos.size) { toast('No elegiste ningún rubro', 'err'); return; }
  const pedido = {
    id: uuid(), fecha: isoNow(), quien: Vend.nombre(), caja,
    grupos: nombres.filter((r) => elegidos.has(r)).map((r) => ({ rubro: r, items: grupos.get(r).map((a) => ({ d: a.descripcion + (a.marca ? ' (' + a.marca + ')' : ''), c: this.cantTxt(a, this.cantPed(a)) })) }))
  };
  try {
    await Nube.subir('articulos', [{ id: arts[0].id, imp_pide: pedido }]);
    const pe = this.impPend(); pe.push({ id: pedido.id, art: arts[0].id, ts: Date.now(), n: pedido.grupos.length, caja }); this.guardarImpPend(pe);
    toast(`🖨 Enviado: ${pedido.grupos.length} ticket(s). Sale apenas la compu esté libre`);
    Pant.redibujar();
  } catch (e) { console.error(e); toast('No se pudo enviar. Fijate la conexión y probá de nuevo', 'err'); }
};
document.head.append(h('style', null, `
.imp-rubs { margin-top: 8px; max-height: 50vh; overflow: auto; }
.imp-rub { display: flex; align-items: center; gap: 10px; padding: 9px 4px; border-bottom: 1px solid #e2e8f0; font-size: 16px; }
.imp-rub input { width: 22px; height: 22px; }
.imp-rub span { flex: 1; }
.imp-rub small { color: #64748b; }
`));
const _vistaFaltImp = Vistas.faltantes;
Vistas.faltantes = function (main, arg) {
  _vistaFaltImp.call(this, main, arg);
  try {
    if (!FaltCel.activo()) return;
    const bar = main.querySelector('.falt-bar'); if (!bar) return;
    const b = h('button', { class: 'falt-b', onclick: () => {
      const L = FaltCel.lista(FaltCel.rubro || ''), E = FaltCel.elegidos;
      FaltCel.imprimir(E.size ? L.falt.filter((a) => E.has(a.id)) : L.falt);
    } }, '🖨 Imprimir en el local');
    const ultimo = bar.lastElementChild;
    if (ultimo) bar.insertBefore(b, ultimo); else bar.append(b);
    // cómo va lo último que se mandó a imprimir
    const pe = FaltCel.impPend(), hecho = FaltCel.impHecho();
    const est = pe.length ? h('div', { class: 'imp-est' }, `🖨 Esperando que la compu lo imprima (${pe.length})…`)
      : hecho && Date.now() - hecho.ts < 60 * 60000 ? h('div', { class: 'imp-est ok' }, '🖨 Impreso ✓ ' + new Date(hecho.ts).toTimeString().slice(0, 5)) : null;
    if (est) bar.after(est);
  } catch (e) { console.error('faltantes imprimir', e); }
};

/* ---------- la unidad elegida en el celu pasa a la compu (y la de la compu, al celu) ----------
   Mientras la compu no la toma, manda la del celu; cuando la compu ya la tiene, se usa la de la compu,
   así un cambio hecho después en la compu también se ve acá. */
FaltCel.compuUnidad = function () { return num(S.meta && S.meta.pro_v) >= 4; };
FaltCel.mandarUni = function (id) {
  if (!this.compuUnidad() || !Nube.user) return;
  const o = this.ov()[id]; if (!o || !o.u || o.ok) return;
  if (!o.pid) { const t = this.ov(); t[id].pid = uuid(); t[id].ts = Date.now(); this.guardarOv(t); }
  const x = this.ov()[id];
  Nube.subir('articulos', [{ id, uni_pide: { id: x.pid, unidad: x.u, fecha: isoNow() } }])
    .then(() => { const t = this.ov(); if (t[id] && t[id].pid === x.pid) { t[id].ok = 1; this.guardarOv(t); } })
    .catch((e) => console.error(e));
};
FaltCel.limpiarUni = function () {
  const o = this.ov(); let cambio = false;
  for (const [id, x] of Object.entries(o)) {
    if (!x || !x.u || !x.ok) continue;
    const a = S.arts[id];
    if (!a || (a.ped_unidad || 'un') === x.u || Date.now() - num(x.ts) > 3 * 86400000) { delete x.u; delete x.pid; delete x.ok; delete x.ts; cambio = true; }
  }
  if (cambio) this.guardarOv(o);
};
setInterval(() => { try { if (!FaltCel.compuUnidad()) return; FaltCel.limpiarUni(); for (const id of Object.keys(FaltCel.ov())) FaltCel.mandarUni(id); } catch (_) {} }, 30 * 1000);

/* ---------- "Impreso ✓": la compu avisa en la ficha del producto (imp_ok) cuando ya salió ---------- */
FaltCel.impPend = function () { try { return JSON.parse(localStorage.getItem('fp_imp_pend_' + S.uid)) || []; } catch (_) { return []; } };
FaltCel.guardarImpPend = function (p) { localStorage.setItem('fp_imp_pend_' + S.uid, JSON.stringify(p)); };
FaltCel.impHecho = function () { try { return JSON.parse(localStorage.getItem('fp_imp_ok_' + S.uid)); } catch (_) { return null; } };
FaltCel.revisarImpresos = function () {
  const pe = this.impPend(); if (!pe.length) return;
  const quedan = [];
  for (const x of pe) {
    const a = S.arts && S.arts[x.art];
    if (a && a.imp_ok && a.imp_ok.id === x.id) {
      localStorage.setItem('fp_imp_ok_' + S.uid, JSON.stringify({ id: x.id, ts: Date.now() }));
      toast('🖨 Impreso ✓' + (num(x.caja) > 1 ? ' en la Caja ' + x.caja : ''));
    } else if (Date.now() - num(x.ts) < 3 * 86400000) quedan.push(x);
  }
  if (quedan.length !== pe.length) {
    this.guardarImpPend(quedan);
    try { if (document.querySelector('.falt-bar')) Pant.redibujar(); } catch (_) {}
  }
};
document.head.append(h('style', null, `
.imp-est { margin: 0 0 6px; padding: 7px 10px; border-radius: 10px; background: #fef3c7; color: #92400e; font-size: 14px; font-weight: 600; }
.imp-est.ok { background: #dcfce7; color: #166534; }
`));
setInterval(() => { try { FaltCel.revisarImpresos(); } catch (_) {} }, 4000);

/* ---------- categoría (rubro) para armar el pedido por separado ---------- */
FaltCel.rubro = '';
FaltCel.selRubro = function () {
  const rs = [...new Set(artsVivos().filter((a) => num(a.stock_min) > 0 || num(a.stock_ideal) > 0).map((a) => String(a.rubro || '').trim()))];
  const ops = [['', 'Todas las categorías']].concat(rs.filter(Boolean).sort((a, b) => a.localeCompare(b)).map((r) => [r, r]), rs.includes('') ? [['__sin', 'Sin categoría']] : []);
  if (this.rubro && !ops.some((o) => o[0] === this.rubro)) this.rubro = '';
  return h('div', { class: 'falt-rub' }, h('span', null, 'Categoría'),
    h('select', { onchange: (e) => { this.rubro = e.target.value; this.elegidos.clear(); this.elegidosEnc.clear(); Pant.redibujar(); } },
      ops.map(([v, t]) => h('option', { value: v, selected: v === this.rubro ? true : null }, t))));
};
document.head.append(h('style', null, `
.falt-rub { display: flex; align-items: center; gap: 10px; margin: 2px 0 6px; font-size: 15px; color: #475569; font-weight: 600; }
.falt-rub select { flex: 1; padding: 8px; font-size: 16px; border: 1px solid #cbd5e1; border-radius: 10px; background: #fff; }
`));
/** "💬 Enviar pedido": va como imagen, igual que el comprobante (arriba el comercio y el cartel PEDIDO) */
FaltCel.enviarImagen = function (arts) {
  const m = S.meta || {};
  const items = arts.map((a) => ({ c: this.cantTxt(a, this.cantPed(a)), d: a.descripcion, m: a.marca || '' }));
  const hoy = new Date();
  let url = null;
  try {
    url = pedidoImagen({ nombre: m.empresa_nombre || '', linea: [m.empresa_dir, m.empresa_tel ? 'WhatsApp ' + m.empresa_tel : ''].filter(Boolean).join(' · '),
      fecha: fmtDate(today()) + ' · ' + hoy.toTimeString().slice(0, 5), prov: '', rubro: this.rubro === '__sin' ? 'Sin categoría' : this.rubro, quien: Vend.nombre(), items });
  } catch (e) { console.error(e); }
  if (url && window.Android && Android.compartirImagen) { Android.compartirImagen(url.split(',')[1], '', ''); return; }
  wa('', this.texto(arts));
};

/** Imagen del pedido para WhatsApp, con el mismo diseño que el comprobante del cliente (arriba el comercio y el cartel PEDIDO) */
function pedidoImagen(o) {
  if (!CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) { this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); };
  }
  const items = o.items || [];
  const W = 1080, P = 56, F = 'Roboto, "Segoe UI", Arial, sans-serif';
  const AZUL = '#1e3a8a', GRIS = '#64748b', NEGRO = '#0f172a';
  const FILA = 116;
  const H = 540 + items.length * FILA + 30 + 136 + 150;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  const t = (txt, px, py, size, color, peso = '400', al = 'left') => { x.font = `${peso} ${size}px ${F}`; x.fillStyle = color; x.textAlign = al; x.textBaseline = 'alphabetic'; x.fillText(txt, px, py); };
  const corta = (txt, size, peso, max) => { x.font = `${peso} ${size}px ${F}`; let s2 = String(txt); while (x.measureText(s2).width > max && s2.length > 3) s2 = s2.slice(0, -2); return s2 === String(txt) ? s2 : s2 + '…'; };
  const caja = (px, py, w, h2, r, color) => { x.fillStyle = color; x.beginPath(); x.roundRect(px, py, w, h2, r); x.fill(); };
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  // encabezado (igual que el comprobante)
  x.fillStyle = AZUL; x.fillRect(0, 0, W, 282);
  t('🧾 ' + corta(String(o.nombre || 'MI COMERCIO').toUpperCase(), 54, '800', W - 2 * P - 70), P, 102, 54, '#fff', '800');
  if (o.linea) t(corta(o.linea, 30, '400', W - 2 * P), P, 150, 30, '#c7d2fe');
  const sello = '📦 PEDIDO';
  x.font = `800 30px ${F}`; const wSello = x.measureText(sello).width + 70;
  caja(P, 180, wSello, 58, 29, '#f97316'); t(sello, P + wSello / 2, 220, 30, '#fff', '800', 'center');
  // datos
  const dato = (lab, val, px, py) => { t(lab, px, py, 24, GRIS, '500'); t(corta(val, 34, '700', W / 2 - P - 20), px, py + 40, 34, NEGRO, '700'); };
  dato('FECHA', o.fecha || '', P, 342); dato('CATEGORÍA', o.rubro || 'Todas', W / 2 + 10, 342);
  dato('PROVEEDOR', o.prov || 'Todos', P, 428); dato('PIDE', o.quien || String(o.nombre || ''), W / 2 + 10, 428);
  x.strokeStyle = '#cbd5e1'; x.lineWidth = 3; x.setLineDash([16, 12]); x.beginPath(); x.moveTo(0, 516); x.lineTo(W, 516); x.stroke(); x.setLineDash([]);
  // la lista: cantidad (con unidad) y producto
  x.font = `800 32px ${F}`;
  const wCant = Math.min(280, Math.max(110, ...items.map((i) => x.measureText(String(i.c || '')).width + 40)));
  let y = 540;
  for (const i of items) {
    caja(P, y + 20, wCant, 70, 18, '#eef2ff'); t(corta(String(i.c || ''), 32, '800', wCant - 16), P + wCant / 2, y + 66, 32, AZUL, '800', 'center');
    const xs = P + wCant + 26, max = W - P - xs;
    if (i.m) { t(corta(i.d, 34, '700', max), xs, y + 52, 34, NEGRO, '700'); t(corta(i.m, 27, '400', max), xs, y + 90, 27, GRIS); }
    else t(corta(i.d, 34, '700', max), xs, y + 67, 34, NEGRO, '700');
    x.fillStyle = '#edf1f6'; x.fillRect(P, y + FILA - 2, W - 2 * P, 2);
    y += FILA;
  }
  // total
  y += 30;
  caja(P, y, W - 2 * P, 136, 28, AZUL);
  t('Total del pedido', P + 36, y + 80, 28, '#c7d2fe', '500');
  t(items.length + ' producto' + (items.length === 1 ? '' : 's'), W - P - 36, y + 88, 52, '#fff', '800', 'right');
  y += 136;
  t('¡Gracias!', W / 2, y + 70, 31, NEGRO, '700', 'center');
  t(corta('Pedido de reposición · ' + (o.nombre || ''), 25, '400', W - 2 * P), W / 2, y + 112, 25, GRIS, '400', 'center');
  return cv.toDataURL('image/png');
}
