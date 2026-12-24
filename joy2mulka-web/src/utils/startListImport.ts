import { GlobalSettings, StartListEntry } from '../types';
import { findSharedCards } from './startlistGenerator';
import { cardProblem, normalizeWhitespace, parseCardNumber, parseCsvRows, unguardFormula } from './csvParser';

/** 読み込んだスタートリスト。列が無いファイル（練習会・ゼッケンなし）は出力でも列を出さない */
export interface ImportedStartList {
  startList: StartListEntry[];
  hasStartNumber: boolean;
  hasStartTime: boolean;
  /** 読み込んだファイルにはない項目。新しい Startlist.csv では空になる */
  missingItems: string[];
  /** TeX の見出しに書かれていた大会名（なければ ''） */
  competitionName: string;
  /** TeX の見出しの言語（CSV では分からないので null） */
  language: GlobalSettings['language'] | null;
}

/** ダウンロードしたときのファイル名から、出力フォルダ名を取り出す（なければ ''） */
export function outputNameFromFile(fileName: string): string {
  const base = fileName.replace(/^.*\//, '').replace(/\.[^.]+$/, '').replace(/\s*\(\d+\)$/, '');
  const name = base.replace(/_?(Public_|Role_)?Startlist$/i, '');
  // 「ZIP の名前」か「名前_Startlist.csv」の形のときだけ使う。Competition は以前の版の初期値
  if (name === 'Competition' || (name === base && !/\.zip$/i.test(fileName))) return '';
  return name;
}

/** Public_Startlist.tex / Role_Startlist.tex の見出しに書かれた大会名 */
export function competitionNameFromTex(content: string): string {
  const m = content.match(/^\\fancyhead\[L\]\{\\small (.*)\}\s*$/m);
  return m ? unescapeLatex(m[1]) : '';
}

/** Public_Startlist.tex / Role_Startlist.tex の見出しの言語 */
export function languageFromTex(content: string): GlobalSettings['language'] {
  return /^\\fancyhead\[R\]\{\\small (Official )?Startlist\}/m.test(content) ? 'en' : 'ja';
}

/** 現行テンプレートは \classheading{M21A}{30 名}、旧テンプレートは \subsection*{M21A (30名)} */
function classFromTexLine(line: string): string | null {
  const heading =
    line.match(/^\s*\\classheading\{(.*)\}\{[^{}]*\}\s*$/) ??
    line.match(/^\s*\\subsection\*\{(.*?)\s*(?:\(\d+\s*(?:名|件|entries)\))?\}\s*$/);
  return heading ? unescapeLatex(heading[1]) : null;
}

/** .tex の見出しから、クラスごとのレーンを読み取って入れる。分からないクラスがあれば、だれにも入れない */
export function withLanesFromTex(startList: StartListEntry[], content: string): StartListEntry[] {
  const laneOf = new Map<string, string>();
  let lane = '';
  for (const line of content.split(/\r?\n/)) {
    const heading = line.match(/^\s*\\laneheading\{(.*)\}\s*$/);
    if (heading) lane = unescapeLatex(heading[1]);
    const className = classFromTexLine(line);
    if (className !== null) laneOf.set(className, lane);
  }
  if (!startList.every((e) => laneOf.get(e.className))) return startList;
  return startList.map((e) => ({ ...e, lane: laneOf.get(e.className)! }));
}

/** 読み込んだファイルにない項目の知らせ */
export function missingItemsTexts({ startList, missingItems, hasStartNumber, hasStartTime }: ImportedStartList): string[] {
  const texts: string[] = [];
  if (missingItems.length > 0) {
    texts.push(
      `このファイルには${missingItems.join('と')}がないので、新しい Startlist.csv では空になります。前に作った Startlist.csv があれば、そちらを読み込んでください。`
    );
  }
  const columns = [...(hasStartNumber ? [] : ['スタートナンバー']), ...(hasStartTime ? [] : ['スタート時刻'])];
  if (columns.length > 0) {
    texts.push(`このファイルには${columns.join('と')}の列がないので、出力するファイルにもその列はありません。`);
  }
  if (hasStartTime && !startList.some((e) => e.lane)) {
    texts.push(
      'このファイルからは、だれがどのレーンかが分かりません。公開用と役員用のリストにレーンの見出しは付きません。スタート用リストは、レーン別ではなく全員の時刻順（Start_ByTime）になります。レーン別にするには、作成したときの ZIP を【エントリーリストの修正】で読み込むか、その中の Public_Startlist.tex を直して【エントリーリストの更新】で読み込んでください。'
    );
  }
  return texts;
}

/** 番号として読めないカード番号は、あとで知らせるために、書かれたまま残す */
function readCard(value: string): string {
  return cardProblem(value) ? value : parseCardNumber(value);
}

/**
 * 同じレーン（分からなければ同じクラス）に、スタート時刻が同じ人がいるところ。
 * 全員が同時に出るときも長くならないように、レーンかクラスごとに 1 件にまとめる
 */
function findSameTimes(startList: StartListEntry[], label: (e: StartListEntry) => string): string[] {
  const byPlace = new Map<string, Map<string, StartListEntry[]>>();
  for (const entry of startList) {
    const time = normalizeTime(entry.startTime);
    if (!isTime(time)) continue;
    const place = entry.lane || entry.className || '（クラスなし）';
    const byTime = byPlace.get(place) ?? new Map<string, StartListEntry[]>();
    byPlace.set(place, byTime.set(time, [...(byTime.get(time) ?? []), entry]));
  }
  return [...byPlace].flatMap(([place, byTime]) => {
    const same = [...byTime].filter(([, entries]) => entries.length > 1);
    if (same.length === 0) return [];
    const shown = same.slice(0, 3).map(([time, entries]) => {
      const names = entries.slice(0, 3).map(label).join('、');
      return `${time} に ${entries.length} 人：${names}${entries.length > 3 ? '、ほか' : ''}`;
    });
    const rest = same.length > 3 ? `。ほか ${same.length - 3} つの時刻` : '';
    return [`${place} に、スタート時刻が同じ人がいます（${shown.join('。')}${rest}）。`];
  });
}

/** 出力する前に知らせる問題（番号・カード番号・時刻の重複、読めない番号と時刻、氏名やクラスのない行） */
export function findStartListProblems(
  startList: StartListEntry[],
  { hasStartNumber, hasStartTime }: { hasStartNumber: boolean; hasStartTime: boolean }
): string[] {
  const problems: string[] = [];
  const byNumber = new Map<number, StartListEntry[]>();
  const label = (e: StartListEntry) =>
    `${e.className || '（クラスなし）'} ${e.name1.trim() || '（氏名なし）'}`;

  for (const entry of startList) {
    const found: string[] = [];
    if (!entry.className.trim()) found.push('クラスが空です');
    if (!entry.name1.trim()) found.push('氏名が空です');
    if (hasStartNumber) {
      if (entry.startNumber > 0) {
        byNumber.set(entry.startNumber, [...(byNumber.get(entry.startNumber) ?? []), entry]);
      } else {
        found.push('番号がないか、数字ではありません');
      }
    }
    const time = normalizeTime(entry.startTime);
    if (hasStartTime && !time) found.push('時刻が空です');
    else if (hasStartTime && !isTime(time)) found.push(`時刻「${time}」を読み取れません`);
    else if (hasStartTime && time >= '24:00:00') found.push(`時刻「${time}」が 24:00 以降です`);
    const card = cardProblem(entry.cardNumber);
    if (card) found.push(card);
    if (found.length > 0) {
      const number = entry.startNumber > 0 ? `（No. ${entry.startNumber}）` : '';
      problems.push(`${label(entry)}${number}：${found.join('。')}。`);
    }
  }

  for (const [number, entries] of byNumber) {
    if (entries.length > 1) {
      problems.push(`No. ${number} が重複しています（${entries.map(label).join('、')}）。`);
    }
  }
  if (hasStartTime) problems.push(...findSameTimes(startList, label));
  for (const { card, entries } of findSharedCards(startList)) {
    problems.push(`カード番号 ${card} の人が ${entries.length} 人います（${entries.map(label).join('、')}）。`);
  }
  return problems;
}

/** 問題があるまま出力してよいかを聞く */
export function confirmProblems(problems: string[]): boolean {
  if (problems.length === 0) return true;
  const shown = problems.slice(0, 10).map((p) => `・${p}`).join('\n');
  const rest = problems.length > 10 ? `\n他 ${problems.length - 10} 件` : '';
  return confirm(`直したほうがよいところが ${problems.length} 件あります。\n\n${shown}${rest}\n\nこのまま出力しますか？`);
}

/** "9:30" → "09:30:00"。文字列のまま比較しても時刻順になる形にそろえる */
export function normalizeTime(time: string): string {
  const m = time.normalize('NFKC').trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}:${m[3] ?? '00'}` : time.trim();
}

/** normalizeTime でそろえた時刻かどうか */
function isTime(time: string): boolean {
  return /^\d{2}:[0-5]\d:[0-5]\d$/.test(time);
}

/** Startlist.csv / Role_Startlist.csv を列名で読み取る（両者は列の並びが違う） */
export function parseStartListCsv(content: string): ImportedStartList {
  const rows = parseCsvRows(content.replace(/^\uFEFF/, ''), true);
  if (rows.length < 2) {
    throw new Error('CSVにデータがありません。1 行目の見出しと、2 行目からの選手が入った Startlist.csv を選んでください');
  }

  const header = rows[0].map((h) => h.normalize('NFKC').replace(/[\s"]/g, ''));
  const column = (...names: string[]) => header.findIndex((h) => names.includes(h));

  // 役職別のリスト（救護・スタート・フィニッシュ用）は、列が足りないので元に戻せない
  if (column('カード') >= 0 && column('ふりがな', '姓(かな)', '帰還') >= 0) {
    throw new Error(
      'これは役職別のリスト（救護用・スタート用・フィニッシュ用）です。足りない項目があるので読み込めません。同じ ZIP に入っている Startlist.csv を選んでください'
    );
  }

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
    const startNumber = get(col.startNumber).normalize('NFKC');
    return {
      className: get(col.className),
      // 「1O3」のような番号を 1 と読まないように、数字だけのときに限る
      startNumber: /^\d+$/.test(startNumber) ? parseInt(startNumber) : 0,
      name1: get(col.name1),
      name2: get(col.name2),
      affiliation: get(col.affiliation) || '-',
      startTime: normalizeTime(get(col.startTime)),
      cardNumber: readCard(get(col.cardNumber)),
      cardNote,
      joaNumber: get(col.joaNumber),
      isRental: cardNote.includes('レンタル'),
      lane: '',
      startArea: '',
    };
  });

  const missingItems: string[] = [];
  if (col.name2 < 0) missingItems.push('ふりがな');
  if (col.joaNumber < 0) missingItems.push('競技者登録番号');
  if (col.cardNumber < 0) missingItems.push('カード番号');

  return {
    startList,
    hasStartNumber: col.startNumber >= 0,
    hasStartTime: col.startTime >= 0,
    missingItems,
    competitionName: '',
    language: null,
  };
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
    const heading = classFromTexLine(line);
    if (heading !== null) {
      className = heading;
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
      cardNumber: isRental ? '' : readCard(card),
      cardNote: isRental ? 'レンタル' : 'マイカード',
      joaNumber: '',
      isRental,
      lane: '',
      startArea: '',
    });
  }

  if (startList.length === 0) {
    throw new Error('TeXファイルから出走者を読み取れませんでした（ゼッケン番号と時刻のある表が必要です）。Public_Startlist.tex か Role_Startlist.tex を選んでください');
  }
  return {
    startList: withLanesFromTex(startList, content),
    hasStartNumber: true,
    hasStartTime: true,
    missingItems: [
      ...(startList.some((e) => e.name2) ? [] : ['ふりがな']),
      '競技者登録番号',
      ...(startList.some((e) => e.isRental) ? ['レンタルカードの番号'] : []),
    ],
    competitionName: competitionNameFromTex(content),
    language: languageFromTex(content),
  };
}
