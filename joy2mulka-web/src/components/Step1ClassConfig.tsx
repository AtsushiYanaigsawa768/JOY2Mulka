import { useApp } from '../context/AppContext';
import { ClassInfo } from '../types';

export default function Step1ClassConfig() {
  const { state, dispatch, goToStep } = useApp();

  const handleToggleSplit = (className: string) => {
    const updatedClasses = state.classes.map((cls) =>
      cls.name === className ? { ...cls, shouldSplit: !cls.shouldSplit } : cls
    );
    dispatch({ type: 'SET_CLASSES', payload: updatedClasses });
  };

  const handleSplitCountChange = (className: string, count: number) => {
    const updatedClasses = state.classes.map((cls) =>
      cls.name === className ? { ...cls, splitCount: count } : cls
    );
    dispatch({ type: 'SET_CLASSES', payload: updatedClasses });
  };

  // Generate courses from classes (including splits)
  const generateCourses = () => {
    const courses: { id: string; name: string; originalClass: string; splitNumber?: number; entries: typeof state.entries; assigned: boolean }[] = [];

    for (const cls of state.classes) {
      const classEntries = state.entries.filter((e) => e.className === cls.name);

      if (cls.shouldSplit && cls.splitCount > 1) {
        // Split the class
        for (let i = 1; i <= cls.splitCount; i++) {
          courses.push({
            id: `split:${i}:${cls.name}`,
            name: `${cls.name}${i}`,
            originalClass: cls.name,
            splitNumber: i,
            entries: [], // Will be populated during generation
            assigned: false,
          });
        }
      } else {
        // No split
        courses.push({
          id: `class:${cls.name}`,
          name: cls.name,
          originalClass: cls.name,
          entries: classEntries,
          assigned: false,
        });
      }
    }

    dispatch({ type: 'SET_COURSES', payload: courses });
  };

  const handleNext = () => {
    generateCourses();
    // SET_COURSES はまだ state に反映されていないため goToStep のガードを通らない。
    // 練習会モードでは Step 2（スタート設定）を飛ばす。
    dispatch({
      type: 'SET_STEP',
      payload: state.globalSettings.practiceMode ? 'step3' : 'step2',
    });
  };

  // Sort classes by name
  const sortedClasses = [...state.classes].sort((a, b) => a.name.localeCompare(b.name));

  // Calculate total participants after splits
  const totalParticipants = state.entries.length;
  const classNames = new Set(state.classes.map((c) => c.name));
  // 分けたあとの名前が別のクラスと同じだと、2 つのクラスが 1 つにまとまってしまう
  const nameClashes = state.classes
    .filter((c) => c.shouldSplit)
    .flatMap((c) =>
      Array.from({ length: c.splitCount }, (_, i) => `${c.name}${i + 1}`)
        .filter((name) => classNames.has(name))
        .map((name) => ({ from: c.name, name }))
    );
  const totalCourses = state.classes.reduce((sum, cls) => {
    return sum + (cls.shouldSplit ? cls.splitCount : 1);
  }, 0);

  return (
    <div className="panel">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2>Step 1: クラス設定</h2>
          <p className="lead">
            人数の多いクラスを分割します。ランキング順で分けるか無作為に分けるかは Step 3 で選びます。
          </p>
        </div>
        <p className="num shrink-0 text-sm text-gray-700">
          合計: {totalParticipants}名 / {state.classes.length}クラス → 分割後: {totalCourses}コース
        </p>
      </div>

      {/* Bulk Actions */}
      <div className="mb-2 mt-4 flex gap-2">
        <button
          onClick={() => {
            const updated = state.classes.map((cls) => ({
              ...cls,
              shouldSplit: cls.count >= 120,
              splitCount: cls.count >= 240 ? 3 : 2,
            }));
            dispatch({ type: 'SET_CLASSES', payload: updated });
          }}
          className="btn-secondary btn-sm"
        >
          自動設定（120名以上を分割）
        </button>
        <button
          onClick={() => {
            const updated = state.classes.map((cls) => ({
              ...cls,
              shouldSplit: false,
              splitCount: 2,
            }));
            dispatch({ type: 'SET_CLASSES', payload: updated });
          }}
          className="btn-secondary btn-sm"
        >
          すべてリセット
        </button>
      </div>

      {/* Class Table */}
      <div className="overflow-x-auto rounded border border-gray-300">
        <table className="data-table">
          <thead>
            <tr>
              <th>クラス名</th>
              <th className="!text-right">人数</th>
              <th className="!text-center">分割</th>
              <th>分割数</th>
              <th className="w-1/2">結果</th>
            </tr>
          </thead>
          <tbody>
            {sortedClasses.map((cls) => (
              <ClassRow
                key={cls.name}
                classInfo={cls}
                onToggleSplit={() => handleToggleSplit(cls.name)}
                onSplitCountChange={(count) => handleSplitCountChange(cls.name, count)}
              />
            ))}
          </tbody>
        </table>
      </div>

      {nameClashes.map(({ from, name }) => (
        <div key={name} className="notice-error mt-4">
          {from} を分けたあとの名前「{name}」は、もとからあるクラスと同じです。{from} の分割をやめるか、エントリーリストのクラス名を変えて、最初から読み込んでください。
        </div>
      ))}

      {/* Navigation */}
      <div className="action-bar">
        <button onClick={() => goToStep('step0')} className="btn-secondary">
          ← 戻る
        </button>
        <button onClick={handleNext} disabled={nameClashes.length > 0} className="btn-primary">
          次へ →
        </button>
      </div>
    </div>
  );
}

interface ClassRowProps {
  classInfo: ClassInfo;
  onToggleSplit: () => void;
  onSplitCountChange: (count: number) => void;
}

function ClassRow({ classInfo, onToggleSplit, onSplitCountChange }: ClassRowProps) {
  const { name, count, shouldSplit, splitCount } = classInfo;

  // Generate preview of split names
  const splitPreview = shouldSplit
    ? Array.from({ length: splitCount }, (_, i) => `${name}${i + 1}`).join(', ')
    : name;

  // Calculate per-split counts
  const perSplitCount = shouldSplit
    ? Math.ceil(count / splitCount)
    : count;

  return (
    <tr className={shouldSplit ? 'bg-accent-50' : 'hover:bg-gray-50'}>
      <td className="font-medium">{name}</td>
      <td className="num text-right">{count}名</td>
      <td className="text-center">
        <input
          type="checkbox"
          aria-label={`${name}を分割する`}
          checked={shouldSplit}
          onChange={onToggleSplit}
          className="align-middle"
        />
      </td>
      <td className="h-9">
        {shouldSplit ? (
          <select
            aria-label={`${name}の分割数`}
            value={splitCount}
            onChange={(e) => onSplitCountChange(parseInt(e.target.value))}
            className="field field-sm !py-0.5"
          >
            {[2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-gray-500">-</span>
        )}
      </td>
      <td>
        <span className={shouldSplit ? 'font-medium' : 'text-gray-600'}>{splitPreview}</span>
        {shouldSplit && <span className="num ml-2 text-xs text-gray-600">(各約{perSplitCount}名)</span>}
      </td>
    </tr>
  );
}
