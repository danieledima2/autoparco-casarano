/* =====================================================================
   AUTOPARCO CASARANO - applicazione
   ===================================================================== */
'use strict';

const sb = supabase.createClient(CONFIG.url, CONFIG.key, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'autoparco-sessione' }
});

const S = { ruolo: null, mezzi: [], impostazioni: {}, giorno: oggi0(), inAttesa: 0 };
const QUALIFICHE_BASE = ['Volontario', 'Autista', 'Soccorritore', 'Operatore Emergenza', 'Consigliere', 'Presidente'];
const TIPOLOGIE = ['🚑 Servizio sanitario', '🚨 Emergenza/assistenza', '🎪 Manifestazione/evento', '🧑‍🏫 Formazione',
  '📦 Logistica', '🏥 Trasporto', '🛠️ Manutenzione', '🏢 Attività istituzionale', '🚗 Trasferimento mezzo', 'Altro'];
const CONTROLLI = ['⛽ Rifornimento carburante', '🛢️ Controllo livello olio motore', '💧 Controllo liquido refrigerante',
  '💦 Controllo liquido lavavetri', '🛞 Controllo pressione pneumatici', '🛞 Controllo stato pneumatici',
  '🔋 Controllo batteria', '💡 Controllo luci', '🚨 Controllo dispositivi di emergenza', '🧯 Controllo estintore', '🔧 Altro'];
const TIPI_SCADENZA = { revisione: 'Revisione', tagliando: 'Tagliando', gomme: 'Cambio gomme', estintore: 'Estintore' };
const NOMI_RUOLO = { master: 'Master', consiglio: 'Consiglio Direttivo', volontari: 'Volontari' };

/* ---------------- utilità ---------------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gestore = () => S.ruolo === 'master' || S.ruolo === 'consiglio';
const master = () => S.ruolo === 'master';
function oggi0() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }
function addGiorni(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
const fData = d => new Date(d).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
const fOra = d => new Date(d).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
const fDataOra = d => fData(d) + ' ' + fOra(d);
const fGiorno = d => new Date(d).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
function stessoGiorno(a, b) { a = new Date(a); b = new Date(b); return a.toDateString() === b.toDateString(); }
function intervallo(i, f) {
  return stessoGiorno(i, f) ? `${fOra(i)}–${fOra(f)}` : `${fData(i).slice(0, 5)} ${fOra(i)} → ${fData(f).slice(0, 5)} ${fOra(f)}`;
}
function locale(dt) { // Date -> valore per <input type=datetime-local>
  const d = new Date(dt); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16);
}
const nomeMezzo = id => (S.mezzi.find(m => m.id === id) || {}).nome || '?';
const nomeCompleto = p => [p.nome, p.cognome].filter(Boolean).join(' ') || (p.origine === 'volontari' ? 'Volontario' : NOMI_RUOLO[p.origine] || '');

function toast(msg, err = false) {
  const t = $('#toast'); t.textContent = msg; t.className = err ? 'err' : ''; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => t.hidden = true, err ? 6000 : 3000);
}
function errore(e) { console.error(e); toast((e && e.message) || 'Si è verificato un errore', true); }
async function q(promessa) { const { data, error } = await promessa; if (error) throw error; return data; }

function apriModal(html) { $('#modalBody').innerHTML = html; $('#modal').hidden = false; }
function chiudiModal() { $('#modal').hidden = true; $('#modalBody').innerHTML = ''; }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') chiudiModal(); });

/* ---------------- WhatsApp ---------------- */
function numeroWa(tel) {
  let n = String(tel || '').replace(/\D/g, '');
  if (n.startsWith('00')) n = n.slice(2);
  if (n.length <= 10 && n.startsWith('3')) n = '39' + n;
  return n;
}
function linkWa(p, tipo) {
  const m = nomeMezzo(p.mezzo_id) + (p.collegati && p.collegati.length ? ' + ' + p.collegati.join(' + ') : '');
  const quando = stessoGiorno(p.inizio, p.fine)
    ? `il ${fData(p.inizio)} dalle ${fOra(p.inizio)} alle ${fOra(p.fine)}`
    : `dal ${fDataOra(p.inizio)} al ${fDataOra(p.fine)}`;
  let t = `Ciao ${p.nome || ''}, `;
  if (tipo === 'approvata') {
    t += `la tua richiesta del mezzo ${m} ${quando} è stata APPROVATA ✅.`;
    if (S.impostazioni.codice_armadietto) t += `\nCodice armadietto chiavi: ${S.impostazioni.codice_armadietto}`;
  } else if (tipo === 'rifiutata') {
    t += `la tua richiesta del mezzo ${m} ${quando} NON è stata approvata.`;
    if (p.motivo_rifiuto) t += `\nMotivo: ${p.motivo_rifiuto}`;
  } else if (tipo === 'annullata') {
    t += `la prenotazione del mezzo ${m} ${quando} è stata ANNULLATA come richiesto.`;
  }
  t += '\nAutoparco Casarano';
  return `https://wa.me/${numeroWa(p.telefono)}?text=${encodeURIComponent(t)}`;
}
function bottoneWa(p, tipo) {
  if (!p.telefono) return '';
  return `<a class="btn wa piccolo" target="_blank" rel="noopener" href="${esc(linkWa(p, tipo))}">💬 Avvisa su WhatsApp</a>`;
}

/* =====================================================================
   ACCESSO
   ===================================================================== */
const schermoSede = () => !!localStorage.getItem('autoparco-sede');

async function caricaRuolo() {
  S.ruolo = await q(sb.rpc('mio_ruolo'));
  if (!S.ruolo) throw new Error('Questo utente non ha un profilo assegnato');
}

function mostraLogin(soloGestori = false) {
  $('#topbar').hidden = true; $('#menu').hidden = true;
  let scelto = soloGestori ? 'master' : 'volontari';
  const profili = soloGestori ? ['master', 'consiglio'] : ['volontari', 'consiglio', 'master'];
  $('#app').innerHTML = `
    <div class="login">
      <h1>Autoparco Casarano</h1>
      <p class="muted" style="text-align:center">Scegli il profilo e inserisci la password</p>
      <div class="profili" style="grid-template-columns:repeat(${profili.length},1fr)">
        ${profili.map(p => `<button type="button" data-p="${p}">${NOMI_RUOLO[p]}</button>`).join('')}
      </div>
      <form id="fLogin">
        <label class="campo">Password<input type="password" id="pw" autocomplete="current-password" required></label>
        <label id="rigaSede" class="scelte" style="margin:8px 0"><label><input type="checkbox" id="sede">
          Questo è lo <b>schermo in sede</b> (resta sempre aperto sui Volontari)</label></label>
        <button class="btn grande">Entra</button>
        ${soloGestori ? '<button type="button" class="btn sec" id="annullaLogin" style="width:100%">Torna ai Volontari</button>' : ''}
      </form>
    </div>`;
  const seleziona = p => {
    scelto = p;
    $$('.profili button').forEach(b => b.classList.toggle('sel', b.dataset.p === p));
    $('#rigaSede').hidden = soloGestori || p !== 'volontari';
  };
  $$('.profili button').forEach(b => b.onclick = () => { seleziona(b.dataset.p); $('#pw').focus(); });
  seleziona(scelto);
  if (soloGestori) $('#annullaLogin').onclick = () => entraVolontari();
  $('#fLogin').onsubmit = async e => {
    e.preventDefault();
    const pw = $('#pw').value;
    try {
      await q(sb.auth.signInWithPassword({ email: CONFIG.email[scelto], password: pw }));
      if (scelto === 'volontari' && $('#sede').checked) localStorage.setItem('autoparco-sede', pw);
      await avvia();
    } catch (err) {
      toast(err.message && err.message.includes('Invalid') ? 'Password errata' : (err.message || 'Errore di accesso'), true);
    }
  };
}

async function entraVolontari() {
  const pw = localStorage.getItem('autoparco-sede');
  if (!pw) return mostraLogin();
  try {
    await q(sb.auth.signInWithPassword({ email: CONFIG.email.volontari, password: pw }));
    location.hash = '#calendario';
    await avvia();
  } catch (e) {
    localStorage.removeItem('autoparco-sede');
    toast('Password dei Volontari cambiata: inseriscila di nuovo', true);
    mostraLogin();
  }
}

async function esci() {
  await sb.auth.signOut();
  S.ruolo = null;
  if (schermoSede()) return entraVolontari();
  mostraLogin();
}

/* ritorno automatico ai Volontari sullo schermo in sede */
let timerInattivo;
function azzeraInattivita() {
  clearTimeout(timerInattivo);
  if (schermoSede() && gestore()) {
    timerInattivo = setTimeout(() => { chiudiModal(); entraVolontari(); }, CONFIG.minutiInattivita * 60000);
  }
}
['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(ev => document.addEventListener(ev, azzeraInattivita, { passive: true }));

/* =====================================================================
   AVVIO E MENU
   ===================================================================== */
async function avvia() {
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return schermoSede() ? entraVolontari() : mostraLogin();
    await caricaRuolo();
    S.mezzi = await q(sb.from('mezzi').select('*').order('ordine').order('nome'));
    if (gestore()) {
      const imp = await q(sb.from('impostazioni').select('*'));
      S.impostazioni = Object.fromEntries(imp.map(r => [r.chiave, r.valore]));
    }
    $('#topbar').hidden = false; $('#menu').hidden = false;
    $('#ruolo').textContent = NOMI_RUOLO[S.ruolo];
    const bp = $('#btnProfilo');
    if (schermoSede()) {
      bp.textContent = gestore() ? 'Torna ai Volontari' : 'Accedi Master / Consiglio';
      bp.onclick = () => gestore() ? entraVolontari() : mostraLogin(true);
    } else {
      bp.textContent = 'Esci'; bp.onclick = esci;
    }
    azzeraInattivita();
    await aggiornaContatori();
    render();
  } catch (e) { errore(e); mostraLogin(); }
}

const PAGINE = [
  { id: 'calendario', t: 'Calendario', tutti: true },
  { id: 'prenota', t: 'Prenota un mezzo', tutti: true },
  { id: 'guasto', t: 'Segnala guasto', tutti: true },
  { id: 'richieste', t: 'Richieste' },
  { id: 'riepilogo', t: 'Riepilogo generale' },
  { id: 'mezzi', t: 'Mezzi' },
  { id: 'guasti', t: 'Guasti' },
  { id: 'scadenze', t: 'Scadenze' },
  { id: 'impostazioni', t: 'Impostazioni', soloMaster: true }
];

async function aggiornaContatori() {
  if (!gestore()) return;
  const [a, b, g] = await Promise.all([
    sb.from('prenotazioni').select('id', { count: 'exact', head: true }).eq('stato', 'in_attesa').is('collegata_a', null),
    sb.from('prenotazioni').select('id', { count: 'exact', head: true }).eq('richiesta_annullamento', true).is('collegata_a', null).in('stato', ['in_attesa', 'approvata']),
    sb.from('guasti').select('id', { count: 'exact', head: true }).eq('stato', 'aperto')
  ]);
  S.inAttesa = (a.count || 0) + (b.count || 0);
  S.guastiAperti = g.count || 0;
}

function disegnaMenu(attuale) {
  const visibili = PAGINE.filter(p => p.tutti || (gestore() && (!p.soloMaster || master())));
  $('#menu').innerHTML = visibili.map(p => {
    let badge = '';
    if (p.id === 'richieste' && S.inAttesa) badge = `<span class="badge">${S.inAttesa}</span>`;
    if (p.id === 'guasti' && S.guastiAperti) badge = `<span class="badge">${S.guastiAperti}</span>`;
    return `<a href="#${p.id}" class="${p.id === attuale ? 'attivo' : ''}">${p.t}${badge}</a>`;
  }).join('');
}

async function render() {
  if (!S.ruolo) return;
  let pagina = (location.hash || '#calendario').slice(1).split('?')[0];
  const def = PAGINE.find(p => p.id === pagina);
  if (!def || (!def.tutti && !gestore()) || (def.soloMaster && !master())) pagina = 'calendario';
  disegnaMenu(pagina);
  $('#app').innerHTML = '<div class="loading">Caricamento…</div>';
  try { await VISTE[pagina](); } catch (e) { errore(e); $('#app').innerHTML = '<div class="card">Errore nel caricamento. Riprova.</div>'; }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', render);

/* =====================================================================
   VISTE
   ===================================================================== */
const VISTE = {};

/* ---------------- CALENDARIO + STATO MEZZI ---------------- */
VISTE.calendario = async () => {
  const da = S.giorno, a = addGiorni(S.giorno, 7), ora = new Date();
  const [cal, attivita, adesso] = await Promise.all([
    q(sb.rpc('calendario', { p_da: da.toISOString(), p_a: a.toISOString() })),
    q(sb.from('attivita_gaia').select('*').eq('annullata', false).lt('inizio', a.toISOString()).gt('fine', da.toISOString()).order('inizio')),
    q(sb.rpc('calendario', { p_da: ora.toISOString(), p_a: new Date(ora.getTime() + 1000).toISOString() }))
  ]);
  let dettagli = {};
  if (gestore() && cal.length) {
    const righe = await q(sb.from('prenotazioni').select('*').in('id', cal.map(c => c.id)));
    dettagli = Object.fromEntries(righe.map(r => [r.id, r]));
  }

  // stato dei mezzi adesso
  const inServizio = new Set(adesso.filter(c => c.stato === 'approvata').map(c => c.mezzo_id));
  const schede = S.mezzi.map(m => {
    let cls = 'st-disponibile', st = 'Disponibile', info = '';
    if (m.stato === 'fuori_servizio') { cls = 'st-fuori'; st = 'Fuori servizio'; }
    else if (inServizio.has(m.id)) {
      cls = 'st-servizio'; st = 'In servizio';
      const c = adesso.find(x => x.mezzo_id === m.id && x.stato === 'approvata');
      if (c) info = 'Rientro previsto ' + fOra(c.fine);
    } else {
      const pross = cal.filter(c => c.mezzo_id === m.id && c.stato === 'approvata' && new Date(c.inizio) > ora)[0];
      info = pross ? 'Prossima uscita: ' + fGiorno(pross.inizio).split(' ').slice(0, 2).join(' ') + ' ' + fOra(pross.inizio) : 'Nessuna uscita in programma';
    }
    return `<div class="mezzo ${cls}"><div><div class="nome">${esc(m.nome)}</div><div class="info">${esc(m.targa || '')}</div></div>
      <div><div class="stato">${st}</div><div class="info">${esc(info)}</div></div></div>`;
  }).join('');

  // giorni
  let giorni = '';
  for (let i = 0; i < 7; i++) {
    const g = addGiorni(da, i), gFine = addGiorni(g, 1);
    const eventi = [];
    attivita.filter(x => new Date(x.inizio) < gFine && new Date(x.fine) > g).forEach(x => {
      const assegnati = cal.filter(c => c.attivita_gaia_id === x.id && c.stato === 'approvata').map(c => nomeMezzo(c.mezzo_id));
      eventi.push({ t: new Date(x.inizio), html: `
        <div class="evento"><div class="ora">${intervallo(x.inizio, x.fine)}</div><div class="desc">
          <span class="chip gaia">GAIA</span> <b>${esc(x.titolo)}</b>${x.luogo ? ' · ' + esc(x.luogo) : ''}
          <div class="muted">${assegnati.length ? '🚑 ' + esc(assegnati.join(', ')) : 'Nessun mezzo assegnato'}</div>
          ${gestore() ? `<div class="azioni"><button class="btn piccolo sec" data-assegna="${esc(x.id)}">Assegna mezzo</button></div>` : ''}
        </div></div>` });
    });
    cal.filter(c => new Date(c.inizio) < gFine && new Date(c.fine) > g && !(c.attivita_gaia_id && c.stato === 'approvata')).forEach(c => {
      const d = dettagli[c.id];
      if (d && d.collegata_a) return; // il Doblò collegato è mostrato insieme al rimorchio
      const coll = d ? cal.filter(x => dettagli[x.id] && dettagli[x.id].collegata_a === c.id).map(x => nomeMezzo(x.mezzo_id)) : [];
      eventi.push({ t: new Date(c.inizio), html: `
        <div class="evento"><div class="ora">${intervallo(c.inizio, c.fine)}</div><div class="desc">
          <b>${esc(nomeMezzo(c.mezzo_id))}${coll.length ? ' + ' + esc(coll.join(' + ')) : ''}</b>
          <span class="chip ${c.stato}">${c.stato === 'approvata' ? 'Occupato' : 'Richiesta in attesa'}</span>
          ${c.richiesta_annullamento ? '<span class="chip urg">Annullamento richiesto</span>' : ''}
          ${d ? `<div class="muted">${esc(nomeCompleto(d))}${d.destinazione ? ' · ' + esc(d.destinazione) : ''}${d.motivazione ? ' · ' + esc(d.motivazione) : ''}</div>` : ''}
          ${!gestore() && !c.richiesta_annullamento ? `<div class="azioni"><button class="btn piccolo sec" data-annulla="${c.id}">Richiedi annullamento</button></div>` : ''}
        </div></div>` });
    });
    eventi.sort((x, y) => x.t - y.t);
    giorni += `<div class="giorno ${stessoGiorno(g, new Date()) ? 'oggi' : ''}"><div class="tit">${fGiorno(g)}</div>
      ${eventi.map(e => e.html).join('') || '<div class="vuoto">Nessun servizio e nessun mezzo prenotato</div>'}</div>`;
  }

  $('#app').innerHTML = `
    <h1>Stato dei mezzi</h1>
    <div class="grid mezzi">${schede || '<div class="card">Nessun mezzo inserito.</div>'}</div>
    <a class="btn grande" href="#prenota">🚑 Prenota un mezzo</a>
    <div class="cal-nav">
      <button class="btn sec piccolo" id="indietro">◀ Settimana prima</button>
      <button class="btn sec piccolo" id="oggi">Oggi</button>
      <button class="btn sec piccolo" id="avanti">Settimana dopo ▶</button>
    </div>
    ${giorni}`;
  $('#indietro').onclick = () => { S.giorno = addGiorni(S.giorno, -7); render(); };
  $('#avanti').onclick = () => { S.giorno = addGiorni(S.giorno, 7); render(); };
  $('#oggi').onclick = () => { S.giorno = oggi0(); render(); };
  $$('[data-annulla]').forEach(b => b.onclick = () => finestraAnnullamento(b.dataset.annulla));
  $$('[data-assegna]').forEach(b => b.onclick = () => finestraAssegna(attivita.find(x => x.id === b.dataset.assegna)));
};

function finestraAnnullamento(id) {
  apriModal(`<h2>Richiedi annullamento</h2>
    <p class="muted">Per sicurezza inserisci il numero di telefono usato nella richiesta. L'annullamento sarà confermato dal responsabile.</p>
    <form id="fAnn"><label class="campo">Numero di telefono<input type="tel" id="annTel" required></label>
    <div class="azioni"><button class="btn">Invia richiesta</button><button type="button" class="btn sec" onclick="chiudiModal()">Chiudi</button></div></form>`);
  $('#fAnn').onsubmit = async e => {
    e.preventDefault();
    try {
      await q(sb.rpc('richiedi_annullamento', { p_id: id, p_telefono: $('#annTel').value }));
      chiudiModal(); toast('Richiesta di annullamento inviata'); render();
    } catch (err) { errore(err); }
  };
}

async function finestraAssegna(att) {
  const occ = await q(sb.rpc('calendario', { p_da: new Date(att.inizio).toISOString(), p_a: new Date(att.fine).toISOString() }));
  const occupati = new Set(occ.filter(c => c.stato === 'approvata').map(c => c.mezzo_id));
  apriModal(`<h2>Assegna mezzo</h2><p><b>${esc(att.titolo)}</b><br><span class="muted">${fDataOra(att.inizio)} → ${fDataOra(att.fine)}</span></p>
    <form id="fAss"><div class="scelte">${S.mezzi.map(m => {
      const no = m.stato === 'fuori_servizio' || occupati.has(m.id);
      return `<label style="${no ? 'opacity:.45' : ''}"><input type="radio" name="m" value="${m.id}" ${no ? 'disabled' : ''} required>
        ${esc(m.nome)} ${m.stato === 'fuori_servizio' ? '(fuori servizio)' : occupati.has(m.id) ? '(occupato)' : ''}</label>`;
    }).join('')}</div>
    <div class="azioni"><button class="btn">Assegna</button><button type="button" class="btn sec" onclick="chiudiModal()">Chiudi</button></div></form>`);
  $('#fAss').onsubmit = async e => {
    e.preventDefault();
    const mezzo = $('input[name=m]:checked').value;
    try {
      await q(sb.rpc('crea_prenotazione', { p: {
        mezzo_id: mezzo, inizio: att.inizio, fine: att.fine, attivita_gaia_id: att.id,
        motivazione: att.titolo, destinazione: att.luogo || '', tipologia: 'Attività GAIA' } }));
      chiudiModal(); toast('Mezzo assegnato'); render();
    } catch (err) { errore(err); }
  };
}

/* ---------------- MODULO DI PRENOTAZIONE ---------------- */
VISTE.prenota = async () => {
  const qual = (S.impostazioni.qualifiche ? S.impostazioni.qualifiche.split(',').map(s => s.trim()).filter(Boolean) : null)
    || (await qualificheCondivise()) || QUALIFICHE_BASE;
  const vol = !gestore();
  const radio = (name, opz, req = true) => `<div class="scelte">${opz.map(([v, t]) =>
    `<label><input type="radio" name="${name}" value="${esc(v)}" ${req ? 'required' : ''}> ${t}</label>`).join('')}</div>`;

  $('#app').innerHTML = `
  <h1>🚑 Richiesta di utilizzo mezzo</h1>
  ${vol ? `<div class="avviso">La richiesta sarà verificata e autorizzata dal responsabile. <b>La compilazione non costituisce autorizzazione automatica all'utilizzo del mezzo.</b> Compila la richiesta con almeno 48 ore di anticipo.</div>` : ''}
  <form id="fPren" novalidate>
    <div class="sezione"><div class="st">1 — Dati del richiedente</div>
      <div class="due">
        <label class="campo"><span class="${vol ? 'req' : ''}">Nome</span><input type="text" name="nome" ${vol ? 'required' : ''}></label>
        <label class="campo"><span class="${vol ? 'req' : ''}">Cognome</span><input type="text" name="cognome" ${vol ? 'required' : ''}></label>
        <label class="campo"><span class="${vol ? 'req' : ''}">Numero di telefono</span><input type="tel" name="telefono" ${vol ? 'required' : ''}></label>
        <label class="campo"><span class="${vol ? 'req' : ''}">Qualifica/ruolo</span><select name="qualifica" ${vol ? 'required' : ''}>
          <option value="">Scegli…</option>${qual.map(x => `<option>${esc(x)}</option>`).join('')}</select></label>
      </div></div>

    <div class="sezione"><div class="st">2 — Programmazione dell'uscita</div>
      <div class="due">
        <label class="campo"><span class="req">Uscita (data e ora)</span><input type="datetime-local" name="inizio" required></label>
        <label class="campo"><span class="req">Rientro (data e ora)</span><input type="datetime-local" name="fine" required></label>
      </div>
      <div id="avviso48"></div>
      <label class="campo"><span class="req">L'orario di rientro è</span>
        ${radio('rientro', [['certo', '🟢 Previsto con certezza'], ['indicativo', '🟡 Indicativo'], ['non_prevedibile', '🔴 Non prevedibile']])}</label>
    </div>

    <div class="sezione"><div class="st">3 — Mezzo richiesto</div>
      <p class="muted" id="notaMezzi">Inserisci prima data e ora: i mezzi occupati o fuori servizio non saranno selezionabili.</p>
      <div class="scelte col2" id="listaMezzi"></div>
      <div id="avvisoTraino"></div>
      <label class="campo"><span class="req">Il mezzo richiesto è indispensabile per lo svolgimento dell'attività?</span>
        ${radio('indispensabile', [['Sì', 'Sì'], ['No', 'No'], ['È il mezzo previsto per il servizio', 'È il mezzo previsto per il servizio']])}</label>
    </div>

    <div class="sezione"><div class="st">4 — Destinazione e percorso</div>
      <label class="campo"><span class="req">Destinazione</span><input type="text" name="destinazione" placeholder="Es. Lecce – Piazza Sant'Oronzo" required></label>
      <label class="campo">Eventuali tappe/destinazioni intermedie<input type="text" name="tappe"></label>
    </div>

    <div class="sezione"><div class="st">5 — Motivazione dell'uscita</div>
      <label class="campo"><span class="req">Tipologia di attività</span>${radio('tipologia', TIPOLOGIE.map(t => [t, t]))}</label>
      <label class="campo"><span class="req">Motivazione dettagliata</span><textarea name="motivazione" placeholder="Descrivi brevemente il motivo per cui viene richiesto il mezzo" required></textarea></label>
    </div>

    <div class="sezione"><div class="st">6 — Persone a bordo</div>
      <div class="due">
        <label class="campo">Numero previsto di persone a bordo<input type="number" name="persone" min="1" max="60"></label>
        <label class="campo"><span class="req">Passeggeri oltre al personale CRI?</span>${radio('passeggeri_esterni', [['true', 'Sì'], ['false', 'No']])}</label>
      </div>
    </div>

    <div class="sezione"><div class="st">7 — Controllo pre-partenza</div>
      <label class="campo"><span class="req">Il mezzo necessita di controlli/interventi prima della partenza?</span>
        ${radio('controlli_necessari', [['false', '🔵 No – Il mezzo risulta pronto alla partenza'], ['true', '🔴 Sì – Sono necessari controlli/interventi']])}</label>
      <div id="bloccoControlli" hidden>
        <label class="campo"><span class="req">Quali interventi sono necessari?</span>
          <div class="scelte col2">${CONTROLLI.map(c => `<label><input type="checkbox" name="controlli" value="${esc(c)}"> ${c}</label>`).join('')}</div></label>
        <label class="campo"><span class="req">Descrizione dell'intervento necessario</span><textarea name="descrizione_intervento"></textarea></label>
        <label class="campo"><span class="req">Il problema può compromettere la sicurezza o l'utilizzo del mezzo?</span>
          ${radio('compromette', [['no', '🟢 No'], ['si', '🔴 Sì'], ['non_so', '🟡 Non so / necessita di verifica']], false)}</label>
      </div>
    </div>

    <div class="sezione"><div class="st">8 — Dichiarazione e note</div>
      ${vol ? `<div class="scelte"><label><input type="checkbox" name="dichiarazione" value="true">
        Dichiaro di aver inserito correttamente le informazioni richieste e di essere consapevole che la compilazione del presente modulo non costituisce autorizzazione automatica all'utilizzo del mezzo. L'utilizzo è subordinato all'autorizzazione del responsabile e alla disponibilità dello stesso.</label></div>` : ''}
      <label class="campo">Eventuali note aggiuntive<textarea name="note"></textarea></label>
    </div>

    <button class="btn grande">${vol ? 'Invia richiesta' : 'Conferma prenotazione'}</button>
  </form>`;

  const f = $('#fPren');
  const aggiornaMezzi = async () => {
    const ini = f.inizio.value, fin = f.fine.value;
    const sel = (f.querySelector('input[name=mezzo]:checked') || {}).value;
    let occupati = new Set(), attesa = new Set(), valido = false;
    if (ini && fin && new Date(fin) > new Date(ini)) {
      valido = true;
      const occ = await q(sb.rpc('calendario', { p_da: new Date(ini).toISOString(), p_a: new Date(fin).toISOString() }));
      occ.forEach(c => (c.stato === 'approvata' ? occupati : attesa).add(c.mezzo_id));
      const h48 = new Date(ini) < new Date(Date.now() + 48 * 3600000);
      $('#avviso48').innerHTML = h48 ? '<div class="avviso">⚠️ Mancano meno di 48 ore: la richiesta sarà segnalata come <b>urgente</b>.</div>' : '';
    } else {
      $('#avviso48').innerHTML = ini && fin ? '<div class="avviso rosso">Il rientro deve essere dopo l\'uscita.</div>' : '';
    }
    $('#notaMezzi').hidden = valido;
    $('#listaMezzi').innerHTML = S.mezzi.map(m => {
      const traino = m.traino_id && S.mezzi.find(x => x.id === m.traino_id);
      let no = !valido || m.stato === 'fuori_servizio' || occupati.has(m.id), perche = '';
      if (m.stato === 'fuori_servizio') perche = 'fuori servizio';
      else if (occupati.has(m.id)) perche = 'occupato';
      else if (traino && (traino.stato === 'fuori_servizio' || occupati.has(traino.id))) { no = true; perche = traino.nome + ' non disponibile'; }
      else if (attesa.has(m.id)) perche = 'altra richiesta in attesa';
      return `<label style="${no ? 'opacity:.45' : ''}"><input type="radio" name="mezzo" value="${m.id}" ${no ? 'disabled' : ''} ${!no && sel === m.id ? 'checked' : ''}>
        <span><b>${esc(m.nome)}</b> ${m.posti ? `<span class="muted">· ${m.posti} posti compreso conducente</span>` : ''}
        ${perche ? `<br><span class="muted">${esc(perche)}</span>` : ''}</span></label>`;
    }).join('') || '<div class="muted">Nessun mezzo inserito</div>';
    $$('input[name=mezzo]').forEach(r => r.onchange = avvisoTraino);
    avvisoTraino();
  };
  const avvisoTraino = () => {
    const id = (f.querySelector('input[name=mezzo]:checked') || {}).value;
    const m = S.mezzi.find(x => x.id === id);
    $('#avvisoTraino').innerHTML = m && m.traino_id ? `<div class="avviso">Verrà prenotato automaticamente anche <b>${esc(nomeMezzo(m.traino_id))}</b> per trainarlo.</div>` : '';
  };
  f.inizio.onchange = () => { if (f.inizio.value && !f.fine.value) { const d = new Date(f.inizio.value); d.setHours(d.getHours() + 4); f.fine.value = locale(d); } aggiornaMezzi(); };
  f.fine.onchange = aggiornaMezzi;
  $$('input[name=controlli_necessari]').forEach(r => r.onchange = () => $('#bloccoControlli').hidden = f.controlli_necessari.value !== 'true');
  aggiornaMezzi();

  f.onsubmit = async e => {
    e.preventDefault();
    const val = n => (f.querySelector(`[name=${n}]:checked`) || {}).value;
    const mancanti = [];
    if (vol) ['nome', 'cognome', 'telefono', 'qualifica'].forEach(n => { if (!f[n].value.trim()) mancanti.push(n); });
    if (!f.inizio.value || !f.fine.value) mancanti.push('data e ora');
    if (!val('mezzo')) mancanti.push('mezzo');
    if (vol) {
      ['rientro', 'indispensabile', 'tipologia', 'passeggeri_esterni', 'controlli_necessari'].forEach(n => { if (!val(n)) mancanti.push(n.replace('_', ' ')); });
      if (!f.destinazione.value.trim()) mancanti.push('destinazione');
      if (!f.motivazione.value.trim()) mancanti.push('motivazione');
    }
    if (val('controlli_necessari') === 'true') {
      if (!$$('input[name=controlli]:checked').length) mancanti.push('interventi necessari');
      if (!f.descrizione_intervento.value.trim()) mancanti.push('descrizione intervento');
      if (!val('compromette')) mancanti.push('sicurezza del mezzo');
    }
    if (vol && !f.dichiarazione.checked) mancanti.push('dichiarazione');
    if (mancanti.length) return toast('Manca: ' + mancanti.join(', '), true);

    const dati = {
      mezzo_id: val('mezzo'), inizio: new Date(f.inizio.value).toISOString(), fine: new Date(f.fine.value).toISOString(),
      nome: f.nome.value.trim(), cognome: f.cognome.value.trim(), telefono: f.telefono.value.trim(), qualifica: f.qualifica.value,
      indispensabile: val('indispensabile') || '', rientro: val('rientro') || '', destinazione: f.destinazione.value.trim(),
      tappe: f.tappe.value.trim(), tipologia: val('tipologia') || '', motivazione: f.motivazione.value.trim(),
      persone: f.persone.value, passeggeri_esterni: val('passeggeri_esterni') ?? null,
      controlli_necessari: val('controlli_necessari') === 'true',
      controlli: $$('input[name=controlli]:checked').map(c => c.value),
      descrizione_intervento: f.descrizione_intervento.value.trim(), compromette: val('compromette') || '',
      dichiarazione: vol ? f.dichiarazione.checked : true, note: f.note.value.trim()
    };
    const btn = f.querySelector('button.grande'); btn.disabled = true;
    try {
      await q(sb.rpc('crea_prenotazione', { p: dati }));
      await aggiornaContatori();
      $('#app').innerHTML = vol ? `<div class="card ok-box"><div class="big">✅</div><h1>Richiesta inviata</h1>
        <p>La richiesta di utilizzo del mezzo è stata registrata correttamente.</p>
        <div class="avviso">⚠️ <b>La compilazione del modulo non equivale all'autorizzazione all'utilizzo del mezzo.</b><br>
        L'uscita dovrà essere effettuata esclusivamente dopo la conferma del responsabile, che ti contatterà al numero indicato.</div>
        <p>Grazie per la collaborazione. 🚑❤️</p><a class="btn" href="#calendario">Torna al calendario</a></div>`
        : `<div class="card ok-box"><div class="big">✅</div><h1>Prenotazione confermata</h1>
        <a class="btn" href="#calendario">Vai al calendario</a> <a class="btn sec" href="#prenota" onclick="setTimeout(render)">Nuova prenotazione</a></div>`;
      disegnaMenu('prenota');
    } catch (err) { btn.disabled = false; errore(err); }
  };
};

async function qualificheCondivise() {
  try {
    const r = await q(sb.rpc('elenco_qualifiche'));
    return r ? r.split(',').map(s => s.trim()).filter(Boolean) : null;
  } catch { return null; }
}

/* ---------------- SEGNALAZIONE GUASTO ---------------- */
VISTE.guasto = async () => {
  $('#app').innerHTML = `
  <h1>🔧 Segnala un guasto o un problema</h1>
  <form id="fGuasto">
    <div class="sezione">
      <label class="campo"><span class="req">Mezzo</span><select name="mezzo" required><option value="">Scegli…</option>
        ${S.mezzi.map(m => `<option value="${m.id}">${esc(m.nome)} ${m.targa ? '· ' + esc(m.targa) : ''}</option>`).join('')}</select></label>
      <label class="campo"><span class="req">Descrivi il problema</span><textarea name="descrizione" required></textarea></label>
      <label class="campo"><span class="req">Gravità</span><div class="scelte">
        <label><input type="radio" name="gravita" value="lieve" required> 🟢 Lieve – il mezzo si può usare</label>
        <label><input type="radio" name="gravita" value="grave"> 🔴 Grave – il mezzo andrebbe fermato</label>
        <label><input type="radio" name="gravita" value="non_so"> 🟡 Non so – serve una verifica</label></div></label>
      <div class="due">
        <label class="campo">Il tuo nome<input type="text" name="nome"></label>
        <label class="campo">Telefono<input type="tel" name="telefono"></label>
      </div>
    </div>
    <button class="btn grande">Invia segnalazione</button>
  </form>`;
  $('#fGuasto').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    try {
      await q(sb.rpc('segnala_guasto', { p_mezzo: f.mezzo.value, p_descrizione: f.descrizione.value.trim(),
        p_gravita: f.gravita.value, p_nome: f.nome.value.trim(), p_telefono: f.telefono.value.trim() }));
      await aggiornaContatori();
      $('#app').innerHTML = `<div class="card ok-box"><div class="big">✅</div><h1>Segnalazione inviata</h1>
        <p>Grazie: il responsabile autoparco è stato avvisato.</p><a class="btn" href="#calendario">Torna al calendario</a></div>`;
      disegnaMenu('guasto');
    } catch (err) { errore(err); }
  };
};

/* ---------------- RICHIESTE (master e consiglio) ---------------- */
async function caricaGruppi(filtro) {
  let righe = await q(filtro(sb.from('prenotazioni').select('*')).order('inizio'));
  const radici = righe.filter(r => !r.collegata_a);
  const ids = radici.map(r => r.id);
  let figli = [];
  if (ids.length) figli = await q(sb.from('prenotazioni').select('id, mezzo_id, collegata_a').in('collegata_a', ids));
  radici.forEach(r => r.collegati = figli.filter(x => x.collegata_a === r.id).map(x => nomeMezzo(x.mezzo_id)));
  return radici;
}

function schedaPrenotazione(p, azioni = '') {
  const riga = (t, v) => v || v === 0 ? `<div><span class="muted">${t}:</span> ${esc(v)}</div>` : '';
  return `<div class="card ${p.urgente && p.stato === 'in_attesa' ? 'urgente' : ''}" data-id="${p.id}">
    <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
      <div><b style="font-size:1.1rem">${esc(nomeMezzo(p.mezzo_id))}${p.collegati && p.collegati.length ? ' + ' + esc(p.collegati.join(' + ')) : ''}</b>
        <div>${fDataOra(p.inizio)} → ${fDataOra(p.fine)}</div></div>
      <div><span class="chip ${p.stato}">${p.stato.replace('_', ' ')}</span>
        ${p.urgente && p.stato === 'in_attesa' ? '<span class="chip urg">URGENTE</span>' : ''}
        ${p.richiesta_annullamento ? '<span class="chip urg">Annullamento richiesto</span>' : ''}
        ${p.attivita_gaia_id ? '<span class="chip gaia">GAIA</span>' : ''}</div>
    </div>
    <div style="margin-top:8px">
      ${riga('Richiedente', nomeCompleto(p))}${riga('Telefono', p.telefono)}${riga('Qualifica', p.qualifica)}
      ${riga('Destinazione', p.destinazione)}${riga('Tappe', p.tappe)}${riga('Tipologia', p.tipologia)}${riga('Motivazione', p.motivazione)}
      ${riga('Indispensabile', p.indispensabile)}${riga('Rientro', { certo: '🟢 certo', indicativo: '🟡 indicativo', non_prevedibile: '🔴 non prevedibile' }[p.rientro])}
      ${riga('Persone a bordo', p.persone)}${p.passeggeri_esterni !== null ? riga('Passeggeri esterni', p.passeggeri_esterni ? 'Sì' : 'No') : ''}
      ${p.controlli_necessari ? riga('Controlli richiesti', (p.controlli || []).join(', ') + (p.descrizione_intervento ? ' — ' + p.descrizione_intervento : '')) : ''}
      ${riga('Note', p.note)}${riga('Motivo rifiuto', p.motivo_rifiuto)}
      <div class="muted" style="margin-top:4px">Ricevuta il ${fDataOra(p.creato_il)}</div>
    </div>
    <div class="azioni">${azioni}</div>
  </div>`;
}

VISTE.richieste = async () => {
  const [attesa, annull] = await Promise.all([
    caricaGruppi(x => x.eq('stato', 'in_attesa').is('collegata_a', null)),
    caricaGruppi(x => x.eq('richiesta_annullamento', true).is('collegata_a', null).in('stato', ['in_attesa', 'approvata']))
  ]);
  const banner = await bannerPush();
  $('#app').innerHTML = `
    <h1>Richieste da gestire</h1>${banner}
    <h2>In attesa di approvazione (${attesa.length})</h2>
    ${attesa.map(p => schedaPrenotazione(p, `
      <button class="btn verde" data-az="approva" data-id="${p.id}">✔ Approva</button>
      <button class="btn sec" data-az="rifiuta" data-id="${p.id}">✖ Rifiuta</button>`)).join('') || '<div class="card muted">Nessuna richiesta in attesa.</div>'}
    <h2>Richieste di annullamento (${annull.length})</h2>
    ${annull.map(p => schedaPrenotazione(p, `
      <button class="btn" data-az="annulla" data-id="${p.id}">Conferma annullamento</button>
      <button class="btn sec" data-az="ignora" data-id="${p.id}">Ignora richiesta</button>`)).join('') || '<div class="card muted">Nessuna richiesta di annullamento.</div>'}`;

  collegaPush();
  const tutte = [...attesa, ...annull];
  $$('[data-az]').forEach(b => b.onclick = async () => {
    const p = tutte.find(x => x.id === b.dataset.id), az = b.dataset.az;
    try {
      if (az === 'ignora') {
        await q(sb.from('prenotazioni').update({ richiesta_annullamento: false }).or(`id.eq.${p.id},collegata_a.eq.${p.id}`));
        toast('Richiesta di annullamento ignorata');
      } else {
        let motivo = null;
        if (az === 'rifiuta') { motivo = prompt('Motivo del rifiuto (verrà scritto nel messaggio WhatsApp):', 'Mezzo non disponibile'); if (motivo === null) return; }
        if (az === 'annulla' && !confirm('Confermi l\'annullamento della prenotazione?')) return;
        await q(sb.rpc('gestisci_prenotazione', { p_id: p.id, p_azione: az, p_motivo: motivo }));
        const tipo = { approva: 'approvata', rifiuta: 'rifiutata', annulla: 'annullata' }[az];
        p.motivo_rifiuto = motivo; p.stato = tipo;
        apriModal(`<div class="ok-box"><div class="big">${tipo === 'approvata' ? '✅' : '✔'}</div>
          <h2>Prenotazione ${tipo}</h2><p>${esc(nomeCompleto(p))} · ${esc(nomeMezzo(p.mezzo_id))}</p>
          <div class="azioni" style="justify-content:center">${bottoneWa(p, tipo) || '<span class="muted">Nessun telefono indicato</span>'}
          <button class="btn sec piccolo" onclick="chiudiModal()">Chiudi</button></div></div>`);
      }
      await aggiornaContatori(); render();
    } catch (err) { errore(err); }
  });
};

/* ---------------- RIEPILOGO GENERALE ---------------- */
VISTE.riepilogo = async () => {
  const fil = S.filtroRiep || (S.filtroRiep = { da: fData(addGiorni(oggi0(), -7)), a: fData(addGiorni(oggi0(), 30)), mezzo: '', stato: 'attive' });
  const daD = dataDaIt(fil.da), aD = addGiorni(dataDaIt(fil.a), 1);
  const lista = await caricaGruppi(x => {
    x = x.is('collegata_a', null).lt('inizio', aD.toISOString()).gt('fine', daD.toISOString());
    if (fil.mezzo) x = x.eq('mezzo_id', fil.mezzo);
    if (fil.stato === 'attive') x = x.in('stato', ['in_attesa', 'approvata']);
    else if (fil.stato) x = x.eq('stato', fil.stato);
    return x;
  });
  $('#app').innerHTML = `
    <h1>Riepilogo generale delle uscite</h1>
    <form id="fRiep" class="card"><div class="due">
      <label class="campo">Dal<input type="date" name="da" value="${isoDaIt(fil.da)}"></label>
      <label class="campo">Al<input type="date" name="a" value="${isoDaIt(fil.a)}"></label>
      <label class="campo">Mezzo<select name="mezzo"><option value="">Tutti</option>${S.mezzi.map(m => `<option value="${m.id}" ${fil.mezzo === m.id ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select></label>
      <label class="campo">Stato<select name="stato">
        ${[['attive', 'Approvate e in attesa'], ['approvata', 'Approvate'], ['in_attesa', 'In attesa'], ['rifiutata', 'Rifiutate'], ['annullata', 'Annullate'], ['', 'Tutte']]
          .map(([v, t]) => `<option value="${v}" ${fil.stato === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    </div><button class="btn piccolo">Aggiorna</button></form>
    <p class="muted">${lista.length} uscite trovate</p>
    ${lista.map(p => schedaPrenotazione(p, `
      ${p.stato === 'approvata' ? bottoneWa(p, 'approvata') : ''}${p.stato === 'rifiutata' ? bottoneWa(p, 'rifiutata') : ''}
      ${['in_attesa', 'approvata'].includes(p.stato) ? `<button class="btn sec piccolo" data-mod="${p.id}">Modifica orario</button>
        <button class="btn sec piccolo" data-ann="${p.id}">Annulla prenotazione</button>` : ''}`)).join('')}`;
  $('#fRiep').onsubmit = e => {
    e.preventDefault(); const f = e.target;
    S.filtroRiep = { da: f.da.value ? fData(f.da.value) : fil.da, a: f.a.value ? fData(f.a.value) : fil.a, mezzo: f.mezzo.value, stato: f.stato.value };
    render();
  };
  $$('[data-ann]').forEach(b => b.onclick = async () => {
    if (!confirm('Annullare questa prenotazione?')) return;
    try {
      await q(sb.rpc('gestisci_prenotazione', { p_id: b.dataset.ann, p_azione: 'annulla' }));
      const p = lista.find(x => x.id === b.dataset.ann);
      if (p.telefono) apriModal(`<div class="ok-box"><h2>Prenotazione annullata</h2><div class="azioni" style="justify-content:center">${bottoneWa(p, 'annullata')}<button class="btn sec piccolo" onclick="chiudiModal()">Chiudi</button></div></div>`);
      else toast('Prenotazione annullata');
      await aggiornaContatori(); render();
    } catch (err) { errore(err); }
  });
  $$('[data-mod]').forEach(b => b.onclick = () => {
    const p = lista.find(x => x.id === b.dataset.mod);
    apriModal(`<h2>Modifica orario</h2><form id="fMod">
      <label class="campo">Uscita<input type="datetime-local" name="i" value="${locale(p.inizio)}" required></label>
      <label class="campo">Rientro<input type="datetime-local" name="f" value="${locale(p.fine)}" required></label>
      <div class="azioni"><button class="btn">Salva</button><button type="button" class="btn sec" onclick="chiudiModal()">Chiudi</button></div></form>`);
    $('#fMod').onsubmit = async e => {
      e.preventDefault();
      const i = new Date(e.target.i.value).toISOString(), fi = new Date(e.target.f.value).toISOString();
      try {
        await q(sb.from('prenotazioni').update({ inizio: i, fine: fi }).or(`id.eq.${p.id},collegata_a.eq.${p.id}`));
        chiudiModal(); toast('Orario aggiornato'); render();
      } catch (err) { errore(err.message && err.message.includes('mezzo_gia_occupato') ? new Error('Il mezzo è già occupato nel nuovo orario') : err); }
    };
  });
};
function dataDaIt(s) { const [g, m, a] = s.split('/'); return new Date(+a, m - 1, +g); }
function isoDaIt(s) { const [g, m, a] = s.split('/'); return `${a}-${m}-${g}`; }

/* ---------------- MEZZI ---------------- */
VISTE.mezzi = async () => {
  S.mezzi = await q(sb.from('mezzi').select('*').order('ordine').order('nome'));
  $('#app').innerHTML = `
    <h1>Mezzi</h1>
    <button class="btn" id="nuovo">+ Aggiungi mezzo</button>
    <div style="margin-top:14px">${S.mezzi.map(m => `
      <div class="card">
        <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap">
          <div><b style="font-size:1.1rem">${esc(m.nome)}</b> <span class="chip ${m.stato === 'disponibile' ? 'approvata' : 'grave'}">${m.stato === 'disponibile' ? 'Disponibile' : 'Fuori servizio'}</span>
            <div class="muted">Targa: ${esc(m.targa || '—')} · Patente: ${esc(m.patente || '—')} · Posti (con conducente): ${esc(m.posti ?? '—')}
            ${m.traino_id ? ' · Trainato da ' + esc(nomeMezzo(m.traino_id)) : ''}</div></div>
        </div>
        <div class="azioni">
          ${master() ? `<button class="btn piccolo ${m.stato === 'disponibile' ? '' : 'verde'}" data-stato="${m.id}">${m.stato === 'disponibile' ? 'Metti fuori servizio' : 'Rimetti disponibile'}</button>` : ''}
          <button class="btn sec piccolo" data-mod="${m.id}">Modifica</button>
          <button class="btn sec piccolo" data-del="${m.id}">Elimina</button>
        </div>
      </div>`).join('') || '<div class="card muted">Nessun mezzo inserito.</div>'}</div>`;
  $('#nuovo').onclick = () => finestraMezzo();
  $$('[data-mod]').forEach(b => b.onclick = () => finestraMezzo(S.mezzi.find(m => m.id === b.dataset.mod)));
  $$('[data-del]').forEach(b => b.onclick = async () => {
    const m = S.mezzi.find(x => x.id === b.dataset.del);
    if (!confirm(`Eliminare ${m.nome}? Verranno eliminate anche le sue prenotazioni, i guasti e le scadenze.`)) return;
    try { await q(sb.from('mezzi').delete().eq('id', m.id)); toast('Mezzo eliminato'); render(); } catch (e) { errore(e); }
  });
  $$('[data-stato]').forEach(b => b.onclick = async () => {
    const m = S.mezzi.find(x => x.id === b.dataset.stato);
    const nuovo = m.stato === 'disponibile' ? 'fuori_servizio' : 'disponibile';
    if (!confirm(nuovo === 'fuori_servizio' ? `Mettere ${m.nome} FUORI SERVIZIO?` : `Rimettere ${m.nome} DISPONIBILE?`)) return;
    try { await q(sb.from('mezzi').update({ stato: nuovo }).eq('id', m.id)); toast('Stato aggiornato'); render(); } catch (e) { errore(e); }
  });
};

function finestraMezzo(m = {}) {
  apriModal(`<h2>${m.id ? 'Modifica mezzo' : 'Nuovo mezzo'}</h2><form id="fMezzo">
    <label class="campo"><span class="req">Nome</span><input type="text" name="nome" value="${esc(m.nome || '')}" required placeholder="Es. Ambulanza 1"></label>
    <div class="due">
      <label class="campo">Targa<input type="text" name="targa" value="${esc(m.targa || '')}"></label>
      <label class="campo">Patente richiesta<input type="text" name="patente" value="${esc(m.patente || '')}" placeholder="Es. Patente CRI tipo 4"></label>
      <label class="campo">Posti (compreso conducente)<input type="number" name="posti" min="0" value="${esc(m.posti ?? '')}"></label>
      <label class="campo">Ordine in elenco<input type="number" name="ordine" value="${esc(m.ordine ?? 0)}"></label>
    </div>
    <label class="campo">Si traina con (solo per i rimorchi)<select name="traino"><option value="">Nessuno</option>
      ${S.mezzi.filter(x => x.id !== m.id).map(x => `<option value="${x.id}" ${m.traino_id === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>
    <div class="azioni"><button class="btn">Salva</button><button type="button" class="btn sec" onclick="chiudiModal()">Chiudi</button></div></form>`);
  $('#fMezzo').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    const dati = { nome: f.nome.value.trim(), targa: f.targa.value.trim().toUpperCase(), patente: f.patente.value.trim(),
      posti: f.posti.value === '' ? null : +f.posti.value, ordine: +f.ordine.value || 0, traino_id: f.traino.value || null };
    try {
      if (m.id) await q(sb.from('mezzi').update(dati).eq('id', m.id));
      else await q(sb.from('mezzi').insert(dati));
      chiudiModal(); toast('Mezzo salvato'); render();
    } catch (err) { errore(err); }
  };
}

/* ---------------- GUASTI ---------------- */
VISTE.guasti = async () => {
  const lista = await q(sb.from('guasti').select('*').order('creato_il', { ascending: false }).limit(200));
  const aperti = lista.filter(g => g.stato === 'aperto'), risolti = lista.filter(g => g.stato === 'risolto');
  const scheda = g => `<div class="card">
    <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>${esc(nomeMezzo(g.mezzo_id))}</b>
      <span class="chip ${g.gravita}">${{ lieve: 'Lieve', grave: 'Grave', non_so: 'Da verificare' }[g.gravita]}</span></div>
    <div style="margin:6px 0">${esc(g.descrizione)}</div>
    <div class="muted">Segnalato il ${fDataOra(g.creato_il)}${g.segnalato_da ? ' da ' + esc(g.segnalato_da) : ''}${g.telefono ? ' · ' + esc(g.telefono) : ''}</div>
    ${g.stato === 'risolto' ? `<div style="margin-top:6px">✔ Risolto il ${fData(g.risolto_il)}${g.officina ? ' · ' + esc(g.officina) : ''}${g.nota_risoluzione ? ' — ' + esc(g.nota_risoluzione) : ''}</div>`
      : `<div class="azioni"><button class="btn verde piccolo" data-ris="${g.id}">Segna come risolto</button>
         ${master() ? `<a class="btn sec piccolo" href="#mezzi">Stato del mezzo</a>` : ''}</div>`}
  </div>`;
  $('#app').innerHTML = `<h1>Guasti e segnalazioni</h1>
    ${master() ? '<p class="muted">Dopo aver verificato un guasto grave, metti il mezzo fuori servizio dalla pagina Mezzi.</p>' : ''}
    <h2>Aperti (${aperti.length})</h2>${aperti.map(scheda).join('') || '<div class="card muted">Nessun guasto aperto.</div>'}
    <h2>Risolti</h2>${risolti.map(scheda).join('') || '<div class="card muted">Nessuno.</div>'}`;
  $$('[data-ris]').forEach(b => b.onclick = () => {
    apriModal(`<h2>Guasto risolto</h2><form id="fRis">
      <label class="campo">Data<input type="date" name="data" value="${new Date().toISOString().slice(0, 10)}" required></label>
      <label class="campo">Officina<input type="text" name="officina"></label>
      <label class="campo">Cosa è stato fatto<textarea name="nota"></textarea></label>
      <div class="azioni"><button class="btn">Salva</button><button type="button" class="btn sec" onclick="chiudiModal()">Chiudi</button></div></form>`);
    $('#fRis').onsubmit = async e => {
      e.preventDefault(); const f = e.target;
      try {
        await q(sb.from('guasti').update({ stato: 'risolto', risolto_il: f.data.value, officina: f.officina.value.trim(), nota_risoluzione: f.nota.value.trim() }).eq('id', b.dataset.ris));
        chiudiModal(); toast('Guasto chiuso'); await aggiornaContatori(); render();
      } catch (err) { errore(err); }
    };
  });
};

/* ---------------- SCADENZE ---------------- */
VISTE.scadenze = async () => {
  const [lista, storico] = await Promise.all([
    q(sb.from('scadenze').select('*')),
    q(sb.from('storico_scadenze').select('*').order('data_fatta', { ascending: false }).limit(100))
  ]);
  const oggi = oggi0();
  const cella = (m, tipo) => {
    const s = lista.find(x => x.mezzo_id === m.id && x.tipo === tipo);
    if (!s) return `<td class="muted">—${master() ? `<br><button class="btn sec piccolo" data-imp="${m.id}|${tipo}">Imposta</button>` : ''}</td>`;
    const gg = Math.round((new Date(s.data_scadenza + 'T00:00') - oggi) / 86400000);
    const cls = gg <= 7 ? 'gg-7' : gg <= 30 ? 'gg-30' : 'gg-ok';
    return `<td><span class="${cls}">${fData(s.data_scadenza + 'T00:00')}</span><br><span class="muted">${gg < 0 ? 'scaduta da ' + (-gg) + ' gg' : gg === 0 ? 'oggi' : 'tra ' + gg + ' gg'}</span>
      ${master() ? `<div class="azioni"><button class="btn verde piccolo" data-fatta="${s.id}">Fatta</button><button class="btn sec piccolo" data-imp="${m.id}|${tipo}">Cambia</button></div>` : ''}</td>`;
  };
  $('#app').innerHTML = `<h1>Scadenze</h1>
    <p class="muted">Avvisi automatici a 30 e 7 giorni.${master() ? '' : ' Le scadenze le aggiorna il responsabile autoparco.'}</p>
    <div class="scroll"><table class="tab"><tr><th>Mezzo</th>${Object.values(TIPI_SCADENZA).map(t => `<th>${t}</th>`).join('')}</tr>
      ${S.mezzi.map(m => `<tr><td><b>${esc(m.nome)}</b><br><span class="muted">${esc(m.targa || '')}</span></td>${Object.keys(TIPI_SCADENZA).map(t => cella(m, t)).join('')}</tr>`).join('')}
    </table></div>
    <h2>Storico</h2>
    <div class="scroll"><table class="tab"><tr><th>Data</th><th>Mezzo</th><th>Tipo</th><th>Officina</th><th>Nota</th><th>Prossima</th></tr>
      ${storico.map(s => `<tr><td>${fData(s.data_fatta + 'T00:00')}</td><td>${esc(nomeMezzo(s.mezzo_id))}</td><td>${TIPI_SCADENZA[s.tipo] || esc(s.tipo)}</td>
        <td>${esc(s.officina || '')}</td><td>${esc(s.nota || '')}</td><td>${s.prossima ? fData(s.prossima + 'T00:00') : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nessuna scadenza registrata.</td></tr>'}
    </table></div>`;

  $$('[data-imp]').forEach(b => b.onclick = () => {
    const [mezzo, tipo] = b.dataset.imp.split('|');
    const s = lista.find(x => x.mezzo_id === mezzo && x.tipo === tipo);
    apriModal(`<h2>${TIPI_SCADENZA[tipo]} – ${esc(nomeMezzo(mezzo))}</h2><form id="fImp">
      <label class="campo">Data di scadenza<input type="date" name="d" value="${s ? s.data_scadenza : ''}" required></label>
      <div class="azioni"><button class="btn">Salva</button>${s ? '<button type="button" class="btn sec" id="togli">Togli scadenza</button>' : ''}
      <button type="button" class="btn sec" onclick="chiudiModal()">Chiudi</button></div></form>`);
    $('#fImp').onsubmit = async e => {
      e.preventDefault();
      try {
        await q(sb.from('scadenze').upsert({ mezzo_id: mezzo, tipo, data_scadenza: e.target.d.value, avvisato_30: false, avvisato_7: false }, { onConflict: 'mezzo_id,tipo' }));
        chiudiModal(); toast('Scadenza salvata'); render();
      } catch (err) { errore(err); }
    };
    if (s) $('#togli').onclick = async () => {
      if (!confirm('Togliere questa scadenza?')) return;
      try { await q(sb.from('scadenze').delete().eq('id', s.id)); chiudiModal(); render(); } catch (err) { errore(err); }
    };
  });
  $$('[data-fatta]').forEach(b => b.onclick = () => {
    const s = lista.find(x => x.id === b.dataset.fatta);
    const prossima = new Date(); prossima.setFullYear(prossima.getFullYear() + 1);
    apriModal(`<h2>${TIPI_SCADENZA[s.tipo]} fatta – ${esc(nomeMezzo(s.mezzo_id))}</h2><form id="fFatta">
      <label class="campo">Fatta il<input type="date" name="fatta" value="${new Date().toISOString().slice(0, 10)}" required></label>
      <label class="campo">Officina<input type="text" name="officina"></label>
      <label class="campo">Nota<textarea name="nota"></textarea></label>
      <label class="campo">Prossima scadenza<input type="date" name="prossima" value="${prossima.toISOString().slice(0, 10)}" required></label>
      <div class="azioni"><button class="btn">Salva</button><button type="button" class="btn sec" onclick="chiudiModal()">Chiudi</button></div></form>`);
    $('#fFatta').onsubmit = async e => {
      e.preventDefault(); const f = e.target;
      try {
        await q(sb.rpc('completa_scadenza', { p_id: s.id, p_data_fatta: f.fatta.value, p_officina: f.officina.value.trim(), p_nota: f.nota.value.trim(), p_prossima: f.prossima.value }));
        chiudiModal(); toast('Registrata'); render();
      } catch (err) { errore(err); }
    };
  });
};

/* ---------------- IMPOSTAZIONI (master) ---------------- */
VISTE.impostazioni = async () => {
  const imp = await q(sb.from('impostazioni').select('*'));
  S.impostazioni = Object.fromEntries(imp.map(r => [r.chiave, r.valore]));
  $('#app').innerHTML = `<h1>Impostazioni</h1>
    <form id="fImpost" class="sezione card">
      <label class="campo">Codice armadietto chiavi (inviato nel messaggio di approvazione)
        <input type="text" name="codice" value="${esc(S.impostazioni.codice_armadietto || '')}"></label>
      <label class="campo">Qualifiche del modulo (separate da virgola)
        <textarea name="qual">${esc(S.impostazioni.qualifiche || QUALIFICHE_BASE.join(', '))}</textarea></label>
      <button class="btn">Salva</button>
    </form>
    <div class="card"><b>Questo dispositivo</b>
      <p class="muted">${schermoSede() ? 'È impostato come schermo in sede: torna da solo ai Volontari dopo ' + CONFIG.minutiInattivita + ' minuti.' : 'Non è lo schermo in sede.'}</p>
      ${schermoSede() ? '<button class="btn sec piccolo" id="noSede">Non usarlo più come schermo in sede</button>' : ''}
    </div>`;
  $('#fImpost').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    try {
      await q(sb.from('impostazioni').upsert([
        { chiave: 'codice_armadietto', valore: f.codice.value.trim() },
        { chiave: 'qualifiche', valore: f.qual.value.split(',').map(s => s.trim()).filter(Boolean).join(', ') }]));
      toast('Impostazioni salvate'); render();
    } catch (err) { errore(err); }
  };
  if ($('#noSede')) $('#noSede').onclick = () => { localStorage.removeItem('autoparco-sede'); toast('Fatto'); render(); };
};


/* =====================================================================
   NOTIFICHE PUSH (solo master e consiglio, non sullo schermo in sede)
   ===================================================================== */
function b64ToUint8(b64) {
  const pad = '='.repeat((4 - b64.length % 4) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}
function pushSupportate() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
async function statoPush() {
  if (!pushSupportate()) return 'non_supportate';
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    return sub ? 'attive' : (Notification.permission === 'denied' ? 'bloccate' : 'spente');
  } catch { return 'non_supportate'; }
}
async function attivaPush() {
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return toast('Notifiche non consentite su questo dispositivo', true);
    const reg = await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(CONFIG.vapid) });
    const j = sub.toJSON();
    await q(sb.rpc('registra_push', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth }));
    toast('Notifiche attivate su questo dispositivo'); render();
  } catch (e) { errore(e); }
}
async function spegniPush() {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    if (sub) { await q(sb.rpc('togli_push', { p_endpoint: sub.endpoint })); await sub.unsubscribe(); }
    toast('Notifiche disattivate'); render();
  } catch (e) { errore(e); }
}
async function bannerPush() {
  if (!gestore() || schermoSede()) return '';
  const st = await statoPush();
  const ios = /iphone|ipad/i.test(navigator.userAgent), installata = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (st === 'attive') return `<div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
    <span>🔔 Notifiche <b>attive</b> su questo dispositivo</span><button class="btn sec piccolo" id="pushOff">Disattiva</button></div>`;
  if (st === 'bloccate') return `<div class="avviso rosso">🔕 Le notifiche sono bloccate nelle impostazioni del browser per questo sito.</div>`;
  if (st === 'non_supportate') return ios && !installata
    ? `<div class="avviso">📱 Su iPhone, per ricevere le notifiche: apri l'app da <b>Safari</b>, tocca <b>Condividi</b> → <b>Aggiungi alla schermata Home</b>, poi apri l'app dall'icona e attiva le notifiche da qui.</div>`
    : `<div class="avviso">Questo browser non supporta le notifiche.</div>`;
  return `<div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
    <span>🔔 Ricevi su questo dispositivo le notifiche di richieste, guasti e scadenze</span><button class="btn piccolo" id="pushOn">Attiva notifiche</button></div>`;
}
function collegaPush() {
  if ($('#pushOn')) $('#pushOn').onclick = attivaPush;
  if ($('#pushOff')) $('#pushOff').onclick = spegniPush;
}

/* =====================================================================
   PARTENZA
   ===================================================================== */
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT' && S.ruolo) { S.ruolo = null; } });
avvia();
