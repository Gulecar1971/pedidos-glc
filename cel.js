/* App de pedidos del Programa Facturador (para vendedores): clientes, hoja de pedido, productos con stock disponible y ofertas.
   Los pedidos llegan a la compu, a "Pedidos recibidos". No factura ni muestra costos. */
'use strict';

const $ = (s) => document.querySelector(s);
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(9)) if (k != null && k !== false) e.append(k.nodeType ? k : String(k));
  return e;
}
const num = (v) => { if (typeof v === 'number') return isFinite(v) ? v : 0; if (v == null || v === '') return 0; let s = String(v).trim().replace(/[$\s]/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); const n = parseFloat(s); return isFinite(n) ? n : 0; };
const round2 = (n) => Math.round(n * 100) / 100;
const fmtN = (n, d = 2) => Number(n || 0).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: d });
const money = (n) => '$ ' + Number(n || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (n) => fmtN(n, 3);
const pad = (n) => String(n).padStart(2, '0');
function isoNow() { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; }
const today = () => isoNow().slice(0, 10);
function addDays(iso, n) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
const fmtDate = (iso) => { if (!iso) return ''; const [y, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${y.slice(2)}`; };
function parseDate(s) { const m = String(s || '').trim().match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/); if (!m) return ''; const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${pad(m[2])}-${pad(m[1])}`; }
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
let toastT;
function toast(msg, tipo) { const t = $('#toast'); t.textContent = msg; t.className = 'on' + (tipo === 'err' ? ' err' : ''); clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; }, 2600); }

/* Ventanitas propias (el celular no muestra las del navegador dentro de la app) */
function dialogo(titulo, cuerpo, botones) {
  return new Promise((resolve) => {
    const fondo = h('div', { class: 'dlg-fondo' });
    const cerrar = (v) => { fondo.remove(); resolve(v); };
    const caja = h('div', { class: 'dlg' }, h('b', { class: 'dlg-t' }, titulo), cuerpo || null,
      h('div', { class: 'dlg-b' }, botones.map(([txt, val, cls]) => h('button', { class: 'btn ' + (cls || ''), onclick: () => cerrar(typeof val === 'function' ? val() : val) }, txt))));
    fondo.append(caja); document.body.append(fondo);
    const i = caja.querySelector('input'); if (i) setTimeout(() => { i.focus(); i.select && i.select(); }, 50);
    if (i) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); caja.querySelector('.dlg-b .ok').click(); } });
  });
}
const preguntar = (texto, si = 'Sí', no = 'No') => dialogo(texto, null, [[no, false, ''], [si, true, 'ok']]);
function pedirTexto(titulo, valor = '', tipo = 'text') {
  const i = h('input', { type: tipo, value: valor, inputmode: tipo === 'decimal' ? 'decimal' : null });
  if (tipo === 'decimal') i.type = 'text';
  return dialogo(titulo, i, [['Cancelar', null, ''], ['Aceptar', () => i.value, 'ok']]);
}
/** Ventanita para la cantidad de un producto, con − y + grandes */
function pedirCantidad(a, valor, hay) {
  const i = h('input', { type: 'text', inputmode: 'decimal', value: String(valor).replace('.', ','), class: 'cant-in' });
  const paso = (d) => { const v = Math.max(0, round2(num(i.value) + d)); i.value = String(v).replace('.', ','); };
  const cuerpo = h('div', null,
    h('div', { class: 'muted', style: 'margin:-6px 0 10px' }, money(a.precio) + ' c/u · ' + (hay > 0 ? 'hay ' + qty(hay) : 'SIN STOCK')),
    h('div', { class: 'cant-fila' }, h('button', { type: 'button', class: 'qb', onclick: () => paso(-1) }, '−'), i, h('button', { type: 'button', class: 'qb', onclick: () => paso(1) }, '+')),
    valor ? h('div', { class: 'muted', style: 'margin-top:8px' }, 'Poné 0 para sacarlo del pedido.') : null);
  return dialogo(a.descripcion, cuerpo, [['Cancelar', null, ''], ['Aceptar', () => num(i.value), 'ok']]);
}
/** Para los productos por peso: unidades y peso total (el peso se puede dejar vacío y se pesa al armar) */
function pedirCantKg(a, valor, kgValor, hay) {
  const i = h('input', { type: 'text', inputmode: 'decimal', value: String(valor).replace('.', ','), class: 'cant-in' });
  const k = h('input', { type: 'text', inputmode: 'decimal', value: num(kgValor) > 0 ? String(kgValor).replace('.', ',') : '', placeholder: 'ej: 2,5 o 250', class: 'cant-in' });
  const paso = (d) => { const v = Math.max(0, round2(num(i.value) + d)); i.value = String(v).replace('.', ','); };
  const tot = h('div', { class: 'sug', style: 'margin-top:10px' });
  const ver = () => { const kg = kgDe(k.value) || 0; tot.textContent = kg > 0 ? (num(k.value) >= 50 ? fmtN(num(k.value), 0) + ' g = ' : '') + kgTxt(kg) + ' × ' + money(a.precio) + ' = ' + money(round2(kg * num(a.precio))) : 'Si todavía no lo pesaste, dejá el peso vacío: se pesa al armar el pedido.'; };
  k.addEventListener('input', ver); ver();
  const cuerpo = h('div', null,
    h('div', { class: 'muted', style: 'margin:-6px 0 10px' }, money(a.precio) + ' el kg · ' + (hay > 0 ? 'hay ' + qty(hay) : 'SIN STOCK')),
    h('div', { class: 'muted', style: 'margin-bottom:4px' }, 'Unidades'),
    h('div', { class: 'cant-fila' }, h('button', { type: 'button', class: 'qb', onclick: () => paso(-1) }, '−'), i, h('button', { type: 'button', class: 'qb', onclick: () => paso(1) }, '+')),
    h('div', { class: 'muted', style: 'margin:12px 0 4px' }, '⚖️ Peso total: en kilos (2,3) o en gramos (250)'), k, tot,
    valor ? h('div', { class: 'muted', style: 'margin-top:8px' }, 'Poné 0 unidades para sacarlo del pedido.') : null);
  return dialogo(a.descripcion, cuerpo, [['Cancelar', null, ''], ['Aceptar', () => ({ cant: num(i.value), kg: kgDe(k.value) }), 'ok']]);
}
const add = (el, ...k) => el.append(...k.flat(9).filter((x) => x != null && x !== false));
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');


/* ---------- datos guardados en el celular (copia de la nube) ---------- */
const S = {
  uid: '', arts: {}, clientes: {}, ofertas: {}, usuarios: {}, pedidos: {}, cobranzas: {}, cc: {}, srv: {},
  k(x) { return 'fp_' + this.uid + '_' + x; },
  load(uid) {
    this.uid = uid;
    try { this.meta = JSON.parse(localStorage.getItem(this.k('meta'))) || {}; } catch (_) { this.meta = {}; }
    for (const x of ['arts', 'clientes', 'ofertas', 'usuarios', 'pedidos', 'cobranzas', 'cc', 'srv']) { try { this[x] = JSON.parse(localStorage.getItem(this.k(x))) || {}; } catch (_) { this[x] = {}; } }
  },
  save(...xs) { for (const x of xs) { try { localStorage.setItem(this.k(x), JSON.stringify(this[x])); } catch (e) { console.error(e); } } }
};
const vivos = (o) => Object.values(o).filter((x) => !num(x.del));
const artsVivos = () => vivos(S.arts);
/** Productos que se venden por peso: el precio es por kilo (se marca en la compu; si no, se reconoce por "X KG" en el nombre) */
function porKg(a) { if (!a) return false; const v = num(a.por_kg); return v === 1 || (v !== 2 && /\bX\s*KG\b|\bXKG\b|\bPOR\s*KG\b|\bAL\s*PESO\b/i.test(String(a.descripcion || ''))); }
const kgTxt = (n) => Number(n || 0).toLocaleString('es-AR', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + ' kg'; // siempre con 3 decimales: 0,250 kg
/** El peso que se escribe: hasta 50 son kilos (2,3 = 2,3 kg); de 50 para arriba son gramos (250 = 0,250 kg) */
const kgDe = (v) => { const n = num(v); if (!(n > 0)) return null; return Math.round((n >= 50 ? n / 1000 : n) * 1000) / 1000; };
const cantTxt = (i) => qty(i.cant) + (num(i.kg) > 0 ? ' (' + kgTxt(i.kg) + ')' : (i.a_pesar ? ' (a pesar)' : ''));
function porCodigo(c) { c = String(c).trim(); return artsVivos().find((a) => String(a.codigo || '').trim() === c) || null; }
function buscar(txt, max = 150) {
  const ws = norm(txt).split(/\s+/).filter(Boolean);
  const r = artsVivos().filter((a) => { const s = norm(a.descripcion + ' ' + (a.marca || '') + ' ' + (a.codigo || '')); return ws.every((w) => s.includes(w)); });
  r.sort((a, b) => String(a.descripcion).localeCompare(String(b.descripcion)));
  return r.slice(0, max);
}
const itemsDe = (p) => { try { const it = typeof p.items === 'string' ? JSON.parse(p.items || '[]') : (p.items || []); return Array.isArray(it) ? it : []; } catch (_) { return []; } };

/** Lo que se puede ofrecer: stock menos lo que ya está pedido y todavía no se facturó */
function reservado(artId, sinPedido) {
  let r = 0;
  for (const p of vivos(S.pedidos)) {
    if (p.estado !== 'PENDIENTE' || p.id === sinPedido) continue;
    for (const i of itemsDe(p)) { if (i.articulo_id === artId && !i.sin_stock) r += num(i.cant); else if (Array.isArray(i.componentes) && !i.sin_stock) for (const c of i.componentes) if (c.id === artId) r += num(c.cant) * num(i.cant); }
  }
  return r;
}
const disponible = (a, sinPedido) => round2(num(a.stock) - reservado(a.id, sinPedido));

function saldoCliente(id) {
  let s = 0;
  for (const m of Object.values(S.cc)) if (m[0] === id && !m[2]) s += m[1];
  // lo que ya cobró un vendedor y todavía no se descontó en la compu
  for (const c of Object.values(S.cobranzas)) if (c.cliente_id === id && c.estado === 'PENDIENTE' && !num(c.del)) s -= num(c.monto);
  return round2(s);
}

/* ---------- ofertas (igual que en la compu) ---------- */
const Ofertas = {
  /** Es combo: el tipo Combo, o un % de descuento con 2 o más artículos (se venden juntos como uno solo) */
  esCombo(o) {
    if (!o) return false;
    if (o.tipo === 'combo') return true;
    if (o.tipo !== 'porcentaje' || o.rubro) return false;
    let ids = []; try { ids = typeof o.articulos === 'string' ? JSON.parse(o.articulos || '[]') : (o.articulos || []); } catch (_) {}
    return ids.length >= 2;
  },
  /** Combo: los artículos que lleva, con su cantidad [{ id, cant }] */
  componentes(o) {
    let ids = [], cs = {};
    try { ids = typeof o.articulos === 'string' ? JSON.parse(o.articulos || '[]') : (o.articulos || []); } catch (_) {}
    try { cs = typeof o.cants === 'string' ? JSON.parse(o.cants || '{}') : (o.cants || {}); } catch (_) {}
    return ids.map((id) => ({ id, cant: num(cs && cs[id]) > 0 ? num(cs[id]) : 1 }));
  },
  precioCombo(o) {
    const base = round2(this.componentes(o).reduce((s, c) => { const a = S.arts[c.id]; return s + (a ? num(a.precio) : 0) * c.cant; }, 0));
    return o.tipo === 'combo' && num(o.precio) > 0 ? round2(num(o.precio)) : round2(base * (1 - num(o.porcentaje) / 100));
  },
  textoCombo(o) { return 'Combo: ' + this.componentes(o).map((c) => { const a = S.arts[c.id]; return qty(c.cant) + ' ' + (a ? a.descripcion : '?'); }).join(' + '); },
  activas() {
    const t = today(); const dow = String(new Date().getDay() || 7);
    return vivos(S.ofertas).filter((o) => num(o.activa) && (!o.desde || o.desde <= t) && (!o.hasta || o.hasta >= t) && (!o.dias || String(o.dias).includes(dow)));
  },
  aplica(o, a) { if (o.rubro && a.rubro === o.rubro) return true; try { const ids = typeof o.articulos === 'string' ? JSON.parse(o.articulos || '[]') : (o.articulos || []); return ids.includes(a.id); } catch (_) { return false; } },
  mejor(a, cant, precio) {
    let best = null; const base = round2(cant * precio);
    for (const o of this.activas()) {
      if (Ofertas.esCombo(o) || !this.aplica(o, a)) continue;
      let sub = base;
      if (o.tipo === 'porcentaje') sub = round2(base * (1 - num(o.porcentaje) / 100));
      else if (o.tipo === 'nxm' && num(o.n) > 0 && cant >= num(o.n)) { const g = Math.floor(cant / num(o.n)); sub = round2((g * num(o.m) + (cant - g * num(o.n))) * precio); }
      else if (o.tipo === 'cantidad' && cant >= num(o.cantidad) && num(o.precio) > 0) sub = round2(cant * num(o.precio));
      if (sub < base - 0.001 && (!best || sub < best.subtotal)) best = { subtotal: sub, etiqueta: o.nombre };
    }
    if (num(a.promo_precio) > 0 && (!a.promo_desde || a.promo_desde <= today()) && (!a.promo_hasta || a.promo_hasta >= today())) {
      const sub = round2(cant * num(a.promo_precio));
      if (sub < base - 0.001 && (!best || sub < best.subtotal)) best = { subtotal: sub, etiqueta: 'Promo' };
    }
    return best;
  },
  /** nombre de las ofertas que tiene el producto (para mostrar) */
  de(a) {
    const n = this.activas().filter((o) => !Ofertas.esCombo(o) && this.aplica(o, a)).map((o) => o.nombre);
    if (num(a.promo_precio) > 0 && (!a.promo_desde || a.promo_desde <= today()) && (!a.promo_hasta || a.promo_hasta >= today())) n.push('Promo ' + money(a.promo_precio));
    return n;
  }
};

/* ---------- vendedor ---------- */
const Vend = {
  get() { try { return JSON.parse(localStorage.getItem('fp_vend_' + S.uid)) || null; } catch (_) { return null; } },
  set(v) { localStorage.setItem('fp_vend_' + S.uid, JSON.stringify(v)); },
  nombre() { const v = this.get(); return v ? v.nombre : ''; }
};
/* Pedidos tomados en este celular (para no perderlos de vista aunque cambie el nombre del vendedor) */
const Mios = {
  k() { return 'fp_mios_' + S.uid; },
  get() { try { return new Set(JSON.parse(localStorage.getItem(this.k())) || []); } catch (_) { return new Set(); } },
  add(id) { const s = this.get(); s.add(id); try { localStorage.setItem(this.k(), JSON.stringify([...s].slice(-2000))); } catch (_) {} }
};
function esMio(p, mios) { const yo = norm(Vend.nombre()).trim(); return (yo && norm(p.vendedor).trim() === yo) || (mios || Mios.get()).has(p.id); }

/* ---------- contacto y soporte (problemas, sugerencias, reformas, actualizaciones) ---------- */
const Contacto = {
  nombre: 'Gustavo Carrieri', wsp: '5491150636412', wspTxt: '+54 9 11 5063-6412',
  mails: ['guscarrieri@hotmail.com', 'gulecar4@gmail.com'],
  ver() {
    const msg = encodeURIComponent('Hola Gustavo, te escribo por la app Facturador Celular: ');
    const cuerpo = h('div', { class: 'contacto' },
      h('p', null, '¿Tuviste un problema, querés sugerir algo, necesitás una reforma o una actualización? Escribime:'),
      h('h3', null, this.nombre),
      h('button', { type: 'button', class: 'btn contacto-wsp', onclick: () => abrirLink('https://wa.me/' + this.wsp + '?text=' + msg) }, '💬 WhatsApp ' + this.wspTxt),
      this.mails.map((m) => h('button', { type: 'button', class: 'btn contacto-mail', onclick: () => abrirLink('mailto:' + m + '?subject=' + encodeURIComponent('Facturador Celular')) }, '✉️ ' + m)),
      h('p', { class: 'muted', style: 'font-size:13px;margin-top:10px' }, 'Si es un problema, contame qué estabas haciendo y mandá una captura de pantalla.'));
    dialogo('📞 Contacto y soporte', cuerpo, [['Cerrar', null, 'ok']]);
  }
};

/* ---------- cómo paga el pedido: se guarda adelante de las notas ("PAGA: …"), así la compu lo muestra sin cambiar nada ---------- */
const PAGOS_PEDIDO = [['EFECTIVO', '💵 Efectivo'], ['TRANSFERENCIA', '🏦 Transferencia'], ['CTA. CORRIENTE', '📒 Cta. corriente / paga contra factura']];
const PAGO_TXT = { 'EFECTIVO': 'EFECTIVO', 'TRANSFERENCIA': 'TRANSFERENCIA', 'CTA. CORRIENTE': 'CTA. CORRIENTE (paga después / contra factura)' };
const pagoEnNotas = (pago, notas) => (pago ? 'PAGA: ' + (PAGO_TXT[pago] || pago) : '') + (pago && notas ? ' · ' : '') + (notas || '');
function pagoDeNotas(notas) {
  const s = String(notas || '');
  for (const k of Object.keys(PAGO_TXT)) { const pre = 'PAGA: ' + PAGO_TXT[k]; if (s.startsWith(pre)) return { pago: k, notas: s.slice(pre.length).replace(/^ · /, '') }; }
  return { pago: '', notas: s };
}

/* ---------- diseño de la app (cada celular elige el suyo) ---------- */
const Tema = {
  LISTA: [
    { k: 'A', n: 'Grilla de 2', d: 'Como siempre, con los botones de a dos.', hdr: '#1e3a8a', bg: '#eef2f7', big: '#2563eb', cols: 2, t: ['#fff'] },
    { k: 'B', n: 'Lista', d: 'Un botón por renglón, letra grande. Fácil con una mano.', hdr: '#1e3a8a', bg: '#eef2f7', big: '#2563eb', cols: 1, t: ['#fff'] },
    { k: 'C', n: 'Grilla de 3', d: 'Íconos grandes en 3 columnas, como el menú del celular.', hdr: '#1e3a8a', bg: '#eef2f7', big: '#2563eb', cols: 3, t: ['#fff'] },
    { k: 'D', n: 'Un color por botón', d: 'Cada botón con su color: se encuentra todo sin leer.', hdr: '#0f172a', bg: '#f8fafc', big: '#1d4ed8', cols: 2, t: ['#16a34a', '#0ea5e9', '#6366f1', '#f59e0b', '#ec4899', '#ef4444', '#14b8a6', '#8b5cf6'] },
    { k: 'E', n: 'Modo oscuro', d: 'Fondo negro con bordes de colores. Cansa menos la vista.', hdr: '#0b1120', bg: '#0b1120', big: 'linear-gradient(135deg,#06b6d4,#8b5cf6)', cols: 2, t: ['#111827'], borde: ['#22c55e', '#38bdf8', '#a78bfa', '#fbbf24', '#f472b6', '#f87171', '#2dd4bf', '#c084fc'] },
    { k: 'F', n: 'Pastel en bloques', d: 'Tonos suaves color crema. Cálido y prolijo.', hdr: '#fdf6ec', bg: '#fdf6ec', big: '#3b2f2f', cols: 2, alto: true, t: ['#bbf7d0', '#bae6fd', '#ddd6fe', '#fde68a', '#fbcfe8', '#fecaca', '#99f6e4', '#e9d5ff'] },
    { k: 'G', n: 'Degradé naranja', d: 'Arriba naranja y rosa, abajo una lista con íconos de colores.', hdr: 'linear-gradient(90deg,#f97316,#ec4899)', bg: '#fff', big: 'linear-gradient(90deg,#f97316,#ec4899)', cols: 1, t: ['#fff'] }
  ],
  get() { let k = ''; try { k = localStorage.getItem('fp_tema') || ''; } catch (_) {} return this.LISTA.some((x) => x.k === k) ? k : 'A'; },
  aplicar(k) {
    const b = document.body;
    [...b.classList].filter((c) => /^t-[A-Z]$/.test(c)).forEach((c) => b.classList.remove(c));
    b.classList.add('t-' + k);
  },
  set(k) { try { localStorage.setItem('fp_tema', k); } catch (_) {} this.aplicar(k); },
  /** Dibujito chico de cómo queda el inicio */
  mini(x) {
    const tiles = []; for (let i = 0; i < 8; i++) { const bg = x.t[i % x.t.length]; tiles.push(h('i', { style: `background:${bg};${x.borde ? 'border:1.5px solid ' + x.borde[i] : ''}` })); }
    return h('div', { class: 'mini', style: `background:${x.bg}` },
      h('div', { class: 'mini-h', style: `background:${x.hdr}` }),
      h('div', { class: 'mini-g', style: `grid-template-columns:repeat(${x.cols},1fr)` },
        h('i', { class: 'mini-big' + (x.alto ? ' alto' : ''), style: `background:${x.big};grid-column:1/-1` }), tiles));
  }
};

/* ---------- menú de arriba (☰) ---------- */
const MenuTop = {
  abrir() {
    if (document.querySelector('.menu-desp')) { this.cerrar(); return; }
    const op = (txt, fn) => h('button', { type: 'button', onclick: () => { this.cerrar(); fn(); } }, txt);
    const m = h('div', { class: 'menu-desp' },
      h('div', { class: 'quien' }, (Vend.nombre() ? '👤 ' + Vend.nombre() : 'Sin vendedor elegido') + (Nube.user && Nube.user.email ? ' · ' + Nube.user.email : '')),
      op('👤 Cambiar de vendedor', () => { Vend.set(null); localStorage.removeItem('fp_vend_' + S.uid); Pant.pila = []; Pant.inicio(); }),
      op('🔄 Actualizar ahora', () => Sync.ahora()),
      op('🔑 Cambiar la clave de seguridad', () => Stock.cambiarClave()),
      op('🎨 Diseño, botones e ícono', () => Pant.ir('diseno')),
      op('📞 Contacto y soporte', () => Contacto.ver()),
      op('🔌 Desconectar celular', async () => { if (await preguntar('¿Desconectar este celular de la cuenta del comercio?', 'Desconectar', 'No')) Nube.salir(); }));
    document.body.append(m);
    setTimeout(() => { this._fuera = (e) => { if (!m.contains(e.target) && e.target.id !== 'menuBtn') this.cerrar(); }; document.addEventListener('click', this._fuera); }, 0);
  },
  cerrar() { const m = document.querySelector('.menu-desp'); if (m) m.remove(); if (this._fuera) { document.removeEventListener('click', this._fuera); this._fuera = null; } }
};

/* ---------- sincronización ---------- */
const Sync = {
  corriendo: false, estado: '',
  async ahora() {
    if (!Nube.user || this.corriendo) return;
    this.corriendo = true; this.pintar('Actualizando…');
    try {
      let cambios = false;
      for (const [t, dest] of [['articulos', 'arts'], ['clientes', 'clientes'], ['ofertas', 'ofertas'], ['usuarios', 'usuarios'], ['pedidos', 'pedidos'], ['cobranzas', 'cobranzas'], ['cc_mov', null]]) {
        const desde = num(S.srv[t]);
        const rows = await Nube.bajar(t, desde);
        if (!rows.length) continue;
        cambios = true;
        if (dest) for (const r of rows) {
          const o = Object.assign(S[dest][r.id] || {}, r);
          if (dest === 'arts') { delete o.costo; delete o.costo1; delete o.costo2; delete o.costo3; delete o.costo4; delete o.gcia; } // el vendedor no necesita costos
          S[dest][r.id] = o;
        }
        else for (const r of rows) S.cc[r.id] = [r.cliente_id, (r.tipo === 'DEUDA' ? 1 : -1) * num(r.monto), num(r.del)];
        S.srv[t] = Math.max(desde, ...rows.map((r) => r.srv || 0));
      }
      try { const m = await Nube.leerMeta(); if (m && Object.keys(m).length) { S.meta = m; localStorage.setItem(S.k('meta'), JSON.stringify(m)); } } catch (_) {}
      // pedidos y cobranzas cargados en el celular que la nube todavía no confirmó (sin señal, app cerrada): se vuelven a mandar
      this._reenv = this._reenv || new Set();
      for (const t of ['pedidos', 'cobranzas']) {
        const pend = vivos(S[t] || {}).filter((r) => !r.srv && !this._reenv.has(r.id));
        if (pend.length) { pend.forEach((r) => this._reenv.add(r.id)); Nube.subir(t, pend).catch((e) => console.error(e)); }
      }
      S.save('arts', 'clientes', 'ofertas', 'usuarios', 'pedidos', 'cobranzas', 'cc', 'srv');
      this.pintar('Al día ' + pad(new Date().getHours()) + ':' + pad(new Date().getMinutes()));
      if (cambios && Pant.refrescable) Pant.redibujar();
    } catch (e) { console.error(e); this.pintar('Sin señal — se envía cuando vuelva'); }
    finally { this.corriendo = false; }
  },
  pronto() { clearTimeout(this._t); this._t = setTimeout(() => this.ahora(), 2500); },
  pintar(t) { if (t) this.estado = t; $('#estado').textContent = Nube.user ? (Vend.nombre() ? '👤 ' + Vend.nombre() + ' · ' : '') + this.estado : ''; },
  subir(t, rows) { Nube.subir(t, rows).catch((e) => console.error(e)); this.pronto(); }
};

/* ---------- cámara ---------- */
const Camara = {
  _cb: null,
  leer(cb) { this._cb = cb; if (window.Android && Android.escanear) Android.escanear(); else pedirTexto('Código de barras').then((c) => { if (c) this.listo(c); }); },
  listo(codigo) { const cb = this._cb; this._cb = null; if (cb && codigo) cb(String(codigo).trim()); },
  error(msg) { if (msg) toast(msg, 'err'); }
};
window.Camara = Camara;
function abrirLink(url) { if (window.Android && Android.abrir) Android.abrir(url); else window.open(url, '_blank'); }
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) { this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); };
}
/* ---------- el pedido como imagen (comprobante azul y blanco) para mandar por WhatsApp ---------- */
function imagenPedido(p) {
  const W = 1080, P = 56, F = 'Roboto, "Segoe UI", Arial, sans-serif';
  const AZUL = '#1e3a8a', GRIS = '#64748b', NEGRO = '#0f172a';
  const items = itemsDe(p);
  const con = items.filter((i) => !i.sin_stock), sin = items.filter((i) => i.sin_stock);
  const m = S.meta || {};
  const lineaNeg = [m.empresa_dir, m.empresa_tel ? 'WhatsApp ' + m.empresa_tel : ''].filter(Boolean).join(' · ');
  const H = 560 + con.length * 130 + (sin.length ? 110 + sin.length * 52 : 0) + 330;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  const t = (txt, px, py, size, color, peso = '400', al = 'left') => { x.font = `${peso} ${size}px ${F}`; x.fillStyle = color; x.textAlign = al; x.textBaseline = 'alphabetic'; x.fillText(txt, px, py); };
  const corta = (txt, size, peso, max) => { x.font = `${peso} ${size}px ${F}`; let s2 = String(txt); while (x.measureText(s2).width > max && s2.length > 3) s2 = s2.slice(0, -2); return s2 === String(txt) ? s2 : s2 + '…'; };
  const caja = (px, py, w, h2, r, color) => { x.fillStyle = color; x.beginPath(); x.roundRect(px, py, w, h2, r); x.fill(); };
  const plata = (n) => '$ ' + Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 });
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  // encabezado
  x.fillStyle = AZUL; x.fillRect(0, 0, W, 282);
  t('🧾 ' + corta((m.empresa_nombre || 'MI COMERCIO').toUpperCase(), 54, '800', W - 2 * P - 70), P, 102, 54, '#fff', '800');
  if (lineaNeg) t(corta(lineaNeg, 30, '400', W - 2 * P), P, 150, 30, '#c7d2fe');
  caja(P, 180, 418, 58, 29, '#22c55e'); t('✔ PEDIDO CONFIRMADO', P + 209, 220, 30, '#fff', '800', 'center');
  // datos
  const dato = (lab, val, px, py) => { t(lab, px, py, 24, GRIS, '500'); t(corta(val, 34, '700', W / 2 - P - 20), px, py + 40, 34, NEGRO, '700'); };
  dato('PEDIDO', 'Nº ' + p.numero, P, 342); dato('FECHA', fmtDate(p.fecha) + ' · ' + String(p.fecha).slice(11, 16), W / 2 + 10, 342);
  dato('CLIENTE', p.cliente_nombre || '', P, 432); dato('TE ATENDIÓ', p.vendedor || '', W / 2 + 10, 432);
  x.strokeStyle = '#cbd5e1'; x.lineWidth = 3; x.setLineDash([14, 10]); x.beginPath(); x.moveTo(0, 516); x.lineTo(W, 516); x.stroke(); x.setLineDash([]);
  // productos
  let y = 540;
  let unidades = 0;
  for (const i of con) {
    const a = S.arts[i.articulo_id] || {};
    unidades += num(i.cant);
    caja(P, y + 22, 104, 74, 18, '#eef2ff'); t(qty(i.cant), P + 52, y + 72, 36, AZUL, '800', 'center');
    const sTxt = i.a_pesar ? 'A PESAR' : plata(i.subtotal);
    x.font = `800 34px ${F}`; const wSub = x.measureText(sTxt).width;
    t(corta(i.descripcion, 34, '700', W - 2 * P - 150 - wSub), P + 130, y + 54, 34, NEGRO, '700');
    const det = [a.marca, num(i.por_kg) || num(i.kg) > 0 || i.a_pesar ? plata(i.precio) + ' el kg' + (num(i.kg) > 0 ? ' · ' + kgTxt(i.kg) : ' · se pesa al armar') : plata(i.precio) + ' c/u'].filter(Boolean).join(' · ') + (i.oferta ? '   🏷 ' + i.oferta : '');
    t(corta(det, 27, '400', W - 2 * P - 150 - wSub), P + 130, y + 94, 27, GRIS);
    t(sTxt, W - P, y + 70, 34, NEGRO, '800', 'right');
    x.fillStyle = '#edf1f6'; x.fillRect(P, y + 128, W - 2 * P, 2);
    y += 130;
  }
  // sin stock
  if (sin.length) {
    y += 26;
    const hS = 70 + sin.length * 52;
    caja(P, y, W - 2 * P, hS, 24, '#fef2f2'); x.strokeStyle = '#fecaca'; x.lineWidth = 3; x.beginPath(); x.roundRect(P, y, W - 2 * P, hS, 24); x.stroke();
    t('⏳ PENDIENTE — SIN STOCK POR AHORA', P + 30, y + 50, 28, '#b91c1c', '800');
    sin.forEach((i, k) => t(corta(qty(i.cant) + ' × ' + i.descripcion + ' · te lo llevamos cuando ingrese', 29, '400', W - 2 * P - 60), P + 30, y + 100 + k * 52, 29, '#7f1d1d'));
    y += hS;
  }
  // total
  y += 30;
  caja(P, y, W - 2 * P, 136, 28, AZUL);
  t(con.length + ' producto' + (con.length === 1 ? '' : 's') + ' · ' + qty(unidades) + ' unidades', P + 36, y + 80, 30, '#c7d2fe', '500');
  t(plata(p.total), W - P - 36, y + 90, 62, '#fff', '800', 'right');
  y += 136;
  t('¡Gracias por tu pedido!', W / 2, y + 70, 31, NEGRO, '700', 'center');
  t('Precios sujetos a cambio sin previo aviso · Documento no válido como factura', W / 2, y + 112, 25, GRIS, '400', 'center');
  return cv.toDataURL('image/png');
}
function textoCorto(p) { return `Pedido Nº ${p.numero} · Total ${money(p.total)}. ¡Gracias!`; }
function telWa(tel) { const t = String(tel || '').replace(/\D/g, ''); return t ? (t.startsWith('54') ? t : '549' + t.replace(/^0/, '')) : ''; }
/** Manda el pedido por WhatsApp como imagen (en el celular). En la compu de prueba, la descarga. */
function compartirPedido(p) {
  const c = S.clientes[p.cliente_id] || {};
  const url = imagenPedido(p);
  if (window.Android && Android.compartirImagen) { Android.compartirImagen(url.split(',')[1], telWa(c.telefono), ''); return; }
  const a = document.createElement('a'); a.href = url; a.download = 'pedido-' + p.numero + '.png'; a.click();
}

function wa(tel, txt) {
  const t = String(tel || '').replace(/\D/g, '');
  abrirLink('https://wa.me/' + (t ? (t.startsWith('54') ? t : '549' + t.replace(/^0/, '')) : '') + '?text=' + encodeURIComponent(txt));
}

/* ---------- el pedido que se está armando (queda guardado aunque se cierre la app) ---------- */
const Borrador = {
  p: null,
  k() { return 'fp_borr_' + S.uid; },
  load() { try { this.p = JSON.parse(localStorage.getItem(this.k())) || null; } catch (_) { this.p = null; } return this.p; },
  save() { if (this.p) localStorage.setItem(this.k(), JSON.stringify(this.p)); else localStorage.removeItem(this.k()); },
  nuevo(cli) { this.p = { id: uuid(), cliente_id: cli.id, cliente_nombre: cli.nombre, lineas: [], notas: '', editando: false }; if (window.Combos && Combos.pendiente) { this.p.lineas.push({ combo_id: Combos.pendiente, cant: 1 }); Combos.pendiente = null; } this.save(); },
  agregar(a, cant = 1) {
    const l = this.p.lineas.find((x) => x.articulo_id === a.id);
    if (l) l.cant = round2(l.cant + cant); else this.p.lineas.push({ articulo_id: a.id, cant });
    this.save();
  },
  /** arma las líneas con precio, oferta y lo que va SIN STOCK */
  calcular() {
    const out = []; let total = 0;
    for (const l of this.p.lineas) {
      if (l.combo_id) {
        const o = S.ofertas[l.combo_id]; if (!o) continue;
        const precio = Ofertas.precioCombo(o), sub = round2(num(l.cant) * precio);
        out.push({ combo_id: o.id, articulo_id: null, codigo: '', descripcion: String(o.nombre).toUpperCase(), cant: num(l.cant), precio, subtotal: sub, oferta: Ofertas.textoCombo(o), componentes: Ofertas.componentes(o), sin_stock: 0 });
        total += sub; continue;
      }
      const a = S.arts[l.articulo_id]; if (!a) continue;
      const disp = Math.max(0, disponible(a, this.p.id));
      const conStock = Math.min(l.cant, disp), sin = round2(l.cant - conStock);
      const base = { articulo_id: a.id, codigo: a.codigo || '', descripcion: a.descripcion };
      if (porKg(a)) {
        const kgTot = num(l.kg);
        if (conStock > 0) {
          const kg = kgTot > 0 ? Math.round(kgTot * conStock / l.cant * 1000) / 1000 : 0;
          const of = kg > 0 ? Ofertas.mejor(a, kg, num(a.precio)) : null;
          const sub = kg > 0 ? (of ? of.subtotal : round2(kg * num(a.precio))) : 0;
          out.push(Object.assign({}, base, { cant: conStock, kg: kg || null, por_kg: 1, a_pesar: kg > 0 ? 0 : 1, precio: num(a.precio), subtotal: sub, oferta: of ? of.etiqueta : '', sin_stock: 0 }));
          total += sub;
        }
        if (sin > 0) out.push(Object.assign({}, base, { cant: sin, kg: null, por_kg: 1, precio: 0, subtotal: 0, oferta: '', sin_stock: 1 }));
        continue;
      }
      if (conStock > 0) {
        const of = Ofertas.mejor(a, conStock, num(a.precio));
        const sub = of ? of.subtotal : round2(conStock * num(a.precio));
        out.push(Object.assign({}, base, { cant: conStock, precio: num(a.precio), subtotal: sub, oferta: of ? of.etiqueta : '', sin_stock: 0 }));
        total += sub;
      }
      if (sin > 0) out.push(Object.assign({}, base, { cant: sin, precio: 0, subtotal: 0, oferta: '', sin_stock: 1 }));
    }
    return { items: out, total: round2(total), aPesar: out.filter((i) => i.a_pesar).length };
  }
};

/* ---------- pantallas ---------- */
const Pant = {
  pila: [], actual: null, refrescable: false,
  ir(nombre, arg, reemplazar) { if (this.actual && !reemplazar) this.pila.push(this.actual); this.mostrar({ nombre, arg }); },
  mostrar(p) {
    MenuTop.cerrar();
    this.actual = p;
    const main = $('#main'); main.innerHTML = ''; window.scrollTo(0, 0);
    $('#atras').hidden = !this.pila.length;
    document.body.classList.toggle('home', p.nombre === 'inicio'); // el inicio entra entero en la pantalla, sin subir ni bajar
    this.refrescable = ['inicio', 'productos', 'clientes', 'pedido', 'resumen', 'mis', 'enviados', 'cobranza'].includes(p.nombre);
    Vistas[p.nombre](main, p.arg);
    Sync.pintar();
  },
  atras() { if (!this.pila.length) { if (window.Android && Android.salir) Android.salir(); return; } this.mostrar(this.pila.pop()); },
  redibujar() {
    if (!this.actual) return;
    const act = document.activeElement; const busq = act && act.id === 'q' ? act.value : null;
    const y = window.scrollY;
    this.mostrar(this.actual);
    if (busq != null) { const q = $('#q'); if (q) { q.value = busq; q.focus(); q.dispatchEvent(new Event('input')); } }
    window.scrollTo(0, y);
  },
  inicio() { this.pila = []; this.mostrar({ nombre: Vend.get() ? 'inicio' : 'vendedor' }); }
};
window.atrasAndroid = () => { const fv = document.querySelector('.foto-fondo'); if (fv) { fv.remove(); return; } Pant.atras(); };
/** Cuadro de búsqueda que responde bien en todos los teclados de celular (al escribir y al tocar Enter/Ir) */
function buscador(placeholder, onCambio, onEnter) {
  const q = h('input', { id: 'q', type: 'search', placeholder, autocomplete: 'off', enterkeyhint: 'search' });
  let ult = null;
  const cambio = () => { if (q.value === ult) return; ult = q.value; onCambio(q.value.trim()); };
  ['input', 'keyup', 'change', 'compositionend'].forEach((ev) => q.addEventListener(ev, cambio));
  q.setAttribute('type', 'text');
  const x = h('button', { type: 'button', class: 'borrar-x', 'aria-label': 'Borrar búsqueda', onclick: () => { q.value = ''; cambio(); q.focus(); } }, '✕');
  const verX = () => { x.style.visibility = q.value ? 'visible' : 'hidden'; };
  ['input', 'keyup', 'change'].forEach((ev) => q.addEventListener(ev, verX)); verX();
  const form = h('form', { class: 'buscar-f', onsubmit: (e) => { e.preventDefault(); ult = null; cambio(); if (onEnter) onEnter(q.value.trim()); } }, q, x);
  form.verX = verX;
  form.campo = q;
  return form;
}
const titulo = (t) => { $('#titulo').textContent = t; };
const f = (label, el) => h('div', { class: 'f' }, h('label', null, label), el);
const inp = (v, at = {}) => h('input', Object.assign({ value: v == null ? '' : v }, at));

function dispTxt(a, sinPedido) {
  const d = disponible(a, sinPedido);
  return d > 0 ? h('small', { class: 'hay' }, 'Hay ' + qty(d)) : h('small', { class: 'rojo' }, 'SIN STOCK');
}
function itemArt(a, onclick, extra) {
  const ofs = Ofertas.de(a);
  return h('div', { class: 'item', onclick },
    h('div', { class: 'd' }, h('b', null, a.descripcion || '(sin nombre)'), a.marca ? h('span', { class: 'marca' }, a.marca) : null, h('small', null, a.codigo || ''),
      ofs.length ? h('span', { class: 'oferta' }, '🏷 ' + ofs.join(' · ')) : null),
    h('div', { class: 'p' }, money(a.precio) + (porKg(a) ? '/kg' : ''), extra || dispTxt(a)));
}
function tarjetaCliente(c) {
  const s = saldoCliente(c.id);
  const lim = num(c.limite);
  return h('div', { class: 'card' },
    h('b', { style: 'font-size:18px' }, c.nombre),
    h('div', { class: 'muted' }, [c.direccion, c.telefono].filter(Boolean).join(' · ') || 'Sin datos de contacto'),
    s > 0.009 ? h('div', { class: 'sug' + (lim > 0 && s > lim ? ' alerta' : '') }, 'Debe en cuenta corriente: ', h('b', null, money(s)), lim > 0 ? (s > lim ? ' · ⚠ PASÓ SU LÍMITE de ' + money(lim) : ' · límite ' + money(lim)) : '') : h('div', { class: 'muted', style: 'margin-top:6px' }, 'No debe nada'));
}

const Vistas = {
  login(main) {
    titulo('Pedidos');
    if (!Nube.ok) { add(main, h('div', { class: 'logo' }, '🧾'), h('div', { class: 'card' }, h('b', null, 'Falta configurar la nube.'), h('p', { class: 'muted' }, 'Hay que cargar los datos del proyecto de Firebase en la app.'))); return; }
    const mail = inp(localStorage.getItem('fp_mail') || '', { type: 'email', placeholder: 'mail del comercio', autocomplete: 'username' });
    const clave = inp('', { type: 'password', placeholder: 'clave', autocomplete: 'current-password' });
    const entrar = async () => { try { localStorage.setItem('fp_mail', mail.value.trim()); await Nube.entrar(mail.value, clave.value); } catch (e) { toast(Nube.mensajeError(e), 'err'); } };
    add(main, h('div', { class: 'logo' }, '🧾'),
      h('div', { class: 'card' },
        h('p', null, 'Esto lo hace el dueño una sola vez en cada celular: el mismo mail y clave de la compu (Configuración → ☁️ Nube y celular).'),
        f('Mail', mail), f('Clave', clave),
        h('button', { class: 'btn ok', onclick: entrar }, 'Entrar')));
  },

  vendedor(main) {
    titulo('¿Quién sos?');
    const us = vivos(S.usuarios).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
    if (!us.length) { add(main, h('div', { class: 'card' }, h('b', null, 'Todavía no llegaron los vendedores.'), h('p', { class: 'muted' }, 'Se cargan en la compu: Configuración → Usuarios / vendedores. En un minuto aparecen acá.')), h('button', { class: 'btn', onclick: () => Sync.ahora() }, '🔄 Actualizar')); return; }
    add(main, h('p', { class: 'muted' }, 'Elegí tu nombre. Los pedidos que tomes salen a tu nombre.'),
      us.map((u) => h('button', { class: 'btn', onclick: () => {
        const ok = () => { Vend.set({ id: u.id, nombre: u.nombre }); Pant.inicio(); };
        if (!u.pin) return ok();
        pedirTexto('Clave de ' + u.nombre, '', 'password').then((p) => { if (p == null) return; if (String(p).trim() !== String(u.pin)) { toast('Clave incorrecta', 'err'); return; } ok(); });
      } }, '👤 ' + u.nombre)));
  },

  inicio(main) {
    titulo(AppIcono.nombre());
    const b = Borrador.load();
    const mios = Mios.get();
    const B = (k) => [h('span', { class: 'ic' }, Botones.ic(k)), Botones.n(k)];
    const pend = vivos(S.pedidos).filter((p) => esMio(p, mios) && p.estado === 'PENDIENTE').length;
    add(main,
      !artsVivos().length ? h('div', { class: 'card' }, h('b', null, 'Todavía no llegaron los productos.'), h('p', { class: 'muted' }, 'Tienen que estar cargados en la compu y conectada a la nube.')) : null,
      h('div', { class: 'hola' }, '¡Hola ' + (Vend.nombre() || '') + '! 👋'),
      h('div', { class: 'menu' },
        b && b.lineas.length ? h('button', { class: 'tile full k-seguir', onclick: () => Pant.ir('pedido') }, h('span', { class: 'ic' }, '📝'), 'Seguir pedido de ' + b.cliente_nombre) : null,
        h('button', { class: 'tile full k-nuevo', onclick: async () => { if (b && b.lineas.length && !(await preguntar('Hay un pedido sin enviar para ' + b.cliente_nombre + '. ¿Descartarlo y empezar otro?', 'Descartar', 'Volver'))) return; Borrador.p = null; Borrador.save(); Pant.ir('elegirCliente'); } }, B('nuevo')),
        h('button', { class: 'tile k-cob', onclick: () => Pant.ir('cobranza') }, B('cob')),
        h('button', { class: 'tile k-env', onclick: () => Pant.ir('enviados') }, B('env'), pend ? ` (${pend})` : ''),
        h('button', { class: 'tile k-mis', onclick: () => Pant.ir('mis') }, B('mis')),
        h('button', { class: 'tile k-prod', onclick: () => Pant.ir('productos') }, B('prod')),
        h('button', { class: 'tile k-cli', onclick: () => Pant.ir('clientes') }, B('cli')),
        h('button', { class: 'tile k-ofe', onclick: () => Pant.ir('ofertas') }, B('ofe')),
        h('button', { class: 'tile k-lis', onclick: () => Pant.ir('listaPrecios') }, B('lis')),
        h('button', { class: 'tile k-stk', onclick: () => Stock.entrar() }, B('stk'))));
  },

  elegirCliente(main) {
    titulo('Paso 1: el cliente');
    const lista = h('div');
    const cf = vivos(S.clientes).find((c) => c.codigo === '0');
    let filtro = '';
    const draw = (v) => {
      filtro = v || '';
      lista.innerHTML = '';
      const ws = norm(filtro).split(/\s+/).filter(Boolean);
      const cs = vivos(S.clientes).filter((c) => c.codigo !== '0' && ws.every((w) => norm(c.nombre + ' ' + (c.direccion || '') + ' ' + (c.telefono || '')).includes(w)))
        .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre))).slice(0, 100);
      if (!cs.length) {
        lista.append(h('div', { class: 'vacio' }, filtro ? `No hay ningún cliente que se llame "${filtro}".` : 'Todavía no hay clientes cargados.'));
        lista.append(h('button', { class: 'btn ok', onclick: () => Pant.ir('clienteNuevo', { paraPedido: true, nombre: filtro }) }, filtro ? `➕ Cargar "${filtro.toUpperCase()}" como cliente nuevo` : '➕ Cargar un cliente nuevo'));
      }
      cs.forEach((c) => { const s = saldoCliente(c.id); lista.append(h('div', { class: 'item', onclick: () => Pant.ir('clienteOk', c.id, true) },
        h('div', { class: 'd' }, h('b', null, c.nombre), h('small', null, c.direccion || c.telefono || '')),
        h('div', { class: 'p' }, s > 0.009 ? h('small', { class: 'rojo' }, 'Debe ' + money(s)) : h('small', null, 'Elegir ›')))); });
      return cs;
    };
    const bus = buscador('Escribí el nombre del cliente…', draw, (v) => { const cs = draw(v); if (cs.length === 1) Pant.ir('clienteOk', cs[0].id, true); });
    add(main,
      h('p', { class: 'muted' }, 'Primero elegí a quién le tomás el pedido. Después buscás los productos.'),
      h('div', { class: 'buscar' }, bus),
      h('div', { class: 'f2' },
        h('button', { class: 'btn azul chico', onclick: () => Pant.ir('clienteNuevo', { paraPedido: true, nombre: filtro }) }, '➕ Cliente nuevo'),
        cf ? h('button', { class: 'btn chico', onclick: () => { Borrador.nuevo(cf); Pant.ir('pedido', null, true); } }, '🧾 Sin cliente') : null),
      h('div', { style: 'height:10px' }), lista);
    draw('');
  },

  clienteOk(main, id) {
    const c = S.clientes[id]; if (!c) { Pant.atras(); return; }
    titulo('Nuevo pedido');
    const ult = vivos(S.pedidos).filter((p) => p.cliente_id === id && p.estado !== 'ANULADO').sort((a, b) => (a.fecha < b.fecha ? 1 : -1))[0];
    add(main, tarjetaCliente(c),
      h('button', { class: 'btn ok', onclick: () => { Borrador.nuevo(c); Pant.ir('pedido', null, true); } }, '📝 Empezar pedido'),
      ult ? h('button', { class: 'btn azul', onclick: () => {
        Borrador.nuevo(c);
        const cant = {}; for (const i of itemsDe(ult)) if (i.articulo_id && S.arts[i.articulo_id]) cant[i.articulo_id] = (cant[i.articulo_id] || 0) + num(i.cant);
        for (const [aid, n] of Object.entries(cant)) Borrador.agregar(S.arts[aid], n);
        toast('Copiado el pedido del ' + fmtDate(ult.fecha) + ': ajustá las cantidades'); Pant.ir('pedido', null, true);
      } }, '🔁 Repetir el último pedido (' + fmtDate(ult.fecha) + ')') : null);
  },

  /* Hoja de pedido: la lista completa de productos; se toca uno, se pone la cantidad y vuelve a la lista */
  pedido(main) {
    const b = Borrador.load(); if (!b) { Pant.inicio(); return; }
    const c = S.clientes[b.cliente_id] || { id: b.cliente_id, nombre: b.cliente_nombre };
    titulo(b.editando ? 'Cambiar pedido' : 'Hoja de pedido');
    const lista = h('div', { class: 'lista-p' });
    const barra = h('div', { class: 'barra-ped' });
    let filtro = '';
    const cantDe = (id) => { const l = b.lineas.find((x) => x.articulo_id === id); return l ? l.cant : 0; };
    const fila = (a) => {
      const n = cantDe(a.id);
      const d = disponible(a, b.id);
      const of = Ofertas.de(a);
      return h('div', { class: 'fp' + (n ? ' sel' : ''), onclick: () => elegir(a) },
        h('span', { class: 'fp-chk' }, n ? qty(n) : ''),
        Fotos.cuadro(a, () => { if (lista.isConnected) dibujarLista(); }),
        h('div', { class: 'fp-d' }, h('b', null, a.descripcion), a.marca ? h('small', { class: 'fp-m' }, a.marca) : null, of.length ? h('span', { class: 'fp-of' }, '🏷 ' + of.join(' · ')) : null),
        h('div', { class: 'fp-p' }, h('b', null, money(a.precio) + (porKg(a) ? '/kg' : '')), d > 0 ? h('small', { class: 'hay' }, 'Hay ' + qty(d)) : h('small', { class: 'rojo' }, 'SIN STOCK')));
    };
    const dibujarLista = () => {
      lista.innerHTML = '';
      if (!filtro) {
        const cbs = Ofertas.activas().filter((o) => Ofertas.esCombo(o));
        if (cbs.length) {
          lista.append(h('div', { class: 'grupo', style: 'margin:12px 12px 6px' }, '🎁 Combos'));
          cbs.forEach((o) => { const t = tarjetaCombo(o, () => Combos.agregar(o, () => { dibujarLista(); dibujarBarra(); }), b.id); if (b.lineas.find((x) => x.combo_id === o.id)) t.classList.add('combo-sel'); lista.append(t); });
          lista.append(h('div', { class: 'grupo', style: 'margin:12px 12px 6px' }, 'Productos'));
        }
      }
      const r = filtro ? buscar(filtro, 400) : buscar('', 5000);
      if (!r.length) lista.append(h('div', { class: 'vacio' }, filtro ? 'No se encontró "' + filtro + '"' : 'Todavía no hay productos'));
      const frag = document.createDocumentFragment();
      r.forEach((a) => frag.append(fila(a)));
      lista.append(frag);
    };
    const dibujarBarra = () => {
      const calc = Borrador.calcular();
      barra.innerHTML = '';
      barra.append(h('div', { class: 'bp-t' }, h('small', null, b.lineas.length + ' producto(s)' + (calc.aPesar ? ' · ' + calc.aPesar + ' a pesar' : '')), h('b', null, money(calc.total))),
        h('button', { class: 'btn ok', disabled: !b.lineas.length, onclick: () => Pant.ir('resumen') }, 'Ver y enviar ›'));
    };
    let yLista = 0;
    const elegir = async (a) => {
      if (!filtro) yLista = window.scrollY;
      const d = Math.max(0, disponible(a, b.id));
      const actual = cantDe(a.id);
      const l = b.lineas.find((x) => x.articulo_id === a.id);
      let v, kg = null;
      if (porKg(a)) { const r = await pedirCantKg(a, actual || 1, l ? l.kg : null, d); if (r == null) return; v = r.cant; kg = r.kg; }
      else { v = await pedirCantidad(a, actual || 1, d); if (v == null) return; }
      if (v <= 0) { if (l) b.lineas.splice(b.lineas.indexOf(l), 1); }
      else if (l) { l.cant = v; if (porKg(a)) l.kg = kg; } else b.lineas.push(porKg(a) ? { articulo_id: a.id, cant: v, kg } : { articulo_id: a.id, cant: v });
      Borrador.save();
      if (v > d) toast(`${a.descripcion}: hay ${qty(d)}, ${qty(v - d)} van SIN STOCK`, 'err'); else if (v > 0) toast('✔ ' + qty(v) + ' × ' + a.descripcion);
      // vuelve a la lista completa para seguir
      const volver = !!filtro;
      filtro = ''; bus.campo.value = ''; bus.verX && bus.verX();
      dibujarLista(); dibujarBarra();
      window.scrollTo(0, volver ? yLista : window.scrollY);
    };
    const bus = buscador('Buscar en la lista…', (v) => { filtro = v; dibujarLista(); window.scrollTo(0, 0); }, (v) => { const a = porCodigo(v); if (a) elegir(a); else bus.campo.blur(); });
    add(main, h('div', { class: 'cli-mini', onclick: () => Pant.ir('verCliente', c.id) }, '👤 ', h('b', null, c.nombre), saldoCliente(c.id) > 0.009 ? h('span', { class: 'rojo' }, ' · debe ' + money(saldoCliente(c.id))) : ''),
      h('div', { class: 'buscar' }, bus, h('button', { class: 'cam', onclick: () => Camara.leer((cod) => { const a = porCodigo(cod); if (a) elegir(a); else toast('No está cargado: ' + cod, 'err'); }) }, '📷')),
      h('div', { class: 'muted', style: 'margin:0 2px 6px' }, 'Tocá un producto y poné la cantidad.'),
      lista, barra);
    dibujarLista(); dibujarBarra();
    Fotos.cargar().then(() => { if (lista.isConnected) dibujarLista(); return Fotos.sincronizar(); }).then((hubo) => { if (hubo && lista.isConnected) dibujarLista(); });
  },

  /* Lo que lleva el pedido, para revisar y enviar */
  resumen(main) {
    const b = Borrador.load(); if (!b) { Pant.inicio(); return; }
    const c = S.clientes[b.cliente_id] || { id: b.cliente_id, nombre: b.cliente_nombre };
    titulo('Revisar pedido');
    const lineas = h('div'); const pie = h('div', { class: 'pie' });
    const notas = h('textarea', { rows: 2, placeholder: 'Notas para el pedido (opcional)', oninput: (e) => { b.notas = e.target.value; Borrador.save(); } }); notas.value = b.notas || '';
    // cómo va a pagar el cliente: va adelante de las notas, así en la compu (Pedidos recibidos) ya lo saben
    const fpago = h('div', { class: 'formas pago-ped' });
    const pintarPago = () => { fpago.innerHTML = ''; PAGOS_PEDIDO.forEach(([k, txt]) => fpago.append(h('button', { type: 'button', class: (b.pago === k ? 'on' : '') + (k === 'CTA. CORRIENTE' ? ' ancho' : ''), onclick: () => { b.pago = k; Borrador.save(); pintarPago(); } }, txt))); };
    pintarPago();
    const dibujar = () => {
      lineas.innerHTML = '';
      const calc = Borrador.calcular();
      if (!b.lineas.length) lineas.append(h('div', { class: 'vacio' }, 'El pedido está vacío'));
      b.lineas.forEach((l, idx) => {
        if (l.combo_id) {
          const o = S.ofertas[l.combo_id]; if (!o) return;
          const it = calc.items.find((i) => i.combo_id === o.id);
          const menos = h('button', { class: 'qb', onclick: () => { if (l.cant > 1) l.cant = round2(l.cant - 1); else b.lineas.splice(idx, 1); Borrador.save(); dibujar(); } }, '−');
          const mas = h('button', { class: 'qb', onclick: () => { l.cant = round2(l.cant + 1); Borrador.save(); dibujar(); } }, '+');
          lineas.append(h('div', { class: 'linea' }, h('div', { class: 'ld' }, h('b', null, '🎁 ' + String(o.nombre).toUpperCase()), h('small', null, Ofertas.textoCombo(o).replace(/^Combo: /, '') + ' · ' + money(Ofertas.precioCombo(o)) + ' c/u')),
            h('div', { class: 'lq' }, menos, h('span', { class: 'qn' }, qty(l.cant)), mas), h('div', { class: 'ls' }, money(it ? it.subtotal : 0))));
          return;
        }
        const a = S.arts[l.articulo_id]; if (!a) return;
        const its = calc.items.filter((i) => i.articulo_id === a.id);
        const conSt = its.find((i) => !i.sin_stock), sinSt = its.find((i) => i.sin_stock);
        const menos = h('button', { class: 'qb', onclick: () => { if (l.cant > 1) l.cant = round2(l.cant - 1); else b.lineas.splice(idx, 1); Borrador.save(); dibujar(); } }, '−');
        const mas = h('button', { class: 'qb', onclick: () => { l.cant = round2(l.cant + 1); Borrador.save(); dibujar(); } }, '+');
        const n = h('span', { class: 'qn', onclick: async () => {
          const hay = Math.max(0, disponible(a, b.id));
          if (porKg(a)) { const r = await pedirCantKg(a, l.cant, l.kg, hay); if (r == null) return; if (r.cant <= 0) b.lineas.splice(idx, 1); else { l.cant = r.cant; l.kg = r.kg; } }
          else { const v = await pedirCantidad(a, l.cant, hay); if (v == null) return; if (v <= 0) b.lineas.splice(idx, 1); else l.cant = v; }
          Borrador.save(); dibujar(); } }, qty(l.cant));
        lineas.append(h('div', { class: 'linea' },
          h('div', { class: 'ld' }, h('b', null, a.descripcion), h('small', null, porKg(a) ? money(a.precio) + ' el kg' + (num(l.kg) > 0 ? ' · ⚖️ ' + kgTxt(l.kg) : ' · falta el peso (tocá la cantidad)') : money(a.precio) + ' c/u'),
            conSt && conSt.oferta ? h('span', { class: 'oferta' }, '🏷 ' + conSt.oferta) : null,
            sinSt ? h('span', { class: 'rojo', style: 'display:block;font-size:13px' }, `⚠ Hay ${qty(Math.max(0, disponible(a, b.id)))}: ${qty(sinSt.cant)} van SIN STOCK`) : null),
          h('div', { class: 'lq' }, menos, n, mas),
          h('div', { class: 'ls' }, conSt && conSt.a_pesar ? h('small', { class: 'pend' }, 'a pesar') : money(conSt ? conSt.subtotal : 0))));
      });
      pie.innerHTML = '';
      pie.append(h('div', { class: 'tot' }, h('span', null, b.lineas.length + ' producto(s)' + (calc.aPesar ? ' · ' + calc.aPesar + ' a pesar' : '')), h('b', null, money(calc.total))));
    };
    const enviar = () => {
      const calc = Borrador.calcular();
      if (!calc.items.length) { toast('El pedido está vacío', 'err'); return; }
      if (!b.pago) { toast('Elegí cómo va a pagar el cliente', 'err'); fpago.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
      const viejo = S.pedidos[b.id];
      const numero = viejo && viejo.numero ? viejo.numero : Math.max(0, ...vivos(S.pedidos).map((p) => num(p.numero))) + 1;
      const p = { id: b.id, numero, fecha: viejo ? viejo.fecha : isoNow(), cliente_id: c.id, cliente_nombre: c.nombre, vendedor: Vend.nombre(), items: calc.items, total: calc.total, estado: 'PENDIENTE', notas: pagoEnNotas(b.pago, b.notas), venta_id: null, upd: Date.now(), del: 0 };
      S.pedidos[p.id] = p; S.save('pedidos'); Mios.add(p.id);
      Sync.subir('pedidos', [p]);
      Borrador.p = null; Borrador.save();
      Pant.pila = [{ nombre: 'inicio' }];
      Pant.mostrar({ nombre: 'enviado', arg: p.id });
    };
    add(main, h('div', { class: 'cli-mini' }, '👤 ', h('b', null, c.nombre)),
      h('button', { class: 'btn azul chico', onclick: () => Pant.atras() }, '➕ Agregar más productos'),
      h('div', { style: 'height:10px' }), lineas,
      h('div', { class: 'card pago-card' }, h('b', null, '💳 ¿Cómo va a pagar?'), fpago), notas, pie,
      h('button', { class: 'btn ok', onclick: enviar }, b.editando ? '📤 Guardar cambios del pedido' : '📤 Enviar pedido'));
    dibujar();
  },

  /* Cobranza: el vendedor cobra una deuda y la compu la descuenta sola */
  cobranza(main) {
    titulo('Cobranza');
    const lista = h('div');
    const draw = (v) => {
      lista.innerHTML = '';
      const ws = norm(v || '').split(/\s+/).filter(Boolean);
      const cs = vivos(S.clientes).filter((c) => c.codigo !== '0' && saldoCliente(c.id) > 0.009 && ws.every((w) => norm(c.nombre + ' ' + (c.direccion || '')).includes(w)))
        .sort((a, b) => saldoCliente(b.id) - saldoCliente(a.id));
      if (!cs.length) lista.append(h('div', { class: 'vacio' }, v ? 'Ningún cliente con deuda se llama así' : '🎉 Ningún cliente debe nada'));
      cs.forEach((c) => lista.append(h('div', { class: 'item', onclick: () => Pant.ir('cobrar', c.id) },
        h('div', { class: 'd' }, h('b', null, c.nombre), h('small', null, c.direccion || c.telefono || '')),
        h('div', { class: 'p' }, h('span', { class: 'rojo' }, money(saldoCliente(c.id))), h('small', null, 'Cobrar ›')))));
    };
    const bus = buscador('Buscar cliente…', draw, () => bus.campo.blur());
    const mias = vivos(S.cobranzas).filter((x) => x.vendedor === Vend.nombre() && String(x.fecha).slice(0, 10) === today());
    add(main, h('p', { class: 'muted' }, 'Clientes que deben plata. Tocá uno para registrar lo que te paga.'),
      h('div', { class: 'buscar' }, bus), lista,
      mias.length ? h('div', { class: 'grupo' }, 'Lo que cobraste hoy: ' + money(mias.reduce((t, x) => t + num(x.monto), 0))) : null,
      mias.map((x) => h('div', { class: 'item' }, h('div', { class: 'd' }, h('b', null, x.cliente_nombre), h('small', null, String(x.fecha).slice(11, 16) + ' · ' + x.forma)),
        h('div', { class: 'p' }, money(x.monto), h('small', { class: x.estado === 'APLICADA' ? 'hay' : 'pend' }, x.estado === 'APLICADA' ? '✔ En la compu' : '⏳ Enviando')))));
    draw('');
  },

  cobrar(main, id) {
    const c = S.clientes[id]; if (!c) { Pant.atras(); return; }
    titulo('Cobrar');
    const debe = saldoCliente(id);
    const monto = h('input', { type: 'text', inputmode: 'decimal', value: String(debe).replace('.', ','), class: 'grande-in' });
    const formas = ['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'];
    let forma = 'EFECTIVO';
    const fb = h('div', { class: 'formas' }, formas.map((f) => h('button', { class: f === forma ? 'on' : '', onclick: (e) => { forma = f; fb.querySelectorAll('button').forEach((x) => x.classList.remove('on')); e.target.classList.add('on'); } }, f)));
    const registrar = async () => {
      const m = round2(num(monto.value));
      if (m <= 0) { toast('Poné cuánto te pagó', 'err'); return; }
      if (!(await preguntar(`¿Registrar que ${c.nombre} pagó ${money(m)} en ${forma.toLowerCase()}?`, 'Registrar', 'Volver'))) return;
      const cb = { id: uuid(), fecha: isoNow(), cliente_id: c.id, cliente_nombre: c.nombre, vendedor: Vend.nombre(), monto: m, forma, estado: 'PENDIENTE', aplicada: '', notas: '', upd: Date.now(), del: 0 };
      S.cobranzas[cb.id] = cb; S.save('cobranzas');
      Sync.subir('cobranzas', [cb]);
      const queda = saldoCliente(c.id);
      Pant.pila = [{ nombre: 'inicio' }];
      Pant.mostrar({ nombre: 'cobrado', arg: { id: cb.id, queda } });
    };
    add(main, tarjetaCliente(c),
      h('div', { class: 'card' }, f('¿Cuánto te pagó?', monto), h('div', { class: 'muted', style: 'margin:-4px 0 10px' }, 'Debe ' + money(debe) + '. Si paga una parte, poné solo lo que te dio.'),
        h('label', { class: 'muted' }, 'Cómo pagó'), fb,
        h('button', { class: 'btn ok', onclick: registrar }, '✔ Registrar cobro')));
  },

  cobrado(main, arg) {
    const cb = S.cobranzas[arg.id]; titulo('Cobro registrado');
    const c = S.clientes[cb.cliente_id] || {};
    const txt = `Hola ${cb.cliente_nombre}! Recibimos tu pago de ${money(cb.monto)} (${cb.forma.toLowerCase()}) el ${fmtDate(cb.fecha)}. ` + (arg.queda > 0.009 ? `Queda un saldo de ${money(arg.queda)}.` : 'Tu cuenta quedó en cero.') + ' ¡Gracias!';
    add(main, h('div', { class: 'logo' }, '💵'),
      h('div', { class: 'card', style: 'text-align:center' }, h('b', { style: 'font-size:19px' }, cb.cliente_nombre + ' pagó'), h('div', { class: 'grande', style: 'margin-top:6px' }, money(cb.monto)),
        h('div', { class: arg.queda > 0.009 ? 'sug alerta' : 'sug' }, arg.queda > 0.009 ? 'Queda debiendo ' + money(arg.queda) : '✔ La deuda quedó saldada'),
        h('p', { class: 'muted' }, 'Se manda a la compu: ahí se descuenta de la cuenta del cliente y se suma a la caja.')),
      h('button', { class: 'btn wa', onclick: () => wa(c.telefono, txt) }, '💬 Mandarle el recibo por WhatsApp'),
      h('button', { class: 'btn', onclick: () => Pant.inicio() }, 'Volver al inicio'));
  },

  enviado(main, id) {
    const p = S.pedidos[id]; titulo('Pedido enviado');
    const c = S.clientes[p.cliente_id] || {};
    const sin = itemsDe(p).filter((i) => i.sin_stock);
    const txt = `Hola ${p.cliente_nombre}! Te confirmo el pedido Nº ${p.numero}:\n` + itemsDe(p).map((i) => `• ${cantTxt(i)} x ${i.descripcion}${i.sin_stock ? ' (sin stock por ahora)' : (i.a_pesar ? ' (se pesa al armar)' : ' ' + money(i.subtotal))}`).join('\n') + `\nTotal: ${money(p.total)}\nGracias!`;
    add(main, h('div', { class: 'logo' }, '✅'),
      h('div', { class: 'card', style: 'text-align:center' }, h('b', { style: 'font-size:19px' }, 'Pedido Nº ' + p.numero + ' para ' + p.cliente_nombre), h('div', { class: 'grande', style: 'margin-top:8px' }, money(p.total)),
        sin.length ? h('div', { class: 'sug alerta' }, sin.length + ' producto(s) van SIN STOCK') : null,
        h('p', { class: 'muted' }, 'Llega a la compu en "Pedidos recibidos". Si no hay señal, se manda solo cuando vuelva.')),
      h('button', { class: 'btn wa', onclick: () => compartirPedido(p) }, '💬 Mandárselo al cliente por WhatsApp'),
      h('button', { class: 'btn ok', onclick: () => Pant.ir('elegirCliente', null, true) }, '➕ Otro pedido'),
      h('button', { class: 'btn', onclick: () => Pant.inicio() }, 'Volver al inicio'));
  },

  mis(main) {
    titulo('Mis pedidos');
    const mios = Mios.get();
    const ps = vivos(S.pedidos).filter((p) => esMio(p, mios)).sort((a, b) => (a.fecha < b.fecha ? 1 : -1)).slice(0, 200);
    if (!ps.length) { add(main, h('div', { class: 'vacio' }, 'Todavía no tomaste pedidos')); return; }
    const est = { PENDIENTE: ['⏳ Pendiente', 'pend'], FACTURADO: ['✔ Facturado', 'okc'], ANULADO: ['✖ Anulado', 'anul'] };
    ps.forEach((p) => main.append(h('div', { class: 'item', onclick: () => Pant.ir('verPedido', p.id) },
      h('div', { class: 'd' }, h('b', null, 'Nº ' + p.numero + ' · ' + p.cliente_nombre), h('small', null, fmtDate(p.fecha) + ' ' + String(p.fecha).slice(11, 16) + (p.srv ? '' : ' · ⏳ sin enviar todavía'))),
      h('div', { class: 'p' }, money(p.total), h('small', { class: (est[p.estado] || [])[1] }, (est[p.estado] || [p.estado])[0])))));
  },

  /* Los pedidos que todavía no se facturaron en la compu: se van de esta lista cuando los pasan a facturación */
  enviados(main) {
    titulo('Pedidos enviados');
    const mios = Mios.get();
    const ps = vivos(S.pedidos).filter((p) => esMio(p, mios) && p.estado === 'PENDIENTE').sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
    add(main, h('p', { class: 'muted' }, 'Los que todavía no se facturaron en la compu. Cuando los pasan a facturación se van de acá; siguen en "Mis pedidos".'));
    if (!ps.length) { add(main, h('div', { class: 'vacio' }, 'No hay pedidos esperando: ya se facturaron todos 👍')); return; }
    ps.forEach((p) => main.append(h('div', { class: 'item', onclick: () => Pant.ir('verPedido', p.id) },
      h('div', { class: 'd' }, h('b', null, 'Nº ' + p.numero + ' · ' + p.cliente_nombre), h('small', null, fmtDate(p.fecha) + ' ' + String(p.fecha).slice(11, 16) + (p.srv ? ' · ✔ enviado' : ' · ⏳ sin enviar todavía'))),
      h('div', { class: 'p' }, money(p.total), h('small', { class: 'pend' }, '⏳ Pendiente')))));
  },

  verPedido(main, id) {
    const p = S.pedidos[id]; if (!p) { Pant.atras(); return; }
    titulo('Pedido Nº ' + p.numero);
    const c = S.clientes[p.cliente_id] || {};
    add(main, h('div', { class: 'card' }, h('b', null, p.cliente_nombre), h('div', { class: 'muted' }, fmtDate(p.fecha) + ' · ' + p.estado + ' · ' + (p.vendedor || ''))),
      h('div', { class: 'card' }, h('table', null, itemsDe(p).map((i) => h('tr', null, h('td', null, cantTxt(i) + ' x ' + i.descripcion, i.oferta ? h('div', { class: 'oferta' }, '🏷 ' + i.oferta) : null), h('td', { class: 'n' }, i.sin_stock ? h('b', { class: 'rojo' }, 'SIN STOCK') : (i.a_pesar ? 'a pesar' : money(i.subtotal)))))),
        h('div', { class: 'tot' }, h('span', null, 'Total'), h('b', null, money(p.total))), p.notas ? h('p', { class: 'muted' }, 'Notas: ' + p.notas) : null),
      p.estado === 'PENDIENTE' ? h('button', { class: 'btn azul', onclick: () => {
        const pn = pagoDeNotas(p.notas);
        Borrador.p = { id: p.id, cliente_id: p.cliente_id, cliente_nombre: p.cliente_nombre, notas: pn.notas, pago: pn.pago, editando: true, lineas: [] };
        const cant = {}, kgs = {}; for (const i of itemsDe(p)) if (i.articulo_id) { cant[i.articulo_id] = (cant[i.articulo_id] || 0) + num(i.cant); if (num(i.kg) > 0) kgs[i.articulo_id] = (kgs[i.articulo_id] || 0) + num(i.kg); }
        Borrador.p.lineas = Object.entries(cant).map(([articulo_id, n]) => (kgs[articulo_id] ? { articulo_id, cant: n, kg: Math.round(kgs[articulo_id] * 1000) / 1000 } : { articulo_id, cant: n }));
        for (const i of itemsDe(p)) if (i.combo_id) Borrador.p.lineas.push({ combo_id: i.combo_id, cant: num(i.cant) }); Borrador.save();
        Pant.ir('pedido');
      } }, '✏️ Cambiar el pedido') : null,
      h('button', { class: 'btn wa', onclick: () => compartirPedido(p) }, '💬 Mandar por WhatsApp'),
      p.estado === 'PENDIENTE' ? h('button', { class: 'btn chico', onclick: async () => { if (!(await preguntar('¿Anular este pedido?', 'Anular', 'No'))) return; if (!(await Stock.verificar('anular el pedido'))) return; const o = Object.assign({}, p, { estado: 'ANULADO', upd: Date.now() }); S.pedidos[p.id] = o; S.save('pedidos'); Sync.subir('pedidos', [o]); toast('Pedido anulado'); Pant.atras(); } }, '✖ Anular pedido') : null);
  },

  productos(main) {
    titulo('Productos');
    const lista = h('div', { class: 'lista-az' });
    const bus = buscador('Buscar producto…', () => draw()); const q = bus.campo;
    const az = barraAZ(main, lista);
    const draw = () => {
      lista.innerHTML = '';
      const r = buscar(q.value.trim(), Infinity); // la lista completa, en orden alfabético
      if (!r.length) lista.append(h('div', { class: 'vacio' }, q.value ? 'No se encontró nada' : 'Todavía no hay productos'));
      r.forEach((a) => { const it = itemArt(a, null); it.prepend(Fotos.cuadro(a, () => { if (lista.isConnected) draw(); })); it.dataset.letra = letraAZ(a); lista.append(it); });
      az();
    };
    add(main, h('div', { class: 'buscar' }, bus, h('button', { class: 'cam', onclick: () => Camara.leer((c) => { q.value = c; draw(); }) }, '📷')),
      h('p', { class: 'muted' }, '"Hay" = lo que se puede ofrecer: el stock menos lo que ya está pedido y sin entregar.'), lista);
    draw();
    Fotos.cargar().then(() => { if (lista.isConnected) draw(); return Fotos.sincronizar(); }).then((hubo) => { if (hubo && lista.isConnected) draw(); });
  },

  ofertas(main) {
    titulo('Ofertas y Combos');
    const todas = Ofertas.activas();
    const combos = todas.filter((o) => Ofertas.esCombo(o)), os = todas.filter((o) => !Ofertas.esCombo(o));
    const conPromo = artsVivos().filter((a) => Ofertas.de(a).length);
    if (!todas.length && !conPromo.length) { add(main, h('div', { class: 'vacio' }, 'No hay ofertas vigentes hoy')); return; }
    if (combos.length) add(main, h('div', { class: 'grupo' }, '🎁 Combos (' + combos.length + ')'), combos.map((o) => tarjetaCombo(o)), h('p', { class: 'muted' }, 'Tocá un combo para agregarlo al pedido.'));
    os.forEach((o) => main.append(h('div', { class: 'card' }, h('b', null, '🏷 ' + o.nombre), h('div', { class: 'muted' }, o.hasta ? 'Hasta el ' + fmtDate(o.hasta) : 'Sin fecha de fin'))));
    if (conPromo.length) add(main, h('div', { class: 'grupo' }, 'Productos en oferta (' + conPromo.length + ')'), conPromo.map((a) => itemArt(a, null)));
  },

  clientes(main) {
    titulo('Clientes');
    const lista = h('div');
    const bus = buscador('Buscar cliente…', () => draw()); const q = bus.campo;
    const draw = () => {
      lista.innerHTML = '';
      const ws = norm(q.value).split(/\s+/).filter(Boolean);
      vivos(S.clientes).filter((c) => c.codigo !== '0' && ws.every((w) => norm(c.nombre + ' ' + (c.direccion || '')).includes(w))).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre))).slice(0, 150)
        .forEach((c) => { const s = saldoCliente(c.id); lista.append(h('div', { class: 'item', onclick: () => Pant.ir('verCliente', c.id) }, h('div', { class: 'd' }, h('b', null, c.nombre), h('small', null, c.direccion || c.telefono || '')), h('div', { class: 'p' }, s > 0.009 ? h('small', { class: 'rojo' }, 'Debe ' + money(s)) : ''))); });
    };
    add(main, h('div', { class: 'buscar' }, bus), h('button', { class: 'btn azul chico', onclick: () => Pant.ir('clienteNuevo', {}) }, '➕ Cliente nuevo'), h('div', { style: 'height:10px' }), lista);
    draw();
  },

  verCliente(main, id) {
    const c = S.clientes[id]; if (!c) { Pant.atras(); return; }
    titulo('Cliente');
    const ps = vivos(S.pedidos).filter((p) => p.cliente_id === id).sort((a, b) => (a.fecha < b.fecha ? 1 : -1)).slice(0, 10);
    add(main, tarjetaCliente(c),
      h('button', { class: 'btn ok', onclick: () => Pant.ir('clienteOk', c.id) }, '📝 Hacerle un pedido'),
      h('button', { class: 'btn chico', onclick: () => Pant.ir('clienteNuevo', { editar: c.id }) }, '✏️ Editar datos del cliente'),
      saldoCliente(c.id) > 0.009 ? h('button', { class: 'btn azul', onclick: () => Pant.ir('cobrar', c.id) }, '💵 Cobrar deuda') : null,
      c.telefono ? h('button', { class: 'btn wa', onclick: () => wa(c.telefono, 'Hola ' + c.nombre + '! ') }, '💬 WhatsApp') : null,
      c.telefono ? h('button', { class: 'btn chico', onclick: () => abrirLink('tel:' + String(c.telefono).replace(/[^\d+]/g, '')) }, '📞 Llamar') : null,
      ps.length ? h('div', { class: 'grupo' }, 'Últimos pedidos') : null,
      ps.map((p) => h('div', { class: 'item', onclick: () => Pant.ir('verPedido', p.id) }, h('div', { class: 'd' }, h('b', null, 'Nº ' + p.numero), h('small', null, fmtDate(p.fecha) + ' · ' + p.estado)), h('div', { class: 'p' }, money(p.total)))));
  },

  clienteNuevo(main, arg = {}) {
    const ed = arg.editar ? S.clientes[arg.editar] : null;
    titulo(ed ? 'Editar cliente' : 'Cliente nuevo');
    const nom = inp(ed ? ed.nombre : (arg.nombre || '').toUpperCase(), { placeholder: 'Nombre o comercio' }), dir = inp(ed ? ed.direccion : ''), tel = inp(ed ? ed.telefono : '', { type: 'tel', inputmode: 'tel' }), cuit = inp(ed ? ed.cuit : '', { inputmode: 'numeric' });
    add(main, h('div', { class: 'card' }, f('Nombre', nom), f('Dirección', dir), f('Teléfono / WhatsApp', tel), f('CUIT / DNI (opcional)', cuit),
      h('button', { class: 'btn ok', onclick: () => {
        if (!nom.value.trim()) { toast('Poné el nombre', 'err'); nom.focus(); return; }
        if (ed) {
          const c = Object.assign({}, ed, { nombre: nom.value.trim().toUpperCase(), direccion: dir.value.trim(), telefono: tel.value.trim(), cuit: cuit.value.trim(), upd: Date.now() });
          delete c.srv;
          S.clientes[c.id] = c; S.save('clientes'); Sync.subir('clientes', [c]);
          toast('Cliente actualizado ✔');
          Pant.atras();
          return;
        }
        const c = { id: uuid(), codigo: '', nombre: nom.value.trim().toUpperCase(), direccion: dir.value.trim(), telefono: tel.value.trim(), cuit: cuit.value.trim(), email: '', limite: 0, notas: 'Cargado desde el celular por ' + Vend.nombre(), upd: Date.now(), del: 0 };
        S.clientes[c.id] = c; S.save('clientes'); Sync.subir('clientes', [c]);
        toast('Cliente guardado ✔');
        if (arg.paraPedido) Pant.ir('clienteOk', c.id, true); else Pant.atras();
      } }, ed ? '💾 Guardar cambios' : '💾 Guardar cliente')));
    setTimeout(() => nom.focus(), 100);
  }
};


/* ---------- fotos de los productos (solo en el celular, para mostrarle el producto al cliente) ----------
   Cada foto se guarda en dos tamaños: una chiquita para la lista y una grande y nítida para verla en pantalla completa.
   En la nube: comercios/<cuenta>/fotos (las chiquitas) y comercios/<cuenta>/fotos_grandes (las grandes).
   En el celular quedan guardadas aparte (no ocupan el lugar de los datos), así se ven aunque no haya señal. */
const Fotos = {
  minis: {}, _db: null, _uid: '', _cb: null, _sync: false,
  _abrir() {
    if (this._db && this._uid === S.uid) return Promise.resolve(this._db);
    return new Promise((ok, mal) => {
      const r = indexedDB.open('fotos_' + S.uid, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('mini'); r.result.createObjectStore('grande'); };
      r.onsuccess = () => { this._db = r.result; this._uid = S.uid; ok(this._db); };
      r.onerror = () => mal(r.error);
    });
  },
  async _op(store, modo, fn) {
    const db = await this._abrir();
    return new Promise((ok, mal) => { const t = db.transaction(store, modo); const q = fn(t.objectStore(store)); t.oncomplete = () => ok(q && q.result); t.onerror = () => mal(t.error); });
  },
  async cargar() {
    if (this._uid === S.uid && Object.keys(this.minis).length) return;
    this.minis = {};
    try {
      const db = await this._abrir();
      await new Promise((ok) => { const t = db.transaction('mini'); t.objectStore('mini').openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { this.minis[c.key] = c.value; c.continue(); } }; t.oncomplete = ok; t.onerror = ok; });
    } catch (e) { console.error(e); }
  },
  /** Trae de la nube las fotos chiquitas nuevas (las que sacaron otros celulares) */
  async sincronizar() {
    if (!Nube.user || this._sync) return false;
    this._sync = true;
    try {
      await this.cargar();
      const k = S.k('fotosrv'); const desde = num(localStorage.getItem(k));
      const rows = await Nube.bajar('fotos', desde);
      if (!rows.length) return false;
      for (const r of rows) {
        if (num(r.del) || !r.mini) { delete this.minis[r.id]; await this._op('mini', 'readwrite', (s) => s.delete(r.id)); await this._op('grande', 'readwrite', (s) => s.delete(r.id)); }
        else if (this.minis[r.id] !== r.mini) { this.minis[r.id] = r.mini; await this._op('mini', 'readwrite', (s) => s.put(r.mini, r.id)); await this._op('grande', 'readwrite', (s) => s.delete(r.id)); }
      }
      localStorage.setItem(k, String(Math.max(desde, ...rows.map((r) => r.srv || 0))));
      return true;
    } catch (e) { console.error(e); return false; }
    finally { this._sync = false; }
  },
  sacar(a, cb) {
    if (!(window.Android && Android.sacarFoto)) { toast('Las fotos se sacan desde el celular', 'err'); return; }
    this._cb = cb; Android.sacarFoto(String(a.id));
  },
  /** La llama Android cuando la foto ya está sacada y achicada */
  async listo(id, mini, grande) {
    const cb = this._cb; this._cb = null;
    if (!id || !mini) return;
    const m = 'data:image/jpeg;base64,' + mini, g = 'data:image/jpeg;base64,' + grande;
    this.minis[id] = m;
    try { await this._op('mini', 'readwrite', (s) => s.put(m, id)); await this._op('grande', 'readwrite', (s) => s.put(g, id)); } catch (e) { console.error(e); }
    try {
      await FB.setDoc(FB.doc(Nube._col('fotos_grandes'), String(id)), { img: g, quien: Vend.nombre(), upd: Date.now() });
      await Nube.subir('fotos', [{ id: String(id), mini: m, del: 0, upd: Date.now() }]);
    } catch (e) { console.error(e); }
    toast('Foto guardada ✔');
    if (cb) cb();
  },
  error(msg) { this._cb = null; if (msg) toast(msg, 'err'); },
  async borrar(id) {
    delete this.minis[id];
    try { await this._op('mini', 'readwrite', (s) => s.delete(id)); await this._op('grande', 'readwrite', (s) => s.delete(id)); } catch (_) {}
    try { await Nube.subir('fotos', [{ id: String(id), mini: '', del: 1, upd: Date.now() }]); await FB.setDoc(FB.doc(Nube._col('fotos_grandes'), String(id)), { img: '', upd: Date.now() }); } catch (e) { console.error(e); }
  },
  /** La foto grande: primero la del celular; si no está, la baja de la nube y la guarda */
  async grande(id) {
    try { const g = await this._op('grande', 'readonly', (s) => s.get(id)); if (g) return g; } catch (_) {}
    try {
      const d = await FB.getDoc(FB.doc(Nube._col('fotos_grandes'), String(id)));
      const g = d.exists() ? d.data().img : '';
      if (g) { try { await this._op('grande', 'readwrite', (s) => s.put(g, id)); } catch (_) {} return g; }
    } catch (e) { console.error(e); }
    return '';
  },
  /** Muestra la foto en pantalla completa (se cierra tocando) */
  async ver(a) {
    const img = h('img', { class: 'foto-g', src: this.minis[a.id], alt: '' });
    const fondo = h('div', { class: 'foto-fondo', onclick: () => fondo.remove() },
      h('div', { class: 'foto-t' }, h('b', null, a.descripcion || ''), h('span', null, money(a.precio))),
      img);
    document.body.append(fondo);
    const g = await this.grande(a.id);
    if (g) img.src = g; else if (!navigator.onLine) toast('Sin señal: la foto grande se ve cuando vuelva');
  },
  /** El cuadradito de la foto que va a la izquierda de cada producto */
  cuadro(a, redibujar) {
    const mini = this.minis[a.id];
    if (!mini) return h('button', { type: 'button', class: 'foto-btn', 'aria-label': 'Sacar foto', onclick: (e) => { e.stopPropagation(); this.sacar(a, redibujar); } }, '📷');
    let t = null, largo = false;
    const el = h('img', { class: 'foto-mini', src: mini, alt: '' });
    const opciones = async () => {
      const r = await dialogo(a.descripcion || 'Foto', null, [['🗑 Borrar foto', 'borrar', ''], ['📷 Sacar otra', 'otra', 'ok'], ['Cancelar', null, '']]);
      if (r === 'otra') this.sacar(a, redibujar);
      else if (r === 'borrar' && await preguntar('¿Borrar la foto de ' + (a.descripcion || 'este producto') + '?', 'Borrar', 'No')) { await this.borrar(a.id); redibujar(); }
    };
    el.addEventListener('touchstart', () => { largo = false; t = setTimeout(() => { largo = true; opciones(); }, 600); }, { passive: true });
    ['touchend', 'touchmove', 'touchcancel'].forEach((ev) => el.addEventListener(ev, () => clearTimeout(t), { passive: true }));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('click', (e) => { e.stopPropagation(); if (largo) { largo = false; return; } this.ver(a); });
    return el;
  }
};
window.Fotos = Fotos;


/* ---------- lista de precios en PDF para mandar por WhatsApp a los clientes elegidos ---------- */
const ListaP = {
  sel: new Set(), hechos: new Set(),
  datos() {
    const m = S.meta || {};
    const items = artsVivos().filter((a) => num(a.precio) > 0).map((a) => {
      const ofs = Ofertas.de(a);
      const b = Ofertas.mejor(a, 1, num(a.precio));
      return { r: String(a.rubro || ''), d: String(a.descripcion || ''), m: String(a.marca || ''), p: money(a.precio) + (porKg(a) ? ' el kg' : ''), po: b ? money(b.subtotal) + (porKg(a) ? ' el kg' : '') : '', of: ofs.join(' · ') };
    });
    items.sort((x, y) => ((x.r || '~').localeCompare(y.r || '~')) || x.d.localeCompare(y.d));
    return { empresa: String(m.empresa_nombre || 'MI COMERCIO').toUpperCase(), linea: [m.empresa_dir, m.empresa_tel ? 'WhatsApp ' + m.empresa_tel : ''].filter(Boolean).join(' · '), fecha: fmtDate(today()), items };
  },
  armar() {
    if (!(window.Android && Android.armarListaPdf)) { toast('La lista se arma desde el celular', 'err'); return false; }
    const d = this.datos();
    if (!d.items.length) { toast('No hay productos con precio', 'err'); return false; }
    const r = Android.armarListaPdf(JSON.stringify(d));
    if (r !== 'ok') { toast('No se pudo armar la lista: ' + r, 'err'); return false; }
    this.hechos = new Set();
    return true;
  },
  texto() { const m = S.meta || {}; return 'Hola! Te paso la lista de precios actualizada' + (m.empresa_nombre ? ' de ' + m.empresa_nombre : '') + ' (' + fmtDate(today()) + '). Cualquier pedido, avisame 👍'; }
};

/* ---------- control de stock desde el celular (con clave) ---------- */
const Stock = {
  abierto: false,
  async hash(t) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('fp-stock:' + S.uid + ':' + String(t).trim()));
    return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');
  },
  clave() { return (S.meta || {}).clave_stock || ''; },
  guardarClave(hh) {
    S.meta = Object.assign({}, S.meta, { clave_stock: hh });
    try { localStorage.setItem(S.k('meta'), JSON.stringify(S.meta)); } catch (_) {}
    Nube.guardarMeta({ clave_stock: hh }).catch((e) => console.error(e));
  },
  async crear(tit) {
    const a = await pedirTexto(tit || 'Creá la clave de Control de stock', '', 'password');
    if (a == null) return false;
    if (String(a).trim().length < 4) { toast('La clave tiene que tener al menos 4 números o letras', 'err'); return false; }
    const b = await pedirTexto('Repetí la clave', '', 'password');
    if (b == null) return false;
    if (String(a).trim() !== String(b).trim()) { toast('Las dos claves no coinciden. Probá de nuevo', 'err'); return false; }
    this.guardarClave(await this.hash(a));
    toast('Clave guardada ✔');
    return true;
  },
  /** Si se olvidaron la clave: con la clave de la cuenta del comercio (la que se usó para conectar el celular) se crea otra */
  async olvide() {
    const p = await pedirTexto('Clave de la cuenta del comercio (' + ((Nube.user && Nube.user.email) || '') + ')', '', 'password');
    if (p == null) return;
    try {
      const cfg = window.FIREBASE_CONFIG || {};
      const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(cfg.apiKey), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: Nube.user.email, password: p, returnSecureToken: false }) });
      if (!r.ok) { toast('Clave de la cuenta incorrecta', 'err'); return; }
    } catch (_) { toast('Sin internet: para esto hace falta conexión', 'err'); return; }
    if (await this.crear('Nueva clave de Control de stock')) { this.abierto = true; Pant.ir('controlStock'); }
  },
  /** La misma clave de seguridad sirve para todo lo que la pida en el celular: control de stock, anular pedidos y lo que se agregue */
  async verificar(accion) {
    if (!this.clave()) {
      if (!(await preguntar('Para ' + accion + ' hace falta la clave de seguridad y todavía no hay una. ¿La creás ahora? Es la misma para todos los celulares y para todo lo que pida clave.', 'Crear clave', 'Volver'))) return false;
      return this.crear('Creá la clave de seguridad');
    }
    const p = await pedirTexto('Clave de seguridad para ' + accion, '', 'password');
    if (p == null) return false;
    if (await this.hash(p) !== this.clave()) { toast('Clave incorrecta', 'err'); return false; }
    return true;
  },
  async cambiarClave() {
    if (!this.clave()) { await this.crear('Creá la clave de seguridad'); return; }
    const act = await pedirTexto('Clave de seguridad actual', '', 'password');
    if (act == null) return;
    if (await this.hash(act) !== this.clave()) { toast('Clave incorrecta', 'err'); return; }
    await this.crear('Nueva clave de seguridad');
  },
  async entrar() {
    if (this.abierto) { Pant.ir('controlStock'); return; }
    if (!this.clave()) {
      if (!(await preguntar('Control de stock todavía no tiene clave. ¿La creás ahora? Va a ser la misma para todos los celulares.', 'Crear clave', 'Volver'))) return;
      if (await this.crear()) { this.abierto = true; Pant.ir('controlStock'); }
      return;
    }
    const i = h('input', { type: 'password', autocomplete: 'off' });
    const CAMBIAR = '\u0001cambiar', OLVIDE = '\u0001olvide';
    const cuerpo = h('div', null, i, h('div', { class: 'f2', style: 'margin-top:8px' },
      h('button', { type: 'button', class: 'btn chico', onclick: () => { i.value = CAMBIAR; caja().querySelector('.dlg-b .ok').click(); } }, '🔑 Cambiar clave'),
      h('button', { type: 'button', class: 'btn chico', onclick: () => { i.value = OLVIDE; caja().querySelector('.dlg-b .ok').click(); } }, '❓ Me la olvidé')));
    const caja = () => i.closest('.dlg');
    const r = await dialogo('Clave de Control de stock', cuerpo, [['Cancelar', null, ''], ['Entrar', () => i.value, 'ok']]);
    if (r == null) return;
    if (r === OLVIDE) { await this.olvide(); return; }
    if (r === CAMBIAR) {
      const act = await pedirTexto('Clave actual', '', 'password');
      if (act == null) return;
      if (await this.hash(act) !== this.clave()) { toast('Clave incorrecta', 'err'); return; }
      if (await this.crear('Nueva clave')) { this.abierto = true; Pant.ir('controlStock'); }
      return;
    }
    if (await this.hash(r) !== this.clave()) { toast('Clave incorrecta', 'err'); return; }
    this.abierto = true;
    Pant.ir('controlStock');
  },
  /** Ventanita para cargar lo que se contó de un producto (los que se venden por peso, en kilos) */
  async contar(a, redibujar) {
    const kg = porKg(a);
    const r3 = (n) => Math.round(num(n) * 1000) / 1000;
    const fig = kg ? r3(a.stock) : round2(num(a.stock));
    const txt = (n) => kg ? kgTxt(n) : qty(n);
    const leer = (v) => { if (String(v).trim() === '') return null; if (!kg) return num(v); const k = kgDe(v); return k == null ? 0 : k; };
    const i = h('input', { type: 'text', inputmode: 'decimal', class: 'cant-in', placeholder: kg ? 'ej: 2,350' : qty(fig) });
    const mots = ['CONTEO', 'ROTURA', 'VENCIDO', 'FALTANTE', 'OTRO'];
    let motivo = 'CONTEO';
    const fm = h('div', { class: 'formas' });
    const pintar = () => { fm.innerHTML = ''; mots.forEach((x) => fm.append(h('button', { type: 'button', class: x === motivo ? 'on' : '', onclick: () => { motivo = x; pintar(); } }, x))); };
    pintar();
    const pide = kg ? 'Escribí cuántos kilos contaste (2,350 = 2,350 kg · 250 = 250 gramos)' : 'Escribí cuántas unidades contaste';
    const dif = h('div', { class: 'sug', style: 'margin:10px 0 6px' }, pide);
    const ver = () => {
      const c = leer(i.value);
      if (c == null) { dif.textContent = pide; dif.className = 'sug'; return; }
      const d = kg ? r3(c - fig) : round2(c - fig);
      dif.textContent = (kg ? 'Contaste ' + kgTxt(c) + ' · ' : '') + (!d ? 'Coincide con lo que figura ✔' : (d > 0 ? 'Sobran ' : 'Faltan ') + txt(Math.abs(d)));
      dif.className = 'sug' + (d < 0 ? ' alerta' : '');
    };
    i.addEventListener('input', ver);
    // Guardar arriba, al lado de la cantidad, para que no lo tape el teclado (el "Ir" del teclado también guarda)
    const guardarArriba = h('button', { type: 'button', class: 'btn ok guardar-arriba', onclick: (e) => { const b = e.target.closest('.dlg').querySelector('.dlg-b .ok'); if (b) b.click(); } }, 'Guardar');
    const cuerpo = h('div', null,
      h('div', { class: 'muted', style: 'margin:-6px 0 10px' }, 'Figura en el sistema: ', h('b', null, txt(fig))),
      h('div', { class: 'muted', style: 'margin-bottom:4px' }, kg ? '⚖️ Kilos que contaste' : 'Cantidad que contaste'), h('div', { class: 'cant-guardar' }, i, guardarArriba), dif,
      h('div', { class: 'muted' }, 'Motivo'), fm);
    const r = await dialogo(a.descripcion || 'Producto', cuerpo, [['Cancelar', null, ''], ['Guardar', () => i.value, 'ok']]);
    if (r == null) return;
    const contado = leer(r);
    if (contado == null) { toast('No pusiste la cantidad', 'err'); return; }
    const d = kg ? r3(contado - fig) : round2(contado - fig);
    if (!d) { toast('Coincide ✔ quedó marcado como contado'); Conteos.marcar(a.id); if (redibujar) redibujar(); return; }
    const mov = { id: uuid(), fecha: isoNow(), articulo_id: a.id, cant: d, motivo: 'AJUSTE ' + motivo + ' (celular)', ref: 'Contó ' + txt(contado) + ', figuraba ' + txt(fig), usuario: Vend.nombre(), origen: 'cel', aplicado: 0, upd: Date.now(), del: 0 };
    Sync.subir('stock_mov', [mov]);
    S.arts[a.id] = Object.assign({}, S.arts[a.id], { stock: kg ? r3(num(a.stock) + d) : round2(num(a.stock) + d) });
    S.save('arts');
    Conteos.marcar(a.id);
    toast((d > 0 ? '+' : '') + txt(d) + ' · ajuste enviado a la compu ✔');
    if (redibujar) redibujar();
  }
};

/* ---------- marcas de "ya contado" del control de stock (compartidas con la compu y los otros celulares) ---------- */
const Conteos = {
  map: null,
  k() { return S.k('conteos'); },
  get() { if (!this.map || this._uid !== S.uid) { this._uid = S.uid; try { this.map = JSON.parse(localStorage.getItem(this.k())) || {}; } catch (_) { this.map = {}; } } return this.map; },
  guardar() { try { localStorage.setItem(this.k(), JSON.stringify(this.map || {})); } catch (_) {} },
  desde() { return num((S.meta || {}).control_desde); },
  hecho(id) { const c = this.get()[String(id)]; return !!c && !num(c.del) && num(c.ts) > this.desde(); },
  marcar(id) {
    const r = { id: String(id), ts: Date.now(), quien: Vend.nombre(), del: 0 };
    this.get()[r.id] = r; this.guardar();
    Nube.subir('conteos', [r]).catch((e) => console.error(e));
  },
  /** Trae las marcas de la compu y de los otros celulares. Devuelve true si cambió algo. */
  async sync() {
    if (!Nube.user) return false;
    let hubo = false;
    try {
      const kk = S.k('conteos_srv'); const desde = num(localStorage.getItem(kk));
      const rows = await Nube.bajar('conteos', desde);
      const m = this.get();
      for (const r of rows) { const v = m[r.id]; if (!v || num(r.ts) > num(v.ts)) { m[r.id] = r; hubo = true; } }
      if (rows.length) { localStorage.setItem(kk, String(Math.max(desde, ...rows.map((r) => r.srv || 0)))); if (hubo) this.guardar(); }
      const me = await Nube.leerMeta();
      if (me && Object.keys(me).length) { if (num(me.control_desde) !== this.desde()) hubo = true; S.meta = me; localStorage.setItem(S.k('meta'), JSON.stringify(me)); }
    } catch (e) { console.error(e); }
    return hubo;
  },
  async nuevo() {
    const t = Date.now();
    S.meta = Object.assign({}, S.meta, { control_desde: t });
    try { localStorage.setItem(S.k('meta'), JSON.stringify(S.meta)); } catch (_) {}
    try { await Nube.guardarMeta({ control_desde: t }); } catch (e) { console.error(e); }
  }
};

/* ---------- barra de letras A-Z al costado de las listas largas ---------- */
function letraAZ(a) { const c = norm(a.descripcion || a.nombre || '').trim().charAt(0).toUpperCase(); return /[A-Z]/.test(c) ? c : '#'; }
function barraAZ(main, lista) {
  const bar = h('div', { class: 'az', hidden: true });
  main.append(bar);
  const ir = (L) => {
    const fs = Array.from(lista.children).filter((e) => e.dataset && e.dataset.letra);
    const el = fs.find((e) => e.dataset.letra === L) || fs.find((e) => e.dataset.letra > L);
    if (!el) return;
    const top = $('#top') ? $('#top').offsetHeight : 56; const bu = document.querySelector('.buscar');
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - top - (bu ? bu.offsetHeight + 8 : 0));
  };
  // se puede tocar una letra o deslizar el dedo por la barra
  let ultima = '';
  const tocar = (e) => { const t = e.touches ? e.touches[0] : e; const b = document.elementFromPoint(t.clientX, t.clientY); if (b && b.parentNode === bar && b.dataset.l && b.dataset.l !== ultima) { ultima = b.dataset.l; ir(ultima); } };
  bar.addEventListener('touchstart', (e) => { ultima = ''; tocar(e); e.preventDefault(); }, { passive: false });
  bar.addEventListener('touchmove', (e) => { tocar(e); e.preventDefault(); }, { passive: false });
  bar.addEventListener('click', (e) => { if (e.target.dataset && e.target.dataset.l) ir(e.target.dataset.l); });
  return () => {
    const hay = new Set(Array.from(lista.children).map((e) => e.dataset && e.dataset.letra).filter(Boolean));
    bar.innerHTML = '';
    for (const c of '#ABCDEFGHIJKLMNOPQRSTUVWXYZ') { if (c === '#' && !hay.has('#')) continue; bar.append(h('span', { class: hay.has(c) ? '' : 'no', 'data-l': hay.has(c) ? c : '' }, c)); }
    bar.hidden = lista.children.length < 15;
  };
}

Object.assign(Vistas, {
  listaPrecios(main) {
    titulo('Lista de precios');
    const sel = ListaP.sel;
    const cs = vivos(S.clientes).filter((c) => c.codigo !== '0').sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
    const lista = h('div');
    const cuenta = h('b');
    let filtro = '';
    const draw = () => {
      lista.innerHTML = '';
      const ws = norm(filtro).split(/\s+/).filter(Boolean);
      const vis = cs.filter((c) => ws.every((w) => norm(c.nombre + ' ' + (c.direccion || '') + ' ' + (c.telefono || '')).includes(w)));
      if (!vis.length) lista.append(h('div', { class: 'vacio' }, cs.length ? 'No hay ningún cliente con ese nombre' : 'Todavía no hay clientes cargados'));
      vis.forEach((c) => {
        const tel = telWa(c.telefono);
        const on = sel.has(c.id);
        lista.append(h('div', { class: 'fp' + (on ? ' sel' : '') + (tel ? '' : ' sin-tel'), onclick: () => {
          if (!tel) { toast('Este cliente no tiene teléfono cargado. Cargalo con ✏️ Editar en Clientes', 'err'); return; }
          if (on) sel.delete(c.id); else sel.add(c.id);
          draw();
        } }, h('div', { class: 'fp-chk' }, on ? '✔' : ''), h('div', { class: 'fp-d' }, h('b', null, c.nombre), h('small', { class: 'muted' }, tel ? c.telefono : 'Sin teléfono'))));
      });
      cuenta.textContent = sel.size + ' cliente' + (sel.size === 1 ? '' : 's');
    };
    const bus = buscador('Buscar cliente…', (v) => { filtro = v; draw(); });
    add(main,
      h('p', { class: 'muted' }, 'Elegí a qué clientes mandarle la lista (productos y precios, con las ofertas). Después te abre el WhatsApp de cada uno.'),
      h('div', { class: 'buscar' }, bus),
      h('div', { class: 'f2' },
        h('button', { class: 'btn chico', onclick: () => { cs.filter((c) => telWa(c.telefono)).forEach((c) => sel.add(c.id)); draw(); } }, '☑ Todos'),
        h('button', { class: 'btn chico', onclick: () => { sel.clear(); draw(); } }, '☐ Ninguno')),
      h('div', { style: 'height:10px' }),
      h('div', { class: 'lista-p' }, lista),
      h('div', { class: 'barra-ped' }, h('div', { class: 'bp-t' }, h('small', null, 'Mandar la lista a'), cuenta),
        h('button', { class: 'btn ok', onclick: () => {
          if (!sel.size) { toast('Elegí al menos un cliente', 'err'); return; }
          toast('Armando la lista…');
          setTimeout(() => { if (ListaP.armar()) Pant.ir('enviarLista'); }, 50);
        } }, 'Armar lista ›')));
    draw();
  },

  enviarLista(main) {
    titulo('Mandar lista');
    const cs = Array.from(ListaP.sel).map((id) => S.clientes[id]).filter(Boolean);
    const lista = h('div');
    const draw = () => {
      lista.innerHTML = '';
      cs.forEach((c) => {
        const ok = ListaP.hechos.has(c.id);
        lista.append(h('div', { class: 'item' },
          h('div', { class: 'd' }, h('b', null, c.nombre), h('small', null, c.telefono || '')),
          h('button', { class: 'btn chico ' + (ok ? '' : 'wa'), style: 'width:auto;margin:0;padding:10px 14px', onclick: () => {
            Android.enviarListaPdf(telWa(c.telefono), ListaP.texto());
            ListaP.hechos.add(c.id); draw();
          } }, ok ? '✔ Enviado' : '💬 Enviar')));
      });
    };
    add(main,
      h('div', { class: 'sug' }, '✔ Lista armada. Tocá "Enviar" en cada cliente: se abre su chat de WhatsApp con la lista y vos tocás enviar. Después volvé a la app para el siguiente.'),
      lista,
      h('button', { class: 'btn azul', onclick: () => { if (window.Android && Android.verListaPdf) Android.verListaPdf(); } }, '👁 Ver la lista'),
      h('button', { class: 'btn', onclick: () => Pant.inicio() }, 'Terminar'));
    draw();
  },

  controlStock(main) {
    titulo('Control de stock');
    const lista = h('div', { class: 'lista-az' });
    const cuenta = h('div', { class: 'ctl-cuenta' });
    const tabs = h('div', { class: 'f2' });
    let soloFaltan = false, q, filas = {};
    const az = barraAZ(main, lista);
    // filtro por rubro (se recuerda): para controlar un rubro por día sin mezclar
    const kRub = S.k('ctl_rubro');
    let rubro = localStorage.getItem(kRub) || '';
    const rubros = [...new Set(artsVivos().map((a) => String(a.rubro || '').trim()))];
    const opts = [['', 'Todos los rubros']].concat(rubros.filter(Boolean).sort((x, y) => x.localeCompare(y)).map((r) => [r, r]), rubros.includes('') ? [['__sin', 'Sin rubro']] : []);
    if (!opts.some((o) => o[0] === rubro)) rubro = '';
    const delRubro = (a) => !rubro || (rubro === '__sin' ? !String(a.rubro || '').trim() : String(a.rubro || '').trim() === rubro);
    const selRub = h('select', { class: 'sel-rubro', onchange: () => { rubro = selRub.value; try { localStorage.setItem(kRub, rubro); } catch (_) {} draw(); window.scrollTo(0, 0); } },
      opts.map(([v, t]) => h('option', { value: v, selected: v === rubro }, t)));
    const fila = (a) => {
      const hecho = Conteos.hecho(a.id);
      const st = num(a.stock);
      const it = itemArt(a, () => Stock.contar(S.arts[a.id] || a, () => actualizar(a.id)), h('small', { class: st > 0 ? 'hay' : 'rojo' }, 'Figura ' + (porKg(a) ? kgTxt(st) : qty(st))));
      it.prepend(Fotos.cuadro(a, () => actualizar(a.id)));
      it.dataset.letra = letraAZ(a); it.dataset.id = a.id;
      if (hecho) it.classList.add('contado');
      return it;
    };
    const contar = () => {
      const todos = artsVivos().filter(delRubro); const n = todos.filter((a) => Conteos.hecho(a.id)).length;
      cuenta.innerHTML = ''; cuenta.append('✔ Contados ', h('b', null, String(n)), ' de ', h('b', null, String(todos.length)));
      tabs.innerHTML = '';
      tabs.append(h('button', { class: 'btn chico' + (soloFaltan ? '' : ' azul'), onclick: () => { soloFaltan = false; draw(); } }, 'Todos'),
        h('button', { class: 'btn chico' + (soloFaltan ? ' azul' : ''), onclick: () => { soloFaltan = true; draw(); window.scrollTo(0, 0); } }, 'Faltan (' + (todos.length - n) + ')'));
    };
    // después de contar: se cambia solo ese producto, la lista queda donde estaba
    const actualizar = (id) => { const v = filas[id]; const a = S.arts[id]; if (v && a && v.isConnected) { const n = fila(a); v.replaceWith(n); filas[id] = n; } contar(); };
    const draw = () => {
      lista.innerHTML = ''; filas = {};
      let r = buscar(q.value.trim(), Infinity).filter(delRubro);
      if (soloFaltan) r = r.filter((a) => !Conteos.hecho(a.id));
      if (!r.length) lista.append(h('div', { class: 'vacio' }, soloFaltan && !q.value ? '¡Ya contaste todo! 🎉' : (q.value ? 'No se encontró nada' : 'Todavía no hay productos')));
      r.forEach((a) => { const f = fila(a); filas[a.id] = f; lista.append(f); });
      az(); contar();
    };
    const bus = buscador('Buscar producto…', () => draw(), (v) => { const a = porCodigo(v); if (a) Stock.contar(a, () => actualizar(a.id)); });
    q = bus.campo;
    add(main,
      h('div', { class: 'buscar' }, bus, h('button', { class: 'cam', onclick: () => Camara.leer((c) => {
        const a = porCodigo(c);
        if (a) Stock.contar(a, () => actualizar(a.id));
        else { q.value = c; draw(); toast('No hay ningún producto con el código ' + c, 'err'); }
      }) }, '📷')),
      h('div', { class: 'f-rubro' }, h('span', null, '📁 Rubro'), selRub),
      h('div', { class: 'ctl-top' }, cuenta, tabs),
      h('p', { class: 'muted' }, 'Tocá el producto y poné cuánto contaste. Los contados quedan con ✔ (también en la compu). El ajuste llega a la compu con tu nombre.'),
      lista,
      h('button', { class: 'btn', onclick: async () => {
        if (!(await preguntar('¿Empezar un control de stock NUEVO? Se borran todas las marcas ✔ de "ya contado" (en este celular, en los otros y en la compu). El stock no se toca.', 'Empezar de cero', 'No'))) return;
        await Conteos.nuevo(); draw(); toast('Control nuevo: todos sin contar ✔');
      } }, '🔄 Empezar control nuevo'),
      h('button', { class: 'link', onclick: () => { Stock.abierto = false; Pant.atras(); } }, '🔒 Cerrar Control de stock'));
    draw();
    Sync.ahora();
    Fotos.cargar().then(() => { if (lista.isConnected) draw(); return Fotos.sincronizar(); }).then((hubo) => { if (hubo && lista.isConnected) draw(); });
    const marcas = () => { for (const [id, f] of Object.entries(filas)) if (Conteos.hecho(id) !== f.classList.contains('contado')) actualizar(id); contar(); };
    Conteos.sync().then((hubo) => { if (hubo && lista.isConnected) marcas(); });
    const iv = setInterval(async () => { if (!lista.isConnected) { clearInterval(iv); return; } if (await Conteos.sync()) marcas(); }, 20000);
  }
});


/* ---------- combos: varios artículos que se venden como uno solo ---------- */
const Combos = {
  pendiente: null,
  /** Cuántos combos se pueden armar con el stock disponible */
  disponibles(o, sinPedido) {
    const cs = Ofertas.componentes(o); if (!cs.length) return 0;
    return Math.max(0, Math.min(...cs.map((c) => { const a = S.arts[c.id]; return a ? Math.floor(disponible(a, sinPedido) / c.cant) : 0; })));
  },
  async agregar(o, despues) {
    const b = Borrador.load();
    if (!b) { this.pendiente = o.id; toast('Elegí el cliente: el combo se agrega a su pedido'); Pant.ir('elegirCliente'); return; }
    const l = b.lineas.find((x) => x.combo_id === o.id);
    const hay = this.disponibles(o, b.id);
    const v = await pedirCantidad({ descripcion: '🎁 ' + String(o.nombre).toUpperCase(), precio: Ofertas.precioCombo(o) }, l ? l.cant : 1, hay);
    if (v == null) return;
    if (v <= 0) { if (l) b.lineas.splice(b.lineas.indexOf(l), 1); } else if (l) l.cant = v; else b.lineas.push({ combo_id: o.id, cant: v });
    Borrador.save();
    if (v > 0) toast((v > hay ? '⚠ No alcanza el stock para ' + qty(v) + '. ' : '✔ ') + qty(v) + ' × ' + o.nombre, v > hay ? 'err' : '');
    if (despues) despues(); else Pant.ir('pedido');
  }
};
window.Combos = Combos;
function tarjetaCombo(o, onclick, sinPedido) {
  const hay = Combos.disponibles(o, sinPedido);
  return h('div', { class: 'item combo', onclick: onclick || (() => Combos.agregar(o)) },
    h('div', { class: 'd' }, h('b', null, '🎁 ' + String(o.nombre).toUpperCase()), h('small', null, Ofertas.textoCombo(o).replace(/^Combo: /, '')),
      o.hasta ? h('small', { style: 'display:block' }, 'Hasta el ' + fmtDate(o.hasta)) : null),
    h('div', { class: 'p' }, money(Ofertas.precioCombo(o)), hay > 0 ? h('small', { class: 'hay' }, 'Hay ' + qty(hay)) : h('small', { class: 'rojo' }, 'SIN STOCK')));
}

/* ---------- licencia del comercio y "celulares conectados" ----------
   - La app no lleva código: anda con la licencia de la compu. Si la compu está en prueba y se venció, la app también se frena.
   - Cada celular se anota en la nube (comercios/<cuenta>/celulares). Desde la compu se lo puede desconectar si lo roban o se pierde:
     la próxima vez que tenga internet se cierra la sesión y se borran los datos del comercio de este celular. */
const Celu = {
  id() { let i = localStorage.getItem('fp_cel_id'); if (!i) { i = uuid(); localStorage.setItem('fp_cel_id', i); } return i; },
  modelo() { const m = navigator.userAgent.match(/Android[^;)]*;\s*([^;)]+?)(?:\s+Build\/|\))/); return m ? m[1].trim() : 'Celular'; },
  vencida() { const l = (S.meta || {}).lic; return !!(l && /^P/.test(String(l.tipo || '')) && num(l.vence) > 0 && Date.now() > num(l.vence)); },
  async miRegistro(id) {
    if (Nube._fake) return Nube._fake.bajar(Nube.user.uid, 'celulares', 0).find((r) => r.id === id) || null;
    const d = await FB.getDoc(FB.doc(Nube._col('celulares'), id));
    return d.exists() ? d.data() : null;
  },
  async revisar() {
    if (!Nube.user || this._borrando) return;
    const id = this.id();
    try { const d = await this.miRegistro(id); if (d && num(d.bloqueado) && !num(d.desconectado)) return this.borrarTodo(id); } catch (e) { console.error(e); }
    // se anota (cada 20 minutos, o enseguida si cambió el vendedor)
    const firma = (Vend.nombre() || '') + '|' + this.modelo(), k = 'fp_cel_aviso';
    let ult = {}; try { ult = JSON.parse(localStorage.getItem(k)) || {}; } catch (_) {}
    if (ult.firma === firma && Date.now() - num(ult.t) < 20 * 60 * 1000) return;
    try {
      await Nube.subir('celulares', [{ id, vendedor: Vend.nombre() || '', modelo: this.modelo(), ultimo: Date.now() }]);
      localStorage.setItem(k, JSON.stringify({ firma, t: Date.now() }));
    } catch (e) { console.error(e); }
  },
  async borrarTodo(id) {
    this._borrando = true;
    const uid = S.uid;
    try { await Nube.subir('celulares', [{ id, desconectado: Date.now() }]); } catch (_) {}
    try { Object.keys(localStorage).filter((x) => x.startsWith('fp_')).forEach((x) => localStorage.removeItem(x)); } catch (_) {}
    try { indexedDB.deleteDatabase('fotos_' + uid); } catch (_) {}
    S.arts = {}; S.clientes = {}; S.ofertas = {}; S.usuarios = {}; S.pedidos = {}; S.cobranzas = {}; S.cc = {}; S.srv = {}; S.meta = {};
    try { await Nube.salir(); } catch (_) {}
    this._borrando = false;
    setTimeout(() => dialogo('🔌 Celular desconectado', h('p', null, 'Este celular fue desconectado desde la compu del comercio y se borraron sus datos. Si querés volver a usarlo, entrá de nuevo con la cuenta del comercio.'), [['Entendido', null, 'ok']]), 400);
  }
};
Vistas.licvencida = (main) => {
  const msg = encodeURIComponent('Hola Gustavo, te escribo por la app Facturador Celular: se terminó la versión de prueba.');
  main.append(h('div', { class: 'lic-cel' },
    h('div', { class: 'lic-ic' }, '⏰'),
    h('h2', null, 'Se terminó la versión de prueba'),
    h('p', null, 'La app del celular funciona con la licencia de la compu del comercio. Para seguir, el dueño tiene que poner la licencia en la compu.'),
    h('p', { class: 'muted' }, 'No se borró nada: cuando la activen, la app vuelve a andar con todo lo que estaba.'),
    h('button', { type: 'button', class: 'btn ok', onclick: async () => { await Sync.ahora(); if (!Celu.vencida()) Pant.inicio(); else toast('Todavía no está activada', 'err'); } }, '🔄 Ya la activaron, revisar'),
    h('button', { type: 'button', class: 'btn contacto-wsp', onclick: () => abrirLink('https://wa.me/5491150636412?text=' + msg) }, '💬 Pedir la licencia a Gustavo Carrieri')));
};
{
  const _mostrar = Pant.mostrar.bind(Pant);
  Pant.mostrar = function (p) {
    if (p && Nube.user && Celu.vencida() && !['login', 'licvencida'].includes(p.nombre)) { this.pila = []; p = { nombre: 'licvencida' }; }
    return _mostrar(p);
  };
  const _ahora = Sync.ahora.bind(Sync);
  Sync.ahora = async function () {
    const antes = Celu.vencida();
    await _ahora();
    if (Nube.user) {
      Celu.revisar();
      if (Celu.vencida() !== antes && Pant.actual) { if (Celu.vencida()) Pant.mostrar({ nombre: 'licvencida' }); else Pant.inicio(); }
    }
  };
}

/* ---------- pantalla para elegir el diseño ---------- */
Vistas.diseno = function (main) {
  titulo('🎨 Diseño');
  const act = Tema.get();
  add(main, h('p', { class: 'muted' }, 'Tocá el que más te guste: la app cambia al instante. Lo elige cada celular por separado y se puede cambiar cuando quieras.'),
    h('div', { class: 'temas' }, Tema.LISTA.map((x) => h('button', { type: 'button', class: 'tema-op' + (x.k === act ? ' on' : ''), onclick: () => { Tema.set(x.k); Pant.redibujar(); toast('Diseño cambiado: ' + x.n); } },
      Tema.mini(x), h('span', { class: 'tema-n' }, (x.k === act ? '✔ ' : '') + x.n), h('small', null, x.d)))),
    h('div', { class: 'pers-bots' },
      h('button', { class: 'btn azul', onclick: () => Pant.ir('botones') }, '✏️ Nombre y dibujo de los botones'),
      h('button', { class: 'btn azul', onclick: () => Pant.ir('iconoApp') }, '📱 Nombre e ícono de la app')),
    h('button', { class: 'btn ok', onclick: () => Pant.inicio() }, 'Listo, volver al inicio'));
};

/* ---------- nombre y dibujo de cada botón del inicio (cada celular el suyo) ---------- */
const Botones = {
  LISTA: [['nuevo', '➕', 'Nuevo pedido'], ['cob', '💵', 'Cobranza'], ['env', '📤', 'Pedidos enviados'], ['mis', '📋', 'Mis pedidos'], ['prod', '📦', 'Productos'],
    ['cli', '👥', 'Clientes'], ['ofe', '🏷', 'Ofertas y Combos'], ['lis', '📄', 'Lista de precios'], ['stk', '📋', 'Control de stock']],
  DIBUJOS: ['➕', '📝', '🛒', '🧾', '💵', '💰', '💳', '🏦', '📤', '📥', '📨', '🚚', '📋', '🗂', '📁', '📦', '🏪', '🏬', '👥', '👤', '🤝', '🏷', '🎁', '⭐', '🔥',
    '📄', '📑', '📊', '📈', '🔍', '📍', '🗺', '📞', '📅', '⏰', '✅', '🍫', '🥤', '🍞', '🧃', '🍷', '🧴', '🧹', '🍬', '🥫', '🍪', '❤️', '😀'],
  get() { try { return JSON.parse(localStorage.getItem('fp_botones') || '{}') || {}; } catch (_) { return {}; } },
  save(o) { try { localStorage.setItem('fp_botones', JSON.stringify(o)); } catch (_) {} },
  base(k) { return this.LISTA.find((x) => x[0] === k) || [k, '•', k]; },
  ic(k) { const o = this.get()[k]; return (o && o.i) || this.base(k)[1]; },
  n(k) { const o = this.get()[k]; return (o && o.n) || this.base(k)[2]; },
  async editar(k) {
    const [, ic0, n0] = this.base(k);
    let ic = this.ic(k);
    const nom = h('input', { type: 'text', value: this.n(k), maxlength: 28 });
    const ver = h('span', { class: 'bt-ver' }, ic);
    const grilla = h('div', { class: 'bt-dibujos' }, this.DIBUJOS.map((d) => h('button', { type: 'button', class: d === ic ? 'on' : '', onclick: (e) => { ic = d; ver.textContent = d; grilla.querySelectorAll('button').forEach((x) => x.classList.remove('on')); e.currentTarget.classList.add('on'); } }, d)));
    const cuerpo = h('div', null, h('div', { class: 'bt-fila' }, ver, nom), h('div', { class: 'muted', style: 'margin:8px 0 4px' }, 'Elegí el dibujo:'), grilla);
    const r = await dialogo('✏️ Botón "' + n0 + '"', cuerpo, [['Cancelar', null, ''], ['Original', 'orig', ''], ['Guardar', 'ok', 'ok']]);
    if (!r) return;
    const o = this.get();
    if (r === 'orig') delete o[k];
    else { const n = nom.value.trim(); o[k] = { n: n && n !== n0 ? n : '', i: ic !== ic0 ? ic : '' }; if (!o[k].n && !o[k].i) delete o[k]; }
    this.save(o); Pant.redibujar(); toast(r === 'orig' ? 'Volvió a como era' : 'Botón cambiado ✔');
  }
};
Vistas.botones = function (main) {
  titulo('✏️ Botones');
  const o = Botones.get();
  add(main, h('p', { class: 'muted' }, 'Tocá un botón para cambiarle el nombre o el dibujo. Lo que hace el botón no cambia. Se guarda en este celular.'),
    Botones.LISTA.map(([k, , n0]) => h('div', { class: 'item', onclick: () => Botones.editar(k) },
      h('span', { class: 'bt-ic' }, Botones.ic(k)),
      h('div', { class: 'd' }, h('b', null, Botones.n(k)), o[k] ? h('small', null, 'Antes: ' + n0) : null),
      h('div', { class: 'p' }, h('small', null, 'Cambiar ›')))),
    Object.keys(o).length ? h('button', { class: 'btn', onclick: async () => { if (!(await preguntar('¿Volver todos los botones a como eran?', 'Sí, volver', 'No'))) return; Botones.save({}); Pant.redibujar(); toast('Listo, como eran antes'); } }, '↩️ Volver todos a como eran') : null,
    h('button', { class: 'btn ok', onclick: () => Pant.inicio() }, 'Listo, volver al inicio'));
};

/* ---------- nombre e ícono de la app en la pantalla del celular ---------- */
const AppIcono = {
  NOMBRES: [['ped', 'Pedidos'], ['ven', 'Ventas'], ['pdv', 'Punto de venta'], ['fac', 'Facturador'], ['neg', 'Mi negocio'], ['pre', 'Preventa']],
  ICONOS: {"rec": {"n": "Logo GLC", "bg": "#0B1626", "p": [["#D4A537", "M54.00,22.42 L81.35,38.21 L81.35,69.79 L54.00,85.58 L26.65,69.79 L26.65,38.21 Z M27.65,38.79 L27.65,69.21 L54.00,84.42 L80.35,69.21 L80.35,38.79 L54.00,23.58 Z"], ["#D4A537", "M54.00,25.24 L78.91,39.62 L78.91,68.38 L54.00,82.76 L29.09,68.38 L29.09,39.62 Z M31.81,41.19 L31.81,66.81 L54.00,79.62 L76.19,66.81 L76.19,41.19 L54.00,28.38 Z"], ["#E0B64C", "M40.00 61.35Q38.32 61.35 36.90 60.82Q35.48 60.28 34.44 59.30Q33.39 58.32 32.81 56.98Q32.24 55.64 32.24 54.03Q32.24 52.42 32.81 51.08Q33.39 49.74 34.45 48.76Q35.50 47.77 36.93 47.24Q38.37 46.71 40.09 46.71Q42.07 46.71 43.64 47.37Q45.20 48.03 46.24 49.27L43.70 51.57Q42.98 50.78 42.14 50.39Q41.30 49.99 40.28 49.99Q39.38 49.99 38.64 50.28Q37.89 50.56 37.36 51.10Q36.83 51.63 36.55 52.37Q36.26 53.11 36.26 54.03Q36.26 54.91 36.55 55.66Q36.83 56.40 37.36 56.94Q37.89 57.48 38.62 57.77Q39.35 58.06 40.24 58.06Q41.13 58.06 41.97 57.77Q42.81 57.47 43.68 56.77L45.92 59.56Q44.70 60.43 43.12 60.89Q41.54 61.35 40.00 61.35ZM45.92 59.56 42.39 59.05V53.73H45.92ZM49.27 61.07V46.98H53.26V57.91H59.97V61.07ZM69.37 61.35Q67.71 61.35 66.29 60.82Q64.87 60.28 63.83 59.30Q62.79 58.32 62.21 56.98Q61.64 55.64 61.64 54.03Q61.64 52.42 62.21 51.08Q62.79 49.74 63.84 48.76Q64.88 47.77 66.30 47.24Q67.71 46.71 69.38 46.71Q71.33 46.71 72.87 47.38Q74.41 48.06 75.43 49.35L72.90 51.65Q72.23 50.85 71.40 50.42Q70.58 49.99 69.58 49.99Q68.71 49.99 67.99 50.28Q67.28 50.56 66.76 51.10Q66.24 51.63 65.95 52.38Q65.66 53.12 65.66 54.03Q65.66 54.93 65.95 55.68Q66.24 56.42 66.76 56.96Q67.28 57.49 67.99 57.78Q68.71 58.06 69.58 58.06Q70.58 58.06 71.40 57.63Q72.23 57.21 72.90 56.40L75.43 58.69Q74.41 59.97 72.87 60.66Q71.33 61.35 69.37 61.35Z"]]}, "car": {"n": "Carrito", "bg": "#16A34A", "p": [["#FFFFFF", "M27,33 L37,33 L39.5,40 L29.5,40 Z"], ["#FFFFFF", "M36,42 L82,42 L75,66 L43,66 Z"], ["#16A34A", "M45,48 h28 v3 h-28 Z M47,56 h24 v3 h-24 Z"], ["#FFFFFF", "M44,75 a5,5 0 1,0 10,0 a5,5 0 1,0 -10,0 Z M64,75 a5,5 0 1,0 10,0 a5,5 0 1,0 -10,0 Z"]]}, "loc": {"n": "Negocio", "bg": "#F97316", "p": [["#FFFFFF", "M36,50 h36 v28 h-36 Z"], ["#F97316", "M49,60 h10 v18 h-10 Z"], ["#FFFFFF", "M30,34 h48 l4,14 h-56 Z"], ["#FDBA74", "M40,34 h8 l0.7,14 h-8.7 Z M60,34 h8 l3,14 h-8.3 Z"], ["#F97316", "M62,56 h7 v7 h-7 Z"]]}, "pes": {"n": "Billete", "bg": "#7C3AED", "p": [["#FFFFFF", "M24,38 h60 v32 h-60 Z"], ["#7C3AED", "M44,54 a10,10 0 1,0 20,0 a10,10 0 1,0 -20,0 Z"], ["#FFFFFF", "M53,44.5 h2 v19 h-2 Z M49,47 h10 v2.5 h-10 Z M49,47 h2.5 v7 h-2.5 Z M49,52.75 h10 v2.5 h-10 Z M56.5,53 h2.5 v8 h-2.5 Z M49,58.5 h10 v2.5 h-10 Z"], ["#C4B5FD", "M28,42 a3,3 0 1,0 6,0 a3,3 0 1,0 -6,0 Z M74,66 a3,3 0 1,0 6,0 a3,3 0 1,0 -6,0 Z"]]}},
  puede() { return !!(window.Android && Android.cambiarIconoApp); },
  alias(n, i) { return n === 'ped' && i === 'rec' ? 'MainActivity' : 'L_' + n + '_' + i; },
  /** Lo que está puesto: [nombre, dibujo] */
  actual() {
    let a = ''; try { a = window.Android && Android.iconoApp ? Android.iconoApp() : (localStorage.getItem('fp_icono') || ''); } catch (_) {}
    const m = /^L_(\w+)_(\w+)$/.exec(a || '');
    return m && this.ICONOS[m[2]] && this.NOMBRES.some((x) => x[0] === m[1]) ? [m[1], m[2]] : ['ped', 'rec'];
  },
  nombre() { const n = this.actual()[0]; return (this.NOMBRES.find((x) => x[0] === n) || [, 'Pedidos'])[1]; },
  svg(k, tam) {
    const x = this.ICONOS[k];
    const s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="' + tam + '" height="' + tam + '"><circle cx="54" cy="54" r="54" fill="' + x.bg + '"/>' + x.p.map(([c, d]) => '<path fill="' + c + '" d="' + d + '"/>').join('') + '</svg>';
    const e = h('span', { class: 'ic-app' }); e.innerHTML = s; return e;
  }
};
Vistas.iconoApp = function (main) {
  titulo('📱 Ícono');
  let [n, i] = AppIcono.actual();
  const ver = h('div', { class: 'ia-ver' });
  const pintarVer = () => { ver.innerHTML = ''; ver.append(AppIcono.svg(i, 76), h('b', null, (AppIcono.NOMBRES.find((x) => x[0] === n) || [, ''])[1])); };
  const marcar = (box, sel) => box.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.k === sel));
  const boxN = h('div', { class: 'ia-nombres' }, AppIcono.NOMBRES.map(([k, t]) => h('button', { type: 'button', 'data-k': k, onclick: () => { n = k; marcar(boxN, k); pintarVer(); } }, t)));
  const boxI = h('div', { class: 'ia-iconos' }, Object.entries(AppIcono.ICONOS).map(([k, x]) => h('button', { type: 'button', 'data-k': k, onclick: () => { i = k; marcar(boxI, k); pintarVer(); } }, AppIcono.svg(k, 54), h('small', null, x.n))));
  marcar(boxN, n); marcar(boxI, i); pintarVer();
  const guardar = async () => {
    const [n0, i0] = AppIcono.actual();
    if (n === n0 && i === i0) { toast('Ya está puesto así'); return; }
    if (!(await preguntar('Se cambia el nombre y el dibujo con el que se abre la app. En algunos celulares la app se cierra sola: volvé a abrirla. Si el ícono desaparece de la pantalla principal, buscalo entre todas las apps con el nombre nuevo y arrastralo de nuevo.', 'Cambiar', 'Volver'))) return;
    const al = AppIcono.alias(n, i);
    let ok = false;
    try { ok = AppIcono.puede() ? Android.cambiarIconoApp(al) : (localStorage.setItem('fp_icono', al), true); } catch (_) {}
    if (!ok) { toast('No se pudo cambiar en este celular', 'err'); return; }
    toast('Listo ✔ La app ahora se llama "' + AppIcono.nombre() + '"'); Pant.redibujar();
  };
  add(main, h('p', { class: 'muted' }, 'Elegí cómo se llama y qué dibujo tiene la app en la pantalla del celular. Lo que hace la app no cambia.'),
    h('div', { class: 'card' }, h('div', { class: 'muted' }, 'Así va a quedar:'), ver),
    h('div', { class: 'grupo' }, 'Nombre'), boxN,
    h('div', { class: 'grupo' }, 'Dibujo'), boxI,
    h('button', { class: 'btn ok', onclick: guardar }, '✔ Usar este nombre e ícono'),
    h('p', { class: 'muted' }, 'Android no deja escribir un nombre cualquiera para la app: se elige de esta lista. Los botones de adentro sí se pueden llamar como quieras (en Diseño → ✏️ Nombre y dibujo de los botones).'));
};

/* ---------- arranque ---------- */
Tema.aplicar(Tema.get());
window.addEventListener('DOMContentLoaded', () => {
  $('#atras').addEventListener('click', () => Pant.atras());
  $('#menuBtn').addEventListener('click', (e) => { e.stopPropagation(); MenuTop.abrir(); });
  Nube.init({ offline: true });
  if (!Nube.ok) { Pant.mostrar({ nombre: 'login' }); return; }
  let primera = true;
  Nube.onUser(async (u) => {
    if (!u) { $('#menuBtn').hidden = true; MenuTop.cerrar(); S.uid = ''; Pant.pila = []; Pant.mostrar({ nombre: 'login' }); Sync.pintar(''); return; }
    S.load(u.uid);
    $('#menuBtn').hidden = false;
    Pant.inicio();
    await Sync.ahora();
    if (Pant.actual && Pant.actual.nombre === 'vendedor') Pant.redibujar();
    if (primera) { primera = false; setInterval(() => Sync.ahora(), 60 * 1000); window.addEventListener('online', () => Sync.ahora()); document.addEventListener('visibilitychange', () => { if (!document.hidden) Sync.ahora(); }); }
  });
  setTimeout(() => { if (!Pant.actual) Pant.mostrar({ nombre: 'login' }); }, 2500);
});
