/* =====================================================================
   AUTOPARCO CASARANO - schermo TV (solo visualizzazione) e accesso con QR
   - Il QR porta il volontario direttamente al modulo di prenotazione,
     senza password (accede con l'utente "qr", che ha i permessi dei Volontari).
   - Sulla TV (indirizzo con ?tv=1) si vede a tutto schermo lo stato dei mezzi,
     i servizi di oggi e domani e il QR per prenotare. Si aggiorna da sola.
   ===================================================================== */
'use strict';

const EMAIL_QR = 'qr@autoparco.local';
const LIB_QR = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js';
const parametri = new URLSearchParams(location.search);
if (parametri.get('tv') === '1') localStorage.setItem('autoparco-tv', '1');
if (parametri.get('tv') === '0') localStorage.removeItem('autoparco-tv');
const modoTV = () => localStorage.getItem('autoparco-tv') === '1';

PAGINE.push({ id: 'tv', t: '📺 Schermo TV', tutti: true });

document.head.insertAdjacentHTML('beforeend', `<style>
  body.tv #topbar, body.tv #menu { display: none !important; }
  body.tv main { max-width: none; width: 100%; margin: 0; padding: 2vh 2vw; box-sizing: border-box; }
  body.tv { background: #fff; overflow: hidden; }
  .tv-schermo { display: grid; grid-template-columns: minmax(0, 1fr) 30vw; gap: 2vw; height: 96vh; width: 100%; }
  .tv-sx { display: flex; flex-direction: column; gap: 2vh; min-height: 0; }
  .tv-testa { display: flex; justify-content: space-between; align-items: baseline; border-bottom: .6vh solid var(--rosso); padding-bottom: 1vh; }
  .tv-testa h1 { margin: 0; color: var(--rosso); font-size: 4.2vh; }
  .tv-testa .data { font-size: 2.6vh; color: var(--testo-2); text-transform: capitalize; }
  .tv-mezzi { display: grid; grid-template-columns: repeat(auto-fit, minmax(14vw, 1fr)); gap: 1.2vw; }
  .tv-mezzi .mezzo { min-height: 15vh; border-radius: 1.6vh; padding: 1.6vh 1.2vw; }
  .tv-mezzi .nome { font-size: 3vh; } .tv-mezzi .stato { font-size: 2.4vh; } .tv-mezzi .info { font-size: 1.9vh; }
  .tv-servizi { flex: 1; min-height: 0; overflow: hidden; display: grid; grid-template-columns: 1fr 1fr; gap: 1.2vw; }
  .tv-giorno { border: .25vh solid var(--bordo); border-radius: 1.6vh; overflow: hidden; display: flex; flex-direction: column; }
  .tv-giorno .tit { background: var(--rosso); color: #fff; font-weight: 800; font-size: 2.6vh; padding: 1vh 1vw; text-transform: capitalize; }
  .tv-giorno .righe { overflow: hidden; }
  .tv-riga { display: flex; gap: 1vw; padding: 1vh 1vw; border-bottom: .15vh solid var(--bordo); font-size: 2.2vh; }
  .tv-riga .ora { min-width: 9vw; font-weight: 800; font-variant-numeric: tabular-nums; }
  .tv-riga .m { color: var(--blu); font-weight: 700; }
  .tv-dx { background: var(--rosso); color: #fff; border-radius: 2vh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2vh; padding: 3vh 2vw; text-align: center; }
  .tv-dx .orologio { font-size: 9vh; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1; }
  .tv-dx .qr { background: #fff; padding: 1.5vh; border-radius: 1.5vh; width: 24vw; max-width: 46vh; }
  .tv-dx .qr svg { width: 100%; height: auto; display: block; }
  .tv-dx .inv { font-size: 3.2vh; font-weight: 800; } .tv-dx .sub { font-size: 2.1vh; opacity: .95; }
  .qr-anteprima { background: #fff; border: 1px solid var(--bordo); border-radius: 12px; padding: 10px; width: 220px; }
  .qr-anteprima svg { width: 100%; height: auto; display: block; }
</style>`);

/* ---------------- accesso dal QR ---------------- */
async function accessoDaQR() {
  const codice = parametri.get('accesso');
  if (!codice) return false;
  const pulisci = () => history.replaceState(null, '', location.pathname + (modoTV() ? '#tv' : '#prenota'));
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    const { error } = await sb.auth.signInWithPassword({ email: EMAIL_QR, password: codice });
    if (error) { pulisci(); toast('Codice QR non più valido: chiedi il nuovo QR al responsabile', true); return false; }
  }
  pulisci();
  S.homeVista = true;
  await avvia();
  return true;
}

async function linkQR() {
  try {
    const codice = await q(sb.rpc('codice_qr'));
    if (!codice) return null;
    return `${location.origin}${location.pathname}?accesso=${encodeURIComponent(codice)}#prenota`;
  } catch { return null; }
}
async function svgQR(testo, cella = 6) {
  try {
    await caricaScript(LIB_QR);
    const qr = qrcode(0, 'M'); qr.addData(testo); qr.make();
    return qr.createSvgTag({ cellSize: cella, margin: 2, scalable: true });
  } catch { return '<div style="color:#333;padding:20px">QR non disponibile (manca la connessione)</div>'; }
}

/* ---------------- pagina TV ---------------- */
VISTE.tv = async () => {
  document.body.classList.add('tv');
  const ora = new Date(), oggi = oggi0(), dopodomani = addGiorni(oggi, 2);
  const [cal, attivita, link] = await Promise.all([
    q(sb.rpc('calendario', { p_da: oggi.toISOString(), p_a: dopodomani.toISOString() })),
    q(sb.from('attivita_gaia').select('*').eq('annullata', false).lt('inizio', dopodomani.toISOString()).gt('fine', oggi.toISOString()).order('inizio')),
    linkQR()
  ]);

  const adesso = cal.filter(c => c.stato === 'approvata' && new Date(c.inizio) <= ora && new Date(c.fine) > ora);
  const schede = S.mezzi.map(m => {
    let cls = 'st-disponibile', st = 'Disponibile', info = '';
    const uso = adesso.find(c => c.mezzo_id === m.id);
    if (m.stato === 'fuori_servizio') { cls = 'st-fuori'; st = 'Fuori servizio'; }
    else if (uso) { cls = 'st-servizio'; st = 'In servizio'; info = 'Rientro ' + fOra(uso.fine); }
    else {
      const p = cal.filter(c => c.mezzo_id === m.id && c.stato === 'approvata' && new Date(c.inizio) > ora)[0];
      info = p ? 'Esce ' + (stessoGiorno(p.inizio, ora) ? 'alle ' : 'domani ') + fOra(p.inizio) : 'Nessuna uscita in programma';
    }
    return `<div class="mezzo ${cls}"><div class="nome">${esc(m.nome)}</div><div><div class="stato">${st}</div><div class="info">${esc(info)}</div></div></div>`;
  }).join('');

  const giorno = (g) => {
    const fine = addGiorni(g, 1), righe = [];
    attivita.filter(x => new Date(x.inizio) < fine && new Date(x.fine) > g).forEach(x => {
      const mezzi = cal.filter(c => c.attivita_gaia_id === x.id && c.stato === 'approvata').map(c => nomeMezzo(c.mezzo_id));
      righe.push({ t: new Date(x.inizio), html: `<div class="tv-riga"><div class="ora">${fOra(x.inizio)}–${fOra(x.fine)}</div>
        <div>${esc(x.titolo)}${mezzi.length ? ` · <span class="m">${esc(mezzi.join(', '))}</span>` : ''}</div></div>` });
    });
    cal.filter(c => c.stato === 'approvata' && !c.attivita_gaia_id && new Date(c.inizio) < fine && new Date(c.fine) > g).forEach(c => {
      righe.push({ t: new Date(c.inizio), html: `<div class="tv-riga"><div class="ora">${fOra(c.inizio)}–${fOra(c.fine)}</div>
        <div><span class="m">${esc(nomeMezzo(c.mezzo_id))}</span> occupato</div></div>` });
    });
    righe.sort((a, b) => a.t - b.t);
    return `<div class="tv-giorno"><div class="tit">${stessoGiorno(g, ora) ? 'Oggi' : 'Domani'} · ${fGiorno(g)}</div>
      <div class="righe">${righe.map(r => r.html).join('') || '<div class="tv-riga">Nessun servizio</div>'}</div></div>`;
  };

  const esci = modoTV() ? '' : '<a class="btn sec piccolo" href="#calendario" style="position:fixed;bottom:12px;left:12px;z-index:5;opacity:.85">← Esci dalla vista TV</a>';
  $('#app').innerHTML = `${esci}
    <div class="tv-schermo">
      <div class="tv-sx">
        <div class="tv-testa"><h1>Autoparco Casarano</h1><div class="data">${fGiorno(ora)}</div></div>
        <div class="tv-mezzi">${schede}</div>
        <div class="tv-servizi">${giorno(oggi)}${giorno(addGiorni(oggi, 1))}</div>
      </div>
      <div class="tv-dx">
        <div class="orologio" id="tvOra">${fOra(ora)}</div>
        ${link ? `<div class="qr">${await svgQR(link)}</div>
          <div class="inv">📱 Inquadra per prenotare un mezzo</div>
          <div class="sub">Si apre la pagina per la richiesta del mezzo</div>`
        : '<div class="sub">QR non ancora configurato: impostalo da Impostazioni (profilo Master)</div>'}
      </div>
    </div>`;
};

// orologio e aggiornamento automatico della TV
setInterval(() => { const o = $('#tvOra'); if (o) o.textContent = fOra(new Date()); }, 15000);
setInterval(() => { if (location.hash === '#tv' && $('#modal').hidden) render(); }, 60000);

// fuori dalla pagina TV si torna all'aspetto normale
const renderTV = () => { if (location.hash !== '#tv') document.body.classList.remove('tv'); };
window.addEventListener('hashchange', renderTV);

// sulla TV si resta sempre sulla pagina TV
const homeOriginale = VISTE.home;
VISTE.home = async () => {
  if (modoTV()) { location.hash = '#tv'; return; }
  return homeOriginale();
};

/* ---------------- impostazioni del QR (solo master) ---------------- */
const impostazioniOriginali = VISTE.impostazioni;
VISTE.impostazioni = async () => {
  await impostazioniOriginali();
  const imp = await q(sb.from('impostazioni').select('*').eq('chiave', 'qr_codice'));
  const codice = imp[0] ? imp[0].valore : '';
  const link = codice ? `${location.origin}${location.pathname}?accesso=${encodeURIComponent(codice)}#prenota` : '';
  const linkTV = codice ? `${location.origin}${location.pathname}?tv=1&accesso=${encodeURIComponent(codice)}` : '';
  $('#app').insertAdjacentHTML('beforeend', `
    <div class="card"><b>QR per prenotare senza password</b>
      <p class="muted">Inserisci la stessa password che hai dato all'utente <b>${EMAIL_QR}</b> su Supabase.
      Chi inquadra il QR entra come Volontario e arriva al modulo di prenotazione. Le richieste vanno comunque approvate.
      Per rendere inutilizzabile un vecchio QR basta cambiare quella password e aggiornarla qui.</p>
      <form id="fQR"><label class="campo">Codice del QR<input type="password" name="codice" value="${esc(codice)}" autocomplete="off"></label>
        <button class="btn piccolo">Salva codice</button></form>
      ${link ? `<div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center;margin-top:12px">
        <div class="qr-anteprima" id="qrAnteprima"></div>
        <div><button class="btn piccolo" id="stampaQR">🖨️ Stampa il QR</button>
          <p class="muted" style="max-width:420px">Per la TV apri nel suo browser questo indirizzo (una volta sola, poi resta):<br>
          <code style="word-break:break-all">${esc(linkTV)}</code></p></div></div>` : ''}
    </div>`);
  $('#fQR').onsubmit = async e => {
    e.preventDefault();
    try {
      await q(sb.from('impostazioni').upsert({ chiave: 'qr_codice', valore: e.target.codice.value.trim() }));
      toast('Codice del QR salvato'); render();
    } catch (err) { errore(err); }
  };
  if (link) {
    const svg = await svgQR(link);
    $('#qrAnteprima').innerHTML = svg;
    $('#stampaQR').onclick = () => {
      const w = window.open('', '_blank');
      w.document.write(`<html><head><title>QR Autoparco Casarano</title></head><body style="font-family:sans-serif;text-align:center;padding:40px">
        <h1 style="color:#c62828">Autoparco Casarano</h1><h2>Inquadra per prenotare un mezzo</h2>
        <div style="width:420px;margin:30px auto">${svg.replace('<svg ', '<svg width="420" height="420" ')}</div>
        <p>Si apre il modulo di richiesta. La richiesta sarà approvata dal responsabile.</p></body></html>`);
      w.document.close(); w.focus(); setTimeout(() => w.print(), 400);
    };
  }
};

/* ---------------- partenza ---------------- */
(async () => {
  if (await accessoDaQR()) return;
  if (S.ruolo) { if (modoTV()) location.hash = '#tv'; render(); }
})();
