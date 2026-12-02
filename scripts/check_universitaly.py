"""
JEEXPERT - Suivi automatique des pré-inscriptions Universitaly
----------------------------------------------------------------
Tourne sur VOTRE ordinateur. Lit les comptes Universitaly dans Airtable
(table Accounts), se connecte à chaque compte, lit le statut de la
pré-inscription (pre-enrollment / visa) et écrit le résultat :
  - toujours dans un fichier CSV (resultats/AAAA-MM-JJ_HH-MM-SS_ffffff.csv)
  - dans Airtable (table Prospects) seulement si DRY_RUN=0 et UPDATE_FIELD défini

Installation (une seule fois) :
    pip install playwright python-dotenv requests
    playwright install chromium

Lancement :
    python check_universitaly.py            # tous les comptes
    python check_universitaly.py --only "nom@gmail.com"   # un seul compte (test)
    python check_universitaly.py --show     # navigateur visible (pour déboguer)
"""

import argparse
import csv
import json
import os
import re
import sys
import time
from datetime import datetime
from getpass import getpass
from pathlib import Path
from urllib.parse import urlsplit

import requests
from dotenv import load_dotenv
from playwright.sync_api import Error as PWError
from playwright.sync_api import TimeoutError as PWTimeout
from playwright.sync_api import sync_playwright

load_dotenv()

# --- Configuration (.env) -------------------------------------------------
AIRTABLE_TOKEN = os.getenv("AIRTABLE_TOKEN") or os.getenv("AIRTABLE_API_KEY", "")
BASE_ID = os.getenv("BASE_ID", "appkqvTuc8F0AhWPp")            # Core Prospect (Italy-Prospect)
ACCOUNTS_TABLE = os.getenv("ACCOUNTS_TABLE", "tblEQbtTmVkMlTbUV")  # Accounts
PROSPECTS_TABLE = os.getenv("PROSPECTS_TABLE", "tblQPh56AAmCe1bTj")  # Prospects
ACCOUNT_LABEL = os.getenv("ACCOUNT_LABEL", "Universitaly")      # valeur de "Account label"
UPDATE_FIELD = os.getenv("UPDATE_FIELD", "")                    # champ texte Prospects à remplir (vide = pas d'écriture)
UPDATE_DATE_FIELD = os.getenv("UPDATE_DATE_FIELD", "")          # champ date "dernière vérif" (optionnel)
DRY_RUN = os.getenv("DRY_RUN", "1") != "0"
PAUSE_SECONDS = int(os.getenv("PAUSE_SECONDS", "8"))           # pause entre comptes (rester poli avec le site)

# IDs des champs de la table Accounts
F_USER = "fld6GymQ8Gh6hQnwX"      # Mail / User Name
F_LABEL = "fldU8qYxw1o9pJaoF"     # Account label
F_PROSPECT = "flduaQtpEJlr03ivQ"  # Full  name (lien vers Prospects)
F_PASSWORD = "fld18yBzVSD5BtP3y"  # Password

PORTAL_URL = "https://universitaly-private.cineca.it/"
LOGIN_USER = "input#username:visible, input[name='username']:visible"
APPLICATIONS_HEADING = re.compile(r"lista domande|list of applications", re.I)
OUT_DIR = Path(__file__).parent / "resultats"

# Statuts connus de la pré-inscription Universitaly (IT / EN), du plus avancé au moins avancé.
# Le premier trouvé dans la page est retenu. À ajuster après le premier essai si besoin.
KNOWN_STATUSES = [
    (r"visto\s+(rilasciato|concesso)|visa\s+(issued|granted)", "Visa délivré"),
    (r"visto\s+(rifiutato|negato)|visa\s+(refused|denied|rejected)", "Visa refusé"),
    (r"(inoltrat[ao]|trasmess[ao])\s+(alla|all')\s*rappresentanza|forwarded\s+to\s+(the\s+)?(embassy|consulate|representation)", "Transmise à l'ambassade"),
    (r"(approvat[ao]|accettat[ao])\s+(dall'|dalla\s+)?(universit|ateneo|istituzione)|approved\s+by\s+(the\s+)?(university|institution)", "Approuvée par l'université"),
    (r"(rifiutat[ao]|respint[ao])\s+(dall'|dalla\s+)?(universit|ateneo|istituzione)|rejected\s+by\s+(the\s+)?(university|institution)", "Refusée par l'université"),
    (r"(in\s+attesa|waiting|pending).{0,40}(universit|ateneo|institution)", "En attente université"),
    (r"(richiesta\s+di\s+integrazion|integration\s+request|documents?\s+requested)", "Documents demandés"),
    (r"\b(rinuncia(?:t[ao])?|withdrawn)\b", "Renonciation"),
    (r"(inviat[ao]|submitted|sent)", "Envoyée"),
    (r"(bozza|draft)", "Brouillon (non envoyée)"),
]


# --- Airtable --------------------------------------------------------------
def airtable_get_accounts(only=None):
    url = f"https://api.airtable.com/v0/{BASE_ID}/{ACCOUNTS_TABLE}"
    headers = {"Authorization": f"Bearer {AIRTABLE_TOKEN}"}
    formula = f"FIND({json.dumps(ACCOUNT_LABEL)}, ARRAYJOIN({{Account label}}))"
    if only:
        email = json.dumps(only.strip().lower(), ensure_ascii=False)
        formula = f"AND({formula}, LOWER(TRIM({{Mail / User Name}})) = {email})"
    params = {
        "returnFieldsByFieldId": "true",
        "filterByFormula": formula,
        "fields[]": [F_USER, F_PASSWORD, F_PROSPECT],
        "pageSize": 100,
    }
    records, offset = [], None
    while True:
        if offset:
            params["offset"] = offset
        r = requests.get(url, headers=headers, params=params, timeout=30)
        r.raise_for_status()
        data = r.json()
        records += data.get("records", [])
        offset = data.get("offset")
        if not offset:
            return records


def airtable_get_prospect_names(ids):
    if not ids:
        return {}
    url = f"https://api.airtable.com/v0/{BASE_ID}/{PROSPECTS_TABLE}"
    headers = {"Authorization": f"Bearer {AIRTABLE_TOKEN}"}
    names = {}
    for i in range(0, len(ids), 50):
        chunk = ids[i:i + 50]
        formula = "OR(" + ",".join(f"RECORD_ID()='{x}'" for x in chunk) + ")"
        r = requests.get(url, headers=headers, timeout=30, params={
            "filterByFormula": formula, "fields[]": ["Name", "Surname"]})
        r.raise_for_status()
        for rec in r.json().get("records", []):
            f = rec.get("fields", {})
            names[rec["id"]] = f"{f.get('Name', '')} {f.get('Surname', '')}".strip()
    return names


def airtable_update_prospect(prospect_id, status_text):
    url = f"https://api.airtable.com/v0/{BASE_ID}/{PROSPECTS_TABLE}/{prospect_id}"
    headers = {"Authorization": f"Bearer {AIRTABLE_TOKEN}", "Content-Type": "application/json"}
    fields = {UPDATE_FIELD: status_text}
    if UPDATE_DATE_FIELD:
        fields[UPDATE_DATE_FIELD] = datetime.now().strftime("%Y-%m-%d")
    r = requests.patch(url, headers=headers, json={"fields": fields, "typecast": True}, timeout=30)
    r.raise_for_status()


# --- Universitaly -----------------------------------------------------------
def has_captcha(page):
    challenges = page.locator('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"]')
    return any(frame.is_visible() for frame in challenges.all())


def login(page, user, password):
    try:
        page.goto(PORTAL_URL, wait_until="domcontentloaded", timeout=25000)
    except PWTimeout:
        return "Délai dépassé à l’ouverture du portail Universitaly."
    except PWError:
        return "Impossible de joindre le portail Universitaly depuis ce navigateur."
    auth_url = urlsplit(page.url)
    if auth_url.scheme != "https" or auth_url.hostname not in {"sso.mur.gov.it", "universitaly-private.cineca.it"}:
        return "Page de connexion inattendue"
    credential_link = page.locator("#show-login-form:visible")
    username = page.locator(LOGIN_USER).first
    try:
        username.or_(credential_link).first.wait_for(timeout=10000)
        if credential_link.is_visible():
            credential_link.click(timeout=5000)
        username.wait_for(timeout=5000)
    except PWTimeout:
        return "Délai dépassé en attendant le formulaire de connexion Universitaly."
    if has_captcha(page):
        return "CAPTCHA"
    try:
        username.fill(user, timeout=5000)
        page.locator("input#password:visible, input[name='password']:visible").first.fill(password, timeout=5000)
        page.locator("#kc-login:visible, #login-form button[type='submit']:visible, #login-form input[type='submit']:visible").first.click(timeout=5000, no_wait_after=True)
        page.wait_for_url(re.compile(r"^https://universitaly-private\.cineca\.it/index\.php/dashboard(?:[/?#]|$)"),
                          wait_until="domcontentloaded", timeout=20000)
    except PWTimeout:
        if has_captcha(page):
            return "CAPTCHA"
        body = page.locator("body").inner_text(timeout=3000).lower()
        if re.search(r"invalid|non valid|errat|incorrect|non valide", body):
            return "IDENTIFIANTS INVALIDES"
        return "Délai dépassé après l’envoi des identifiants Universitaly."
    return "OK"


def open_preenrollment(page):
    """Essaie d'ouvrir la page des pré-inscriptions depuis le menu."""
    link = page.get_by_role("link", name=re.compile(r"pre-?iscrizion|pre-?enrol", re.I))
    link.click(timeout=8000, no_wait_after=True)
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        for candidate in reversed(page.context.pages):
            if not candidate.get_by_role("heading", name=APPLICATIONS_HEADING).first.is_visible():
                continue
            url = urlsplit(candidate.url)
            if url.scheme == "https" and url.hostname in {"studenti-internazionali.cineca.it", "universitaly-private.cineca.it"}:
                return candidate
        time.sleep(0.25)
    raise PWTimeout("Applications list did not open")


def detect_status(text):
    low = text.lower()
    for pattern, label in KNOWN_STATUSES:
        if re.search(pattern, low):
            return label
    return "Statut non reconnu"


def latest_application_status(text, application_count):
    year_pattern = re.compile(
        r"\b(?:pre[- ]?iscrizione|pre[- ]?enrol[l]?ment)\s+"
        r"(?:a\s*\.?\s*a\s*\.?\s*|academic year\s+)?"
        r"(20\d{2})\s*[/–-]\s*(20\d{2})\b",
        re.I,
    )
    starts = list(year_pattern.finditer(text))
    year = ""
    if starts and len(starts) == application_count:
        newest_year = max(match.groups() for match in starts)
        newest = [i for i, match in enumerate(starts) if match.groups() == newest_year]
        year = f"{'/'.join(newest_year)} — "
        statuses = []
        for number, index in enumerate(newest, 1):
            end = starts[index + 1].start() if index + 1 < len(starts) else len(text)
            application = text[starts[index].end():end]
            label = ""
            if len(newest) > 1:
                institution = re.search(
                    r"(?:inviat[ao]\s+all['’]istituzione|sent\s+to\s+the\s+institution)\s+"
                    r"(.+?)(?=\s+(?:il|on)\s+\d|\s*\||$)",
                    application.splitlines()[0] if application.splitlines() else "",
                    re.I,
                )
                label = f"Demande {number}"
                if institution:
                    label += f" · {institution.group(1).strip()}"
                label += " — "
            statuses.append(year + label + application_visa_outcome(application))
        return "\n".join(statuses)
    elif application_count != 1:
        return "Statut non vérifié : impossible d’identifier la demande la plus récente"

    return application_visa_outcome(text)


def application_visa_outcome(text):
    visa_lines = [line.strip() for line in text.splitlines() if re.search(
        r"\b(visto|visa)\b[^\n]*\b(rilasciato|rifiutato|negato|issued|granted|refused|denied)\b",
        line, re.I)]
    if len(visa_lines) == 1:
        return visa_lines[0]
    return "Statut non vérifié : aucun résultat de visa unique dans la demande"


def read_explicit_status(page):
    application_link = page.get_by_role(
        "link", name=re.compile(r"vai alla domanda|go to (the )?application", re.I))
    application_count = application_link.count()
    applications = page.get_by_role("list").filter(has=application_link)
    if application_count and applications.count():
        return latest_application_status(applications.last.inner_text(), application_count)
    if application_count > 1:
        return "Statut non vérifié : impossible d’identifier la demande la plus récente"

    results = []
    for table in page.get_by_role("table").all():
        rows = table.get_by_role("row").all()
        if len(rows) < 2:
            continue
        headings = rows[0].get_by_role("columnheader").all_inner_texts()
        columns = [i for i, heading in enumerate(headings)
                   if re.search(r"\b(stato|status|esito)\b", heading, re.I)]
        for row in rows[1:]:
            cells = row.get_by_role("cell").all_inner_texts()
            results.extend((headings[i].strip(), cells[i].strip())
                           for i in columns if i < len(cells) and cells[i].strip())
    if not results:
        return "Statut non vérifié : aucun champ de statut identifié"
    if len(results) != 1:
        return "Statut non vérifié : plusieurs champs de statut sont affichés"
    heading, value = results[0]
    return f"{heading} : {value}"


def check_account(browser, user, password, direct=False):
    context = browser.new_context(locale="it-IT")
    page = context.new_page()
    try:
        res = login(page, user, password)
        if res != "OK":
            return res, ""
        try:
            applications = open_preenrollment(page)
        except PWTimeout:
            return "Délai dépassé à l’ouverture de la liste des demandes Universitaly.", ""
        if direct:
            return read_explicit_status(applications), ""
        return detect_status(applications.inner_text("body")), ""
    except PWTimeout:
        return "Délai dépassé pendant la lecture du statut Universitaly.", ""
    finally:
        context.close()


# --- Main --------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="ne vérifier que ce compte (email)")
    ap.add_argument("--direct", metavar="EMAIL", help="se connecter sans Airtable, avec saisie masquée du mot de passe")
    ap.add_argument("--dashboard", action="store_true", help=argparse.SUPPRESS)
    ap.add_argument("--show", action="store_true", help="afficher le navigateur")
    args = ap.parse_args()

    if args.direct or args.dashboard:
        if args.dashboard:
            credentials = json.load(sys.stdin)
            user, password = credentials["username"], credentials["password"]
        else:
            if not sys.stdin.isatty():
                sys.exit("Le mode direct requiert un terminal interactif pour la saisie masquée.")
            user = args.direct.strip()
            password = getpass("Mot de passe Universitaly : ")
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=not args.show)
            try:
                status, _ = check_account(browser, user, password, direct=True)
                print(json.dumps({"status": status}) if args.dashboard else status)
            finally:
                browser.close()
        return

    if not AIRTABLE_TOKEN:
        sys.exit("AIRTABLE_TOKEN ou AIRTABLE_API_KEY manquant dans le fichier .env")

    accounts = airtable_get_accounts(args.only)
    print(f"{len(accounts)} compte(s) Universitaly à vérifier")

    prospect_ids = sorted({pid for a in accounts for pid in a["fields"].get(F_PROSPECT, [])})
    names = airtable_get_prospect_names(prospect_ids)

    now = datetime.now()
    today = now.strftime("%Y-%m-%d")
    OUT_DIR.mkdir(exist_ok=True)
    csv_path = OUT_DIR / f"{now:%Y-%m-%d_%H-%M-%S_%f}.csv"
    rows = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=not args.show)
        for i, acc in enumerate(accounts, 1):
            f = acc["fields"]
            user = f.get(F_USER, "").strip()
            password = f.get(F_PASSWORD, "")
            pids = f.get(F_PROSPECT, [])
            student = ", ".join(names.get(x, x) for x in pids) or "(non lié)"
            if not user or not password:
                status, extract = "Identifiant ou mot de passe vide dans Airtable", ""
            else:
                status, extract = check_account(browser, user, password)
            print(f"[{i}/{len(accounts)}] {student} <{user}> → {status}")

            updated = ""
            if not DRY_RUN and UPDATE_FIELD and pids and status in {label for _, label in KNOWN_STATUSES}:
                for pid in pids:
                    try:
                        airtable_update_prospect(pid, status)
                        updated = "oui"
                    except requests.HTTPError as e:
                        updated = f"erreur {e.response.status_code}"
            rows.append({"date": today, "etudiant": student, "compte": user,
                         "statut": status, "airtable_mis_a_jour": updated,
                         "extrait_page": extract.replace("\n", " ")[:300]})
            time.sleep(PAUSE_SECONDS)
        browser.close()

    with open(csv_path, "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0].keys()) if rows else ["date"])
        w.writeheader()
        w.writerows(rows)
    print(f"\nRésultats : {csv_path}")
    if DRY_RUN:
        print("Mode test (DRY_RUN=1) : rien n'a été écrit dans Airtable.")


if __name__ == "__main__":
    main()
