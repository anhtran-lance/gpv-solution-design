/* Lớp cộng tác cho tài liệu: sửa trực tiếp, bôi đỏ phần đã sửa, lịch sử, bình luận ngoài lề.
   Không đụng vào app.js. Nạp sau app.js. Cấu hình ở collab-config.js. */
(() => {
  'use strict';
  const CFG = window.CX_CONFIG || {};
  const SEL = 'h1,h2,h3,h4,p,li,dt,dd,td,th,figcaption,small,span.a,span.b,span.ch,summary';
  const SKIP = 'header.top,nav,button,svg,script,style,#hub,#kb,#bars,#rail,#railWrap,#lb,#heroShots,#footPrev,#footNext,.cx-ui,[data-nocx]';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => s.replace(/\s+/g, ' ').trim();
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const fnv = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  const fmt = t => { const d = new Date(t); const p = n => String(n).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())} ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`; };

  /* ---------- Làm sạch HTML (chỉ cho phép định dạng cơ bản) ---------- */
  const OK_TAGS = new Set(['B', 'I', 'EM', 'STRONG', 'U', 'BR', 'SPAN', 'SMALL', 'IMG', 'A']);
  function sanitize(html) {
    const t = document.createElement('template');
    t.innerHTML = html;
    (function walk(node) {
      [...node.childNodes].forEach(ch => {
        if (ch.nodeType === 3) return;
        if (ch.nodeType !== 1) { ch.remove(); return; }
        if (!OK_TAGS.has(ch.tagName)) { walk(ch); ch.replaceWith(...ch.childNodes); return; }
        [...ch.attributes].forEach(a => {
          const n = a.name, v = a.value;
          const keep = (n === 'class' && /^[\w\- ]*$/.test(v)) || (ch.tagName === 'IMG' && ((n === 'src' && /^assets\/[\w\-./]+$/.test(v)) || /^(alt|width|height)$/.test(n))) || (ch.tagName === 'A' && n === 'href' && /^#[\w\-]*$/.test(v));
          if (!keep) ch.removeAttribute(n);
        });
        walk(ch);
      });
    })(t.content);
    return t.innerHTML;
  }
  const normHtml = h => norm(sanitize(h));
  const toText = h => { const t = document.createElement('template'); t.innerHTML = h; return norm(t.content.textContent); };

  /* ---------- Tìm các khối chữ có thể sửa (ổn định theo cấu trúc + nội dung gốc) ---------- */
  function collect(root) {
    const out = [], cnt = {};
    $$(SEL, root).forEach(el => {
      if (el.closest(SKIP)) return;
      if ($(SEL, el)) return;                       // chỉ lấy khối lá
      if (!norm(el.textContent)) return;
      const sec = (el.closest('section[id]') || {}).id || 'x';
      const tag = el.tagName.toLowerCase() + (el.className && /^(a|b|ch)$/.test(el.className) ? '-' + el.className : '');
      const k = sec + '_' + tag; cnt[k] = (cnt[k] || 0) + 1;
      out.push({ el, id: `${sec}_${tag}${cnt[k]}_${fnv(norm(el.textContent))}`, sec });
    });
    return out;
  }

  /* ---------- Kho dữ liệu: Firebase hoặc trình duyệt (chế độ thử) ---------- */
  const emptyData = () => ({ edits: {}, history: {}, comments: {} });
  function localStore(site) {
    const KEY = 'cx-data:' + site;
    const read = () => { try { return Object.assign(emptyData(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return emptyData(); } };
    const write = d => localStorage.setItem(KEY, JSON.stringify(d));
    let cb = () => { };
    addEventListener('storage', e => { if (e.key === KEY) cb(read()); });
    return {
      demo: true,
      subscribe(f) { cb = f; f(read()); },
      set(coll, id, val) { const d = read(); if (val === null) delete d[coll][id]; else d[coll][id] = val; write(d); cb(d); },
    };
  }
  async function firebaseStore(fbCfg, path) {
    const V = '10.12.2';
    const [{ initializeApp }, fs] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`)]);
    const db = fs.getFirestore(initializeApp(fbCfg));
    const data = emptyData(); let cb = () => { }; let ready = 0;
    ['edits', 'history', 'comments'].forEach(c => {
      fs.onSnapshot(fs.collection(db, 'sites', path, c), snap => {
        data[c] = {}; snap.forEach(d => { data[c][d.id] = d.data(); });
        ready |= 1 << ['edits', 'history', 'comments'].indexOf(c);
        if (ready === 7) cb(data);
      }, err => { console.error('Firestore:', err); toast('Không kết nối được dữ liệu dùng chung (' + (err.code || err.message) + ')'); });
    });
    return {
      demo: false,
      subscribe(f) { cb = f; if (ready === 7) f(data); },
      set(coll, id, val) {
        const ref = fs.doc(db, 'sites', path, coll, id);
        return val === null ? fs.deleteDoc(ref) : fs.setDoc(ref, val);
      },
    };
  }
  async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 32); }

  /* ---------- Trạng thái ---------- */
  let store = null, D = emptyData(), mode = 'view', tab = 'cm', composing = null, openReply = null;
  const blocks = {};          // id -> {el, orig, sec}
  const me = { get name() { return localStorage.getItem('cx-name') || ''; }, set name(v) { localStorage.setItem('cx-name', v); } };
  const params = new URLSearchParams(location.search);
  if (params.get('admin') === '1') localStorage.setItem('cx-admin', '1');
  if (params.get('admin') === '0') localStorage.removeItem('cx-admin');
  const isAdmin = () => localStorage.getItem('cx-admin') === '1';
  let editing = null;

  /* ---------- Giao diện ---------- */
  const root = document.createElement('div'); root.className = 'cx-ui';
  const ICON = {
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg>',
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    dl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 21h16"/></svg>',
  };
  root.innerHTML = `
    <div class="cx-margin" id="cxMargin"></div>
    <div class="cx-mode" id="cxMode" hidden></div>
    <div class="cx-bar" role="toolbar" aria-label="Công cụ chỉnh sửa và bình luận">
      <div class="cx-seg" role="group">
        <button type="button" data-m="view" aria-pressed="true">${ICON.eye}<span class="lbl">Xem</span></button>
        <button type="button" data-m="edit" aria-pressed="false">${ICON.pen}<span class="lbl">Sửa</span></button>
        <button type="button" data-m="comment" aria-pressed="false">${ICON.chat}<span class="lbl">Bình luận</span></button>
      </div>
      <span class="cx-sep"></span>
      <button type="button" id="cxOpenCm">${ICON.chat}<span class="lbl">Ý kiến</span><span class="cx-n" id="cxNCm" data-n="0"></span></button>
      <button type="button" id="cxOpenHi">${ICON.clock}<span class="lbl">Thay đổi</span><span class="cx-n" id="cxNHi" data-n="0"></span></button>
      <button type="button" id="cxExport" hidden>${ICON.dl}<span class="lbl">Xuất bản chốt</span></button>
    </div>
    <aside class="cx-drawer" id="cxDrawer" aria-label="Ý kiến và lịch sử thay đổi">
      <div class="cx-dh">
        <div class="cx-tabs" role="tablist">
          <button type="button" role="tab" data-t="cm" aria-selected="true">Ý kiến</button>
          <button type="button" role="tab" data-t="hi" aria-selected="false">Thay đổi</button>
        </div>
        <button type="button" class="cx-x" id="cxClose" aria-label="Đóng">×</button>
      </div>
      <div class="cx-db" id="cxBody"></div>
      <div class="cx-who"><span id="cxWho"></span><span id="cxAdminTag"></span></div>
    </aside>`;
  document.body.appendChild(root);
  const el$ = id => document.getElementById(id);

  function toast(msg) { const t = document.createElement('div'); t.className = 'cx-ui cx-toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 3200); }
  function ask(title, text, ph, def = '') {
    return new Promise(res => {
      const m = document.createElement('div'); m.className = 'cx-ui cx-modal';
      m.innerHTML = `<div role="dialog" aria-modal="true"><h3>${esc(title)}</h3><p>${esc(text)}</p><input type="text" placeholder="${esc(ph)}" value="${esc(def)}" maxlength="60"><div style="display:flex;gap:8px;justify-content:flex-end"><button class="cx-btn sec" data-r="0">Huỷ</button><button class="cx-btn" data-r="1">Tiếp tục</button></div></div>`;
      document.body.appendChild(m);
      const inp = $('input', m); inp.focus(); inp.select();
      const done = ok => { const v = inp.value.trim(); m.remove(); res(ok && v ? v : null); };
      m.addEventListener('click', e => { const r = e.target.closest('[data-r]'); if (r) done(r.dataset.r === '1'); });
      inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
    });
  }
  async function needName() {
    if (me.name) return true;
    const n = await ask('Bạn là ai?', 'Nhập tên để mọi người biết ai đã sửa hoặc bình luận.', 'Ví dụ: Anh Hùng - Gia Phong Việt');
    if (!n) return false; me.name = n; renderWho(); return true;
  }
  async function needCode() {
    if (store) return true;
    return !!(await boot(true));
  }

  /* ---------- Chế độ ---------- */
  const HINT = { edit: 'Bấm vào đoạn chữ cần sửa. Enter để lưu, Esc để huỷ.', comment: 'Bấm vào đoạn chữ cần góp ý (hoặc bôi đen một cụm chữ).' };
  async function setMode(m) {
    if (m !== 'view') { if (!(await needCode()) || !(await needName())) return; }
    commitEdit();
    mode = m;
    document.body.classList.toggle('cx-edit', m === 'edit');
    document.body.classList.toggle('cx-comment', m === 'comment');
    $$('.cx-seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m));
    const h = el$('cxMode'); h.hidden = m === 'view'; h.textContent = HINT[m] || '';
    if (m === 'comment') openDrawer('cm');
  }

  /* ---------- Sửa trực tiếp ---------- */
  function startEdit(b) {
    if (editing === b.el) return;
    commitEdit();
    editing = b.el;
    b.el.setAttribute('contenteditable', 'true');
    b.el.dataset.cxStart = b.el.innerHTML;
    b.el.focus();
    const r = document.createRange(); r.selectNodeContents(b.el); r.collapse(false);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }
  function commitEdit(cancel) {
    const el = editing; if (!el) return;
    editing = null;
    el.removeAttribute('contenteditable');
    const start = el.dataset.cxStart; delete el.dataset.cxStart;
    if (cancel) { el.innerHTML = start; return; }
    const id = el.dataset.cx, b = blocks[id];
    const next = sanitize(el.innerHTML), prev = (D.edits[id] && D.edits[id].status !== 'rejected') ? D.edits[id].html : b.orig;
    if (normHtml(next) === normHtml(prev)) { el.innerHTML = start; return; }
    const ts = Date.now();
    if (normHtml(next) === normHtml(b.orig)) {
      store.set('edits', id, null);
      logEv({ type: 'revert', id, before: prev, after: b.orig, ts });
    } else {
      store.set('edits', id, { html: next, orig: b.orig, author: me.name, ts, status: 'pending' });
      logEv({ type: 'edit', id, before: prev, after: next, ts });
    }
    toast('Đã lưu chỉnh sửa');
  }

  /* ---------- Áp dữ liệu lên trang ---------- */
  function applyAll() {
    Object.keys(blocks).forEach(id => {
      const b = blocks[id]; if (b.el === editing) return;
      const e = D.edits[id];
      const show = e && e.status !== 'rejected';
      const want = show ? sanitize(e.html) : b.orig;
      if (normHtml(b.el.innerHTML) !== normHtml(want)) b.el.innerHTML = want;
      if (show) b.el.dataset.cxSt = e.status; else delete b.el.dataset.cxSt;
      const hasCm = Object.values(D.comments).some(c => c.block === id && !c.parent && !c.resolved);
      if (hasCm) b.el.dataset.cxCm = '1'; else delete b.el.dataset.cxCm;
    });
    renderCounts(); renderDrawer(); placeBubbles();
  }
  function renderCounts() {
    const nc = Object.values(D.comments).filter(c => !c.parent && !c.resolved).length;
    const np = Object.values(D.edits).filter(e => e.status === 'pending').length;
    const a = el$('cxNCm'), b = el$('cxNHi'); a.textContent = nc || ''; a.dataset.n = nc; b.textContent = np || ''; b.dataset.n = np;
  }

  /* ---------- Dấu bình luận ngoài lề ---------- */
  function placeBubbles() {
    const wrap = el$('cxMargin'); if (!wrap) return;
    const groups = {};
    Object.values(D.comments).forEach(c => { if (c.parent || !c.block) return; (groups[c.block] = groups[c.block] || []).push(c); });
    const keep = new Set();
    const dw = el$('cxDrawer').classList.contains('open') ? 380 : 0;
    Object.entries(groups).forEach(([id, list]) => {
      const b = blocks[id]; if (!b) return;
      const r = b.el.getBoundingClientRect();
      let bub = wrap.querySelector(`[data-b="${CSS.escape(id)}"]`);
      const visible = r.width > 0 && r.bottom > 60 && r.top < innerHeight - 70 && getComputedStyle(b.el).visibility !== 'hidden';
      if (!visible) { if (bub) bub.remove(); return; }
      if (!bub) { bub = document.createElement('button'); bub.type = 'button'; bub.dataset.b = id; bub.className = 'cx-bub'; bub.addEventListener('click', () => { openDrawer('cm'); const c = list[0]; flashCard(c && c.id); }); wrap.appendChild(bub); }
      const open = list.filter(c => !c.resolved).length;
      bub.textContent = open || list.length; bub.classList.toggle('done', !open);
      bub.title = open ? open + ' ý kiến chưa xử lý' : 'Đã xử lý';
      bub.style.left = (innerWidth - dw - 44) + 'px'; bub.style.top = Math.max(70, Math.min(r.top, innerHeight - 110)) + 'px';
      keep.add(id);
    });
    $$('.cx-bub', wrap).forEach(x => { if (!keep.has(x.dataset.b)) x.remove(); });
  }
  let raf = 0; const sched = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; placeBubbles(); }); };
  addEventListener('scroll', sched, { passive: true }); addEventListener('resize', sched);
  addEventListener('hashchange', () => setTimeout(sched, 600));

  /* ---------- Ngăn kéo: ý kiến và thay đổi ---------- */
  function openDrawer(t) { tab = t || tab; el$('cxDrawer').classList.add('open'); renderDrawer(); setTimeout(placeBubbles, 280); }
  function closeDrawer() { el$('cxDrawer').classList.remove('open'); composing = null; setTimeout(placeBubbles, 280); }
  function renderWho() {
    el$('cxWho').innerHTML = me.name ? `Bạn: <b>${esc(me.name)}</b> · <a data-act="rename">đổi tên</a>` : '<a data-act="rename">Nhập tên của bạn</a>';
    el$('cxAdminTag').textContent = isAdmin() ? 'Quản trị' : '';
    el$('cxExport').hidden = !isAdmin();
    if (store && store.demo) { if (!$('.cx-demo')) { const d = document.createElement('div'); d.className = 'cx-ui cx-demo'; d.textContent = 'Chế độ thử: dữ liệu chỉ lưu trên trình duyệt này.'; document.body.appendChild(d); } }
  }
  function renderDrawer() {
    $$('.cx-tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.t === tab));
    if (!el$('cxDrawer').classList.contains('open')) return;
    const body = el$('cxBody'), st = body.scrollTop;
    const active = document.activeElement, keepVal = active && active.closest && active.closest('#cxBody') && active.tagName === 'TEXTAREA' ? { id: active.dataset.k, v: active.value } : null;
    body.innerHTML = tab === 'cm' ? htmlComments() : htmlHistory();
    body.scrollTop = st;
    if (keepVal) { const t = body.querySelector(`textarea[data-k="${keepVal.id}"]`); if (t) { t.value = keepVal.v; t.focus(); } }
    renderWho();
  }
  const secName = id => (blocks[id] && blocks[id].secName) || '';
  function htmlComments() {
    const all = Object.entries(D.comments).map(([id, c]) => Object.assign({ id }, c));
    const roots = all.filter(c => !c.parent).sort((a, b) => b.ts - a.ts);
    let h = '';
    if (composing) {
      h += `<div class="cx-composer">${composing.quote ? `<div class="cx-quote" data-act="goto" data-b="${esc(composing.block || '')}">“${esc(composing.quote)}”</div>` : '<div class="cx-meta"><b>Ghi chú chung cho tài liệu</b></div>'}
        <textarea data-k="new" placeholder="Viết ý kiến của bạn..." maxlength="2000"></textarea>
        <div class="row"><button class="cx-btn sec sm" data-act="cancelnew">Huỷ</button><button class="cx-btn sm" data-act="sendnew">Gửi</button></div></div>`;
    } else {
      h += '<button class="cx-add" data-act="newgeneral">+ Thêm ghi chú chung</button>';
    }
    if (!roots.length) return h + '<p class="cx-empty">Chưa có ý kiến nào.<br>Chọn “Bình luận” rồi bấm vào đoạn chữ cần góp ý.</p>';
    const open = roots.filter(c => !c.resolved), done = roots.filter(c => c.resolved);
    h += open.map(card).join('');
    if (done.length) h += `<p class="cx-meta" style="margin-top:14px"><b>Đã xử lý (${done.length})</b></p>` + done.map(card).join('');
    return h;
    function card(c) {
      const reps = all.filter(r => r.parent === c.id).sort((a, b) => a.ts - b.ts);
      const mine = c.author === me.name;
      return `<div class="cx-card ${c.resolved ? 'res' : ''}" data-cid="${c.id}">
        <div class="cx-meta"><span><b>${esc(c.author)}</b> · ${fmt(c.ts)}</span>${c.block ? `<span class="cx-sec" data-act="goto" data-b="${esc(c.block)}">${esc(secName(c.block) || 'đến đoạn')}</span>` : '<span>Chung</span>'}</div>
        ${c.quote ? `<div class="cx-quote" data-act="goto" data-b="${esc(c.block)}">“${esc(c.quote)}”</div>` : ''}
        <div class="cx-txt">${esc(c.text)}</div>
        ${reps.map(r => `<div class="cx-reply"><div class="cx-meta"><span><b>${esc(r.author)}</b> · ${fmt(r.ts)}</span>${(r.author === me.name || isAdmin()) ? `<button class="cx-acts danger" style="border:0;background:none;color:var(--cx-red);cursor:pointer" data-act="del" data-c="${r.id}">Xoá</button>` : ''}</div><div class="cx-txt">${esc(r.text)}</div></div>`).join('')}
        ${openReply === c.id ? `<div class="cx-rbox" style="margin-top:8px"><textarea data-k="r${c.id}" placeholder="Trả lời..." maxlength="2000"></textarea><div class="row"><button class="cx-btn sec sm" data-act="cancelreply">Huỷ</button><button class="cx-btn sm" data-act="sendreply" data-c="${c.id}">Gửi</button></div></div>` : ''}
        <div class="cx-acts"><button data-act="reply" data-c="${c.id}">Trả lời</button><button data-act="resolve" data-c="${c.id}">${c.resolved ? 'Mở lại' : 'Đánh dấu đã xử lý'}</button>${(mine || isAdmin()) ? `<button class="danger" data-act="del" data-c="${c.id}">Xoá</button>` : ''}</div></div>`;
    }
  }
  function diffHtml(a, b) {
    const A = toText(a).split(' ').filter(Boolean), B = toText(b).split(' ').filter(Boolean);
    const n = A.length, m = B.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    let i = 0, j = 0, out = [];
    while (i < n && j < m) { if (A[i] === B[j]) { out.push(esc(A[i])); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) { out.push(`<del>${esc(A[i++])}</del>`); } else { out.push(`<ins>${esc(B[j++])}</ins>`); } }
    while (i < n) out.push(`<del>${esc(A[i++])}</del>`); while (j < m) out.push(`<ins>${esc(B[j++])}</ins>`);
    return out.join(' ');
  }
  const TY = { edit: 'Sửa', accept: 'Đã duyệt', reject: 'Từ chối', revert: 'Khôi phục gốc' };
  function htmlHistory() {
    const ev = Object.entries(D.history).map(([id, e]) => Object.assign({ id }, e)).sort((a, b) => b.ts - a.ts);
    if (!ev.length) return '<p class="cx-empty">Chưa có thay đổi nào.<br>Chọn “Sửa” rồi bấm vào đoạn chữ cần chỉnh.</p>';
    return ev.map(e => {
      const cur = D.edits[e.id_block || e.blockId];
      const bid = e.blockId || e.bid;
      return `<div class="cx-card cx-ev"><div class="cx-meta"><span><span class="ty ${e.type}">${TY[e.type] || e.type}</span><b>${esc(e.author || '')}</b></span><span>${fmt(e.ts)}</span></div>
        ${(e.type === 'edit' || e.type === 'revert') ? `<div class="cx-diff">${diffHtml(e.before || '', e.after || '')}</div>` : `<div class="cx-diff">${esc(toText(e.after || ''))}</div>`}
        <div class="cx-meta"><span class="cx-sec" data-act="goto" data-b="${esc(bid)}">${esc(e.sec || secName(bid) || 'Đến đoạn')}</span></div>
        ${(e.type === 'edit' && cur && cur.ts === e.ts) ? `<div class="cx-state ${cur.status === 'pending' ? 'p' : 'a'}">${cur.status === 'pending' ? 'Chờ duyệt' : cur.status === 'accepted' ? 'Đã chấp nhận' : 'Đã từ chối'}</div>` : ''}
        ${(isAdmin() && e.type === 'edit' && cur && cur.ts === e.ts && cur.status === 'pending') ? `<div class="cx-acts"><button class="cx-btn ok sm" data-act="accept" data-b="${esc(bid)}">Chấp nhận</button><button class="cx-btn no sm" data-act="reject" data-b="${esc(bid)}">Từ chối</button></div>` : ''}</div>`;
    }).join('');
  }
  function goBlock(id) {
    const b = blocks[id]; if (!b) { toast('Đoạn này không còn trong bản hiện tại'); return; }
    const hidden = b.el.closest('.panel[hidden]');
    if (hidden) location.hash = '#' + hidden.id;
    setTimeout(() => { b.el.scrollIntoView({ block: 'center', behavior: 'smooth' }); b.el.classList.remove('cx-flash'); void b.el.offsetWidth; b.el.classList.add('cx-flash'); setTimeout(sched, 700); }, hidden ? 450 : 0);
  }
  function flashCard(cid) { if (!cid) return; setTimeout(() => { const c = $(`[data-cid="${cid}"]`); if (c) { c.scrollIntoView({ block: 'center', behavior: 'smooth' }); c.style.outline = '2px solid #f5b400'; setTimeout(() => c.style.outline = '', 1400); } }, 60); }

  /* ---------- Hành động ---------- */
  function setStatus(bid, status) {
    const e = D.edits[bid]; if (!e) return;
    store.set('edits', bid, Object.assign({}, e, { status, by: me.name, at: Date.now() }));
    logEv({ type: status === 'accepted' ? 'accept' : 'reject', blockId: bid, id: bid, before: e.orig, after: e.html, ts: Date.now() });
  }
  function logEv(e) { const eid = uid(); const bid = e.blockId || e.id; store.set('history', eid, { type: e.type, blockId: bid, before: e.before || '', after: e.after || '', ts: e.ts, author: me.name, sec: secName(bid) }); }
  async function addComment(text, ctx, parent) {
    if (!text.trim()) return;
    if (!(await needCode()) || !(await needName())) return;
    const id = uid();
    store.set('comments', id, Object.assign({ text: text.trim(), author: me.name, ts: Date.now(), resolved: false }, parent ? { parent } : {}, ctx && ctx.block ? { block: ctx.block, quote: ctx.quote || '' } : {}));
  }
  root.addEventListener('click', async e => {
    const t = e.target.closest('[data-act],[data-m],[data-t],#cxOpenCm,#cxOpenHi,#cxClose,#cxExport'); if (!t) return;
    if (t.dataset.m) return setMode(t.dataset.m);
    if (t.dataset.t) { tab = t.dataset.t; return renderDrawer(); }
    if (t.id === 'cxOpenCm') return el$('cxDrawer').classList.contains('open') && tab === 'cm' ? closeDrawer() : openDrawer('cm');
    if (t.id === 'cxOpenHi') return el$('cxDrawer').classList.contains('open') && tab === 'hi' ? closeDrawer() : openDrawer('hi');
    if (t.id === 'cxClose') return closeDrawer();
    if (t.id === 'cxExport') return exportClean();
    const a = t.dataset.act, c = t.dataset.c, b = t.dataset.b;
    if (a === 'goto') return goBlock(b);
    if (a === 'rename') { const n = await ask('Đổi tên hiển thị', 'Tên này hiện trên chỉnh sửa và bình luận mới của bạn.', 'Tên của bạn', me.name); if (n) { me.name = n; renderWho(); } return; }
    if (a === 'newgeneral') { if (!(await needCode()) || !(await needName())) return; composing = { block: null, quote: '' }; return renderDrawer(); }
    if (a === 'cancelnew') { composing = null; return renderDrawer(); }
    if (a === 'sendnew') { const v = $('[data-k="new"]').value; const ctx = composing; composing = null; await addComment(v, ctx); return; }
    if (a === 'reply') { openReply = c; return renderDrawer(); }
    if (a === 'cancelreply') { openReply = null; return renderDrawer(); }
    if (a === 'sendreply') { const v = $(`[data-k="r${c}"]`).value; openReply = null; await addComment(v, null, c); return renderDrawer(); }
    if (a === 'resolve') { const x = D.comments[c]; if (x) store.set('comments', c, Object.assign({}, x, { resolved: !x.resolved })); return; }
    if (a === 'del') { if (confirm('Xoá ý kiến này?')) { Object.entries(D.comments).forEach(([k, v]) => { if (k === c || v.parent === c) store.set('comments', k, null); }); } return; }
    if (a === 'accept') return setStatus(b, 'accepted');
    if (a === 'reject') { if (confirm('Từ chối thay đổi này? Đoạn chữ sẽ trở về bản gốc.')) setStatus(b, 'rejected'); return; }
  });
  root.addEventListener('keydown', e => e.stopPropagation(), true);

  /* ---------- Bấm vào trang ở chế độ sửa / bình luận ---------- */
  function blockOf(t) { const el = t.closest && t.closest('[data-cx]'); return el ? blocks[el.dataset.cx] : null; }
  document.addEventListener('click', e => {
    if (mode === 'view' || e.target.closest('.cx-ui')) return;
    const b = blockOf(e.target);
    if (b && b.el === editing) return;
    e.preventDefault(); e.stopPropagation();
    if (!b) { if (mode === 'edit') commitEdit(); return; }
    if (mode === 'edit') startEdit(b);
    else if (mode === 'comment') startComment(b);
  }, true);
  document.addEventListener('keydown', e => {
    if (!editing || e.target !== editing) return;
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); commitEdit(true); }
    else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitEdit(); }
    else if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); document.execCommand('insertLineBreak'); }
  }, true);
  document.addEventListener('paste', e => { if (editing && e.target === editing) { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain')); } }, true);
  document.addEventListener('focusout', e => { if (editing && e.target === editing) setTimeout(() => { if (editing === e.target) commitEdit(); }, 0); });
  function startComment(b, quoteText) {
    const q = quoteText || norm(b.el.textContent);
    composing = { block: b.el.dataset.cx, quote: q.length > 160 ? q.slice(0, 157) + '…' : q };
    openDrawer('cm'); [60, 320].forEach(ms => setTimeout(() => { const ta = $('[data-k="new"]'); if (ta && document.activeElement !== ta) ta.focus(); }, ms));
  }
  /* Bôi đen chữ -> nút "Bình luận" */
  let selBtn = null;
  document.addEventListener('selectionchange', () => {
    if (selBtn) { selBtn.remove(); selBtn = null; }
    const s = getSelection(); if (!s || s.isCollapsed || editing || !store) return;
    const node = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement);
    const b = node && blockOf(node); if (!b) return;
    const txt = norm(s.toString()); if (txt.length < 2) return;
    const r = s.getRangeAt(0).getBoundingClientRect();
    selBtn = document.createElement('button'); selBtn.type = 'button'; selBtn.className = 'cx-ui cx-selbtn'; selBtn.textContent = 'Bình luận';
    selBtn.style.left = (scrollX + r.left) + 'px'; selBtn.style.top = (scrollY + r.bottom + 8) + 'px';
    selBtn.addEventListener('mousedown', ev => ev.preventDefault());
    selBtn.addEventListener('click', async () => { if (!(await needName())) return; startComment(b, txt); selBtn.remove(); selBtn = null; });
    document.body.appendChild(selBtn);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !editing && el$('cxDrawer').classList.contains('open')) closeDrawer(); });

  /* ---------- Xuất bản chốt (quản trị) ---------- */
  async function exportClean() {
    const incPending = confirm('Gộp cả các thay đổi CHƯA duyệt vào bản xuất?\n\nOK = gộp cả chưa duyệt · Huỷ = chỉ gộp phần đã chấp nhận');
    let src;
    try { src = await (await fetch(location.pathname.split('/').pop() || 'index.html', { cache: 'no-store' })).text(); } catch (e) { src = null; }
    if (!src) { toast('Không tải được bản gốc để xuất (mở qua link web, không phải file trên máy)'); return; }
    const doc = new DOMParser().parseFromString(src, 'text/html');
    let n = 0;
    collect(doc.body).forEach(({ el, id }) => {
      const e = D.edits[id];
      if (e && (e.status === 'accepted' || (incPending && e.status === 'pending'))) { el.innerHTML = sanitize(e.html); n++; }
    });
    $$('script[src*="collab"],link[href*="collab"]', doc).forEach(x => x.remove());
    const out = '<!doctype html>\n' + doc.documentElement.outerHTML;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([out], { type: 'text/html' })); a.download = 'index.html'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(`Đã xuất bản chốt (${n} đoạn đã sửa)`);
  }

  /* ---------- Khởi động ---------- */
  function indexBlocks() {
    collect(document.body).forEach(({ el, id, sec }) => {
      if (blocks[id]) return;
      el.dataset.cx = id;
      const s = document.getElementById(sec);
      blocks[id] = { el, orig: sanitize(el.innerHTML), sec, secName: s ? (s.dataset.name || sec) : '' };
    });
  }
  async function boot(interactive) {
    if (store) return store;
    try {
      if (CFG.firebase) {
        let code = localStorage.getItem('cx-code') || '';
        if (CFG.requireCode && !code) {
          if (!interactive) return null;
          code = await ask('Mã truy cập', 'Nhập mã truy cập mà Base gửi cho bạn để sửa và bình luận.', 'Mã truy cập') || '';
          if (!code) return null;
        }
        const path = CFG.requireCode ? 'c-' + await sha(CFG.site + ':' + code) : CFG.site;
        store = await firebaseStore(CFG.firebase, path);
        if (CFG.requireCode) localStorage.setItem('cx-code', code);
      } else store = localStore(CFG.site || 'local');
    } catch (err) { console.error(err); toast('Không kết nối được. Thử tải lại trang.'); store = null; return null; }
    store.subscribe(d => { D = Object.assign(emptyData(), d); applyAll(); });
    renderWho();
    return store;
  }
  indexBlocks();
  renderWho();
  // Người xem chỉ đọc: tự nạp dữ liệu nếu không cần mã (hoặc đã nhập mã trước đó)
  if (!CFG.firebase || !CFG.requireCode || localStorage.getItem('cx-code')) boot(false);
  window.__cx = { collect, sanitize, blocks, get data() { return D; }, boot };
})();
