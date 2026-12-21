/* Nube (Firebase): la misma pieza la usan el programa de Windows y la app del celular.
   Cada comercio entra con su mail y clave; sus datos quedan en comercios/<su cuenta>/... y nadie más los ve. */
'use strict';

const Nube = {
  ok: false,          // hay configuración de Firebase cargada
  user: null,         // { uid, email } cuando hay sesión
  _db: null, _auth: null, _fake: null, _subs: [],

  init(opts = {}) {
    const cfg = window.FIREBASE_CONFIG;
    if (window.NUBE_FAKE) { this._fake = NubeFake; this.ok = true; NubeFake.onUser((u) => this._setUser(u)); return; }
    if (!cfg || !cfg.apiKey || cfg.apiKey.startsWith('PEGAR') || !window.FB) { this.ok = false; return; }
    const app = FB.initializeApp(cfg);
    this._auth = FB.getAuth(app);
    this._db = FB.initializeFirestore(app, { localCache: opts.offline ? FB.persistentLocalCache() : FB.memoryLocalCache() });
    this.ok = true;
    FB.onAuthStateChanged(this._auth, (u) => this._setUser(u ? { uid: u.uid, email: u.email } : null));
  },
  _setUser(u) { this.user = u; this._subs.forEach((f) => f(u)); },
  onUser(fn) { this._subs.push(fn); if (this.user !== null) fn(this.user); },

  async entrar(email, clave) {
    if (this._fake) return this._fake.entrar(email, clave);
    await FB.setPersistence(this._auth, FB.browserLocalPersistence);
    await FB.signInWithEmailAndPassword(this._auth, email.trim(), clave);
  },
  async crear(email, clave) {
    if (this._fake) return this._fake.crear(email, clave);
    await FB.setPersistence(this._auth, FB.browserLocalPersistence);
    await FB.createUserWithEmailAndPassword(this._auth, email.trim(), clave);
  },
  async olvide(email) { if (this._fake) return; await FB.sendPasswordResetEmail(this._auth, email.trim()); },
  async salir() { if (this._fake) return this._fake.salir(); await FB.signOut(this._auth); },

  _col(t) { return FB.collection(this._db, 'comercios', this.user.uid, t); },

  /** Sube filas (cada una con id). Agrega "srv": la hora del servidor, para saber qué es nuevo. */
  async subir(tabla, rows) {
    if (!rows.length) return 0;
    if (this._fake) return this._fake.subir(this.user.uid, tabla, rows);
    for (let i = 0; i < rows.length; i += 400) {
      const b = FB.writeBatch(this._db);
      for (const r of rows.slice(i, i + 400)) {
        const o = Object.assign({}, r, { srv: FB.serverTimestamp() });
        b.set(FB.doc(this._col(tabla), String(r.id)), o, { merge: true });
      }
      await b.commit();
    }
    return rows.length;
  },

  /** Trae lo que cambió en la nube desde "desde" (milisegundos). Devuelve filas con srv en ms. */
  async bajar(tabla, desde = 0) {
    if (this._fake) return this._fake.bajar(this.user.uid, tabla, desde);
    const out = [];
    let cur = new Date(desde || 0);
    for (;;) {
      const q = FB.query(this._col(tabla), FB.where('srv', '>=', cur), FB.orderBy('srv'), FB.limit(1000));
      const snap = await FB.getDocs(q);
      const rows = snap.docs.map((d) => { const o = d.data(); o.srv = o.srv && o.srv.toMillis ? o.srv.toMillis() : 0; o.id = d.id; return o; });
      out.push(...rows);
      if (rows.length < 1000) break;
      const last = rows[rows.length - 1].srv;
      if (last <= cur.getTime()) break;
      cur = new Date(last);
    }
    return out;
  },

  async guardarMeta(obj) {
    if (this._fake) return this._fake.subir(this.user.uid, '_meta', [Object.assign({ id: 'config' }, obj)]);
    await FB.setDoc(FB.doc(this._col('_meta'), 'config'), obj, { merge: true });
  },
  async leerMeta() {
    if (this._fake) return (this._fake.bajar(this.user.uid, '_meta', 0).find((r) => r.id === 'config')) || {};
    try { const d = await FB.getDoc(FB.doc(this._col('_meta'), 'config')); return d.exists() ? d.data() : {}; } catch (_) { return {}; }
  },

  mensajeError(e) {
    const c = (e && e.code) || '';
    if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return 'Mail o clave incorrectos';
    if (c.includes('email-already-in-use')) return 'Ese mail ya tiene cuenta: usá "Entrar"';
    if (c.includes('weak-password')) return 'La clave tiene que tener al menos 6 letras o números';
    if (c.includes('invalid-email')) return 'El mail no es válido';
    if (c.includes('network') || c.includes('unavailable')) return 'Sin internet. Probá de nuevo cuando haya conexión';
    if (c.includes('permission')) return 'La nube no dio permiso (revisar reglas de Firebase)';
    return (e && e.message) || String(e);
  }
};

/* Nube de prueba (sin internet), solo para probar el programa. Guarda en el navegador. */
const NubeFake = {
  _k: 'nube_fake_v1',
  _load() { try { return JSON.parse(localStorage.getItem(this._k)) || { users: {}, data: {}, clock: 1 }; } catch (_) { return { users: {}, data: {}, clock: 1 }; } },
  _save(s) { localStorage.setItem(this._k, JSON.stringify(s)); },
  _fn: null,
  onUser(fn) { this._fn = fn; const u = sessionStorage.getItem('nube_fake_user'); fn(u ? JSON.parse(u) : null); },
  _login(u) { sessionStorage.setItem('nube_fake_user', JSON.stringify(u)); this._fn && this._fn(u); },
  entrar(email, clave) { const s = this._load(); const u = s.users[email]; if (!u || u.clave !== clave) { const e = new Error('x'); e.code = 'auth/invalid-credential'; throw e; } this._login({ uid: u.uid, email }); },
  crear(email, clave) { const s = this._load(); if (s.users[email]) { const e = new Error('x'); e.code = 'auth/email-already-in-use'; throw e; } s.users[email] = { uid: 'u' + Object.keys(s.users).length, clave }; this._save(s); this._login({ uid: s.users[email].uid, email }); },
  salir() { sessionStorage.removeItem('nube_fake_user'); this._fn && this._fn(null); },
  subir(uid, t, rows) {
    const s = this._load(); const col = ((s.data[uid] = s.data[uid] || {})[t] = s.data[uid][t] || {});
    s.clock = Math.max(s.clock + 1, Date.now());
    for (const r of rows) col[r.id] = Object.assign(col[r.id] || {}, JSON.parse(JSON.stringify(r)), { srv: s.clock });
    this._save(s); return rows.length;
  },
  bajar(uid, t, desde) { const s = this._load(); const col = (s.data[uid] || {})[t] || {}; return Object.values(col).filter((r) => r.srv >= (desde || 0)).sort((a, b) => a.srv - b.srv).map((r) => Object.assign({}, r)); }
};
