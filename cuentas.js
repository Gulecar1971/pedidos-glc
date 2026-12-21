/* Varias cuentas del comercio en el mismo celular (por ejemplo la compu del negocio y la notebook de demostraciones).
   Está escondido: no aparece hasta activarlo con el código (5 toques en la primera línea del menú ☰).
   Las cuentas quedan guardadas en este celular y se pasa de una a otra desde el menú ☰, sin escribir nada.
   Cada cuenta conserva sus propios datos en el celular: al volver, está todo como quedó. */
'use strict';

const Cuentas = {
  K: 'fp_cuentas_guardadas',
  lista() { try { return JSON.parse(localStorage.getItem(this.K)) || []; } catch (_) { return []; } },
  guardar(l) { try { localStorage.setItem(this.K, JSON.stringify(l)); } catch (_) {} },
  recordar(mail, clave) {
    mail = String(mail || '').trim(); if (!mail || !clave) return;
    const l = this.lista().filter((c) => c.mail.toLowerCase() !== mail.toLowerCase());
    const viejo = this.lista().find((c) => c.mail.toLowerCase() === mail.toLowerCase());
    l.push({ mail, clave, nombre: (viejo && viejo.nombre) || '' });
    this.guardar(l);
  },
  de(mail) { return this.lista().find((c) => c.mail.toLowerCase() === String(mail || '').toLowerCase()) || null; },
  etiqueta(c) { return c.nombre ? c.nombre + ' (' + c.mail + ')' : c.mail; },
  actualMail() { return (Nube.user && Nube.user.email) || ''; },

  /** Cierra la cuenta actual y entra en la otra. Si no puede, vuelve a la anterior. */
  async pasarA(c, volverA) {
    const ant = volverA || this.de(this.actualMail());
    this.cambiando = true;
    toast('Cambiando a ' + (c.nombre || c.mail) + '…');
    try {
      await Nube.salir();
      await Nube.entrar(c.mail, c.clave);
      toast('Ahora estás en: ' + (c.nombre || c.mail));
      return true;
    } catch (e) {
      toast(Nube.mensajeError(e), 'err');
      if (ant && ant.clave) { try { await Nube.entrar(ant.mail, ant.clave); } catch (_) {} }
      return false;
    } finally { this.cambiando = false; }
  },

  async agregar() {
    const act = this.actualMail();
    let ant = this.de(act);
    if (act && !ant) {
      const p = await pedirTexto('Clave de la cuenta que estás usando (' + act + '), para poder volver a ella', '', 'password');
      if (p == null || !String(p)) return;
      this.recordar(act, String(p));
      ant = this.de(act);
    }
    const mail = await pedirTexto('Mail de la otra cuenta (el mismo que tiene cargado esa compu)', '', 'email');
    if (mail == null || !String(mail).trim()) return;
    const clave = await pedirTexto('Clave de esa cuenta', '', 'password');
    if (clave == null || !String(clave)) return;
    await this.pasarA({ mail: String(mail).trim(), clave: String(clave) }, ant);
  },

  async renombrar(c) {
    const n = await pedirTexto('Nombre para ' + c.mail + ' (por ejemplo: Negocio, Demo notebook)', c.nombre || '');
    if (n == null) return;
    const l = this.lista(); const x = l.find((y) => y.mail === c.mail); if (x) { x.nombre = String(n).trim(); this.guardar(l); }
    toast('Listo ✔');
  },

  async quitar(c) {
    if (!(await preguntar('¿Sacar ' + this.etiqueta(c) + ' de la lista de cuentas de este celular? (no borra nada en la compu)', 'Sacar', 'No'))) return;
    this.guardar(this.lista().filter((y) => y.mail !== c.mail));
    toast('Listo ✔');
  },

  /** Lo que se agrega al menú ☰ */
  opciones(cerrar) {
    const act = this.actualMail().toLowerCase();
    const b = (txt, fn, estilo) => h('button', { type: 'button', style: estilo || null, onclick: () => { cerrar(); fn(); } }, txt);
    const otras = this.lista().filter((c) => c.mail.toLowerCase() !== act);
    const yo = this.de(act);
    return [
      h('div', { class: 'quien', style: 'font-weight:800;color:#1e3a8a' }, '☁️ Cuenta en uso: ' + (yo ? this.etiqueta(yo) : (act || '—'))),
      otras.map((c) => b('🔁 Pasar a ' + (c.nombre || c.mail), () => this.pasarA(c), 'font-weight:800;color:#15803d')),
      b('➕ Agregar otra cuenta', () => this.agregar()),
      b('✏️ Ponerle nombre a las cuentas', () => this.elegir('¿A cuál le ponés nombre?', (c) => this.renombrar(c))),
      this.lista().length > 1 ? b('🗑 Sacar una cuenta de la lista', () => this.elegir('¿Cuál sacás?', (c) => this.quitar(c))) : null
    ];
  },

  async elegir(tit, fn) {
    const l = this.lista();
    if (!l.length) { toast('Todavía no hay cuentas guardadas', 'err'); return; }
    if (l.length === 1) return fn(l[0]);
    let elegida = null;
    const cuerpo = h('div', null);
    l.forEach((c) => cuerpo.append(h('button', { type: 'button', class: 'btn', style: 'margin:4px 0;width:100%', onclick: () => {
      elegida = c;
      const caja = cuerpo.closest('.dlg'); const cancelar = caja && caja.querySelector('.dlg-b button');
      if (cancelar) cancelar.click(); // cierra la ventanita
    } }, this.etiqueta(c))));
    await dialogo(tit, cuerpo, [['Cancelar', null, '']]);
    if (elegida) await fn(elegida);
  }
};

/* Función escondida: se activa en cada celular tocando 5 veces seguidas la primera línea del menú ☰ y poniendo el código */
const Multicuenta = {
  K: 'fp_multicuenta',
  HUELLA: '8eee801de132a584be4f30c2839d931a0933b0eac15fab69c7e80703e0425859',
  activa() { try { return localStorage.getItem(this.K) === '1'; } catch (_) { return false; } },
  async probar(cod) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('fp-multi:' + String(cod || '').trim().toUpperCase()));
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('') === this.HUELLA;
  },
  async pedir() {
    const c = await pedirTexto('Código', '', 'password');
    if (c == null) return;
    if (!(await this.probar(c))) { toast('Código incorrecto', 'err'); return; }
    try { localStorage.setItem(this.K, '1'); } catch (_) {}
    toast('Listo ✔ Abrí el menú ☰ para cambiar de cuenta');
  },
  async ocultar() {
    if (!(await preguntar('¿Ocultar el cambio de cuenta en este celular? Las cuentas guardadas se borran de este celular (en la compu no se borra nada).', 'Ocultar', 'No'))) return;
    try { localStorage.removeItem(this.K); localStorage.removeItem(Cuentas.K); } catch (_) {}
    toast('Listo ✔');
  }
};

(function () {
  /* Con la función activa, cada vez que se entra con mail y clave la cuenta queda guardada en este celular */
  const entrar = Nube.entrar.bind(Nube);
  Nube.entrar = async function (email, clave) { await entrar(email, clave); if (Multicuenta.activa()) Cuentas.recordar(email, clave); };

  /* Menú ☰ */
  const abrir = MenuTop.abrir.bind(MenuTop);
  MenuTop.abrir = function () {
    abrir();
    const m = document.querySelector('.menu-desp');
    if (!m) return;
    const q = m.querySelector('.quien');
    if (q) { // 5 toques seguidos en la primera línea: pide el código
      let n = 0, t0 = 0;
      q.addEventListener('click', () => {
        const ahora = Date.now(); n = ahora - t0 < 1500 ? n + 1 : 1; t0 = ahora;
        if (n >= 5 && !Multicuenta.activa()) { n = 0; MenuTop.cerrar(); Multicuenta.pedir(); }
      });
    }
    if (!Multicuenta.activa()) return;
    const frag = document.createDocumentFragment();
    Cuentas.opciones(() => MenuTop.cerrar()).flat(9).forEach((x) => { if (x) frag.append(x); });
    const oc = h('button', { type: 'button', onclick: () => { MenuTop.cerrar(); Multicuenta.ocultar(); } }, '🔒 Ocultar cambio de cuenta');
    frag.append(oc);
    if (q && q.nextSibling) m.insertBefore(frag, q.nextSibling); else m.append(frag);
    // con las opciones de cuentas el menú queda más largo que la pantalla: que se pueda deslizar
    const arriba = Math.max(0, m.getBoundingClientRect().top);
    m.style.maxHeight = Math.max(200, window.innerHeight - arriba - 8) + 'px';
    m.style.overflowY = 'auto';
    m.style.webkitOverflowScrolling = 'touch';
    m.style.overscrollBehavior = 'contain';
  };
})();
