import { AppState, Entry, StartListEntry } from '../types';
import { extractBaseClass, lookupEntryRank } from './rankingUtils';
import { version } from '../../package.json';

/** 2026-12-25 09:05 */
export function formatDateTime(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

/**
 * 抽選の記録（Draw_Record.txt）。どう抽選したかを示し、同じ抽選をもう一度するために要る設定を書く。
 * 個人の名前は、早め・遅め・近めの指定に入れたものだけが載る
 */
export function buildDrawRecord(state: AppState, startList: StartListEntry[]): string {
  const { globalSettings: settings, constraints, courses, entries } = state;
  const practice = settings.practiceMode;
  const split = state.classes.filter((c) => c.shouldSplit);
  const membersOf = (courseName: string) => startList.filter((e) => e.className === courseName);
  /** 「12 行目」。2 つ目からのファイルのとき、1 行に何人もいるときは、それも書く */
  const placeOf = (entry: Entry) => {
    let before = 0;
    const file = state.loadedCounts.findIndex((n) => entries.indexOf(entry) < (before += n)) + 1;
    return `${file > 1 ? `${file} つ目のファイルの ` : ''}${entry.rowNumber} 行目${entry.participantNumber > 1 ? `の ${entry.participantNumber} 人目` : ''}`;
  };
  const list = (lines: string[]) => (lines.length > 0 ? lines.map((l) => `・${l}`) : ['・なし']);

  const lines = [
    '抽選の記録（役員用）',
    '',
    `生成した日時: ${formatDateTime(new Date())}`,
    `アプリ: JOY2Mulka ${version}`,
    `大会名: ${settings.competitionName || '（なし）'}`,
    `乱数シード: ${settings.seed}`,
    `エントリー: ${entries.length} 人（読み込んだ順に ${state.loadedCounts.map((n) => `${n} 人`).join('、')}）`,
    '',
    '同じ抽選をもう一度するには、同じ版のアプリで、同じエントリーリストを同じ順に読み込み、下の設定をすべて同じにして生成します。',
    '',
    '■ クラスの分割',
    ...list(
      split.map((cls) => {
        const sizes = courses
          .filter((c) => c.originalClass === cls.name)
          .map((c) => `${c.name} ${membersOf(c.name).length} 人`);
        const rankings = constraints.useRankingForSplit[cls.name]
          ? state.rankings.get(extractBaseClass(cls.name))
          : undefined;
        if (!rankings?.size) return `${cls.name}: ${sizes.join('、')}。無作為に分けました。`;
        const people = entries.filter((e) => e.className === cls.name);
        // splitClassByRanking と同じ順（順位が同じ人は、エントリーリストの順）
        const ranked = people
          .flatMap((e) => {
            const rank = lookupEntryRank(e, rankings);
            return rank === null ? [] : [{ rank, place: placeOf(e) }];
          })
          .sort((a, b) => a.rank - b.rank);
        const kind = constraints.raceType === 'forest' ? 'フォレスト' : 'スプリント';
        return `${cls.name}: ${sizes.join('、')}。JOAランキング（${kind}、${state.rankingFetchedAt} に取得）の順に分けました。順位があった人は ${people.length} 人のうち ${ranked.length} 人です。${ranked
          .map(({ rank, place }, i) => `${i % 8 === 0 ? '\r\n　' : '、'}${rank} 位 ${place}`)
          .join('')}`;
      })
    ),
  ];
  if (split.some((c) => constraints.useRankingForSplit[c.name])) {
    const noFile = state.loadedCounts.length > 1 ? '何も付いていない行は、1 つ目のファイルの行です。' : '';
    lines.push(
      `ランキングは更新されるので、取得する日が違うと、同じ分け方と出走順にならないことがあります。上の順位とエントリーリストの行は、この抽選で使ったものです。${noFile}`
    );
  }

  if (practice) {
    lines.push('', '■ 出走順', '練習会モードなので、抽選をしていません。エントリーリストの順のままです。');
    return toText(lines);
  }

  lines.push(
    '',
    '■ 出走順の決め方',
    `同一クラブ連続回避: ${constraints.avoidSameClubConsecutive ? `する（シャッフル最大試行回数 ${constraints.maxShuffleAttempts}）` : 'しない'}`,
    '早め・遅めの指定:',
    ...list(
      settings.personPositionConstraints.map(
        (c) =>
          `${c.position === 'early' ? '早め' : '遅め'}: ${c.targetType === 'affiliation' ? '所属 ' : ''}${c.personName}`
      )
    ),
    '近めの指定:',
    ...list(settings.proximityGroups.map((g) => `${g.members.join('、')}（最小間隔 ${g.minGapMinutes} 分）`)),
    '',
    '■ レーン（クラスは出走する順）'
  );
  for (const area of state.startAreas) {
    for (const lane of area.lanes) {
      lines.push(
        `${area.name} ${lane.name}: 開始 ${lane.startTime}、番号 ${lane.startNumber || '自動'}、間隔 ${lane.interval} 分、コース間 ${lane.interCourseGap ?? 0} 分、所属分散 ${lane.affiliationSplit ? 'する' : 'しない'}`,
        ...list(
          lane.courseIds.map((id) => {
            const name = courses.find((c) => c.id === id)?.name ?? '';
            const members = membersOf(name);
            const times = members.map((e) => e.startTime).sort();
            return `${name}: ${members.length} 人${times.length > 0 ? `、${times[0]}〜${times[times.length - 1]}` : ''}`;
          })
        )
      );
    }
  }
  return toText(lines);
}

/** メモ帳でも文字化けしないように、BOM と CRLF を付ける */
function toText(lines: string[]): string {
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
