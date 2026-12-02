/* =====================================================================
   AUTOPARCO CASARANO - schermata principale dei Volontari
   Tre grandi riquadri: Prenota un mezzo, Calendario, Segnala un guasto.
   ===================================================================== */
'use strict';

PAGINE.unshift({ id: 'home', t: '🏠 Home', tutti: true });

document.head.insertAdjacentHTML('beforeend', `<style>
  .home { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; min-height: calc(100vh - 175px); }
  @media (max-width: 760px), (orientation: portrait) and (max-width: 1000px) { .home { grid-template-columns: 1fr; min-height: calc(100vh - 160px); } }
  .tessera { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; text-align: center;
    border-radius: 22px; padding: 24px 18px; color: #fff; text-decoration: none; min-height: 170px;
    box-shadow: 0 8px 22px rgba(0,0,0,.12); transition: transform .08s; }
  .tessera:active { transform: scale(.98); }
  .tessera .ico { font-size: clamp(3rem, 8vw, 5.5rem); line-height: 1; }
  .tessera .tit { font-size: clamp(1.4rem, 3vw, 2.1rem); font-weight: 800; }
  .tessera .sub { font-size: 1rem; opacity: .95; max-width: 320px; }
  .t-prenota { background: linear-gradient(160deg, #d32f2f, #a31515); }
  .t-calendario { background: linear-gradient(160deg, #ffffff, #fdecec); color: var(--rosso-scuro); border: 3px solid var(--rosso); }
  .t-guasto { background: linear-gradient(160deg, #8e1b1b, #5d0f0f); }
  .stato-mini { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 12px; font-size: .95rem; color: var(--testo); }
  .stato-mini span::before { content: "●"; margin-right: 5px; }
  .stato-mini .d::before { color: var(--verde); } .stato-mini .s::before { color: var(--blu); } .stato-mini .f::before { color: var(--rosso-scuro); }
</style>`);

VISTE.home = async () => {
  const ora = new Date();
  let adesso = [];
  try { adesso = await q(sb.rpc('calendario', { p_da: ora.toISOString(), p_a: new Date(ora.getTime() + 1000).toISOString() })); } catch { /* */ }
  const inServizio = new Set(adesso.filter(c => c.stato === 'approvata').map(c => c.mezzo_id));
  const stato = S.mezzi.map(m => m.stato === 'fuori_servizio' ? ['f', m.nome] : inServizio.has(m.id) ? ['s', m.nome] : ['d', m.nome]);
  const liberi = stato.filter(s => s[0] === 'd').length;

  $('#app').innerHTML = `
    <div class="home">
      <a class="tessera t-prenota" href="#prenota">
        <div class="ico">🚑</div><div class="tit">Prenota un mezzo</div>
        <div class="sub">Compila la richiesta: il responsabile la approva e ti contatta</div>
      </a>
      <a class="tessera t-calendario" href="#calendario">
        <div class="ico">📋</div><div class="tit">Calendario</div>
        <div class="sub" style="color:var(--testo-2)">Servizi e mezzi occupati o disponibili<br><b>${liberi} di ${S.mezzi.length}</b> mezzi disponibili adesso</div>
        <div class="stato-mini">${stato.map(([c, n]) => `<span class="${c}">${esc(n)}</span>`).join('')}</div>
      </a>
      <a class="tessera t-guasto" href="#guasto">
        <div class="ico">🔧</div><div class="tit">Segnala un guasto</div>
        <div class="sub">Un problema su un mezzo? Avvisa subito il responsabile</div>
      </a>
    </div>`;
};

// i Volontari partono sempre dalla Home
const calendarioOriginale = VISTE.calendario;
VISTE.calendario = async () => {
  if (S.ruolo === 'volontari' && !S.homeVista) { S.homeVista = true; location.hash = '#home'; return; }
  return calendarioOriginale();
};
const entraVolontariOriginale = entraVolontari;
entraVolontari = async function () { S.homeVista = false; return entraVolontariOriginale(); };

// sullo schermo in sede: dopo qualche minuto senza tocchi i Volontari tornano alla Home
let timerHome;
function azzeraTimerHome() {
  clearTimeout(timerHome);
  if (schermoSede() && S.ruolo === 'volontari' && location.hash !== '#home') {
    timerHome = setTimeout(() => { chiudiModal(); location.hash = '#home'; }, CONFIG.minutiInattivita * 60000);
  }
}
['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(ev => document.addEventListener(ev, azzeraTimerHome, { passive: true }));
window.addEventListener('hashchange', azzeraTimerHome);

// i Volontari vedono solo la Home: niente barra del menu, solo il pulsante per tornare indietro
document.head.insertAdjacentHTML('beforeend', '<style>body.vol #menu { display: none !important; } .torna { margin-bottom: 14px; }</style>');
['home', 'prenota', 'calendario', 'guasto'].forEach(id => {
  const vista = VISTE[id];
  VISTE[id] = async () => {
    document.body.classList.toggle('vol', S.ruolo === 'volontari');
    await vista();
    if (S.ruolo === 'volontari' && id !== 'home' && location.hash !== '#home') {
      $('#app').insertAdjacentHTML('afterbegin', '<a class="btn sec torna" href="#home">← Torna alla Home</a>');
    }
  };
});

if (S.ruolo) render();
