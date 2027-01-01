#!/usr/bin/env python3
"""Scrive parametri/<anno>.json. Ogni valore ufficiale è legato a una riga della fonte trovata per ricerca di testo:
se il testo non c'è più, lo script si ferma. Uso: python3 parametri/genera.py"""
import json, pathlib, re, sys
R = pathlib.Path(__file__).resolve().parent.parent
T = {}
def righe(f):
    if f not in T: T[f] = [re.sub(r'\s+', ' ', l).strip() for l in (R/'norme/testo'/(f+'.txt')).read_text().split('\n')]
    return T[f]
def cita(f, pat, dopo=0):
    """fonte + riga + estratto della prima riga che contiene pat, dopo la riga 'dopo'"""
    for i, l in enumerate(righe(f)):
        if i+1 > dopo and re.search(pat, l): return {'fonte': f, 'riga': i+1, 'estratto': l[:160]}
    sys.exit(f'NON TROVATO {f}: {pat}')
def v(valore, f=None, pat=None, dopo=0, nota=None):
    o = {'valore': valore}
    if f: o.update(cita(f, pat, dopo)); o['verificato'] = True
    else: o.update({'fonte': None, 'riga': None, 'verificato': False})
    if nota: o['nota'] = nota
    return o

# anno d'imposta -> istruzioni del modello presentato l'anno dopo (per 2026 e 2027 si usano quelle del 2026, non definitive)
MOD = {2023: 2024, 2024: 2025, 2025: 2026, 2026: 2026, 2027: 2026}
INPS = {2023: 'inps_circ_12_2023', 2024: 'inps_circ_24_2024', 2025: 'inps_circ_27_2025', 2026: 'inps_circ_8_2026', 2027: 'inps_circ_8_2026'}
ALIQ = {2023: (2623, '26,23%'), 2024: (2607, '26,07%'), 2025: (2607, '26,07%'), 2026: (2607, '26,07%'), 2027: (2607, '26,07%')}
MASS = {2023: (113520, '113.520,00'), 2024: (119650, '119.650,00'), 2025: (120607, '120.607,00'), 2026: (122295, '122.295,00'), 2027: (122295, '122.295,00')}
MINI = {2023: (17504, '17.504,00'), 2024: (18415, '18.415,00'), 2025: (18555, '18.555,00'), 2026: (18808, '18.808,00'), 2027: (18808, '18.808,00')}
GRUPPI = [
 ('Industrie alimentari e delle bevande', ['10','11'], 4000), ('Commercio all’ingrosso e al dettaglio', ['45']+['46'+str(i) for i in range(2,10)]+['47'+str(i) for i in range(1,8)]+['479'], 4000),
 ('Commercio ambulante di prodotti alimentari e bevande', ['4781'], 4000), ('Commercio ambulante di altri prodotti', ['4782','4789'], 5400),
 ('Costruzioni e attività immobiliari', ['41','42','43','68'], 8600), ('Intermediari del commercio', ['461'], 6200),
 ('Servizi di alloggio e di ristorazione', ['55','56'], 4000),
 ('Attività professionali, scientifiche, tecniche, sanitarie, di istruzione, finanziarie e assicurative', ['64','65','66','69','70','71','72','73','74','75','85','86','87','88'], 7800),
 ('Altre attività economiche', [f'{i:02d}' for i in [1,2,3,5,6,7,8,9]+list(range(12,34))+[35,36,37,38,39,49,50,51,52,53,58,59,60,61,62,63,77,78,79,80,81,82,84,90,91,92,93,94,95,96,97,98,99]], 6700)]
SCAD = {
 2023: dict(ord='2023-06-30', forf='2023-07-20', dif='2023-07-31', bp=40, f=('ade_pagamenti_imposte', '20 luglio 2023, senza alcuna'), rinvio=('2024-01-16', 'ade_com_2023-11-09', '30 novembre 2023 al 16 gennaio 2024')),
 2024: dict(ord='2024-06-30', forf='2024-07-31', dif='2024-08-30', bp=40, f=('norm_dlgs13_2024_art37', '31 luglio 2024 senza'), rinvio=('2025-01-16', 'ade_scad_forf_2025-01-16', 'a decorrere dal mese di gennaio')),
 2025: dict(ord='2025-06-30', forf='2025-07-21', dif='2025-08-20', bp=40, f=('ade_scad_forf_2025-09-16', '21 luglio 2025 senza alcuna'), rinvio=None),
 2026: dict(ord='2026-06-30', forf='2026-07-20', dif='2026-08-20', bp=80, f=('ade_calendario', '20 luglio .articolo 6'), rinvio=None),
 2027: dict(ord='2027-06-30', forf='2027-06-30', dif='2027-07-30', bp=40, f=('norm_dpr435_2001_art17', 'entro il 30 giugno'), rinvio=None)}

for a in (2023, 2024, 2025, 2026, 2027):
    m = MOD[a]; p1, p2, p3 = (f'ade_pf{i}_istruzioni_{m}' for i in (1, 2, 3)); s = SCAD[a]
    q = p3; inizio = {2024: 2700, 2025: 2800, 2026: 2800}[m]
    ap = f'ade_pf1_istruzioni_{min(max(a, 2025), 2026) if a > 2024 else 2024}'   # istruzioni che fissano gli acconti dell'anno a
    ap2 = f'ade_pf2_istruzioni_{min(a, 2026)}' if a >= 2024 else None                        # idem per gli acconti INPS
    def rg(f, pat, dopo=0): return cita(f, pat, dopo)
    fonti_righi = {
     'LM22_3': rg(q, r'Nella colonna 3 del rigo LM22', inizio), 'LM22_5': rg(q, r'Nel rigo LM22, colonna 5', inizio),
     'LM34_3': rg(q, r'Nel rigo LM34, colonna 3', inizio), 'LM35_1': rg(q, r'Nel rigo LM35 \(contributi', inizio), 'LM35_2': rg(q, r'Nella colonna 2, deve essere indicato l', inizio),
     'LM36': rg(q, r'Nel rigo LM36,? \(reddito netto', inizio), 'LM38': rg(q, r'Nel rigo LM38', inizio), 'LM39': rg(q, r'Nel rigo LM39', inizio + 130 if m == 2025 else inizio) if m != 2025 else rg(q, r'LM21, colonna 3\) dell’importo di rigo LM32, colonna 3. In colonna 2'),
     'LM42': rg(q, r'LM11 \+ LM39', inizio), 'LM43': rg(q, r'Nel rigo LM43', inizio), 'LM44': rg(q, r'Nel rigo LM44', inizio),
     'LM45_2': rg(q, r'Nella colonna 2 va indicata la somma degli acconti versati', inizio), 'LM46': rg(q, r'LM42 – LM43 \+ LM44 – LM45', inizio), 'LM47': rg(q, r'Se il risultato è negativo, tale importo va indicato nel rigo LM47', inizio),
     'LM49': rg(q, r'Nel rigo LM49 va indicata', inizio),
     'RX31_1': rg(p1, r'rigo RX31 ?\(', 0), 'RX31_2': rg(p1, r'RX31\(Imposta sostitutiva', 0), 'RX31_3': rg(p1, r'Nella colonna 3, “Eccedenza di versamento', 0),
     'RX31_4': rg(p1, r'Nella colonna 4, “Credito di cui si chiede il rimborso', 0), 'RX31_5': rg(p1, r'Nella colonna 5, “Credito da utilizzare', 0),
     'RR5_11': rg(p2, r'a colonna 11, il reddito imponibile previdenziale'), 'RR5_15': rg(p2, r'a colonna 15, il contributo dovuto'), 'RR5_16': rg(p2, r'a colonna 16, inserire'),
     'RR6_1': rg(p2, r'a colonna 1 il totale dei contributi dovuti riportati'), 'RR6_2': rg(p2, r'a colonna 2 il totale degli acconti'), 'RR7': rg(p2, r'Nel rigo RR7 deve'),
     'RR8_1': rg(p2, r'in colonna 1 il contributo a credito'), 'RR8_2': rg(p2, r'in colonna 2 il credito valorizzato'), 'RR8_3': rg(p2, r'in colonna 3 il credito del presente anno|colonna 3 il credito del presente')}
    if m >= 2025:
        rr12 = righe(p2).index('Rigo RR12') + 1
        for c in range(1, 9): fonti_righi[f'RR12_{c}'] = rg(p2, rf'Colonna {c}: ', rr12)
    else:
        fonti_righi['RR8_4'] = rg(p2, r'in colonna 4, deve essere indicato l’importo del credito dell’anno precedente'); fonti_righi['RR8_5'] = rg(p2, r'in colonna 5, deve essere indicato l’importo del credito relativo')
    al = ALIQ[a]; circ = INPS[a]
    feste = ['01-01','01-06','04-25','05-01','06-02','08-15','11-01','12-08','12-25','12-26'] + (['10-04'] if a >= 2026 else [])
    fg = 'ade_guida_bollo'
    P = {
     'anno': a, 'istruzioni_definitive': a < 2026,
     'nota': None if a < 2026 else 'Istruzioni definitive del modello 2027 non ancora pubblicate: per le regole dei righi si citano quelle del 2026. La bozza 2027 è stata letta solo per confronto e non fa fede.',
     'arrotondamento_dichiarazione': v('unita_mezzo_per_eccesso', p1, r'Tutti gli importi indicati nella dichiarazione devono essere arrotondati'),
     'forfetario': {
      'coefficienti': {**v([{'gruppo': g, 'prefissi_ateco_2007': x, 'coefficiente_bp': c} for g, x, c in GRUPPI], q, r'Altre attività economiche', inizio), 'nota': 'Tabella intera nelle righe attorno; allegato 2 L. 145/2018. Codici ATECO 2007 anche dopo il passaggio ad ATECO 2025.'},
      'aliquota_ordinaria_bp': v(1500, q, r'pari al 15 per cento\. Nel caso', inizio),
      'aliquota_ridotta_bp': v(500, q, r'aliquota del 5% anziché del 15%', inizio),
      'anni_aliquota_ridotta': v(5, q, r'e per i quattro anni successivi, il reddito', inizio, 'anno di inizio più quattro'),
      'soglia_anno_successivo_euro': v(85000, q, r'non superiori a 85\.000 euro', inizio - 100),
      'soglia_uscita_immediata_euro': v(100000, q, r'superiori a 100\.000 euro', inizio - 100),
     },
     'acconti_imposta': {
      'percentuale_bp': v(10000, ap, r'(maggiore o uguale ad euro 52(,00)? l’|supera euro 51,65, )è dovuto acconto|maggiore o uguale ad euro 52(,00)? l’acconto è dovuto', nota='Regole IRPEF estese all’imposta sostitutiva (ade_ris_93E_2019).'),
      'soglia_minima_euro': v(52, ap, r'(maggiore o uguale ad euro 52(,00)? l’|supera euro 51,65, )è dovuto acconto|maggiore o uguale ad euro 52(,00)? l’acconto è dovuto'),
      'prima_rata_bp': v(5000, 'ade_ris_93E_2019', r'del 50 per cento, anziché 40 e 60'),
      'prima_rata_minima_cent': v(10300, ap, r'euro 103,00', nota='Se la prima rata non supera questo importo, versamento unico a novembre.'),
     },
     'gestione_separata': {
      'aliquota_bp': v(al[0], circ, r'Soggetti non assicurati presso altra forma di ' + al[1]),
      'aliquota_altra_previdenza_bp': v(2400, circ, r'(24% .*(così come disposto|per tutti|confermata))|aliquota è confermata al 24%|aliquota del 24% avranno'),
      'massimale_euro': v(MASS[a][0], circ, re.escape(MASS[a][1])),
      'minimale_accredito_euro': v(MINI[a][0], circ, re.escape(MINI[a][1])),
      'acconto_percentuale_bp': v(8000, ap2, r'sull’80% del reddito') if ap2 else v(8000, nota='Mai usato: serve solo per acconti 2023, che un’attività iniziata nel 2023 non deve.'),
      'acconto_rate': v(2, ap2, r'versamento di due acconti di') if ap2 else v(2),
      'acconto_aliquote_anno_corrente': v(True, circ, {2023:'2023 deve essere calcolato applicando le aliquote',2024:'2024 deve essere calcolato applicando le aliquote',2025:'deve essere calcolato applicando le aliquote in vigore per l’anno 2025',2026:'deve essere calcolato applicando le aliquote in vigore per l’anno 2026'}[min(a, 2026)]),
     },
     'scadenze': {
      'saldo_e_primo_acconto': {
        'ordinaria': v(s['ord'], *{2023: ('inps_circ_52_2023', r'entro il 30 giugno 2023'), 2024: ('norm_dlgs13_2024_art37', r'entro il 30 giugno 2024'), 2025: ('inps_circ_105_2025', r'entro il 30 giugno 2025'), 2026: (p1, r'giugno 2026 ovvero entro il 30 luglio 2026'), 2027: ('norm_dpr435_2001_art17', r'entro il 30 giugno')}[a]),
        'forfetari': v(s['forf'], *s['f'], nota='Nessuna proroga pubblicata al 1° gennaio 2027: vale il termine ordinario. Negli anni scorsi è arrivata tra maggio e giugno.' if a == 2027 else 'Proroga senza maggiorazione per ISA e forfetari.' + (' La fonte 2023 cita solo i soggetti ISA; l’estensione ai forfetari non è stata verificata, ma non è usata.' if a == 2023 else '')),
        'differita': {**v(s['dif'], *{2023: ('ade_pagamenti_imposte', r'0,40% / 11'), 2024: ('norm_dlgs13_2024_art37', r'trentesimo giorno successivo al 31 luglio 2024'), 2025: ('ade_scad_forf_2025-09-16', r'20 agosto 2025'), 2026: ('ade_calendario', r'20 agosto, maggiorando'), 2027: ('norm_dpr435_2001_art17', r'trentesimo giorno successivo ai termini')}[a]), 'maggiorazione_bp': s['bp']}},
      'secondo_acconto': v(f'{a}-11-30', *{2023: ('inps_circ_52_2023', r'30 novembre 2023'), 2024: ('ade_pf1_istruzioni_2024', r'2 dicembre 2024 .dal momento che il 30 novembre'), 2025: ('inps_circ_105_2025', r'1° dicembre 2025'), 2026: (p1, r'30 novembre 2026'), 2027: ('norm_dpr435_2001_art17', r'per la seconda rata, nel mese di novembre')}[a]),
      'secondo_acconto_imposta_rinviabile': v(s['rinvio'][0], *s['rinvio'][1:], nota='Solo imposta, non INPS; ricavi dell’anno prima fino a 170.000 euro.') if s['rinvio'] else None,
      'dichiarazione': v(f'{a}-10-31', f'ade_pf1_istruzioni_{min(a, 2026)}', r'31 ottobre ') if a >= 2025 else v(f'{a}-10-31', nota='Le istruzioni 2024 (ade_pf1_istruzioni_2024 riga 409) indicano il 15 ottobre; il 31 ottobre viene da modifiche successive (d.lgs. 108/2024) non scaricate.' if a == 2024 else 'Non serve: nessuna dichiarazione da presentare nel 2023.'),
     },
     'calendario': {
      'feste_fisse': v(feste, 'norm_l151_2025', r'tutte le domeniche', nota='L. 260/1949 art. 2' + (' con il 4 ottobre, in vigore dal 1° gennaio 2026' if a >= 2026 else '') + '. Escluse le feste soppresse o spostate (19/3, Ascensione, Corpus Domini, 29/6, 4/11): esclusione non verificata in fonte scaricata.'),
      'lunedi_di_pasqua': v(True, 'norm_l151_2025', r'lunedì dopo Pasqua'),
      'sabato_e_festivi_slittano': v(True, p1, r'termini che scadono di sabato'),
      'sospensione_agosto': v(['08-01', '08-20'], p1, r'scadenza dal 1.{1,3}al 20 agosto', nota='I versamenti in scadenza dal 1° al 20 agosto si fanno entro il 20.'),
     },
     'bollo': {
      'importo_cent': v(200, fg, r'determinato un importo dovuto di 2 euro'), 'soglia_cent': v(7747, fg, r'maggiore di 77,47 euro'),
      'note_credito_soggette': v(True, 'ade_consulenza_14_2020', r'recanti addebitamenti o accreditamenti', nota='Art. 13 tariffa DPR 642/1972: “accreditamenti”. La guida sul bollo non esclude le note di credito dall’elenco B.'),
      'scadenze': v([{'trimestre': 1, 'data': f'{a}-05-31'}, {'trimestre': 2, 'data': f'{a}-09-30'}, {'trimestre': 3, 'data': f'{a}-11-30'}, {'trimestre': 4, 'data': f'{a+1}-02-{29 if (a+1) % 4 == 0 else 28}'}], fg, r'1° TRIMESTRE'),
      'soglia_rinvio_cent': v(500000, fg, r'primo trimestre non supera 5\.000 euro', nota='Guida di giugno 2026; soglia da DL 73/2022 art. 3 c. 4.'),
      'rinvio_primo': v(f'{a}-09-30', fg, r'eseguito entro il 30 settembre'), 'rinvio_primo_e_secondo': v(f'{a}-11-30', fg, r'versamento può essere eseguito entro il 30 novembre'),
     },
     'codici': {
      'imposta_saldo': v('1792', 'ade_ris_59E_2015', r'1792'), 'imposta_acconto_1': v('1790', 'ade_ris_59E_2015', r'1790'), 'imposta_acconto_2': v('1791', 'ade_ris_59E_2015', r'1791'),
      'contributi': v('PXX', 'inps_circ_105_2025', r'codice tributo PXX se'), 'contributi_altra_previdenza': v('P10', 'inps_circ_105_2025', r'P10/P10R'),
      'contributi_tutti': v(['PXX', 'PXXR', 'P10', 'P10R'], 'inps_circ_105_2025', r'P10, P10R, PXX, PXXR'), 'interessi_inps': v('DPPI', 'inps_circ_105_2025', r'“DPPI”'),
      'interessi_erario': v('1668', p1, r'^1668:'),
      'bollo': v(['2521', '2522', '2523', '2524'], fg, r'2521 - '), 'bollo_accessori': v(['2525', '2526'], fg, r'2525 - '),
      'iva_mensile': v([f'60{i:02d}' for i in range(1, 13)], 'ade_codici_iva', r'Versamento IVA mensile Settembre'),
      'sanzioni': v(['8911'], 'ade_codice_8911', r'SANZIONI PECUNIARIE PER ALTRE'),
     },
     'convenzioni': {
      'giorni_allerta_incasso': v(60, nota='Convenzione del motore: segnala le fatture senza data di incasso emesse negli ultimi giorni dell’anno.'),
      'fine_acconti_tardivi': v('04-30', nota='Convenzione: contributi con anno di riferimento X versati nell’anno X+1 entro questa data sono acconti tardivi, dopo sono saldo.'),
     },
     'fonti_righi': fonti_righi,
     'fonti_regole': {
      'cassa': rg(q, r'principio di cassa”, e cioè in consi|imputati al periodo d’imposta sulla base del cd', inizio + 100), 'base_inps': cita('inps_circ_105_2025', r'rigo LM34, colonna 2 \(reddito lordo'),
      'contributi_restituiti': rg(q, r'Gli eventuali contributi previdenziali versati e dedotti in anni precedenti', inizio), 'regole_irpef_acconti': cita('ade_ris_93E_2019', r'all’imposta sostitutiva delle imposte sui redditi'),
      'f24_importi_interi': rg(p1, r'devono essere versati arrotondati'), 'ragguaglio': cita('ade_circ_32E_2023', r'ricavi o percepiscono compensi per un ammontare, ragguagliato'),
     }}
    if a == 2026:   # regole dei righi citate da istruzioni dell'anno prima: non verificate per il 2026
        for k in ('coefficienti', 'aliquota_ordinaria_bp', 'aliquota_ridotta_bp', 'anni_aliquota_ridotta', 'soglia_uscita_immediata_euro'):
            P['forfetario'][k]['verificato'] = False; P['forfetario'][k]['nota'] = (P['forfetario'][k].get('nota') or '') + ' Fonte dell’anno d’imposta 2025: da confermare con le istruzioni 2027.'
        P['arrotondamento_dichiarazione']['verificato'] = False
    L, T32, T35 = 'norm_l242_2026', 'norm_tuir2026_art232', 'norm_tuir2026_art235'
    if a >= 2026:   # i compensi del 2026 decidono il regime del 2027, che segue già le regole nuove
        F = P['forfetario']
        F['soglia_anno_successivo_euro'] = v(100000, L, r'^elevato a euro 100\.000', nota='L. 242/2026 art. 1 c. 30 lett. a: solo imposte sui redditi e addizionali. Vale per chi applica il regime dal 2027, guardando l’anno prima.')
        F['soglia_iva_anno_successivo_euro'] = v(85000, T32, r'non superiori a euro 85\.000', nota='Limite rimasto per l’IVA: gli esoneri dell’art. 234 valgono per i contribuenti dell’art. 232, comma 1.')
    if a == 2027:
        F['soglia_uscita_immediata_euro'] = v(115000, L, r'superiori a euro 115\.000', nota='L. 242/2026 art. 1 c. 30 lett. c: imposte sui redditi e addizionali.')
        F['soglia_iva_uscita_immediata_euro'] = v(100000, L, r'e a euro 100\.000, ai fini', nota='L. 242/2026 art. 1 c. 30 lett. c: IVA dalle operazioni che superano il limite.')
        F['aliquota_ordinaria_bp'] = v(1500, T35, r'pari al 15 per cento'); F['aliquota_ridotta_bp'] = v(500, T35, r'nella misura del 5 per cento'); F['anni_aliquota_ridotta'] = v(5, T35, r'per i quattro successivi', nota='anno di inizio più quattro')
        T33 = 'norm_tuir2026_art233'
        P['requisiti'] = {   # controllo di inizio anno: si guarda l'anno prima
         'personale_euro': v(20000, T32, r'non superiore a euro 20\.000'),
         'lavoro_dipendente_euro': v(35000, L, r'^a euro 35\.000', nota='L. 242/2026 art. 1 c. 31: solo per il 2027. Il limite dell’art. 233, comma 1, lettera f) è 30.000 euro.'),
         'fonti': {'regimi_speciali': cita(T33, r'^ ?a\) le persone fisiche'), 'residenza': cita(T33, r'^ ?b\) i soggetti non residenti'), 'immobili_e_mezzi': cita(T33, r'^ ?c\) i soggetti che in via'),
                   'partecipazioni': cita(T33, r'^ ?d\) gli esercenti'), 'datore_di_lavoro': cita(T33, r'^ ?e\) le persone fisiche'), 'lavoro_dipendente': cita(T33, r'^ ?f\) i soggetti'),
                   'personale': cita(T32, r'^ ?b\) hanno sostenuto spese'), 'compensi': cita(T32, r'^ ?a\) hanno conseguito'), 'uscita': cita('norm_tuir2026_art238', r'^ ?1\. Il regime forfetario cessa')}}
        P['provvisori'] = 'Aliquote e massimale INPS sono quelli del 2026 fino alla circolare 2027, attesa a febbraio. Le scadenze non contano eventuali proroghe.'
        P['nota'] = 'Soglie, aliquote e termini di versamento 2027 dalle norme in vigore al 1° gennaio 2027. Gli altri valori citano fonti del 2026 e sono segnati non verificati finché non escono quelle del 2027.'
        def vecchie(o):   # una fonte del 2026 non prova un valore del 2027
            if isinstance(o, dict):
                if 'valore' in o and re.search(r'_2026$', o.get('fonte') or '') and not o['fonte'].startswith('norm_'): o['verificato'] = False; o['nota'] = ((o.get('nota') or '') + ' Fonte del 2026: da confermare per il 2027.').strip()
                for x in o.values(): vecchie(x)
        vecchie({k: x for k, x in P.items() if k not in ('fonti_righi', 'fonti_regole')})
    (R/'parametri'/f'{a}.json').write_text(json.dumps(P, indent=1, ensure_ascii=False) + '\n')
    print('scritto', a)
