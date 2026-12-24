import { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { StartArea, Lane, Course, Entry, PersonPositionConstraint } from '../types';
import { findDuplicateNames, nextFreeName } from '../utils/laneGroups';
import NumberField from './NumberField';

function generateId(): string {
  return Math.random().toString(36).substr(2, 9);
}

// Person Position Constraint Editor Component
function PersonPositionConstraintEditor() {
  const { state, dispatch } = useApp();
  const [selectedPerson, setSelectedPerson] = useState<string>('');
  const [selectedPosition, setSelectedPosition] = useState<'early' | 'late'>('late');

  // Get all unique person names from entries
  const allPersonNames = useMemo(() => {
    const names = new Set<string>();
    for (const entry of state.entries) {
      if (entry.name1) names.add(entry.name1);
    }
    return Array.from(names).sort();
  }, [state.entries]);

  // Already constrained persons
  const constrainedPersons = new Set(
    state.globalSettings.personPositionConstraints.map(c => c.personName)
  );

  // Available persons (not yet constrained)
  const availablePersons = allPersonNames.filter(name => !constrainedPersons.has(name));

  const handleAddConstraint = () => {
    if (!selectedPerson) return;

    const newConstraint: PersonPositionConstraint = {
      id: generateId(),
      targetType: 'person',
      personName: selectedPerson,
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

    setSelectedPerson('');
  };

  const handleRemoveConstraint = (id: string) => {
    dispatch({
      type: 'SET_GLOBAL_SETTINGS',
      payload: {
        personPositionConstraints: state.globalSettings.personPositionConstraints.filter(
          c => c.id !== id
        ),
      },
    });
  };

  return (
    <div className="card">
      <h3>早め・遅めの指定</h3>
      <p className="hint mt-1">
        クラスの先頭20%（早め）か最後の20%（遅め）に置きます。所属ごとの指定は Step 3 でできます。
      </p>

      <div className="mt-3 space-y-2">
        <select
          aria-label="人物"
          value={selectedPerson}
          onChange={(e) => setSelectedPerson(e.target.value)}
          className="field w-full"
        >
          <option value="">人物を選択...</option>
          {availablePersons.map(name => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
        <div className="flex gap-2">
          <select
            aria-label="早め・遅め"
            value={selectedPosition}
            onChange={(e) => setSelectedPosition(e.target.value as 'early' | 'late')}
            className="field flex-1"
          >
            <option value="early">早め</option>
            <option value="late">遅め</option>
          </select>
          <button onClick={handleAddConstraint} disabled={!selectedPerson} className="btn-secondary">
            追加
          </button>
        </div>
      </div>

      {state.globalSettings.personPositionConstraints.length > 0 && (
        <ul className="mt-3 max-h-48 divide-y divide-gray-200 overflow-y-auto border-t border-gray-200">
          {state.globalSettings.personPositionConstraints.map(constraint => (
            <li key={constraint.id} className="flex items-center gap-2 py-1">
              <span className="badge">{constraint.position === 'early' ? '早め' : '遅め'}</span>
              {constraint.targetType === 'affiliation' && <span className="badge">所属</span>}
              <span className="min-w-0 flex-1 truncate text-sm" title={constraint.personName}>
                {constraint.personName}
              </span>
              <button
                onClick={() => handleRemoveConstraint(constraint.id)}
                aria-label={`${constraint.personName}の指定を削除`}
                className="btn-remove"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Calculate entry count for a course
function getCourseEntryCount(course: Course, entries: Entry[], allCourses: Course[]): number {
  const classEntries = entries.filter((e) => e.className === course.originalClass);
  if (course.splitNumber) {
    // For split courses, divide by split count
    const splitCount = allCourses.filter((c) => c.originalClass === course.originalClass).length;
    return Math.ceil(classEntries.length / splitCount);
  }
  return classEntries.length;
}

export default function Step2AreaLanes() {
  const { state, dispatch, goToStep } = useApp();
  const [draggedCourse, setDraggedCourse] = useState<string | null>(null);
  const [autoAssigned, setAutoAssigned] = useState(false);

  // Calculate entry counts for all courses
  const courseEntryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const course of state.courses) {
      counts.set(course.id, getCourseEntryCount(course, state.entries, state.courses));
    }
    return counts;
  }, [state.courses, state.entries]);

  // Calculate entry count per lane
  const laneEntryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const area of state.startAreas) {
      for (const lane of area.lanes) {
        let total = 0;
        for (const courseId of lane.courseIds) {
          total += courseEntryCounts.get(courseId) || 0;
        }
        counts.set(lane.id, total);
      }
    }
    return counts;
  }, [state.startAreas, courseEntryCounts]);

  // Extract settings values to use as stable dependencies
  const { defaultStartTime, defaultInterval, interCourseGap } = state.globalSettings;

  // Initialize default start area if none exist
  useEffect(() => {
    if (state.startAreas.length === 0) {
      const defaultArea: StartArea = {
        id: generateId(),
        name: 'スタート1',
        lanes: [
          {
            id: generateId(),
            name: 'Lane 1',
            startTime: defaultStartTime,
            startNumber: 0,
            interval: defaultInterval,
            interCourseGap: interCourseGap,
            affiliationSplit: true,
            courseIds: [],
          },
        ],
      };
      dispatch({ type: 'SET_START_AREAS', payload: [defaultArea] });
    }
  }, [state.startAreas.length, defaultStartTime, defaultInterval, interCourseGap, dispatch]);

  // Auto-assign courses to lanes
  const autoAssignCourses = () => {
    // Get all lanes with their current entry counts
    const lanes: { areaId: string; laneId: string; entryCount: number; courseIds: string[] }[] = [];
    for (const area of state.startAreas) {
      for (const lane of area.lanes) {
        let entryCount = 0;
        for (const courseId of lane.courseIds) {
          entryCount += courseEntryCounts.get(courseId) || 0;
        }
        lanes.push({
          areaId: area.id,
          laneId: lane.id,
          entryCount,
          courseIds: [...lane.courseIds],
        });
      }
    }

    if (lanes.length === 0) return;

    // Get unassigned courses sorted by entry count (descending - larger first)
    const assignedCourseIds = new Set(lanes.flatMap((l) => l.courseIds));
    const unassigned = state.courses
      .filter((c) => !assignedCourseIds.has(c.id))
      .map((c) => ({ id: c.id, count: courseEntryCounts.get(c.id) || 0 }))
      .sort((a, b) => b.count - a.count);

    // Assign each course to the lane with the fewest entries
    for (const course of unassigned) {
      // Find lane with minimum entries
      let minLane = lanes[0];
      for (const lane of lanes) {
        if (lane.entryCount < minLane.entryCount) {
          minLane = lane;
        }
      }
      // Add course to the beginning (larger courses get earlier start)
      minLane.courseIds.unshift(course.id);
      minLane.entryCount += course.count;
    }

    // Update start areas with new assignments
    const updatedAreas = state.startAreas.map((area) => ({
      ...area,
      lanes: area.lanes.map((lane) => {
        const laneData = lanes.find((l) => l.laneId === lane.id);
        return laneData ? { ...lane, courseIds: laneData.courseIds } : lane;
      }),
    }));

    dispatch({ type: 'SET_START_AREAS', payload: updatedAreas });
  };

  const addStartArea = () => {
    const newArea: StartArea = {
      id: generateId(),
      name: nextFreeName('スタート', state.startAreas.map((a) => a.name)),
      lanes: [
        {
          id: generateId(),
          name: 'Lane 1',
          startTime: defaultStartTime,
          startNumber: 0,
          interval: defaultInterval,
          interCourseGap: interCourseGap,
          affiliationSplit: true,
          courseIds: [],
        },
      ],
    };
    dispatch({ type: 'SET_START_AREAS', payload: [...state.startAreas, newArea] });
  };

  /** コースの入った枠を消すときは確かめる */
  const confirmRemoval = (name: string, courseCount: number) =>
    courseCount === 0 ||
    confirm(`${name} を削除します。入っている ${courseCount} コースは、未配置に戻ります。よろしいですか？`);

  const removeStartArea = (areaId: string) => {
    const area = state.startAreas.find((a) => a.id === areaId);
    if (!area || !confirmRemoval(area.name, area.lanes.flatMap((l) => l.courseIds).length)) return;
    dispatch({
      type: 'SET_START_AREAS',
      payload: state.startAreas.filter((a) => a.id !== areaId),
    });
  };

  const updateStartArea = (areaId: string, updates: Partial<StartArea>) => {
    dispatch({
      type: 'SET_START_AREAS',
      payload: state.startAreas.map((a) =>
        a.id === areaId ? { ...a, ...updates } : a
      ),
    });
  };

  const addLane = (areaId: string) => {
    const area = state.startAreas.find((a) => a.id === areaId);
    if (!area) return;

    const newLane: Lane = {
      id: generateId(),
      name: nextFreeName('Lane ', area.lanes.map((l) => l.name)),
      startTime: defaultStartTime,
      startNumber: 0,
      interval: defaultInterval,
      interCourseGap: interCourseGap,
      affiliationSplit: true,
      courseIds: [],
    };

    updateStartArea(areaId, { lanes: [...area.lanes, newLane] });
  };

  const removeLane = (areaId: string, laneId: string) => {
    const area = state.startAreas.find((a) => a.id === areaId);
    const lane = area?.lanes.find((l) => l.id === laneId);
    if (!area || !lane || !confirmRemoval(`${area.name}・${lane.name}`, lane.courseIds.length)) return;

    updateStartArea(areaId, {
      lanes: area.lanes.filter((l) => l.id !== laneId),
    });
  };

  const updateLane = (areaId: string, laneId: string, updates: Partial<Lane>) => {
    const area = state.startAreas.find((a) => a.id === areaId);
    if (!area) return;

    updateStartArea(areaId, {
      lanes: area.lanes.map((l) => (l.id === laneId ? { ...l, ...updates } : l)),
    });
  };

  const handleDragStart = (courseId: string) => {
    setDraggedCourse(courseId);
  };

  const handleDragEnd = () => {
    setDraggedCourse(null);
  };

  const moveCourseToLane = (courseId: string, areaId: string, laneId: string) => {
    // Remove course from any existing lane
    const updatedAreas = state.startAreas.map((area) => ({
      ...area,
      lanes: area.lanes.map((lane) => ({
        ...lane,
        courseIds: lane.courseIds.filter((id) => id !== courseId),
      })),
    }));

    // Add to target lane
    const finalAreas = updatedAreas.map((area) =>
      area.id === areaId
        ? {
            ...area,
            lanes: area.lanes.map((lane) =>
              lane.id === laneId
                ? { ...lane, courseIds: [...lane.courseIds, courseId] }
                : lane
            ),
          }
        : area
    );

    dispatch({ type: 'SET_START_AREAS', payload: finalAreas });
    setDraggedCourse(null);
  };

  const removeCourseFromLane = (areaId: string, laneId: string, courseId: string) => {
    const updatedAreas = state.startAreas.map((area) =>
      area.id === areaId
        ? {
            ...area,
            lanes: area.lanes.map((lane) =>
              lane.id === laneId
                ? { ...lane, courseIds: lane.courseIds.filter((id) => id !== courseId) }
                : lane
            ),
          }
        : area
    );
    dispatch({ type: 'SET_START_AREAS', payload: updatedAreas });
  };

  const reorderCourseInLane = (areaId: string, laneId: string, courseId: string, direction: 'left' | 'right') => {
    const updatedAreas = state.startAreas.map((area) => {
      if (area.id !== areaId) return area;

      return {
        ...area,
        lanes: area.lanes.map((lane) => {
          if (lane.id !== laneId) return lane;

          const courseIds = [...lane.courseIds];
          const currentIndex = courseIds.indexOf(courseId);
          if (currentIndex === -1) return lane;

          const newIndex = direction === 'left' ? currentIndex - 1 : currentIndex + 1;
          if (newIndex < 0 || newIndex >= courseIds.length) return lane;

          // Swap
          [courseIds[currentIndex], courseIds[newIndex]] = [courseIds[newIndex], courseIds[currentIndex]];
          return { ...lane, courseIds };
        }),
      };
    });

    dispatch({ type: 'SET_START_AREAS', payload: updatedAreas });
  };

  // Get unassigned courses
  const assignedCourseIds = new Set(
    state.startAreas.flatMap((a) => a.lanes.flatMap((l) => l.courseIds))
  );
  const unassignedCourses = state.courses.filter((c) => !assignedCourseIds.has(c.id));

  // Check if all courses are assigned
  const allAssigned = unassignedCourses.length === 0;
  const duplicateNames = findDuplicateNames(state.startAreas);

  return (
    <div className="panel">
      <h2>Step 2: スタート設定</h2>
      <p className="lead">
        この画面の「コース」は、クラスのことです（分けたクラスは、分けたあとの名前で出ます）。コースをレーンに割り当てます。右の未配置コースをレーンの枠にドラッグするか、コースごとの一覧からレーンを選びます。自動配置も使えます。
      </p>

      <div className="mt-4 flex items-start gap-4">
        {/* Left: Start Areas */}
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex items-center gap-2">
            <h3 className="mr-auto">スタートエリア・レーン</h3>
            <button onClick={addStartArea} className="btn-secondary btn-sm">
              + エリア追加
            </button>
            <button
              onClick={() => {
                autoAssignCourses();
                setAutoAssigned(true);
              }}
              disabled={unassignedCourses.length === 0}
              className="btn-primary btn-sm"
            >
              自動配置
            </button>
          </div>

          {autoAssigned && (
            <div className="notice-warn mb-2">
              自動配置は、人数だけを見て置きます。同じコースを走るクラスや、分けたクラスが同じ時刻に出ないように、置いたあとで直してください。
            </div>
          )}

          <div className="space-y-4">
            {state.startAreas.map((area) => (
              <StartAreaCard
                key={area.id}
                area={area}
                courses={state.courses}
                courseEntryCounts={courseEntryCounts}
                laneEntryCounts={laneEntryCounts}
                onUpdate={(updates) => updateStartArea(area.id, updates)}
                onRemove={() => removeStartArea(area.id)}
                onAddLane={() => addLane(area.id)}
                onRemoveLane={(laneId) => removeLane(area.id, laneId)}
                onUpdateLane={(laneId, updates) => updateLane(area.id, laneId, updates)}
                onDropCourse={(laneId) => draggedCourse && moveCourseToLane(draggedCourse, area.id, laneId)}
                onRemoveCourse={(laneId, courseId) =>
                  removeCourseFromLane(area.id, laneId, courseId)
                }
                onReorderCourse={(laneId, courseId, direction) =>
                  reorderCourseInLane(area.id, laneId, courseId, direction)
                }
                isDragging={draggedCourse !== null}
              />
            ))}
          </div>
        </div>

        {/* Right: Unassigned Courses + Global Settings */}
        <div className="w-64 shrink-0 space-y-4">
          {/* Unassigned Courses */}
          <div className="card">
            <div className="flex items-baseline justify-between">
              <h3>未配置コース</h3>
              <span className="num text-xs text-gray-600">
                {unassignedCourses.length} / {state.courses.length}
              </span>
            </div>
            {unassignedCourses.length === 0 ? (
              <p className="hint mt-1">すべて配置しました。</p>
            ) : (
              <div className="mt-2 max-h-72 space-y-1 overflow-y-auto">
                {unassignedCourses.map((course) => (
                  <CourseChip
                    key={course.id}
                    course={course}
                    count={courseEntryCounts.get(course.id) || 0}
                    startAreas={state.startAreas}
                    onSelectLane={(areaId, laneId) => moveCourseToLane(course.id, areaId, laneId)}
                    onDragStart={() => handleDragStart(course.id)}
                    onDragEnd={handleDragEnd}
                    isDragging={draggedCourse === course.id}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Global Settings */}
          <div className="card">
            <label>
              <span className="field-label">乱数シード</span>
              <NumberField
                value={state.globalSettings.seed}
                onChange={(seed) => dispatch({ type: 'SET_GLOBAL_SETTINGS', payload: { seed } })}
                className="field num w-full"
              />
            </label>
            <p className="hint mt-1">抽選に使う数字です。作業を始めるたびに変わります。同じデータ・同じ設定・同じシードなら、出走順も同じになります。</p>
          </div>

          {/* Person Position Constraints */}
          <PersonPositionConstraintEditor />
        </div>
      </div>

      {/* Navigation */}
      <div className="action-bar">
        <button onClick={() => goToStep('step1')} className="btn-secondary">
          ← 戻る
        </button>
        <div className="flex items-center gap-3">
          {!allAssigned && (
            <span className="text-sm text-gray-700">未配置のコースが {unassignedCourses.length} 件あります</span>
          )}
          {duplicateNames.map(({ kind, name }) => (
            <span key={`${kind}${name}`} className="text-sm text-red-700">
              同じ名前の{kind}（{name || '名前なし'}）があります。名前を変えてください。
            </span>
          ))}
          <button onClick={() => goToStep('step3')} disabled={!allAssigned || duplicateNames.length > 0} className="btn-primary">
            次へ →
          </button>
        </div>
      </div>
    </div>
  );
}

interface StartAreaCardProps {
  area: StartArea;
  courses: Course[];
  courseEntryCounts: Map<string, number>;
  laneEntryCounts: Map<string, number>;
  onUpdate: (updates: Partial<StartArea>) => void;
  onRemove: () => void;
  onAddLane: () => void;
  onRemoveLane: (laneId: string) => void;
  onUpdateLane: (laneId: string, updates: Partial<Lane>) => void;
  onDropCourse: (laneId: string) => void;
  onRemoveCourse: (laneId: string, courseId: string) => void;
  onReorderCourse: (laneId: string, courseId: string, direction: 'left' | 'right') => void;
  isDragging: boolean;
}

function StartAreaCard({
  area,
  courses,
  courseEntryCounts,
  laneEntryCounts,
  onUpdate,
  onRemove,
  onAddLane,
  onRemoveLane,
  onUpdateLane,
  onDropCourse,
  onRemoveCourse,
  onReorderCourse,
  isDragging,
}: StartAreaCardProps) {
  // Calculate total entries for this area
  const areaTotal = area.lanes.reduce((sum, lane) => sum + (laneEntryCounts.get(lane.id) || 0), 0);

  return (
    <section className="overflow-hidden rounded-md border border-gray-300">
      <div className="flex items-center gap-2 border-b border-gray-300 bg-gray-100 px-3 py-1.5">
        <input
          type="text"
          aria-label="スタートエリア名"
          value={area.name}
          onChange={(e) => onUpdate({ name: e.target.value })}
          className="field field-sm w-44 font-semibold"
        />
        <span className="num mr-auto text-sm text-gray-700">計 {areaTotal}名</span>
        <button onClick={onAddLane} className="btn-secondary btn-sm">
          + レーン
        </button>
        <button onClick={onRemove} className="btn-remove" aria-label={`${area.name}を削除`}>
          削除
        </button>
      </div>

      <div className="divide-y divide-gray-300">
        {area.lanes.map((lane) => (
          <LaneRow
            key={lane.id}
            lane={lane}
            courses={courses}
            courseEntryCounts={courseEntryCounts}
            entryCount={laneEntryCounts.get(lane.id) || 0}
            onUpdate={(updates) => onUpdateLane(lane.id, updates)}
            onRemove={() => onRemoveLane(lane.id)}
            onDropCourse={() => onDropCourse(lane.id)}
            onRemoveCourse={(courseId) => onRemoveCourse(lane.id, courseId)}
            onReorderCourse={(courseId, direction) => onReorderCourse(lane.id, courseId, direction)}
            isDragging={isDragging}
          />
        ))}
      </div>
    </section>
  );
}

interface LaneRowProps {
  lane: Lane;
  courses: Course[];
  courseEntryCounts: Map<string, number>;
  entryCount: number;
  onUpdate: (updates: Partial<Lane>) => void;
  onRemove: () => void;
  onDropCourse: () => void;
  onRemoveCourse: (courseId: string) => void;
  onReorderCourse: (courseId: string, direction: 'left' | 'right') => void;
  isDragging: boolean;
}

function LaneRow({
  lane,
  courses,
  courseEntryCounts,
  entryCount,
  onUpdate,
  onRemove,
  onDropCourse,
  onRemoveCourse,
  onReorderCourse,
  isDragging,
}: LaneRowProps) {
  const [isDropTarget, setIsDropTarget] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDropTarget(true);
  };

  const handleDragLeave = () => {
    setIsDropTarget(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDropTarget(false);
    onDropCourse();
  };

  // Map from courseIds to maintain the correct order
  const assignedCourses = lane.courseIds
    .map((id) => courses.find((c) => c.id === id))
    .filter((c): c is Course => c !== undefined);

  return (
    <div className="px-3 py-2.5">
      <div className="mb-2 flex flex-wrap items-end gap-x-2.5 gap-y-2">
        <label>
          <span className="field-label">レーン名</span>
          <input
            type="text"
            value={lane.name}
            onChange={(e) => onUpdate({ name: e.target.value })}
            className="field field-sm w-24"
          />
        </label>
        <label>
          <span className="field-label">開始</span>
          <input
            type="text"
            value={lane.startTime}
            onChange={(e) => onUpdate({ startTime: e.target.value })}
            className="field field-sm num w-16"
            placeholder="10:00"
          />
        </label>
        <label title="空欄なら 1100, 1200, 1300… の順に割り当てます。1100 と入れると 1101 から始まります">
          <span className="field-label">番号</span>
          <input
            type="number"
            value={lane.startNumber || ''}
            onChange={(e) => onUpdate({ startNumber: Math.max(0, parseInt(e.target.value) || 0) })}
            placeholder="自動"
            className="field field-sm num w-20"
          />
        </label>
        <label>
          <span className="field-label">間隔(分)</span>
          <NumberField
            value={lane.interval}
            onChange={(interval) => onUpdate({ interval })}
            className="field field-sm num w-14"
          />
        </label>
        <label title="コースが終わってから次のコースが始まるまでに空ける時間">
          <span className="field-label">コース間(分)</span>
          <NumberField
            value={lane.interCourseGap ?? 0}
            onChange={(interCourseGap) => onUpdate({ interCourseGap })}
            className="field field-sm num w-16"
          />
        </label>
        <label className="flex items-center gap-1.5 whitespace-nowrap pb-1.5 text-sm">
          <input
            type="checkbox"
            checked={lane.affiliationSplit}
            onChange={(e) => onUpdate({ affiliationSplit: e.target.checked })}
          />
          所属分散
        </label>
        <span className="num ml-auto whitespace-nowrap pb-1.5 text-sm font-semibold">{entryCount}名</span>
        <button onClick={onRemove} aria-label={`${lane.name}を削除`} className="btn-remove mb-1">
          ×
        </button>
      </div>

      {/* Course Drop Zone */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`min-h-[38px] rounded border border-dashed p-1.5 transition-colors ${
          isDropTarget
            ? 'border-accent-500 bg-accent-50'
            : isDragging
            ? 'border-gray-500 bg-gray-50'
            : 'border-gray-300 bg-gray-50'
        }`}
      >
        {assignedCourses.length === 0 ? (
          <p className="py-0.5 text-center text-xs text-gray-600">コースをここにドロップ</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {assignedCourses.map((course, index) => (
              <span
                key={course.id}
                className="inline-flex items-center rounded border border-gray-300 bg-white text-xs"
              >
                <button
                  onClick={() => onReorderCourse(course.id, 'left')}
                  disabled={index === 0}
                  className="px-1.5 py-1 text-accent-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:text-gray-300"
                  title="前に移動"
                  aria-label={`${course.name}を前に移動`}
                >
                  ◀
                </button>
                <span className="break-all font-medium">{course.name}</span>
                <span className="num ml-1 text-gray-600">({courseEntryCounts.get(course.id) || 0})</span>
                <button
                  onClick={() => onReorderCourse(course.id, 'right')}
                  disabled={index === assignedCourses.length - 1}
                  className="px-1.5 py-1 text-accent-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:text-gray-300"
                  title="後に移動"
                  aria-label={`${course.name}を後に移動`}
                >
                  ▶
                </button>
                <button
                  onClick={() => onRemoveCourse(course.id)}
                  className="border-l border-gray-200 px-1.5 py-1 text-gray-500 hover:bg-red-50 hover:text-red-700"
                  title="レーンから外す"
                  aria-label={`${course.name}をレーンから外す`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface CourseChipProps {
  course: Course;
  count: number;
  startAreas: StartArea[];
  onSelectLane: (areaId: string, laneId: string) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  isDragging: boolean;
}

function CourseChip({ course, count, startAreas, onSelectLane, onDragStart, onDragEnd, isDragging }: CourseChipProps) {
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className={`flex items-center gap-2 rounded border border-gray-300 bg-white py-1 pl-2.5 pr-1 text-sm ${
        isDragging ? 'opacity-50' : 'hover:border-accent-400 hover:bg-accent-50'
      }`}
    >
      <span className="min-w-0 break-all font-medium">{course.name}</span>
      <span className="num mr-auto shrink-0 text-xs text-gray-600">
        {course.splitNumber ? '約' : ''}
        {count}名
      </span>
      <select
        aria-label={`${course.name}を置くレーン`}
        value=""
        onChange={(e) => {
          const [areaId, laneId] = e.target.value.split('/');
          onSelectLane(areaId, laneId);
        }}
        className="field field-sm w-[5.5rem] shrink-0 !py-0.5 !text-xs"
      >
        <option value="">レーン…</option>
        {startAreas.flatMap((area) =>
          area.lanes.map((lane) => (
            <option key={lane.id} value={`${area.id}/${lane.id}`}>
              {startAreas.length > 1 ? `${area.name}・${lane.name}` : lane.name}
            </option>
          ))
        )}
      </select>
    </div>
  );
}
