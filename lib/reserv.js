// Reservierungen – gemeinsam für admin.html und personal.html.
// Anfragen kommen von der Gäste-App über den Kanal <kanal>-<marke>-res. Bestätigen/Ablehnen geht an den Gast
// (eigener Antwort-Kanal) und an den Reservierungs-Kanal, damit alle Geräte denselben Stand haben.
// ntfy hält Nachrichten nur 12 Stunden: jedes Gerät speichert die Reservierungen deshalb zusätzlich lokal.
(() => {
  const { $, esc, store, read, S, brand, ntfy, chan } = GB;
  const ST = { offen: 'Offen', bestaetigt: 'Bestätigt', abgelehnt: 'Abgelehnt', storniert: 'Vom Gast storniert' };
  const RANK = { offen: 0, bestaetigt: 1, abgelehnt: 1, storniert: 2 };
  let es = null, esShop = '', list = new Map(), first = true, filter = 'kommend', root = null, onBadge = null;
  const key = () => 'res-' + S.shop;
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dateTxt = s => new Date(s + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  const q = sel => root.querySelector(sel);
  const save = () => { const keep = ymd(new Date(Date.now() - 2 * 864e5)); store(key(), [...list.values()].filter(r => r.datum >= keep).slice(-400)); };
  function beep() {
    if (!read('sound', true)) return;
    try { const a = new (window.AudioContext || window.webkitAudioContext)(); [0, .25].forEach((d, i) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = i ? 880 : 660; o.connect(g); g.connect(a.destination); g.gain.setValueAtTime(.0001, a.currentTime + d); g.gain.exponentialRampToValueAtTime(.35, a.currentTime + d + .02); g.gain.exponentialRampToValueAtTime(.0001, a.currentTime + d + .3); o.start(a.currentTime + d); o.stop(a.currentTime + d + .32); }); } catch (e) {}
  }
  function conn(st) { const c = q('.conn'); c.className = 'conn ' + st; c.querySelector('span').textContent = st === 'on' ? 'Live verbunden' : st === 'off' ? 'Keine Verbindung – versuche erneut …' : st ? 'Verbinde …' : '–'; }

  function mount(section, opt = {}) {
    root = section; onBadge = opt.onBadge;
    root.innerHTML = `<div class="saalhead"><h2 class="rTitle">Reservierungen</h2><span class="conn"><i></i><span>–</span></span></div>
      <div class="fil rfil"><button data-rf="kommend" aria-pressed="true">Kommende</button><button data-rf="offen" aria-pressed="false">Offen</button><button data-rf="heute" aria-pressed="false">Heute</button><button data-rf="alle" aria-pressed="false">Alle</button></div>
      <div class="rsum muted"></div><div class="rlist"></div>`;
    q('.rfil').addEventListener('click', e => { const b = e.target.closest('[data-rf]'); if (!b) return; filter = b.dataset.rf; q('.rfil').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); render(); });
    q('.rlist').addEventListener('click', e => {
      const b = e.target.closest('[data-rok],[data-rno]'); if (!b) return;
      if (b.dataset.rok) setStatus(b.dataset.rok, 'bestaetigt', '');
      else { const why = prompt('Grund für die Absage (wird dem Gast angezeigt, optional):', 'Leider ausgebucht'); if (why !== null) setStatus(b.dataset.rno, 'abgelehnt', why.trim().slice(0, 200)); }
    });
  }
  function connect() {
    const m = brand(S.shop);
    if (es && esShop === S.shop && es.readyState !== 2) return render();
    es?.close(); es = null; esShop = S.shop; first = true;
    list = new Map(read(key(), []).map(r => [r.id, r]));
    q('.rTitle').textContent = 'Reservierungen · ' + (m?.name || '');
    if (!m?.reservierung) { q('.rlist').innerHTML = '<div class="card warn">Für dieses Geschäft ist die Reservierung nicht eingeschaltet (Admin → Inhalte → „Tischreservierung in der App anbieten“).</div>'; q('.rsum').textContent = ''; conn(''); badge(); return; }
    render(); conn('wait');
    es = new EventSource(`${ntfy()}/${chan(m.id + '-res')}/sse?since=12h`);
    es.onopen = () => { conn('on'); setTimeout(() => { first = false; }, 1500); };
    es.onerror = () => conn('off');
    es.onmessage = ev => { try { handle(JSON.parse(JSON.parse(ev.data).message || '{}')); } catch (e) {} };
  }
  function handle(j) {
    if (j.typ === 'resstatus') {
      const r = list.get(j.id); if (!r || RANK[j.status] == null) return;
      if (RANK[j.status] < RANK[r.status] || (r.sts && j.ts && j.ts < r.sts)) return;
      r.status = j.status; r.von = j.von || r.von || ''; r.text = j.text ?? r.text; r.sts = j.ts || Date.now();
      save(); return render();
    }
    if (j.typ !== 'reservierung' || j.marke !== S.shop || list.has(j.id)) return;
    if (!/^\d{4}-\d\d-\d\d$/.test(j.datum || '') || !/^\d\d:\d\d$/.test(j.zeit || '')) return;
    list.set(j.id, { id: j.id, datum: j.datum, zeit: j.zeit, personen: Math.max(1, Math.min(99, +j.personen || 1)), name: String(j.name || '').slice(0, 60), tel: String(j.tel || '').slice(0, 30), notiz: String(j.notiz || '').slice(0, 300), ts: j.ts, antwort: j.antwort, lang: j.lang, status: 'offen' });
    save(); render();
    if (!first) {
      beep();
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') try { new Notification(`Neue Reservierung: ${j.datum} ${j.zeit}`, { body: `${j.personen} Pers. · ${j.name}`, icon: 'icons/icon-192.png', tag: 'res-' + j.id }); } catch (e) {}
    }
  }
  async function setStatus(id, status, text) {
    const r = list.get(id); if (!r) return;
    const prev = { status: r.status, text: r.text, von: r.von, sts: r.sts }, ts = Date.now(), von = read('staffName', '');
    Object.assign(r, { status, text, von, sts: ts }); save(); render();
    try {
      const body = JSON.stringify({ typ: 'resstatus', id, status, text, von, ts });
      const a = await fetch(`${ntfy()}/${r.antwort}`, { method: 'POST', body });
      const b = await fetch(`${ntfy()}/${chan(S.shop + '-res')}`, { method: 'POST', body, headers: { Priority: 'min' } });
      if (!a.ok || !b.ok) throw new Error();
    } catch (e) { Object.assign(r, prev); save(); render(); alert('Konnte nicht gesendet werden. Bitte Internetverbindung prüfen.'); }
  }
  function badge() { const today = ymd(new Date()); onBadge?.([...list.values()].filter(r => r.status === 'offen' && r.datum >= today).length); }
  function render() {
    if (!root || !brand(S.shop)?.reservierung) return;
    const today = ymd(new Date());
    let rs = [...list.values()];
    if (filter === 'kommend') rs = rs.filter(r => r.datum >= today && r.status !== 'storniert' && r.status !== 'abgelehnt');
    if (filter === 'offen') rs = rs.filter(r => r.status === 'offen' && r.datum >= today);
    if (filter === 'heute') rs = rs.filter(r => r.datum === today);
    rs.sort((a, b) => (a.datum + a.zeit).localeCompare(b.datum + b.zeit));
    const todayOk = [...list.values()].filter(r => r.datum === today && r.status === 'bestaetigt');
    q('.rsum').textContent = `Heute bestätigt: ${todayOk.length} Reservierung${todayOk.length === 1 ? '' : 'en'}, ${todayOk.reduce((s, r) => s + r.personen, 0)} Personen`;
    let lastD = '';
    q('.rlist').innerHTML = rs.length ? rs.map(r => {
      const head = r.datum !== lastD ? `<h3 class="rday">${r.datum === today ? 'Heute · ' : ''}${esc(dateTxt(r.datum))}</h3>` : ''; lastD = r.datum;
      const act = r.status === 'offen' ? `<button class="btn ok" data-rok="${esc(r.id)}">Bestätigen</button><button class="btn bad" data-rno="${esc(r.id)}">Ablehnen</button>`
        : r.status === 'bestaetigt' ? `<button class="btn sm bad" data-rno="${esc(r.id)}">Doch absagen</button>` : '';
      return `${head}<article class="resv ${esc(r.status)}"><div class="rtime">${esc(r.zeit)}</div><div class="rbody"><b>${esc(r.name)} · ${r.personen} ${r.personen === 1 ? 'Person' : 'Personen'}</b>
        <a href="tel:${esc(r.tel.replace(/[^+\d]/g, ''))}">📞 ${esc(r.tel)}</a>${r.notiz ? `<div class="nt">📝 ${esc(r.notiz)}</div>` : ''}
        <small>Angefragt ${esc(new Date(r.ts).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }))}${r.status !== 'offen' ? ` · <b class="rst">${esc(ST[r.status])}</b>${r.von ? ' von ' + esc(r.von) : ''}${r.text ? ' – ' + esc(r.text) : ''}` : ''}</small>
        <div class="row">${act}</div></div></article>`;
    }).join('') : `<div class="empty">${filter === 'offen' ? 'Keine offenen Anfragen.' : 'Noch keine Reservierungen. Neue erscheinen hier automatisch mit Ton.'}</div>`;
    badge();
  }
  setInterval(() => { if (root && !root.closest('[hidden]') && es) render(); }, 60000);
  GB.reserv = { mount, connect, render };
})();
