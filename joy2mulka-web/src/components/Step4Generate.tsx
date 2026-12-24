import { useState, useCallback, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { generateStartList, generatePracticeStartList, checkConflicts } from '../utils/startlistGenerator';
import { generateOutputFiles } from '../utils/outputFormatter';
import { rankingWarnings } from '../utils/rankingUtils';
import { StartListEntry } from '../types';

export default function Step4Generate() {
  const { state, dispatch, goToStep } = useApp();
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState(0);

  // 画面を開き直しても出るように、生成済みのリストから毎回調べる
  const conflicts = useMemo(() => {
    // 練習会モードは時刻もレーンも無いので対象外
    if (state.globalSettings.practiceMode) return [];
    const courseIds = state.constraints.avoidSameClubConsecutive
      ? state.startAreas.flatMap((a) => a.lanes.filter((l) => l.affiliationSplit).flatMap((l) => l.courseIds))
      : [];
    const names = state.courses.filter((c) => courseIds.includes(c.id)).map((c) => c.name);
    return checkConflicts(state.startList, new Set(names)).filter(
      (c) => c.type !== 'duplicate-number' || state.globalSettings.generateStartNumbers
    );
  }, [state.startList, state.startAreas, state.courses, state.constraints, state.globalSettings]);

  const rankingNotices = rankingWarnings(state.classes, state.entries, state.constraints, state.rankings);
  const hasSplit = state.courses.some((c) => c.splitNumber);

  const handleGenerate = useCallback(async () => {
    setIsGenerating(true);
    setProgress(0);
    dispatch({ type: 'SET_ERROR', payload: null });

    try {
      // Simulate progress for better UX
      setProgress(10);
      await new Promise((r) => setTimeout(r, 100));

      // Generate start list
      setProgress(30);
      const practiceMode = state.globalSettings.practiceMode;
      const startList = practiceMode
        ? generatePracticeStartList(
            state.courses,
            state.entries,
            state.globalSettings.generateStartNumbers,
            state.constraints,
            state.globalSettings.seed,
            state.rankings
          )
        : generateStartList(
            state.courses,
            state.startAreas,
            state.entries,
            state.constraints,
            state.globalSettings.seed,
            state.rankings,
            state.globalSettings.personPositionConstraints,
            state.globalSettings.proximityGroups || []
          );
      // 人数だけを比べると、同じ数の人が重なって抜けたときに気づけない
      const people = new Set(startList.map((e) => e.entryId)).size;
      if (people !== state.entries.length || startList.length !== people) {
        const count = people !== state.entries.length ? people : startList.length;
        throw new Error(
          `エントリーは ${state.entries.length} 人ですが、スタートリストは ${count} 人になりました。Step 1 のクラスの分け方と、Step 2 の配置を確かめてください`
        );
      }
      setProgress(80);
      await new Promise((r) => setTimeout(r, 100));

      // Generate output files (includes async DOCX generation)
      const outputFiles = await generateOutputFiles(startList, state.globalSettings);
      setProgress(90);

      // Store results
      dispatch({ type: 'SET_START_LIST', payload: startList });
      dispatch({ type: 'SET_OUTPUT_FILES', payload: outputFiles });
      setProgress(100);
    } catch (error) {
      console.error('Generation error:', error);
      dispatch({
        type: 'SET_ERROR',
        payload: error instanceof Error ? error.message : '生成中にエラーが発生しました',
      });
    } finally {
      setIsGenerating(false);
    }
  }, [state.courses, state.startAreas, state.entries, state.constraints, state.globalSettings, state.rankings, dispatch]);

  const canProceed = state.startList.length > 0;

  // 練習会モード／ゼッケンなしのときはプレビューでも該当列を出さない
  const showTime = !state.globalSettings.practiceMode;
  const showNumber = state.globalSettings.generateStartNumbers;

  // Group preview by lane
  const previewByLane = state.startList.reduce((acc, entry) => {
    const key = state.globalSettings.practiceMode
      ? entry.className
      : `${entry.startArea} - ${entry.lane}`;
    if (!acc[key]) acc[key] = [];
    acc[key].push(entry);
    return acc;
  }, {} as Record<string, StartListEntry[]>);

  return (
    <div className="panel">
      <h2>Step 4: スタートリスト生成</h2>
      <p className="lead">生成したら、下のプレビューで内容を確かめてください。</p>

      {/* Generation Summary */}
      <div className="card mt-4 bg-gray-50">
        <h3 className="mb-2">生成設定サマリー</h3>
        <div className="num grid grid-cols-4 gap-4 text-sm">
          <div>
            <span className="text-gray-600">エントリー数:</span>{' '}
            <span className="font-medium">{state.entries.length}名</span>
          </div>
          <div>
            <span className="text-gray-600">コース数:</span>{' '}
            <span className="font-medium">{state.courses.length}</span>
          </div>
          {state.globalSettings.practiceMode ? (
            <>
              <div>
                <span className="text-gray-600">出力モード:</span>{' '}
                <span className="font-medium">練習会（時刻なし・入力順）</span>
              </div>
              <div>
                <span className="text-gray-600">ゼッケン番号:</span>{' '}
                <span className="font-medium">
                  {state.globalSettings.generateStartNumbers ? '生成する' : '生成しない'}
                </span>
              </div>
              {hasSplit && (
                <div>
                  <span className="text-gray-600">乱数シード:</span>{' '}
                  <span className="font-medium">{state.globalSettings.seed}</span>
                </div>
              )}
            </>
          ) : (
            <>
              <div>
                <span className="text-gray-600">レーン数:</span>{' '}
                <span className="font-medium">
                  {state.startAreas.reduce((sum, a) => sum + a.lanes.length, 0)}
                </span>
              </div>
              <div>
                <span className="text-gray-600">乱数シード:</span>{' '}
                <span className="font-medium">{state.globalSettings.seed}</span>
              </div>
            </>
          )}
        </div>
      </div>

      {rankingNotices.map((text) => (
        <div key={text} className="notice-warn num mt-4">{text}</div>
      ))}

      {/* Generate Button */}
      <div className="my-4">
        <button
          onClick={handleGenerate}
          disabled={isGenerating}
          className="btn-primary px-8 py-2"
        >
          {isGenerating ? '生成中...' : 'スタートリストを生成'}
        </button>

        {/* Progress Bar */}
        {isGenerating && (
          <div className="mt-2">
            <div className="h-2 bg-gray-200 rounded overflow-hidden">
              <div
                className="h-full bg-accent-500 transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="num mt-1 text-xs text-gray-600">{progress}%</p>
          </div>
        )}
      </div>

      {/* Conflicts Warning */}
      {conflicts.length > 0 && (
        <div className="notice-warn mb-4">
          <div>
            <div>
              <h4 className="num font-medium">確かめてほしいところが {conflicts.length} 件あります。</h4>
              <div className="mt-1 max-h-32 overflow-y-auto">
                {conflicts.map((conflict, i) => (
                  <p key={i} className="num">
                    ・{conflict.message}
                  </p>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Success Message */}
      {canProceed && (
        <div className="notice-ok num mb-4">
          <div>
            <span>
              {state.startList.length}人のスタートリストを生成しました。
            </span>
          </div>
        </div>
      )}

      {/* Preview */}
      {canProceed && (
        <div className="mb-4">
          <h3 className="mb-1.5">プレビュー</h3>

          {/* Preview Tabs by Lane */}
          <div className="overflow-hidden rounded border border-gray-300">
            {Object.entries(previewByLane).map(([laneKey, entries]) => (
              <details key={laneKey} className="border-b border-gray-300 last:border-b-0">
                <summary className="cursor-pointer bg-gray-50 px-3 py-1.5 text-sm hover:bg-gray-100">
                  <span className="font-medium">{laneKey}</span>
                  <span className="num ml-2 text-gray-600">({entries.length}名)</span>
                </summary>
                <div className="max-h-80 overflow-y-auto border-t border-gray-300">
                  <table className="data-table">
                    <thead>
                      <tr>
                        {showNumber && <th>No.</th>}
                        {showTime && <th>時刻</th>}
                        <th>クラス</th>
                        <th>氏名</th>
                        <th>所属</th>
                        <th>カード</th>
                      </tr>
                    </thead>
                    <tbody>
                      {entries.slice(0, 50).map((entry, i) => (
                        <tr key={i} className="hover:bg-gray-50">
                          {showNumber && <td className="num">{entry.startNumber}</td>}
                          {showTime && <td className="num">{entry.startTime}</td>}
                          <td className="num">{entry.className}</td>
                          <td className="num">{entry.name1}</td>
                          <td className="num">{entry.affiliation || '-'}</td>
                          <td className="num">
                            {entry.isRental ? (
                              <span className="text-gray-600">レンタル</span>
                            ) : (
                              entry.cardNumber || '-'
                            )}
                          </td>
                        </tr>
                      ))}
                      {entries.length > 50 && (
                        <tr>
                          <td colSpan={4 + (showNumber ? 1 : 0) + (showTime ? 1 : 0)} className="num text-center text-xs text-gray-600">
                            他 {entries.length - 50} 件...
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </details>
            ))}
          </div>
        </div>
      )}

      {/* Statistics */}
      {canProceed && (
        <div className="mb-4">
          <h3 className="mb-1.5">クラス別統計</h3>
          <div className="flex flex-wrap gap-1.5 text-sm">
            {Object.entries(
              state.startList.reduce((acc, e) => {
                acc[e.className] = (acc[e.className] || 0) + 1;
                return acc;
              }, {} as Record<string, number>)
            )
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([cls, count]) => (
                <div key={cls} className="num rounded border border-gray-200 px-2 py-0.5">
                  <span className="font-medium">{cls}</span>
                  <span className="ml-1.5 text-gray-600">{count}名</span>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Navigation */}
      <div className="action-bar">
        <button
          onClick={() => goToStep('step3')}
          className="btn-secondary"
        >
          ← 戻る
        </button>
        <button
          onClick={() => goToStep('done')}
          disabled={!canProceed}
          className="btn-primary"
        >
          ダウンロードへ →
        </button>
      </div>
    </div>
  );
}
