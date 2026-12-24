import { StartArea, StartListEntry } from '../types';

/**
 * スタートリストをレーンごとに分け、見出しの順に並べる。
 * スタートエリアが複数あるときは同じ「Lane 1」が何度も出るので、見出しにエリア名も入れる。
 * レーン情報がないもの（練習会、読み込んだ CSV）は見出し '' の1組になる。
 */
export function groupByLane(startList: StartListEntry[]): [string, StartListEntry[]][] {
  const multipleAreas = new Set(startList.map((e) => e.startArea)).size > 1;
  const groups = new Map<string, StartListEntry[]>();
  for (const entry of startList) {
    const label = multipleAreas ? `${entry.startArea} ${entry.lane}`.trim() : entry.lane;
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label)!.push(entry);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b, 'ja', { numeric: true }));
}

/** 名前が同じスタートエリアと、同じエリアの中で名前が同じレーン（リストの見出しで見分けられない） */
export function findDuplicateNames(startAreas: StartArea[]): { kind: 'スタートエリア' | 'レーン'; name: string }[] {
  const repeated = (names: string[]) => [
    ...new Set(names.map((n) => n.trim()).filter((n, i, all) => all.indexOf(n) !== i)),
  ];
  return [
    ...repeated(startAreas.map((a) => a.name)).map((name) => ({ kind: 'スタートエリア' as const, name })),
    ...startAreas.flatMap((a) =>
      repeated(a.lanes.map((l) => l.name)).map((name) => ({ kind: 'レーン' as const, name }))
    ),
  ];
}

/** 「Lane 3」のように番号を付けた、まだ使っていない名前 */
export function nextFreeName(prefix: string, names: string[]): string {
  let n = names.length + 1;
  while (names.includes(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}
