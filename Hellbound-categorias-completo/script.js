/* HellBound Reborn · lógica del sitio (sin dependencias) */
'use strict';
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const K_PROG = 'hbr_progress', K_FS = 'hbr_fontsize';
  const FONT_STEPS = [1, 1.1, 1.2, 1.35, 1.5, 1.7];
  const S = { content: {}, chapters: [], characters: [], errors: {} };
  let current = null, moved = false, token = 0, lastW = innerWidth;

  /* ---------- Utilidades ---------- */
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } }
  };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  async function load(url, asText) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(url + ' (' + r.status + ')');
    return asText ? r.text() : r.json();
  }
  function h(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null && text !== '') e.textContent = text;
    return e;
  }
  const SIL = '<svg viewBox="0 0 100 130" role="img" aria-label="Ilustración pendiente"><path d="M32 22C20 16 18 8 24 2C34 8 40 14 42 22M68 22C80 16 82 8 76 2C66 8 60 14 58 22" fill="none" stroke="#7a0c12" stroke-width="4"/><path d="M50 18c-14 0-22 10-22 24 0 10 4 18 10 22-18 6-28 22-28 66h80c0-44-10-60-28-66 6-4 10-12 10-22 0-14-8-24-22-24z" fill="#1a0b0b" stroke="#5a0a0f" stroke-width="3"/></svg>';
  function ph(cls) { const d = h('div', 'ph ' + (cls || '')); d.innerHTML = SIL; return d; }
  function pic(src, alt, cls) {
    if (!src) return ph(cls);
    const i = new Image();
    i.alt = alt || ''; i.loading = 'lazy'; i.className = cls || '';
    i.onerror = () => i.replaceWith(ph(cls));
    i.src = src;
    return i;
  }

  /* ---------- Markdown seguro ----------
     Todo el texto se escapa primero; solo se generan etiquetas propias.
     Soporta: # títulos, **negrita**, *cursiva*, ---, ![alt](ruta), {{ONOMATOPEYA}},
     saltos de línea y líneas de diálogo que empiezan con — */
  function mdInline(t) {
    t = esc(t);
    t = t.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, a, s) =>
      /^(https?:\/\/|[^:]*$)/.test(s) ? '<img src="' + s + '" alt="' + a + '" loading="lazy">' : '');
    return t.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/\{\{(.+?)\}\}/g, '<span class="sfx">$1</span>');
  }
  function md(src) {
    const out = []; let buf = [];
    const flush = () => {
      if (!buf.length) return;
      const dlg = /^\s*[—–]/.test(buf[0]);
      out.push('<p' + (dlg ? ' class="dialogue"' : '') + '>' + buf.map(mdInline).join('<br>') + '</p>');
      buf = [];
    };
    for (const raw of src.replace(/^\uFEFF/, '').split(/\r?\n/)) {
      const l = raw.trimEnd(); let m;
      if (!l.trim()) flush();
      else if (/^\s*([-*_])\1{2,}\s*$/.test(l)) { flush(); out.push('<div class="scene" role="separator"></div>'); }
      else if ((m = l.match(/^(#{1,3})\s+(.+)$/))) { flush(); const n = m[1].length + 1; out.push('<h' + n + '>' + mdInline(m[2]) + '</h' + n + '>'); }
      else buf.push(l);
    }
    flush();
    return out.join('\n');
  }

  /* ---------- Inicio ---------- */
  function updateContinue() {
    const b = $('#btn-continue'), p = store.get(K_PROG);
    const saved = p && S.chapters.find(c => c.id === p.id);
    if (saved) { b.textContent = 'Continuar leyendo'; b.href = '#/leer/' + encodeURIComponent(saved.id); }
    else { b.textContent = 'Comenzar a leer'; b.href = S.chapters.length ? '#/leer/' + encodeURIComponent(S.chapters[0].id) : '#/capitulos'; }
  }

  /* ---------- Catálogo de capítulos ---------- */
  function renderCatalog() {
    const box = $('#chapter-list'); box.replaceChildren();
    if (S.errors.chapters) return box.append(h('p', 'notice', 'No se pudo cargar el índice de capítulos: ' + S.errors.chapters));
    if (!S.chapters.length) return box.append(h('p', 'notice', 'Todavía no hay capítulos publicados.'));
    const ol = h('ol', 'chapters');
    S.chapters.forEach(c => {
      const li = h('li', 'chapter'), body = h('div', 'chapter-body');
      body.append(h('span', 'num', c.number), h('h3', '', c.title));
      if (c.description) body.append(h('p', '', c.description));
      const a = h('a', 'btn small', 'Leer'); a.href = '#/leer/' + encodeURIComponent(c.id);
      body.append(a);
      li.append(pic(c.cover, 'Portada: ' + (c.title || ''), 'cover'), body);
      ol.append(li);
    });
    box.append(ol);
  }

  /* ---------- Lector ---------- */
  const maxScroll = () => Math.max(0, document.documentElement.scrollHeight - innerHeight);
  const savedPct = () => { const p = store.get(K_PROG); return p && p.id === current ? p.pct : 0; };
  function restore() { scrollTo(0, savedPct() * maxScroll()); }
  function setFS(i, keep) {
    i = Math.min(FONT_STEPS.length - 1, Math.max(0, i));
    const pct = keep ? savedPct() : 0;
    document.documentElement.style.setProperty('--fs', FONT_STEPS[i] + 'rem');
    store.set(K_FS, i);
    if (keep && current) scrollTo(0, pct * maxScroll());
  }
  const fsIndex = () => { const i = store.get(K_FS); return typeof i === 'number' ? i : 2; };

  function setNav(i) {
    const prev = S.chapters[i - 1], next = S.chapters[i + 1];
    [['.prev', prev], ['.next', next]].forEach(([sel, c]) => $$(sel).forEach(a => {
      a.hidden = !c;
      if (c) { a.href = '#/leer/' + encodeURIComponent(c.id); a.dataset.goto = c.id; }
    }));
  }
  async function openChapter(id) {
    const tok = ++token, art = $('#chapter');
    current = null; moved = false; $$('.prev,.next').forEach(a => a.hidden = true);
    const i = S.chapters.findIndex(c => c.id === id);
    if (i < 0) { art.replaceChildren(h('p', 'notice', 'Capítulo no encontrado.')); return; }
    const c = S.chapters[i];
    document.title = 'Capítulo ' + c.number + ' · HellBound Reborn';
    art.replaceChildren(h('p', 'notice', 'Cargando capítulo…'));
    setNav(i);
    let text;
    try { text = await load('chapters/' + c.file, true); }
    catch (e) { return tok === token && art.replaceChildren(h('p', 'notice', 'No se pudo cargar el capítulo: ' + e.message)); }
    if (tok !== token) return;
    const head = h('header'), t = h('h1'); t.id = 'chapter-title'; t.tabIndex = -1; t.textContent = c.title || '';
    head.append(h('span', 'num', 'Capítulo ' + c.number), t);
    const body = h('div', 'prose'); body.innerHTML = md(text);
    $$('img', body).forEach(im => { im.onerror = () => im.replaceWith(h('p', 'notice', '[Imagen no disponible]')); im.onload = () => { if (!moved) restore(); }; });
    art.replaceChildren(head, body);
    setFS(fsIndex(), false);
    const p = store.get(K_PROG);
    current = id;
    if (!p || p.id !== id) store.set(K_PROG, { id, pct: 0, y: 0 });
    restore();
    onScroll();
  }
  function onScroll() {
    if (!current) return;
    const m = maxScroll(), pct = m ? Math.min(1, scrollY / m) : 1;
    $('#progress span').style.width = (pct * 100) + '%';
    store.set(K_PROG, { id: current, pct, y: Math.round(scrollY) });
  }
  let tick = false;
  addEventListener('scroll', () => { if (!current || tick) return; tick = true; requestAnimationFrame(() => { tick = false; onScroll(); }); }, { passive: true });
  ['wheel', 'touchstart', 'keydown'].forEach(ev => addEventListener(ev, () => { moved = true; }, { passive: true }));
  let rt; addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => { if (current && innerWidth !== lastW) restore(); lastW = innerWidth; }, 200);
  });
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-goto]');   // anterior/siguiente empiezan desde arriba
    if (a) store.set(K_PROG, { id: a.dataset.goto, pct: 0, y: 0 });
  });
  $('#fs-up').onclick = () => setFS(fsIndex() + 1, true);
  $('#fs-down').onclick = () => setFS(fsIndex() - 1, true);

  /* ---------- Personajes ---------- */
  const filter = { q: '', cat: '' };
  const rings = ['Orgullo', 'Ira', 'Envidia', 'Avaricia', 'Pereza', 'Lujuria', 'Gula'];
  // Imágenes oficiales proporcionadas por el autor, sin reinterpretarlas.
const symbolFiles = Object.fromEntries(rings.map(r => [r, 'Hellbound-categorias-completo/assets/symbols/' + norm(r) + '.png']));
  function characterRing(c) {
    const value = norm(c.ring).trim();
    return rings.find(r => [norm(r), 'anillo de ' + norm(r), 'anillo del ' + norm(r), 'anillo de la ' + norm(r)].includes(value)) || 'Otros';
  }
  function renderFilters() {
    const box = $('#cats'); box.replaceChildren();
    box.style.cssText = 'width:100%;min-width:0;display:grid;max-width:44rem;margin:0 auto;grid-template-columns:repeat(3,minmax(0,1fr));gap:1rem .65rem;align-items:end';
    ['', ...rings, 'Otros'].forEach(cat => {
      const tile = h('div', 'ring-filter');
      tile.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:.4rem;min-width:0';
      const slot = h('div', 'ring-symbol');
      slot.style.cssText = 'width:100%;height:4.5rem;display:grid;place-items:center;pointer-events:none';
      slot.setAttribute('aria-hidden', 'true');
      if (symbolFiles[cat]) {
        const image = new Image();
        image.alt = '';
        image.style.cssText = 'display:block;width:4.5rem;height:4.5rem;max-width:100%;object-fit:contain';
        image.onerror = () => image.remove();
        image.src = symbolFiles[cat];
        slot.append(image);
      }
      const b = h('button', 'btn small', cat || 'Todos'); b.type = 'button';
      b.style.cssText = 'width:100%;padding:.5rem .2rem;min-width:0;font-size:clamp(.95rem,3.6vw,1.15rem)';
      b.setAttribute('aria-pressed', String(filter.cat === cat));
      b.onclick = () => {
        filter.cat = cat;
        $$('button', box).forEach(button => button.setAttribute('aria-pressed', String(button === b)));
        paintRoster();
      };
      tile.append(slot, b); box.append(tile);
    });
  }
  function paintRoster() {
    const box = $('#roster'); box.replaceChildren();
    if (S.errors.characters) return box.append(h('p', 'notice', 'No se pudo cargar los personajes: ' + S.errors.characters));
    const list = S.characters.filter(c => (!filter.cat || characterRing(c) === filter.cat) && norm(c.name).includes(norm(filter.q)));
    if (!list.length) return box.append(h('p', 'notice', 'No hay personajes que coincidan.'));
    const ul = h('ul', 'roster');
    list.forEach(c => {
      const li = h('li'), a = h('a', 'char'); a.href = '#/personaje/' + encodeURIComponent(c.id);
      const art = h('div', 'art'); art.append(pic(c.image, c.name));
      const label = h('strong', '', c.name);
      a.append(art, label);
      if (c.title) a.append(h('span', '', c.title));
      li.append(a); ul.append(li);
    });
    box.append(ul);
  }
  $('#search').addEventListener('input', e => { filter.q = e.target.value; paintRoster(); });

  function renderSheet(id) {
    const box = $('#sheet'); box.replaceChildren();
    const c = S.characters.find(x => x.id === id);
    if (!c) { box.append(h('p', 'notice', 'Personaje no encontrado.')); return; }
    document.title = c.name + ' · HellBound Reborn';
    const art = h('div', 'art'); art.append(pic(c.image, c.name));
    const info = h('div'), name = h('h2', '', c.name); name.id = 'char-name'; name.tabIndex = -1;
    info.append(name);
    const dl = h('dl');
    const add = (k, v) => { if (v && v.length) { dl.append(h('dt', '', k)); const dd = h('dd'); if (Array.isArray(v)) { const ul = h('ul'); v.forEach(x => ul.append(h('li', '', x))); dd.append(ul); } else dd.textContent = v; dl.append(dd); } };
    add('Título', c.title); add('Categoría', characterRing(c));
    add('Afiliación', c.affiliation); add('Descripción', c.description); add('Habilidades', c.abilities);
    info.append(dl);
    if (c.provisional) info.append(h('p', 'notice', 'Ficha provisional: la información oficial aún no está disponible.'));
    const wrap = h('div', 'sheet'); wrap.append(art, info);
    box.append(wrap);
  }

  /* ---------- Rutas por hash (#/, #/capitulos, #/leer/id, #/personajes, #/personaje/id) ---------- */
  function route() {
    const [name, arg] = location.hash.replace(/^#\/?/, '').split('/');
    const id = arg ? decodeURIComponent(arg) : '';
    const views = { '': 'home', capitulos: 'chapters', leer: 'reader', personajes: 'characters', personaje: 'character' };
    const v = views[name] || 'home';
    $$('.view').forEach(s => s.hidden = s.id !== 'view-' + v);
    $('#progress').hidden = v !== 'reader';
    if (v !== 'reader') { token++; current = null; }
    document.title = { home: 'HellBound Reborn', chapters: 'Capítulos · HellBound Reborn', characters: 'Personajes · HellBound Reborn', reader: 'HellBound Reborn', character: 'HellBound Reborn' }[v];
    if (v !== 'reader') scrollTo(0, 0);
    if (v === 'home') updateContinue();
    if (v === 'chapters') renderCatalog();
    if (v === 'reader') openChapter(id);
    if (v === 'character') renderSheet(id);
    if (v === 'characters') { renderFilters(); paintRoster(); }
    const f = $('#view-' + v + ' [tabindex="-1"]'); if (f && v !== 'reader') f.focus({ preventScroll: true });
  }

  /* ---------- Brasas y ceniza (decorativo, respeta prefers-reduced-motion) ---------- */
  function embers() {
    const cv = $('#embers'), ctx = cv.getContext('2d'), mq = matchMedia('(prefers-reduced-motion: reduce)');
    let w, hh, ps = [], raf = 0;
    const COL = ['#ff7a1a', '#b3121c', '#9a8f86'];
    const mk = init => ({ x: Math.random() * w, y: init ? Math.random() * hh : hh + 10, r: Math.random() * 1.8 + .4, v: Math.random() * .5 + .15, s: Math.random() * 6.28, o: Math.random() * .6 + .3, c: COL[Math.floor(Math.random() * 3)] });
    const size = () => { w = cv.width = innerWidth; hh = cv.height = innerHeight; ps = Array.from({ length: innerWidth < 700 ? 22 : 46 }, () => mk(true)); };
    function frame() {
      ctx.clearRect(0, 0, w, hh);
      for (const p of ps) {
        p.y -= p.v; p.s += .01; p.x += Math.sin(p.s) * .4;
        if (p.y < -10) Object.assign(p, mk(false));
        ctx.globalAlpha = p.o * (p.y / hh * .8 + .2); ctx.fillStyle = p.c;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.3); ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    }
    const run = () => { cancelAnimationFrame(raf); ctx.clearRect(0, 0, cv.width, cv.height); if (!mq.matches && !document.hidden) { size(); frame(); } };
    addEventListener('resize', () => { if (!mq.matches) size(); });
    document.addEventListener('visibilitychange', run); mq.addEventListener('change', run);
    run();
  }

  /* ---------- Arranque ---------- */
  async function init() {
    // Logo: si falta assets/logo.png se usa un sustituto provisional
    const logo = $('#logo');
    logo.onerror = () => { logo.onerror = null; logo.src = 'assets/decorations/logo-placeholder.svg'; };
    if (logo.complete && logo.naturalWidth === 0) logo.onerror();
    embers();
    const [c, ch, cr] = await Promise.allSettled([load('data/content.json'), load('data/chapters.json'), load('data/characters.json')]);
    if (c.status === 'fulfilled') {
      S.content = c.value;
      $('#synopsis').textContent = c.value.synopsis || '';
      if (c.value.title) $('#home-title').textContent = c.value.title;
    } else $('#synopsis').textContent = 'No se pudo cargar la sinopsis (' + c.reason.message + ').';
    if (ch.status === 'fulfilled') S.chapters = (ch.value.chapters || []).slice().sort((a, b) => a.number - b.number);
    else S.errors.chapters = ch.reason.message;
    if (cr.status === 'fulfilled') S.characters = cr.value.characters || [];
    else S.errors.characters = cr.reason.message;
    addEventListener('hashchange', route);
    route();
  }
  init();
})();
