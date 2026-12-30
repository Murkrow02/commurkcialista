import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EditorState } from '@codemirror/state';
import { comandi, esciDaElenco, type Comando } from '../web/src/editor.ts';

/** Nel testo « e » segnano la selezione, | il cursore. */
const usa = (c: Comando, t: string) => {
  const a = t.search(/[«|]/), b = t.includes('»') ? t.indexOf('»') - 1 : a; let s = EditorState.create({ doc: t.replace(/[«»|]/g, ''), selection: { anchor: a, head: b } });
  comandi[c]({ state: s, dispatch: x => { s = x.state; } }); const r = s.selection.main, d = s.doc.toString(); return r.empty ? d.slice(0, r.from) + '|' + d.slice(r.from) : d.slice(0, r.from) + '«' + d.slice(r.from, r.to) + '»' + d.slice(r.to);
};
test('editor: grassetto, corsivo e barrato si mettono e si tolgono', () => {
  assert.equal(usa('grassetto', 'a «b» c'), 'a **«b»** c'); assert.equal(usa('grassetto', 'a **«b»** c'), 'a «b» c'); assert.equal(usa('corsivo', '|'), '*|*'); assert.equal(usa('corsivo', '**«b»**'), '***«b»***'); assert.equal(usa('corsivo', '***«b»***'), '**«b»**');
  assert.equal(usa('barrato', 'uno «due »tre'), 'uno ~~«due»~~ tre', 'lo spazio finale resta fuori');
});
test('editor: titoli ed elenchi per riga, senza toccare le righe vuote', () => {
  assert.equal(usa('titolo', 'Ti|tolo'), '## Titolo|'); assert.equal(usa('titolo', '## Tit|olo'), '### Titolo|'); assert.equal(usa('titolo', '### Tit|olo'), 'Titolo|');
  assert.equal(usa('punti', '«a\n\n\tb»'), '«- a\n\n\t- b»'); assert.equal(usa('punti', '«- a\n- b»'), '«a\nb»'); assert.equal(usa('numeri', '«- a\n- b»'), '«1. a\n2. b»'); assert.equal(usa('caselle', '«1. a\nb»'), '«- [ ] a\n- [ ] b»'); assert.equal(usa('punti', '- [x] a|'), '- a|');
});
test('editor: link e tabella', () => {
  assert.equal(usa('link', 'vedi «qui»'), 'vedi [qui](«https://»)'); assert.equal(usa('link', '«https://e.it/a»'), '[«testo»](https://e.it/a)'); assert.equal(usa('tabella', 'x|'), 'x\n\n| «Voce» | Ore |\n| --- | --- |\n|  |  |\n');
});
test('editor: Invio su un punto vuoto risale e poi esce', () => {
  let s = EditorState.create({ doc: '- a\n\t- ', selection: { anchor: 7 } }); const invio = () => esciDaElenco({ state: s, dispatch: x => { s = x.state; } });
  assert.ok(invio()); assert.equal(s.doc.toString(), '- a\n- '); assert.ok(invio()); assert.equal(s.doc.toString(), '- a\n'); assert.equal(invio(), false, 'fuori da un elenco Invio resta Invio');
});
