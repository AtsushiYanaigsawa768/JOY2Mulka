import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  isElectronAvailable,
  fetchRankingsForClasses,
  readRankingFile,
  extractBaseClass,
  hasRankingsAvailable,
  AVAILABLE_RANKING_GENDERS,
  normalizeName,
  rankingWarnings,
} from '../utils/rankingUtils';
import { TEX_TEMPLATES } from '../utils/outputFormatter';
import { formatDateTime } from '../utils/drawRecord';
import NumberField from './NumberField';
import { Entry, TexTemplate, PersonPositionConstraint, ProximityGroupConstraint } from '../types';

/** 取得のたびに増やす番号。あとから届いた古い取得の結果を見分ける */
let lastFetchId = 0;

export default function Step3Constraints() {
  const { state, dispatch, goToStep, leaveCheck } = useApp();

  // Person position constraint search state
  const [personSearchQuery, setPersonSearchQuery] = useState('');
  const [showPersonSearchResults, setShowPersonSearchResults] = useState(false);
  const [selectedPosition, setSelectedPosition] = useState<'early' | 'late'>('early');
  const [selectedTargetType, setSelectedTargetType] = useState<'person' | 'affiliation'>('person');
  const personSearchRef = useRef<HTMLDivElement>(null);

  // 近め（proximity）グループの編集状態
  const [proximityMemberQuery, setProximityMemberQuery] = useState('');
  const [proximityDraftMembers, setProximityDraftMembers] = useState<string[]>([]);
  const [proximityGapMinutes, setProximityGapMinutes] = useState(3);

  const proximityGroups = state.globalSettings.proximityGroups || [];

  // Close search results when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (personSearchRef.current && !personSearchRef.current.contains(event.target as Node)) {
        setShowPersonSearchResults(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Filter entries based on search query
  const personSearchResults = useMemo(() => {
    if (!personSearchQuery.trim()) return [];
    const query = personSearchQuery.toLowerCase();
    return state.entries.filter((entry) => {
      const name1Match = entry.name1?.toLowerCase().includes(query);
      const name2Match = entry.name2?.toLowerCase().includes(query);
      const affiliationMatch = entry.affiliation?.toLowerCase().includes(query);
      return name1Match || name2Match || affiliationMatch;
    }).slice(0, 10); // Limit to 10 results
  }, [personSearchQuery, state.entries]);

  // 所属の一覧（所属ごとに早め・遅めを指定するため）
  const allAffiliations = useMemo(() => {
    const names = new Set<string>();
    for (const entry of state.entries) {
      const list = entry.affiliations && entry.affiliations.length > 0
        ? entry.affiliations
        : (entry.affiliation && entry.affiliation !== '-' ? [entry.affiliation] : []);
      for (const aff of list) {
        const name = aff.trim();
        if (name) names.add(name);
      }
    }
    return Array.from(names).sort();
  }, [state.entries]);

  // 所属の検索結果
  const affiliationSearchResults = useMemo(() => {
    if (!personSearchQuery.trim()) return [];
    const query = personSearchQuery.toLowerCase();
    return allAffiliations.filter((a) => a.toLowerCase().includes(query)).slice(0, 10);
  }, [personSearchQuery, allAffiliations]);

  // 所属に属する人数
  const countInAffiliation = useCallback((affiliation: string) => {
    const key = affiliation.replace(/\d+$/, '').trim().toLowerCase();
    return state.entries.filter((e) => {
      const list = e.affiliations && e.affiliations.length > 0
        ? e.affiliations
        : (e.affiliation ? [e.affiliation] : []);
      return list.some((a) => a.replace(/\d+$/, '').trim().toLowerCase() === key);
    }).length;
  }, [state.entries]);

  // Add person position constraint
  const addPersonConstraint = useCallback((entry: Entry) => {
    const newConstraint: PersonPositionConstraint = {
      id: `ppc-${Date.now()}`,
      targetType: 'person',
      personName: entry.name1,
      position: selectedPosition,
    };
    dispatch({
      type: 'SET_GLOBAL_SETTINGS',
      payload: {
        personPositionConstraints: [
          ...state.globalSettings.personPositionConstraints,
          newConstraint,
        ],
      },
    });
    setPersonSearchQuery('');
    setShowPersonSearchResults(false);
  }, [selectedPosition, state.globalSettings.personPositionConstraints, dispatch]);

  // 所属まるごとに早め／遅めを設定する
  const addAffiliationConstraint = useCallback((affiliation: string) => {
    const newConstraint: PersonPositionConstraint = {
      id: `ppc-${Date.now()}`,
      targetType: 'affiliation',
      personName: affiliation,
      position: selectedPosition,
    };
    dispatch({
      type: 'SET_GLOBAL_SETTINGS',
      payload: {
        personPositionConstraints: [
          ...state.globalSettings.personPositionConstraints,
          newConstraint,
        ],
      },
    });
    setPersonSearchQuery('');
    setShowPersonSearchResults(false);
  }, [selectedPosition, state.globalSettings.personPositionConstraints, dispatch]);

  // 近めグループを追加
  const addProximityGroup = useCallback(() => {
    if (proximityDraftMembers.length < 2) return;
    const newGroup: ProximityGroupConstraint = {
      id: `pg-${Date.now()}`,
      label: proximityDraftMembers.join('・'),
      members: proximityDraftMembers,
      minGapMinutes: proximityGapMinutes,
    };
    dispatch({
      type: 'SET_GLOBAL_SETTINGS',
      payload: { proximityGroups: [...proximityGroups, newGroup] },
    });
    setProximityDraftMembers([]);
    setProximityMemberQuery('');
  }, [proximityDraftMembers, proximityGapMinutes, proximityGroups, dispatch]);

  const removeProximityGroup = useCallback((groupId: string) => {
    dispatch({
      type: 'SET_GLOBAL_SETTINGS',
      payload: { proximityGroups: proximityGroups.filter((g) => g.id !== groupId) },
    });
  }, [proximityGroups, dispatch]);

  // 選んだだけのメンバーは近めにならないので、画面を離れる前に聞く
  useEffect(() => {
    if (proximityDraftMembers.length > 0) {
      leaveCheck.current = () =>
        confirm(
          `近めに選んだ ${proximityDraftMembers.join('、')} は、まだ【このグループを追加】を押していないので、近めになりません。\n\n追加しないで、この画面を離れますか？`
        );
    }
    return () => {
      leaveCheck.current = null;
    };
  }, [proximityDraftMembers, leaveCheck]);

  // 近めグループの候補（入力中の検索）
  const proximityCandidates = useMemo(() => {
    if (!proximityMemberQuery.trim()) return [];
    const query = proximityMemberQuery.toLowerCase();
    return state.entries.filter((entry) => {
      if (proximityDraftMembers.includes(entry.name1)) return false;
      return (
        entry.name1?.toLowerCase().includes(query) ||
        entry.name2?.toLowerCase().includes(query) ||
        entry.affiliation?.toLowerCase().includes(query)
      );
    }).slice(0, 8);
  }, [proximityMemberQuery, proximityDraftMembers, state.entries]);

  // Remove person position constraint
  const removePersonConstraint = useCallback((constraintId: string) => {
    dispatch({
      type: 'SET_GLOBAL_SETTINGS',
      payload: {
        personPositionConstraints: state.globalSettings.personPositionConstraints.filter(
          (c) => c.id !== constraintId
        ),
      },
    });
  }, [state.globalSettings.personPositionConstraints, dispatch]);

  // 練習会モードでは並び替え・レーンに関する制約は意味を持たないので隠す
  const practiceMode = state.globalSettings.practiceMode;

  const updateConstraints = (updates: Partial<typeof state.constraints>) => {
    dispatch({
      type: 'SET_CONSTRAINTS',
      payload: { ...state.constraints, ...updates },
    });
  };

  const splitClassCount = state.classes.filter((c) => c.shouldSplit).length;

  // Get classes that need rankings and their base classes
  const classesNeedingRankings = useMemo(() => {
    const classes = state.classes.filter(
      (c) => c.shouldSplit && state.constraints.useRankingForSplit[c.name]
    );
    return classes;
  }, [state.classes, state.constraints.useRankingForSplit]);
  const rankingEnabledCount = classesNeedingRankings.length;

  const baseClassesForFetch = useMemo(() => {
    const baseClasses = new Set<string>();
    for (const cls of classesNeedingRankings) {
      const baseClass = extractBaseClass(cls.name);
      if (hasRankingsAvailable(baseClass)) {
        baseClasses.add(baseClass);
      }
    }
    return [...baseClasses];
  }, [classesNeedingRankings]);

  // Count matched rankings
  const rankingStats = useMemo(() => {
    let totalMatched = 0;
    let totalEntries = 0;

    for (const cls of classesNeedingRankings) {
      const baseClass = extractBaseClass(cls.name);
      const rankings = state.rankings.get(baseClass);
      if (!rankings) continue;

      const classEntries = state.entries.filter((e) => e.className === cls.name);
      totalEntries += classEntries.length;

      for (const entry of classEntries) {
        const name1Norm = normalizeName(entry.name1);
        const name2Norm = normalizeName(entry.name2);
        if ((name1Norm && rankings.has(name1Norm)) || (name2Norm && rankings.has(name2Norm))) {
          totalMatched++;
        }
      }
    }

    return { totalMatched, totalEntries };
  }, [classesNeedingRankings, state.rankings, state.entries]);

  const rankingNotices = rankingWarnings(state.classes, state.entries, state.constraints, state.rankings);

  // Fetch rankings from JOA
  const handleFetchRankings = useCallback(async () => {
    if (!isElectronAvailable()) {
      dispatch({
        type: 'SET_ERROR',
        payload: 'ランキングの取得は、デスクトップアプリ版でのみ使えます',
      });
      return;
    }

    if (baseClassesForFetch.length === 0) {
      dispatch({
        type: 'SET_ERROR',
        payload: '取得するランキングクラスがありません',
      });
      return;
    }

    const fetchId = ++lastFetchId;
    dispatch({ type: 'START_RANKING_FETCH', payload: fetchId });

    try {
      // Pass race type to fetch the correct rankings (forest or sprint)
      const rankings = await fetchRankingsForClasses(
        baseClassesForFetch,
        1000,
        state.constraints.raceType
      );
      dispatch({ type: 'SET_RANKINGS', payload: { fetchId, rankings, fetchedAt: `${formatDateTime(new Date())} に取得` } });
    } catch (err) {
      console.error('Error fetching rankings:', err);
      dispatch({
        type: 'FAIL_RANKING_FETCH',
        payload: { fetchId, reason: err instanceof Error ? err.message : String(err) },
      });
    }
  }, [baseClassesForFetch, state.constraints.raceType, dispatch]);

  // 順位と氏名の表を、M（または W）で始まるクラスのランキングとして使う
  const handleRankingFile = useCallback(async (gender: string, file: File) => {
    dispatch({ type: 'SET_ERROR', payload: null });
    try {
      const list = await readRankingFile(file);
      const rankings = new Map(state.rankings);
      for (const base of baseClassesForFetch) {
        if (base.toUpperCase().startsWith(gender)) rankings.set(base, list);
      }
      const how = `${gender} は ${formatDateTime(new Date())} にファイルから読み込み`;
      const fetchId = ++lastFetchId;
      dispatch({ type: 'START_RANKING_FETCH', payload: fetchId });
      dispatch({
        type: 'SET_RANKINGS',
        payload: { fetchId, rankings, fetchedAt: state.rankings.size > 0 ? `${state.rankingFetchedAt}、${how}` : how },
      });
    } catch (err) {
      dispatch({
        type: 'SET_ERROR',
        payload: `ランキングのファイルを読み込めませんでした。${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }, [baseClassesForFetch, state.rankings, state.rankingFetchedAt, dispatch]);

  const entriesMissingJoaNumber = useMemo(() => {
    return state.entries.filter((e) => !e.joaNumber || e.joaNumber.trim() === '');
  }, [state.entries]);

  const isElectron = isElectronAvailable();

  return (
    <div className="panel">
      <h2>Step 3: 制約設定</h2>
      <p className="lead">
        {practiceMode ? 'クラスの分け方と出力の体裁を決めます。' : '出走順の決め方と、出力の体裁を決めます。'}
      </p>

      <div className="mt-4 space-y-4">
        {/* Global Constraints */}
        {!practiceMode && (
        <div className="card">
          <h3 className="mb-2">全体設定</h3>
          <div className="space-y-3">
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={state.constraints.avoidSameClubConsecutive}
                onChange={(e) =>
                  updateConstraints({ avoidSameClubConsecutive: e.target.checked })
                }
              />
              <div>
                <span className="text-sm font-medium">同一クラブ連続回避</span>
                <p className="hint">
                  同じ所属の人が続かない並びを、早め・遅め・近めの指定も合わせて探します。見つからなければ、続く箇所がいちばん少ない並びを使い、Step 4 で知らせます。
                </p>
              </div>
            </label>

            <label className="flex items-center gap-2 pl-6">
              <span className="text-sm">シャッフル最大試行回数</span>
              <NumberField
                value={state.constraints.maxShuffleAttempts}
                onChange={(maxShuffleAttempts) => updateConstraints({ maxShuffleAttempts })}
                min={1}
                max={10000}
                className="field field-sm num w-24"
              />
              <span className="hint">増やすと見つかりやすくなりますが、生成に時間がかかります。</span>
            </label>
          </div>
        </div>
        )}

        {/* Ranking-based Split */}
        {splitClassCount > 0 && (
          <div className="card">
            <h3>ランキング順分割</h3>
            <p className="hint mb-3 mt-1">
              チェックしたクラスは、JOAランキングの上位から順に 1 組、2 組…と振り分けます。
              ランキングにない人とチェックしないクラスは、人数がそろうように無作為に分けます。
            </p>

            {!isElectron && (
              <div className="notice-warn mb-3">
                サイトからの取得は、デスクトップアプリ版でのみ使えます。ここでは、使うクラスにチェックを付けたあと、順位と氏名の表をファイルから読み込みます。
              </div>
            )}

            {practiceMode && (
              <label className="mb-3 flex items-center gap-2 text-sm">
                乱数シード
                <NumberField
                  value={state.globalSettings.seed}
                  onChange={(seed) => dispatch({ type: 'SET_GLOBAL_SETTINGS', payload: { seed } })}
                  className="field field-sm num w-24"
                />
                <span className="hint">無作為に分けるときの数字です。同じデータ・同じシードなら、同じ分け方になります。</span>
              </label>
            )}

            <div className="mb-3 flex gap-2">
              <button
                onClick={() => {
                  const allEnabled: Record<string, boolean> = {};
                  state.classes
                    .filter((c) => c.shouldSplit && hasRankingsAvailable(extractBaseClass(c.name)))
                    .forEach((c) => {
                      allEnabled[c.name] = true;
                    });
                  updateConstraints({ useRankingForSplit: allEnabled });
                }}
                className="btn-secondary btn-sm"
              >
                すべて有効
              </button>
              <button
                onClick={() => updateConstraints({ useRankingForSplit: {} })}
                className="btn-secondary btn-sm"
              >
                すべて無効
              </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
              {state.classes
                .filter((c) => c.shouldSplit)
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((cls) => {
                  const baseClass = extractBaseClass(cls.name);
                  const hasRanking = hasRankingsAvailable(baseClass);
                  return (
                    <label
                      key={cls.name}
                      className={`flex items-center gap-2 rounded border border-gray-200 px-2 py-1.5 ${
                        hasRanking ? 'hover:bg-gray-50' : 'bg-gray-100 text-gray-600'
                      }`}
                      title={hasRanking ? '' : 'JOAランキングがあるのは M・W で始まるクラスだけです'}
                    >
                      <input
                        type="checkbox"
                        checked={state.constraints.useRankingForSplit[cls.name] || false}
                        onChange={(e) =>
                          updateConstraints({
                            useRankingForSplit: {
                              ...state.constraints.useRankingForSplit,
                              [cls.name]: e.target.checked,
                            },
                          })
                        }
                        disabled={!hasRanking}
                       
                      />
                      <span className="text-sm">{cls.name}</span>
                      <span className="num text-xs text-gray-600">({cls.count}名)</span>
                    </label>
                  );
                })}
            </div>

            {splitClassCount > 0 && (
              <p className="hint num mt-2">
                {rankingEnabledCount} / {splitClassCount} クラスでランキングを使います
              </p>
            )}

            {/* Ranking Fetch Section */}
            {rankingEnabledCount > 0 && (
              <div className="mt-4 pt-4 border-t border-gray-200">
                {/* Race Type Selection */}
                <div className="mb-4">
                  <h4 className="mb-1.5 text-sm font-medium">大会種別</h4>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="raceType"
                        value="forest"
                        checked={state.constraints.raceType === 'forest'}
                        onChange={() => updateConstraints({ raceType: 'forest' })}
                       
                      />
                      <span className="text-sm">フォレスト（ロング/ミドル）</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="raceType"
                        value="sprint"
                        checked={state.constraints.raceType === 'sprint'}
                        onChange={() => updateConstraints({ raceType: 'sprint' })}
                       
                      />
                      <span className="text-sm">スプリント</span>
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h4 className="text-sm font-medium">JOAランキング取得</h4>
                    <p className="hint">
                      対象: {baseClassesForFetch.join(', ') || 'なし'}{' '}
                      ({state.constraints.raceType === 'forest' ? 'フォレスト' : 'スプリント'}ランキング)
                    </p>
                  </div>
                  <button
                    onClick={handleFetchRankings}
                    disabled={
                      !isElectron ||
                      state.rankingFetchStatus === 'loading' ||
                      baseClassesForFetch.length === 0
                    }
                    className="btn-primary"
                  >
                    {state.rankingFetchStatus === 'loading'
                      ? '取得中...'
                      : 'ランキングを取得'}
                  </button>
                </div>

                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className="text-sm">取得できないときは、「順位」と「氏名」の列がある表（.csv / .xlsx）を使えます。</span>
                  {AVAILABLE_RANKING_GENDERS.filter((g) =>
                    baseClassesForFetch.some((base) => base.toUpperCase().startsWith(g))
                  ).map((g) => (
                    <label key={g} className="btn-secondary btn-sm cursor-pointer focus-within:outline focus-within:outline-2">
                      {g} のファイルを選択
                      <input
                        type="file"
                        accept=".csv,.xlsx,.xls"
                        className="sr-only"
                        disabled={state.rankingFetchStatus === 'loading'}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleRankingFile(g, file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  ))}
                </div>

                {/* Ranking Status */}
                {state.rankingFetchStatus === 'success' && state.rankings.size > 0 && (
                  <div className="notice-ok num">
                    <span className="font-medium">ランキングを読み込みました。</span>{' '}
                    {rankingStats.totalMatched} / {rankingStats.totalEntries} 名がランキングと一致しました
                    {rankingStats.totalMatched < rankingStats.totalEntries && (
                      <span className="ml-2">
                        ({rankingStats.totalEntries - rankingStats.totalMatched}名は一致なし)
                      </span>
                    )}
                  </div>
                )}

                {state.rankingFetchStatus === 'error' && (
                  <div className="notice-error">
                    ランキングを取得できませんでした。インターネットの接続を確かめて、もう一度【ランキングを取得】を押してください（{state.rankingFetchError}）。続けて失敗するときは、上のボタンで表のファイルを読み込みます。
                  </div>
                )}

                {state.rankingFetchStatus !== 'loading' && rankingNotices.map((text) => (
                  <div key={text} className="notice-warn num mt-2">{text}</div>
                ))}

                {/* Available Genders Info */}
                <p className="hint mt-2">
                  ランキングがあるのは {AVAILABLE_RANKING_GENDERS.join('・')} で始まるクラスだけです。
                </p>
              </div>
            )}
          </div>
        )}

        {/* Affiliation Split Per Lane */}
        {!practiceMode && (
        <div className="card">
          <h3>レーン別所属分散設定</h3>
          <p className="hint mb-3 mt-1">
            チェックを外したレーンでは、同一クラブの連続を避けません。Step 2 の「所属分散」と同じ設定です。
          </p>

          <div className="space-y-3">
            {state.startAreas.map((area) => (
              <div key={area.id}>
                <h4 className="mb-1 text-xs font-medium text-gray-700">{area.name}</h4>
                <div className="divide-y divide-gray-200 rounded border border-gray-200">
                  {area.lanes.map((lane) => {
                    const courseNames = lane.courseIds
                      .map((id) => state.courses.find((c) => c.id === id)?.name)
                      .filter(Boolean)
                      .join(', ');

                    return (
                      <label
                        key={lane.id}
                        className="flex items-center gap-2 px-2.5 py-1.5 text-sm hover:bg-gray-50"
                      >
                        <input
                          type="checkbox"
                          checked={lane.affiliationSplit}
                          onChange={(e) => {
                            const updatedAreas = state.startAreas.map((a) =>
                              a.id === area.id
                                ? {
                                    ...a,
                                    lanes: a.lanes.map((l) =>
                                      l.id === lane.id
                                        ? { ...l, affiliationSplit: e.target.checked }
                                        : l
                                    ),
                                  }
                                : a
                            );
                            dispatch({ type: 'SET_START_AREAS', payload: updatedAreas });
                          }}
                         
                        />
                        <span className="shrink-0 font-medium">{lane.name}</span>
                        {courseNames && (
                          <span className="text-xs text-gray-600">{courseNames}</span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
        )}

        {/* JOA Number Section */}
        <div className="card">
          <h3>JOA競技者番号</h3>
          <p className="mb-2 mt-1 text-sm">
            <span>JOA番号未設定: </span>
            <span className={entriesMissingJoaNumber.length > 0 ? 'num font-medium text-amber-800' : 'num'}>
              {entriesMissingJoaNumber.length} / {state.entries.length} 名
            </span>
          </p>
          <p className="hint">
            登録者名簿のサイトが変わったため、番号の自動取得はいまは使えません。番号は、エントリーリストに書いてから読み込んでください。
          </p>
        </div>

        {/* Person Position Constraints */}
        {!practiceMode && (
        <div className="card">
          <h3>早め・遅めの指定</h3>
          <p className="hint mb-3 mt-1">
            早めはクラスの先頭20%、遅めは最後の20%に置きます。所属を指定すると、その所属の全員が対象です。
            対象者が多いクラスでは、1 人おきに置けるところまで範囲を広げます。
          </p>

          {/* Add new constraint */}
          <div className="mb-3 last:mb-0">
            <div className="flex gap-2 items-start">
              {/* Target type selector */}
              <div className="flex-shrink-0">
                <select
                  aria-label="指定する対象"
                  value={selectedTargetType}
                  onChange={(e) => {
                    setSelectedTargetType(e.target.value as 'person' | 'affiliation');
                    setPersonSearchQuery('');
                  }}
                  className="field"
                >
                  <option value="person">個人</option>
                  <option value="affiliation">所属ごと</option>
                </select>
              </div>

              {/* Position selector */}
              <div className="flex-shrink-0">
                <select
                  aria-label="早め・遅め"
                  value={selectedPosition}
                  onChange={(e) => setSelectedPosition(e.target.value as 'early' | 'late')}
                  className="field"
                >
                  <option value="early">早め</option>
                  <option value="late">遅め</option>
                </select>
              </div>

              {/* Search input with dropdown */}
              <div className="flex-1 relative" ref={personSearchRef}>
                <input
                  type="text"
                  value={personSearchQuery}
                  onChange={(e) => {
                    setPersonSearchQuery(e.target.value);
                    setShowPersonSearchResults(true);
                  }}
                  onFocus={() => setShowPersonSearchResults(true)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    if (selectedTargetType === 'affiliation') {
                      if (affiliationSearchResults.length === 0) return;
                      e.preventDefault();
                      const first = affiliationSearchResults.find(
                        (aff) => !state.globalSettings.personPositionConstraints.some(
                          (c) => c.targetType === 'affiliation' && c.personName === aff
                        )
                      );
                      if (first) addAffiliationConstraint(first);
                      return;
                    }
                    if (personSearchResults.length > 0) {
                      e.preventDefault();
                      // Find first non-added entry
                      const firstAvailable = personSearchResults.find(
                        (entry) => !state.globalSettings.personPositionConstraints.some(
                          (c) => c.personName === entry.name1
                        )
                      );
                      if (firstAvailable) {
                        addPersonConstraint(firstAvailable);
                      }
                    }
                  }}
                  aria-label="対象者の検索"
                  placeholder={selectedTargetType === 'affiliation' ? '所属名で検索...' : '名前または所属で検索...'}
                  className="field w-full"
                />

                {/* 所属の検索結果 */}
                {selectedTargetType === 'affiliation' && showPersonSearchResults && affiliationSearchResults.length > 0 && (
                  <div className="absolute z-30 mt-1 w-full rounded border border-gray-300 bg-white shadow-lg max-h-64 overflow-y-auto">
                    {affiliationSearchResults.map((aff) => {
                      const isAlreadyAdded = state.globalSettings.personPositionConstraints.some(
                        (c) => c.targetType === 'affiliation' && c.personName === aff
                      );
                      return (
                        <button
                          key={aff}
                          onClick={() => !isAlreadyAdded && addAffiliationConstraint(aff)}
                          disabled={isAlreadyAdded}
                          className={`w-full text-left px-3 py-1.5 text-sm border-b border-gray-200 last:border-b-0
                            ${isAlreadyAdded
                              ? 'bg-gray-100 text-gray-600 cursor-not-allowed'
                              : 'hover:bg-accent-50 cursor-pointer'
                            }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-medium">{aff}</span>
                            <span className="num text-xs text-gray-600">{countInAffiliation(aff)}名</span>
                          </div>
                          {isAlreadyAdded && (
                            <span className="text-xs">追加済み</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Search results dropdown */}
                {selectedTargetType === 'person' && showPersonSearchResults && personSearchResults.length > 0 && (
                  <div className="absolute z-30 mt-1 w-full rounded border border-gray-300 bg-white shadow-lg max-h-64 overflow-y-auto">
                    {personSearchResults.map((entry) => {
                      // Check if already added
                      const isAlreadyAdded = state.globalSettings.personPositionConstraints.some(
                        (c) => c.personName === entry.name1
                      );
                      return (
                        <button
                          key={entry.id}
                          onClick={() => !isAlreadyAdded && addPersonConstraint(entry)}
                          disabled={isAlreadyAdded}
                          className={`w-full text-left px-3 py-1.5 text-sm border-b border-gray-200 last:border-b-0
                            ${isAlreadyAdded
                              ? 'bg-gray-100 text-gray-600 cursor-not-allowed'
                              : 'hover:bg-accent-50 cursor-pointer'
                            }`}
                        >
                          <div className="flex items-center justify-between">
                            <div>
                              <span className="font-medium">{entry.name1}</span>
                              {entry.name2 && (
                                <span className="ml-2 text-gray-600">({entry.name2})</span>
                              )}
                            </div>
                            <div className="text-xs text-gray-600">
                              {entry.className} / {entry.affiliation || '-'}
                            </div>
                          </div>
                          {isAlreadyAdded && (
                            <span className="text-xs">追加済み</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* No results message */}
                {showPersonSearchResults && personSearchQuery.trim() &&
                  (selectedTargetType === 'affiliation'
                    ? affiliationSearchResults.length === 0
                    : personSearchResults.length === 0) && (
                  <div className="absolute z-30 mt-1 w-full rounded border border-gray-300 bg-white shadow-lg p-3 text-sm text-gray-500">
                    {selectedTargetType === 'affiliation' ? '該当する所属が見つかりません' : '該当する人物が見つかりません'}
                  </div>
                )}
              </div>
            </div>
            <p className="hint mt-1">Enter で先頭の候補を追加します。</p>
          </div>

          {/* Current constraints list */}
          {state.globalSettings.personPositionConstraints.length > 0 ? (
            <div className="space-y-2">
              <h4 className="text-xs font-medium text-gray-700">設定した指定</h4>
              <div className="divide-y divide-gray-200 rounded border border-gray-200">
                {state.globalSettings.personPositionConstraints.map((constraint) => {
                  // 同じ氏名の人が何人もいれば、全員が対象になる
                  const matched = state.entries.filter((e) => e.name1 === constraint.personName);
                  const entry = matched[0];
                  return (
                    <div
                      key={constraint.id}
                      className="flex items-center justify-between px-2.5 py-1 text-sm"
                    >
                      <div className="flex items-center gap-2">
                        <span className="badge">
                          {constraint.position === 'early' ? '早め' : '遅め'}
                        </span>
                        <span className="badge">
                          {constraint.targetType === 'affiliation' ? '所属' : '個人'}
                        </span>
                        <span className="font-medium">{constraint.personName}</span>
                        {constraint.targetType === 'affiliation' ? (
                          <span className="num text-xs text-gray-600">
                            （{countInAffiliation(constraint.personName)}名）
                          </span>
                        ) : entry && (
                          <span className="num text-xs text-gray-600">
                            {matched.length > 1
                              ? `（同じ氏名の ${matched.length} 人が対象です: ${matched.map((e) => e.className).join('、')}）`
                              : `(${entry.className} / ${entry.affiliation || '-'})`}
                          </span>
                        )}
                      </div>
                      <button
                        onClick={() => removePersonConstraint(constraint.id)}
                        className="btn-remove"
                        aria-label={`${constraint.personName}の指定を削除`}
                      >
                        ✕
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
        )}

        {/* 近め（proximity）グループ */}
        {!practiceMode && (
        <div className="card">
          <h3>近め（まとめて出走させる）</h3>
          <p className="hint mb-3 mt-1">
            同じクラスのメンバーを、最小間隔を空けて近くに並べます。別のクラスの人どうしはまとまりません。
            メンバーに早め・遅めの指定があれば、グループごとそちらに寄せます。
            クラスの人数が少なくて収まらないときは、間隔を詰めます。
          </p>

          {/* メンバーを選ぶ */}
          <div className="mb-3 last:mb-0">
            <div className="flex gap-2 items-center mb-2">
              <label className="flex items-center gap-2 text-sm">
                最小間隔
                <NumberField
                  min={1}
                  max={60}
                  value={proximityGapMinutes}
                  onChange={setProximityGapMinutes}
                  className="field field-sm num w-16"
                />
                分
              </label>
              <span className="hint">スタート間隔より短くしても、間に少なくとも 1 人は入れます。</span>
            </div>

            <input
              type="text"
              value={proximityMemberQuery}
              onChange={(e) => setProximityMemberQuery(e.target.value)}
              aria-label="メンバーの検索"
              placeholder="メンバーを名前または所属で検索して追加..."
              className="field w-full"
            />

            {proximityCandidates.length > 0 && (
              <div className="mt-1 max-h-48 divide-y divide-gray-200 overflow-y-auto rounded border border-gray-300">
                {proximityCandidates.map((entry) => (
                  <button
                    key={entry.id}
                    onClick={() => {
                      setProximityDraftMembers([...proximityDraftMembers, entry.name1]);
                      setProximityMemberQuery('');
                    }}
                    className="w-full px-3 py-1.5 text-left text-sm hover:bg-accent-50"
                  >
                    <span className="font-medium">{entry.name1}</span>
                    {entry.name2 && <span className="ml-2 text-gray-600">({entry.name2})</span>}
                    <span className="ml-2 text-xs text-gray-600">
                      {entry.className} / {entry.affiliation || '-'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 追加予定のメンバー */}
          {proximityDraftMembers.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 mb-3">
              {proximityDraftMembers.map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center gap-1 rounded border border-gray-300 bg-gray-50 pl-2 text-sm"
                >
                  {name}
                  <button
                    onClick={() =>
                      setProximityDraftMembers(proximityDraftMembers.filter((m) => m !== name))
                    }
                    className="btn-remove"
                    aria-label={`${name}を外す`}
                  >
                    ✕
                  </button>
                </span>
              ))}
              <button
                onClick={addProximityGroup}
                disabled={proximityDraftMembers.length < 2}
                className="btn-primary btn-sm"
              >
                このグループを追加
              </button>
            </div>
          )}

          {/* 設定済みグループ */}
          {proximityGroups.length > 0 ? (
            <div className="space-y-1">
              <h4 className="text-xs font-medium text-gray-700">設定済みの近めグループ</h4>
              {proximityGroups.map((group) => (
                <div
                  key={group.id}
                  className="flex items-center justify-between rounded border border-gray-200 px-2.5 py-1"
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="badge num">
                      最低 {group.minGapMinutes} 分あける
                    </span>
                    <span className="text-sm font-medium">{group.members.join('・')}</span>
                    <span className="num text-xs text-gray-600">（{group.members.length}名）</span>
                  </div>
                  <button
                    onClick={() => removeProximityGroup(group.id)}
                    className="btn-remove"
                    aria-label={`${group.label}のグループを削除`}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>
        )}

        {/* TeX Template Selection */}
        <div className="card">
          <h3>LaTeXテンプレート選択</h3>
          <p className="hint mb-3 mt-1">.tex と .docx の体裁です。</p>

          <div className="grid grid-cols-2 gap-2">
            {TEX_TEMPLATES.map((template) => {
              const selected = state.globalSettings.texTemplate === template.id;
              return (
                <label
                  key={template.id}
                  className={`flex cursor-pointer items-start gap-2.5 rounded border px-3 py-2 ${
                    selected ? 'border-accent-600 bg-accent-50' : 'border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="texTemplate"
                    className="mt-0.5"
                    checked={selected}
                    onChange={() =>
                      dispatch({
                        type: 'SET_GLOBAL_SETTINGS',
                        payload: { texTemplate: template.id as TexTemplate },
                      })
                    }
                  />
                  <span>
                    <span className="block text-sm font-medium">{template.name}</span>
                    <span className="block text-sm text-gray-700">{template.description}</span>
                    <span className="hint block">{template.preview}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Summary */}
        <div className="card bg-gray-50">
          <h3 className="mb-2">設定サマリー</h3>
          <dl className="num grid grid-cols-3 gap-x-6 gap-y-1.5 text-sm [&_dd]:font-medium [&_dt]:text-xs [&_dt]:text-gray-600">
            {practiceMode ? (
              <>
                <div>
                  <dt>出力モード</dt>
                  <dd>練習会（時刻なし・入力順）</dd>
                </div>
                <div>
                  <dt>ゼッケン番号</dt>
                  <dd>{state.globalSettings.generateStartNumbers ? '生成する' : '生成しない'}</dd>
                </div>
              </>
            ) : (
              <>
                <div>
                  <dt>同一クラブ連続回避</dt>
                  <dd>{state.constraints.avoidSameClubConsecutive ? '有効' : '無効'}</dd>
                </div>
                <div>
                  <dt>所属分散レーン</dt>
                  <dd>
                    {state.startAreas.reduce(
                      (sum, a) => sum + a.lanes.filter((l) => l.affiliationSplit).length,
                      0
                    )}
                    /{state.startAreas.reduce((sum, a) => sum + a.lanes.length, 0)} レーン
                  </dd>
                </div>
                <div>
                  <dt>早め・遅めの指定</dt>
                  <dd>
                    早め{state.globalSettings.personPositionConstraints.filter((c) => c.position === 'early').length}件、
                    遅め{state.globalSettings.personPositionConstraints.filter((c) => c.position === 'late').length}件
                  </dd>
                </div>
                <div>
                  <dt>近めグループ</dt>
                  <dd>{proximityGroups.length}件</dd>
                </div>
              </>
            )}
            {splitClassCount > 0 && (
              <div>
                <dt>ランキング順分割</dt>
                <dd>
                  {rankingEnabledCount}/{splitClassCount} クラス
                  {state.rankings.size > 0 &&
                    `（${rankingStats.totalMatched}/${rankingStats.totalEntries}名が一致）`}
                </dd>
              </div>
            )}
            <div>
              <dt>JOA番号</dt>
              <dd>
                {state.entries.length - entriesMissingJoaNumber.length}/{state.entries.length}名
              </dd>
            </div>
            <div>
              <dt>TeXテンプレート</dt>
              <dd>
                {TEX_TEMPLATES.find((t) => t.id === state.globalSettings.texTemplate)?.name || '標準'}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Navigation */}
      <div className="action-bar">
        <button
          onClick={() => goToStep(state.globalSettings.practiceMode ? 'step1' : 'step2')}
          className="btn-secondary"
        >
          ← 戻る
        </button>
        <div className="flex items-center gap-3">
          {state.rankingFetchStatus === 'loading' && (
            <>
              <span className="text-sm text-gray-700">ランキングを取得しています。終わるまでお待ちください。</span>
              <button onClick={() => dispatch({ type: 'CANCEL_RANKING_FETCH' })} className="btn-secondary">
                取得をやめる
              </button>
            </>
          )}
          <button
            onClick={() => goToStep('step4')}
            disabled={state.rankingFetchStatus === 'loading'}
            className="btn-primary"
          >
            次へ →
          </button>
        </div>
      </div>
    </div>
  );
}
