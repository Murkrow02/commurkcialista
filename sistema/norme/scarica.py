#!/usr/bin/env python3
"""Scarica le fonti ufficiali di fonti.json e segnala cosa è cambiato.

Uso: python3 norme/scarica.py            controlla e aggiorna
     python3 norme/scarica.py --mancanti solo i file assenti
Non invia alcun dato personale. Le versioni precedenti restano in ufficiali/storico/.
"""
import datetime, hashlib, json, pathlib, re, shutil, subprocess, sys, tempfile
from urllib.parse import urlparse
Q = pathlib.Path(__file__).resolve().parent
UFF, TXT, REG = Q / 'ufficiali', Q / 'testo', Q / 'registro.json'

def testo(p, pagine=None):
    if pagine:  # estratto di un fascicolo grande a due colonne: senza -layout il testo segue l'ordine di lettura
        return subprocess.run(['pdftotext', '-f', str(pagine[0]), '-l', str(pagine[1]), str(p), '-'], capture_output=True, text=True).stdout
    if p.suffix == '.pdf':
        return subprocess.run(['pdftotext', '-layout', str(p), '-'], capture_output=True, text=True).stdout
    s = re.sub(r'<(script|style).*?</\1>', ' ', p.read_text(errors='replace'), flags=re.S | re.I)
    return re.sub(r'\n\s*\n+', '\n', re.sub(r'[ \t]+', ' ', re.sub(r'<[^>]+>', '\n', s)))

def main():
    cfg = json.loads((Q / 'fonti.json').read_text()); reg = json.loads(REG.read_text()) if REG.exists() else {}
    UFF.mkdir(exist_ok=True); TXT.mkdir(exist_ok=True); errori = 0
    for f in cfg['fonti']:
        dest = UFF / f['file']
        if '--mancanti' in sys.argv and dest.exists(): continue
        host = urlparse(f['url']).hostname or ''
        if urlparse(f['url']).scheme != 'https' or not any(host == d or host.endswith('.' + d) for d in cfg['domini_ammessi']):
            print('RIFIUTATA (dominio)', f['id']); errori += 1; continue
        tmp = pathlib.Path(tempfile.mkdtemp()) / f['file']
        r = subprocess.run(['curl', '-sSL', '--proto-redir', '=https', '-m', '300', '-A', 'Mozilla/5.0', '-o', str(tmp), '-w', '%{http_code}', f['url']], capture_output=True, text=True)
        ok = r.returncode == 0 and r.stdout == '200' and tmp.exists() and (tmp.suffix != '.pdf' or tmp.read_bytes()[:4] == b'%PDF')
        if not ok: print('ERRORE', r.stdout, f['id'], r.stderr.strip()[:100]); errori += 1; continue
        t = testo(tmp, f.get('pagine'))
        if not t.strip(): print('ERRORE testo vuoto', f['id']); errori += 1; continue
        h = hashlib.sha256(re.sub(r'\s+', ' ', t).encode()).hexdigest(); old = reg.get(f['id'], {})
        stato = 'NUOVA' if not old else ('INVARIATA' if old['sha256_testo'] == h else 'CAMBIATA')
        if stato == 'CAMBIATA' and dest.exists():
            s = UFF / 'storico'; s.mkdir(exist_ok=True); shutil.copy2(dest, s / f"{old['scaricata']}_{f['file']}")
        if stato != 'INVARIATA' or not dest.exists(): shutil.move(tmp, dest); (TXT / (f['id'] + '.txt')).write_text(t)
        reg[f['id']] = {'sha256_testo': h, 'scaricata': old['scaricata'] if stato == 'INVARIATA' else str(datetime.date.today()), 'controllata': str(datetime.date.today()), 'url': f['url']}
        print(f'{stato:10}', f['id'], len(t))
    REG.write_text(json.dumps(reg, indent=1, ensure_ascii=False)); return 1 if errori else 0
sys.exit(main())
