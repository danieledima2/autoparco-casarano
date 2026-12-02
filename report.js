/* =====================================================================
   AUTOPARCO CASARANO - pagina Report (solo Master e Consiglio)
   Uscite per mezzo e per mese, storico guasti, scadenze completate.
   Scaricabile in Excel o PDF.
   ===================================================================== */
'use strict';

PAGINE.splice(PAGINE.findIndex(p => p.id === 'riepilogo') + 1, 0, { id: 'report', t: 'Report' });

const LIBRERIE = {
  xlsx: 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
  jspdf: 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
  autotable: 'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js'
};
function caricaScript(url) {
  return new Promise((ok, ko) => {
    if ([...document.scripts].some(s => s.src === url)) return ok();
    const s = document.createElement('script'); s.src = url; s.onload = ok; s.onerror = () => ko(new Error('Impossibile caricare ' + url));
    document.head.appendChild(s);
  });
}
const ore = (i, f) => (new Date(f) - new Date(i)) / 3600000;
const fOre = h => (Math.round(h * 10) / 10).toLocaleString('it-IT');
const MESI = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];

async function datiReport(da, a) {
  const daIso = da.toISOString(), aIso = a.toISOString();
  const [uscite, guasti, scadenze] = await Promise.all([
    q(sb.from('prenotazioni').select('*').eq('stato', 'approvata').gte('inizio', daIso).lt('inizio', aIso).order('inizio')),
    q(sb.from('guasti').select('*').gte('creato_il', daIso).lt('creato_il', aIso).order('creato_il')),
    q(sb.from('storico_scadenze').select('*').gte('data_fatta', daIso.slice(0, 10)).lt('data_fatta', aIso.slice(0, 10)).order('data_fatta'))
  ]);

  // mesi del periodo
  const mesi = [];
  for (let d = new Date(da.getFullYear(), da.getMonth(), 1); d < a; d.setMonth(d.getMonth() + 1)) mesi.push([d.getFullYear(), d.getMonth()]);

  const perMezzo = S.mezzi.map(m => {
    const u = uscite.filter(x => x.mezzo_id === m.id);
    return {
      mezzo: m.nome, targa: m.targa || '',
      uscite: u.length, ore: u.reduce((t, x) => t + ore(x.inizio, x.fine), 0),
      gaia: u.filter(x => x.attivita_gaia_id).length,
      guasti: guasti.filter(g => g.mezzo_id === m.id).length,
      mesi: mesi.map(([y, mm]) => u.filter(x => { const d = new Date(x.inizio); return d.getFullYear() === y && d.getMonth() === mm; }).length)
    };
  });
  return { uscite, guasti, scadenze, mesi, perMezzo };
}

/* ---------------- tabelle (le stesse per pagina, Excel e PDF) ---------------- */
function tabelle(d) {
  const tUscitePerMezzo = {
    titolo: 'Uscite per mezzo',
    intest: ['Mezzo', 'Targa', 'Uscite', 'Ore totali', 'Di cui da GAIA', 'Guasti segnalati'],
    righe: d.perMezzo.map(r => [r.mezzo, r.targa, r.uscite, fOre(r.ore), r.gaia, r.guasti])
  };
  const tPerMese = {
    titolo: 'Uscite per mese',
    intest: ['Mezzo', ...d.mesi.map(([y, m]) => `${MESI[m]} ${String(y).slice(2)}`), 'Totale'],
    righe: d.perMezzo.map(r => [r.mezzo, ...r.mesi, r.uscite])
  };
  const tUscite = {
    titolo: 'Elenco delle uscite',
    intest: ['Data', 'Orario', 'Mezzo', 'Richiedente', 'Tipologia', 'Destinazione', 'Motivazione'],
    righe: d.uscite.map(u => [fData(u.inizio), stessoGiorno(u.inizio, u.fine) ? `${fOra(u.inizio)}-${fOra(u.fine)}` : `${fOra(u.inizio)} - ${fData(u.fine).slice(0, 5)} ${fOra(u.fine)}`, nomeMezzo(u.mezzo_id), nomeCompleto(u),
      (u.tipologia || '').replace(/^\S+\s/, m => /[a-z]/i.test(m) ? m : ''), u.destinazione || '', u.motivazione || ''])
  };
  const tGuasti = {
    titolo: 'Storico dei guasti',
    intest: ['Segnalato il', 'Mezzo', 'Gravità', 'Descrizione', 'Stato', 'Risolto il', 'Officina', 'Soluzione'],
    righe: d.guasti.map(g => [fData(g.creato_il), nomeMezzo(g.mezzo_id), { lieve: 'Lieve', grave: 'Grave', non_so: 'Da verificare' }[g.gravita],
      g.descrizione, g.stato === 'risolto' ? 'Risolto' : 'Aperto', g.risolto_il ? fData(g.risolto_il + 'T00:00') : '', g.officina || '', g.nota_risoluzione || ''])
  };
  const tScadenze = {
    titolo: 'Scadenze completate',
    intest: ['Fatta il', 'Mezzo', 'Tipo', 'Officina', 'Nota', 'Prossima scadenza'],
    righe: d.scadenze.map(s => [fData(s.data_fatta + 'T00:00'), nomeMezzo(s.mezzo_id), TIPI_SCADENZA[s.tipo] || s.tipo,
      s.officina || '', s.nota || '', s.prossima ? fData(s.prossima + 'T00:00') : ''])
  };
  return [tUscitePerMezzo, tPerMese, tUscite, tGuasti, tScadenze];
}

function tabellaHtml(t) {
  return `<h2>${esc(t.titolo)}</h2><div class="scroll"><table class="tab">
    <tr>${t.intest.map(h => `<th>${esc(h)}</th>`).join('')}</tr>
    ${t.righe.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${t.intest.length}" class="muted">Nessun dato nel periodo.</td></tr>`}
  </table></div>`;
}

/* ---------------- pagina ---------------- */
VISTE.report = async () => {
  const anno = new Date().getFullYear();
  const f = S.filtroReport || (S.filtroReport = { da: `${anno}-01-01`, a: `${anno}-12-31` });
  const da = new Date(f.da + 'T00:00'), a = addGiorni(new Date(f.a + 'T00:00'), 1);
  const d = await datiReport(da, a);
  const tab = tabelle(d);
  const periodo = `dal ${fData(da)} al ${fData(addGiorni(a, -1))}`;
  const totOre = d.perMezzo.reduce((t, r) => t + r.ore, 0);

  $('#app').innerHTML = `
    <h1>Report</h1>
    <form id="fRep" class="card"><div class="due">
      <label class="campo">Dal<input type="date" name="da" value="${f.da}" required></label>
      <label class="campo">Al<input type="date" name="a" value="${f.a}" required></label>
    </div>
    <div class="azioni">
      <button class="btn piccolo">Aggiorna</button>
      <button type="button" class="btn sec piccolo" data-p="mese">Questo mese</button>
      <button type="button" class="btn sec piccolo" data-p="anno">Quest'anno</button>
      <button type="button" class="btn sec piccolo" data-p="annoprec">Anno scorso</button>
    </div></form>
    <div class="grid mezzi">
      <div class="mezzo st-servizio"><div class="nome">${d.uscite.length}</div><div class="stato">Uscite</div></div>
      <div class="mezzo st-servizio"><div class="nome">${fOre(totOre)}</div><div class="stato">Ore di utilizzo</div></div>
      <div class="mezzo st-fuori"><div class="nome">${d.guasti.length}</div><div class="stato">Guasti segnalati</div></div>
      <div class="mezzo st-disponibile"><div class="nome">${d.scadenze.length}</div><div class="stato">Scadenze fatte</div></div>
    </div>
    <div class="azioni" style="margin:14px 0">
      <button class="btn" id="xls">📊 Scarica Excel</button>
      <button class="btn" id="pdf">📄 Scarica PDF</button>
    </div>
    <p class="muted">Periodo ${periodo}. Le uscite contano le prenotazioni approvate (anche quelle assegnate alle attività GAIA).</p>
    ${tab.map(tabellaHtml).join('')}`;

  $('#fRep').onsubmit = e => { e.preventDefault(); S.filtroReport = { da: e.target.da.value, a: e.target.a.value }; render(); };
  $$('[data-p]').forEach(b => b.onclick = () => {
    const oggi = new Date(), y = oggi.getFullYear(), iso = x => locale(x).slice(0, 10);
    if (b.dataset.p === 'mese') S.filtroReport = { da: iso(new Date(y, oggi.getMonth(), 1)), a: iso(new Date(y, oggi.getMonth() + 1, 0)) };
    if (b.dataset.p === 'anno') S.filtroReport = { da: `${y}-01-01`, a: `${y}-12-31` };
    if (b.dataset.p === 'annoprec') S.filtroReport = { da: `${y - 1}-01-01`, a: `${y - 1}-12-31` };
    render();
  });
  const nomeFile = `Report autoparco ${f.da} - ${f.a}`;

  $('#xls').onclick = async () => {
    try {
      await caricaScript(LIBRERIE.xlsx);
      const wb = XLSX.utils.book_new();
      tab.forEach(t => {
        const ws = XLSX.utils.aoa_to_sheet([[`Autoparco Casarano – ${t.titolo}`], [`Periodo ${periodo}`], [], t.intest, ...t.righe]);
        ws['!cols'] = t.intest.map((h, i) => ({ wch: Math.min(45, Math.max(h.length, ...t.righe.map(r => String(r[i] ?? '').length)) + 2) }));
        XLSX.utils.book_append_sheet(wb, ws, t.titolo.slice(0, 31));
      });
      XLSX.writeFile(wb, nomeFile + '.xlsx');
    } catch (err) { errore(err); }
  };

  $('#pdf').onclick = async () => {
    try {
      await caricaScript(LIBRERIE.jspdf); await caricaScript(LIBRERIE.autotable);
      const doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const rosso = [198, 40, 40];
      doc.setFillColor(...rosso); doc.rect(0, 0, 297, 22, 'F');
      doc.setTextColor(255); doc.setFontSize(18); doc.text('Autoparco Casarano – Report', 14, 14);
      doc.setTextColor(40); doc.setFontSize(11);
      doc.text(`Periodo ${periodo}  ·  Uscite: ${d.uscite.length}  ·  Ore: ${fOre(totOre)}  ·  Guasti: ${d.guasti.length}  ·  Scadenze fatte: ${d.scadenze.length}`, 14, 30);
      let y = 36;
      tab.forEach(t => {
        if (y > 180) { doc.addPage(); y = 16; }
        doc.setFontSize(13); doc.setTextColor(...rosso); doc.text(t.titolo, 14, y);
        doc.autoTable({
          startY: y + 3, head: [t.intest], body: t.righe.length ? t.righe : [['Nessun dato nel periodo']],
          styles: { fontSize: 8.5, cellPadding: 1.8 }, headStyles: { fillColor: rosso, textColor: 255 },
          alternateRowStyles: { fillColor: [253, 236, 236] }, margin: { left: 14, right: 14 }
        });
        y = doc.lastAutoTable.finalY + 12;
      });
      const n = doc.getNumberOfPages();
      for (let i = 1; i <= n; i++) {
        doc.setPage(i); doc.setFontSize(8); doc.setTextColor(120);
        doc.text(`Generato il ${fDataOra(new Date())} – pagina ${i} di ${n}`, 14, 205);
      }
      doc.save(nomeFile + '.pdf');
    } catch (err) { errore(err); }
  };
};

// se l'app è già partita prima di questo file, aggiorna menu e pagina
if (S.ruolo) render();
