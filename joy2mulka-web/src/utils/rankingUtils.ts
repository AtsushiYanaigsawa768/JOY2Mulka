/**
 * Ranking Utilities
 *
 * Functions for fetching and matching JOA rankings.
 * Follows specifications from ranking_fetcher.py
 */

import { parseCsvRows, readFileWithEncodingDetection, readXlsxRows } from './csvParser';
import { ClassInfo, Constraints, Entry, RaceType } from '../types';
import '../types/electron.d.ts';

/**
 * Normalize name for matching
 * Removes whitespace and converts to lowercase
 * Matches: ranking_fetcher.py -> normalize_name()
 */
export function normalizeName(name: string): string {
  if (!name) return '';
  // Remove all types of whitespace (including Japanese full-width space)
  return name.replace(/[\s\u3000]+/g, '').toLowerCase();
}

/**
 * Extract base class from class name
 * e.g., "M21A" -> "M21", "M21E" -> "M21", "M21S" -> "M21"
 * Matches: ranking_fetcher.py -> re.sub(r'[AES].*$', '', target_class)
 */
export function extractBaseClass(className: string): string {
  // Remove A, E, S and any following characters
  return className.replace(/[AES].*$/i, '');
}

/**
 * Check if running in Electron environment with API available
 */
export function isElectronAvailable(): boolean {
  return typeof window !== 'undefined' && !!window.electronAPI?.isElectron?.();
}

/**
 * 順位と氏名の表（CSV・Excel）をランキングとして読む。
 * サイトから取得できなくなっても、ランキング順の分割を使えるようにするためのもの
 */
export async function readRankingFile(file: File): Promise<Map<string, number>> {
  const rows = /\.xlsx?$/i.test(file.name)
    ? await readXlsxRows(file)
    : parseCsvRows(await readFileWithEncodingDetection(file));
  const cell = (value: unknown) => String(value ?? '').normalize('NFKC').replace(/\s+/g, '');
  const head = rows.findIndex((row) => row.some((c) => cell(c) === '順位') && row.some((c) => cell(c) === '氏名'));
  if (head < 0) {
    throw new Error('「順位」と「氏名」の見出しが見つかりません。1 行目に「順位」「氏名」と書き、2 行目から 1 人 1 行で並べてください');
  }
  const rankCol = rows[head].findIndex((c) => cell(c) === '順位');
  const nameCol = rows[head].findIndex((c) => cell(c) === '氏名');

  const rankings = new Map<string, number>();
  const unreadable: number[] = [];
  rows.slice(head + 1).forEach((row, i) => {
    const name = normalizeName(String(row[nameCol] ?? ''));
    const rank = cell(row[rankCol]);
    if (!name) return;
    if (/^[1-9]\d*位?$/.test(rank)) rankings.set(name, parseInt(rank));
    else unreadable.push(head + i + 2);
  });
  if (unreadable.length > 0) {
    throw new Error(`順位を読めない行があります（${unreadable.slice(0, 10).join('、')} 行目）。数字に直してください`);
  }
  if (rankings.size === 0) throw new Error('順位と氏名のある行がありません');
  return rankings;
}

/**
 * Fetch rankings for multiple classes
 * Returns a Map of baseClass -> (normalizedName -> rank)
 * @param baseClasses - Array of base class names
 * @param maxRank - Maximum rank to fetch (default 1000)
 * @param raceType - Race type: "forest" or "sprint" (default "forest")
 */
export async function fetchRankingsForClasses(
  baseClasses: string[],
  maxRank: number = 1000,
  raceType: RaceType = 'forest'
): Promise<Map<string, Map<string, number>>> {
  const allRankings = new Map<string, Map<string, number>>();

  if (!isElectronAvailable()) {
    console.warn('Ranking fetch requires Electron environment');
    return allRankings;
  }

  // Remove duplicates
  const uniqueClasses = [...new Set(baseClasses)];

  const result = await window.electronAPI!.fetchMultipleRankings(uniqueClasses, maxRank, raceType);
  if (result.error) throw new Error(result.error);

  for (const [baseClass, rankingList] of Object.entries(result.rankings)) {
    const classRankings = new Map<string, number>();
    for (const { name, rank } of rankingList) {
      const normalizedName = normalizeName(name);
      if (normalizedName) {
        classRankings.set(normalizedName, rank);
      }
    }
    allRankings.set(baseClass, classRankings);
  }

  return allRankings;
}

/**
 * Look up ranking for an entry
 * Matches: ranking_fetcher.py -> lookup_entry_rank()
 */
export function lookupEntryRank(
  entry: Entry,
  rankings: Map<string, number>
): number | null {
  // Try name1 (kanji name) first
  const name1Norm = normalizeName(entry.name1);
  if (name1Norm && rankings.has(name1Norm)) {
    return rankings.get(name1Norm)!;
  }

  // Try name2 (hiragana/katakana name)
  const name2Norm = normalizeName(entry.name2);
  if (name2Norm && rankings.has(name2Norm)) {
    return rankings.get(name2Norm)!;
  }

  return null;
}

/**
 * Match entries to rankings and return a map of entry ID to rank
 */
export function matchEntriesToRankings(
  entries: Entry[],
  rankings: Map<string, number>
): Map<string, number> {
  const entryRanks = new Map<string, number>();

  for (const entry of entries) {
    const rank = lookupEntryRank(entry, rankings);
    if (rank !== null) {
      entryRanks.set(entry.id, rank);
    }
  }

  return entryRanks;
}

/**
 * Get unique base classes from a list of class names
 */
export function getUniqueBaseClasses(classNames: string[]): string[] {
  const baseClasses = new Set<string>();
  for (const className of classNames) {
    const baseClass = extractBaseClass(className);
    if (baseClass) {
      baseClasses.add(baseClass);
    }
  }
  return [...baseClasses];
}

/**
 * Check if a base class has rankings available
 * Rankings are available for any class starting with M or W
 */
export function hasRankingsAvailable(baseClass: string): boolean {
  const gender = baseClass.charAt(0).toUpperCase();
  return gender === 'M' || gender === 'W';
}

/**
 * 「ランキング順で分ける」にしたのに、ランキングで分けられないクラスの知らせ
 */
export function rankingWarnings(
  classes: ClassInfo[],
  entries: Entry[],
  constraints: Constraints,
  rankings: Map<string, Map<string, number>>
): string[] {
  const chosen = classes
    .filter((c) => c.shouldSplit && constraints.useRankingForSplit[c.name])
    .map((c) => c.name);
  const rankingOf = (name: string) => rankings.get(extractBaseClass(name));

  const notFetched = chosen.filter((name) => !rankingOf(name)?.size);
  const nobodyRanked = chosen.filter(
    (name) =>
      !notFetched.includes(name) &&
      !entries.some((e) => e.className === name && lookupEntryRank(e, rankingOf(name)!) !== null)
  );

  const kind = constraints.raceType === 'forest' ? 'フォレスト' : 'スプリント';
  const warnings: string[] = [];
  if (notFetched.length > 0) {
    warnings.push(
      `${notFetched.join('、')} は、${kind}のランキングを取得していません。このまま生成すると、無作為に分けます。ランキング順に分けるには、Step 3 で【ランキングを取得】を押すか、表のファイルを読み込んでください。`
    );
  }
  if (nobodyRanked.length > 0) {
    warnings.push(
      `${nobodyRanked.join('、')} は、${kind}のランキングに載っている人がいません。このまま生成すると、無作為に分けます。`
    );
  }
  return warnings;
}

/**
 * Get available genders for ranking fetch
 */
export const AVAILABLE_RANKING_GENDERS = ['M', 'W'];
