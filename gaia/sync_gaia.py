"""
AUTOPARCO CASARANO - lettura delle attività del comitato da GAIA
Gira su GitHub ogni ora. Legge il calendario di GAIA delle prossime settimane
e lo manda al database (Supabase), che sposta o libera i mezzi assegnati.
Nei log non viene scritto nessun dato personale.
"""
import os, re, sys, json
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
import requests
from bs4 import BeautifulSoup

GAIA = "https://gaia.cri.it"
ROMA = ZoneInfo("Europe/Rome")
SETTIMANE = 8          # quante settimane in avanti leggere
FINESTRA = 14          # GAIA accetta finestre di al massimo ~2 settimane


def accedi(s: requests.Session, utente: str, password: str) -> None:
    r = s.get(f"{GAIA}/login/", timeout=30)
    csrf = BeautifulSoup(r.text, "html.parser").find("input", {"name": "csrfmiddlewaretoken"})["value"]
    r = s.post(f"{GAIA}/login/", data={
        "csrfmiddlewaretoken": csrf,
        "jorvik_login_view-current_step": "auth",
        "auth-username": utente,
        "auth-password": password,
        "next": "",
    }, headers={"Referer": f"{GAIA}/login/"}, timeout=30)
    prova = s.get(f"{GAIA}/attivita/calendario/", timeout=30)
    if "/login" in prova.url or "auth-password" in prova.text:
        sys.exit("Accesso a GAIA non riuscito: controlla utente e password nei Secrets di GitHub")


def leggi_finestra(html: str, inizio: date) -> list:
    """Legge una pagina del calendario. La riga i della tabella è il giorno inizio + i."""
    soup = BeautifulSoup(html, "html.parser")
    tabella = soup.select_one("table.table")
    if not tabella:
        return []
    turni = []
    for i, riga in enumerate(tabella.select("tbody > tr")):
        cella_giorno = riga.select_one("td.calendario-giorno")
        if not cella_giorno:
            continue
        giorno = inizio + timedelta(days=i)
        numero = cella_giorno.select_one(".giorno")
        if numero and numero.get_text(strip=True).isdigit() and int(numero.get_text(strip=True)) != giorno.day:
            # sicurezza: se la riga non corrisponde al giorno atteso, cerco il giorno giusto vicino
            for delta in range(-3, 4):
                if (giorno + timedelta(days=delta)).day == int(numero.get_text(strip=True)):
                    giorno = giorno + timedelta(days=delta)
                    break
        for t in riga.select("div.calendario-turno"):
            link = t.select_one("a[href*='link-permanente']")
            att = t.select_one("a.piu-grande")
            orario = t.select_one(".calendario-turno-riga1 .grassetto")
            if not (link and orario):
                continue
            m = re.search(r"link-permanente/(\d+)", link["href"])
            o = re.search(r"(\d{1,2}):(\d{2})\s*[—–-]\s*(\d{1,2}):(\d{2})", orario.get_text(" ", strip=True))
            if not (m and o):
                continue
            h1, m1, h2, m2 = map(int, o.groups())
            ini = datetime(giorno.year, giorno.month, giorno.day, h1, m1, tzinfo=ROMA)
            fin = datetime(giorno.year, giorno.month, giorno.day, h2 % 24, m2, tzinfo=ROMA)
            if fin <= ini:                      # turno che finisce dopo mezzanotte
                fin += timedelta(days=1)
            titolo = att.get_text(" ", strip=True) if att else ""
            nome_turno = link.get_text(" ", strip=True)
            if nome_turno and nome_turno.lower() != "nuovo turno":
                titolo = f"{titolo} – {nome_turno}" if titolo else nome_turno
            luogo = ""
            for col in t.select(".calendario-turno-riga2 .col-md-5"):
                testo = col.get_text(" ", strip=True)
                if testo and "sconosciuta" not in testo.lower():
                    luogo = testo
            turni.append({"id": m.group(1), "titolo": titolo or "Attività GAIA", "luogo": luogo,
                          "inizio": ini.isoformat(), "fine": fin.isoformat()})
    return turni


def leggi_calendario(s: requests.Session, da: date, settimane: int) -> list:
    tutti, giorno, fine = {}, da, da + timedelta(weeks=settimane)
    while giorno < fine:
        a = min(giorno + timedelta(days=FINESTRA - 1), fine - timedelta(days=1))
        url = f"{GAIA}/attivita/calendario/{giorno:%d-%m-%Y}/{a:%d-%m-%Y}/"
        r = s.get(url, timeout=60)
        r.raise_for_status()
        for t in leggi_finestra(r.text, giorno):
            tutti[t["id"]] = t
        giorno = a + timedelta(days=1)
    return list(tutti.values())


def main():
    utente, password = os.environ["GAIA_UTENTE"], os.environ["GAIA_PASSWORD"]
    url, chiave = os.environ["SUPABASE_URL"].rstrip("/"), os.environ["SUPABASE_SECRET"]
    oggi = datetime.now(ROMA).date()
    s = requests.Session()
    s.headers["User-Agent"] = "Mozilla/5.0 (Autoparco Casarano)"
    accedi(s, utente, password)
    turni = leggi_calendario(s, oggi, SETTIMANE)
    if not turni:
        # sicurezza: se non trovo niente (pagina cambiata?) non tocco il database
        sys.exit("Nessuna attività trovata su GAIA: controllo saltato per sicurezza")
    da = datetime(oggi.year, oggi.month, oggi.day, tzinfo=ROMA)
    a = da + timedelta(weeks=SETTIMANE)
    r = requests.post(f"{url}/rest/v1/rpc/sync_attivita_gaia",
                      headers={"apikey": chiave, "Content-Type": "application/json"},
                      data=json.dumps({"p_dati": turni, "p_da": da.isoformat(), "p_a": a.isoformat()}), timeout=60)
    if r.status_code >= 300:
        sys.exit(f"Errore dal database: {r.status_code} {r.text[:300]}")
    print(f"Lette {len(turni)} attività da GAIA. Risultato: {r.text}")


if __name__ == "__main__":
    main()
