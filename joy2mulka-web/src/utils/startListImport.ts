import Papa from 'papaparse';
import { StartListEntry } from '../types';
import { normalizeWhitespace, unguardFormula } from './csvParser';

/** 読み込んだスタートリスト。列が無いファイル（練習会・ゼッケンなし）は出力でも列を出さない */
export interface ImportedStartList {
  startList: StartListEntry[];
  hasStartNumber: boolean;
  hasStartTime: boolean;
}

/** "9:30" → "09:30:00"。文字列のまま比較しても時刻順になる形にそろえる */
export function normalizeTime(time: string): string {
  const m = time.normalize('NFKC').trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}:${m[3] ?? '00'}` : time.trim();
}

/** Startlist.csv / Role_Startlist.csv を列名で読み取る（両者は列の並びが違う） */
export function parseStartListCsv(content: string): ImportedStartList {
  const result = Papa.parse<string[]>(content.replace(/^\uFEFF/, ''), {
    header: false,
    skipEmptyLines: true,
  });
  if (result.errors.length > 0) {
    throw new Error(`CSVを読み取れませんでした: ${result.errors[0].message}`);
  }

  const rows = result.data;
  if (rows.length < 2) throw new Error('CSVにデータがありません');

  const header = rows[0].map((h) => h.normalize('NFKC').replace(/[\s"]/g, ''));
  const column = (...names: string[]) => header.findIndex((h) => names.includes(h));

  const col = {
    className: column('クラス'),
    startNumber: column('スタートナンバー', 'No.'),
    name1: column('氏名1', '氏名'),
    name2: column('氏名2'),
    affiliation: column('所属'),
    startTime: column('スタート時刻', '時刻'),
    cardNumber: column('カード番号'),
    cardNote: column('カード備考', '備考'),
    joaNumber: column('競技者登録番号'),
  };
  if (col.className < 0 || col.name1 < 0) {
    throw new Error(
      '1行目に「クラス」と「氏名」の列が見つかりません。Startlist.csv または Role_Startlist.csv を選んでください'
    );
  }

  const startList = rows.slice(1).map((row) => {
    const get = (i: number) => unguardFormula(normalizeWhitespace(row[i] ?? ''));
    const cardNote = get(col.cardNote);
    return {
      className: get(col.className),
      startNumber: parseInt(get(col.startNumber)) || 0,
      name1: get(col.name1),
      name2: get(col.name2),
      affiliation: get(col.affiliation) || '-',
      startTime: normalizeTime(get(col.startTime)),
      cardNumber: get(col.cardNumber),
      cardNote,
      joaNumber: get(col.joaNumber),
      isRental: cardNote.includes('レンタル'),
      lane: '',
      startArea: '',
    };
  });

  return { startList, hasStartNumber: col.startNumber >= 0, hasStartTime: col.startTime >= 0 };
}

/** outputFormatter の escapeLatex の逆変換 */
function unescapeLatex(text: string): string {
  return text
    .replace(/\\textbackslash\{\}|\\textasciitilde\{\}|\\textasciicircum\{\}|\{([[*])\}|\\([&%$#_{}])/g,
      (m, wrapped, symbol) =>
        wrapped ?? symbol ?? (m.includes('backslash') ? '\\' : m.includes('tilde') ? '~' : '^'))
    .trim();
}

/** Public_Startlist.tex / Role_Startlist.tex を読み取る。1人が1行で書かれている */
export function parseStartListTex(content: string): ImportedStartList {
  const startList: StartListEntry[] = [];
  let className = '';

  for (const line of content.split(/\r?\n/)) {
    // 現行テンプレートは \classheading{M21A}{30 名}、旧テンプレートは \subsection*{M21A (30名)}
    const heading =
      line.match(/^\s*\\classheading\{(.*)\}\{[^{}]*\}\s*$/) ??
      line.match(/^\s*\\subsection\*\{(.*?)\s*(?:\(\d+\s*(?:名|件|entries)\))?\}\s*$/);
    if (heading) {
      className = unescapeLatex(heading[1]);
      continue;
    }

    const row = line.match(/^(.*?)\s*\\\\\s*$/);
    if (!row) continue;
    const cells = row[1].split(/(?<!\\)&/).map((c) => c.trim());
    if (cells.length !== 5 || !/^\d+$/.test(cells[0]) || !/^\d{1,2}:\d{2}/.test(cells[1])) continue;

    const ruby = cells[2].match(/^\\ruby\{(.*)\}\{(.*)\}$/);
    const card = unescapeLatex(cells[4]);
    const isRental = ['レンタル', 'rental', '(rental)', ''].includes(card);

    startList.push({
      className,
      startNumber: parseInt(cells[0]),
      name1: unescapeLatex(ruby ? ruby[1] : cells[2]),
      name2: ruby ? unescapeLatex(ruby[2]) : '',
      affiliation: unescapeLatex(cells[3]) || '-',
      startTime: normalizeTime(cells[1]),
      cardNumber: isRental ? '' : card,
      cardNote: isRental ? 'レンタル' : 'マイカード',
      joaNumber: '',
      isRental,
      lane: '',
      startArea: '',
    });
  }

  if (startList.length === 0) {
    throw new Error('TeXファイルから出走者を読み取れませんでした（ゼッケン番号と時刻のある表が必要です）');
  }
  return { startList, hasStartNumber: true, hasStartTime: true };
}
