
/* ===================== MUEBLECAD 2D: PLANO DE TALLER ===================== */
/* Se manda el mueble a MUEBLECAD 2D (assets/mueblecad/mueblecad.html): las vistas con aristas visibles y ocultas
   (en mm, Y hacia arriba) y cada pieza de tablero con su material, alma, grueso, veta, cantos y contorno.
   MUEBLECAD crea una lámina de conjunto y otra con las piezas desplegadas, listas para herrajes, cotas y despiece. */
const MC_URL = 'assets/mueblecad/mueblecad.html';
const PAT_ALMA = { macizo: 'MACIZO', aglomerado: 'AGLOMERADO', mdf: 'MDF', contrachapado: 'CONTRACHAPADO' };
function paqueteMueblecad(uniones) {
  uniones = uniones || tipoUniones();
  const mm = v => Math.round(v * 10000) / 1000;
  const vistas = {};
  ['alzado', 'planta', 'perfil'].forEach(t => {
    const T = TIPOS[t], ar = aristasVista(T), mp = ([a, b]) => [mm(T.hs > 0 ? a : -a), mm(T.vs > 0 ? b : -b)];
    vistas[t] = { nombre: T.nombre, vis: ar.vis.map(s => s.map(mp)), ocu: ar.ocu.map(s => s.map(mp)) };
  });
  const piezas = [], fuera = [], vis = P.piezas.filter(p => p.visible);
  const esMetal = p => ['metal', 'metalpint'].includes(infoMaterial(p.material).tipo);
  const U = calcularUniones(vis.filter(p => !esMetal(p) && p.forma !== 'cilindro' && infoMaterial(p.material).tipo !== 'cristal' && !inclinada(p) && !conCortes(p)), uniones);
  for (const p of vis) {
    const m = infoMaterial(p.material);
    if (esMetal(p) || p.forma === 'cilindro') { fuera.push(p.nombre); continue; }
    const cristal = m.tipo === 'cristal', nuc = nucleoDe(p), md = medidasTablero(p);
    const base = m.tipo === 'lacado' ? 'Lacado ' + p.color : m.nombre;
    const mat = { n: cristal ? 'Vidrio' : base + (nuc === 'macizo' ? ' macizo' : ' · ' + ALMAS[nuc].nombre.toLowerCase()), pat: cristal ? 'VIDRIO' : PAT_ALMA[nuc] || 'AGLOMERADO', veta: md.veta && !cristal };
    const th = ejeGrosor(p), eL = md.ejeL, eA = 'xyz'.split('').find(e => e !== th && e !== eL);
    const cantosLado = { aMin: cantoLado(p, eL + '-'), aMax: cantoLado(p, eL + '+'), bMin: cantoLado(p, eA + '-'), bMax: cantoLado(p, eA + '+') }, canto = Math.max(...Object.values(cantosLado));
    // contorno en coordenadas de la cara: a a lo largo de la veta (eje largo), b a lo ancho, en mm desde la esquina de la pieza
    let conts = null;
    if (tieneContorno(p) && TIPOS[p.plano].prof === th) {
      const Tp = TIPOS[p.plano], c = p.contorno, ka = p[DIM[Tp.h]] / c.cw * 10, kb = p[DIM[Tp.v]] / c.ch * 10;
      const conv = an => ({ pts: an.map(([u, v]) => ({ x: u * ka, y: v * kb })), b: an.map(() => 0) });
      const loc = contornosCalcadorMM(p) || [conv(c.ext), ...(c.huecos || []).map(conv)];
      const dv = p[DIM[Tp.v]] * 10, aCara = (u, v) => { const w = { [Tp.h]: u, [Tp.v]: Tp.vs > 0 ? v : dv - v }; return { x: Math.round(w[eL] * 1000) / 1000, y: Math.round(w[eA] * 1000) / 1000 }; };
      const espejo = (Tp.h === eL ? Tp.vs : -Tp.vs) < 0;
      conts = loc.map(l => ({ pts: l.pts.map(q => aCara(q.x, q.y)), b: (l.b || []).map(x => espejo ? -x : +x) }));
    }
    const nombre = p.nombre.replace(/ \((copia|simétrica)\)/g, '').replace(/\s\d+$/, '') || p.nombre;
    const tal = inclinada(p) ? [] : taladrosHerrajes(p, th, eL, eA, vis.filter(q => q !== p && esMetal(q))).concat(U.get(p) || []);
    piezas.push({ id: p.id, nombre, mat, gros: mm(md.g), L: mm(md.L), A: mm(md.A), veta: mat.veta, canto, cantosLado, conts, girar: false,
      tal, marcaV: anclaMarca(p, vis), ens: caraEnsamble(p, th, eL, eA), soloHuella: especial(p), notas: especial(p) ? [inclinada(p) ? 'Inclinada ' + [p.inc.ax, p.inc.az].filter(Boolean).map(a => String(Math.round(Math.abs(a) * 10) / 10).replace('.', ',') + '°').join(' y ') : ''].concat(medidasForma(p) ? medidasForma(p).angulos : []).filter(Boolean) : [], largoCorte: mm(md.L) + sobrelargoDe(p.id), forma: conts ? null : firmaForma(p, tal, th, eL, eA) });
  }
  const aperturas = [];
  for (const [g, G] of Object.entries(P.grupos)) {
    if (!G.mov || !['izq', 'der', 'arriba', 'abajo'].includes(G.mov.tipo)) continue;
    const L = piezasGrupo(g).filter(p => p.visible); if (!L.length) continue;
    const b = bbox(L); aperturas.push({ tipo: G.mov.tipo, x0: mm(b.x0), y0: mm(b.y0), x1: mm(b.x1), y1: mm(b.y1) });
  }
  if (!P.uid) P.uid = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  return { tipo: 'boceto-mueble', v: 3, proyecto: P.uid, uniones, app: 'Boceto a Render 3D', versionPrograma: VERSION, nombre: P.nombre || 'mueble', vistas, piezas, aperturas, fuera, compras: comprasMueble(vis, piezas, esMetal) };
}
/* ---------- lista de compra: herrajes, metales, piezas cilíndricas y uniones (para el presupuesto de MUEBLECAD) ---------- */
function comprasMueble(vis, piezas, esMetal) {
  const C = new Map(), suma = (n, k) => C.set(n, (C.get(n) || 0) + (k || 1));
  let guias = 0;
  for (const p of vis) {
    if (!esMetal(p) && p.forma !== 'cilindro') continue;
    const n = p.nombre.toLowerCase(), nom = p.nombre.replace(/ \((copia|simétrica)\)/g, '').replace(/\s\d+$/, '');
    if (/brazo|placa|base bisagra/.test(n)) continue;              // va con su cazoleta
    if (/cazoleta|bisagra/.test(n)) suma('Bisagra de cazoleta');
    else if (/gu[ií]a|corredera/.test(n)) guias++;
    else if (/pomo/.test(n)) suma('Pomo');
    else if (/tirador|asa/.test(n)) suma('Tirador');
    else if (/pata/.test(n)) suma(esMetal(p) ? 'Pata metálica' : 'Pata cilíndrica');
    else suma(nom);
  }
  if (guias) suma('Guías de cajón (pareja)', Math.ceil(guias / 2));
  for (const q of piezas) for (const t of q.tal || []) {
    if (t.tipo === 'canto' && /clavija/i.test(t.nom)) suma('Clavija Ø8×30');
    else if (/excéntrica/i.test(t.nom)) suma('Minifix (excéntrica y perno)');
  }
  for (const e of P.ensambles || []) for (const q of e.sueltas || []) suma(q.n + ' ' + q.med, q.qty);
  return [...C].map(([n, cant]) => ({ n, cant }));
}
/* ---------- herrajes → taladros en la pieza (para MUEBLECAD) ----------
   Cada pieza de metal que toca la cara de un tablero deja sus agujeros, según su nombre. Medidas habituales,
   orientativas: se revisan en MUEBLECAD. Coordenadas en mm sobre la cara (a: eje largo, b: eje ancho). */
function taladrosHerrajes(p, th, eL, eA, metales) {
  const O = [], t0 = p[th], t1 = p[th] + p[DIM[th]], tol = .06, g = p[DIM[th]] * 10;
  const r = v => Math.round(v * 100) / 100, prof = v => Math.min(v, Math.max(1, g - 3));
  for (const q of metales) {
    if (q.forma === 'cilindro' && q.eje !== th) continue; // una cazoleta o un pernio solo marcan la pieza en la que entran de frente
    const a0 = Math.max(p[eL], q[eL]), a1 = Math.min(p[eL] + p[DIM[eL]], q[eL] + q[DIM[eL]]);
    const b0 = Math.max(p[eA], q[eA]), b1 = Math.min(p[eA] + p[DIM[eA]], q[eA] + q[DIM[eA]]);
    if (a1 - a0 <= 0 || b1 - b0 <= 0) continue;
    const m0 = q[th], m1 = q[th] + q[DIM[th]];
    if (m0 > t1 + tol || m1 < t0 - tol) continue;
    const cara = Math.abs(m0 - t1) <= Math.abs(m1 - t0) ? 'A' : 'B';
    const F = { a0: (a0 - p[eL]) * 10, a1: (a1 - p[eL]) * 10, b0: (b0 - p[eA]) * 10, b1: (b1 - p[eA]) * 10 };
    const ca = (F.a0 + F.a1) / 2, cb = (F.b0 + F.b1) / 2, la = F.a1 - F.a0, lb = F.b1 - F.b0, n = q.nombre.toLowerCase();
    const add = (a, b, d, pr, nom) => { if (a > 1 && b > 1 && a < p[DIM[eL]] * 10 - 1 && b < p[DIM[eA]] * 10 - 1) O.push({ a: r(a), b: r(b), d, prof: pr, cara, nom }); };
    if (/tirador|pomo|asa/.test(n)) {
      const L = Math.max(la, lb), alA = la >= lb;
      if (L < 30) { add(ca, cb, 4, 0, q.nombre); continue; }
      const ent = [32, 64, 96, 128, 160, 192, 224, 256, 320].filter(v => v <= L - 8).pop() || 32;
      for (const s of [-1, 1]) add(alA ? ca + s * ent / 2 : ca, alA ? cb : cb + s * ent / 2, 4, 0, q.nombre);
    } else if (/cazoleta/.test(n)) {
      add(ca, cb, 35, prof(13), 'Bisagra');
      // tornillos: 9,5 mm más hacia dentro que la cazoleta y a ±22,5 mm a lo largo del canto más cercano
      const dA = Math.min(ca, p[DIM[eL]] * 10 - ca), dB = Math.min(cb, p[DIM[eA]] * 10 - cb);
      if (dA <= dB) { const s = ca < p[DIM[eL]] * 5 ? 1 : -1; for (const k of [-1, 1]) add(ca + s * 9.5, cb + k * 22.5, 2.5, prof(10), 'Bisagra'); }
      else { const s = cb < p[DIM[eA]] * 5 ? 1 : -1; for (const k of [-1, 1]) add(ca + k * 22.5, cb + s * 9.5, 2.5, prof(10), 'Bisagra'); }
    } else if (/brazo|placa|base bisagra/.test(n)) {
      // placa de montaje: dos agujeros a 32 mm (sistema 32), a 37 mm del canto delantero si el brazo está junto a él
      const vert = eL === 'y' ? 'a' : eA === 'y' ? 'b' : (la <= lb ? 'b' : 'a');
      let pa = ca, pb = cb;
      if (vert === 'a') { const Lb = p[DIM[eA]] * 10; if (Lb - F.b1 < 60) pb = Lb - 37; else if (F.b0 < 60) pb = 37; }
      else { const La = p[DIM[eL]] * 10; if (La - F.a1 < 60) pa = La - 37; else if (F.a0 < 60) pa = 37; }
      for (const k of [-1, 1]) add(vert === 'a' ? pa + k * 16 : pa, vert === 'b' ? pb + k * 16 : pb, 5, prof(12), 'Placa de bisagra');
    } else if (/gu[ií]a|corredera/.test(n)) {
      const alA = la >= lb, L = alA ? la : lb, ini = alA ? F.a0 : F.b0;
      const pos = L > 150 ? [37, L / 2, L - 37] : L > 60 ? [20, L - 20] : [L / 2];
      for (const s of pos) add(alA ? ini + s : ca, alA ? cb : ini + s, 2.5, prof(10), 'Guía');
    } else if (/pata|pie/.test(n)) {
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(ca + i * la / 4, cb + j * lb / 4, 3, prof(10), q.nombre);
    }
  }
  return O;
}
/* ---------- uniones entre tableros: clavijas o Minifix donde el canto de una pieza toca la cara de otra ----------
   Devuelve un Map pieza → taladros (mm, en coordenadas de su cara, como taladrosHerrajes). Los agujeros en el canto
   llevan tipo 'canto' y la dirección hacia dentro de la pieza. Medidas habituales, orientativas. */
function tipoUniones() { try { return localStorage.getItem('boceto3d.uniones') || 'clavijas'; } catch (e) { return 'clavijas'; } }
function calcularUniones(tableros, tipo) {
  const out = new Map(); if (tipo === 'ninguna') return out;
  const tol = .05, G = p => p[DIM[ejeGrosor(p)]] * 10;
  const ejes = p => { const th = ejeGrosor(p), md = medidasTablero(p), eL = md.ejeL; return { th, eL, eA: 'xyz'.split('').find(e => e !== th && e !== eL) }; };
  const caraXY = (p, w) => { const E = ejes(p); return { a: Math.round((w[E.eL] - p[E.eL] * 10) * 100) / 100, b: Math.round((w[E.eA] - p[E.eA] * 10) * 100) / 100 }; };
  const push = (p, t) => { if (!out.has(p)) out.set(p, []); out.get(p).push(t); };
  const c = bbox(tableros), cen = { x: (c.x0 + c.x1) * 5, y: (c.y0 + c.y1) * 5, z: (c.z0 + c.z1) * 5 };
  const movil = p => p.grupo && P.grupos[p.grupo] && P.grupos[p.grupo].mov && P.grupos[p.grupo].mov.tipo !== 'ninguno';
  let n = 0;
  for (const A of tableros) for (const B of tableros) {
    if (A === B) continue;
    const thA = ejeGrosor(A), thB = ejeGrosor(B), k = thA;            // A: la pieza que recibe en su cara; B: la que llega con su canto
    if (thB === k || G(A) < 10 || G(B) < 10) continue;
    if ((P.ensambles || []).some(e => e.piezas.some(q => q.id === A.id) && e.piezas.some(q => q.id === B.id))) continue;  // ya llevan ensamble de macizo               // traseras y fondos finos, sin uniones
    if (A.grupo !== B.grupo && (movil(A) || movil(B))) continue;      // puertas y cajones no se unen al cuerpo
    let lado = 0;
    if (Math.abs(A[k] + A[DIM[k]] - B[k]) < tol) lado = 1; else if (Math.abs(B[k] + B[DIM[k]] - A[k]) < tol) lado = -1; else continue;
    const J = 'xyz'.split('').find(e => e !== k && e !== thB);
    const j0 = Math.max(A[J], B[J]) * 10, j1 = Math.min(A[J] + A[DIM[J]], B[J] + B[DIM[J]]) * 10;
    const t0 = Math.max(A[thB], B[thB]) * 10, t1 = Math.min(A[thB] + A[DIM[thB]], B[thB] + B[DIM[thB]]) * 10;
    if (j1 - j0 < 25 || t1 - t0 < G(B) - .5) continue;               // el canto de B tiene que apoyar entero
    const plano = (lado > 0 ? A[k] + A[DIM[k]] : A[k]) * 10, tc = (B[thB] * 10) + G(B) / 2, L = j1 - j0;
    const nP = L < 100 ? 1 : Math.max(2, Math.ceil((L - 64) / 192) + 1);
    const pos = nP === 1 ? [(j0 + j1) / 2] : Array.from({ length: nP }, (_, i) => j0 + 32 + (L - 64) * i / (nP - 1));
    const caraA = lado > 0 ? 'A' : 'B', dirB = lado;                  // B queda al lado «lado» de A; su interior va en ese sentido de k
    const id = 'u' + (++n);
    pos.forEach((j, i) => {
      const minifix = tipo === 'minifix' && (i === 0 || i === pos.length - 1) && L >= 200;
      const w = { [J]: j, [thB]: tc, [k]: plano };
      const fa = caraXY(A, w), fb = caraXY(B, w), Eb = ejes(B);
      // dirección hacia dentro de B, en su cara
      const dir = { x: Eb.eL === k ? dirB : 0, y: Eb.eA === k ? dirB : 0 };
      if (minifix) {
        push(A, { a: fa.a, b: fa.b, d: 5, prof: Math.min(12, G(A) - 3), cara: caraA, nom: 'Minifix (perno)', par: id });
        push(B, { tipo: 'canto', a: fb.a, b: fb.b, dir, d: 8, prof: 34, nom: 'Minifix (perno)', par: id });
        const wc = Object.assign({}, w, { [k]: plano + dirB * 34 }), fc = caraXY(B, wc);
        push(B, { a: fc.a, b: fc.b, d: 15, prof: Math.min(13, G(B) - 3), cara: cen[thB] > tc ? 'A' : 'B', nom: 'Minifix (excéntrica)', par: id });
      } else {
        push(A, { a: fa.a, b: fa.b, d: 8, prof: Math.min(12, G(A) - 4), cara: caraA, nom: 'Clavija Ø8', par: id });
        push(B, { tipo: 'canto', a: fb.a, b: fb.b, dir, d: 8, prof: 25, nom: 'Clavija Ø8', par: id });
      }
    });
  }
  return out;
}
/* ---------- marca de pieza: punto visible de la pieza en la vista donde más se ve ---------- */
function anclaMarca(p, todas) {
  let mejor = null, oculta = null;
  for (const t of ['alzado', 'perfil', 'planta']) {
    const T = TIPOS[t], H = T.h, Vv = T.v, Pr = T.prof;
    const fr = q => T.frente > 0 ? q[Pr] + q[DIM[Pr]] : -q[Pr];
    const a0 = p[H], a1 = p[H] + p[DIM[H]], b0 = p[Vv], b1 = p[Vv] + p[DIM[Vv]];
    if (a1 - a0 < .3 || b1 - b0 < .3) continue;
    const delante = todas.filter(q => q !== p && fr(q) > fr(p) + .01 && q[H] < a1 && q[H] + q[DIM[H]] > a0 && q[Vv] < b1 && q[Vv] + q[DIM[Vv]] > b0);
    let n = 0, best = null; const N = 9, ca = (a0 + a1) / 2, cb = (b0 + b1) / 2;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const u = a0 + (a1 - a0) * (i + .5) / N, v = b0 + (b1 - b0) * (j + .5) / N;
      if (delante.some(q => u > q[H] && u < q[H] + q[DIM[H]] && v > q[Vv] && v < q[Vv] + q[DIM[Vv]])) continue;
      n++; const d = Math.hypot(u - ca, v - cb); if (!best || d < best.d) best = { u, v, d };
    }
    const proy = (a1 - a0) * (b1 - b0);
    if (!oculta || proy > oculta.proy) oculta = { proy, vista: t, x: Math.round((T.hs > 0 ? ca : -ca) * 10000) / 1000, y: Math.round((T.vs > 0 ? cb : -cb) * 10000) / 1000 };
    if (!best || n / (N * N) < .15) continue; // casi tapada en esta vista
    const area = proy * n / (N * N);
    if (!mejor || area > mejor.area * 1.0001) mejor = { area, vista: t, x: Math.round((T.hs > 0 ? best.u : -best.u) * 10000) / 1000, y: Math.round((T.vs > 0 ? best.v : -best.v) * 10000) / 1000 };
  }
  const r = mejor || oculta; // si no se ve bien en ninguna vista, apunta a su centro en la vista donde es más grande
  return r && { vista: r.vista, x: r.x, y: r.y, oculta: !mejor };
}
let mcVentana = null, mcPaquete = null;
function descargarPaqueteMC() {
  const pq = paqueteMueblecad();
  descargar(((P.nombre || 'mueble') + ' - para MUEBLECAD.json').replace(/[\\/:*?"<>|]/g, ''), new Blob([JSON.stringify(pq)], { type: 'application/json' }));
  aviso('Ábrelo en MUEBLECAD 2D con «📂 Abrir»');
}
function abrirMueblecad() {
  if (!P.piezas.some(p => p.visible)) return aviso('No hay piezas visibles');
  const t = tipoUniones();
  modal('Plano en MUEBLECAD 2D', `<p>Se abre MUEBLECAD con las vistas de conjunto y las piezas desplegadas, con los taladros de los herrajes.</p>
    <label class="fila">Uniones entre tableros <select id="mcUni">${[['clavijas', 'Clavijas Ø8'], ['minifix', 'Minifix en los extremos y clavijas'], ['ninguna', 'Ninguna']].map(([v, n]) => `<option value="${v}" ${v === t ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <p class="nota">Donde el canto de un tablero toca la cara de otro (laterales con techo, suelo, baldas…), se taladran las dos piezas a la vez, en posiciones que casan. No se unen las traseras ni los fondos finos, ni las puertas y cajones al cuerpo. Medidas orientativas: revísalas en MUEBLECAD.</p>`,
    [{ txt: 'Cancelar' }, { txt: '▱ Abrir en MUEBLECAD', primario: true, fn: () => { const v = $('#mcUni').value; try { localStorage.setItem('boceto3d.uniones', v); } catch (e) {} enviarMueblecad(v); } }]);
}
function enviarMueblecad(uniones) {
  mcPaquete = paqueteMueblecad(uniones);
  if (!mcPaquete.piezas.length) return aviso('No hay tableros: los metales y los cilindros no pasan a MUEBLECAD');
  // si MUEBLECAD sigue abierto, se le reenvía el mueble (allí se elige actualizar el plano o empezar uno nuevo)
  if (mcVentana && !mcVentana.closed) {
    try { mcVentana.postMessage({ tipo: 'boceto-mueble-envio', paquete: mcPaquete }, '*'); mcPaquete.enviado = true; mcVentana.focus(); aviso('Mueble reenviado a MUEBLECAD 2D'); return; } catch (e) { /* se abre de nuevo */ }
  }
  mcVentana = window.open(MC_URL + '?desde=boceto', '_blank');
  const fallo = () => modal('MUEBLECAD 2D', `<p>No se ha podido abrir MUEBLECAD en otra pestaña${mcVentana ? ' o no responde' : ' (el navegador ha bloqueado la ventana)'}.</p>
    <p class="nota">Comprueba que está el archivo <b>assets/mueblecad/mueblecad.html</b>. También puedes guardar el mueble y abrirlo en MUEBLECAD con «📂 Abrir».</p>`,
    [{ txt: 'Cerrar' }, { txt: '⬇ Guardar para MUEBLECAD', primario: true, fn: descargarPaqueteMC }]);
  if (!mcVentana) return fallo();
  aviso('Abriendo el plano en MUEBLECAD 2D…');
  setTimeout(() => { if (mcPaquete && !mcPaquete.enviado) fallo(); }, 8000);
}
window.addEventListener('message', e => {
  const d = e.data;
  if (!mcVentana || e.source !== mcVentana || !d || typeof d !== 'object') return;
  if (d.tipo === 'mueblecad-listo' && mcPaquete) { mcVentana.postMessage({ tipo: 'boceto-mueble-envio', paquete: mcPaquete }, '*'); mcPaquete.enviado = true; }
});
$('#bMueblecad').onclick = abrirMueblecad;

/* ===================== ARCHIVOS ===================== */
function serializar() { return JSON.stringify(P); }
let tLocal;
function guardarLocalPronto() { clearTimeout(tLocal); tLocal = setTimeout(guardarLocal, 500); }
let avisoEspacio = false;
function guardarLocal() {
  try { localStorage.setItem(CLAVE_LS, serializar()); }
  catch (e) { if (!avisoEspacio) { avisoEspacio = true; aviso('No cabe en el autoguardado del navegador: usa 💾 Guardar'); } }
}
async function cargarProyecto(obj) {
  const base = proyectoVacio();
  P = Object.assign(base, obj); P.escena = Object.assign(escenaDefecto(), obj.escena || {});
  P.maderasUsuario = P.maderasUsuario || {}; P.bocetos = P.bocetos || {}; P.grupos = P.grupos || {};
  P.vista = Object.assign({ abrir: 0, explosion: 0 }, obj.vista || {}); P.ensambles = P.ensambles || [];
  P.piezas = (P.piezas || []).map(p => nuevaPieza(p));
  for (const g of Object.values(P.grupos)) g.mov = g.mov || { tipo: 'ninguno', valor: 0 };
  limpiarGrupos();
  for (const k in imgsBoceto) delete imgsBoceto[k];
  for (const k in P.bocetos) { try { imgsBoceto[k] = await cargarImagen(P.bocetos[k].src); } catch (e) { delete P.bocetos[k]; } }
  for (const k in cacheMat) { cacheMat[k].dispose(); delete cacheMat[k]; }
  for (const k in cacheTex) if (k.startsWith('u_')) { cacheTex[k].dispose(); delete cacheTex[k]; }
  sel = new Set(); historial = []; futuro = [];
  opcionesMaterial(); opcionesMaterial('#pCantoMat'); pintarEscena(); pintarCtlBoceto(); mostrarReferencia();
  cambio(true);
  Object.values(VISTAS).forEach(encuadrarVista);
  if (P.camara) { camara.position.fromArray(P.camara.p); controles.target.fromArray(P.camara.t); controles.update(); }
  else encuadrar3D(new T.Vector3(.8, .45, .9).normalize());
  dibujarVistas();
}
$('#bNuevo').onclick = () => modal('Proyecto nuevo', '<p>Se borrarán las piezas actuales (puedes guardarlas antes). ¿Continuar?</p>', [
  { txt: 'Cancelar' }, { txt: 'Nuevo', primario: true, fn: () => { cargarProyecto(proyectoVacio()); } }]);
$('#bGuardar').onclick = () => modal('Guardar proyecto', `<label class="fila">Nombre <input type="text" id="f_nombre" value="${esc(P.nombre || 'proyecto')}"></label>
  <p class="nota">Se guarda todo: piezas, grupos y movimientos, bocetos, maderas de fotos, escena y cámara.</p>`, [
  { txt: 'Cancelar' }, { txt: '💾 Guardar', primario: true, fn: () => {
    P.nombre = ($('#f_nombre').value || 'proyecto').trim(); P.camara = { p: camara.position.toArray(), t: controles.target.toArray() };
    descargar(P.nombre + '.boceto3d.json', new Blob([serializar()], { type: 'application/json' })); guardarLocal();
  } }]);
$('#bAbrir').onclick = async () => {
  const f = await leerArchivo('.json,application/json', true); if (!f) return;
  try { const o = JSON.parse(f.datos); if (!Array.isArray(o.piezas)) throw 0; await cargarProyecto(o); aviso(o.nodoMuebles ? 'Mueble de Nodo-Muebles: lleva sus nodos. Guárdalo con 💾 y ábrelo en Nodo-Muebles para recuperarlos' : 'Proyecto abierto: ' + f.nombre, o.nodoMuebles ? 6000 : 2600); }
  catch (e) { aviso('Ese archivo no es un proyecto de Boceto a Render 3D'); }
};
function listaEjemplos() {
  return [{ clave: 'mesita', nombre: 'mesita de noche', desc: 'Roble macizo, dos cajones completos, tapa con las esquinas redondeadas y su boceto de fondo', proyecto: window.EJEMPLO_MESITA }]
    .concat(window.EJEMPLOS_MUEBLES || []).filter(e => e.proyecto);
}
function abrirEjemplo(e) { cargarProyecto(JSON.parse(JSON.stringify(e.proyecto))).then(() => { encuadrarTodo(); aviso('Ejemplo: ' + e.nombre); }); }
$('#bEjemplo').onclick = () => {
  const L = listaEjemplos();
  const html = `<p class="nota">Muebles de ejemplo para ver cómo funciona. Se cargan en lugar del proyecto actual (guárdalo antes si lo necesitas); puedes cambiarlos, renderizarlos o pasarlos a MUEBLECAD.</p>
    <div class="ejemplos">${L.map((e, i) => `<button data-ej="${i}" data-clave="${esc(e.clave)}"><span class="mini"><img src="assets/ejemplos/miniaturas/${esc(e.clave)}.jpg" alt="" loading="lazy" onerror="this.remove()"></span><b>${esc(e.nombre.charAt(0).toUpperCase() + e.nombre.slice(1))}</b><small>${esc(e.desc)} · ${e.proyecto.piezas.length} piezas</small></button>`).join('')}</div>`;
  modal('🪑 Ejemplos', html, [{ txt: 'Cerrar' }], 'min(980px,96vw)');
  $$('#mCuerpo [data-ej]').forEach(b => b.onclick = () => { cerrarModal(); abrirEjemplo(L[+b.dataset.ej]); });
};
$('#bDespiece').onclick = () => {
  if (!P.piezas.length) return aviso('No hay piezas');
  modal('Despiece', `<p>¿Para qué lo quieres?</p>
    <p class="nota"><b>Hoja de cálculo</b>: un .csv con todas las piezas (medidas en cm, material, tablero, cantos y grupo).<br>
    <b>MUEBLECAD</b>: el mueble para abrirlo en MUEBLECAD 2D (vistas y piezas).<br>
    <b>Anidador</b>: un .zip con un .csv por cada tablero (material y grosor, medidas en mm, veta y cantos) y las piezas con contorno como proyectos del Calcador, listos para abrir en el Anidador de la Suite CNC.</p>`, [
    { txt: 'Cancelar' }, { txt: '📊 Hoja de cálculo (.csv)', fn: despieceCSV }, { txt: '▱ Para MUEBLECAD (.json)', fn: descargarPaqueteMC }, { txt: '🧩 Para el Anidador (.zip)', primario: true, fn: exportarAnidador }]);
};
function despieceCSV() {
  const filas = {};
  for (const p of P.piezas) {
    const mfo = especial(p) ? medidasForma(p) : null, ex = sobrelargoDe(p.id) / 10, m = (mfo ? mfo.dim.map(v => v / 10) : [p.w, p.h, p.d]).sort((a, b) => b - a).map((v, i) => (Math.round((v + (i ? 0 : ex)) * 10) / 10).toString().replace('.', ','));
    const nuc = nucleoDe(p), mi = infoMaterial(p.material);
    const obs = [];
    if (tieneContorno(p)) obs.push('con contorno (' + ({ redondeado: 'esquinas redondeadas', chaflan: 'chaflanes', trapecio: 'trapecio', arco: 'arco', unero: 'uñero', importar: 'DXF/SVG', calcador: 'dibujado a mano' }[p.contorno.tipo] || 'contorno') + ')');
    if (p.forma === 'cilindro') obs.push('cilíndrica');
    if (inclinada(p)) obs.push('inclinada ' + [p.inc.ax, p.inc.az].filter(Boolean).map(a => String(Math.round(Math.abs(a) * 10) / 10).replace('.', ',') + '°').join(' y '));
    if (mfo && mfo.angulos.length) obs.push(mfo.angulos.join(', '));
    if (redondeada(p)) obs.push('aristas redondeadas ' + EJ3.filter(k => p.redondeo[k]).map(k => 'R' + p.redondeo[k].r).join('/'));
    if (ex) obs.push('largo de corte con ' + ensamblesDe(p.id).map(e => e.nombre.toLowerCase()).filter((x, i, l) => l.indexOf(x) === i).join(' y ') + ' (+' + String(Math.round(ex * 100) / 10).replace('.', ',') + ' mm)');
    if (nuc !== 'macizo' && !['metal', 'metalpint', 'cristal'].includes(mi.tipo)) obs.push(ALMAS[nuc].nombre + (!llevaCanto(p) ? ', sin canto' : (p.cantos === 'otro' ? ', canto ' + infoMaterial(p.cantoMat).nombre : ', canto a juego') + ' ' + resumenCantos(p)));
    const g = p.grupo && P.grupos[p.grupo] ? P.grupos[p.grupo].nombre : '';
    const k = [p.nombre.replace(/ \((copia|simétrica)\)/g, '').replace(/\s\d+$/, ''), ...m, mi.nombre, obs.join('; '), g].map(s => String(s).replace(/;/g, ',')).join(';');
    filas[k] = (filas[k] || 0) + 1;
  }
  const csv = 'Nombre;Largo (cm);Ancho (cm);Grosor (cm);Material;Observaciones;Grupo;Cantidad\n' + Object.entries(filas).map(([k, n]) => k + ';' + n).join('\n');
  descargar((P.nombre || 'proyecto') + '_despiece.csv', new Blob(['﻿' + csv], { type: 'text/csv' }));
}

/* ===================== GENERAL ===================== */
function cambio(confirmado) {
  if (typeof ajustarIngletes === 'function') ajustarIngletes();     // los ingletes siguen a las medidas
  pintarLista(); pintarProps(); dibujarVistas(); sincronizar3D();
  if (confirmado) guardarLocal();
}
$$('[data-herr]').forEach(b => b.onclick = () => ponerHerramienta(b.dataset.herr));
function ponerHerramienta(h) {
  herramienta = h; calib = null; $$('[data-herr]').forEach(b => b.classList.toggle('activo', b.dataset.herr === h));
  if (h === 'calibrar') aviso('Marca dos puntos del boceto cuya medida conozcas');
  if (h === 'rect') aviso('Arrastra en una vista para dibujar la pieza');
  dibujarVistas();
}
$('#v3d .bGrande').addEventListener('click', () => agrandar($('#v3d')));
$$('[data-dist]').forEach(b => b.onclick = () => {
  $$('[data-dist]').forEach(x => x.classList.toggle('activo', x === b));
  $$('.vista').forEach(v => v.classList.remove('grande')); $$('.bGrande').forEach(x => x.textContent = '⤢');
  $('#vistas').className = 'vistas ' + b.dataset.dist;
  setTimeout(redimensionar, 20);
});
$('#bEncuadrar').onclick = encuadrarTodo;
$('#bDeshacer').onclick = deshacer; $('#bRehacer').onclick = rehacer;
$('#bAyuda').onclick = () => window.open('ayuda/manual.html', '_blank');
$('#bTema').onclick = () => {
  const osc = document.documentElement.dataset.theme !== 'dark';
  document.documentElement.dataset.theme = osc ? 'dark' : 'light';
  try { localStorage.setItem('boceto3d.tema', osc ? 'dark' : 'light'); } catch (e) {}
  dibujarVistas();
};
try { const t = localStorage.getItem('boceto3d.tema'); if (t) document.documentElement.dataset.theme = t; } catch (e) {}

document.addEventListener('keydown', e => {
  if (e.target.matches('input,select,textarea') || !$('#modal').classList.contains('oculto')) {
    if (e.key === 'Escape') cerrarModal();
    if (e.key === 'Enter' && !$('#modal').classList.contains('oculto') && e.target.tagName !== 'BUTTON') { const b = $('#mPie .primario'); if (b) b.click(); }
    return;
  }
  const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && k === 'z') { e.preventDefault(); e.shiftKey ? rehacer() : deshacer(); }
  else if (ctrl && k === 'y') { e.preventDefault(); rehacer(); }
  else if (ctrl && k === 'd') { e.preventDefault(); duplicar(); }
  else if (ctrl && k === 's') { e.preventDefault(); $('#bGuardar').click(); }
  else if (ctrl && k === 'g') { e.preventDefault(); e.shiftKey ? desagrupar() : agrupar(); }
  else if (ctrl && k === 'a') { e.preventDefault(); seleccionar(P.piezas.filter(p => p.visible).map(p => p.id), { grupo: false }); }
  else if (k === 'delete' || k === 'backspace') eliminar();
  else if (k === 'escape') { seleccionar(null); ponerHerramienta('sel'); }
  else if (k === 'v') ponerHerramienta('sel');
  else if (k === 'r') ponerHerramienta('rect');
  else if (k === 'f') encuadrarTodo();
  else if (k === ' ') { teclaEspacio = true; e.preventDefault(); }
  else if (k.startsWith('arrow')) {
    const L = seleccionadas(); if (!L.length) return; e.preventDefault();
    const V = vistaActiva, paso = (e.shiftKey ? 10 : 1) * (rejilla() || .1);
    guardarHistoria();
    L.forEach(p => {
      if (k === 'arrowleft') p[V.h] = r1(p[V.h] - paso * V.hs); if (k === 'arrowright') p[V.h] = r1(p[V.h] + paso * V.hs);
      if (k === 'arrowup') p[V.v] = r1(p[V.v] + paso * V.vs); if (k === 'arrowdown') p[V.v] = r1(p[V.v] - paso * V.vs);
    });
    cambio(true);
  }
});
document.addEventListener('keyup', e => { if (e.key === ' ') teclaEspacio = false; });

function redimensionar() { Object.values(VISTAS).forEach(ajustarTam); dibujarVistas(); ajustar3D(); }
new ResizeObserver(redimensionar).observe($('#vistas'));
window.addEventListener('resize', redimensionar);

/* ---------- barra superior compacta: en pantallas estrechas los botones se quedan en su icono (el nombre sigue en la ayuda emergente) ---------- */
$$('.barra .grupo button').forEach(b => {
  const t = b.textContent.trim(), i = t.indexOf(' '); if (i < 1) return;
  const ico = t.slice(0, i), txt = t.slice(i + 1);
  b.innerHTML = ''; b.append(ico); const s = document.createElement('span'); s.className = 'txt'; s.textContent = ' ' + txt; b.append(s);
  if (!b.title) b.title = txt;
});

/* ---------- apartados plegables y paneles ocultables ---------- */
(function () {
  let est = {}; try { est = JSON.parse(localStorage.getItem('boceto3d.plegados') || '{}'); } catch (e) {}
  const guardar = () => { try { localStorage.setItem('boceto3d.plegados', JSON.stringify(est)); } catch (e) {} };
  $$('.panel section').forEach((sec, i) => {
    const h3 = sec.querySelector(':scope > h3'); if (!h3) return;
    const cuerpo = document.createElement('div'); cuerpo.className = 'sec-cuerpo';
    while (h3.nextSibling) cuerpo.appendChild(h3.nextSibling);
    sec.appendChild(cuerpo);
    const clave = (sec.closest('.izq') ? 'i' : 'd') + i;
    h3.title = 'Plegar / desplegar';
    if (est[clave]) sec.classList.add('plegada');
    h3.addEventListener('click', () => { sec.classList.toggle('plegada'); est[clave] = sec.classList.contains('plegada'); guardar(); });
  });
  const app = $('.app');
  const pintar = () => {
    $('#bPanelIzq').textContent = app.classList.contains('sin-izq') ? '▶' : '◀';
    $('#bPanelDer').textContent = app.classList.contains('sin-der') ? '◀' : '▶';
    setTimeout(redimensionar, 30);
  };
  if (est.sinIzq) app.classList.add('sin-izq'); if (est.sinDer) app.classList.add('sin-der');
  $('#bPanelIzq').onclick = () => { app.classList.toggle('sin-izq'); est.sinIzq = app.classList.contains('sin-izq'); guardar(); pintar(); };
  $('#bPanelDer').onclick = () => { app.classList.toggle('sin-der'); est.sinDer = app.classList.contains('sin-der'); guardar(); pintar(); };
  pintar();
})();

/* ===================== INICIO ===================== */
(async function inicio() {
  await cargarBiblioteca();
  opcionesMaterial(); opcionesMaterial('#pCantoMat');
  redimensionar();
  let guardado = null;
  try { guardado = JSON.parse(localStorage.getItem(CLAVE_LS) || 'null'); } catch (e) {}
  await cargarProyecto(guardado && guardado.piezas ? guardado : JSON.parse(JSON.stringify(window.EJEMPLO_MESITA)));
  marcarActiva(VISTAS.v1);
  window.__app = { texturaDecorado, cambio, solidoPieza, cajaReal, dibujarVistas, firmaForma, camara, controles, aplicarPoses, render3D, sincronizar3D, solidoEnsamble, caraEnsamble, paqueteMueblecad, aplicarCalc, abrirCalcador, piezaAMano, contornosCalcadorMM, construirLamina, exportarAnidador, aristasVista, TIPOS, P: () => P, seleccionar, renderFinal, renderFoto, encuadrarTodo, VISTAS, cargarProyecto, sel: () => [...sel], procesarFoto, parseDXF, parseSVG, encadenar, clasificar };
})();
})();
