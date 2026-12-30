#!/usr/bin/env python3
"""Cerca nelle fonti scaricate. Uso: python3 norme/cerca.py <id fonte> <regex> [righe dopo] [max risultati]"""
import pathlib, re, sys
f, pat = sys.argv[1:3]; dopo = int(sys.argv[3]) if len(sys.argv) > 3 else 12; mx = int(sys.argv[4]) if len(sys.argv) > 4 else 3
L = [re.sub(r' {2,}', '  ', l.strip()) for l in (pathlib.Path(__file__).resolve().parent / 'testo' / (f + '.txt')).read_text().replace('\f', '\n').split('\n')]
n, last = 0, -999
for i, l in enumerate(L):
    if re.search(pat, l) and i - last > dopo:
        print(f'[{f}:{i+1}]'); print('\n'.join(x for x in L[max(0, i-2):i+dopo] if x)); print('---'); n += 1; last = i
        if n >= mx: break
if not n: print('nessun riscontro')
