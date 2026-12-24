import { useState, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { errorText, parseCardNumber, readFileWithEncodingDetection } from '../utils/csvParser';
import {
  ImportedStartList,
  confirmProblems,
  findStartListProblems,
  missingItemsTexts,
  outputNameFromFile,
  parseStartListCsv,
  parseStartListTex,
} from '../utils/startListImport';
import {
  generateOutputFiles,
} from '../utils/outputFormatter';
import OutputSettings from './OutputSettings';

interface ParsedFileData extends ImportedStartList {
  classes: string[];
  fileName: string;
  problems: string[];
}

export default function Step0Update() {
  const { state, dispatch, goToStep } = useApp();
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [parsedData, setParsedData] = useState<ParsedFileData | null>(null);

  const parseFile = useCallback(async (file: File) => {
    setIsLoading(true);
    dispatch({ type: 'SET_ERROR', payload: null });
    try {
      const content = await readFileWithEncodingDetection(file);
      let imported: ImportedStartList;

      if (/\.csv$/i.test(file.name)) {
        imported = parseStartListCsv(content);
      } else if (/\.tex$/i.test(file.name)) {
        imported = parseStartListTex(content);
      } else {
        dispatch({ type: 'SET_ERROR', payload: '.csv または .tex ファイルをアップロードしてください' });
        setIsLoading(false);
        return;
      }

      const classes = [...new Set(imported.startList.map(e => e.className))].sort();

      setParsedData({
        ...imported,
        classes,
        fileName: file.name,
        problems: findStartListProblems(imported.startList, imported),
      });

      const outputFolder = outputNameFromFile(file.name);
      const competitionName = imported.competitionName || outputFolder;
      dispatch({
        type: 'SET_GLOBAL_SETTINGS',
        payload: { outputFolder, competitionName, ...(imported.language && { language: imported.language }) },
      });
      setIsLoading(false);
    } catch (error) {
      dispatch({ type: 'SET_ERROR', payload: error instanceof Error ? error.message : 'ファイルを読み込めませんでした' });
      setIsLoading(false);
    }
  }, [dispatch]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);

    const files = Array.from(e.dataTransfer.files);
    const validFile = files.find(f => /\.(csv|tex)$/i.test(f.name));

    if (validFile) {
      parseFile(validFile);
    } else {
      dispatch({ type: 'SET_ERROR', payload: '.csv または .tex ファイルをアップロードしてください' });
    }
  }, [parseFile, dispatch]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && /\.(csv|tex)$/i.test(file.name)) {
      parseFile(file);
    } else if (file) {
      dispatch({ type: 'SET_ERROR', payload: '.csv または .tex ファイルをアップロードしてください' });
    }
    // 直したファイルを、同じ名前のまま選び直せるようにする
    e.target.value = '';
  };

  const handleProceedToDownload = async () => {
    if (!parsedData || !confirmProblems(parsedData.problems)) return;

    setIsLoading(true);
    try {
      // Set start list
      const startList = parsedData.startList.map((e) => ({ ...e, cardNumber: parseCardNumber(e.cardNumber) }));
      dispatch({ type: 'SET_START_LIST', payload: startList });

      // Generate output files (TeX + DOCX)
      const outputFiles = await generateOutputFiles(startList, {
        ...state.globalSettings,
        practiceMode: !parsedData.hasStartTime,
        generateStartNumbers: parsedData.hasStartNumber,
      });
      dispatch({ type: 'SET_OUTPUT_FILES', payload: outputFiles });

      // Directly dispatch step change (bypass canProceedToStep check since state update is async)
      dispatch({ type: 'SET_STEP', payload: 'done' });
    } catch (error) {
      dispatch({
        type: 'SET_ERROR',
        payload: `出力するファイルを作れませんでした。読み込んだファイルを確かめて、もう一度【変換してダウンロード】を押してください（${errorText(error)}）`,
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="panel">
      <h2>エントリーリストの更新</h2>

      {!parsedData ? (
        <>
          <p className="lead mb-4">
            手元で直したスタートリストを読み込み、中身は変えずに全形式のファイルを出力し直します。
          </p>

          {/* Upload Area */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`dropzone px-4 py-10 ${isDragging ? 'dropzone-active' : ''} ${isLoading ? 'opacity-50' : ''}`}
          >
            <p className="mb-3 text-sm">CSV/TeXファイルをドロップ、または</p>
            <label className="btn-secondary cursor-pointer focus-within:ring-2 focus-within:ring-accent-500">
              ファイルを選択
              <input
                type="file"
                accept=".csv,.tex"
                className="sr-only"
                onChange={handleFileChange}
                disabled={isLoading}
              />
            </label>
            {isLoading && (
              <div className="mt-3 text-sm">読み込み中...</div>
            )}
          </div>

          {/* Supported formats */}
          <p className="hint mt-3">
            読み込めるファイル: Startlist.csv、Role_Startlist.csv、Public_Startlist.tex、Role_Startlist.tex
          </p>

          {/* Back button */}
          <div className="mt-5">
            <button
              onClick={() => goToStep('menu')}
              className="btn-secondary"
            >
              ← メニューに戻る
            </button>
          </div>
        </>
      ) : (
        <>
          {/* Preview */}
          <p className="num mt-1 text-sm text-gray-700">
            {parsedData.fileName} ／ {parsedData.startList.length}名 ／ {parsedData.classes.length}クラス
          </p>
          {missingItemsTexts(parsedData).map((text) => (
            <div key={text} className="notice-warn mt-4">{text}</div>
          ))}
          {parsedData.problems.length > 0 && (
            <div className="notice-warn num mt-4">
              <p className="font-medium">直したほうがよいところが {parsedData.problems.length} 件あります。元のファイルを直して、読み込み直してください。</p>
              <div className="mt-1 max-h-32 overflow-y-auto">
                {parsedData.problems.map((problem, i) => (
                  <p key={i}>・{problem}</p>
                ))}
              </div>
            </div>
          )}
          <div className="mt-4">
            <OutputSettings />
          </div>
          <div className="mt-4">
            <h3 className="mb-1.5">読み込み結果 (最初の20件)</h3>
            <div className="overflow-hidden rounded border border-gray-300">
              <div className="max-h-80 overflow-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>クラス</th>
                      <th>No.</th>
                      <th>時刻</th>
                      <th>氏名</th>
                      <th>所属</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsedData.startList.slice(0, 20).map((entry, idx) => (
                      <tr key={idx}>
                        <td>{entry.className}</td>
                        <td className="num">{entry.startNumber}</td>
                        <td className="num">{entry.startTime}</td>
                        <td>{entry.name1}</td>
                        <td>{entry.affiliation}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {parsedData.startList.length > 20 && (
                  <div className="num border-t border-gray-200 py-1.5 text-center text-xs text-gray-600">
                    他 {parsedData.startList.length - 20} 件
                  </div>
                )}
              </div>
            </div>
          </div>

          <p className="mt-4 text-sm">
            <span className="font-medium">クラス:</span> {parsedData.classes.join(', ')}
          </p>
          <p className="hint mt-2">
            出力するファイル: Mulka用CSV、役員用（CSV・TeX・Word）、公開用（TeX・Word）、クラス別人数、役職別リスト
          </p>

          {/* Navigation */}
          <div className="action-bar">
            <button
              onClick={() => setParsedData(null)}
              className="btn-secondary"
            >
              ← 別のファイルを選択
            </button>
            <button
              onClick={handleProceedToDownload}
              className="btn-primary"
            >
              変換してダウンロード →
            </button>
          </div>
        </>
      )}
    </div>
  );
}
