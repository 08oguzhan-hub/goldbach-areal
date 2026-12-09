// Gemeinsame Bausteine für personal.html und admin.html.
window.GB = (() => {
  const OWNER = '08oguzhan-hub', REPO = 'goldbach-areal', PATH = 'data.json', BRANCH = 'main';
  const API = `https://api.github.com/repos/${OWNER}/${REPO}/contents/${PATH}`;
  const DATA_URLS = [`https://raw.githubusercontent.com/${OWNER}/${REPO}/${BRANCH}/${PATH}`, 'data.json'];
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const eur = v => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(v || 0);
  const store = (k, v) => { try { localStorage.setItem('gbp-' + k, JSON.stringify(v)); } catch (e) {} };
  const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem('gbp-' + k)); return v ?? d; } catch (e) { return d; } };
  const today = () => new Date().toISOString().slice(0, 10);
  const rid = (n = 6) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');

  const S = { D: null, sha: null, shop: read('shop', ''), token: read('token', '') };
  const brand = id => S.D?.marken.find(m => m.id === id);
  const ntfy = () => (S.D.bestellung?.server || 'https://ntfy.sh').replace(/\/$/, '');
  const chan = s => `${S.D.bestellung?.kanal || 'goldbach'}-${s}`;

  async function getJSON(u, opt = {}) {
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 10000);
    try { const r = await fetch(u, { cache: 'no-store', signal: ac.signal, ...opt }); const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.message || 'HTTP ' + r.status); e.status = r.status; throw e; } return j; }
    finally { clearTimeout(to); }
  }
  const gh = (u, opt = {}) => getJSON(u, { ...opt, headers: { Accept: 'application/vnd.github+json', ...(S.token ? { Authorization: 'Bearer ' + S.token } : {}), ...(opt.headers || {}) } });
  const b64dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), c => c.charCodeAt(0)));
  const b64enc = s => { const b = new TextEncoder().encode(s); let x = ''; for (let i = 0; i < b.length; i += 0x8000) x += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(x); };

  async function loadData() {
    if (S.token) { try { const j = await gh(`${API}?ref=${BRANCH}`); S.sha = j.sha; S.D = JSON.parse(b64dec(j.content)); return; } catch (e) { if (e.status !== 404) console.warn(e); } }
    for (const u of DATA_URLS) { try { const d = await getJSON(u + '?t=' + Date.now()); if (d && d.marken) { S.D = d; return; } } catch (e) {} }
    throw new Error('Daten nicht ladbar');
  }
  async function saveData(message) {
    S.D.geaendert = today();
    try { const cur = await gh(`${API}?ref=${BRANCH}`); S.sha = cur.sha; } catch (e) { if (e.status !== 404) throw e; S.sha = null; }
    const j = await gh(API, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, content: b64enc(JSON.stringify(S.D, null, 2) + '\n'), branch: BRANCH, ...(S.sha ? { sha: S.sha } : {}) }) });
    S.sha = j.content.sha;
  }
  async function checkToken() {
    if (!S.token) return [false, 'Kein Schlüssel gespeichert.'];
    try { const j = await gh(`https://api.github.com/repos/${OWNER}/${REPO}`); return j.permissions?.push ? [true, '✓ Schlüssel gültig, Speichern möglich.'] : [false, 'Schlüssel gültig, aber ohne Schreibrecht.']; }
    catch (e) { return [false, 'Schlüssel ungültig: ' + e.message]; }
  }

  // Tisch-Schlüssel: QR-Code enthält HMAC-SHA256(geheimnis, "marke|tisch"), gekürzt auf 16 Hex-Zeichen.
  const secret = id => read('secret-' + id, '');
  const setSecret = (id, v) => store('secret-' + id, v);
  async function sign(id, table, sec = secret(id)) {
    if (!sec || !crypto.subtle) return null;
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(sec), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}|${table}`)));
    return Array.from(sig.slice(0, 8), b => b.toString(16).padStart(2, '0')).join('');
  }

  // Tischangabe „1-70“ oder „1,2,5,T1“ → Liste
  function tablesFrom(s) {
    const out = [];
    for (const part of String(s || '').split(',').map(x => x.trim()).filter(Boolean)) {
      const r = part.match(/^(\d+)\s*-\s*(\d+)$/);
      if (r) { for (let i = +r[1]; i <= +r[2] && out.length < 200; i++) out.push(String(i)); }
      else if (/^[A-Za-z0-9-]{1,10}$/.test(part)) out.push(part);
    }
    return [...new Set(out)];
  }

  // Geschäfts-Auswahl oben und Reiter unten.
  function fillShops(filter = () => true, onChange) {
    const list = S.D.marken.filter(filter);
    $('shop').innerHTML = list.map(m => `<option value="${esc(m.id)}">${esc(m.emoji)} ${esc(m.name)}</option>`).join('');
    if (!list.some(m => m.id === S.shop)) S.shop = (list[0] || S.D.marken[0]).id;
    $('shop').value = S.shop;
    $('shop').onchange = () => { S.shop = $('shop').value; store('shop', S.shop); onChange?.(); };
  }
  function tabs(onShow, key) {
    const show = v => {
      document.querySelectorAll('.view').forEach(s => s.hidden = s.id !== v);
      document.querySelectorAll('.tabs button').forEach(b => b.dataset.v === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
      store(key, v); onShow?.(v);
    };
    document.querySelector('.tabs').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) show(b.dataset.v); });
    const first = document.querySelector('.tabs [data-v]').dataset.v, saved = read(key, first);
    show($(saved) ? saved : first);
    return show;
  }


  // „App installieren“: Android/Chrome/Edge zeigen den echten Dialog, iPhone/iPad bekommen eine Anleitung.
  let installEv = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEv = e; });
  function install(btn, name) {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (!btn || standalone) return;
    btn.hidden = false;
    addEventListener('appinstalled', () => { btn.hidden = true; });
    btn.addEventListener('click', async () => {
      if (installEv) { installEv.prompt(); try { await installEv.userChoice; } catch (e) {} installEv = null; return; }
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const d = document.createElement('div'); d.className = 'sheet';
      d.innerHTML = `<div class="sheet-in" role="dialog" aria-modal="true" aria-label="App installieren"><h3>„${esc(name)}“ als App</h3>
        ${ios ? `<ol><li>Diese Seite in <b>Safari</b> öffnen.</li><li>Unten auf das <b>Teilen-Symbol</b> tippen (Quadrat mit Pfeil nach oben).</li><li><b>„Zum Home-Bildschirm“</b> wählen und „Hinzufügen“ tippen.</li></ol>`
        : `<ol><li><b>Android:</b> oben rechts im Chrome-Menü <b>⋮</b> auf <b>„App installieren“</b> bzw. „Zum Startbildschirm hinzufügen“ tippen.</li><li><b>Computer:</b> in Chrome oder Edge rechts in der Adressleiste auf das <b>Installieren-Symbol</b> klicken.</li></ol>`}
        <p class="muted">Danach liegt das Symbol auf dem Startbildschirm und öffnet die Seite mit einem Tipp, ohne Browserleiste.</p>
        <button class="btn gold" type="button">Verstanden</button></div>`;
      d.addEventListener('click', e => { if (e.target === d || e.target.closest('button')) d.remove(); });
      document.body.appendChild(d);
    });
  }

  return { install, $, esc, eur, store, read, today, rid, S, brand, ntfy, chan, loadData, saveData, checkToken, secret, setSecret, sign, tablesFrom, fillShops, tabs };
})();
