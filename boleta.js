/* 🧾 Cargar boleta con foto (versión Pro): el celu lee la boleta con el lector de texto de Android (gratis, sin internet),
   reconoce el proveedor y los productos, y la manda a la compu, donde se revisa y se confirma. */
'use strict';

/* ---------- Lectura de la boleta (lo mismo en la compu y en el celular) ----------
   Recibe las palabras que leyó el lector de texto (con su lugar en la foto) y arma:
   - el encabezado: proveedor (nombre, CUIT, dirección, teléfono), número de factura y total;
   - los renglones: descripción, cantidad (o kilos), costo unitario e importe.
   También compara descripciones aunque estén escritas distinto ("COCA COLA 1.5L" = "Coca-Cola 1,5 L"). */
const BolCore = {
  /* ---------- números de la boleta: "1.234,56", "1234.56", "1,5", "$ 500" ---------- */
  limpiaNum(t) { return String(t || '').replace(/^\$+/, '').replace(/[$]/g, '').replace(/^[(]|[)]$/g, ''); },
  esNum(t) { const s = this.limpiaNum(t); return /^-?(\d{1,3}([.,]\d{3})+([.,]\d{1,3})?|\d+([.,]\d+)?)$/.test(s); },
  esPct(t) { return /^-?\d+([.,]\d+)?%$/.test(String(t || '')); },
  /** Posibles valores de un número (con "1.500" no se sabe si es mil quinientos o uno y medio) */
  valores(t) {
    const s = this.limpiaNum(t);
    const out = [];
    const ad = (v) => { if (isFinite(v) && !out.includes(v)) out.push(v); };
    const p = s.lastIndexOf('.'), c = s.lastIndexOf(',');
    if (p >= 0 && c >= 0) {
      if (c > p) ad(parseFloat(s.replace(/\./g, '').replace(',', '.'))); else ad(parseFloat(s.replace(/,/g, '')));
    } else if (c >= 0) {
      if (/^-?\d{1,3}(,\d{3})+$/.test(s)) ad(parseFloat(s.replace(/,/g, '')));
      ad(parseFloat(s.slice(0, c).replace(/,/g, '') + '.' + s.slice(c + 1)));
    } else if (p >= 0) {
      if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) ad(parseFloat(s.replace(/\./g, '')));
      ad(parseFloat(s.split('.').length > 2 ? s.replace(/\.(?=.*\.)/g, '') : s));
    } else ad(parseFloat(s));
    return out;
  },
  r3(n) { return Math.round(n * 1000) / 1000; },
  r2(n) { return Math.round(n * 100) / 100; },

  /* ---------- palabras → renglones de la foto ---------- */
  /** words: [{t, x, y, w, h}] → [{texto, words}] ordenados de arriba hacia abajo (sigue los renglones aunque la foto esté un poco torcida) */
  filas(words) {
    let ws = (words || []).filter((w) => w && String(w.t || '').trim()).map((w) => ({ t: String(w.t).trim(), x: +w.x || 0, y: +w.y || 0, w: +w.w || 0, h: +w.h || 0 }));
    // fuera lo que no es texto: tachones, tildes, manchas (sin letras ni números)
    ws = ws.filter((w) => /[A-Za-z0-9ÁÉÍÓÚÑáéíóúñ]/.test(w.t));
    if (!ws.length) return [];
    const hs = ws.map((w) => w.h).filter((x) => x > 0).sort((a, b) => a - b);
    const H = hs.length ? hs[Math.floor(hs.length / 2)] || 10 : 10;
    // las palabras muy altas son manchas o letra a mano grande: no sirven para seguir el renglón
    ws = ws.filter((w) => !(w.h > H * 2.6));
    const cyDe = (w) => w.y + w.h / 2;
    const normal = (w) => w.h <= H * 1.6;
    ws.sort((a, b) => a.x - b.x);
    const rows = [];
    /** Altura que debería tener el renglón en la posición x (sigue la inclinación de la foto) */
    const esperado = (r, x) => {
      const ok = r.words.filter(normal);
      const us = (ok.length ? ok : r.words).slice(-4);
      if (us.length < 2) return cyDe(us[0]);
      const a = us[0], b = us[us.length - 1];
      const dx = (b.x + b.w / 2) - (a.x + a.w / 2);
      if (dx < H * 3) return us.reduce((s, w) => s + cyDe(w), 0) / us.length;
      let k = (cyDe(b) - cyDe(a)) / dx;
      k = Math.max(-0.08, Math.min(0.08, k));
      return cyDe(b) + k * (x - (b.x + b.w / 2));
    };
    for (const w of ws) {
      const cy = cyDe(w);
      let best = null, bd = 1e9;
      for (const r of rows) {
        const u = r.words[r.words.length - 1];
        if (u.x + u.w * 0.5 > w.x + 1) continue;
        const d = Math.abs(cy - esperado(r, w.x + w.w / 2));
        if (d < H * 0.6 && d < bd) { best = r; bd = d; }
      }
      if (best) best.words.push(w); else rows.push({ words: [w] });
    }
    // renglones partidos (una palabra que quedó sola atrás de otra): se juntan si están a la misma altura
    for (const r of rows) { const ok = r.words.filter(normal); r.cy = (ok.length ? ok : r.words).reduce((s, w) => s + cyDe(w), 0) / (ok.length || r.words.length); r.x0 = r.words[0].x; }
    rows.sort((a, b) => a.cy - b.cy || a.x0 - b.x0);
    const out = [];
    for (const r of rows) {
      const p = out[out.length - 1];
      const pu = p && p.words[p.words.length - 1];
      if (p && pu.x + pu.w <= r.words[0].x + 2 && Math.abs(esperado(p, r.words[0].x) - cyDe(r.words[0])) < H * 0.5) { p.words.push(...r.words); continue; }
      out.push(r);
    }
    return out.map((r) => {
      const toks = [];
      for (const w of r.words) for (let t of w.t.split(/\s+/)) {
        if (!t) continue;
        // el lector a veces lee la letra o en vez del cero: "3,550.oo" → "3,550.00"
        if (/^\$?(?=[^a-z]*\d)[\d.,oO]+$/.test(t) && /\d/.test(t)) t = t.replace(/[oO]/g, '0');
        // y los dos ceros de los centavos como letras: "5180.cn", "518,oa", "3160,w" → ",00"
        if (/^\$?\d[\d.,]*[.,][a-zA-Z]{1,2}$/.test(t) && /[.,][oOcCnNwWaAuUeEqQ]{1,2}$/.test(t)) t = t.replace(/([.,])[a-zA-Z]{1,2}$/, '$100');
        // el lector a veces corta los decimales: "23561" ",25" → "23561,25"
        if (/^[.,]\d{1,3}$/.test(t) && toks.length && /^\$?\d[\d.,]*$/.test(toks[toks.length - 1]) && !/[.,]\d{1,3}$/.test(toks[toks.length - 1])) { toks[toks.length - 1] += t; continue; }
        toks.push(t);
      }
      return { texto: toks.join(' '), toks };
    });
  },

  /* ---------- encabezado ---------- */
  NO_NOMBRE: /(FACTURA|REMITO|PRESUPUESTO|ORIGINAL|DUPLICADO|TRIPLICADO|DOCUMENTO|COMPROBANTE|C\.?U\.?I\.?T|FECHA|IVA|I\.V\.A|RESPONSABLE|MONOTRIBUT|CONSUMIDOR|INGRESOS|INICIO|PUNTO DE VENTA|C[OÓ]DIGO|SE[ÑN]OR|SR\.|CLIENTE|DOMICILIO|TEL[EÉ]F|CEL\b|HOJA|P[AÁ]GINA|NO V[AÁ]LIDO|CONDICI[OÓ]N|VENDEDOR|CANT|DESCRIPCI[OÓ]N|PRECIO|IMPORTE|TOTAL|N[º°o]\s*\d)/i,
  cuitOk(c) {
    if (!/^\d{11}$/.test(c)) return false;
    const m = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
    let s = 0; for (let i = 0; i < 10; i++) s += +c[i] * m[i];
    let d = 11 - (s % 11); if (d === 11) d = 0; if (d === 10) d = 9;
    return d === +c[10];
  },
  encabezado(rows, hastaFila) {
    const top = rows.slice(0, Math.max(3, hastaFila != null ? hastaFila : 14));
    const enc = { nombre: '', cuit: '', direccion: '', telefono: '', factura: '', fecha: '', total: 0 };
    // CUIT: el primero que aparece (el del proveedor va arriba); si hay varios, el que tiene el dígito bien
    const cuits = [];
    rows.forEach((r, i) => { const re = /\b(20|23|24|27|30|33|34)[-\s.]?(\d{8})[-\s.]?(\d)\b/g; let m; while ((m = re.exec(r.texto))) cuits.push({ c: m[1] + m[2] + m[3], i }); });
    const ok = cuits.filter((x) => this.cuitOk(x.c));
    enc.cuit = (ok[0] || cuits[0] || {}).c || '';
    for (const r of top) {
      const t = r.texto.trim();
      let m;
      if (!enc.nombre && (m = t.match(/(^de|raz[oó]n social|nombre)\s*:\s*(.{3,})/i)) && !/consumidor final/i.test(m[2])) enc.nombre = m[2].split(/\s(?=DOCUMENTO|N[º°o]\b|FECHA|C\.?U\.?I\.?T|ORIGINAL|PRESUPUESTO|FACTURA|REMITO|IVA)/i)[0].trim();
      if (!enc.direccion && (m = t.match(/(domicilio( comercial)?|direcci[oó]n|dir\.)\s*:?\s*(.{4,})/i))) enc.direccion = m[3].replace(/\b(tel|cel)\b.*$/i, '').trim();
      if (!enc.telefono && (m = t.match(/(tel[eé]?f?o?n?o?s?|tel\.|cel(ular)?|whats?app|wsp)\s*[:.]?\s*([+\d(][\d\s\-()/.]{6,})/i))) enc.telefono = m[3].replace(/[^\d]/g, '');
    }
    if (!enc.telefono) { for (const r of top) { const m = r.texto.match(/\b(11|15)[\s-]?\d{4}[\s-]?\d{4}\b/); if (m) { enc.telefono = m[0].replace(/\D/g, ''); break; } } }
    if (!enc.nombre) {
      for (const r of top) {
        // se sacan las palabras que suelen ir en el mismo renglón que el nombre (ORIGINAL, PRESUPUESTO, la letra X…)
        const t = r.texto.replace(/[|_*~]+/g, ' ').replace(/\b(ORIGINAL|DUPLICADO|TRIPLICADO|PRESUPUESTO|FACTURA|REMITO|COMPROBANTE)\b/gi, ' ').replace(/(^|\s)[ABCX](?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
        const letras = (t.match(/[A-Za-zÁÉÍÓÚÑáéíóúñ]/g) || []).length;
        if (letras < 4 || this.NO_NOMBRE.test(t) || /\b(20|23|24|27|30|33|34)[-\s.]?\d{8}/.test(t) || /^\W*[ABCX]\W*$/.test(t)) continue;
        if (/^(av\.?|avda|avenida|calle|ruta|bv\.?)\s/i.test(t)) continue;
        if ((t.match(/\d/g) || []).length > letras) continue;
        enc.nombre = t; break;
      }
    }
    if (!enc.direccion) {
      for (const r of top) {
        const t = r.texto.split(/\s(?:X|N[º°o]\.?)\s/)[0].trim();
        if (t === enc.nombre || this.NO_NOMBRE.test(t)) continue;
        if (/^(av\.?|avda|avenida|calle|ruta|bv\.?|pje\.?|pasaje)?\s*[A-Za-zÁÉÍÓÚÑáéíóúñ.]{3,}( [A-Za-zÁÉÍÓÚÑáéíóúñ.]+)*\s+\d{1,5}\b/i.test(t) && (t.match(/\d/g) || []).length <= 6) { enc.direccion = t; break; }
      }
    }
    for (const r of rows) { const m = r.texto.match(/\b(\d{4,5})\s*-\s*(\d{6,8})\b/); if (m) { enc.factura = m[1] + '-' + m[2]; break; } }
    if (!enc.factura) for (const r of top) { const m = r.texto.match(/\bN[º°o]\.?\s*:?\s*(\d{3,})/i); if (m) { enc.factura = m[1]; break; } }
    for (const r of rows) { const m = r.texto.match(/\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})\b/); if (m && +m[1] <= 31 && +m[2] <= 12) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; enc.fecha = `${y}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`; break; } }
    // total: el último renglón que dice TOTAL (no subtotal), el número más grande de ese renglón
    for (let i = rows.length - 1; i >= 0; i--) {
      const t = rows[i].texto;
      if (!/\bTOTAL\b/i.test(t) || /SUB\s*-?\s*TOTAL/i.test(t)) continue;
      const ns = rows[i].toks.filter((x) => this.esNum(x)).map((x) => this.valores(x)[0]).filter((v) => v > 0);
      if (ns.length) { enc.total = Math.max(...ns); break; }
    }
    return enc;
  },

  /* ---------- renglones de productos ---------- */
  NO_ITEM: /\b(SUB\s*-?\s*TOTAL|TOTAL|I\.?V\.?A\.?|C\.?U\.?I\.?T|FECHA|FACTURA|REMITO|DOMICILIO|TEL[EÉ]FONO|INGRESOS BRUTOS|IIBB|INICIO DE ACT|CONDICI[OÓ]N|SALDO|VUELTO|PERCEPCI[OÓ]N|PERCEP|NETO GRAVADO|CAE|VENCIMIENTO CAE|HOJA|P[AÁ]GINA|P[AÁ]G\.?\s*\d+\s*DE|RECIB[IÍ]|FIRMA|ACLARACI[OÓ]N|TRANSPORTE)\b/i,
  renglon(row) {
    const toks = row.toks.filter((t) => t !== '$' && t !== '|' && t !== '-');
    const cls = toks.map((t, i) => (this.esPct(t) ? 'p' : this.esNum(t) ? 'n' : (/^\$?\d+[.,]\S*[A-Za-z]/.test(t) || /^\d{3,}[A-Za-z]{1,2}$/.test(t)) && !/^\d+[.,]?\d*(ml|l|lt|lts|g|gr|grs|kg|kgs|cc|u|un|mg|cm|x\d*)$/i.test(t) ? 'g' : (i > 0 && /^(kgs?|kilos?|un|u|uni|unid|und|lts?)\.?$/i.test(t) && this.esNum(toks[i - 1]) ? 'u' : 'w')));
    const pcts = toks.filter((t, i) => cls[i] === 'p').map((t) => parseFloat(t.replace(',', '.'))).filter((d) => d > 0 && d < 100);
    const palabras = toks.filter((t, i) => cls[i] === 'w' && /[A-Za-zÁÉÍÓÚÑáéíóúñ]{2,}/.test(t));
    if (!palabras.length) return null;
    const fi = cls.findIndex((c, i) => c === 'w' && /[A-Za-z]/.test(toks[i]));
    let li = -1; for (let i = cls.length - 1; i >= 0; i--) if (cls[i] === 'w') { li = i; break; }
    const nums = [];
    let codigo = '';
    toks.forEach((t, i) => {
      if (cls[i] !== 'n') return;
      if (/^\d{7,14}$/.test(t)) { if (!codigo && (i < fi || i > li)) codigo = t; return; }
      if (i < fi || i > li) nums.push({ i, t, vals: this.valores(t), lead: i < fi });
    });
    // la descripción: entre la primera y la última palabra (sin "KG", "UN" sueltos al final)
    let desc = toks.slice(fi, li + 1).filter((t, j) => cls[fi + j] !== 'g').join(' ').replace(/\s+/g, ' ').trim();
    let porKgTxt = toks.some((t, i) => cls[i] === 'u' && /^k/i.test(t)) || /\bX\s*KG\b/i.test(desc);
    if (!/\bX\s*KGS?\.?$/i.test(desc)) desc = desc.replace(/\s+\b(UN|UNI|UNID|UND|U|KG|KGS|BUL|BULTO|CJ|CAJA)\.?$/i, '').trim();
    if ((desc.match(/[A-Za-zÁÉÍÓÚÑáéíóúñ]/g) || []).length < 3) return null;
    // tiene que haber al menos una palabra de verdad (no un número mal leído como "129.noo")
    if (!desc.split(' ').some((w) => /^[A-Za-zÁÉÍÓÚÑáéíóúñ.()\/-]{3,}$/.test(w))) return null;
    if (!nums.length) return null;
    const tol = (imp) => Math.max(0.6, Math.abs(imp) * 0.015);
    const ultimo = nums[nums.length - 1].i;
    let best = null;
    for (let k = nums.length - 1; k >= 0; k--) {
      for (const imp of nums[k].vals) {
        if (!(imp > 0)) continue;
        for (let a = 0; a < nums.length; a++) {
          if (a === k) continue;
          for (let b = 0; b < nums.length; b++) {
            if (b === k || b === a) continue;
            for (const q of nums[a].vals) for (const p of nums[b].vals) {
              const prim = (p === nums[b].vals[0] ? 1 : 0) + (imp === nums[k].vals[0] ? 1 : 0);
              if (!(q > 0 && p > 0)) continue;
              let pe = p;
              if (Math.abs(q * p - imp) > tol(imp)) {
                // con bonificación: cantidad × precio − el % = importe (el costo queda el que pagás)
                const d = pcts.find((x) => Math.abs(q * p * (1 - x / 100) - imp) <= tol(imp));
                if (d == null) continue;
                pe = p * (1 - d / 100);
              }
              const s = (nums[k].i === ultimo ? 4 : 0) + (a < b ? 1 : 0) + (Number.isInteger(q) ? 1 : 0) + (q < 1000 ? 1 : 0) + (nums[a].lead ? 1 : 0) + (b === k - 1 || (a === k - 1 && b === k - 2) ? 1 : 0) - (q === 1 && p === imp ? 0.5 : 0) + prim + (porKgTxt && !Number.isInteger(q) ? 2 : 0);
              if (!best || s > best.s) best = { s, q, p: pe, imp };
            }
          }
        }
      }
    }
    let dudoso = false;
    if (!best) {
      dudoso = true;
      const tr = nums.filter((x) => !x.lead);
      const ld = nums.filter((x) => x.lead);
      if (tr.length >= 2) {
        const imp = tr[tr.length - 1].vals[0], p = tr[tr.length - 2].vals[0];
        const q = p > 0 ? imp / p : 1;
        best = { q: Math.abs(q - Math.round(q)) < 0.02 ? Math.round(q) : this.r3(q), p, imp };
      } else if (tr.length === 1 && ld.length) {
        const q = ld[0].vals[0], imp = tr[0].vals[0];
        best = { q, p: q > 0 ? this.r2(imp / q) : imp, imp };
      } else {
        const imp = nums[nums.length - 1].vals[0];
        best = { q: 1, p: imp, imp };
      }
    }
    const kg = !Number.isInteger(best.q) || (porKgTxt && best.q < 50 && !Number.isInteger(best.q * 1));
    // el código del proveedor (ej. 4099): un número entero corto después de la descripción que no es ni cantidad ni precio
    let codProv = '';
    for (const x of nums) {
      if (x.lead || !/^\d{3,6}$/.test(x.t)) continue;
      const v = +x.t;
      if (v === best.q || Math.abs(v - best.p) < 0.01 || Math.abs(v - best.imp) < 0.01) continue;
      codProv = x.t; break;
    }
    return { desc, codigo, codProv, cant: kg ? this.r3(best.q) : best.q, kg: !!kg, pu: this.r2(best.p), imp: this.r2(best.imp), dudoso };
  },
  CABECERA: /(CANT|CANTIDAD|UNID|KG).*(DESCRIP|PRODUCTO|ART[IÍ]CULO|DETALLE)|(DESCRIP|PRODUCTO|ART[IÍ]CULO|DETALLE).*(PRECIO|IMPORTE|SUBTOTAL|TOTAL|P\.?\s?UNIT)/i,
  renglones(rows) {
    const out = [];
    // si la boleta tiene la fila de títulos (Cantidad / Producto / Precio…), los productos son los de abajo
    const cab = rows.findIndex((r) => this.CABECERA.test(r.texto));
    rows.forEach((r, i) => {
      if (cab >= 0 && i <= cab) return;
      if (this.NO_ITEM.test(r.texto)) return;
      const it = this.renglon(r);
      if (it) { it.fila = i; out.push(it); }
    });
    return out;
  },
  /** Todo junto: palabras → { enc, items } */
  leer(words) {
    const rows = this.filas(words);
    const items = this.renglones(rows);
    const enc = this.encabezado(rows, items.length ? items[0].fila : null);
    this.corregirConTotal(items, enc.total);
    return { enc, items, filas: rows.map((r) => r.texto) };
  },
  /** Si la suma no da el total, busca UN renglón con un cero de más o de menos (60 en vez de 6, 36000 en vez de 3600)
      que al corregirlo haga coincidir la suma. Ese renglón queda marcado para que lo revises. */
  corregirConTotal(items, total) {
    if (!(total > 0) || !items.length) return;
    const suma = () => this.r2(items.reduce((s, it) => s + it.imp, 0));
    const tol = Math.max(1, total * 0.001);
    if (Math.abs(suma() - total) <= tol) return;
    const sol = [];
    items.forEach((it, i) => {
      const alts = [];
      for (const f of [10, 0.1, 100, 0.01]) {
        alts.push({ cant: it.kg ? this.r3(it.cant * f) : it.cant * f, pu: it.pu, imp: this.r2(it.imp * f) });
        alts.push({ cant: it.cant, pu: this.r2(it.pu * f), imp: this.r2(it.imp * f) });
      }
      alts.push({ cant: it.cant, pu: it.pu, imp: this.r2(it.cant * it.pu) });
      for (const a of alts) {
        if (!(a.imp > 0) || Math.abs(a.cant * a.pu - a.imp) > Math.max(0.6, a.imp * 0.015)) continue;
        if (!it.kg && !Number.isInteger(a.cant)) continue;
        if (Math.abs(suma() - it.imp + a.imp - total) <= tol) sol.push({ i, a });
      }
    });
    const quien = [...new Set(sol.map((x) => x.i))];
    if (quien.length !== 1) return; // si hay más de una forma de arreglarlo, mejor que lo mires vos
    const { i, a } = sol[0];
    Object.assign(items[i], { cant: a.cant, pu: a.pu, imp: a.imp, dudoso: true, corregido: true });
  },

  /* ---------- comparar descripciones ---------- */
  STOP: new Set(['de', 'del', 'la', 'el', 'los', 'las', 'con', 'y', 'en', 'por', 'p', 'u', 'un', 'uni', 'unid', 'und', 'x', 'c', 'cu', 'c/u']),
  tokens(s) {
    let t = String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    t = t.replace(/(\d)\s*[.,]\s*(\d)/g, '$1.$2');
    t = t.replace(/[^a-z0-9.ñ]+/g, ' ');
    t = t.replace(/(\d+(?:\.\d+)?)\s*(lts?|litros?|l|cc|ml|cm3|grs?|gramos?|g|kgs?|kilos?|k)(?![a-z])/g, (m, n, u) => {
      let v = parseFloat(n); let un;
      if (/^(l|lt|lts|litro|litros)$/.test(u)) { v *= 1000; un = 'ml'; } else if (/^(cc|ml|cm3)$/.test(u)) un = 'ml';
      else if (/^(kg|kgs|kilo|kilos|k)$/.test(u)) { v *= 1000; un = 'g'; } else un = 'g';
      return ' ' + Math.round(v) + un + ' ';
    });
    t = t.replace(/\bx\s*(\d+)\b/g, ' x$1 ');
    t = t.replace(/(\d)\.(?!\d)|\.(?!\d)/g, '$1 ').replace(/(^|\s)\./g, ' ');
    return t.split(/\s+/).filter((w) => w && !this.STOP.has(w) && w !== '.');
  },
  /** La "clave" con la que se recuerda un renglón de la boleta */
  clave(s) { return this.tokens(s).join(' '); },
  lev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  },
  sim(t, u) {
    if (t === u) return 1;
    if (/\d/.test(t) || /\d/.test(u)) return 0;
    if (t.length >= 3 && u.length >= 3 && (t.startsWith(u) || u.startsWith(t))) return 0.85;
    if (t.length >= 5 && u.length >= 5 && this.lev(t, u) <= 1) return 0.85;
    if (t.length >= 4 && u.length > t.length + 2 && u.includes(t)) return 0.75;
    if (t.length >= 7 && u.length >= 7 && this.lev(t, u) <= 2) return 0.7;
    return 0;
  },
  esMedida(w) { return /^\d+(ml|g)$|^x\d+$/.test(w); },
  /** Qué tan parecidas son dos descripciones: 0 (nada) a 1 (iguales) */
  parecido(a, b) {
    const A = Array.isArray(a) ? a : this.tokens(a), B = Array.isArray(b) ? b : this.tokens(b);
    if (!A.length || !B.length) return 0;
    const jun = (X) => X.concat(X.slice(0, -1).map((w, i) => w + X[i + 1]));
    const Bx = jun(B), Ax = jun(A);
    const lado = (X, Y) => X.reduce((s, t) => s + Math.max(0, ...Y.map((u) => this.sim(t, u))), 0);
    // pesa más que esté todo el nombre tuyo (b) en el renglón de la boleta (a), que suele traer palabras de más
    const cubreB = lado(B, Ax) / B.length, cubreA = lado(A, Bx) / A.length;
    let s = 0.6 * cubreB + 0.4 * cubreA;
    const mA = A.filter((w) => this.esMedida(w)), mB = B.filter((w) => this.esMedida(w));
    if (mA.length && mB.length && !mA.some((m) => mB.includes(m))) s *= 0.4;
    return Math.min(1, s);
  },
  /** Cuánto del nombre b aparece en a (1 = todo) */
  cubre(a, b) {
    const A = Array.isArray(a) ? a : this.tokens(a), B = Array.isArray(b) ? b : this.tokens(b);
    if (!A.length || !B.length) return 0;
    const Ax = A.concat(A.slice(0, -1).map((w, i) => w + A[i + 1]));
    return B.reduce((s, t) => s + Math.max(0, ...Ax.map((u) => this.sim(t, u))), 0) / B.length;
  },
  /** El producto que se toma solo (después lo revisás): muy parecido, o tu nombre completo está en el renglón */
  auto(desc, cs) {
    if (!cs[0]) return null;
    const s0 = cs[0].s, s1 = cs[1] ? cs[1].s : 0;
    if (s0 >= 0.8 && s0 - s1 >= 0.08) return cs[0].a;
    const B = cs[0].a._tk || this.tokens(cs[0].a.descripcion);
    if (B.length >= 2 && s0 >= 0.6 && s0 - s1 >= 0.03 && this.cubre(desc, B) >= 0.99) return cs[0].a;
    return null;
  },
  /** Los productos más parecidos: [{a, s}] */
  candidatos(desc, arts, n = 8) {
    const A = this.tokens(desc);
    const out = [];
    for (const a of arts) {
      const s = this.parecido(A, a._tk || (a._tk = this.tokens([a.descripcion, a.marca].filter(Boolean).join(' '))));
      if (s >= 0.3) out.push({ a, s });
    }
    return out.sort((x, y) => y.s - x.s).slice(0, n);
  },

  /* ---------- categoría sugerida según el nombre ---------- */
  RUBROS: [
    ['GASEOSAS', /\b(coca|pepsi|sprite|fanta|7 ?up|seven|gaseosa|manaos|cunnington|schweppes|paso de los toros|mirinda|crush|secco|pritty)/],
    ['BEBIDAS', /\b(agua|jugo|cerveza|vino|fernet|aquarius|levite|gatorade|powerade|speed|monster|baggio|cepita|quilmes|brahma|stella|andes|heineken|campari|aperitivo|sidra|champagne|whisky|vodka|gancia|branca)/],
    ['LACTEOS', /\b(leche|yogur|yogurt|manteca|crema|dulce de leche|serenisima|sancor|danone|casancrem|ilolay|tregar|postre|flan)/],
    ['FIAMBRES', /\b(jamon|salame|mortadela|paleta|salchichon|bondiola|fiambre|cremoso|mozzarella|muzzarella|reggianito|provolone|queso|lomito|pategras|leberwurst|chorizo|salamin)/],
    ['GOLOSINAS', /\b(alfajor|chocolate|caramelo|chicle|turron|bon ?o ?bon|oblea|chupetin|gomita|mantecol|beldent|topline|mogul|rocklets|tita|rhodesia|havanna|cofler|milka|block|jorgito|guaymallen|pastilla|halls|menthoplus)/],
    ['CIGARRILLOS', /\b(marlboro|philip|camel|lucky|chesterfield|cigarrillo|parisiennes|red point|lark|derby|benson|kent|particulares|melbourne)/],
    ['LIMPIEZA', /\b(lavandina|detergente|suavizante|limpiador|cif|ayudin|magistral|skip|procenex|poett|esponja|trapo|bolsa de residuo|residuos|desengrasante|mr musculo|vim|odex|lysoform|blem|ala\b|zorro|virulana|fluido)/],
    ['PERFUMERIA', /\b(shampoo|acondicionador|desodorante|jabon|pasta dental|dentifrico|colgate|rexona|dove|axe|papel higienico|toallita|afeitar|algodon|crema dental|cepillo|toalla femenina|panal|pañal|higienol|elite|campanita)/],
    ['ALMACEN', /\b(arroz|fideo|harina|azucar|aceite|yerba|cafe|te\b|mate cocido|galletita|pure|tomate|polenta|sal\b|vinagre|mayonesa|ketchup|mostaza|arveja|atun|lenteja|pan\b|galleta|choclo|caldo|sopa|edulcorante|cacao|mermelada|dulce|grisin|tostada|bizcocho|avena|garbanzo|poroto|condimento|oregano|pimienta)/]
  ],
  rubroSug(desc, existentes) {
    const t = this.tokens(desc).join(' ');
    const ok = (n) => !existentes || !existentes.length || existentes.includes(n);
    for (const [r, re] of this.RUBROS) if (re.test(t) && ok(r)) return r;
    return ok('VARIOS') ? 'VARIOS' : (existentes && existentes[0]) || '';
  },
  /** Nombre lindo para el producto nuevo (de "COCA COLA 1.5L X6" queda igual; solo se limpian símbolos sueltos) */
  nombreNuevo(desc) { return String(desc || '').replace(/[|_*~"]+/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase(); },
  idClave(k) { let h = 2166136261; for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 16777619); } return 'e' + (h >>> 0).toString(36) + k.length.toString(36); },
  digitos(s) { return String(s || '').replace(/\D/g, ''); }
};

/* ---------- 🤖 Leer la boleta con IA (Gemini de Google) ----------
   Se le manda la foto y devuelve los renglones ya armados. Necesita internet y la "clave de IA" (se saca gratis en aistudio.google.com).
   Si no hay internet, se terminó el uso gratis del día o la clave no anda, el programa sigue con el lector de siempre. */
const BolIA = {
  MODELOS: ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite'],
  PEDIDO: 'Sos un asistente que lee boletas, facturas, remitos y presupuestos de proveedores de comercios argentinos. ' +
    'Leé la imagen y devolvé SOLO un JSON con esta forma: ' +
    '{"proveedor":{"nombre":"","cuit":"","direccion":"","telefono":""},"factura":"","fecha":"AAAA-MM-DD","total":0,' +
    '"items":[{"descripcion":"","codigo_proveedor":"","codigo_barras":"","cantidad":0,"kilos":0,"precio_unitario":0,"importe":0}]}. ' +
    'Reglas: el proveedor es quien EMITE la boleta (arriba), no el cliente ni "consumidor final". ' +
    'Un item por cada renglón de producto, en el mismo orden. "descripcion" tal cual está impresa. ' +
    'Si el renglón tiene kilos (fiambres, quesos, productos por peso), poné los kilos en "kilos"; si no, "kilos" va en 0. ' +
    '"precio_unitario" es el precio por unidad o por kilo YA con la bonificación o descuento del renglón. "importe" es el subtotal del renglón. ' +
    '"codigo_proveedor" es el código interno corto del proveedor si hay columna de código; "codigo_barras" solo si es un código de barras de 8 a 14 dígitos. ' +
    '"total" es el importe total de la boleta. Los números sin separador de miles y con punto decimal (ej. 12900.5). ' +
    'IGNORÁ todo lo escrito a mano, tachado o agregado con birome (precios de venta anotados, tildes, cuentas). ' +
    'No inventes renglones: si algo no se lee, dejalo vacío o en 0.',
  hay(clave) { return !!String(clave || '').trim(); },
  /** Llama a Gemini. Devuelve { ok, datos } o { ok:false, motivo: 'clave'|'cupo'|'red'|'error', error } */
  async leer(clave, base64, mime) {
    clave = String(clave || '').trim();
    if (!clave) return { ok: false, motivo: 'clave', error: 'Falta la clave de IA' };
    let ultimo = { ok: false, motivo: 'error', error: 'No se pudo leer' };
    for (const modelo of this.MODELOS) {
      let r, txt;
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const t = ctl ? setTimeout(() => ctl.abort(), 90000) : null;
      try {
        r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + modelo + ':generateContent', {
          method: 'POST', signal: ctl ? ctl.signal : undefined,
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': clave },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ inline_data: { mime_type: mime || 'image/jpeg', data: base64 } }, { text: this.PEDIDO }] }],
            generationConfig: { temperature: 0, responseMimeType: 'application/json' }
          })
        });
        txt = await r.text();
      } catch (e) {
        if (t) clearTimeout(t);
        return { ok: false, motivo: 'red', error: 'Sin internet o no respondió' };
      }
      if (t) clearTimeout(t);
      if (r.status === 404) { ultimo = { ok: false, motivo: 'error', error: 'Modelo no disponible: ' + modelo }; continue; }
      if (r.status === 429) { ultimo = { ok: false, motivo: 'cupo', error: 'Se terminó el uso gratis de hoy' }; continue; }
      if (r.status === 400 || r.status === 401 || r.status === 403) {
        if (/API[_ ]?key|API_KEY_INVALID|PERMISSION_DENIED|unregistered callers/i.test(txt || '')) return { ok: false, motivo: 'clave', error: 'La clave de IA no es válida' };
        ultimo = { ok: false, motivo: 'error', error: 'Gemini no aceptó el pedido (' + r.status + ')' }; continue;
      }
      if (!r.ok) { ultimo = { ok: false, motivo: 'error', error: 'Gemini respondió con error (' + r.status + ')' }; continue; }
      try {
        const j = JSON.parse(txt);
        const partes = (((j.candidates || [])[0] || {}).content || {}).parts || [];
        let s = partes.map((p) => p.text || '').join('').trim();
        s = s.replace(/^```(json)?/i, '').replace(/```$/, '').trim();
        const datos = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1));
        if (!datos || !Array.isArray(datos.items)) throw new Error('sin renglones');
        return { ok: true, datos, modelo };
      } catch (e) { ultimo = { ok: false, motivo: 'error', error: 'La respuesta de la IA no se entendió' }; continue; }
    }
    return ultimo;
  },
  /** Prueba la clave con un pedido chiquito (sin foto) */
  async probar(clave) {
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': String(clave || '').trim() } });
      if (r.ok) return { ok: true };
      return { ok: false, error: r.status === 400 || r.status === 403 ? 'La clave no es válida' : 'Google respondió ' + r.status };
    } catch (_) { return { ok: false, error: 'Sin internet' }; }
  },
  n(v) { if (typeof v === 'number') return isFinite(v) ? v : 0; const s = String(v == null ? '' : v).replace(/[$\s]/g, ''); return BolCore.valores(s)[0] || 0; },
  /** Lo que devolvió la IA → la misma forma que el lector de siempre: { enc, items } */
  aBoleta(d) {
    const p = d.proveedor || {};
    const enc = {
      nombre: String(p.nombre || '').trim(), cuit: BolCore.digitos(p.cuit).length === 11 ? BolCore.digitos(p.cuit) : '',
      direccion: String(p.direccion || '').trim(), telefono: BolCore.digitos(p.telefono),
      factura: String(d.factura || '').trim(), fecha: /^\d{4}-\d{2}-\d{2}$/.test(String(d.fecha || '')) ? d.fecha : '', total: BolCore.r2(this.n(d.total))
    };
    if (/consumidor final/i.test(enc.nombre)) enc.nombre = '';
    const items = [];
    for (const x of d.items || []) {
      const desc = String(x.descripcion || '').replace(/\s+/g, ' ').trim();
      if ((desc.match(/[A-Za-zÁÉÍÓÚÑáéíóúñ]/g) || []).length < 3) continue;
      const kilos = this.n(x.kilos), cant = this.n(x.cantidad);
      const kg = kilos > 0;
      const q = kg ? BolCore.r3(kilos) : (cant > 0 ? cant : 1);
      let pu = BolCore.r2(this.n(x.precio_unitario)), imp = BolCore.r2(this.n(x.importe));
      if (!(imp > 0) && pu > 0) imp = BolCore.r2(q * pu);
      if (!(pu > 0) && imp > 0) pu = BolCore.r2(imp / q);
      const cb = BolCore.digitos(x.codigo_barras);
      const cp = String(x.codigo_proveedor || '').replace(/\s/g, '');
      items.push({
        desc: desc.replace(/\s+-\s+/g, ' ').toUpperCase(), codigo: /^\d{8,14}$/.test(cb) ? cb : '', codProv: /^[\w-]{1,15}$/.test(cp) ? cp : '',
        cant: q, kg, pu, imp, dudoso: Math.abs(q * pu - imp) > Math.max(0.6, imp * 0.015), ia: true
      });
    }
    BolCore.corregirConTotal(items, enc.total);
    return { enc, items, filas: [] };
  }
};

/* =================== En el celular =================== */
const BoletaCel = {
  MARCA: '🧾 Alta desde boleta',
  b: null,
  pro() { return typeof FaltCel !== 'undefined' ? FaltCel.pro() : ((S.meta || {}).lic || {}).nivel === 'pro'; },
  k(x) { return 'fp_bol_' + x + '_' + S.uid; },
  lj(x, d) { try { return JSON.parse(localStorage.getItem(this.k(x))) || d; } catch (_) { return d; } },
  gj(x, v) { try { localStorage.setItem(this.k(x), JSON.stringify(v)); } catch (e) { console.error(e); } },
  async entrar() {
    if (!this.pro()) { if (typeof FaltCel !== 'undefined') FaltCel.cartel('Cargar boleta con foto'); return; }
    const dueno = typeof AvisosCel !== 'undefined' && AvisosCel.dueno();
    if (!dueno && !this._ok && !(await Stock.verificar('cargar boletas de proveedores'))) return;
    this._ok = true;
    Pant.ir('boleta');
    this.traerDatos();
  },
  /* ---------- lo que hace falta de la nube: proveedores, lo aprendido y cómo quedaron las boletas mandadas ---------- */
  async traerDatos() {
    if (!Nube.user) return;
    try {
      const ps = this.lj('provs', {}); const d1 = num(localStorage.getItem(this.k('provs_srv')));
      const r1 = await Nube.bajar('proveedores', d1);
      for (const p of r1) ps[p.id] = { id: p.id, nombre: p.nombre, cuit: p.cuit || '', del: num(p.del) };
      if (r1.length) { this.gj('provs', ps); localStorage.setItem(this.k('provs_srv'), String(Math.max(d1, ...r1.map((r) => num(r.srv))))); }
      const E = this.lj('eq', {}); const d2 = num(localStorage.getItem(this.k('eq_srv')));
      const r2 = await Nube.bajar('equiv', d2);
      for (const r of r2) { if (!r.k) continue; const e = E[r.k] = E[r.k] || { a: '', p: {} }; if (r.a) e.a = r.a; Object.assign(e.p, r.p || {}); }
      if (r2.length) { this.gj('eq', E); localStorage.setItem(this.k('eq_srv'), String(Math.max(d2, ...r2.map((r) => num(r.srv))))); }
      const env = this.lj('env', []);
      if (env.some((x) => x.estado === 'nueva')) {
        const d3 = num(localStorage.getItem(this.k('env_srv')));
        const r3 = await Nube.bajar('boletas', d3);
        let cambio = false;
        for (const r of r3) { const x = env.find((y) => y.id === r.id); if (x && r.estado && r.estado !== x.estado) { x.estado = r.estado; x.resultado = r.resultado || ''; cambio = true; } }
        if (r3.length) localStorage.setItem(this.k('env_srv'), String(Math.max(d3, ...r3.map((r) => num(r.srv)))));
        if (cambio) { this.gj('env', env); if (Pant.actual && Pant.actual.nombre === 'boleta') Pant.redibujar(); }
      }
    } catch (e) { console.error('boleta', e); }
  },
  provs() { return Object.values(this.lj('provs', {})).filter((p) => !num(p.del)).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre))); },
  nombreProv(id) { const p = this.lj('provs', {})[id]; return p ? p.nombre : ''; },
  arts() { if (!this._arts) this._arts = artsVivos(); return this._arts; },
  rubros() { const s = new Set(); for (const a of this.arts()) if (a.rubro) s.add(a.rubro); for (const r of ['ALMACEN', 'BEBIDAS', 'GASEOSAS', 'LIMPIEZA', 'PERFUMERIA', 'GOLOSINAS', 'CIGARRILLOS', 'LACTEOS', 'FIAMBRES', 'VARIOS']) s.add(r); return [...s].sort(); },
  aprender(k, provId, artId) {
    if (!k || !artId) return;
    if (k[0] === '#' && !provId) return;
    const E = this.lj('eq', {}); const e = E[k] = E[k] || { a: '', p: {} };
    if (k[0] !== '#') e.a = artId;
    if (provId) e.p[provId] = artId; this.gj('eq', E);
    return { id: BolCore.idClave(k), k, a: k[0] === '#' ? '' : artId, p: provId ? { [provId]: artId } : {}, upd: Date.now() };
  },
  reconocer(it, provId) {
    const k = BolCore.clave(it.desc); it.k = k;
    let a;
    const vivo = (id) => { const x = id && S.arts[id]; return x && !num(x.del) ? x : null; };
    if (it.codigo && (a = this.arts().find((x) => String(x.codigo || '') === it.codigo))) return Object.assign(it, { art: a.id, como: 'codigo' });
    const ec = it.codProv && provId && this.lj('eq', {})['#' + it.codProv];
    if (ec && (a = vivo(ec.p[provId]))) return Object.assign(it, { art: a.id, como: 'aprendido' });
    const e = this.lj('eq', {})[k];
    if (e) {
      if (provId && (a = vivo(e.p[provId]))) return Object.assign(it, { art: a.id, como: 'aprendido' });
      if ((a = vivo(e.a))) return Object.assign(it, { art: a.id, como: provId && !e.p[provId] && Object.keys(e.p).length ? 'otroProv' : 'aprendido' });
    }
    const au = BolCore.auto(it.desc, BolCore.candidatos(it.desc, this.arts(), 2));
    if (au) return Object.assign(it, { art: au.id, como: 'parecido' });
    return Object.assign(it, { art: '', como: 'nada' });
  },
  provDe(enc) {
    const ps = this.provs(); const c = BolCore.digitos(enc.cuit);
    if (c.length === 11) { const p = ps.find((x) => BolCore.digitos(x.cuit) === c); if (p) return p; }
    if (enc.nombre) { let best = null, bs = 0; for (const p of ps) { const s = BolCore.parecido(enc.nombre, p.nombre); if (s > bs) { bs = s; best = p; } } if (best && bs >= 0.8) return best; }
    return null;
  },

  /* ---------- la foto ---------- */
  leer(galeria) {
    if (!(window.Android && Android.leerBoleta)) { toast('Para leer boletas actualizá la app del celular', 'err'); return; }
    this._leyendo = true;
    Android.leerBoleta(!!galeria);
  },
  /** Boleta en PDF (la que mandan por WhatsApp o mail): el celu la dibuja y la lee igual que una foto */
  pdf() {
    if (!(window.Android && Android.elegirPdf)) { toast('Para leer PDF actualizá la app del celular', 'err'); return; }
    this._leyendo = true;
    Android.elegirPdf();
  },
  /** Llegó una boleta desde "Compartir" (WhatsApp, mail, archivos): se entra a Cargar boleta y se lee */
  async compartido(pdf) {
    if (this._compartiendo) return;
    this._compartiendo = true;
    try {
      toast(pdf ? '📄 Llegó un PDF: abriendo Cargar boleta…' : '📷 Llegó una foto: abriendo Cargar boleta…');
      // que la app termine de abrir (usuario, datos y pantalla de inicio) antes de ir a la boleta
      for (let n = 0; n < 120 && !(typeof S !== 'undefined' && S.uid && S.meta && Pant.actual && Pant.actual.nombre !== 'login'); n++) await new Promise((r) => setTimeout(r, 250));
      await new Promise((r) => setTimeout(r, 900));
      await this.entrar();
    } finally { this._compartiendo = false; }
    if (!(Pant.actual && Pant.actual.nombre === 'boleta')) return;
    if (!(window.Android && Android.leerCompartido)) return;
    this._leyendo = true;
    toast(pdf ? '📄 Leyendo el PDF de la boleta…' : '📷 Leyendo la foto de la boleta…');
    Android.leerCompartido();
  },
  /** Cómo traer la boleta desde WhatsApp */
  async deWhatsapp() {
    const ok = await dialogo('💬 Boleta desde WhatsApp', h('div', null,
      h('p', null, '1. En WhatsApp, abrí el chat del proveedor.'),
      h('p', null, '2. Mantené apretado el PDF o la foto de la boleta.'),
      h('p', null, '3. Tocá ', h('b', null, 'Compartir ↗'), ' y elegí ', h('b', null, 'Facturador'), '.'),
      h('p', { class: 'muted' }, 'Se abre esta pantalla y la boleta se lee sola.')), [['Cancelar', false], ['Abrir WhatsApp', true, 'ok']]);
    if (!ok) return;
    try { if (window.Android && Android.abrir) Android.abrir('whatsapp://send'); } catch (_) { toast('Abrí WhatsApp a mano', 'err'); }
  },
  /** Boleta copiada como texto (de un mensaje o un mail) */
  async pegar() {
    const ta = h('textarea', { rows: 9, style: 'width:100%;font-size:15px', placeholder: 'Mantené apretado acá y tocá Pegar' });
    const pegarYa = h('button', { class: 'btn chico', onclick: async () => { try { const t = await navigator.clipboard.readText(); if (t) ta.value = t; } catch (_) { toast('Mantené apretado el recuadro y tocá Pegar', 'err'); } } }, '📋 Pegar lo copiado');
    const ok = await dialogo('📋 Pegá el texto de la boleta', h('div', null, h('p', { class: 'muted' }, 'Copiá el texto de la boleta (de WhatsApp o del mail) y pegalo acá.'), pegarYa, ta), [['Cancelar', false], ['Leer', true, 'ok']]);
    if (!ok || !ta.value.trim()) return;
    this.leidoTexto(ta.value);
  },
  async leidoTexto(txt) {
    if (this.usarIA() && BolIA.hay(this.clave())) {
      const aviso = h('div', { class: 'dlg-fondo' }, h('div', { class: 'dlg' }, h('b', { class: 'dlg-t' }, '🤖 Leyendo con IA…'), h('p', { class: 'muted' }, 'Tarda unos segundos.')));
      document.body.append(aviso);
      let ri;
      try { ri = await BolIA.leer(this.clave(), btoa(unescape(encodeURIComponent(txt))), 'text/plain'); } catch (e) { ri = { ok: false, motivo: 'error' }; }
      aviso.remove();
      if (ri.ok && ri.datos.items.length) { const b = BolIA.aBoleta(ri.datos); b.ia = true; b.ver = ''; this.completar(b); return; }
    }
    // sin IA: cada renglón del texto es un renglón de la boleta
    const palabras = [];
    String(txt).split(/\r?\n/).forEach((l, i) => { let x = 0; for (const w of l.replace(/[*~•_]+/g, ' ').split(/\s+/)) { if (w) palabras.push({ t: w, x: x * 9, y: i * 30, w: w.length * 9, h: 20 }); x += w.length + 1; } });
    if (!palabras.length) { toast('No hay texto para leer', 'err'); return; }
    const b = BolCore.leer(palabras); b.ver = '';
    if (!b.items.length) { dialogo('No encontré renglones', h('p', null, 'En el texto no encontré renglones con cantidad y precio. Probá con la foto o el PDF de la boleta.'), [['Entendido', true, 'ok']]); return; }
    this.completar(b);
  },
  /** La llama Android con lo que leyó */
  clave() { return String((S.meta || {}).ia_clave || ''); },
  usarIA() { return localStorage.getItem(this.k('ia')) !== '0'; },
  async leido(json) {
    this._leyendo = false;
    if (!json) return;
    let o; try { o = JSON.parse(json); } catch (_) { toast('No se pudo leer la boleta', 'err'); return; }
    // 🤖 con IA (si hay clave e internet); si no anda, sigue con el lector del celu
    if (this.usarIA() && BolIA.hay(this.clave()) && o.ver) {
      const aviso = h('div', { class: 'dlg-fondo' }, h('div', { class: 'dlg' }, h('b', { class: 'dlg-t' }, '🤖 Leyendo con IA…'), h('p', { class: 'muted' }, 'Tarda unos segundos.')));
      document.body.append(aviso);
      let ri;
      try { ri = await BolIA.leer(this.clave(), String(o.ver).split(',')[1], 'image/jpeg'); } catch (e) { ri = { ok: false, motivo: 'error' }; }
      aviso.remove();
      if (ri.ok && ri.datos.items.length) { const b = BolIA.aBoleta(ri.datos); b.ia = true; b.ver = o.ver; this.completar(b); return; }
      toast({ clave: 'La clave de IA no anda: uso el lector del celu', cupo: 'Se terminó el uso gratis de IA por hoy: uso el lector del celu', red: 'Sin internet: uso el lector del celu' }[ri.motivo] || 'La IA no pudo: uso el lector del celu', 'err');
    }
    if (!(o.palabras || []).length) { dialogo('No encontré texto', h('p', null, 'Probá sacar la foto más derecha, con buena luz y que la boleta ocupe toda la pantalla.'), [['Entendido', true, 'ok']]); return; }
    const b = BolCore.leer(o.palabras);
    b.ver = o.ver || '';
    this.completar(b);
  },
  completar(b) {
    this._arts = null;
    const p = this.provDe(b.enc);
    b.prov = p ? p.id : '';
    b.provNuevo = !p && (b.enc.nombre || b.enc.cuit) ? { nombre: b.enc.nombre, cuit: b.enc.cuit, direccion: b.enc.direccion, telefono: b.enc.telefono } : null;
    for (const it of b.items) this.reconocer(it, b.prov);
    this.b = b;
    Pant.ir('bolRev');
  },
  error(msg) { this._leyendo = false; if (msg) toast(msg, 'err'); },

  ESTADO: {
    codigo: ['🔢 Por código', 'ok'], aprendido: ['✔ Ya lo conozco', 'ok'], elegido: ['✔ Elegido', 'ok'],
    parecido: ['≈ Parecido: revisalo', 'duda'], otroProv: ['↪ Visto con otro proveedor', 'duda'],
    nuevo: ['➕ Producto nuevo', 'nuevo'], revisar: ['⏸ Para revisar', 'gris'], no: ['✖ No se carga', 'gris'], nada: ['❓ Tocá para decir qué es', 'mal']
  },
  suma(b) { return round2(b.items.filter((it) => it.como !== 'no').reduce((s, it) => s + num(it.imp), 0)); },

  /* ---------- proveedor ---------- */
  async elegirProv(b) {
    const ps = this.provs();
    let elegido = null;
    const v = await dialogo('¿De qué proveedor es?', h('div', { class: 'bol-lista' }, ps.length ? ps.map((p) => h('button', { class: 'bol-fila', onclick: (e) => { elegido = p.id; e.target.closest('.dlg').querySelector('.dlg-b .oculto').click(); } }, p.nombre)) : h('p', { class: 'muted' }, 'No hay proveedores cargados.')),
      [['Cancelar', null, ''], ['Sin asignar', '', ''], ['➕ Nuevo', 'nuevo', ''], ['', () => elegido, 'oculto']]);
    if (v == null) return;
    if (v === 'nuevo') { await this.altaProv(b); return; }
    b.prov = v; if (v) b.provNuevo = null;
    for (const it of b.items) if (['nada', 'parecido', 'otroProv', 'aprendido'].includes(it.como)) this.reconocer(it, b.prov);
    Pant.redibujar();
  },
  async altaProv(b) {
    const d = b.provNuevo || {};
    const F = { nombre: h('input', { value: d.nombre || '' }), cuit: h('input', { value: d.cuit || '', inputmode: 'numeric' }), direccion: h('input', { value: d.direccion || '' }), telefono: h('input', { value: d.telefono || '', inputmode: 'tel' }) };
    const ok = await dialogo('Proveedor nuevo', h('div', { class: 'bol-form' },
      h('label', null, 'Nombre', F.nombre), h('label', null, 'CUIT', F.cuit), h('label', null, 'Dirección', F.direccion), h('label', null, 'Teléfono', F.telefono),
      h('p', { class: 'muted' }, 'Lo leí de la boleta: corregilo si hace falta. Se da de alta en la compu cuando llega la boleta.')), [['Cancelar', false, ''], ['Guardar', true, 'ok']]);
    if (!ok || !F.nombre.value.trim()) return;
    b.prov = ''; b.provNuevo = { nombre: F.nombre.value.trim().toUpperCase(), cuit: F.cuit.value.trim(), direccion: F.direccion.value.trim(), telefono: F.telefono.value.trim(), alta: true };
    Pant.redibujar();
  },

  /* ---------- producto nuevo ---------- */
  async formNuevo(it) {
    const rs = this.rubros();
    const n0 = it.nuevo || {};
    const cs = BolCore.candidatos(it.desc, this.arts(), 1);
    const sug = cs[0] && cs[0].s >= 0.5 && cs[0].a.rubro ? cs[0].a.rubro : BolCore.rubroSug(it.desc, rs);
    const nombre = h('input', { value: n0.nombre || BolCore.nombreNuevo(it.desc) });
    const rubro = h('select', null, rs.map((r) => h('option', { value: r, selected: r === (n0.rubro || sug) ? true : null }, r)));
    const kg = h('input', { type: 'checkbox', checked: (n0.kg != null ? n0.kg : (it.kg || /\bX\s*KG\b/i.test(it.desc))) ? true : null });
    const cod = h('input', { value: n0.codigo || it.codigo || '', inputmode: 'numeric', placeholder: 'opcional' });
    const ok = await dialogo('➕ Producto nuevo', h('div', { class: 'bol-form' },
      h('label', null, 'Nombre', nombre), h('label', null, 'Categoría', rubro),
      h('label', null, 'Código de barras', h('div', { class: 'bol-cod' }, cod, h('button', { type: 'button', class: 'btn chico', onclick: () => Camara.leer((c) => { cod.value = c; }) }, '📷'))),
      h('label', { class: 'bol-chk' }, kg, ' ⚖️ Se vende por kilo'),
      h('p', { class: 'muted' }, 'El precio de venta lo calcula la compu con tu ganancia de siempre.')), [['Cancelar', false, ''], ['Listo', true, 'ok']]);
    if (!ok || !nombre.value.trim()) return false;
    const c = cod.value.trim();
    const dup = c && this.arts().find((x) => String(x.codigo || '') === c);
    if (dup) { toast('Ese código ya es de ' + dup.descripcion, 'err'); return false; }
    it.nuevo = { nombre: nombre.value.trim().toUpperCase(), rubro: rubro.value, kg: kg.checked, codigo: c };
    it.kg = kg.checked || it.kg; it.como = 'nuevo'; it.art = '';
    return true;
  },

  /* ---------- mandar a la compu ---------- */
  async enviar() {
    const b = this.b; if (!b) return;
    const tot = num(b.enc.total), suma = this.suma(b);
    if (tot && Math.abs(suma - tot) > Math.max(1, tot * 0.005)) {
      if (!(await preguntar(`⚠ La suma de los renglones (${money(suma)}) no da igual al total de la boleta (${money(tot)}). Puede faltar un renglón o haber un descuento o impuesto aparte. ¿Mandar igual?`, 'Mandar igual', 'Revisar'))) return;
    }
    const prov = b.prov || '';
    const eqs = [];
    const items = b.items.map((it) => {
      const o = { desc: it.desc, k: it.k || BolCore.clave(it.desc), codigo: it.codigo || '', codProv: it.codProv || '', cant: it.cant, kg: !!it.kg, pu: it.pu, imp: it.imp };
      if (it.como === 'no') o.no = 1;
      else if (it.como === 'nuevo' && it.nuevo) o.nuevo = it.nuevo;
      else if (it.art && it.como !== 'revisar' && it.como !== 'nada') { o.art = it.art; const e = this.aprender(o.k, prov, it.art); if (e) eqs.push(e); const e2 = it.codProv && this.aprender('#' + it.codProv, prov, it.art); if (e2) eqs.push(e2); }
      else o.revisar = 1;
      return o;
    });
    const doc = {
      id: uuid(), fecha: isoNow(), quien: (typeof Vend !== 'undefined' && Vend.nombre && Vend.nombre()) || 'celular', estado: 'nueva',
      prov: prov ? { id: prov } : (b.provNuevo && b.provNuevo.alta ? { nuevo: b.provNuevo } : {}), factura: b.enc.factura || '', total: tot, items
    };
    // la foto chiquita, para mirarla en la compu al revisarla
    if (b.ver && String(b.ver).length < 700000) doc.ver = b.ver;
    try {
      if (eqs.length) Nube.subir('equiv', eqs).catch((e) => console.error(e));
      await Nube.subir('boletas', [doc]);
    } catch (e) { console.error(e); }
    const env = this.lj('env', []);
    env.unshift({ id: doc.id, fecha: doc.fecha, prov: prov ? this.nombreProv(prov) : (doc.prov.nuevo ? doc.prov.nuevo.nombre : 'Proveedor sin asignar'), total: tot || suma, n: items.length, estado: 'nueva' });
    this.gj('env', env.slice(0, 30));
    this.b = null;
    toast('📤 Boleta mandada: la revisás en la compu (📄 Cargar boleta → 📥 Recibidas del celular)');
    Pant.pila = Pant.pila.filter((p) => !['boleta', 'bolRev', 'bolItem'].includes(p.nombre));
    Pant.ir('boleta', null, true);
  },

  /* ---------- productos nuevos que quedaron sin foto o sin código ---------- */
  nuevosDeBoleta() { return this.arts().filter((a) => String(a.notas || '').includes(this.MARCA)); },
  pedirCodigo(a) {
    Camara.leer((c) => {
      const dup = this.arts().find((x) => String(x.codigo || '') === c && x.id !== a.id);
      if (dup) { toast('Ese código ya es de ' + dup.descripcion, 'err'); return; }
      Nube.subir('articulos', [{ id: a.id, cod_pide: { id: uuid(), codigo: c, quien: (typeof Vend !== 'undefined' && Vend.nombre && Vend.nombre()) || '' } }]).catch((e) => console.error(e));
      S.arts[a.id] = Object.assign({}, S.arts[a.id], { codigo: c }); this._arts = null;
      toast('Código mandado a la compu ✔'); Pant.redibujar();
    });
  }
};
window.BoletaCel = BoletaCel;

document.head.append(h('style', null, `
.bol-acc { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; }
.bol-acc .btn { padding: 16px 8px; font-size: 16px; font-weight: 700; }
.bol-prov { background: #fff; border-radius: 12px; padding: 10px 12px; margin-bottom: 10px; font-size: 14px; }
.bol-prov .acc { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
.bol-it { background: #fff; border-radius: 10px; padding: 8px 10px; margin-bottom: 6px; border-left: 4px solid #94a3b8; font-size: 13px; }
.bol-it.ok { border-left-color: #16a34a; } .bol-it.duda { border-left-color: #eab308; } .bol-it.nuevo { border-left-color: #2563eb; } .bol-it.mal { border-left-color: #ef4444; } .bol-it.gris { opacity: .7; }
.bol-it .d { font-weight: 700; font-size: 14px; }
.bol-it .n { color: #475569; }
.bol-it .p { margin-top: 2px; }
.bol-chip { display: inline-block; padding: 1px 7px; border-radius: 9px; font-size: 11px; font-weight: 700; }
.bol-chip.ok { background: #dcfce7; color: #166534; } .bol-chip.duda { background: #fef9c3; color: #854d0e; } .bol-chip.nuevo { background: #dbeafe; color: #1e40af; } .bol-chip.gris { background: #e2e8f0; color: #475569; } .bol-chip.mal { background: #fee2e2; color: #991b1b; }
.bol-tot { background: #fff; border-radius: 12px; padding: 10px 12px; margin: 10px 0; font-size: 14px; }
.bol-tot input { width: 120px; font-size: 16px; }
.bol-tot .bien { color: #15803d; font-weight: 700; } .bol-tot .mal { color: #b91c1c; font-weight: 700; }
.bol-form { display: flex; flex-direction: column; gap: 8px; text-align: left; }
.bol-form label { display: flex; flex-direction: column; font-size: 13px; color: #475569; gap: 2px; }
.bol-form input, .bol-form select { font-size: 16px; padding: 6px; }
.bol-form .bol-chk { flex-direction: row; align-items: center; gap: 8px; font-size: 15px; color: #0f172a; }
.bol-cod { display: flex; gap: 6px; } .bol-cod input { flex: 1; }
.bol-lista { max-height: 55vh; overflow: auto; display: flex; flex-direction: column; gap: 4px; }
.bol-fila { text-align: left; padding: 10px; border: 1px solid #e2e8f0; border-radius: 8px; background: #fff; font-size: 15px; }
.bol-cand { display: flex; justify-content: space-between; align-items: center; gap: 8px; background: #fff; border-radius: 10px; padding: 10px; margin-bottom: 6px; font-size: 14px; }
.bol-cand small { color: #64748b; white-space: nowrap; }
.dlg-b .oculto { display: none; }
.bol-env { font-size: 13px; background: #fff; border-radius: 10px; padding: 8px 10px; margin-bottom: 6px; }
.bol-env b { font-size: 14px; }
.bol-ver img { width: 100%; border-radius: 8px; }
`));

/* ---------- pantallas ---------- */
Vistas.boleta = function (main) {
  titulo('Cargar boleta');
  if (!BoletaCel.pro()) { add(main, h('div', { class: 'card' }, '🔒 Es de la versión Pro.')); return; }
  add(main, h('p', { class: 'muted' }, 'Sacale una foto a la boleta del proveedor (o elegí el PDF, o pegá el texto): el celu la lee, reconoce los productos y la manda a la compu. Ahí la revisás y la confirmás, en 📄 Cargar boleta → 📥 Recibidas del celular.'),
    h('div', { class: 'bol-acc' },
      h('button', { class: 'btn azul', onclick: () => BoletaCel.leer(false) }, '📷 Sacar foto'),
      h('button', { class: 'btn', onclick: () => BoletaCel.leer(true) }, '🖼 De la galería')),
    h('div', { class: 'bol-acc' },
      h('button', { class: 'btn', onclick: () => BoletaCel.pdf() }, '📄 PDF'),
      h('button', { class: 'btn', onclick: () => BoletaCel.pegar() }, '📋 Pegar texto')),
    h('div', { class: 'bol-acc' },
      h('button', { class: 'btn', onclick: () => BoletaCel.deWhatsapp() }, '💬 Buscar en WhatsApp')),
    BolIA.hay(BoletaCel.clave())
      ? h('label', { class: 'bol-chk', style: 'display:flex;gap:8px;align-items:center;margin:4px 0 8px;font-size:15px' }, h('input', { type: 'checkbox', checked: BoletaCel.usarIA() ? true : null, onchange: (e) => localStorage.setItem(BoletaCel.k('ia'), e.target.checked ? '1' : '0') }), '🤖 Leer con IA (más exacto, necesita internet)')
      : h('p', { class: 'muted' }, '🤖 Para leer con IA (más exacto), poné la clave en la compu: 📄 Cargar boleta → 🔑.'),
    h('p', { class: 'muted' }, 'Consejo: boleta derecha, con buena luz, que ocupe toda la foto.'));
  const nuevos = BoletaCel.nuevosDeBoleta();
  const minis = (typeof Fotos !== 'undefined' && Fotos.minis) || {};
  const sinFoto = nuevos.filter((a) => !minis[a.id]);
  const sinCod = nuevos.filter((a) => !String(a.codigo || '').trim());
  if (sinFoto.length) {
    add(main, h('div', { class: 'grupo' }, `📷 Productos nuevos sin foto (${sinFoto.length})`));
    for (const a of sinFoto) add(main, h('div', { class: 'bol-cand', onclick: () => Fotos.sacar(a, () => Pant.redibujar()) }, h('span', null, a.descripcion), h('small', null, 'Tocá para sacarle la foto')));
  }
  if (sinCod.length) {
    add(main, h('div', { class: 'grupo' }, `🔢 Productos nuevos sin código (${sinCod.length})`));
    for (const a of sinCod) add(main, h('div', { class: 'bol-cand', onclick: () => BoletaCel.pedirCodigo(a) }, h('span', null, a.descripcion), h('small', null, 'Tocá y escaneá el código')));
  }
  const env = BoletaCel.lj('env', []);
  if (env.length) {
    add(main, h('div', { class: 'grupo' }, 'Boletas mandadas'));
    for (const x of env.slice(0, 10)) add(main, h('div', { class: 'bol-env' }, h('b', null, x.prov), ' · ', money(x.total), h('br'),
      fmtDate(x.fecha) + ' ' + String(x.fecha || '').slice(11, 16) + ' · ',
      x.estado === 'cargada' ? h('span', { style: 'color:#15803d;font-weight:700' }, '✔ Cargada en la compu' + (x.resultado ? ': ' + x.resultado : '')) : x.estado === 'error' ? h('span', { style: 'color:#b91c1c;font-weight:700' }, '⚠ La compu no la pudo cargar' + (x.resultado ? ': ' + x.resultado : '')) : x.estado === 'descartada' ? h('span', { style: 'color:#b91c1c;font-weight:700' }, '✖ Descartada en la compu' + (x.resultado ? ': ' + x.resultado : '')) : h('span', { class: 'muted' }, '⏳ En la compu, esperando que la revisen')));
  }
};

Vistas.bolRev = function (main) {
  titulo(BoletaCel.b && BoletaCel.b.ia ? '🤖 Revisá la boleta' : 'Revisá la boleta');
  const b = BoletaCel.b;
  if (!b) { add(main, h('div', { class: 'card' }, 'No hay ninguna boleta leída.')); return; }
  const pv = h('div', { class: 'bol-prov' });
  if (b.prov) pv.append('Proveedor: ', h('b', null, BoletaCel.nombreProv(b.prov)), ' ✔', h('div', { class: 'acc' }, h('button', { class: 'btn chico', onclick: () => BoletaCel.elegirProv(b) }, 'Cambiar')));
  else if (b.provNuevo && b.provNuevo.alta) pv.append('Proveedor nuevo: ', h('b', null, b.provNuevo.nombre), ' (se da de alta en la compu)', h('div', { class: 'acc' }, h('button', { class: 'btn chico', onclick: () => BoletaCel.altaProv(b) }, 'Corregir'), h('button', { class: 'btn chico', onclick: () => BoletaCel.elegirProv(b) }, 'Es otro')));
  else if (b.provNuevo) pv.append('Proveedor que no tenés cargado: ', h('b', null, b.provNuevo.nombre || '(sin nombre)'), b.provNuevo.cuit ? ' · CUIT ' + b.provNuevo.cuit : '',
    h('div', { class: 'acc' }, h('button', { class: 'btn azul chico', onclick: () => BoletaCel.altaProv(b) }, '➕ Darlo de alta'), h('button', { class: 'btn chico', onclick: () => BoletaCel.elegirProv(b) }, 'Es otro')),
    h('div', { class: 'muted' }, 'Si no hacés nada, queda como "Proveedor sin asignar".'));
  else pv.append('Proveedor: ', h('b', null, 'Sin asignar'), h('div', { class: 'acc' }, h('button', { class: 'btn chico', onclick: () => BoletaCel.elegirProv(b) }, 'Elegir')), h('div', { class: 'muted' }, 'Se puede asignar después en la compu.'));
  const fact = h('input', { value: b.enc.factura || '', placeholder: 'Nº de factura', style: 'width:100%;font-size:15px;margin-top:6px', oninput: (e) => { b.enc.factura = e.target.value; } });
  pv.append(fact);
  add(main, pv);
  if (b.ver) add(main, h('button', { class: 'btn chico', style: 'margin-bottom:8px', onclick: () => { const f = h('div', { class: 'foto-fondo bol-ver', onclick: () => f.remove() }, h('img', { src: b.ver })); document.body.append(f); } }, '👁 Ver la foto'));
  b.items.forEach((it, i) => {
    const e = BoletaCel.ESTADO[it.como] || BoletaCel.ESTADO.nada;
    const a = it.art && S.arts[it.art];
    add(main, h('div', { class: 'bol-it ' + e[1], onclick: () => Pant.ir('bolItem', i) },
      h('div', { class: 'd' }, it.desc),
      h('div', { class: 'n' }, (it.kg ? fmtN(it.cant, 3) + ' kg' : qty(it.cant)) + ' × ' + money(it.pu) + ' = ' + money(it.imp), it.corregido ? h('b', { style: 'color:#b91c1c' }, '  corregido con el total: revisalo') : it.dudoso ? h('b', { style: 'color:#b91c1c' }, '  revisá') : null),
      h('div', { class: 'p' }, h('span', { class: 'bol-chip ' + e[1] }, e[0]), ' ', it.nuevo ? h('b', null, it.nuevo.nombre) : a ? a.descripcion : '')));
  });
  add(main, h('button', { class: 'btn chico', onclick: async () => {
    const d = await pedirTexto('Descripción del renglón que faltó'); if (!d) return;
    const c = num(await pedirTexto('Cantidad (o kilos)', '1', 'decimal')) || 1;
    const p = num(await pedirTexto('Costo unitario', '', 'decimal')); if (!(p > 0)) return;
    const it = { desc: String(d).trim().toUpperCase(), codigo: '', cant: c, kg: !Number.isInteger(c), pu: p, imp: round2(c * p) };
    BoletaCel.reconocer(it, b.prov); b.items.push(it); Pant.redibujar();
  } }, '➕ Agregar un renglón que no leyó'));
  const suma = BoletaCel.suma(b);
  const totIn = h('input', { value: b.enc.total ? String(b.enc.total).replace('.', ',') : '', inputmode: 'decimal', placeholder: 'escribilo' });
  const est = h('div');
  const ver = () => {
    const tot = num(totIn.value); b.enc.total = tot;
    est.innerHTML = '';
    est.append(!tot ? h('span', { class: 'muted' }, 'No pude leer el total: escribilo para controlar.') : Math.abs(suma - tot) <= Math.max(1, tot * 0.005) ? h('span', { class: 'bien' }, '✔ La suma coincide con el total') : h('span', { class: 'mal' }, '⚠ No coincide: diferencia ' + money(Math.abs(suma - tot))));
  };
  totIn.addEventListener('input', ver); ver();
  const n = (c) => b.items.filter((it) => it.como === c).length;
  add(main, h('div', { class: 'bol-tot' }, 'Suma de los renglones: ', h('b', null, money(suma)), h('br'), 'Total de la boleta: ', totIn, est,
    h('div', { class: 'muted' }, `${b.items.length} renglones · ${n('nada')} sin decir qué son (quedan "Para revisar" en la compu)`)),
    h('button', { class: 'btn azul', style: 'width:100%;margin-bottom:16px;padding:14px;font-size:17px', onclick: () => BoletaCel.enviar() }, '📤 Mandar a la compu'));
};

Vistas.bolItem = function (main, i) {
  const b = BoletaCel.b; const it = b && b.items[i];
  if (!it) { Pant.atras(); return; }
  titulo('Renglón ' + (i + 1));
  const cant = h('input', { value: String(it.cant).replace('.', ','), inputmode: 'decimal' });
  const pu = h('input', { value: String(it.pu).replace('.', ','), inputmode: 'decimal' });
  const kg = h('input', { type: 'checkbox', checked: it.kg ? true : null });
  const aplicar = () => { it.cant = num(cant.value) || it.cant; it.pu = num(pu.value) || it.pu; it.kg = kg.checked; it.imp = round2(it.cant * it.pu); };
  const volver = () => { Pant.atras(); };
  const elegir = (a) => { aplicar(); Object.assign(it, { art: a.id, como: 'elegido', nuevo: null }); volver(); };
  add(main, h('div', { class: 'card' }, h('b', null, it.desc),
    h('div', { class: 'bol-form', style: 'margin-top:8px' }, h('label', null, 'Cantidad (o kilos)', cant), h('label', null, 'Costo unitario (o por kilo)', pu), h('label', { class: 'bol-chk' }, kg, ' ⚖️ Va por kilo'))));
  add(main, h('div', { class: 'bol-acc' },
    h('button', { class: 'btn azul', onclick: async () => { aplicar(); if (await BoletaCel.formNuevo(it)) volver(); } }, '➕ Es NUEVO'),
    h('button', { class: 'btn', onclick: () => { aplicar(); Object.assign(it, { como: 'revisar', art: '', nuevo: null }); volver(); } }, '⏸ Para revisar'),
    h('button', { class: 'btn', style: 'grid-column:span 2', onclick: () => { aplicar(); Object.assign(it, { como: 'no', art: '', nuevo: null }); volver(); } }, '✖ No es un producto (no cargar)')));
  add(main, h('div', { class: 'grupo' }, '¿Cuál de tus productos es?'));
  const lista = h('div');
  const dibujar = (q) => {
    lista.innerHTML = '';
    let cs;
    if (q) { const w = norm(q).split(/\s+/).filter(Boolean); cs = BoletaCel.arts().filter((a) => { const t = norm(a.descripcion + ' ' + (a.marca || '') + ' ' + (a.codigo || '')); return w.every((x) => t.includes(x)); }).slice(0, 40).map((a) => ({ a, s: BolCore.parecido(it.desc, a.descripcion) })); }
    else cs = BolCore.candidatos(it.desc, BoletaCel.arts(), 8);
    if (!cs.length) lista.append(h('p', { class: 'muted' }, q ? 'No encontré nada con eso.' : 'No encontré parecidos: buscalo o marcalo como NUEVO.'));
    for (const c of cs) lista.append(h('div', { class: 'bol-cand', onclick: () => elegir(c.a) }, h('span', null, c.a.descripcion), h('small', null, Math.round(c.s * 100) + '%')));
  };
  const q = h('input', { type: 'search', placeholder: 'Buscar otro producto…', style: 'width:100%;font-size:16px;padding:8px;margin-bottom:8px' });
  q.addEventListener('input', () => dibujar(q.value.trim()));
  add(main, h('div', { class: 'buscar' }, q, h('button', { class: 'cam', onclick: () => Camara.leer((c) => { const a = BoletaCel.arts().find((x) => String(x.codigo || '') === c); if (a) elegir(a); else toast('Ese código no está en tus productos', 'err'); }) }, '📷')), lista);
  dibujar('');
};

/* ---------- en el menú de arriba ---------- */
const _menuAbrirBol = MenuTop.abrir.bind(MenuTop);
MenuTop.abrir = function () {
  _menuAbrirBol();
  try {
    const m = document.querySelector('.menu-desp'); if (!m) return;
    const b = h('button', { type: 'button', style: 'font-weight:700', onclick: () => { this.cerrar(); BoletaCel.entrar(); } }, (BoletaCel.pro() ? '🧾 ' : '🔒 ') + 'Cargar boleta con foto');
    const qs = m.querySelectorAll('.quien');
    const ult = qs[qs.length - 1];
    if (ult) ult.after(b); else m.prepend(b);
  } catch (e) { console.error(e); }
};
setInterval(() => { if (Pant.actual && Pant.actual.nombre === 'boleta') BoletaCel.traerDatos(); }, 60000);

/* ---------- si la app se abrió desde "Compartir" (PDF o foto de WhatsApp), apenas carga va a Cargar boleta ---------- */
setTimeout(() => { try { if (window.Android && Android.hayCompartido && Android.hayCompartido()) BoletaCel.compartido(Android.compartidoEsPdf()); } catch (e) { console.error('compartido', e); } }, 400);
