# Stato e lavori aperti

Aggiornato il 1° gennaio 2027. Chi chiude un punto lo toglie da qui.

## Funziona

Calcoli 2023-2027, controllo di inizio anno, archivio, importazioni, dichiarazione letta dal PDF, fatture con più righe, storno con nota di credito, invio PEC, copia di cortesia, scadenze, guida alla dichiarazione rigo per rigo, progetti con preventivi, allegati e issue, assistente ✨ con dati ripuliti, app installabile sul telefono, confronto tra anni, esportazioni.

**Non ancora provato con dati reali**: l'invio di una fattura o nota di credito vera al Sistema di Interscambio e di una copia di cortesia vera a un cliente. I test usano una rete finta.

## Da fare, con una data

- **Dall'11 gennaio 2027**: leggere le specifiche SdI 1.8.5 per il canale PEC. Il file è già a posto: passa lo schema 1.2.4 in vigore da quel giorno.
- **Febbraio 2027**: circolare INPS sulla gestione separata. Aggiornare aliquote, massimale e minimale 2027 in `sistema/parametri/genera.py`, oggi quelli del 2026.
- **Maggio e giugno 2027**: eventuale proroga del 30 giugno per i forfetari, da scrivere in `SCAD`. Poi togliere `provvisori`.
- **Gennaio 2028**: parametri 2028 con il blocco `requisiti`. Senza, il motore blocca l'anno e il controllo di inizio anno resta chiuso.
- **2027, alla pubblicazione delle istruzioni definitive**: verificare i parametri 2026 segnati `"verificato": false`.

## Da fare, senza data

- Fatture con IVA per chi supera 85.000 € ma resta nel forfetario: oggi il gestionale avvisa e basta.
- Attività iniziate prima del 2023: mancano i parametri e un modo per scrivere i crediti di partenza.
- Altri gestori PEC oltre ad Aruba.
- Codici ATECO 2025: oggi serve quello della versione 2007.
- Tolleranza di 1 € sull'avviso dei crediti che dipendono dall'arrotondamento.
- Controllo ✨ automatico nei periodi delle novità fiscali.
- PDF riepilogativo annuale.
- Server MCP per usare progetti e fatture da un agente.
