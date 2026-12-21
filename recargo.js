/* Recargo por deuda atrasada en el celular (versión Pro).
   - Lo que le corresponde a cada cliente lo calcula la compu y viene en su ficha (rec_sug, rec_det, rec_pend).
   - El vendedor lo ve en la ficha del cliente y al cobrar, y puede pedir aplicarlo: el pedido viaja en la ficha
     del cliente (rec_pide) y la compu lo aplica. Cuando la compu lo aplica, la deuda aparece sola en la cuenta.
   - Si la compu es básica, se ve con 🔒. Si la compu todavía no tiene esta versión, no se muestra nada.
   - Nada de lo que ya existía cambia. */
'use strict';

const RecCel = {
  WSP: '5491150636412',
  pro() { return !!(S.meta && S.meta.lic && S.meta.lic.nivel === 'pro'); },
  /** La compu ya tiene la versión con recargos (publica su configuración) */
  compuNueva() { return !!(S.meta && S.meta.recargo); },
  cfg() { const r = S.meta && S.meta.recargo; return r && r.modo ? r : null; },
  okIds() { try { return JSON.parse(localStorage.getItem('fp_rec_ok_' + S.uid)) || []; } catch (_) { return []; } },
  marcarOk(id) { const ok = this.okIds(); if (!ok.includes(id)) { ok.push(id); localStorage.setItem('fp_rec_ok_' + S.uid, JSON.stringify(ok.slice(-200))); } },

  cartel() {
    dialogo('🔒 Función de la versión Pro', h('div', null,
      h('p', null, h('b', null, '«Recargo por deuda atrasada»'), ' es de la versión Pro.'),
      h('p', null, 'Para pasarte, comunicate al WhatsApp ', h('b', null, '+54 9 11 5063-6412'), '.'),
      h('p', { class: 'muted' }, 'Pasarte es fácil: no se instala nada y no se pierde ningún dato.')),
    [['Cerrar', false, ''], ['💬 WhatsApp', true, 'ok']]).then((si) => { if (si) wa(this.WSP, 'Hola Gustavo, quiero pasarme a la versión Pro del Sistema Facturador GLC.'); });
  },

  /** Manda (o vuelve a mandar) el pedido de recargo a la compu */
  mandar(c) {
    const p = c.rec_pide; if (!p || !p.id || this.okIds().includes(p.id)) return;
    Nube.subir('clientes', [{ id: c.id, rec_pide: p }]).then(() => this.marcarOk(p.id)).catch((e) => console.error(e));
  },
  reintentar() {
    try { if (!Nube.user) return; for (const c of Object.values(S.clientes || {})) if (c && c.rec_pide && c.rec_pide.id && c.rec_pide._local) this.mandar(c); } catch (_) {}
  },

  /** Cuadro para la ficha del cliente y para cobrar. Devuelve null si no hay nada que mostrar. */
  cuadro(c) {
    if (!this.compuNueva()) return null;
    const saldo = saldoCliente(c.id);
    if (!this.pro()) return saldo > 0.009 ? h('div', { class: 'sug', style: 'opacity:.8', onclick: () => this.cartel() }, '🔒 Recargo por deuda atrasada (versión Pro)') : null;
    const box = h('div', { class: 'card rec-cel' });
    const pend = num(c.rec_pend);
    if (pend > 0.009 && saldo > 0.009) {
      const rec = Math.min(pend, saldo);
      box.append(h('div', null, 'Deuda original: ', h('b', null, money(round2(saldo - rec)))),
        h('div', null, 'Recargo por atraso: ', h('b', null, money(rec))),
        h('div', null, 'Total: ', h('b', null, money(saldo))));
    }
    const cfg = this.cfg();
    const sug = num(c.rec_sug);
    if (cfg && num(c.sin_recargo)) box.append(h('div', { class: 'muted' }, 'Cliente sin recargo.'));
    else if (cfg && sug > 0.009) {
      const p = c.rec_pide;
      const enviado = p && p.id && Math.abs(num(p.base) - sug) < 0.01 && String(p.fecha || '').slice(0, 10) === today();
      if (enviado) box.append(h('div', { class: 'sug' }, '⏳ Recargo de ' + money(sug) + ' enviado a la compu. Cuando lo aplique, aparece en la cuenta.'));
      else box.append(h('div', { class: 'sug alerta' }, '⚠ Le corresponde recargo de ' + money(sug)),
        h('div', { class: 'muted', style: 'margin:-6px 0 8px' }, [c.rec_det, cfg.texto].filter(Boolean).join(' · ')),
        h('button', { class: 'btn', onclick: async () => {
          if (!(await preguntar(`¿Aplicar a ${c.nombre} un recargo de ${money(sug)}?`, 'Aplicar', 'Volver'))) return;
          c.rec_pide = { id: uuid(), base: sug, monto: sug, vendedor: Vend.nombre(), fecha: isoNow(), _local: 1 };
          S.clientes[c.id] = c; S.save('clientes');
          this.mandar(c);
          toast('Recargo enviado a la compu ✔');
          Pant.redibujar();
        } }, '➕ Aplicar recargo'));
    }
    return box.childNodes.length ? box : null;
  },

  /** Pone el cuadro debajo de la tarjeta del cliente */
  poner(main, id) {
    try {
      const c = S.clientes[id]; if (!c) return;
      const cu = this.cuadro(c); if (!cu) return;
      const tarjeta = main.querySelector('.card');
      if (tarjeta) tarjeta.after(cu); else main.prepend(cu);
    } catch (e) { console.error('recargo', e); }
  }
};

const _verCliRec = Vistas.verCliente;
Vistas.verCliente = function (main, id) { _verCliRec.call(this, main, id); RecCel.poner(main, id); };
const _cobrarRecCel = Vistas.cobrar;
Vistas.cobrar = function (main, id) { _cobrarRecCel.call(this, main, id); RecCel.poner(main, id); };
setInterval(() => RecCel.reintentar(), 60 * 1000);
