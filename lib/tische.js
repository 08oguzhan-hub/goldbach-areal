// Tische live – gemeinsam für admin.html und personal.html.
// Zeigt alle Tische eines Geschäfts mit Status (frei, besetzt, Kellner gerufen, Rechnung, in Bearbeitung, offene Bestellung)
// und rechts die Rufe-Leiste. Alles läuft über den ntfy-Kanal des Geschäfts, damit jedes Gerät denselben Stand sieht:
//   {typ:'ruf'}        Gast ruft Kellner / Rechnung (aus der Gäste-App)
//   {typ:'rufstatus'}  unterwegs (übernommen) oder erledigt, mit Name
//   {typ:'tisch'}      Personal setzt Tisch besetzt (belegt:true) oder frei (belegt:false)
//   {typ:'bestellung'} / {typ:'status'} Bestellungen (offene werden am Tisch angezeigt)
// Ein Tisch gilt als besetzt, wenn er zuletzt auf „besetzt“ gesetzt wurde oder seit dem letzten „frei“ bestellt/gerufen hat.
(() => {
  const { $, esc, store, read, S, brand, ntfy, chan, sign, tablesFrom } = GB;
  const CALL_TXT = { kellner: 'Kellner gerufen', bar: 'Rechnung – bar', karte: 'Rechnung – Karte' };
  const CALL_MAX = 2 * 3600e3, ORDER_MAX = 3 * 3600e3;
  const ago = ts => { const m = Math.floor((Date.now() - ts) / 60000); return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} Min.` : `vor ${Math.floor(m / 60)} Std. ${m % 60} Min.`; };
  const hm = ts => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  let es = null, esShop = '', calls = new Map(), orders = new Map(), tstate = {}, activity = {}, first = true, sound = read('sound', true), focus = null, root = null, onBadge = null;

  function beep() {
    if (!sound) return;
    try { const a = new (window.AudioContext || window.webkitAudioContext)(); [0, .18, .36].forEach(d => { const o = a.createOscillator(), g = a.createGain(); o.type = 'triangle'; o.frequency.value = 1318; o.connect(g); g.connect(a.destination); g.gain.setValueAtTime(.0001, a.currentTime + d); g.gain.exponentialRampToValueAtTime(.45, a.currentTime + d + .01); g.gain.exponentialRampToValueAtTime(.0001, a.currentTime + d + .16); o.start(a.currentTime + d); o.stop(a.currentTime + d + .17); }); } catch (e) {}
    try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.([120, 60, 120, 60, 120]); } catch (e) {}
  }
  const q = sel => root.querySelector(sel);
  function conn(st) { const c = q('.conn'); c.className = 'conn ' + st; c.querySelector('span').textContent = st === 'on' ? 'Live verbunden' : st === 'off' ? 'Keine Verbindung – versuche erneut …' : st ? 'Verbinde …' : '–'; }
  const range = () => read('qrTables-' + S.shop, '1-70');

  function mount(section, opt = {}) {
    root = section; onBadge = opt.onBadge;
    root.innerHTML = `<div class="saalhead">
        <h2 class="tTitle">Tische</h2><span class="conn"><i></i><span>–</span></span>
        <div class="saalset">
          <label>Tische <input type="text" class="tRange" placeholder="1-70" title="z. B. 1-70 oder 1-60,T1,T2"></label>
          <label>Dein Name <input type="text" class="tName" maxlength="20" placeholder="z. B. Ali"></label>
          <button class="btn sm tSound"></button>
        </div>
      </div>
      <div class="saal"><div>
        <div class="tlegend"><span><i class="lg-ruf"></i>Kellner gerufen</span><span><i class="lg-bill"></i>Rechnung</span><span><i class="lg-work"></i>In Bearbeitung</span><span><i class="lg-ord"></i>Offene Bestellung</span><span><i class="lg-occ"></i>Besetzt</span><span><i></i>Frei</span><b class="tsum"></b></div>
        <p class="muted thint">Tisch antippen, um ihn auf <b>besetzt</b> oder <b>frei</b> zu setzen.</p>
        <div class="tgrid"></div>
      </div><aside class="tside" aria-live="polite"></aside></div>`;
    q('.tName').value = read('staffName', '');
    q('.tName').addEventListener('input', () => store('staffName', q('.tName').value.trim()));
    q('.tRange').addEventListener('change', () => { if (tablesFrom(q('.tRange').value).length) store('qrTables-' + S.shop, q('.tRange').value.trim()); render(); });
    const updSound = () => { q('.tSound').textContent = sound ? '🔔 Ton an' : '🔕 Ton aus'; };
    q('.tSound').addEventListener('click', () => { sound = !sound; store('sound', sound); updSound(); if (sound) beep(); });
    updSound();
    q('.tgrid').addEventListener('click', e => { const b = e.target.closest('[data-tt]'); if (b) tableSheet(b.dataset.tt); });
    q('.tside').addEventListener('click', e => {
      const b = e.target.closest('[data-tw],[data-td],[data-tdf]'); if (!b) return;
      if (b.dataset.tw) setCall(b.dataset.tw, 'unterwegs');
      else if (b.dataset.td) setCall(b.dataset.td, 'erledigt');
      else { const c = calls.get(b.dataset.tdf); setCall(c.id, 'erledigt'); setTable(c.tisch, false); }
    });
    setInterval(() => { if (es && !root.closest('[hidden]')) render(); }, 30000);
  }

  function connect() {
    const m = brand(S.shop);
    if (es && esShop === S.shop && es.readyState !== 2) return render();
    es?.close(); es = null; esShop = S.shop; calls = new Map(); orders = new Map(); tstate = {}; activity = {}; first = true;
    q('.tTitle').textContent = 'Tische · ' + (m?.name || '');
    q('.tRange').value = range();
    if (!m?.bestellen) { q('.tgrid').innerHTML = ''; q('.tside').innerHTML = '<div class="card warn">Dieses Geschäft hat keine Tischbedienung. Oben ein Restaurant wählen oder im Admin unter „Inhalte“ die Tischbestellung einschalten.</div>'; conn(''); badge(); return; }
    render(); conn('wait');
    es = new EventSource(`${ntfy()}/${chan(m.id)}/sse?since=12h`);
    es.onopen = () => { conn('on'); setTimeout(() => { first = false; }, 1500); };
    es.onerror = () => conn('off');
    es.onmessage = ev => { try { handle(JSON.parse(JSON.parse(ev.data).message || '{}')); } catch (e) {} };
  }
  const okTable = t => /^[A-Za-z0-9-]{1,10}$/.test(t || '');
  function touch(t, ts) { if (!activity[t] || activity[t] < ts) activity[t] = ts; }
  async function handle(j) {
    if (j.typ === 'tisch') {
      if (!okTable(j.tisch)) return;
      const cur = tstate[j.tisch];
      if (!cur || cur.ts <= j.ts) tstate[j.tisch] = { belegt: !!j.belegt, von: j.von || '', ts: j.ts || Date.now() };
      return render();
    }
    if (j.typ === 'rufstatus') {
      const c = calls.get(j.id); if (!c) return;
      const rank = { offen: 0, unterwegs: 1, erledigt: 2 };
      if (rank[j.status] == null || rank[j.status] < (rank[c.status] ?? 3)) return;
      c.status = j.status; c.von = j.von || c.von || ''; c[j.status === 'erledigt' ? 'doneTs' : 'workTs'] = j.ts || Date.now();
      return render();
    }
    if (j.typ === 'status') { const o = orders.get(j.id); if (o) { o.status = j.status; render(); } return; }
    if (j.marke !== S.shop || !okTable(j.tisch)) return;
    const exp = await sign(S.shop, j.tisch);
    const check = exp == null ? 'u' : exp === j.k ? 'y' : 'n';
    if (check === 'n') return;
    if (j.typ === 'bestellung' && !orders.has(j.id)) { orders.set(j.id, { id: j.id, tisch: j.tisch, ts: j.ts, status: 'gesendet' }); touch(j.tisch, j.ts); return render(); }
    if (j.typ === 'ruf' && CALL_TXT[j.art] && !calls.has(j.id)) {
      for (const c of calls.values()) if (c.tisch === j.tisch && c.status === 'offen' && c.ts < j.ts) c.status = 'ersetzt';
      calls.set(j.id, { ...j, status: 'offen', check }); touch(j.tisch, j.ts);
      render();
      if (!first && Date.now() - j.ts < 15 * 60000) {
        beep();
        if (document.hidden && 'Notification' in window && Notification.permission === 'granted') try { new Notification(`Tisch ${j.tisch}: ${CALL_TXT[j.art]}`, { icon: 'icons/icon-192.png', tag: 'call-' + j.id }); } catch (e) {}
      }
    }
  }
  const myName = () => (q('.tName').value || read('staffName', '') || '').trim().slice(0, 20);
  async function post(antwort, body) {
    const r1 = antwort ? await fetch(`${ntfy()}/${antwort}`, { method: 'POST', body }) : { ok: true };
    const r2 = await fetch(`${ntfy()}/${chan(S.shop)}`, { method: 'POST', body, headers: { Priority: 'min' } });
    if (!r1.ok || !r2.ok) throw new Error('send');
  }
  async function setCall(id, status) {
    const c = calls.get(id); if (!c) return;
    const name = myName();
    if (status === 'unterwegs' && !name) { const n = q('.tName'); n.focus(); n.classList.add('need'); setTimeout(() => n.classList.remove('need'), 1600); }
    const prev = { status: c.status, von: c.von }, ts = Date.now();
    c.status = status; c.von = name || c.von || ''; c[status === 'erledigt' ? 'doneTs' : 'workTs'] = ts; render();
    try { await post(c.antwort, JSON.stringify({ typ: 'rufstatus', id, status, von: c.von, ts })); }
    catch (e) { Object.assign(c, prev); render(); alert('Konnte nicht gesendet werden. Bitte Internetverbindung prüfen.'); }
  }
  async function setTable(t, belegt) {
    const prev = tstate[t], ts = Date.now();
    tstate[t] = { belegt, von: myName(), ts }; render();
    try { await post(null, JSON.stringify({ typ: 'tisch', tisch: t, belegt, von: myName(), ts })); }
    catch (e) { if (prev) tstate[t] = prev; else delete tstate[t]; render(); alert('Konnte nicht gesendet werden. Bitte Internetverbindung prüfen.'); }
  }

  const openCalls = () => [...calls.values()].filter(c => (c.status === 'offen' || c.status === 'unterwegs') && Date.now() - c.ts < CALL_MAX).sort((a, b) => a.ts - b.ts);
  // besetzt seit … oder null (frei)
  function occupied(t) {
    const s = tstate[t], act = activity[t];
    if (s && s.belegt) return { since: s.ts, von: s.von };
    if (act && Date.now() - act < ORDER_MAX && (!s || act > s.ts)) return { since: act, auto: true };
    return null;
  }
  function badge() { const n = openCalls().filter(c => c.status === 'offen').length; onBadge?.(n); }

  function tableSheet(t) {
    focus = t; render();
    const oc = occupied(t), cs = openCalls().filter(c => c.tisch === t), s = tstate[t];
    const d = document.createElement('div'); d.className = 'sheet';
    d.innerHTML = `<div class="sheet-in tsheet" role="dialog" aria-modal="true" aria-label="Tisch ${esc(t)}">
      <h3>Tisch ${esc(t)}</h3>
      <p class="muted">${oc ? `Besetzt seit ${esc(hm(oc.since))}${oc.auto ? ' (Bestellung/Ruf)' : oc.von ? ' · ' + esc(oc.von) : ''}` : `Frei${s && !s.belegt && s.von ? ' · freigegeben von ' + esc(s.von) + ' um ' + esc(hm(s.ts)) : ''}`}</p>
      <div class="tchoice"><button class="btn${oc ? ' occ on' : ' occ'}" data-set="1">Besetzt</button><button class="btn${oc ? ' free' : ' free on'}" data-set="0">Frei</button></div>
      ${cs.map(c => `<div class="rc ${c.status === 'unterwegs' ? 'work' : c.art === 'kellner' ? 'ruf' : 'bill'}"><div class="rt">${c.art === 'kellner' ? '🛎' : '🧾'} ${esc(CALL_TXT[c.art])} · ${esc(hm(c.ts))}</div>${c.status === 'unterwegs' ? `<small>In Bearbeitung${c.von ? ' von <b>' + esc(c.von) + '</b>' : ''}</small>` : ''}<div class="row">${c.status === 'offen' ? `<button class="btn blue" data-c="unterwegs" data-id="${esc(c.id)}">Übernehmen</button>` : ''}<button class="btn ok" data-c="erledigt" data-id="${esc(c.id)}">Erledigt</button></div></div>`).join('')}
      <button class="btn ghost" type="button" data-close>Schließen</button></div>`;
    const close = () => { d.remove(); focus = null; render(); };
    d.addEventListener('click', e => {
      if (e.target === d || e.target.closest('[data-close]')) return close();
      const b = e.target.closest('[data-set],[data-c]'); if (!b) return;
      if (b.dataset.set != null) setTable(t, b.dataset.set === '1'); else setCall(b.dataset.id, b.dataset.c);
      close();
    });
    document.body.appendChild(d);
  }

  function render() {
    if (!root || !brand(S.shop)?.bestellen) return;
    const tbs = tablesFrom(q('.tRange').value || range());
    const open = openCalls(), byT = {};
    open.forEach(c => { (byT[c.tisch] ||= []).push(c); });
    const ordT = {};
    [...orders.values()].filter(o => (o.status === 'gesendet' || o.status === 'angenommen') && Date.now() - o.ts < ORDER_MAX).forEach(o => { ordT[o.tisch] = (ordT[o.tisch] || 0) + 1; });
    let nOcc = 0;
    q('.tgrid').innerHTML = tbs.map(tb => {
      const cs = byT[tb] || [], c = cs.find(x => x.status === 'offen') || cs[0], oc = occupied(tb);
      if (oc || c) nOcc++;
      const cls = c ? (c.status === 'unterwegs' ? 'work' : c.art === 'kellner' ? 'ruf' : 'bill') : ordT[tb] ? 'ord' : oc ? 'occ' : '';
      const lbl = c ? (c.status === 'unterwegs' ? (c.von ? '→ ' + c.von : 'in Arbeit') : c.art === 'kellner' ? 'Kellner!' : c.art === 'bar' ? 'Rechnung bar' : 'Rechnung Karte')
        : ordT[tb] ? `${ordT[tb]} Bestellung${ordT[tb] > 1 ? 'en' : ''}` : oc ? `besetzt ${hm(oc.since)}` : 'frei';
      return `<button class="tt ${cls}${oc || c ? ' busy' : ''}${focus === tb ? ' focus' : ''}" data-tt="${esc(tb)}" aria-label="Tisch ${esc(tb)}: ${esc(lbl)}"><b>${esc(tb)}</b><small>${esc(lbl)}</small></button>`;
    }).join('');
    q('.tsum').textContent = `${nOcc} besetzt · ${tbs.length - nOcc} frei`;
    const done = [...calls.values()].filter(c => c.status === 'erledigt').sort((a, b) => (b.doneTs || 0) - (a.doneTs || 0)).slice(0, 8);
    const nOpen = open.filter(c => c.status === 'offen').length;
    q('.tside').innerHTML = `<h3>Rufe${nOpen ? ` <span class="cnt">${nOpen} offen</span>` : ''}</h3>` +
      (open.length ? open.map(c => `<article class="rc ${c.status === 'unterwegs' ? 'work' : c.art === 'kellner' ? 'ruf' : 'bill'}${focus === c.tisch ? ' focus' : ''}">
        <div class="rh"><b>Tisch ${esc(c.tisch)}</b><span>${esc(hm(c.ts))}</span></div>
        <div class="rt">${c.art === 'kellner' ? '🛎' : '🧾'} ${esc(CALL_TXT[c.art])}</div>
        <small>${c.status === 'unterwegs' ? `In Bearbeitung${c.von ? ` von <b>${esc(c.von)}</b>` : ''} · ${esc(ago(c.workTs || c.ts))}` : `Wartet ${esc(ago(c.ts).replace('vor ', 'seit '))}`}${c.check === 'u' ? ' · QR nicht geprüft' : ''}</small>
        <div class="row">${c.status === 'offen' ? `<button class="btn blue" data-tw="${esc(c.id)}">Übernehmen</button>` : ''}<button class="btn ok" data-td="${esc(c.id)}">Erledigt</button></div>
        ${c.art !== 'kellner' ? `<button class="btn sm free" data-tdf="${esc(c.id)}">Bezahlt · Tisch frei</button>` : ''}</article>`).join('')
        : '<div class="rnone">✓ Keine offenen Rufe</div>') +
      (done.length ? `<h4>Zuletzt erledigt</h4><ul class="rdone">${done.map(c => `<li><b>Tisch ${esc(c.tisch)}</b> ${esc(CALL_TXT[c.art])}<span>${esc(hm(c.doneTs || c.ts))}${c.von ? ' · ' + esc(c.von) : ''}</span></li>`).join('')}</ul>` : '');
    badge();
  }
  const stop = () => { es?.close(); es = null; };
  GB.tische = { mount, connect, render, stop };
})();
