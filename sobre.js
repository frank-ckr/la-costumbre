/* La costumbre · el sobre que se abre
   - Las cartas llegan selladas en cartas.js (AES-256-CBC + HMAC-SHA256).
   - La llave viaja en el enlace, después del #, y nunca llega a ningún servidor.
   - Todo lo que se mueve usa transform u opacity. */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const qs = new URLSearchParams(location.search);
  const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let rapidez = 1;                                   // sube si ella toca mientras se abre
  const D = ms => (reducido ? Math.min(ms, 1) : ms / rapidez);
  const esperar = ms => new Promise(r => setTimeout(r, D(ms)));
  const enCurso = new Set();

  const escena = $('#escena'), flota = $('#flota'), sobre = $('#sobre'), sombra = $('#sombra');
  const frente = $('#frente'), dorso = $('#dorso'), solapa = $('#solapa');
  const cartaChica = $('#cartaChica'), selloArriba = $('#selloArriba'), selloAbajo = $('#selloAbajo');
  const encabezado = $('#encabezado'), pista = $('#pista'), pie = $('#pie');
  const lectura = $('#lectura'), veloLectura = $('#veloLectura'), hoja = $('#hoja'), texto = $('#texto');
  const acciones = $('#acciones'), btnGuardar = $('#btnGuardar'), btnArchivo = $('#btnArchivo');
  const archivo = $('#archivo'), lista = $('#listaCartas'), btnVolver = $('#btnVolver');
  const btnResponder = $('#btnResponder'), btnMesa = $('#btnMesa');
  const escribir = $('#escribir'), hojaNueva = $('#hojaNueva'), fechaNueva = $('#fechaNueva');
  const cuerpoNuevo = $('#cuerpoNuevo'), firmaNueva = $('#firmaNueva'), avisoEscribir = $('#avisoEscribir');
  const paraNuevo = $('#paraNuevo'), tituloNuevo = $('#tituloNuevo');
  const btnEnviar = $('#btnEnviar'), btnCancelar = $('#btnCancelar');
  const btnEscribirNueva = $('#btnEscribirNueva'), avisoMesa = $('#avisoMesa'), nuevasMesa = $('#nuevasMesa');

  let estado = 'cargando';      // cargando · cerrado · abriendo · leyendo · guardando · guardada · bloqueado · escribiendo · enviando
  let cartas = [];
  let actual = null;
  let llaveActual = null;
  let buzon = null;             // { repo, token, vence }: donde quedan las cartas que se escriben desde la página
  let buzonCerrado = false;     // GitHub ya no acepta el permiso: Fer tiene que renovarlo
  let nombreEl = 'Fer', nombreElla = '', paraElla = '';   // los nombres llegan sellados junto con las cartas
  let modo = 'respuesta';       // respuesta (a la carta que se está leyendo) · nueva (desde la mesa)
  let antesDeEscribir = 'leyendo';
  let paraElegido = '';         // 'el' o 'ella'
  let flotando = null;
  let observador = null;

  /* ---------- utilidades ---------- */
  function anim(el, frames, opts = {}) {
    const a = el.animate(frames, {
      fill: 'forwards', easing: 'ease', ...opts,
      duration: D(opts.duration ?? 400), delay: D(opts.delay ?? 0)
    });
    enCurso.add(a);
    return a.finished.then(() => {
      enCurso.delete(a);
      try { a.commitStyles(); } catch (_) { /* elemento sin pintar */ }
      a.cancel();
    }, () => enCurso.delete(a));
  }
  function azar(semilla) {
    let s = (semilla >>> 0) || 1;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  }
  const escapar = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const almacen = {
    leer(k) { try { return localStorage.getItem('costumbre.' + k); } catch (_) { return null; } },
    escribir(k, v) { try { localStorage.setItem('costumbre.' + k, v); } catch (_) { /* modo privado */ } },
    borrar(k) { try { localStorage.removeItem('costumbre.' + k); } catch (_) { /* nada */ } }
  };
  const comoElla = qs.has('reiniciar');           // vista previa en el PC: todo se ve como la primera vez
  if (comoElla) almacen.borrar('leidas');
  let leidas;
  try { leidas = new Set(JSON.parse(almacen.leer('leidas') || '[]')); } catch (_) { leidas = new Set(); }
  const marcarLeida = id => { leidas.add(id); almacen.escribir('leidas', JSON.stringify([...leidas])); };
  let enviadas;                 // cartas escritas en este teléfono: para quien las escribió ya están leídas
  try { enviadas = new Set(JSON.parse(almacen.leer('enviadas') || '[]')); } catch (_) { enviadas = new Set(); }
  const marcarEnviada = id => { enviadas.add(id); almacen.escribir('enviadas', JSON.stringify([...enviadas])); };
  // Cada carta es de un lado de la mesa: 'el' o 'ella' (los nombres, Fer y el de ella, vienen en el paquete).
  // Quién usa este teléfono se sabe cuando escribe una carta, y queda guardado aquí.
  let yo = comoElla ? '' : (almacen.leer('yo') || '');
  const LADOS = ['el', 'ella'];
  const primera = s => String(s || '').trim().split(/\s+/)[0] || '';
  const mismo = (a, b) => !!a && !!b && a.toLocaleLowerCase('es') === b.toLocaleLowerCase('es');
  const ladoDe = c => (LADOS.includes(c.lado) ? c.lado : (mismo(primera(c.para), nombreEl) ? 'ella' : 'el'));   // quién la escribió
  const otroLado = l => (l === 'el' ? 'ella' : 'el');
  const nombreDe = l => (l === 'el' ? nombreEl : nombreElla);
  const esMia = c => LADOS.includes(yo) && ladoDe(c) === yo;
  const inicial = n => (primera(n).charAt(0) || '?').toLocaleUpperCase('es');
  function fijarYo(l) { if (!LADOS.includes(l) || comoElla) return; yo = l; almacen.escribir('yo', l); }
  const esLeida = c => leidas.has(c.id) || enviadas.has(c.id) || esMia(c);
  const momentoDe = c => String(c.momento || c.fecha || '');
  const ordenar = l => l.slice().sort((a, b) => momentoDe(b).localeCompare(momentoDe(a)) || String(b.id).localeCompare(String(a.id)));

  /* ---------- cielo ---------- */
  let cieloW = 0, cieloH = 0;
  function pintarCielo() {
    const w = innerWidth, h = innerHeight;
    if (w === cieloW && Math.abs(h - cieloH) < 120) return;   // la barra del teléfono no redibuja el cielo
    cieloW = w; cieloH = h;
    const cv = $('#cielo'), g = cv.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.save();                                        // franja lechosa, apenas insinuada
    g.translate(w * .5, h * .36); g.rotate(-0.42);
    const banda = g.createLinearGradient(0, -h * .2, 0, h * .2);
    banda.addColorStop(0, 'rgba(160,180,230,0)');
    banda.addColorStop(.5, 'rgba(172,192,242,.06)');
    banda.addColorStop(1, 'rgba(160,180,230,0)');
    g.fillStyle = banda; g.fillRect(-w * 1.3, -h * .2, w * 2.6, h * .4);
    g.restore();
    const rnd = azar(11), n = Math.round(w * h / 3400);
    for (let i = 0; i < n; i++) {
      const x = rnd() * w, y = rnd() * h;
      const grande = rnd() > .93;
      const r = grande ? .9 + rnd() * .7 : .3 + rnd() * .6;
      const a = (.22 + rnd() * .62) * (1 - (y / h) * .45);
      g.fillStyle = rnd() < .2 ? `rgba(255,229,192,${a.toFixed(3)})` : `rgba(226,233,255,${a.toFixed(3)})`;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      if (grande) {
        g.fillStyle = `rgba(200,215,255,${(a * .12).toFixed(3)})`;
        g.beginPath(); g.arc(x, y, r * 4.2, 0, Math.PI * 2); g.fill();
      }
    }
  }
  function sembrarBrillos() {
    const c = $('#brillos'); c.textContent = '';
    if (reducido) return;
    const rnd = azar(3);
    for (let i = 0; i < 16; i++) {
      const b = document.createElement('i');
      b.style.left = (rnd() * 100).toFixed(2) + '%';
      b.style.top = (rnd() * 78).toFixed(2) + '%';
      b.style.setProperty('--t', (2 + rnd() * 2.6).toFixed(1) + 'px');
      b.style.animationDuration = (3.8 + rnd() * 5).toFixed(2) + 's';
      b.style.animationDelay = (-rnd() * 9).toFixed(2) + 's';
      c.appendChild(b);
    }
  }
  function fugaz() {
    if (reducido) return;
    const f = document.createElement('i'); f.className = 'fugaz';
    const x0 = innerWidth * (.12 + Math.random() * .3), y0 = innerHeight * (.05 + Math.random() * .12);
    f.style.left = x0 + 'px'; f.style.top = y0 + 'px';
    document.body.appendChild(f);
    const dx = innerWidth * .34, dy = dx * .33;
    f.animate([
      { transform: 'translate(0,0) rotate(18deg) scaleX(.15)', opacity: 0 },
      { opacity: 1, offset: .22 },
      { transform: `translate(${dx}px,${dy}px) rotate(18deg) scaleX(1)`, opacity: 0 }
    ], { duration: 1400, easing: 'cubic-bezier(.3,.1,.4,1)' }).finished.then(() => f.remove(), () => f.remove());
  }

  /* ---------- sellado ---------- */
  function b64aBytes(s) {
    s = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  async function abrirPaquete(llave, p) {
    const su = crypto.subtle, txt = new TextEncoder();
    const base = await su.importKey('raw', b64aBytes(llave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const kCif = await su.sign('HMAC', base, txt.encode('cifrar'));
    const kSel = await su.sign('HMAC', base, txt.encode('sellar'));
    const iv = b64aBytes(p.iv), ct = b64aBytes(p.ct), tag = b64aBytes(p.tag);
    const datos = new Uint8Array(iv.length + ct.length); datos.set(iv, 0); datos.set(ct, iv.length);
    const mac = await su.importKey('raw', kSel, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    if (!(await su.verify('HMAC', mac, tag, datos))) throw new Error('sello');
    const aes = await su.importKey('raw', kCif, { name: 'AES-CBC' }, false, ['decrypt']);
    const plano = await su.decrypt({ name: 'AES-CBC', iv }, aes, ct);
    return JSON.parse(new TextDecoder().decode(plano));
  }
  function bytesAb64(u) {
    let s = '';
    for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  async function sellarPaquete(llave, obj) {           // el mismo sello de cartas.js, con vector al azar
    const su = crypto.subtle, txt = new TextEncoder();
    const base = await su.importKey('raw', b64aBytes(llave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const kCif = await su.sign('HMAC', base, txt.encode('cifrar'));
    const kSel = await su.sign('HMAC', base, txt.encode('sellar'));
    const iv = crypto.getRandomValues(new Uint8Array(16));
    const aes = await su.importKey('raw', kCif, { name: 'AES-CBC' }, false, ['encrypt']);
    const ct = new Uint8Array(await su.encrypt({ name: 'AES-CBC', iv }, aes, txt.encode(JSON.stringify(obj))));
    const datos = new Uint8Array(iv.length + ct.length); datos.set(iv, 0); datos.set(ct, iv.length);
    const mac = await su.importKey('raw', kSel, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const tag = new Uint8Array(await su.sign('HMAC', mac, datos));
    return { v: 1, iv: bytesAb64(iv), ct: bytesAb64(ct), tag: bytesAb64(tag) };
  }

  /* ---------- el buzón: cada respuesta queda sellada como un «issue» del repositorio ---------- */
  const API = 'https://api.github.com/repos/';
  const cabeceras = () => ({ Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + buzon.token });
  function revisarRespuesta(r) {               // 401: el permiso venció o se borró; hay que renovarlo
    if (r.ok) return;
    if (r.status === 401 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') !== '0')) buzonCerrado = true;
    throw new Error('buzón ' + r.status);
  }
  const puedeEscribir = () => !!(buzon && !buzonCerrado && escribir && llaveActual);
  async function leerBuzon(llave) {
    const duenio = buzon.repo.split('/')[0], res = [], sinPermiso = { Accept: 'application/vnd.github+json' };
    let conPermiso = true;
    for (let pagina = 1; pagina <= 5; pagina++) {
      const url = `${API}${buzon.repo}/issues?state=open&per_page=100&page=${pagina}`;
      let r = await fetch(url, { headers: conPermiso ? cabeceras() : sinPermiso, cache: 'no-store' });
      if (r.status === 401 && conPermiso) {      // el permiso venció: el repositorio es público, así que las cartas se siguen leyendo
        buzonCerrado = true; conPermiso = false;
        r = await fetch(url, { headers: sinPermiso, cache: 'no-store' });
      }
      revisarRespuesta(r);
      const lote = await r.json();
      for (const it of lote) {
        if (it.pull_request || String(it.user && it.user.login).toLowerCase() !== duenio.toLowerCase()) continue;
        try {
          const c = await abrirPaquete(llave, JSON.parse(String(it.body || '').trim()));
          if (c && c.cuerpo) res.push(Object.assign(c, { id: 'buzon-' + it.number, numero: it.number }));
        } catch (_) { /* no es una carta nuestra */ }
      }
      if (lote.length < 100) break;
    }
    return res;
  }
  async function echarAlBuzon(paquete) {
    const r = await fetch(`${API}${buzon.repo}/issues`, {
      method: 'POST', headers: { ...cabeceras(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Carta sellada', body: JSON.stringify(paquete) })
    });
    revisarRespuesta(r);
    return (await r.json()).number;
  }
  // Las que se enviaron desde este teléfono: GitHub puede tardar unos segundos en listarlas
  // y sin conexión no se pueden leer; mientras tanto se muestran desde aquí.
  let misCartas;
  try { misCartas = JSON.parse(almacen.leer('misCartas') || '[]'); } catch (_) { misCartas = []; }
  if (!Array.isArray(misCartas)) misCartas = [];
  async function cartasPropias(llave, delBuzon) {
    const hay = new Set((delBuzon || []).map(c => c.numero)), res = [];
    for (const m of misCartas) {
      if (hay.has(m.numero) || (delBuzon && Date.now() - m.t > 6e5)) continue;
      try { res.push(Object.assign(await abrirPaquete(llave, m.paquete), { id: 'buzon-' + m.numero, numero: m.numero })); } catch (_) { /* de otra llave */ }
    }
    return res;
  }

  /* ---------- la hoja ---------- */
  const RE_PD = /^\s*(P\.\s?D\.|PD\s*[:.])/i;
  function bloques(cuerpo) {
    const partes = String(cuerpo || '').replace(/\r\n?/g, '\n').split(/\n[ \t]*\n+/)
      .map(b => b.replace(/^\n+|\s+$/g, '')).filter(b => b.trim());
    const res = partes.map(t => ({ t, tipo: 'parrafo' }));
    if (res.length > 1 && !res[0].t.includes('\n') && res[0].t.trim().length <= 48) res[0].tipo = 'saludo';
    res.forEach(b => { if (RE_PD.test(b.t)) b.tipo = 'posdata'; });
    for (let i = res.length - 1; i > 0; i--) {
      if (res[i].tipo === 'posdata') continue;
      const lineas = res[i].t.split('\n');
      if (lineas.length <= 4 && lineas.every(l => l.trim().length <= 42)) res[i].tipo = 'firma';
      break;
    }
    return res;
  }
  const RUBRICA = 'M4,15 C16,23 30,5 46,10 C58,14 55,24 67,21 C83,16 99,7 128,9';
  function htmlBloque(b) {
    if (b.tipo === 'firma') {
      const ls = b.t.split('\n').map(l => escapar(l.trim()));
      const nombre = ls.pop();
      return `<div class="b firma">${ls.map(l => `<span class="l">${l}</span>`).join('')}` +
        `<span class="nombre">${nombre}</span>` +
        `<svg class="rubrica" viewBox="0 0 132 26" aria-hidden="true"><path d="${RUBRICA}"/></svg></div>`;
    }
    const h = escapar(b.t).replace(/\n/g, '<br>');
    if (b.tipo === 'posdata') return `<p class="b posdata">${h.replace(RE_PD, '<b>$1</b>')}</p>`;
    return `<p class="b ${b.tipo}">${h}</p>`;
  }
  function armarTexto(c) {
    const letra = qs.get('letra') || c.letra || 'clasica';
    hoja.dataset.letra = ['clasica', 'cursiva', 'manuscrita'].includes(letra) ? letra : 'clasica';
    texto.innerHTML = (c.fechaTexto ? `<p class="b fecha">${escapar(c.fechaTexto)}</p>` : '') +
      bloques(c.cuerpo).map(htmlBloque).join('');
  }

  /* ---------- el sobre ---------- */
  const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
  const f2 = v => v.toFixed(2);

  function bordePerforado(w, h, r) {        // rectángulo con el dentado de una estampilla
    const tramo = largo => { const n = Math.max(3, Math.round(largo / (r * 3.2))); return [n, largo / n]; };
    let d = 'M0,0', n, p;
    [n, p] = tramo(w);
    for (let i = 0; i < n; i++) { const c = p * (i + .5); d += ` L${f2(c - r)},0 A${r},${r} 0 0 0 ${f2(c + r)},0`; }
    d += ` L${w},0`;
    [n, p] = tramo(h);
    for (let i = 0; i < n; i++) { const c = p * (i + .5); d += ` L${w},${f2(c - r)} A${r},${r} 0 0 0 ${w},${f2(c + r)}`; }
    d += ` L${w},${h}`;
    [n, p] = tramo(w);
    for (let i = 0; i < n; i++) { const c = w - p * (i + .5); d += ` L${f2(c + r)},${h} A${r},${r} 0 0 0 ${f2(c - r)},${h}`; }
    d += ` L0,${h}`;
    [n, p] = tramo(h);
    for (let i = 0; i < n; i++) { const c = h - p * (i + .5); d += ` L0,${f2(c + r)} A${r},${r} 0 0 0 0,${f2(c - r)}`; }
    return d + ' Z';
  }

  function svgEstampilla(arriba, valor) {
    const w = 100, h = 122, rnd = azar(21);
    let estrellas = '';
    for (let i = 0; i < 15; i++) {
      const x = 13 + rnd() * 74, y = 29 + rnd() * 44, r = .45 + rnd() * .75;
      estrellas += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${f2(r)}" fill="#fff" fill-opacity="${f2(.4 + rnd() * .55)}"/>`;
    }
    return `<svg viewBox="-1 -1 ${w + 2} ${h + 2}" aria-hidden="true">
      <defs><mask id="mLuna"><rect width="${w}" height="${h}" fill="#000"/><circle cx="66" cy="45" r="9.5" fill="#fff"/><circle cx="71.2" cy="40.6" r="8.7" fill="#000"/></mask></defs>
      <path d="${bordePerforado(w, h, 3.1)}" fill="#f7efde"/>
      <rect x="9" y="9" width="82" height="104" rx="1.2" fill="url(#gCieloEst)"/>
      ${estrellas}
      <circle cx="66" cy="45" r="17" fill="#f3e0b0" fill-opacity=".07"/>
      <circle cx="66" cy="45" r="9.5" fill="#f3e0b0" mask="url(#mLuna)"/>
      <path d="M9,90 C26,80 44,84 58,87 C72,90 82,84 91,80 L91,113 L9,113 Z" fill="#0a1531"/>
      <path d="M31,89.5 L42,79 L53,89.5 L53,101.5 L31,101.5 Z" fill="#071026"/>
      <circle cx="42" cy="93" r="8.5" fill="#f4c66d" fill-opacity=".15"/>
      <rect x="39.3" y="90.2" width="5.4" height="5.4" fill="#f4c66d"/>
      <text x="50" y="22.3" text-anchor="middle" font-family="Cormorant Garamond, Georgia, serif" font-weight="500" font-size="7.2" letter-spacing="1.1" fill="#ecdfc3">${escapar(arriba)}</text>
      <text x="50" y="109.3" text-anchor="middle" font-family="Cormorant Garamond, Georgia, serif" font-style="italic" font-weight="500" font-size="10.5" fill="#ecdfc3">${escapar(valor)}</text>
    </svg>`;
  }

  function svgMatasellos(dia, mes, anio) {
    const ondas = [27, 39, 51, 63, 75].map((y, i) => {
      let d = `M${i % 2 ? 6 : 2},${y}`;
      for (let k = 0; k < 7; k++) d += ` q6.5,${k % 2 ? 4 : -4} 13,0`;
      return `<path d="${d}"/>`;
    }).join('');
    return `<svg viewBox="0 0 200 100" aria-hidden="true">
      <defs>
        <path id="arcoSup" d="M114,50 A36,36 0 0 1 186,50"/>
        <path id="arcoInf" d="M111,50 A39,39 0 0 0 189,50"/>
      </defs>
      <g filter="url(#fTinta)">
        <g fill="none" stroke="#27325b" stroke-opacity=".6" stroke-linecap="round">
          <g stroke-width="1.6">${ondas}</g>
          <circle cx="150" cy="50" r="45" stroke-width="2.3"/>
          <circle cx="150" cy="50" r="29.5" stroke-width="1.2"/>
        </g>
        <g fill="#27325b" fill-opacity=".66" font-family="Cormorant Garamond, Georgia, serif" font-weight="500">
          <text font-size="10.5" letter-spacing="2.1"><textPath href="#arcoSup" startOffset="50%" text-anchor="middle">SIEMPRE TUYO</textPath></text>
          <text font-size="8" letter-spacing="5"><textPath href="#arcoInf" startOffset="50%" text-anchor="middle">✦ ✦ ✦</textPath></text>
          <text x="150" y="49.5" text-anchor="middle" font-size="13" letter-spacing="1">${escapar(dia)} ${escapar(mes)}</text>
          <text x="150" y="63" text-anchor="middle" font-size="10.5" letter-spacing="1.5">${escapar(anio)}</text>
        </g>
      </g>
    </svg>`;
  }

  function caminoCera() {                    // borde irregular de la cera derramada
    const rnd = azar(7), n = 28, pts = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      const r = 44.5 + (rnd() - .5) * 4.6 + (i % 9 === 0 ? 2.6 : 0);
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const m0 = mid(pts[n - 1], pts[0]);
    let d = `M${f2(m0[0])},${f2(m0[1])}`;
    for (let i = 0; i < n; i++) {
      const p = pts[i], m = mid(p, pts[(i + 1) % n]);
      d += ` Q${f2(p[0])},${f2(p[1])} ${f2(m[0])},${f2(m[1])}`;
    }
    return d + 'Z';
  }
  const CERA = caminoCera();
  function svgSello(mono) {
    const t = escapar(mono);
    return `<svg viewBox="-50 -50 100 100" aria-hidden="true">
      <path d="${CERA}" fill="url(#gCera)"/>
      <path d="${CERA}" fill="none" stroke="#4a0a10" stroke-opacity=".26" stroke-width="1.4"/>
      <circle r="31.5" fill="url(#gCeraDentro)"/>
      <circle r="31.5" fill="none" stroke="#ffb4b4" stroke-opacity=".2" stroke-width="1.2" transform="translate(.8 1)"/>
      <circle r="31.5" fill="none" stroke="#3a0408" stroke-opacity=".42" stroke-width="1.2" transform="translate(-.7 -.8)"/>
      <circle r="25.5" fill="none" stroke="#3a0408" stroke-opacity=".15" stroke-width=".8"/>
      <g font-family="Cormorant Garamond, Georgia, serif" font-style="italic" font-weight="500" font-size="24" text-anchor="middle">
        <text y="8" fill="#3a0408" fill-opacity=".55" transform="translate(.9 1.1)">${t}</text>
        <text y="8" fill="#ffb9b9" fill-opacity=".3" transform="translate(-.7 -.8)">${t}</text>
        <text y="8" fill="#7d131c">${t}</text>
      </g>
      <ellipse cx="-17" cy="-21" rx="14" ry="7" fill="url(#gBrillo)" transform="rotate(-32 -17 -21)"/>
    </svg>`;
  }

  function prepararSobre(c) {
    const palabras = String(c.para || '').trim().split(/\s+/);
    let l1 = palabras.join(' '), l2 = '';
    if (palabras.length > 2) {
      const m = Math.ceil(palabras.length / 2);
      l1 = palabras.slice(0, m).join(' '); l2 = palabras.slice(m).join(' ');
    }
    $('#dir1').textContent = l1;
    $('#dir2').textContent = l2;
    $('#dir3').textContent = c.direccion || 'Presente';
    $('#remite').textContent = 'Remite: ' + (c.remite || nombreDe(ladoDe(c)));
    const [a, m, d] = String(c.fecha || '').split('-').map(Number);
    $('#estampilla').innerHTML = svgEstampilla('LA COSTUMBRE', c.estampilla || '1 beso');
    $('#matasellos').innerHTML = svgMatasellos(d || '', m ? MESES[m - 1] : '', a || '');
    const sello = svgSello(c.sello || 'F·P');
    selloArriba.innerHTML = sello;
    selloAbajo.innerHTML = sello;
  }

  function reiniciarSobre() {
    if (flotando) { flotando.cancel(); flotando = null; }
    for (const el of [flota, frente, dorso, solapa, cartaChica, selloArriba, selloAbajo, escena, sombra, hoja, texto]) {
      el.getAnimations().forEach(x => x.cancel());
      el.style.transform = ''; el.style.opacity = ''; el.style.visibility = '';
    }
    solapa.classList.remove('abierta');
    selloAbajo.classList.remove('roto');
    selloArriba.classList.remove('roto');
    frente.querySelector('.velo-cara').style.opacity = '';
    dorso.querySelector('.velo-cara').style.opacity = '';
  }

  /* ---------- pistas y flote ---------- */
  function mostrarPista(t) {
    pista.firstElementChild.textContent = t; pista.classList.add('visible');
    if (btnMesa && cartas.length) btnMesa.classList.add('visible');
  }
  function ocultarPista() { pista.classList.remove('visible'); if (btnMesa) btnMesa.classList.remove('visible'); }
  function flotar() {
    if (reducido || flotando) return;
    flotando = flota.animate([                       // parte y vuelve al reposo: nunca da un salto
      { transform: 'translateY(0) rotate(0deg)' },
      { transform: 'translateY(-9px) rotate(-1.2deg)' },
      { transform: 'translateY(0) rotate(0deg)' }
    ], { duration: 7200, iterations: Infinity, easing: 'ease-in-out' });
  }
  async function detenerFlote() {
    if (!flotando) return;
    const t = getComputedStyle(flota).transform;
    flotando.cancel(); flotando = null;
    if (t && t !== 'none') await anim(flota, [{ transform: t }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.3,.6,.3,1)' });
  }

  /* ---------- la secuencia ---------- */
  function entrar(textoPista) {
    escena.style.visibility = '';
    anim(sobre, [{ opacity: 0, transform: 'translateY(-26px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 1200, easing: 'cubic-bezier(.2,.7,.2,1)' });
    anim(encabezado, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 1300, delay: 300, easing: 'cubic-bezier(.2,.7,.2,1)' });
    pie.classList.add('visible');
    flotar();
    setTimeout(() => {
      if (estado === 'cerrado') mostrarPista(textoPista || 'Toca el sobre para abrirla');
      else if (estado === 'bloqueado') mostrarPista('Esta carta está sellada');
    }, D(1500));
  }

  async function voltear() {
    const veloF = frente.querySelector('.velo-cara'), veloD = dorso.querySelector('.velo-cara');
    anim(sombra, [{ transform: 'scaleX(1)' }, { transform: 'scaleX(.3)', offset: .47 }, { transform: 'scaleX(1)' }], { duration: 930, easing: 'ease-in-out' });
    anim(veloF, [{ opacity: 0 }, { opacity: 1 }], { duration: 430, easing: 'ease-in' });
    await anim(frente, [{ transform: 'perspective(1400px) rotateY(0deg)' }, { transform: 'perspective(1400px) rotateY(-90deg)' }], { duration: 430, easing: 'cubic-bezier(.5,0,.85,.5)' });
    frente.style.visibility = 'hidden';
    dorso.style.visibility = 'visible';
    veloD.style.opacity = '1';
    anim(veloD, [{ opacity: 1 }, { opacity: 0 }], { duration: 500, easing: 'ease-out' });
    await anim(dorso, [{ transform: 'perspective(1400px) rotateY(90deg)' }, { transform: 'perspective(1400px) rotateY(0deg)' }], { duration: 500, easing: 'cubic-bezier(.15,.5,.4,1)' });
    dorso.style.transform = 'none';
  }

  function migas() {
    if (reducido) return;
    const r = selloAbajo.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height * .64;
    for (let i = 0; i < 7; i++) {
      const m = document.createElement('i'); m.className = 'miga';
      const t = 2 + Math.random() * 3.4;
      m.style.cssText = `left:${(cx + (Math.random() - .5) * r.width * .5).toFixed(1)}px;top:${cy.toFixed(1)}px;width:${t.toFixed(1)}px;height:${(t * (.7 + Math.random() * .5)).toFixed(1)}px`;
      document.body.appendChild(m);
      const vx = (Math.random() - .5) * 90, vy = -18 - Math.random() * 34, g = 300, giro = vx > 0 ? 1 : -1;
      const kf = [];
      for (let k = 0; k <= 8; k++) {
        const s = k / 8 * .95;
        kf.push({ transform: `translate(${(vx * s).toFixed(1)}px,${(vy * s + .5 * g * s * s).toFixed(1)}px) rotate(${k * 45 * giro}deg)`, opacity: k < 6 ? 1 : 1 - (k - 5) / 3 });
      }
      m.animate(kf, { duration: D(950), easing: 'linear' }).finished.then(() => m.remove(), () => m.remove());
    }
  }

  async function romperSello() {
    await anim(sobre, [{ transform: 'none' }, { transform: 'scale(.986)' }], { duration: 140, easing: 'ease-in' });
    if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) {
      try { navigator.vibrate(12); } catch (_) { /* sin vibración */ }
    }
    selloAbajo.classList.add('roto');
    selloArriba.classList.add('roto');
    anim(sobre, [{ transform: 'scale(.986)' }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.9,.3,1.35)' });
    anim(selloAbajo, [{ transform: 'none' }, { transform: 'translateY(1.6px) rotate(1.3deg)' }], { duration: 180, easing: 'cubic-bezier(.2,.9,.3,1)' });
    await anim(selloArriba, [{ transform: 'none' }, { transform: 'translateY(-1.5px) rotate(-1deg)' }], { duration: 180, easing: 'cubic-bezier(.2,.9,.3,1)' });
    migas();
    await esperar(170);
  }

  async function abrirSolapa() {
    await anim(solapa, [{ transform: 'perspective(1100px) rotateX(0deg)' }, { transform: 'perspective(1100px) rotateX(90deg)' }], { duration: 400, easing: 'cubic-bezier(.42,0,.85,.55)' });
    solapa.classList.add('abierta');                 // de canto: se ve el forro y pasa detrás de la carta
    await anim(solapa, [{ transform: 'perspective(1100px) rotateX(90deg)' }, { transform: 'perspective(1100px) rotateX(180deg)' }], { duration: 500, easing: 'cubic-bezier(.12,.5,.35,1)' });
  }

  const alturaSobre = () => sobre.getBoundingClientRect().height;
  const subida = () => `translateY(${-(alturaSobre() * .62).toFixed(1)}px)`;
  async function sacarCarta() {
    await anim(cartaChica, [{ transform: 'translateY(0)' }, { transform: subida() }], { duration: 800, easing: 'cubic-bezier(.25,.75,.25,1)' });
  }
  function rectCartaVisible() {               // la parte de la carta que asoma sobre el bolsillo
    const r = cartaChica.getBoundingClientRect(), s = sobre.getBoundingClientRect();
    const abajo = Math.max(r.top + 24, Math.min(r.bottom, s.top + s.height * .46));
    return { left: r.left, top: r.top, width: r.width, height: abajo - r.top };
  }

  async function aLectura() {
    lectura.scrollTop = 0;
    hoja.style.transform = '';
    texto.style.opacity = '0';
    acciones.classList.remove('visible');
    if (btnResponder) btnResponder.hidden = !puedeEscribir() || !actual || enviadas.has(actual.id) || esMia(actual);   // no se responde la carta propia
    pie.classList.remove('visible');
    lectura.classList.add('visible');
    lectura.setAttribute('aria-hidden', 'false');
    const fin = hoja.getBoundingClientRect(), ini = rectCartaVisible();
    const de = `translate(${f2(ini.left - fin.left)}px, ${f2(ini.top - fin.top)}px) scale(${(ini.width / fin.width).toFixed(4)}, ${(ini.height / fin.height).toFixed(4)})`;
    cartaChica.style.visibility = 'hidden';
    hoja.style.transform = de;
    anim(veloLectura, [{ opacity: 0 }, { opacity: 1 }], { duration: 1000 });
    anim(escena, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(36px) scale(.96)' }], { duration: 820, easing: 'cubic-bezier(.4,0,.2,1)' });
    await anim(hoja, [{ transform: de }, { transform: 'none' }], { duration: 1000, easing: 'cubic-bezier(.22,.8,.18,1)' });
    hoja.style.transform = '';
    escena.style.visibility = 'hidden';
    rapidez = 1;
    estado = 'leyendo';
    revelarTexto();
    acciones.classList.add('visible');
  }

  function revelarTexto() {
    if (observador) observador.disconnect();
    const bs = [...texto.querySelectorAll('.b')];
    bs.forEach(b => b.classList.add('oculto'));
    texto.style.opacity = '1';
    let libre = performance.now() + D(150);
    const mostrar = el => {
      const ahora = performance.now(), inicio = Math.max(ahora, libre);
      libre = inicio + D(el.classList.contains('fecha') ? 120 : 200);
      const retraso = inicio - ahora;
      el.classList.remove('oculto');
      if (el.classList.contains('saludo')) {         // el saludo se escribe de izquierda a derecha
        el.animate([{ clipPath: 'inset(-30% 100% -30% -8%)' }, { clipPath: 'inset(-30% -8% -30% -8%)' }],
          { duration: D(1300), delay: retraso, easing: 'cubic-bezier(.45,.05,.3,1)', fill: 'backwards' });
      } else {
        el.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
          { duration: D(1000), delay: retraso, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
      }
      if (el.classList.contains('firma')) {
        const nombre = el.querySelector('.nombre'), p = el.querySelector('.rubrica path');
        nombre.animate([{ clipPath: 'inset(-35% 100% -35% -10%)' }, { clipPath: 'inset(-35% -10% -35% -10%)' }],
          { duration: D(1150), delay: retraso + D(500), easing: 'cubic-bezier(.45,.05,.3,1)', fill: 'backwards' });
        if (p && p.getTotalLength) {
          const L = p.getTotalLength();
          p.style.strokeDasharray = String(L);
          p.animate([{ strokeDashoffset: L }, { strokeDashoffset: 0 }],
            { duration: D(1000), delay: retraso + D(1350), easing: 'cubic-bezier(.5,0,.3,1)', fill: 'backwards' });
        }
      }
    };
    if (!('IntersectionObserver' in window)) { bs.forEach(mostrar); return; }
    observador = new IntersectionObserver(entradas => {
      entradas.filter(e => e.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        .forEach(e => { observador.unobserve(e.target); mostrar(e.target); });
    }, { root: lectura, threshold: .12 });
    bs.forEach(b => observador.observe(b));
  }

  async function abrir() {
    estado = 'abriendo';
    if (actual) marcarLeida(actual.id);
    ocultarPista();
    anim(encabezado, [{ opacity: 1 }, { opacity: 0 }], { duration: 500 });
    await detenerFlote();
    await voltear();
    await esperar(320);
    await romperSello();
    await abrirSolapa();
    fugaz();
    await sacarCarta();
    await esperar(120);
    await aLectura();
  }

  async function releer() {
    estado = 'abriendo';
    ocultarPista();
    await detenerFlote();
    await sacarCarta();
    await aLectura();
  }

  async function guardar() {
    if (estado !== 'leyendo') return;
    estado = 'guardando';
    acciones.classList.remove('visible');
    await anim(texto, [{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-in' });
    escena.style.visibility = '';
    escena.style.transform = 'none';
    const fin = rectCartaVisible(), ini = hoja.getBoundingClientRect();
    const a = `translate(${f2(fin.left - ini.left)}px, ${f2(fin.top - ini.top)}px) scale(${(fin.width / ini.width).toFixed(4)}, ${(fin.height / ini.height).toFixed(4)})`;
    anim(escena, [{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: 'ease-out' });
    anim(veloLectura, [{ opacity: 1 }, { opacity: 0 }], { duration: 820 });
    await anim(hoja, [{ transform: 'none' }, { transform: a }], { duration: 820, easing: 'cubic-bezier(.5,0,.25,1)' });
    cartaChica.style.visibility = '';
    lectura.classList.remove('visible');
    lectura.setAttribute('aria-hidden', 'true');
    hoja.style.transform = '';
    await anim(cartaChica, [{ transform: subida() }, { transform: 'translateY(0)' }], { duration: 720, easing: 'cubic-bezier(.4,0,.2,1)' });
    estado = 'guardada';
    mostrarPista('Toca el sobre para volver a leerla');
    pie.classList.add('visible');
    flotar();
  }

  async function sacudir() {
    if (sobre.dataset.sacudiendo) return;
    sobre.dataset.sacudiendo = '1';
    mostrarPista('Solo se abre con el enlace que le llegó a su dueña');
    await anim(sobre, [
      { transform: 'none' }, { transform: 'translateX(-7px) rotate(-1deg)' }, { transform: 'translateX(6px) rotate(.8deg)' },
      { transform: 'translateX(-4px)' }, { transform: 'translateX(2px)' }, { transform: 'none' }
    ], { duration: 560, easing: 'ease-in-out' });
    delete sobre.dataset.sacudiendo;
  }

  function apurar() {                          // un toque durante la apertura la acelera
    if (rapidez !== 1) return;
    rapidez = 3;
    enCurso.forEach(a => { try { a.updatePlaybackRate(3); } catch (_) { /* terminada */ } });
  }

  function alTocarSobre() {
    if (estado === 'cerrado') abrir();
    else if (estado === 'guardada') releer();
    else if (estado === 'bloqueado') sacudir();
  }

  /* ---------- escribir: una hoja en blanco que se sella y queda en el buzón ----------
     Desde una carta abierta es una respuesta; desde la mesa, una carta nueva para el otro. */
  const fechaLarga = d => d.toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });
  const dos = n => String(n).padStart(2, '0');
  function crecer() { cuerpoNuevo.style.height = 'auto'; cuerpoNuevo.style.height = cuerpoNuevo.scrollHeight + 'px'; }
  function guardarBorrador() {
    almacen.escribir('borrador', JSON.stringify({ cuerpo: cuerpoNuevo.value, firma: firmaNueva.value, titulo: tituloNuevo ? tituloNuevo.value : '' }));
  }
  let tBorrador;
  const guardarBorradorPronto = () => { clearTimeout(tBorrador); tBorrador = setTimeout(guardarBorrador, 400); };

  function pintarPara() {                      // a quién va: fijo si es respuesta; a elegir si es nueva
    if (!paraNuevo) return;
    if (modo === 'respuesta') {
      paraNuevo.innerHTML = `<span class="rotulo">Para</span><span class="nombre">${escapar(nombreDe(ladoDe(actual || {})))}</span>`;
      return;
    }
    paraNuevo.innerHTML = '<span class="rotulo">Para</span>' + ['ella', 'el'].map(l => {
      const si = l === paraElegido;
      return `<button type="button" class="chip${si ? ' elegido' : ''}" data-para="${l}" aria-pressed="${si}">${escapar(nombreDe(l))}</button>`;
    }).join('');
  }

  function abrirEscribir(nueva) {
    if (!puedeEscribir() || estado === 'escribiendo' || estado === 'enviando' || estado === 'abriendo') return;
    if (!nueva && (estado !== 'leyendo' || !actual)) return;
    modo = nueva ? 'nueva' : 'respuesta';
    antesDeEscribir = estado;
    estado = 'escribiendo';
    if (nueva) paraElegido = LADOS.includes(yo) ? otroLado(yo) : '';
    pintarPara();
    let b = {};
    try { b = JSON.parse(almacen.leer('borrador') || '{}') || {}; } catch (_) { b = {}; }
    cuerpoNuevo.value = b.cuerpo || '';
    firmaNueva.value = b.firma || '';
    if (tituloNuevo) {
      tituloNuevo.value = b.titulo || '';
      tituloNuevo.placeholder = !nueva && actual.titulo ? `Respuesta a «${actual.titulo}»` : 'Un título, si quieres';
    }
    fechaNueva.textContent = fechaLarga(new Date());
    avisoEscribir.textContent = '';
    btnEnviar.disabled = false; btnEnviar.textContent = 'Enviar';
    escribir.scrollTop = 0;
    escribir.classList.add('visible');
    escribir.setAttribute('aria-hidden', 'false');
    crecer();
    anim(hojaNueva, [{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }], { duration: 800, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }
  function cerrarEscribir() {
    if (estado !== 'escribiendo') return;
    guardarBorrador();
    escribir.classList.remove('visible');
    escribir.setAttribute('aria-hidden', 'true');
    estado = antesDeEscribir;
  }
  async function enviar() {
    if (estado !== 'escribiendo') return;
    const cuerpo = cuerpoNuevo.value.replace(/\s+$/, '');
    if (modo === 'nueva' && !LADOS.includes(paraElegido)) { avisoEscribir.textContent = 'Elige para quién es la carta.'; return; }
    if (!cuerpo.trim()) { avisoEscribir.textContent = 'Primero escribe tu carta.'; cuerpoNuevo.focus(); return; }
    estado = 'enviando';
    guardarBorrador();
    btnEnviar.disabled = true; btnEnviar.textContent = 'Sellando…';
    avisoEscribir.textContent = '';
    const ahora = new Date(), de = actual || {}, firma = firmaNueva.value.trim();
    const titulo = tituloNuevo ? tituloNuevo.value.trim() : '';
    const fecha = `${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())}`;
    // una respuesta va a quien escribió la carta que se está leyendo; una nueva, a quien se eligió
    const paraLado = modo === 'respuesta' ? ladoDe(de) : paraElegido, deLado = otroLado(paraLado);
    const para = nombreDe(paraLado), remite = nombreDe(deLado);
    const carta = {
      titulo: titulo || (modo === 'respuesta' && de.titulo ? `Respuesta a «${de.titulo}»` : 'Una carta para ti'),
      para: paraLado === 'ella' ? (paraElla || para) : para,   // en el sobre, la misma dirección de las cartas de él
      remite,
      lado: deLado,
      sello: `${inicial(remite)}·${inicial(para)}`,
      fecha, momento: `${fecha}T${dos(ahora.getHours())}:${dos(ahora.getMinutes())}`,
      fechaTexto: fechaLarga(ahora),
      cuerpo: firma ? `${cuerpo}\n\n${firma}` : cuerpo,
      enRespuestaA: modo === 'respuesta' ? (de.id || '') : ''
    };
    try {
      const paquete = await sellarPaquete(llaveActual, carta);
      const numero = await echarAlBuzon(paquete);
      Object.assign(carta, { id: 'buzon-' + numero, numero });
      misCartas.push({ numero, paquete, t: Date.now() });
      almacen.escribir('misCartas', JSON.stringify(misCartas.slice(-30)));
    } catch (_) {
      estado = 'escribiendo';
      btnEnviar.disabled = false; btnEnviar.textContent = 'Enviar';
      avisoEscribir.textContent = buzonCerrado
        ? `El buzón está cerrado por ahora: ${nombreEl} tiene que renovarlo. Tu carta quedó guardada aquí.`
        : 'No se pudo enviar. Tu carta quedó guardada aquí: revisa la conexión y vuelve a intentarlo.';
      return;
    }
    fijarYo(deLado);
    marcarEnviada(carta.id);
    almacen.borrar('borrador');
    cartas = ordenar([...cartas, carta]);
    await anim(hojaNueva, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-46px) scale(.88)' }], { duration: 700, easing: 'cubic-bezier(.5,0,.25,1)' });
    cerrarArchivo();
    escribir.classList.remove('visible');
    escribir.setAttribute('aria-hidden', 'true');
    hojaNueva.style.opacity = ''; hojaNueva.style.transform = '';
    lectura.classList.remove('visible');
    lectura.setAttribute('aria-hidden', 'true');
    veloLectura.style.opacity = '0';
    actual = carta;
    reiniciarSobre();
    prepararSobre(carta);
    armarTexto(carta);
    estado = 'cerrado';
    encabezado.textContent = 'Tu carta quedó en el buzón';
    entrar('Le llegará la próxima vez que abra el enlace');
  }

  /* ---------- nuestra mesa: las cartas de cada uno en su lado, la más nueva arriba ---------- */
  const hash = s => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  function htmlCartaMesa(c) {
    const leida = esLeida(c), r = azar(hash(c.id) % 2147483646 + 1);
    const giro = ((r() - .5) * 5.2).toFixed(2), corre = ((r() - .5) * 12).toFixed(1);
    const l = ladoDe(c), sello = c.sello || `${inicial(nombreDe(l))}·${inicial(nombreDe(otroLado(l)))}`;
    const etiqueta = `${c.titulo || 'Una carta'}, ${c.fechaTexto || ''}${leida ? '' : ', sin abrir'}`;
    return `<li><button type="button" class="carta-mesa ${leida ? 'abierta' : 'cerrada'}" data-i="${cartas.indexOf(c)}" style="--giro:${giro}deg;--corre:${corre}px" aria-label="${escapar(etiqueta)}">
        <span class="sm-marco" aria-hidden="true"><span class="sm">
          <span class="sm-solapa"><i></i></span>
          <span class="sm-forro"></span>
          <span class="sm-hoja"></span>
          <span class="sm-cuerpo"><i class="sm-lados"></i><i class="sm-fondo"><b></b></i></span>
          <span class="sm-sello">${svgSello(sello)}</span>
        </span></span>
        <span class="pie-carta" aria-hidden="true"><em>${escapar(c.fechaTexto || '')}</em><strong>${escapar(c.titulo || 'Una carta')}</strong>${leida ? '' : '<span class="nueva">sin abrir</span>'}</span>
      </button></li>`;
  }
  function htmlLado(lado) {
    const suyas = cartas.filter(c => ladoDe(c) === lado), n = suyas.length;
    const quien = nombreDe(lado), otro = nombreDe(otroLado(lado));
    const cuantas = n ? `${n === 1 ? 'una carta' : n + ' cartas'} para ${otro}` : 'todavía ninguna';
    const vacia = lado === yo ? 'Aquí quedarán tus cartas' : `Aquí quedarán las cartas de ${quien}`;
    return `<section class="lado"><h3><span class="quien">${escapar(quien)}</span><span class="cuantas">${escapar(cuantas)}</span></h3>` +
      (n ? `<ol class="pila">${suyas.map(htmlCartaMesa).join('')}</ol>` : `<p class="vacia">${escapar(vacia)}</p>`) + '</section>';
  }
  function avisoDelBuzon() {
    if (!buzon) return '';
    if (buzonCerrado) return `El buzón está cerrado por ahora: ${nombreEl} tiene que renovarlo.`;
    const vence = /^\d{4}-\d{2}-\d{2}$/.test(buzon.vence || '') ? new Date(buzon.vence + 'T12:00:00') : null;
    if (vence && (vence - Date.now()) / 864e5 <= 30) return `El buzón vence el ${fechaLarga(vence)}: ${nombreEl} tiene que renovarlo.`;
    return '';
  }
  function armarMesa() {
    lista.innerHTML = htmlLado('el') + htmlLado('ella');
    const n = cartas.filter(c => !esLeida(c)).length;
    if (nuevasMesa) nuevasMesa.textContent = n > 1 ? `Tienes ${n} cartas sin abrir` : (n ? 'Tienes una carta sin abrir' : '');
    if (avisoMesa) avisoMesa.textContent = avisoDelBuzon();
    if (btnEscribirNueva) btnEscribirNueva.hidden = !puedeEscribir();
  }
  // Desde un botón la mesa crece desde ese botón y se puede volver; al llegar por el enlace, la mesa es el comienzo.
  function abrirArchivo(e) {
    if (archivo.classList.contains('visible')) return;
    const boton = e && e.currentTarget && e.currentTarget.getBoundingClientRect ? e.currentTarget : null;
    armarMesa();
    btnVolver.hidden = !boton;
    const o = boton ? boton.getBoundingClientRect() : null;
    archivo.style.transformOrigin = o && o.width ? `${(o.left + o.width / 2).toFixed(0)}px ${(o.top + o.height / 2).toFixed(0)}px` : '50% 62%';
    archivo.scrollTop = 0;
    archivo.classList.add('visible');
    archivo.setAttribute('aria-hidden', 'false');
    document.documentElement.classList.add('en-mesa');          // el sobre y la carta se apagan; el cielo queda
    if (reducido) return;
    archivo.animate([{ transform: 'scale(.93)' }, { transform: 'none' }], { duration: 850, easing: 'cubic-bezier(.2,.7,.2,1)' });
    lista.querySelectorAll('.lado').forEach((lado, col) => {          // las cartas bajan a la mesa una tras otra
      lado.querySelectorAll('h3, .carta-mesa, .vacia').forEach((el, k) => {
        el.animate([{ opacity: 0, transform: 'translateY(-14px) scale(1.03)' }, { opacity: 1, transform: 'none' }],
          { duration: 760, delay: 140 + k * 85 + col * 45, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
      });
    });
  }
  function cerrarArchivo() {
    if (!archivo.classList.contains('visible')) return;
    archivo.classList.remove('visible');
    archivo.setAttribute('aria-hidden', 'true');
    document.documentElement.classList.remove('en-mesa');
    if (reducido) return;
    const a = archivo.animate([{ transform: 'none' }, { transform: 'scale(.95)' }], { duration: 600, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
    a.finished.then(() => a.cancel(), () => {});
  }
  async function elegir(i, boton) {
    const c = cartas[i];
    if (!c || estado === 'abriendo' || estado === 'guardando') return;
    if (boton && !reducido) {                  // la carta elegida se levanta de la mesa
      const sm = boton.querySelector('.sm-marco');
      if (sm) await sm.animate([{ transform: 'none' }, { transform: 'translateY(-10px) scale(1.06)' }], { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'forwards' }).finished.catch(() => {});
    }
    cerrarArchivo();
    if (estado === 'leyendo') await guardar();
    actual = c;
    reiniciarSobre();
    prepararSobre(c);
    armarTexto(c);
    estado = 'cerrado';
    encabezado.textContent = c.titulo || 'Una carta para ti';
    pie.classList.add('visible');
    anim(encabezado, [{ opacity: 0 }, { opacity: 1 }], { duration: 700 });
    anim(sobre, [{ opacity: 0, transform: 'translateY(-22px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 950, easing: 'cubic-bezier(.2,.7,.2,1)' });
    flotar();
    mostrarPista('Toca el sobre para abrirla');
  }

  /* ---------- arranque ---------- */
  function bloquear() {
    estado = 'bloqueado';
    frente.classList.add('ajena');
    const hoy = new Date();
    prepararSobre({ fecha: `${hoy.getFullYear()}-${hoy.getMonth() + 1}-${hoy.getDate()}` });
    encabezado.textContent = 'Una carta sellada';
    entrar();
  }

  // GitHub guarda los archivos 10 minutos en caché: se pide cartas.js de nuevo para que una carta
  // recién enviada aparezca al tiro. En el PC (file://) no se puede pedir; vale la que cargó la página.
  async function traerPaquete() {
    if (/^https?:$/.test(location.protocol)) {
      try {
        const r = await fetch('cartas.js', { cache: 'no-cache' });
        if (r.ok) {
          const m = (await r.text()).match(/CARTAS_SELLADAS\s*=\s*(\{[\s\S]*?\})\s*;/);
          if (m) return JSON.parse(m[1]);
        }
      } catch (_) { /* sin conexión: queda la que ya estaba */ }
    }
    return window.CARTAS_SELLADAS;
  }

  async function portada(fuentes) {           // imagen fija para la vista previa del enlace
    document.documentElement.classList.add('portada');
    prepararSobre({ fecha: '' });
    frente.style.visibility = 'hidden';
    dorso.style.visibility = 'visible';
    dorso.style.transform = 'none';
    await fuentes;
    sobre.style.opacity = '1';
    document.documentElement.dataset.listo = '1';
  }

  async function iniciar() {
    pintarCielo();
    sembrarBrillos();
    let t;
    addEventListener('resize', () => { clearTimeout(t); t = setTimeout(pintarCielo, 180); });

    const fuentes = (document.fonts && document.fonts.load)
      ? Promise.race([
          Promise.all(['1em "Pinyon Script"', 'italic 500 1em "Cormorant Garamond"', 'italic 400 1em "Cormorant Garamond"', '500 1em "Cormorant Garamond"']
            .map(f => document.fonts.load(f).catch(() => null))),
          new Promise(r => setTimeout(r, 2600))
        ])
      : Promise.resolve();
    if (qs.has('portada')) return portada(fuentes);

    const paquete = await traerPaquete();
    let deEnlace = '';
    try { deEnlace = decodeURIComponent((location.hash || '').replace(/^#(k=)?/, '')); } catch (_) { /* enlace roto */ }
    const candidatas = [...new Set([deEnlace, almacen.leer('llave')])].filter(k => k && /^[A-Za-z0-9_-]{16,}$/.test(k));
    let datos = null, llave = null;
    if (paquete && window.crypto && crypto.subtle) {
      for (const k of candidatas) {
        try { datos = await abrirPaquete(k, paquete); llave = k; break; } catch (_) { /* otra llave */ }
      }
    }
    if (location.hash) { try { history.replaceState(null, '', location.pathname + location.search); } catch (_) { /* file:// */ } }
    let delBuzon = Promise.resolve(null);                      // null = no se pudo leer
    if (datos && datos.buzon && datos.buzon.repo && datos.buzon.token) {
      buzon = datos.buzon;                                   // se lee mientras cargan las letras; si tarda, se sigue sin él
      delBuzon = Promise.race([leerBuzon(llave), new Promise(r => setTimeout(() => r(null), 7000))]).catch(() => null);
    }
    await fuentes;

    if (!datos || !Array.isArray(datos.cartas) || !datos.cartas.length) return bloquear();
    almacen.escribir('llave', llave);
    llaveActual = llave;
    // los nombres de la mesa (Fer y el de ella) vienen sellados; los paquetes antiguos no los traían
    const nombres = datos.nombres || {};
    const deEl = datos.cartas.find(c => c.para) || datos.cartas[0];   // las del paquete las escribe él
    paraElla = String(deEl.para || '').trim();
    nombreEl = String(nombres.el || '').trim() || primera(deEl.remite) || 'Fer';
    nombreElla = String(nombres.ella || '').trim() || primera(paraElla);
    if (yo && !LADOS.includes(yo)) fijarYo(mismo(primera(yo), nombreEl) ? 'el' : 'ella');   // antes se guardaba el nombre
    const leidasDelBuzon = await delBuzon;
    cartas = ordenar([...datos.cartas, ...(leidasDelBuzon || []), ...(await cartasPropias(llave, leidasDelBuzon))]);
    if (!yo) { const propia = cartas.find(c => enviadas.has(c.id)); if (propia) fijarYo(ladoDe(propia)); }
    const sinAbrir = cartas.filter(c => !esLeida(c));
    actual = sinAbrir[0] || cartas.find(c => !enviadas.has(c.id) && !esMia(c)) || cartas[0];
    prepararSobre(actual);
    armarTexto(actual);
    btnArchivo.hidden = false;
    btnArchivo.textContent = 'Nuestra mesa';
    encabezado.textContent = actual.titulo || 'Una carta para ti';
    estado = 'cerrado';
    if (qs.get('estado') === 'lectura') { entrar(); rapidez = 40; setTimeout(abrir, 60); return; }   // solo para revisar
    abrirArchivo();                              // el enlace abre en la mesa: las nuevas esperan con su lacre
  }

  sobre.addEventListener('click', alTocarSobre);
  sobre.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alTocarSobre(); } });
  document.addEventListener('pointerdown', e => { if (estado === 'abriendo' && e.isPrimary) apurar(); }, true);
  btnGuardar.addEventListener('click', guardar);
  btnArchivo.addEventListener('click', abrirArchivo);
  if (btnMesa) btnMesa.addEventListener('click', abrirArchivo);
  btnVolver.addEventListener('click', cerrarArchivo);
  lista.addEventListener('click', e => { const b = e.target.closest('.carta-mesa'); if (b) elegir(Number(b.dataset.i), b); });
  if (btnResponder && escribir) {              // con un index.html viejo en caché, la página sigue funcionando sin escribir
    btnResponder.addEventListener('click', () => abrirEscribir(false));
    if (btnEscribirNueva) btnEscribirNueva.addEventListener('click', () => abrirEscribir(true));
    if (paraNuevo) paraNuevo.addEventListener('click', e => {
      const b = e.target.closest('.chip');
      if (!b) return;
      paraElegido = b.dataset.para;
      pintarPara();
      avisoEscribir.textContent = '';
    });
    if (tituloNuevo) tituloNuevo.addEventListener('input', guardarBorradorPronto);
    btnEnviar.addEventListener('click', enviar);
    btnCancelar.addEventListener('click', cerrarEscribir);
    cuerpoNuevo.addEventListener('input', () => { crecer(); guardarBorradorPronto(); });
    firmaNueva.addEventListener('input', guardarBorradorPronto);
  }
  addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (estado === 'escribiendo') cerrarEscribir();
    else if (archivo.classList.contains('visible')) { if (!btnVolver.hidden) cerrarArchivo(); }
    else if (estado === 'leyendo') guardar();
  });

  window.__costumbre = { get estado() { return estado; }, get yo() { return yo; }, abrir: alTocarSobre, guardar, apurar, mesa: abrirArchivo };
  iniciar();
})();
