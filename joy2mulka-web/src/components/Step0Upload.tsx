import { useState, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import {
  parseCSVFile,
  parseXLSXFile,
  readFileWithEncodingDetection,
  detectColumnMapping,
  fillDittoClass,
  findRowsWithoutClass,
  parseEntries,
} from '../utils/csvParser';
import { Entry } from '../types';
import ColumnMappingModal, { dittoRowsText, skippedRowsText } from './ColumnMappingModal';

/**
 * Parse CSV/XLSX file with single header row (for non-JOY entry lists)
 */
async function parseSimpleFile(file: File): Promise<{
  data: string[][];
  columnNames: string[];
}> {
  let rows: string[][];

  if (/\.xlsx?$/i.test(file.name)) {
    const XLSX = await import('xlsx');
    const buffer = await file.arrayBuffer();
    const data = new Uint8Array(buffer);
    const workbook = XLSX.read(data, { type: 'array' });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    rows = rows.map((row: unknown[]) => row.map((cell) => String(cell)));
  } else {
    const Papa = await import('papaparse');
    const text = await readFileWithEncodingDetection(file);
    const result = Papa.default.parse<string[]>(text, {
      header: false,
      skipEmptyLines: false,
    });
    rows = result.data;
  }

  if (rows.length < 2) {
    throw new Error('ファイルに、1 行目の見出しと、2 行目からのデータが必要です');
  }

  const columnNames = rows[0].map((cell) => String(cell).trim());
  const data = rows.slice(1);

  return { data, columnNames };
}

export default function Step0Upload() {
  const { state, dispatch, goToStep } = useApp();
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [preview, setPreview] = useState<string[][] | null>(null);

  /** 読み込んだファイルについての知らせ（クラスが空の行、「〃」の行、二重の読み込み） */
  const [loadNotes, setLoadNotes] = useState<string[]>([]);
  const [fileName, setFileName] = useState('');

  // Modal state for non-JOY column mapping
  const [showMappingModal, setShowMappingModal] = useState(false);
  const [pendingFileData, setPendingFileData] = useState<{
    data: string[][];
    columnNames: string[];
  } | null>(null);

  /** すでに読み込んだ人に newEntries を足す。気を付けることがあれば知らせる */
  const addEntries = useCallback((name: string, newEntries: Entry[], rowsWithoutClass: number[], dittoRows: number[]) => {
    const key = (e: Entry) => `${e.className}\t${e.name1}`;
    const loaded = new Set(state.entries.map(key));
    const repeated = newEntries.filter((e) => loaded.has(key(e))).length;
    const notes: string[] = [];
    if (rowsWithoutClass.length > 0) notes.push(`${name}：${skippedRowsText(rowsWithoutClass)}`);
    if (dittoRows.length > 0) notes.push(`${name}：${dittoRowsText(dittoRows)}`);
    if (repeated > 0) {
      notes.push(`${name}：${repeated} 人は、すでに読み込んだ人と氏名とクラスが同じです。同じファイルを 2 回読み込んだときは、「メニューに戻る」を押して、最初からやり直してください。`);
    }
    setLoadNotes((prev) => [...prev, ...notes]);

    // Merge with existing entries using MERGE_ENTRIES action
    // This ensures reducer uses latest state (avoids stale closure issue)
    dispatch({ type: 'MERGE_ENTRIES', payload: newEntries });
  }, [state.entries, dispatch]);

  const handleFile = useCallback(async (file: File) => {
    setIsLoading(true);
    setFileName(file.name);
    dispatch({ type: 'SET_ERROR', payload: null });

    try {
      let result;
      if (/\.xlsx?$/i.test(file.name)) {
        result = await parseXLSXFile(file);
      } else {
        result = await parseCSVFile(file);
      }

      // Auto-detect column mapping
      const mapping = detectColumnMapping(result.header, result.columnNames);

      // Check if mapping has required columns (class and at least one participant name1)
      const hasClassColumn = mapping.class !== null;
      const hasParticipantName = Object.values(mapping.participants).some(p => p.name1 !== null);
      const hasValidMapping = hasClassColumn && hasParticipantName;

      // 「1人目」などの見出しがなければヘッダーは1行。2行目は選手なので読み直す
      const fallback = Object.keys(mapping.participants).length > 0
        ? { data: result.data, columnNames: result.columnNames }
        : await parseSimpleFile(file);

      if (!hasValidMapping) {
        // Fall back to manual column mapping (show modal)
        console.log('JOY format detection failed, falling back to manual mapping');
        setPendingFileData(fallback);
        setShowMappingModal(true);
        setIsLoading(false);
        return;
      }

      // Parse entries with detected mapping
      const { data, rows: dittoRows } = fillDittoClass(result.data, mapping.class);
      const entries = parseEntries(data, mapping);

      // If no entries parsed, also fall back to manual mapping
      if (entries.length === 0) {
        console.log('No entries parsed with JOY format, falling back to manual mapping');
        setPendingFileData(fallback);
        setShowMappingModal(true);
        setIsLoading(false);
        return;
      }

      // Success - store data and entries
      dispatch({
        type: 'SET_RAW_DATA',
        payload: {
          data: result.data,
          header: result.header,
          columnNames: result.columnNames,
        },
      });
      dispatch({ type: 'SET_COLUMN_MAPPING', payload: mapping });

      addEntries(
        file.name,
        entries,
        findRowsWithoutClass(data, mapping),
        dittoRows.map((i) => i + 3)
      );

      // Set preview
      setPreview(result.data.slice(0, 50));
    } catch (error) {
      console.error('Error parsing file:', error);
      dispatch({
        type: 'SET_ERROR',
        payload: error instanceof Error ? error.message : 'ファイルの読み込みに失敗しました',
      });
    } finally {
      setIsLoading(false);
    }
  }, [dispatch, addEntries]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);

    const files = e.dataTransfer.files;
    if (files.length > 0) {
      handleFile(files[0]);
    }
  }, [handleFile]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      handleFile(files[0]);
    }
    e.target.value = '';
  }, [handleFile]);

  // Handler for non-JOY entry list (opens modal for column mapping)
  const handleOtherFile = useCallback(async (file: File) => {
    setIsLoading(true);
    setFileName(file.name);
    dispatch({ type: 'SET_ERROR', payload: null });

    try {
      const result = await parseSimpleFile(file);
      setPendingFileData(result);
      setShowMappingModal(true);
    } catch (error) {
      console.error('Error parsing file:', error);
      dispatch({
        type: 'SET_ERROR',
        payload: error instanceof Error ? error.message : 'ファイルの読み込みに失敗しました',
      });
    } finally {
      setIsLoading(false);
    }
  }, [dispatch]);

  const handleOtherFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      handleOtherFile(files[0]);
    }
    // Reset input to allow selecting the same file again
    e.target.value = '';
  }, [handleOtherFile]);

  const handleMappingConfirm = useCallback((newEntries: Entry[], rowsWithoutClass: number[], dittoRows: number[]) => {
    addEntries(fileName, newEntries, rowsWithoutClass, dittoRows);

    setShowMappingModal(false);
    setPendingFileData(null);
  }, [fileName, addEntries]);

  const handleMappingClose = useCallback(() => {
    setShowMappingModal(false);
    setPendingFileData(null);
  }, []);

  const canProceed = state.entries.length > 0;

  return (
    <div className="panel">
      <h2 className="mb-3">Step 0: エントリーリストのアップロード</h2>

      {/* File Upload Section */}
      <div className="grid grid-cols-2 gap-4">
        {/* JOY Entry List Upload */}
        <div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          className={`dropzone ${isDragging ? 'dropzone-active' : ''} ${isLoading ? 'opacity-50' : ''}`}
        >
          <input
            type="file"
            id="file-input-joy"
            accept=".csv,.xlsx,.xls"
            onChange={handleFileInput}
            className="sr-only"
            disabled={isLoading}
          />
          <label htmlFor="file-input-joy" className="block cursor-pointer px-4 py-5">
            <div className="flex flex-col items-center">
              {isLoading ? (
                <p className="text-gray-600">読み込み中...</p>
              ) : (
                <>
                  <p className="text-sm font-semibold text-accent-700">JOYエントリーリスト</p>
                  <p className="mt-1 text-sm">
                    JOYから出力した .csv / .xlsx をドロップ、またはクリックして選択
                  </p>
                  <p className="hint mt-0.5">列は自動で判別します</p>
                </>
              )}
            </div>
          </label>
        </div>

        {/* Other Entry List Upload */}
        <div
          className={`dropzone ${isLoading ? 'opacity-50' : ''}`}
        >
          <input
            type="file"
            id="file-input-other"
            accept=".csv,.xlsx,.xls"
            onChange={handleOtherFileInput}
            className="sr-only"
            disabled={isLoading}
          />
          <label htmlFor="file-input-other" className="block cursor-pointer px-4 py-5">
            <div className="flex flex-col items-center">
              {isLoading ? (
                <p className="text-gray-600">読み込み中...</p>
              ) : (
                <>
                  <p className="text-sm font-semibold text-accent-700">その他のエントリーリスト</p>
                  <p className="mt-1 text-sm">
                    部内で集めた .csv / .xlsx など。クリックして選択
                  </p>
                  <p className="hint mt-0.5">次の画面で、どの列が氏名やクラスかを指定します</p>
                </>
              )}
            </div>
          </label>
        </div>
      </div>

      {/* Parsing Results */}
      {state.entries.length > 0 && (
        <div className="mt-4">
          <div className="notice-ok num mb-4">
            <div>
              <span>
                {state.entries.length} 件のエントリーを読み込みました（{state.classes.length} クラス）。続けて読み込むと追加されます。
              </span>
            </div>
          </div>

          {loadNotes.map((text, i) => (
            <div key={i} className="notice-warn num mb-4">{text}</div>
          ))}

          {/* Column Mapping Summary */}
          {state.columnMapping && (
            <p className="num mb-4 text-sm text-gray-700">
              判別した列: クラス{' '}
              {state.columnMapping.class != null ? `${state.columnMapping.class + 1}列目` : '見つかりません'}
              ／所属{' '}
              {state.columnMapping.affiliation != null
                ? `${state.columnMapping.affiliation + 1}列目`
                : '見つかりません'}
              ／選手の欄 1行につき{Object.keys(state.columnMapping.participants).length}人分
            </p>
          )}

          {/* Preview Table */}
          {preview && preview.length > 0 && (
            <div className="mb-4">
              <h3 className="mb-1.5">元データ (最初の20行・左から10列)</h3>
              <div className="max-h-56 overflow-auto rounded border border-gray-300">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      {state.columnNamesRow.slice(0, 10).map((col, i) => (
                        <th key={i} className="truncate max-w-32">
                          {col || `列${i + 1}`}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.slice(0, 20).map((row, i) => (
                      <tr key={i} className="hover:bg-gray-50">
                        <td className="num text-gray-500">{i + 1}</td>
                        {row.slice(0, 10).map((cell, j) => (
                          <td key={j} className="whitespace-nowrap truncate max-w-32" title={cell}>
                            {cell || '-'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Class Summary */}
          <div className="mb-4">
            <h3 className="mb-1.5">クラス別人数</h3>
            <ul className="flex flex-wrap gap-1.5 text-sm">
              {state.classes.map((cls) => (
                <li key={cls.name} className="num rounded border border-gray-200 px-2 py-0.5">
                  <span className="font-medium">{cls.name}</span>
                  <span className="ml-1.5 text-gray-600">{cls.count}名</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Global Settings */}
      <div className="mt-5 border-t border-gray-200 pt-4">
        <h3 className="mb-2">大会設定</h3>
        <div className="grid grid-cols-3 gap-4">
          <label>
            <span className="field-label">大会名</span>
            <input
              type="text"
              value={state.globalSettings.competitionName}
              onChange={(e) =>
                dispatch({
                  type: 'SET_GLOBAL_SETTINGS',
                  payload: { competitionName: e.target.value },
                })
              }
              className="field w-full"
              placeholder="例：第30回〇〇大会"
            />
            <span className="hint mt-1 block">スタートリストの表題になります。</span>
          </label>
          <label>
            <span className="field-label">出力フォルダ名</span>
            <input
              type="text"
              value={state.globalSettings.outputFolder}
              onChange={(e) =>
                dispatch({
                  type: 'SET_GLOBAL_SETTINGS',
                  payload: { outputFolder: e.target.value },
                })
              }
              className="field w-full"
              placeholder="空なら大会名"
            />
            <span className="hint mt-1 block">ZIP とファイルの名前に使います。</span>
          </label>
          <label>
            <span className="field-label">言語</span>
            <select
              value={state.globalSettings.language}
              onChange={(e) =>
                dispatch({
                  type: 'SET_GLOBAL_SETTINGS',
                  payload: { language: e.target.value as 'ja' | 'en' },
                })
              }
              className="field w-full"
            >
              <option value="ja">日本語</option>
              <option value="en">English</option>
            </select>
          </label>
        </div>

        {/* 出力モード */}
        <div className="card mt-4 bg-gray-50">
          <h4 className="mb-2 text-sm font-semibold">出力モード</h4>

          <label className="flex cursor-pointer items-start gap-2">
            <input
              type="checkbox"
              checked={state.globalSettings.practiceMode}
              onChange={(e) =>
                dispatch({
                  type: 'SET_GLOBAL_SETTINGS',
                  payload: { practiceMode: e.target.checked },
                })
              }
              className="mt-0.5"
            />
            <span>
              <span className="block text-sm font-medium">
                練習会モード（スタート時刻を割り当てない）
              </span>
              <span className="hint block">
                クラスごとに、エントリーリストの順のまま出力します。Step 2（スタート設定）は飛ばします。
              </span>
            </span>
          </label>

          <label className="flex cursor-pointer items-start gap-2 mt-3">
            <input
              type="checkbox"
              checked={state.globalSettings.generateStartNumbers}
              onChange={(e) =>
                dispatch({
                  type: 'SET_GLOBAL_SETTINGS',
                  payload: { generateStartNumbers: e.target.checked },
                })
              }
              className="mt-0.5"
            />
            <span>
              <span className="block text-sm font-medium">
                ゼッケン番号（スタートナンバー）を生成する
              </span>
              <span className="hint block">
                外すと、どのファイルにも番号の列が付きません。Mulka2 で使うファイルを作るときは、外さないでください。
              </span>
            </span>
          </label>
        </div>
      </div>

      {/* Navigation */}
      <div className="action-bar !justify-end">
        <button
          onClick={() => goToStep('step1')}
          disabled={!canProceed}
          className="btn-primary"
        >
          次へ →
        </button>
      </div>

      {/* Column Mapping Modal for non-JOY files */}
      {pendingFileData && (
        <ColumnMappingModal
          isOpen={showMappingModal}
          onClose={handleMappingClose}
          onConfirm={handleMappingConfirm}
          data={pendingFileData.data}
          columnNames={pendingFileData.columnNames}
          existingEntryCount={state.entries.length}
        />
      )}
    </div>
  );
}
