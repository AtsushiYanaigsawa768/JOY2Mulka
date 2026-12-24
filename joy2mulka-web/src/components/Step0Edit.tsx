import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import JSZip from 'jszip';
import { StartListEntry } from '../types';
import { generateOutputFiles } from '../utils/outputFormatter';
import { errorText, parseCardNumber, readFileWithEncodingDetection } from '../utils/csvParser';
import {
  competitionNameFromTex,
  confirmProblems,
  findStartListProblems,
  languageFromTex,
  missingItemsTexts,
  normalizeTime,
  outputNameFromFile,
  parseStartListCsv,
  withLanesFromTex,
} from '../utils/startListImport';
import { formatDateTime } from '../utils/drawRecord';
import OutputSettings from './OutputSettings';

/**
 * エントリーリストの修正画面。
 *
 * ここでの中心的な考え方は「スタート枠（スロット）」と「出走者」を分けること。
 * クラス内の No. と スタート時刻 は枠に固定されていて動かない。
 * 「1つ前へ」「先頭へ」などの操作は、枠はそのままに出走者だけを入れ替える。
 * その結果、ある人を同じクラスの前の方／後の方へ動かす操作が、
 * 他の人の時刻を壊さずに行える。
 */

/** 出走者（枠に入る中身） */
interface Occupant {
  name1: string;
  name2: string;
  affiliation: string;
  cardNumber: string;
  cardNote: string;
  joaNumber: string;
  isRental: boolean;
}

/** スタート枠 ＋ そこに入っている出走者 */
interface Slot extends Occupant {
  rowId: string;
  className: string;
  startNumber: number;
  startTime: string;
  /** 分からないときは '' */
  lane: string;
}

interface ParsedFile {
  slots: Slot[];
  classes: string[];
  fileName: string;
  hasStartNumber: boolean;
  hasStartTime: boolean;
  missingTexts: string[];
  /** ZIP に入っていた抽選の記録 */
  drawRecord?: string;
}

const EMPTY_OCCUPANT: Occupant = {
  name1: '',
  name2: '',
  affiliation: '',
  cardNumber: '',
  cardNote: '',
  joaNumber: '',
  isRental: false,
};

function takeOccupant(slot: Slot): Occupant {
  return {
    name1: slot.name1,
    name2: slot.name2,
    affiliation: slot.affiliation,
    cardNumber: slot.cardNumber,
    cardNote: slot.cardNote,
    joaNumber: slot.joaNumber,
    isRental: slot.isRental,
  };
}

function withOccupant(slot: Slot, occupant: Occupant): Slot {
  return { ...slot, ...occupant };
}

/** "HH:MM[:SS]" → 分。解釈できなければ null */
function timeToMinutes(t: string): number | null {
  const m = t.match(/(\d{1,2})\s*[:：]\s*(\d{1,2})/);
  if (!m) return null;
  return parseInt(m[1]) * 60 + parseInt(m[2]);
}

function minutesToTime(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
}

export default function Step0Edit() {
  const { state, dispatch, goToStep } = useApp();
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [parsed, setParsed] = useState<ParsedFile | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [history, setHistory] = useState<Slot[][]>([]);
  const [selectedClass, setSelectedClass] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [swapAnchor, setSwapAnchor] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

  const [showProblems, setShowProblems] = useState(false);
  const lastField = useRef<string | null>(null);

  /**
   * 変更を1手として記録してから slots を書き換える（元に戻す用）。
   * 同じ欄（field）に続けて文字を打つ間は、まとめて1手とする
   */
  const commit = useCallback((next: (prev: Slot[]) => Slot[], field: string | null = null) => {
    const sameField = field !== null && lastField.current === field;
    lastField.current = field;
    setSlots((prev) => {
      if (!sameField) setHistory((h) => [...h.slice(-49), prev]);
      return next(prev);
    });
  }, []);

  const undo = useCallback(() => {
    lastField.current = null;
    setHistory((h) => {
      if (h.length === 0) return h;
      setSlots(h[h.length - 1]);
      return h.slice(0, -1);
    });
  }, []);

  // ------------------------------------------------------------------
  // 読み込み
  // ------------------------------------------------------------------

  const parseCsvText = useCallback(
    (csvContent: string, fileName: string, texContent = '', drawRecord?: string) => {
      const imported = parseStartListCsv(csvContent);
      imported.startList = withLanesFromTex(imported.startList, texContent);
      const { startList, hasStartNumber, hasStartTime } = imported;
      const parsedSlots: Slot[] = startList.map((entry, i) => ({ ...entry, rowId: `row-${i}` }));

      // クラス内はスタート時刻順（＝枠の順）に並べておく
      parsedSlots.sort(
        (a, b) =>
          a.className.localeCompare(b.className) ||
          a.startTime.localeCompare(b.startTime) ||
          a.startNumber - b.startNumber
      );

      const classes = [...new Set(parsedSlots.map((s) => s.className))].sort();

      setParsed({ slots: parsedSlots, classes, fileName, hasStartNumber, hasStartTime, missingTexts: missingItemsTexts(imported), drawRecord });
      setSlots(parsedSlots);
      setHistory([]);
      lastField.current = null;
      setSelectedClass(classes[0] || null);
      setSwapAnchor(null);
      setShowProblems(false);
    },
    []
  );

  /** 大会名と出力フォルダ名を、読み込んだファイルから引き継ぐ。ファイルになければ空にする */
  const keepNames = useCallback(
    (outputFolder: string, competitionName: string) => {
      dispatch({
        type: 'SET_GLOBAL_SETTINGS',
        payload: { outputFolder, competitionName: competitionName || outputFolder },
      });
    },
    [dispatch]
  );

  const loadFile = useCallback(
    async (file: File) => {
      setIsLoading(true);
      dispatch({ type: 'SET_ERROR', payload: null });
      try {
        if (file.name.toLowerCase().endsWith('.csv')) {
          parseCsvText(await readFileWithEncodingDetection(file), file.name);
          keepNames(outputNameFromFile(file.name), '');
          return;
        }

        const zip = await JSZip.loadAsync(file).catch(() => {
          throw new Error('ZIP として読み込めませんでした。JOY2Mulka が作った .zip か、Startlist.csv を選んでください');
        });
        let csvContent = '';
        let fileName = '';

        for (const [name, zipEntry] of Object.entries(zip.files)) {
          if (
            name.endsWith('Startlist.csv') &&
            !name.includes('Role_') &&
            !name.includes('Class_Summary')
          ) {
            csvContent = await zipEntry.async('string');
            fileName = name;
            break;
          }
        }
        if (!csvContent) {
          for (const [name, zipEntry] of Object.entries(zip.files)) {
            if (name.includes('Role_Startlist.csv')) {
              csvContent = await zipEntry.async('string');
              fileName = name;
              break;
            }
          }
        }
        if (!csvContent) {
          dispatch({
            type: 'SET_ERROR',
            payload: 'ZIPファイルに Startlist.csv が見つかりません。JOY2Mulka が作った .zip を選んでください',
          });
          return;
        }
        const tex = Object.values(zip.files).find((f) => f.name.endsWith('Public_Startlist.tex'));
        const texContent = tex ? await tex.async('string') : '';
        const record = Object.values(zip.files).find((f) => f.name.endsWith('Draw_Record.txt'));
        parseCsvText(csvContent, fileName, texContent, await record?.async('string'));
        keepNames(outputNameFromFile(file.name), competitionNameFromTex(texContent));
        if (texContent) dispatch({ type: 'SET_GLOBAL_SETTINGS', payload: { language: languageFromTex(texContent) } });
      } catch (error) {
        dispatch({ type: 'SET_ERROR', payload: error instanceof Error ? error.message : 'ファイルを読み込めませんでした' });
      } finally {
        setIsLoading(false);
      }
    },
    [dispatch, parseCsvText, keepNames]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const file = Array.from(e.dataTransfer.files).find(
        (f) => f.name.toLowerCase().endsWith('.zip') || f.name.toLowerCase().endsWith('.csv')
      );
      if (file) loadFile(file);
      else
        dispatch({
          type: 'SET_ERROR',
          payload: '.zip または .csv ファイルをアップロードしてください',
        });
    },
    [loadFile, dispatch]
  );

  // ------------------------------------------------------------------
  // 編集操作
  // ------------------------------------------------------------------

  /** 表示中クラスの行（枠の順） */
  const classSlots = useMemo(
    () => slots.filter((s) => s.className === selectedClass),
    [slots, selectedClass]
  );

  const editField = useCallback(
    (rowId: string, field: keyof Slot, value: string | number | boolean) => {
      commit(
        (prev) => prev.map((s) => (s.rowId === rowId ? { ...s, [field]: value } : s)),
        `${rowId}:${field}`
      );
    },
    [commit]
  );

  /**
   * クラス内で出走者を position 番目（0始まり）へ移動する。
   * 間の出走者は1つずつ繰り上げ／繰り下げ、枠（No.・時刻）は動かさない。
   */
  const moveTo = useCallback(
    (rowId: string, target: number) => {
      commit((prev) => {
        const cls = prev.find((s) => s.rowId === rowId)?.className;
        if (!cls) return prev;

        const idxs = prev.reduce<number[]>((acc, s, i) => {
          if (s.className === cls) acc.push(i);
          return acc;
        }, []);
        const from = idxs.findIndex((i) => prev[i].rowId === rowId);
        const to = Math.max(0, Math.min(idxs.length - 1, target));
        if (from === -1 || from === to) return prev;

        // クラス内の出走者だけを並び替え、枠には順に入れ直す
        const occupants = idxs.map((i) => takeOccupant(prev[i]));
        const [moved] = occupants.splice(from, 1);
        occupants.splice(to, 0, moved);

        const next = [...prev];
        idxs.forEach((slotIdx, k) => {
          next[slotIdx] = withOccupant(prev[slotIdx], occupants[k]);
        });
        return next;
      });
      setHighlightId(rowId);
    },
    [commit]
  );

  const moveBy = useCallback(
    (rowId: string, delta: number) => {
      const pos = classSlots.findIndex((s) => s.rowId === rowId);
      if (pos === -1) return;
      moveTo(rowId, pos + delta);
    },
    [classSlots, moveTo]
  );

  /** 選んだ2人のスタート時刻・No.（＝枠）を入れ替える */
  const swapWith = useCallback(
    (rowIdA: string, rowIdB: string) => {
      commit((prev) => {
        const a = prev.find((s) => s.rowId === rowIdA);
        const b = prev.find((s) => s.rowId === rowIdB);
        if (!a || !b) return prev;
        const occA = takeOccupant(a);
        const occB = takeOccupant(b);
        return prev.map((s) => {
          if (s.rowId === rowIdA) return withOccupant(s, occB);
          if (s.rowId === rowIdB) return withOccupant(s, occA);
          return s;
        });
      });
      setSwapAnchor(null);
    },
    [commit]
  );

  /** 出走者を削除し、後続を1つずつ繰り上げて、末尾の枠を取り除く */
  const removeRunner = useCallback(
    (rowId: string) => {
      commit((prev) => {
        const cls = prev.find((s) => s.rowId === rowId)?.className;
        if (!cls) return prev;

        const idxs = prev.reduce<number[]>((acc, s, i) => {
          if (s.className === cls) acc.push(i);
          return acc;
        }, []);
        const from = idxs.findIndex((i) => prev[i].rowId === rowId);
        if (from === -1) return prev;

        const occupants = idxs.map((i) => takeOccupant(prev[i]));
        occupants.splice(from, 1);

        const lastSlotIdx = idxs[idxs.length - 1];
        const next = prev
          .map((s, i) => {
            const k = idxs.indexOf(i);
            if (k === -1 || k >= occupants.length) return s;
            return withOccupant(s, occupants[k]);
          })
          .filter((_, i) => i !== lastSlotIdx);
        return next;
      });
    },
    [commit]
  );

  /** クラス末尾に枠を1つ足す（当日エントリーなど） */
  const appendSlot = useCallback(() => {
    if (!selectedClass) return;
    commit((prev) => {
      const clsSlots = prev.filter((s) => s.className === selectedClass);
      const last = clsSlots[clsSlots.length - 1];
      const lane = parsed?.slots.find((s) => s.className === selectedClass)?.lane ?? '';

      // 直後の時刻は次のクラスが使っていることがあるので、レーンが分かれば、空いている時刻まで進める
      const usedTimes = (lane ? prev.filter((s) => s.lane === lane) : clsSlots)
        .map((s) => timeToMinutes(s.startTime))
        .filter((t): t is number => t !== null)
        .sort((a, b) => a - b);
      const gaps = usedTimes.map((t, i) => t - usedTimes[i - 1]).filter((gap) => gap > 0);
      const interval = gaps.length > 0 ? Math.min(...gaps) : 1;
      let minutes = last ? timeToMinutes(last.startTime) : null;
      if (minutes !== null) {
        do minutes += interval;
        while (usedTimes.includes(minutes));
      }

      // 直後の番号は次のクラスが使っていることがあるので、空いている番号まで進める
      const usedNumbers = new Set(prev.map((s) => s.startNumber));
      let startNumber = last ? last.startNumber + 1 : 0;
      while (usedNumbers.has(startNumber)) startNumber++;

      const newSlot: Slot = {
        ...EMPTY_OCCUPANT,
        rowId: `row-new-${Date.now()}`,
        className: selectedClass,
        startNumber,
        startTime: minutes === null ? '' : minutesToTime(minutes),
        lane,
        affiliation: '-',
      };

      const lastIdx = prev.map((s) => s.className).lastIndexOf(selectedClass);
      const next = [...prev];
      next.splice(lastIdx + 1, 0, newSlot);
      return next;
    });
  }, [selectedClass, commit, parsed]);

  // ------------------------------------------------------------------
  // 検索
  // ------------------------------------------------------------------

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return slots
      .filter(
        (s) =>
          s.name1.toLowerCase().includes(q) ||
          s.name2.toLowerCase().includes(q) ||
          s.affiliation.toLowerCase().includes(q) ||
          s.cardNumber.toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [slots, searchQuery]);

  /** 入れ替えは同じクラスの中だけなので、クラスを変えたら相手選びをやめる */
  const selectClass = useCallback((cls: string) => {
    setSelectedClass(cls);
    setSwapAnchor(null);
  }, []);

  const jumpTo = useCallback((slot: Slot) => {
    if (slot.className !== selectedClass) selectClass(slot.className);
    setHighlightId(slot.rowId);
    setSearchQuery('');
  }, [selectedClass, selectClass]);

  useEffect(() => {
    if (!highlightId) return;
    const el = rowRefs.current[highlightId];
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const timer = setTimeout(() => setHighlightId(null), 2500);
    return () => clearTimeout(timer);
  }, [highlightId, selectedClass]);

  // ------------------------------------------------------------------
  // 変更点の集計
  // ------------------------------------------------------------------

  const changedCount = useMemo(() => {
    if (!parsed) return 0;
    const original = new Map(parsed.slots.map((s) => [s.rowId, s]));
    let changed = 0;
    for (const s of slots) {
      const o = original.get(s.rowId);
      if (!o) {
        changed++;
        continue;
      }
      if (
        o.name1 !== s.name1 ||
        o.name2 !== s.name2 ||
        o.affiliation !== s.affiliation ||
        o.cardNumber !== s.cardNumber ||
        o.startTime !== s.startTime ||
        o.startNumber !== s.startNumber ||
        o.isRental !== s.isRental
      ) {
        changed++;
      }
    }
    return changed + (parsed.slots.length - slots.length > 0 ? parsed.slots.length - slots.length : 0);
  }, [parsed, slots]);

  const isChanged = useCallback(
    (slot: Slot) => {
      if (!parsed) return false;
      const o = parsed.slots.find((s) => s.rowId === slot.rowId);
      if (!o) return true;
      return (
        o.name1 !== slot.name1 ||
        o.name2 !== slot.name2 ||
        o.affiliation !== slot.affiliation ||
        o.cardNumber !== slot.cardNumber ||
        o.startTime !== slot.startTime ||
        o.startNumber !== slot.startNumber ||
        o.isRental !== slot.isRental
      );
    },
    [parsed]
  );

  // ------------------------------------------------------------------
  // 出力
  // ------------------------------------------------------------------

  const problems = useMemo(
    () => (parsed ? findStartListProblems(slots.map((s) => ({ ...s, startArea: '' })), parsed) : []),
    [parsed, slots]
  );

  /** 足した行と時刻を変えた行のうち、ほかの人と同じ時刻になっているところ */
  const timeClashes = useMemo(() => {
    const originalTime = new Map(parsed?.slots.map((s) => [s.rowId, s.startTime]));
    return slots.flatMap((s) => {
      const time = normalizeTime(s.startTime);
      if (!time || originalTime.get(s.rowId) === s.startTime) return [];
      const others = slots
        .filter((o) => o.rowId !== s.rowId && o.lane === s.lane && normalizeTime(o.startTime) === time)
        .map((o) => `${o.className} ${o.name1 || '（氏名なし）'}`)
        .join('、');
      if (!others) return [];
      const who = `${s.className} ${s.name1 || '（氏名なし）'}`;
      const text = s.lane
        ? `${who} の ${time} は、同じ ${s.lane} の ${others} と同じ時刻です。時刻を変えてください。`
        : `${who} の ${time} は、${others} と同じ時刻です。レーンが同じなら、時刻を変えてください。`;
      // レーンかクラスが同じ人との重なりは、problems にも入っている
      const inProblems = slots.some(
        (o) => o.rowId !== s.rowId && normalizeTime(o.startTime) === time && o.lane === s.lane && (s.lane || o.className === s.className)
      );
      return [{ text, inProblems }];
    });
  }, [parsed, slots]);

  const handleProceedToDownload = async () => {
    setShowProblems(true);
    if (!confirmProblems([...problems, ...timeClashes.filter((c) => !c.inProblems).map((c) => c.text)])) return;

    setIsLoading(true);
    try {
      const startList: StartListEntry[] = slots.map((s) => {
        const cardNumber = parseCardNumber(s.cardNumber);
        const isRental = s.isRental || !cardNumber;
        return {
          className: s.className,
          startNumber: s.startNumber,
          name1: s.name1,
          name2: s.name2,
          affiliation: s.affiliation || '-',
          startTime: normalizeTime(s.startTime),
          cardNumber,
          cardNote: isRental ? 'レンタル' : 'マイカード',
          joaNumber: s.joaNumber,
          isRental,
          lane: s.lane,
          startArea: '',
        };
      });

      dispatch({ type: 'SET_START_LIST', payload: startList });
      const outputFiles = await generateOutputFiles(startList, {
        ...state.globalSettings,
        practiceMode: !parsed?.hasStartTime,
        generateStartNumbers: parsed?.hasStartNumber ?? true,
      });
      const correction =
        changedCount > 0
          ? `\r\n修正: ${formatDateTime(new Date())} に、【エントリーリストの修正】で ${changedCount} 件を変えました。\r\n`
          : '';
      const drawRecord = parsed?.drawRecord && parsed.drawRecord + correction;
      dispatch({ type: 'SET_OUTPUT_FILES', payload: { ...outputFiles, drawRecord } });
      dispatch({ type: 'SET_STEP', payload: 'done' });
    } catch (error) {
      dispatch({
        type: 'SET_ERROR',
        payload: `出力するファイルを作れませんでした。内容を確かめて、もう一度【ダウンロード画面へ】を押してください（${errorText(error)}）`,
      });
    } finally {
      setIsLoading(false);
    }
  };

  // ------------------------------------------------------------------
  // 画面
  // ------------------------------------------------------------------

  if (!parsed) {
    return (
      <div className="panel">
        <h2>エントリーリストの修正</h2>
        <p className="lead mb-4">
          作成済みのスタートリストを直します。生成時の .zip、Startlist.csv、Role_Startlist.csv を読み込めます。
        </p>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`dropzone px-4 py-10 ${isDragging ? 'dropzone-active' : ''} ${isLoading ? 'opacity-50' : ''}`}
        >
          <p className="mb-3 text-sm">ZIP / CSV ファイルをドロップ、または</p>
          <label className="btn-secondary cursor-pointer focus-within:ring-2 focus-within:ring-accent-500">
            ファイルを選択
            <input
              type="file"
              accept=".zip,.csv"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) loadFile(file);
                // 直したファイルを、同じ名前のまま選び直せるようにする
                e.target.value = '';
              }}
              disabled={isLoading}
            />
          </label>
          {isLoading && <div className="mt-3 text-sm">読み込み中...</div>}
        </div>

        <div className="mt-5">
          <button
            onClick={() => goToStep('menu')}
            className="btn-secondary"
          >
            ← メニューに戻る
          </button>
        </div>
      </div>
    );
  }

  const swapAnchorSlot = swapAnchor ? slots.find((s) => s.rowId === swapAnchor) : null;

  return (
    <div className="panel">
      <div className="flex items-start justify-between mb-4">
        <div>
          <h2>エントリーリストの修正</h2>
          <p className="num mt-1 text-sm text-gray-700">
            {parsed.fileName} ／ 全 {slots.length}名 ／ {parsed.classes.length}クラス
            {changedCount > 0 && (
              <span className="ml-2 font-medium text-amber-800">変更 {changedCount}件</span>
            )}
          </p>
        </div>
        <button
          onClick={undo}
          disabled={history.length === 0}
          className="btn-secondary"
        >
          ↩ 元に戻す{history.length > 0 ? `（${history.length}）` : ''}
        </button>
      </div>

      {parsed.missingTexts.map((text) => (
        <div key={text} className="notice-warn mb-4">{text}</div>
      ))}

      <div className="mb-4">
        <OutputSettings />
      </div>

      {/* 検索 */}
      <div className="relative mb-4">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="名前・所属・カード番号で全クラスから検索…"
          aria-label="選手の検索"
          className="field w-full"
        />
        {searchResults.length > 0 && (
          <ul className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded border border-gray-300 bg-white shadow-lg">
            {searchResults.map((s) => (
              <li key={s.rowId}>
                <button
                  onClick={() => jumpTo(s)}
                  className="flex w-full items-center gap-3 px-3 py-1.5 text-left text-sm hover:bg-accent-50"
                >
                  <span className="w-20 shrink-0 text-xs text-gray-700">
                    {s.className}
                  </span>
                  <span className="font-medium">{s.name1}</span>
                  <span className="truncate text-gray-600">{s.affiliation}</span>
                  <span className="num ml-auto shrink-0 text-xs text-gray-700">
                    {s.startTime}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* クラス選択 */}
      <div className="mb-4">
        <span className="field-label">クラス</span>
        <div className="flex flex-wrap gap-1">
          {parsed.classes.map((cls) => (
            <button
              key={cls}
              onClick={() => selectClass(cls)}
              aria-pressed={selectedClass === cls}
              className={`num rounded border px-2 py-0.5 text-sm ${
                selectedClass === cls
                  ? 'border-accent-600 bg-accent-600 font-medium text-white'
                  : 'border-gray-300 bg-white hover:bg-gray-100'
              }`}
            >
              {cls} ({slots.filter((s) => s.className === cls).length})
            </button>
          ))}
        </div>
      </div>

      {/* 操作の説明 */}
      <p className="mb-3 text-sm text-gray-700">
        「▲」「▼」「先頭」「最後」「順」は選手だけを動かします。No. と時刻は元の位置に残ります。2人の位置を入れ替えるときは、それぞれの
        ⇄ を押します。入れ替えられるのは、同じクラスの人どうしだけです。
      </p>

      {swapAnchorSlot && (
        <div className="notice-warn mb-3 flex items-center justify-between">
          <span>
            <span className="font-medium">{swapAnchorSlot.name1}</span>（
            {swapAnchorSlot.startTime}）と入れ替える相手の <span className="font-medium">⇄</span>{' '}
            を押してください。相手は、同じ {swapAnchorSlot.className} の人から選びます。
          </span>
          <button
            onClick={() => setSwapAnchor(null)}
            className="btn-secondary btn-sm"
          >
            取り消し
          </button>
        </div>
      )}

      {/* 一覧 */}
      {selectedClass && (
        <div className="overflow-hidden rounded border border-gray-300">
          <div className="max-h-[60vh] overflow-y-auto">
            <table className="data-table w-full table-fixed [&_td]:px-1 [&_th]:px-1.5">
              <thead>
                <tr>
                  <th className="w-10">順</th>
                  <th className="w-[4.5rem]">No.</th>
                  <th className="w-20">時刻</th>
                  <th className="w-24">氏名</th>
                  <th>ふりがな</th>
                  <th>所属</th>
                  <th className="w-[5.5rem]">カード</th>
                  <th className="w-14 !px-0 !text-center">
                    レンタル
                  </th>
                  <th className="w-[14.75rem]">操作</th>
                </tr>
              </thead>
              <tbody>
                {classSlots.map((slot, idx) => {
                  const changed = isChanged(slot);
                  const highlighted = highlightId === slot.rowId;
                  const isAnchor = swapAnchor === slot.rowId;
                  return (
                    <tr
                      key={slot.rowId}
                      ref={(el) => {
                        rowRefs.current[slot.rowId] = el;
                      }}
                      className={
                        highlighted
                          ? 'bg-amber-100'
                          : isAnchor
                          ? 'bg-amber-50'
                          : changed
                          ? 'bg-amber-50/40'
                          : 'hover:bg-gray-50'
                      }
                    >
                      <td className="num !pl-2 text-gray-700">
                        {idx + 1}
                        {changed && <span title="変更あり" className="ml-0.5 text-amber-700">•</span>}
                      </td>
                      <td>
                        <input
                          type="number"
                          aria-label="No."
                          value={slot.startNumber}
                          onChange={(e) =>
                            editField(slot.rowId, 'startNumber', parseInt(e.target.value) || 0)
                          }
                          className="field field-sm num w-full !px-1 !text-[13px]"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          aria-label="時刻"
                          value={slot.startTime}
                          onChange={(e) => editField(slot.rowId, 'startTime', e.target.value)}
                          className="field field-sm num w-full !px-1 !text-[13px]"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          aria-label="氏名"
                          value={slot.name1}
                          onChange={(e) => editField(slot.rowId, 'name1', e.target.value)}
                          className="field field-sm num w-full !px-1 !text-[13px]"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          aria-label="ふりがな"
                          value={slot.name2}
                          title={slot.name2}
                          onChange={(e) => editField(slot.rowId, 'name2', e.target.value)}
                          className="field field-sm num w-full !px-1 !text-[13px]"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          aria-label="所属"
                          value={slot.affiliation}
                          onChange={(e) => editField(slot.rowId, 'affiliation', e.target.value)}
                          className="field field-sm num w-full !px-1 !text-[13px]"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          aria-label="カード番号"
                          value={slot.cardNumber}
                          onChange={(e) => editField(slot.rowId, 'cardNumber', e.target.value)}
                          className="field field-sm num w-full !px-1 !text-[13px]"
                        />
                      </td>
                      <td className="text-center">
                        <input
                          type="checkbox"
                          aria-label="レンタル"
                          checked={slot.isRental}
                          onChange={(e) => editField(slot.rowId, 'isRental', e.target.checked)}
                        />
                      </td>
                      <td>
                        <div className="flex items-center gap-0.5 whitespace-nowrap">
                          <IconButton
                            label="▲"
                            title="1つ前へ（時刻はそのまま、前の人と入れ替え）"
                            disabled={idx === 0}
                            onClick={() => moveBy(slot.rowId, -1)}
                          />
                          <IconButton
                            label="▼"
                            title="1つ後へ"
                            disabled={idx === classSlots.length - 1}
                            onClick={() => moveBy(slot.rowId, 1)}
                          />
                          <IconButton
                            label="先頭"
                            title="クラスの先頭へ"
                            disabled={idx === 0}
                            onClick={() => moveTo(slot.rowId, 0)}
                          />
                          <IconButton
                            label="最後"
                            title="クラスの最後へ"
                            disabled={idx === classSlots.length - 1}
                            onClick={() => moveTo(slot.rowId, classSlots.length - 1)}
                          />
                          <input
                            type="number"
                            min={1}
                            max={classSlots.length}
                            placeholder="順"
                            title="移動先の順番を入力して Enter"
                            onKeyDown={(e) => {
                              if (e.key !== 'Enter') return;
                              const v = parseInt((e.target as HTMLInputElement).value);
                              if (!isNaN(v)) moveTo(slot.rowId, v - 1);
                              (e.target as HTMLInputElement).value = '';
                            }}
                            aria-label="移動先の順番"
                            className="field field-sm num w-10 !px-1 !py-0.5"
                          />
                          <IconButton
                            label="⇄"
                            title={
                              isAnchor
                                ? '入れ替えを取り消す'
                                : swapAnchor
                                ? 'この人と順番（番号と時刻）を入れ替える'
                                : '入れ替えの相手として選ぶ'
                            }
                            active={isAnchor}
                            onClick={() => {
                              if (isAnchor) setSwapAnchor(null);
                              else if (swapAnchor) swapWith(swapAnchor, slot.rowId);
                              else setSwapAnchor(slot.rowId);
                            }}
                          />
                          <IconButton
                            label="×"
                            title="この出走者を削除（以降の人を1つずつ繰り上げ）"
                            danger
                            onClick={() => {
                              if (
                                confirm(
                                  `${slot.name1 || 'この行'} を削除します。\n以降の人の No. と時刻が 1 つずつ前にずれます。公開したあとは使わないでください。欠席の人は、消さずに残します。`
                                )
                              ) {
                                removeRunner(slot.rowId);
                              }
                            }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="border-t border-gray-300 bg-gray-50 px-3 py-1.5">
            <button
              onClick={appendSlot}
              className="btn-link"
            >
              ＋ このクラスの最後に1行追加
            </button>
          </div>
        </div>
      )}

      {timeClashes.filter((c) => !showProblems || !c.inProblems).map(({ text }, i) => (
        <div key={i} className="notice-warn num mt-4">{text}</div>
      ))}

      {showProblems && problems.length > 0 && (
        <div className="notice-warn num mt-4">
          <p className="font-medium">直したほうがよいところが {problems.length} 件あります。</p>
          <div className="mt-1 max-h-32 overflow-y-auto">
            {problems.map((problem, i) => (
              <p key={i}>・{problem}</p>
            ))}
          </div>
        </div>
      )}

      {/* ナビゲーション */}
      <div className="action-bar">
        <button
          onClick={() => {
            if (changedCount === 0 || confirm('変更は破棄されます。よろしいですか？')) {
              setParsed(null);
              setSlots([]);
              setHistory([]);
              setSelectedClass(null);
            }
          }}
          className="btn-secondary"
        >
          ← 別のファイルを選択
        </button>
        <button
          onClick={handleProceedToDownload}
          disabled={isLoading}
          className="btn-primary"
        >
          {isLoading ? '生成中...' : 'ダウンロード画面へ →'}
        </button>
      </div>
    </div>
  );
}

interface IconButtonProps {
  label: string;
  title: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  active?: boolean;
}

function IconButton({ label, title, onClick, disabled, danger, active }: IconButtonProps) {
  const base = 'px-1.5 py-1 text-xs rounded border transition-colors whitespace-nowrap';
  const cls = disabled
    ? 'border-gray-200 bg-gray-50 text-gray-300 cursor-not-allowed'
    : active
    ? 'border-accent-600 bg-accent-600 text-white'
    : danger
    ? 'border-gray-300 text-red-700 hover:bg-red-50'
    : 'border-gray-300 text-gray-700 hover:bg-gray-100';

  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={`${base} ${cls}`}
    >
      {label}
    </button>
  );
}
