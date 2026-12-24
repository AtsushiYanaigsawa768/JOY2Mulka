import { useApp } from '../context/AppContext';
import { checkConflicts } from '../utils/startlistGenerator';
import { downloadOutputFile, downloadAllAsZip, downloadFile, prefixedFileName, SingleFileKey } from '../utils/fileDownloader';

type FileKey = SingleFileKey;

interface FileInfo {
  key: FileKey;
  name: string;
  description: string;
  /** 使うときに気を付けること */
  notes?: string[];
}

export default function DoneScreen() {
  const { state, dispatch, goToStep } = useApp();

  const files: FileInfo[] = [
    {
      key: 'mulkaCsv',
      name: 'Startlist.csv',
      description: 'Mulka用スタートリスト（取り込み用）',
      notes: [
        'ファイル名は、「(1)」も付かない Startlist.csv のままにしてください。違う名前だと、Mulka2 は何も知らせずに読み飛ばします。',
        'Mulka2 でカード番号を割り当てたあとは、このファイル全体をもう一度読み込まないでください。割り当てた番号が消えます。当日に直すときは、Mulka2 の【スタートリスト追加/差しかえ】で【現在のリストを出力】を押し、直す人の行だけを、すべての列を埋めて残し、Excel の「CSV（コンマ区切り）」で保存して読み込みます。',
      ],
    },
    {
      key: 'roleCsv',
      name: 'Role_Startlist.csv',
      description: '役員用スタートリスト（チェックイン欄付き）',
    },
    {
      key: 'publicTex',
      name: 'Public_Startlist.tex',
      description: '公開用スタートリスト（LaTeX）',
    },
    {
      key: 'roleTex',
      name: 'Role_Startlist.tex',
      description: '役員用スタートリスト（ふりがな付きLaTeX）',
    },
    {
      key: 'publicDocx',
      name: 'Public_Startlist.docx',
      description: '公開用スタートリスト（Word形式）',
    },
    {
      key: 'roleDocx',
      name: 'Role_Startlist.docx',
      description: '役員用スタートリスト（ふりがな付きWord形式）',
    },
    {
      key: 'classSummaryCsv',
      name: 'Class_Summary.csv',
      description: 'クラス別の人数',
    },
    ...(state.outputFiles?.drawRecord
      ? [
          {
            key: 'drawRecord' as const,
            name: 'Draw_Record.txt',
            description: '抽選の記録（役員用。シード、クラスの分け方、レーン、早め・遅め・近めの指定）',
          },
        ]
      : []),
  ];

  const handleDownload = (fileKey: FileKey) => {
    if (state.outputFiles) {
      downloadOutputFile(fileKey, state.outputFiles, state.globalSettings);
    }
  };

  const handleDownloadAll = async () => {
    if (state.outputFiles) {
      await downloadAllAsZip(state.outputFiles, state.globalSettings);
    }
  };

  // Calculate stats
  const totalEntries = state.startList.length;
  const classCount = new Set(state.startList.map((e) => e.className)).size;
  const laneCount = state.startAreas.reduce((sum, a) => sum + a.lanes.length, 0);

  // 修正・更新では、読み込んだファイルの問題を前の画面で知らせている
  const duplicates =
    state.appMode === 'create' && state.globalSettings.generateStartNumbers
      ? checkConflicts(state.startList, new Set()).filter((c) => c.type === 'duplicate-number').length
      : 0;

  return (
    <div className="panel">
      {duplicates > 0 && (
        <div className="notice-error num mb-4">
          重複しているゼッケン番号が {duplicates} 個あります。このファイルは Mulka2 で使わないでください。【← 戻る】で Step 4 の一覧を見て、Step 2 でレーンの番号を変えてください。
        </div>
      )}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2>ダウンロード</h2>
          <p className="num mt-1 text-sm text-gray-700">
            {totalEntries}名 ／ {classCount}クラス
            {state.appMode === 'create' && laneCount > 0 && <> ／ {laneCount}レーン</>}
          </p>
        </div>
        <button onClick={handleDownloadAll} className="btn-primary px-6 py-2">
          すべてをZIPでダウンロード
        </button>
      </div>

      {/* Individual Files */}
      <div className="mt-5">
        <h3 className="mb-1.5">個別ダウンロード</h3>
        <div className="divide-y divide-gray-200 rounded border border-gray-300">
          {files.map((file) => (
            <div
              key={file.key}
              className="flex items-center gap-3 px-3 py-1.5 text-sm hover:bg-gray-50"
            >
              <span className="w-48 shrink-0 font-medium">{file.name}</span>
              <span className="flex-1 text-gray-700">
                {file.description}
                {file.notes?.map((note) => (
                  <span key={note} className="hint mt-0.5 block">{note}</span>
                ))}
              </span>
              <button
                onClick={() => handleDownload(file.key)}
                aria-label={`${file.name}をダウンロード`}
                className="btn-secondary btn-sm"
              >
                ダウンロード
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* 役職別スタートリスト */}
      {(state.outputFiles?.roleVariants?.length || 0) > 0 && (
        <div className="mt-5">
          <h3>役職別スタートリスト</h3>
          <p className="hint mb-1.5 mt-0.5">役職ごとに、選手を探すときの手がかりに合わせて並べ替えた紙です。</p>
          <div className="divide-y divide-gray-200 rounded border border-gray-300">
            {state.outputFiles!.roleVariants.map((variant) => (
              <div
                key={variant.id}
                className="flex items-center justify-between gap-4 px-3 py-1.5 hover:bg-gray-50"
              >
                <div>
                  <div className="text-sm font-medium">
                    {variant.title}
                  </div>
                  <div className="hint">{variant.purpose}</div>
                </div>
                <div className="flex gap-2 flex-shrink-0">
                  <button
                    onClick={() =>
                      downloadFile(
                        variant.tex,
                        prefixedFileName(state.globalSettings, `${variant.fileBase}.tex`),
                        'text/x-tex'
                      )
                    }
                    className="btn-secondary btn-sm"
                  >
                    .tex
                  </button>
                  <button
                    onClick={() =>
                      downloadFile(
                        variant.csv,
                        prefixedFileName(state.globalSettings, `${variant.fileBase}.csv`),
                        'text/csv'
                      )
                    }
                    className="btn-secondary btn-sm"
                  >
                    .csv
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Output Preview */}
      <div className="mt-5">
        <h3 className="mb-1.5">出力プレビュー</h3>
        <div className="grid grid-cols-[2fr_1fr] gap-4">
          {/* Mulka CSV Preview */}
          <div className="overflow-hidden rounded border border-gray-300">
            <div className="border-b border-gray-300 bg-gray-100 px-3 py-1.5 text-xs font-semibold">Startlist.csv</div>
            <div className="p-3 max-h-48 overflow-auto">
              <pre className="whitespace-pre font-mono text-xs text-gray-800">
                {state.outputFiles?.mulkaCsv.slice(0, 1000)}
                {(state.outputFiles?.mulkaCsv.length || 0) > 1000 && '\n...'}
              </pre>
            </div>
          </div>

          {/* Class Summary Preview */}
          <div className="overflow-hidden rounded border border-gray-300">
            <div className="border-b border-gray-300 bg-gray-100 px-3 py-1.5 text-xs font-semibold">Class_Summary.csv</div>
            <div className="p-3 max-h-48 overflow-auto">
              <pre className="whitespace-pre font-mono text-xs text-gray-800">
                {state.outputFiles?.classSummaryCsv}
              </pre>
            </div>
          </div>
        </div>
      </div>

      {/* LaTeX Instructions */}
      <div className="mt-5">
        <h3>LaTeX / Word ファイルについて</h3>
        <p className="mt-1 text-sm text-gray-700">
          .tex は LuaLaTeX でコンパイルします（例:{' '}
          <code className="rounded bg-gray-100 px-1 font-mono text-xs">lualatex Public_Startlist.tex</code>
          ）。ltjsarticle と luatexja-ruby が要ります。.docx は Word か LibreOffice で開けます。
          中国語や韓国語の文字、絵文字は、.tex から作った PDF に出ないことがあります。そのときは .docx を使ってください。
        </p>
      </div>

      {/* Actions */}
      <div className="action-bar">
        <button
          onClick={() => goToStep(state.appMode === 'create' ? 'step4' : 'step0')}
          className="btn-secondary"
        >
          {state.appMode === 'create' ? '← 戻る' : state.appMode === 'edit' ? '← 修正に戻る' : '← 別のファイルを選択'}
        </button>
        <button
          onClick={() => {
            if (confirm('読み込んだデータと設定を消して、最初から作成します。よろしいですか？')) {
              dispatch({ type: 'RESET' });
              dispatch({ type: 'SET_STEP', payload: 'step0' });
            }
          }}
          className="btn-secondary"
        >
          新規作成
        </button>
      </div>
    </div>
  );
}
