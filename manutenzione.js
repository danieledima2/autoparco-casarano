/* =====================================================================
   AUTOPARCO CASARANO - pagina Manutenzione (solo Master e Consiglio)
   Manutenzioni programmate e fatte, revisioni e scadenze in un'unica vista.
   ===================================================================== */
'use strict';

PAGINE.splice(PAGINE.findIndex(p => p.id === 'scadenze'), 0, { id: 'manutenzione', t: 'Manutenzione' });

const TIPI_MANUTENZIONE = ['Tagliando', 'Revisione', 'Cambio gomme', 'Freni', 'Batteria', 'Carrozzeria', 'Impianto elettrico',
  'Climatizzazione', 'Dispositivi di emergenza', 'Estintore', 'Pulizia / sanificazione', 'Altro'];
const giorniA = d => Math.round((new Date(d + 'T00:00') - oggi0()) / 86400000);
const fGiorni = g => g < 0 ? `scaduta da ${-g} gg` : g === 0 ? 'oggi' : g === 1 ? 'domani' : `tra ${g} gg`;
const clsGiorni = g => g <= 7 ? 'gg-7' : g <= 30 ? 'gg-30' : 'gg-ok';

VISTE.manutenzione = async () => {
  const filtro = S.filtroMan || '';
  const [man, scad, storico, guasti] = await Promise.all([
    q(sb.from('manutenzioni').select('*').order('data_prevista', { ascending: true })),
    q(sb.from('scadenze').select('*').order('data_scadenza')),
    q(sb.from('storico_scadenze').select('*').order('data_fatta', { ascending: false }).limit(200)),
    q(sb.from('guasti').select('*').eq('stato', 'risolto').order('risolto_il', { ascending: false }).limit(200))
  ]);
  const delMezzo = x => !filtro || x.mezzo_id === filtro;

  // --- in programma: manutenzioni programmate + scadenze (tutte, ordinate per data)
  const programma = [
    ...man.filter(m => m.stato === 'programmata' && delMezzo(m)).map(m => ({
      data: m.data_prevista, tipo: 'man', id: m.id, mezzo: m.mezzo_id, titolo: m.tipo,
      dett: [m.descrizione, m.officina && 'Officina: ' + m.officina, m.prenotazione_id && '🚫 mezzo bloccato nel calendario'].filter(Boolean).join(' · ')
    })),
    ...scad.filter(delMezzo).map(s => ({
      data: s.data_scadenza, tipo: 'scad', id: s.id, mezzo: s.mezzo_id, titolo: 'Scadenza ' + (TIPI_SCADENZA[s.tipo] || s.tipo).toLowerCase(), dett: ''
    }))
  ].sort((a, b) => (a.data || '9999') < (b.data || '9999') ? -1 : 1);

  // --- fatte: manutenzioni fatte + scadenze completate + guasti risolti
  const fatte = [
    ...man.filter(m => m.stato === 'fatta' && delMezzo(m)).map(m => ({
      data: m.data_fatta, mezzo: m.mezzo_id, titolo: m.tipo, origine: 'Manutenzione', id: m.id,
      dett: [m.descrizione, m.officina && 'Officina: ' + m.officina, m.nota].filter(Boolean).join(' · ')
    })),
    ...storico.filter(delMezzo).map(s => ({
      data: s.data_fatta, mezzo: s.mezzo_id, titolo: TIPI_SCADENZA[s.tipo] || s.tipo, origine: 'Scadenza',
      dett: [s.officina && 'Officina: ' + s.officina, s.nota, s.prossima && 'Prossima: ' + fData(s.prossima + 'T00:00')].filter(Boolean).join(' · ')
    })),
    ...guasti.filter(delMezzo).map(g => ({
      data: g.risolto_il, mezzo: g.mezzo_id, titolo: 'Riparazione guasto', origine: 'Guasto',
      dett: [g.descrizione, g.officina && 'Officina: ' + g.officina, g.nota_risoluzione].filter(Boolean).join(' · ')
    }))
  ].sort((a, b) => (a.data || '') > (b.data || '') ? -1 : 1);

  // --- quadro revisioni e scadenze per mezzo
  const mezziVis = S.mezzi.filter(m => !filtro || m.id === filtro);
  const cellaScad = (m, tipo) => {
    const s = scad.find(x => x.mezzo_id === m.id && x.tipo === tipo);
    if (!s) return '<td class="muted">—</td>';
    const g = giorniA(s.data_scadenza);
    return `<td><span class="${clsGiorni(g)}">${fData(s.data_scadenza + 'T00:00')}</span><br><span class="muted">${fGiorni(g)}</span></td>`;
  };
  const prossimaMan = m => {
    const p = man.filter(x => x.mezzo_id === m.id && x.stato === 'programmata' && x.data_prevista).sort((a, b) => a.data_prevista < b.data_prevista ? -1 : 1)[0];
    return p ? `${esc(p.tipo)}<br><span class="muted">${fData(p.data_prevista + 'T00:00')}</span>` : '<span class="muted">—</span>';
  };

  $('#app').innerHTML = `
    <h1>🛠️ Manutenzione</h1>
    <div class="azioni" style="margin-bottom:12px">
      <button class="btn" id="nuovaProg">+ Programma manutenzione</button>
      <button class="btn sec" id="nuovaFatta">+ Registra manutenzione fatta</button>
      <select id="filtroMezzo" style="max-width:260px;margin:0"><option value="">Tutti i mezzi</option>
        ${S.mezzi.map(m => `<option value="${m.id}" ${filtro === m.id ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select>
    </div>

    <h2>Revisioni e scadenze</h2>
    <div class="scroll"><table class="tab">
      <tr><th>Mezzo</th>${Object.values(TIPI_SCADENZA).map(t => `<th>${t}</th>`).join('')}<th>Prossima manutenzione</th></tr>
      ${mezziVis.map(m => `<tr><td><b>${esc(m.nome)}</b><br><span class="muted">${esc(m.targa || '')}</span></td>
        ${Object.keys(TIPI_SCADENZA).map(t => cellaScad(m, t)).join('')}<td>${prossimaMan(m)}</td></tr>`).join('')}
    </table></div>
    <p class="muted">${master() ? 'Le date delle scadenze si cambiano dalla pagina <a href="#scadenze">Scadenze</a>.' : 'Le scadenze le aggiorna il responsabile autoparco.'}</p>

    <h2>In programma</h2>
    ${programma.map(p => {
      const g = p.data ? giorniA(p.data) : null;
      return `<div class="card" style="display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap">
        <div style="min-width:110px"><b class="${g === null ? '' : clsGiorni(g)}">${p.data ? fData(p.data + 'T00:00') : 'Da fissare'}</b>
          <div class="muted">${g === null ? '' : fGiorni(g)}</div></div>
        <div style="flex:1;min-width:200px"><b>${esc(nomeMezzo(p.mezzo))}</b> – ${esc(p.titolo)}
          <span class="chip ${p.tipo === 'man' ? 'gaia' : 'in_attesa'}">${p.tipo === 'man' ? 'Manutenzione' : 'Scadenza'}</span>
          ${p.dett ? `<div class="muted">${esc(p.dett)}</div>` : ''}</div>
        ${p.tipo === 'man' ? `<div class="azioni" style="margin:0">
          <button class="btn verde piccolo" data-fatta="${p.id}">Segna come fatta</button>
          <button class="btn sec piccolo" data-mod="${p.id}">Modifica</button>
          <button class="btn sec piccolo" data-del="${p.id}">Elimina</button></div>`
          : (master() ? `<a class="btn sec piccolo" href="#scadenze">Gestisci</a>` : '')}
      </div>`;
    }).join('') || '<div class="card muted">Niente in programma.</div>'}

    <h2>Manutenzioni fatte</h2>
    <div class="scroll"><table class="tab">
      <tr><th>Data</th><th>Mezzo</th><th>Intervento</th><th>Origine</th><th>Dettagli</th><th></th></tr>
      ${fatte.map(f => `<tr><td>${f.data ? fData(f.data + 'T00:00') : ''}</td><td>${esc(nomeMezzo(f.mezzo))}</td><td>${esc(f.titolo)}</td>
        <td><span class="chip ${f.origine === 'Guasto' ? 'grave' : f.origine === 'Scadenza' ? 'in_attesa' : 'gaia'}">${f.origine}</span></td>
        <td>${esc(f.dett)}</td><td>${f.id ? `<button class="btn sec piccolo" data-mod="${f.id}">Modifica</button>` : ''}</td></tr>`).join('')
        || '<tr><td colspan="6" class="muted">Nessuna manutenzione registrata.</td></tr>'}
    </table></div>`;

  $('#filtroMezzo').onchange = e => { S.filtroMan = e.target.value; render(); };
  $('#nuovaProg').onclick = () => finestraManutenzione({ stato: 'programmata', mezzo_id: filtro });
  $('#nuovaFatta').onclick = () => finestraManutenzione({ stato: 'fatta', mezzo_id: filtro, data_fatta: locale(new Date()).slice(0, 10) });
  $$('[data-mod]').forEach(b => b.onclick = () => finestraManutenzione(man.find(m => m.id === b.dataset.mod)));
  $$('[data-fatta]').forEach(b => b.onclick = () => {
    const m = man.find(x => x.id === b.dataset.fatta);
    finestraManutenzione({ ...m, stato: 'fatta', data_fatta: locale(new Date()).slice(0, 10) });
  });
  $$('[data-del]').forEach(b => b.onclick = async () => {
    const m = man.find(x => x.id === b.dataset.del);
    if (!confirm(`Eliminare "${m.tipo}" di ${nomeMezzo(m.mezzo_id)}?`)) return;
    try {
      if (m.prenotazione_id) await q(sb.rpc('gestisci_prenotazione', { p_id: m.prenotazione_id, p_azione: 'annulla' }));
      await q(sb.from('manutenzioni').delete().eq('id', m.id));
      toast('Manutenzione eliminata'); render();
    } catch (err) { errore(err); }
  });
};

function finestraManutenzione(m = {}) {
  const fatta = m.stato === 'fatta';
  apriModal(`<h2>${m.id ? (fatta && m.data_prevista && !m.data_fatta ? 'Manutenzione fatta' : 'Modifica manutenzione') : fatta ? 'Registra manutenzione fatta' : 'Programma manutenzione'}</h2>
    <form id="fMan">
      <label class="campo"><span class="req">Mezzo</span><select name="mezzo" required><option value="">Scegli…</option>
        ${S.mezzi.map(x => `<option value="${x.id}" ${m.mezzo_id === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>
      <label class="campo"><span class="req">Intervento</span><input type="text" name="tipo" list="tipiMan" value="${esc(m.tipo || '')}" required placeholder="Es. Tagliando">
        <datalist id="tipiMan">${TIPI_MANUTENZIONE.map(t => `<option value="${esc(t)}">`).join('')}</datalist></label>
      <label class="campo">Descrizione<textarea name="descrizione">${esc(m.descrizione || '')}</textarea></label>
      <label class="campo">Officina<input type="text" name="officina" value="${esc(m.officina || '')}"></label>
      <div class="due">
        <label class="campo"><span class="${fatta ? '' : 'req'}">Data prevista</span><input type="date" name="prevista" value="${m.data_prevista || ''}" ${fatta ? '' : 'required'}></label>
        <label class="campo"><span class="${fatta ? 'req' : ''}">Data in cui è stata fatta</span><input type="date" name="fatta" value="${m.data_fatta || ''}" ${fatta ? 'required' : ''}></label>
      </div>
      ${fatta ? `<label class="campo">Nota (cosa è stato fatto)<textarea name="nota">${esc(m.nota || '')}</textarea></label>` : ''}
      ${!fatta && !m.prenotazione_id ? `<div class="scelte"><label><input type="checkbox" name="fermo" id="fermo">
        Il mezzo resta <b>fermo in officina</b>: bloccalo nel calendario</label></div>
        <div id="bloccoFermo" class="due" hidden>
          <label class="campo">Fermo dal<input type="datetime-local" name="fermoDa"></label>
          <label class="campo">Fino al<input type="datetime-local" name="fermoA"></label>
        </div>` : ''}
      ${m.prenotazione_id && !fatta ? '<p class="muted">🚫 Il mezzo è già bloccato nel calendario per questa manutenzione.</p>' : ''}
      <div class="azioni"><button class="btn">Salva</button><button type="button" class="btn sec" onclick="chiudiModal()">Chiudi</button></div>
    </form>`);
  const f = $('#fMan');
  if ($('#fermo')) {
    $('#fermo').onchange = () => {
      $('#bloccoFermo').hidden = !$('#fermo').checked;
      if ($('#fermo').checked && f.prevista.value && !f.fermoDa.value) {
        f.fermoDa.value = f.prevista.value + 'T08:00'; f.fermoA.value = f.prevista.value + 'T18:00';
      }
    };
  }
  f.onsubmit = async e => {
    e.preventDefault();
    const dati = {
      mezzo_id: f.mezzo.value, tipo: f.tipo.value.trim(), descrizione: f.descrizione.value.trim(), officina: f.officina.value.trim(),
      data_prevista: f.prevista.value || null, data_fatta: f.fatta.value || null,
      stato: f.fatta.value ? 'fatta' : 'programmata'
    };
    if (f.nota) dati.nota = f.nota.value.trim();
    try {
      if ($('#fermo') && $('#fermo').checked) {
        if (!f.fermoDa.value || !f.fermoA.value) return toast('Indica da quando a quando il mezzo resta fermo', true);
        dati.prenotazione_id = await q(sb.rpc('crea_prenotazione', { p: {
          mezzo_id: dati.mezzo_id, inizio: new Date(f.fermoDa.value).toISOString(), fine: new Date(f.fermoA.value).toISOString(),
          tipologia: '🛠️ Manutenzione', motivazione: 'Manutenzione: ' + dati.tipo, destinazione: dati.officina || 'Officina' } }));
      }
      if (m.id) await q(sb.from('manutenzioni').update(dati).eq('id', m.id));
      else await q(sb.from('manutenzioni').insert(dati));
      chiudiModal(); toast('Manutenzione salvata'); render();
    } catch (err) { errore(err); }
  };
}

if (S.ruolo) render();
