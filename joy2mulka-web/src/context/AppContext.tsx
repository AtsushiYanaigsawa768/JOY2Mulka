import React, { createContext, useContext, useReducer, useRef, MutableRefObject, ReactNode } from 'react';
import { AppState, AppAction, Step, ClassInfo } from '../types';
import { detectClasses } from '../utils/csvParser';
import { findDuplicateNames } from '../utils/laneGroups';

/** シードは作業ごとに変える。いつも同じ値だと、申込順だけで出走順が決まってしまう */
const createInitialState = (): AppState => ({
  appMode: 'create',
  step: 'menu',
  rawData: null,
  headerRow: [],
  columnNamesRow: [],
  columnMapping: null,
  entries: [],
  loadedCounts: [],
  classes: [],
  courses: [],
  startAreas: [],
  constraints: {
    isRankingEvent: false,
    avoidSameClubConsecutive: true,
    maxShuffleAttempts: 1000,
    useRankingForSplit: {},
    raceType: 'forest',
  },
  globalSettings: {
    competitionName: '',
    outputFolder: '',
    language: 'ja',
    defaultStartTime: '11:00',
    defaultInterval: 1,
    interCourseGap: 0,
    seed: 1 + Math.floor(Math.random() * 999999),
    personPositionConstraints: [],
    proximityGroups: [],
    texTemplate: 'standard',
    practiceMode: false,
    generateStartNumbers: true,
  },
  generationResult: null,
  startList: [],
  outputFiles: null,
  error: null,
  rankings: new Map(),
  rankingFetchedAt: '',
  rankingFetchStatus: 'idle',
  rankingFetchId: null,
  rankingFetchError: '',
});

/** 生成結果に影響しない操作。これ以外の操作をしたら、生成済みのファイルは古いので破棄する */
const KEEPS_OUTPUT: AppAction['type'][] = [
  'SET_APP_MODE',
  'SET_STEP',
  'SET_GENERATION_RESULT',
  'SET_START_LIST',
  'SET_OUTPUT_FILES',
  'SET_ERROR',
  'START_RANKING_FETCH',
  'FAIL_RANKING_FETCH',
  'CANCEL_RANKING_FETCH',
];

function appReducer(state: AppState, action: AppAction): AppState {
  const next = reduce(state, action);
  return next === state || KEEPS_OUTPUT.includes(action.type) ? next : { ...next, startList: [], outputFiles: null };
}

function reduce(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'SET_APP_MODE':
      return { ...state, appMode: action.payload };

    case 'SET_STEP':
      return { ...state, step: action.payload };

    case 'SET_RAW_DATA':
      return {
        ...state,
        rawData: action.payload.data,
        headerRow: action.payload.header,
        columnNamesRow: action.payload.columnNames,
      };

    case 'SET_COLUMN_MAPPING':
      return { ...state, columnMapping: action.payload };

    case 'SET_ENTRIES':
      return { ...state, entries: action.payload };

    case 'MERGE_ENTRIES': {
      // Merge new entries with existing entries (reducer has access to latest state)
      // Each file numbers its entries from 0, so ids are reassigned to stay unique
      const mergedEntries = [
        ...state.entries,
        ...action.payload.map((e, i) => ({ ...e, id: `entry-${state.entries.length + i}` })),
      ];

      // Detect classes from merged entries
      const classInfos = detectClasses(mergedEntries);
      const classes: ClassInfo[] = classInfos.map((c) => {
        // Preserve existing class settings if any
        const existing = state.classes.find((cls) => cls.name === c.name);
        return {
          ...c,
          shouldSplit: existing?.shouldSplit ?? false,
          splitCount: existing?.splitCount ?? 2,
        };
      });

      const loadedCounts = [...state.loadedCounts, action.payload.length];
      return { ...state, entries: mergedEntries, loadedCounts, classes, courses: [] };
    }

    case 'SET_CLASSES':
      // Courses are built from the classes: drop them so Step 1 has to rebuild them
      return { ...state, classes: action.payload, courses: [] };

    case 'UPDATE_CLASS': {
      const classes = state.classes.map((c) =>
        c.name === action.payload.name ? { ...c, ...action.payload.updates } : c
      );
      return { ...state, classes };
    }

    case 'SET_COURSES':
      return { ...state, courses: action.payload };

    case 'UPDATE_COURSE': {
      const courses = state.courses.map((c) =>
        c.id === action.payload.id ? { ...c, ...action.payload.updates } : c
      );
      return { ...state, courses };
    }

    case 'ADD_START_AREA':
      return { ...state, startAreas: [...state.startAreas, action.payload] };

    case 'UPDATE_START_AREA': {
      const startAreas = state.startAreas.map((a) =>
        a.id === action.payload.id ? { ...a, ...action.payload.updates } : a
      );
      return { ...state, startAreas };
    }

    case 'REMOVE_START_AREA': {
      // Unassign all courses from this area
      const areaToRemove = state.startAreas.find((a) => a.id === action.payload);
      let courses = state.courses;
      if (areaToRemove) {
        const courseIdsToUnassign = areaToRemove.lanes.flatMap((l) => l.courseIds);
        courses = state.courses.map((c) =>
          courseIdsToUnassign.includes(c.id)
            ? { ...c, assigned: false, startAreaId: undefined, laneId: undefined, order: undefined }
            : c
        );
      }
      return {
        ...state,
        startAreas: state.startAreas.filter((a) => a.id !== action.payload),
        courses,
      };
    }

    case 'ADD_LANE': {
      const startAreas = state.startAreas.map((a) =>
        a.id === action.payload.areaId ? { ...a, lanes: [...a.lanes, action.payload.lane] } : a
      );
      return { ...state, startAreas };
    }

    case 'UPDATE_LANE': {
      const startAreas = state.startAreas.map((a) =>
        a.id === action.payload.areaId
          ? {
              ...a,
              lanes: a.lanes.map((l) =>
                l.id === action.payload.laneId ? { ...l, ...action.payload.updates } : l
              ),
            }
          : a
      );
      return { ...state, startAreas };
    }

    case 'REMOVE_LANE': {
      // Unassign all courses from this lane
      const areaWithLane = state.startAreas.find((a) => a.id === action.payload.areaId);
      const laneToRemove = areaWithLane?.lanes.find((l) => l.id === action.payload.laneId);
      let courses = state.courses;
      if (laneToRemove) {
        courses = state.courses.map((c) =>
          laneToRemove.courseIds.includes(c.id)
            ? { ...c, assigned: false, startAreaId: undefined, laneId: undefined, order: undefined }
            : c
        );
      }

      const startAreas = state.startAreas.map((a) =>
        a.id === action.payload.areaId
          ? { ...a, lanes: a.lanes.filter((l) => l.id !== action.payload.laneId) }
          : a
      );
      return { ...state, startAreas, courses };
    }

    case 'ASSIGN_COURSE': {
      const { courseId, areaId, laneId, order } = action.payload;

      // Update course assignment
      const courses = state.courses.map((c) =>
        c.id === courseId
          ? { ...c, assigned: true, startAreaId: areaId, laneId: laneId, order }
          : c
      );

      // Add course to lane's courseIds
      const startAreas = state.startAreas.map((a) =>
        a.id === areaId
          ? {
              ...a,
              lanes: a.lanes.map((l) =>
                l.id === laneId
                  ? { ...l, courseIds: [...l.courseIds.filter((id) => id !== courseId), courseId] }
                  : l
              ),
            }
          : a
      );

      return { ...state, courses, startAreas };
    }

    case 'UNASSIGN_COURSE': {
      const courseId = action.payload;
      const courseToUnassign = state.courses.find((c) => c.id === courseId);

      // Update course assignment
      const courses = state.courses.map((c) =>
        c.id === courseId
          ? { ...c, assigned: false, startAreaId: undefined, laneId: undefined, order: undefined }
          : c
      );

      // Remove course from lane's courseIds
      let startAreas = state.startAreas;
      if (courseToUnassign?.startAreaId && courseToUnassign?.laneId) {
        startAreas = state.startAreas.map((a) =>
          a.id === courseToUnassign.startAreaId
            ? {
                ...a,
                lanes: a.lanes.map((l) =>
                  l.id === courseToUnassign.laneId
                    ? { ...l, courseIds: l.courseIds.filter((id) => id !== courseId) }
                    : l
                ),
              }
            : a
        );
      }

      return { ...state, courses, startAreas };
    }

    case 'REORDER_COURSE': {
      const { laneId, areaId, courseId, direction } = action.payload;

      const startAreas = state.startAreas.map((a) => {
        if (a.id !== areaId) return a;

        return {
          ...a,
          lanes: a.lanes.map((l) => {
            if (l.id !== laneId) return l;

            const courseIds = [...l.courseIds];
            const idx = courseIds.indexOf(courseId);
            if (idx === -1) return l;

            if (direction === 'up' && idx > 0) {
              [courseIds[idx - 1], courseIds[idx]] = [courseIds[idx], courseIds[idx - 1]];
            } else if (direction === 'down' && idx < courseIds.length - 1) {
              [courseIds[idx], courseIds[idx + 1]] = [courseIds[idx + 1], courseIds[idx]];
            }

            return { ...l, courseIds };
          }),
        };
      });

      // Update course orders
      const courses = state.courses.map((c) => {
        if (c.laneId !== laneId || c.startAreaId !== areaId) return c;
        const lane = startAreas.find((a) => a.id === areaId)?.lanes.find((l) => l.id === laneId);
        if (!lane) return c;
        const order = lane.courseIds.indexOf(c.id);
        return { ...c, order };
      });

      return { ...state, startAreas, courses };
    }

    case 'SET_CONSTRAINTS': {
      const constraints = { ...state.constraints, ...action.payload };
      const next = { ...state, constraints };
      // フォレストとスプリントは別のランキングなので、取得済みのものは使えない
      return constraints.raceType === state.constraints.raceType
        ? next
        : { ...next, rankings: new Map(), rankingFetchStatus: 'idle', rankingFetchId: null };
    }

    case 'SET_GLOBAL_SETTINGS':
      return { ...state, globalSettings: { ...state.globalSettings, ...action.payload } };

    case 'SET_GENERATION_RESULT':
      return { ...state, generationResult: action.payload };

    case 'SET_START_LIST':
      return { ...state, startList: action.payload };

    case 'SET_START_AREAS':
      return { ...state, startAreas: action.payload };

    case 'SET_OUTPUT_FILES':
      return { ...state, outputFiles: action.payload };

    case 'SET_ERROR':
      return { ...state, error: action.payload };

    case 'START_RANKING_FETCH':
      return { ...state, rankingFetchStatus: 'loading', rankingFetchId: action.payload };

    // 取得中に種別を変えたり、やめたり、最初からやり直したりしたときの結果とエラーは使わない
    case 'SET_RANKINGS':
      return action.payload.fetchId === state.rankingFetchId
        ? {
            ...state,
            rankings: action.payload.rankings,
            rankingFetchedAt: action.payload.fetchedAt,
            rankingFetchStatus: 'success',
            rankingFetchId: null,
          }
        : state;

    case 'FAIL_RANKING_FETCH':
      return action.payload.fetchId === state.rankingFetchId
        ? { ...state, rankingFetchStatus: 'error', rankingFetchId: null, rankingFetchError: action.payload.reason }
        : state;

    case 'CANCEL_RANKING_FETCH':
      return { ...state, rankingFetchStatus: state.rankings.size > 0 ? 'success' : 'idle', rankingFetchId: null };

    case 'RESET':
      return createInitialState();

    default:
      return state;
  }
}

interface AppContextType {
  state: AppState;
  dispatch: React.Dispatch<AppAction>;
  goToStep: (step: Step) => void;
  canProceedToStep: (step: Step) => boolean;
  /** 今の画面を離れてよいかを聞く処理。聞くことがなければ null */
  leaveCheck: MutableRefObject<(() => boolean) | null>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(appReducer, undefined, createInitialState);

  const leaveCheck = useRef<(() => boolean) | null>(null);

  const goToStep = (step: Step) => {
    if (step !== state.step && canProceedToStep(step) && (leaveCheck.current?.() ?? true)) {
      dispatch({ type: 'SET_STEP', payload: step });
    }
  };

  const canProceedToStep = (step: Step): boolean => {
    // Check if all courses are assigned to lanes
    const allCoursesAssigned = () => {
      if (state.courses.length === 0) return false;
      const assignedCourseIds = new Set(
        state.startAreas.flatMap((a) => a.lanes.flatMap((l) => l.courseIds))
      );
      return state.courses.every((c) => assignedCourseIds.has(c.id));
    };

    // 練習会モードではスタート設定（Step 2）を行わないため、レーン配置は要求しない
    const practice = state.globalSettings.practiceMode;
    const lanesReady = () => allCoursesAssigned() && findDuplicateNames(state.startAreas).length === 0;
    // 取得が終わるとリストを作り直すことになるので、終わるかやめるまで Step 4 へ進めない
    const fetching = state.rankingFetchStatus === 'loading';

    switch (step) {
      case 'menu':
        return true;
      case 'step0':
        return true;
      case 'step1':
        return state.entries.length > 0;
      case 'step2':
        return !practice && state.courses.length > 0;
      case 'step3':
        // All courses must be assigned to lanes
        return practice ? state.courses.length > 0 : lanesReady();
      case 'step4':
        return !fetching && (practice ? state.courses.length > 0 : lanesReady());
      case 'done':
        return !fetching && state.startList.length > 0;
      default:
        return false;
    }
  };

  return (
    <AppContext.Provider value={{ state, dispatch, goToStep, canProceedToStep, leaveCheck }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
