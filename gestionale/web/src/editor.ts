/** Editor Markdown (CodeMirror). Si carica solo quando serve. Il testo resta Markdown così com'è scritto: niente viene riformattato. */
import { defaultKeymap, history, historyKeymap, indentLess, indentMore } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { EditorSelection, EditorState, Prec, type StateCommand } from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

const PREFISSO = /^(\s*)(?:[-*+] \[[ xX]\] |[-*+] |\d+[.)] )?/;
/** Mette o toglie un segno attorno alla selezione; senza selezione lascia il cursore in mezzo. */
const attorno = (m: string): StateCommand => ({ state, dispatch }) => {
  dispatch(state.update(state.changeByRange(r => {
    const n = m.length, s = state.sliceDoc(r.from, r.to), fuori = state.sliceDoc(r.from - n, r.from) === m && state.sliceDoc(r.to, r.to + n) === m && !(n === 1 && state.sliceDoc(r.from - 2, r.from) === m + m && state.sliceDoc(r.from - 3, r.from) !== m.repeat(3));
    if (fuori) return { changes: [{ from: r.from - n, to: r.from }, { from: r.to, to: r.to + n }], range: EditorSelection.range(r.from - n, r.to - n) };
    const dopo = s.length - s.trimEnd().length, prima = s.trim() ? s.length - s.trimStart().length : 0, a = r.from + prima, b = r.to - (s.trim() ? dopo : 0); // gli spazi ai bordi restano fuori dal segno
    return { changes: [{ from: a, insert: m }, { from: b, insert: m }], range: EditorSelection.range(a + n, b + n) };
  }), { userEvent: 'input', scrollIntoView: true })); return true;
};
/** Cambia l'inizio di ogni riga selezionata. */
const righe = (nuova: (testo: string, i: number, tutte: string[]) => string): StateCommand => ({ state, dispatch }) => {
  const l = [], r = state.selection.main; for (let p = r.from; ;) { const x = state.doc.lineAt(p); l.push(x); if (x.to >= r.to) break; p = x.to + 1; }
  const piene = l.length > 1 ? l.filter(x => x.text.trim()) : l, testi = piene.map(x => x.text), changes = state.changes(piene.map((x, i) => ({ from: x.from, to: x.to, insert: nuova(x.text, i, testi) }))), fine = piene.at(-1) ?? l.at(-1)!;
  dispatch(state.update({ changes, selection: l.length > 1 ? { anchor: changes.mapPos(piene[0]?.from ?? r.from, -1), head: changes.mapPos(fine.to, 1) } : { anchor: changes.mapPos(fine.to, 1) }, userEvent: 'input', scrollIntoView: true })); return true;
};
const elenco = (segno: (i: number) => string, gia: RegExp) => righe((s, i, tutte) => s.replace(PREFISSO, (_, rientro: string) => rientro + (tutte.every(x => gia.test(x)) ? '' : segno(i))));
export const comandi = {
  titolo: righe(s => { const n = /^(#{1,6}) /.exec(s)?.[1]!.length ?? 0, nudo = s.replace(/^#{1,6} /, ''); return n === 0 ? `## ${nudo}` : n === 2 ? `### ${nudo}` : nudo; }),
  grassetto: attorno('**'), corsivo: attorno('*'), barrato: attorno('~~'),
  punti: elenco(() => '- ', /^\s*[-*+] (?!\[[ xX]\] )/), numeri: elenco(i => `${i + 1}. `, /^\s*\d+[.)] /), caselle: elenco(() => '- [ ] ', /^\s*[-*+] \[[ xX]\] /),
  link: (({ state, dispatch }) => { const r = state.selection.main, s = state.sliceDoc(r.from, r.to), url = /^https?:\/\/\S+$/.test(s), testo = url || !s ? 'testo' : s, via = url ? s : 'https://', da = r.from + (url || !s ? 1 : testo.length + 3); dispatch(state.update({ changes: { from: r.from, to: r.to, insert: `[${testo}](${via})` }, selection: { anchor: da, head: da + (url || !s ? testo.length : via.length) }, userEvent: 'input', scrollIntoView: true })); return true; }) as StateCommand,
  tabella: (({ state, dispatch }) => { const l = state.doc.lineAt(state.selection.main.to), prima = l.text.trim() ? '\n\n' : '', da = l.to + prima.length + 2; dispatch(state.update({ changes: { from: l.to, insert: `${prima}| Voce | Ore |\n| --- | --- |\n|  |  |\n` }, selection: { anchor: da, head: da + 4 }, userEvent: 'input', scrollIntoView: true })); return true; }) as StateCommand,
};
export type Comando = keyof typeof comandi;
/** Invio su un punto vuoto: torna indietro di un livello, poi esce dall'elenco. */
export const esciDaElenco: StateCommand = ({ state, dispatch }) => {
  const s = state.selection.main, l = state.doc.lineAt(s.head), m = /^(\s*)(?:[-*+]|\d+[.)])(?: \[[ xX]\])?\s*$/.exec(l.text); if (!s.empty || !m || s.head !== l.to) return false;
  dispatch(state.update({ changes: m[1] ? { from: l.from, to: l.from + (/^(\t| {1,4})/.exec(l.text)![0].length) } : { from: l.from, to: l.to }, userEvent: 'delete', scrollIntoView: true })); return true;
};
/** Tab rientra solo negli elenchi: altrove passa al campo dopo, come nel resto del modulo. */
const inElenco = (c: StateCommand): StateCommand => x => /^\s*(?:[-*+]|\d+[.)]) /.test(x.state.doc.lineAt(x.state.selection.main.head).text) && c(x);
const stile = HighlightStyle.define([
  { tag: t.heading1, fontSize: '1.35em', fontWeight: '640' }, { tag: t.heading2, fontSize: '1.2em', fontWeight: '640' }, { tag: [t.heading3, t.heading4, t.heading5, t.heading6], fontSize: '1.07em', fontWeight: '640' },
  { tag: t.strong, fontWeight: '660' }, { tag: t.emphasis, fontStyle: 'italic' }, { tag: t.strikethrough, textDecoration: 'line-through' }, { tag: t.link, color: '#00695a' }, { tag: t.url, color: '#4d6468' }, { tag: t.monospace, fontFamily: 'ui-monospace, Menlo, monospace', fontSize: '.92em' }, { tag: t.quote, color: '#4d6468' }, { tag: t.processingInstruction, color: '#00826e', fontWeight: '500' }]);
export function crea(dove: HTMLElement, testo: string, cambia: (t: string) => void) {
  return new EditorView({ parent: dove, state: EditorState.create({ doc: testo, extensions: [Prec.highest(keymap.of([{ key: 'Enter', run: esciDaElenco }])), history(), indentUnit.of('\t'), EditorState.tabSize.of(4), EditorView.lineWrapping, markdown({ base: markdownLanguage, completeHTMLTags: false }), syntaxHighlighting(stile),
    keymap.of([{ key: 'Mod-b', run: comandi.grassetto }, { key: 'Mod-i', run: comandi.corsivo }, { key: 'Mod-k', run: comandi.link, stopPropagation: true }, { key: 'Tab', run: inElenco(indentMore), shift: inElenco(indentLess) }, ...defaultKeymap, ...historyKeymap]),
    placeholder('Scrivi qui. Accetta Markdown, anche incollato da Obsidian.'), EditorView.contentAttributes.of({ 'aria-label': 'Note del preventivo', spellcheck: 'true', autocapitalize: 'sentences' }), EditorView.updateListener.of(u => { if (u.docChanged) cambia(u.state.doc.toString()); })] }) });
}
