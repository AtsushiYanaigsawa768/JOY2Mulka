import { StartListEntry } from '../types';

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
