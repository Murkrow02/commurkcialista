# Note del motore

I riferimenti sono `id fonte`:riga del file `norme/testo/<id>.txt`. Ogni parametro porta anche l’estratto della riga; un test controlla che corrisponda.
Per rigenerare i parametri: `python3 parametri/genera.py`. Lo script si ferma se una frase citata non è più nella fonte.

## Righi

| Regola | 2023 | 2024 | 2025 |
|---|---|---|---|
| LM22_3: incassi dell’anno meno note di credito | `ade_pf3_istruzioni_2024`:2922 | `ade_pf3_istruzioni_2025`:3004 | `ade_pf3_istruzioni_2026`:3032 |
| LM22_5: LM22 c.3 × coefficiente | `ade_pf3_istruzioni_2024`:2936 | `ade_pf3_istruzioni_2025`:3018 | `ade_pf3_istruzioni_2026`:3045 |
| LM34_3: somma di LM22 c.5 | `ade_pf3_istruzioni_2024`:2950 | `ade_pf3_istruzioni_2025`:3137 | `ade_pf3_istruzioni_2026`:3074 |
| LM35_1: contributi versati nell’anno | `ade_pf3_istruzioni_2024`:2972 | `ade_pf3_istruzioni_2025`:3153 | `ade_pf3_istruzioni_2026`:3090 |
| LM35_2: minore tra LM35 c.1 e LM34 c.3 | `ade_pf3_istruzioni_2024`:2976 | `ade_pf3_istruzioni_2025`:3157 | `ade_pf3_istruzioni_2026`:2807 |
| LM36: LM34 c.3 − LM35 c.2 | `ade_pf3_istruzioni_2024`:2982 | `ade_pf3_istruzioni_2025`:3166 | `ade_pf3_istruzioni_2026`:3101 |
| LM38: LM36 − LM37 | `ade_pf3_istruzioni_2024`:3003 | `ade_pf3_istruzioni_2025`:3198 | `ade_pf3_istruzioni_2026`:3127 |
| LM39: LM38 × 5% o 15% | `ade_pf3_istruzioni_2024`:3010 | `ade_pf3_istruzioni_2025`:3214 | `ade_pf3_istruzioni_2026`:3135 |
| LM42: LM39 − LM40 − LM41 | `ade_pf3_istruzioni_2024`:3178 | `ade_pf3_istruzioni_2025`:3376 | `ade_pf3_istruzioni_2026`:3296 |
| LM43: RX31 c.5 dell’anno prima | `ade_pf3_istruzioni_2024`:3195 | `ade_pf3_istruzioni_2025`:3390 | `ade_pf3_istruzioni_2026`:3306 |
| LM44: credito usato in F24, al massimo LM43 | `ade_pf3_istruzioni_2024`:3204 | `ade_pf3_istruzioni_2025`:3400 | `ade_pf3_istruzioni_2026`:3321 |
| LM45_2: 1790 e 1791 versati per l’anno | `ade_pf3_istruzioni_2024`:3214 | `ade_pf3_istruzioni_2025`:3410 | `ade_pf3_istruzioni_2026`:3333 |
| LM46: LM42 − LM43 + LM44 − LM45, se ≥ 0 | `ade_pf3_istruzioni_2024`:3234 | `ade_pf3_istruzioni_2025`:3425 | `ade_pf3_istruzioni_2026`:3347 |
| LM47: stessa somma, se negativa | `ade_pf3_istruzioni_2024`:3246 | `ade_pf3_istruzioni_2025`:3433 | `ade_pf3_istruzioni_2026`:3355 |
| LM49: LM35 c.1 − c.2 | `ade_pf3_istruzioni_2024`:3259 | `ade_pf3_istruzioni_2025`:3445 | `ade_pf3_istruzioni_2026`:3363 |
| RX31_1: LM46 | `ade_pf1_istruzioni_2024`:10710 | `ade_pf1_istruzioni_2025`:11031 | `ade_pf1_istruzioni_2026`:11294 |
| RX31_2: LM47 | `ade_pf1_istruzioni_2024`:10737 | `ade_pf1_istruzioni_2025`:11064 | `ade_pf1_istruzioni_2026`:11326 |
| RX31_3: saldo versato oltre il dovuto | `ade_pf1_istruzioni_2024`:10741 | `ade_pf1_istruzioni_2025`:11070 | `ade_pf1_istruzioni_2026`:11335 |
| RX31_4: rimborso richiesto | `ade_pf1_istruzioni_2024`:10751 | `ade_pf1_istruzioni_2025`:11080 | `ade_pf1_istruzioni_2026`:11345 |
| RX31_5: c.2 + c.3 − c.4, al lordo degli usi | `ade_pf1_istruzioni_2024`:10753 | `ade_pf1_istruzioni_2025`:11083 | `ade_pf1_istruzioni_2026`:11348 |
| RR5_11: LM34 c.2, entro il massimale | `ade_pf2_istruzioni_2024`:2886 | `ade_pf2_istruzioni_2025`:3010 | `ade_pf2_istruzioni_2026`:3049 |
| RR5_15: RR5 c.11 × aliquota | `ade_pf2_istruzioni_2024`:2905 | `ade_pf2_istruzioni_2025`:3029 | `ade_pf2_istruzioni_2026`:3068 |
| RR5_16: acconti versati | `ade_pf2_istruzioni_2024`:2907 | `ade_pf2_istruzioni_2025`:3031 | `ade_pf2_istruzioni_2026`:3070 |
| RR6_1: RR5 c.15 | `ade_pf2_istruzioni_2024`:2929 | `ade_pf2_istruzioni_2025`:3058 | `ade_pf2_istruzioni_2026`:3103 |
| RR6_2: RR5 c.16 | `ade_pf2_istruzioni_2024`:2930 | `ade_pf2_istruzioni_2025`:3059 | `ade_pf2_istruzioni_2026`:3104 |
| RR7: RR6 c.1 − c.2, se ≥ 0 | `ade_pf2_istruzioni_2024`:2932 | `ade_pf2_istruzioni_2025`:3060 | `ade_pf2_istruzioni_2026`:3105 |
| RR8_1: stessa differenza, se negativa | `ade_pf2_istruzioni_2024`:2935 | `ade_pf2_istruzioni_2025`:3063 | `ade_pf2_istruzioni_2026`:3108 |
| RR8_2: credito da compensare | `ade_pf2_istruzioni_2024`:2938 | `ade_pf2_istruzioni_2025`:3066 | `ade_pf2_istruzioni_2026`:3111 |
| RR8_3: credito a rimborso | `ade_pf2_istruzioni_2024`:2939 | `ade_pf2_istruzioni_2025`:3067 | `ade_pf2_istruzioni_2026`:3112 |
| RR8_4: credito anno prima a rimborso (solo 2023) | `ade_pf2_istruzioni_2024`:2941 | — | — |
| RR8_5: credito anno prima compensato (solo 2023) | `ade_pf2_istruzioni_2024`:2943 | — | — |
| RR12_1: RR5 c.15 | — | `ade_pf2_istruzioni_2025`:3132 | `ade_pf2_istruzioni_2026`:3177 |
| RR12_2: RR7 | — | `ade_pf2_istruzioni_2025`:3134 | `ade_pf2_istruzioni_2026`:3179 |
| RR12_3: RR8 c.1 | — | `ade_pf2_istruzioni_2025`:3141 | `ade_pf2_istruzioni_2026`:3181 |
| RR12_4: RR8 c.2 | — | `ade_pf2_istruzioni_2025`:3143 | `ade_pf2_istruzioni_2026`:3183 |
| RR12_5: RR8 c.3 | — | `ade_pf2_istruzioni_2025`:3145 | `ade_pf2_istruzioni_2026`:3185 |
| RR12_6: RR8 c.2 dell’anno prima | — | `ade_pf2_istruzioni_2025`:3148 | `ade_pf2_istruzioni_2026`:3189 |
| RR12_7: c.6 − c.8 | — | `ade_pf2_istruzioni_2025`:3151 | `ade_pf2_istruzioni_2026`:3192 |
| RR12_8: credito dell’anno prima usato in F24 | — | `ade_pf2_istruzioni_2025`:3152 | `ade_pf2_istruzioni_2026`:3193 |

Per il 2026 si citano le istruzioni 2026 (anno d’imposta 2025). Le definitive del 2027 non esistono ancora: ogni calcolo del 2026 esce PROVVISORIO.

## Parametri 2027 e soglie nuove

Dal 2027 il forfetario sta negli articoli 232-243 del testo unico delle imposte sui redditi (D.Lgs. 117/2026), modificati dalla legge 242/2026, articolo 1, commi 30 e 31.

| Regola | Valore | Fonte |
|---|---|---|
| Permanenza, imposte e addizionali | 100.000 € | `norm_l242_2026`:23-25 |
| Permanenza, IVA | 85.000 € | `norm_tuir2026_art232`:733 |
| Uscita nell’anno, imposte | 115.000 € | `norm_l242_2026`:34 |
| Uscita nell’anno, IVA | 100.000 € | `norm_l242_2026`:39 |
| Lavoro dipendente, solo per il 2027 | 35.000 € | `norm_l242_2026`:40-43 |
| Cause di esclusione | | `norm_tuir2026_art233`:733-744 |
| Saldo e primo acconto, termine differito, secondo acconto | 30 giugno, 30 luglio con 0,40%, novembre | `norm_dpr435_2001_art17`:126, 133, 139 |

- **Compensi del 2026**: si confrontano con le soglie nuove, perché decidono il regime del 2027. L’uscita immediata nel 2026 resta a 100.000 €. Chi era già uscito nel 2026 non rientra nei calcoli: il motore non gestisce il passaggio.
- **Tra 85.000 e 100.000 €**: forfetario per le imposte, ma con l’IVA in fattura. Il motore avvisa e non calcola l’IVA.
- **Valori del 2027 non verificati**: aliquote, massimale e minimale INPS, regole degli acconti, termine della dichiarazione. Citano fonti del 2026. Il massimale non cambia il risultato: 115.000 € per il coefficiente più alto (86%) fanno 98.900 €.
- **Testo su Normattiva**: il 1° gennaio 2027 gli articoli 232 e 238 non mostravano ancora le modifiche della legge 242/2026.

## Parametri

| Parametro | 2023 | 2024 | 2025 | 2026 |
|---|---|---|---|---|
| Coefficienti (62 → 67%) | `ade_pf3_istruzioni_2024`:2844 | `ade_pf3_istruzioni_2025`:2925 | `ade_pf3_istruzioni_2026`:2946 | `ade_pf3_istruzioni_2026`:2946 **non verificato** |
| Aliquota ordinaria (bp) | 1500 `ade_pf3_istruzioni_2024`:2851 | 1500 `ade_pf3_istruzioni_2025`:2932 | 1500 `ade_pf3_istruzioni_2026`:2953 | 1500 `ade_pf3_istruzioni_2026`:2953 **non verificato** |
| Aliquota ridotta (bp) | 500 `ade_pf3_istruzioni_2024`:2859 | 500 `ade_pf3_istruzioni_2025`:2940 | 500 `ade_pf3_istruzioni_2026`:2961 | 500 `ade_pf3_istruzioni_2026`:2961 **non verificato** |
| Durata aliquota ridotta (anni) | 5 `ade_pf3_istruzioni_2024`:2858 | 5 `ade_pf3_istruzioni_2025`:2939 | 5 `ade_pf3_istruzioni_2026`:2960 | 5 `ade_pf3_istruzioni_2026`:2960 **non verificato** |
| Soglia di permanenza | 85000 `ade_pf3_istruzioni_2024`:2743 | 85000 `ade_pf3_istruzioni_2025`:2830 | 85000 `ade_pf3_istruzioni_2026`:2851 | 100000 `norm_l242_2026`:25 |
| Soglia di uscita immediata | 100000 `ade_pf3_istruzioni_2024`:2765 | 100000 `ade_pf3_istruzioni_2025`:2846 | 100000 `ade_pf3_istruzioni_2026`:2867 | 100000 `ade_pf3_istruzioni_2026`:2867 **non verificato** |
| Arrotondamento dei righi | unita_mezzo_per_eccesso `ade_pf1_istruzioni_2024`:978 | unita_mezzo_per_eccesso `ade_pf1_istruzioni_2025`:1011 | unita_mezzo_per_eccesso `ade_pf1_istruzioni_2026`:1041 | unita_mezzo_per_eccesso `ade_pf1_istruzioni_2026`:1041 **non verificato** |
| Soglia minima acconto imposta | 52 `ade_pf1_istruzioni_2024`:8640 | 52 `ade_pf1_istruzioni_2024`:8640 | 52 `ade_pf1_istruzioni_2025`:8915 | 52 `ade_pf1_istruzioni_2026`:9399 |
| Quota prima rata (bp) | 5000 `ade_ris_93E_2019`:38 | 5000 `ade_ris_93E_2019`:38 | 5000 `ade_ris_93E_2019`:38 | 5000 `ade_ris_93E_2019`:38 |
| Prima rata minima (cent) | 10300 `ade_pf1_istruzioni_2024`:10199 | 10300 `ade_pf1_istruzioni_2024`:10199 | 10300 `ade_pf1_istruzioni_2025`:8918 | 10300 `ade_pf1_istruzioni_2026`:9402 |
| Aliquota INPS (bp) | 2623 `inps_circ_12_2023`:156 | 2607 `inps_circ_24_2024`:375 | 2607 `inps_circ_27_2025`:368 | 2607 `inps_circ_8_2026`:456 |
| Aliquota INPS con altra previdenza (bp) | 2400 `inps_circ_12_2023`:164 | 2400 `inps_circ_24_2024`:153 | 2400 `inps_circ_27_2025`:150 | 2400 `inps_circ_8_2026`:166 |
| Massimale INPS | 113520 `inps_circ_12_2023`:241 | 119650 `inps_circ_24_2024`:474 | 120607 `inps_circ_27_2025`:466 | 122295 `inps_circ_8_2026`:553 |
| Minimale INPS (solo informativo) | 17504 `inps_circ_12_2023`:248 | 18415 `inps_circ_24_2024`:480 | 18555 `inps_circ_27_2025`:474 | 18808 `inps_circ_8_2026`:560 |
| Acconto INPS sull’80% (bp) | 8000 non trovata **non verificato** | 8000 `ade_pf2_istruzioni_2024`:3894 | 8000 `ade_pf2_istruzioni_2025`:4043 | 8000 `ade_pf2_istruzioni_2026`:4077 |
| Saldo e primo acconto, forfetari | 2023-07-20 `ade_pagamenti_imposte`:178 | 2024-07-31 `norm_dlgs13_2024_art37`:155 | 2025-07-21 `ade_scad_forf_2025-09-16`:275 | 2026-07-20 `ade_calendario`:143 |
| Termine differito | 2023-07-31 `ade_pagamenti_imposte`:267 | 2024-08-30 `norm_dlgs13_2024_art37`:156 | 2025-08-20 `ade_scad_forf_2025-09-16`:275 | 2026-08-20 `ade_calendario`:145 |
| Secondo acconto | 2023-11-30 `inps_circ_52_2023`:448 | 2024-11-30 `ade_pf1_istruzioni_2024`:10206 | 2025-11-30 `inps_circ_105_2025`:882 | 2026-11-30 `ade_pf1_istruzioni_2026`:9406 |
| Rinvio secondo acconto imposta | 2024-01-16 `ade_com_2023-11-09`:11 | 2025-01-16 `ade_scad_forf_2025-01-16`:277 | — | — |
| Dichiarazione | 2023-10-31 non trovata **non verificato** | 2024-10-31 non trovata **non verificato** | 2025-10-31 `ade_pf1_istruzioni_2025`:423 | 2026-10-31 `ade_pf1_istruzioni_2026`:433 |

## Altre regole

- **Cassa**: `ade_pf3_istruzioni_2026`:3018. La nota di credito vale dalla data più tarda tra la sua e l’incasso della fattura (scelta del motore).
- **Base INPS**: reddito lordo, prima dei contributi: `inps_circ_105_2025`:444.
- **Acconti dell’imposta sostitutiva**: seguono le regole IRPEF, in due rate del 50%: `ade_ris_93E_2019`:71. Non esiste un rigo LM per gli acconti: le soglie (52 € e 103 €) sono quelle IRPEF. La base usata è LM42.
- **Acconti INPS**: aliquota del nuovo anno sull’80% del reddito dell’anno prima, due rate uguali. Un solo arrotondamento, al centesimo.
- **Contributi restituiti**: `ade_pf3_istruzioni_2026`:3097. Si indicano in `decisioni.contributiRimborsati_cent`.
- **Credito INPS**: non riduce il saldo in modo automatico; si usa solo in F24 (`inps_circ_105_2025`:777-789 e 973-1003).
- **RX31 colonna 5**: al lordo degli usi già fatti (`ade_pf1_istruzioni_2026`:11354). Per questo LM43 riprende tutto il credito e LM44 ne sottrae l’uso.
- **Ragguaglio ad anno**: vale per la soglia di permanenza, non per quella di uscita immediata: `ade_circ_32E_2023`:1082-1146.
- **Bollo**: 2 € per documento, elenchi A e B, scadenze: `ade_guida_bollo`:187, 234, 390-415. Le note di credito sono documenti con “accreditamenti”: `ade_consulenza_14_2020`:104-106. Dal 2027 la stessa formula sta nel D.Lgs. 123/2025, allegato 3, tariffa, articolo 9 (Gazzetta Ufficiale 186/2025, supplemento 29).
- **Nota di credito di un forfetario**: segue il regime della fattura, senza IVA: `ade_interpello_227_2019`:147-149. Un anno dall’operazione per errori e accordi, nessun termine per le altre cause: `norm_iva2026_art92`:461-462. L’operazione si considera fatta alla data della fattura, o del pagamento se viene prima.
- **Giorni festivi**: `norm_l151_2025`:251-276; sabato e festivi `ade_pf1_istruzioni_2026`:597; agosto `ade_pf1_istruzioni_2026`:707.

## Scelte interpretative

1. **LM22 colonna 5** si calcola sul compenso già arrotondato, come dicono le istruzioni (“l’importo indicato al rigo LM22 colonna 3”). Partendo dai centesimi il risultato può cambiare di 1 €, con effetto anche su contributi e acconti.
2. **Coefficiente**: vince il prefisso ATECO 2007 più lungo. Per esempio la divisione 62 (software) sta in “Altre attività economiche”, 67%, non tra le professioni al 78%.
3. **Data di incasso mancante**: incasso ipotizzato il giorno di emissione. Se la fattura è segnata `in_attesa`, invece, non conta finché non c’è la data.
4. **Nota di credito senza fattura**: non riduce i compensi, con avviso ed effetto.
5. **Nota di credito senza bollo indicato**: conteggiata nel bollo per elenco B (2 €). La norma parla di accreditamenti e la guida non la esclude, ma nessuna fonte letta la nomina. Il portale può non metterla in nessun elenco: quindi si registrano i conteggi del portale in `conferme[anno].bollo`.
6. **RR12 colonna 7**: residuo tra colonna 6 e colonna 8. Le istruzioni dicono solo che la colonna 6 si suddivide nelle due.
7. **RR12 nel 2023**: il rigo non c’è nel modello 2024; al suo posto RR8 colonne 4 e 5.
8. **Acconti INPS tardivi**: contributi dell’anno X versati entro il 30 aprile X+1 sono trattati come acconti. Convenzione, non norma.
9. **LM46 fino a 12 €**: calcolato e dovuto. La franchigia di 12 € nelle istruzioni riguarda IRPEF e addizionali (`ade_pf1_istruzioni_2026`:605 e 654).
10. **Trimestre del bollo**: dalla data della fattura; la norma guarda la consegna del Sistema di Interscambio, che nei dati manca.
11. **Proroga e INPS**: ai contributi si applica la stessa proroga dell’imposta. La circolare INPS 105/2025 (riga 880) indica solo 30 giugno e 30 luglio; per il 2026 la circolare 62/2026 non è stata letta.
12. **Senza parametri dell’anno dopo**: righi calcolati, acconti e scadenza del saldo omessi, stato PROVVISORIO.

## Non trovato o non verificato

- Estensione ai forfetari della proroga 2023: la pagina letta cita solo i soggetti ISA. Non usata nei calcoli.
- Dichiarazione dei redditi 2023: le istruzioni dicono 15 ottobre 2024 (`ade_pf1_istruzioni_2024`:409). Il parametro usa il 31 ottobre, per modifiche successive non scaricate.
- Soglia bollo di 5.000 € per il 2023-2025: letta nella guida di giugno 2026, che rinvia al DL 73/2022; decorrenza non controllata.
- Feste soppresse (19 marzo, Ascensione, Corpus Domini, 29 giugno) e 4 novembre spostato: escluse senza fonte scaricata.
- Parametri 2026 del forfetario: fonte dell’anno d’imposta 2025. La bozza 2027 è stata letta solo in alcuni punti, non confrontata per intero.
- Importo minimo per gli acconti INPS: nessuna regola trovata, nessuna soglia applicata.
- Percentuale e rate degli acconti INPS 2023: non verificate e mai usate, perché il motore gestisce solo attività iniziate dal 2023.
- Compensazione in F24 di un credito INPS già dedotto: le istruzioni parlano di contributi “restituiti dall’ente”, non di compensazione. L’interpello 400/2019, citato dalle istruzioni, non è stato letto.
- `giorni_allerta_incasso` (60) e `fine_acconti_tardivi` (30 aprile) sono convenzioni del motore.

## Limiti

Attività iniziata dal 2023, una sola attività, nessuna perdita pregressa, crediti d’imposta (LM40) e ritenute (LM41) pari a zero, nessun concordato preventivo, nessun calcolo di sanzioni e interessi da ravvedimento.

## Correzioni
- **Credito INPS compensato**: ora riduce LM35, `ade_interpello_400_2019` (credito compensato in F24 l'anno dopo). Sostituisce quanto scritto sopra.
- **RR12 colonna 7** (e RR8 colonna 4 nel modello 2024): è il credito chiesto a rimborso, quindi zero se nessuno lo chiede. Prima era calcolata come residuo.
- **Numero doppio e nota di credito senza fattura**: ora bloccano il calcolo.
- **LM39 nel modello 2025**: il valore va in colonna 2; la colonna 1 è del concordato. Il motore usa la chiave `LM39`.
