import { useApp } from '../context/AppContext';
import { AppMode } from '../types';

interface MenuOption {
  mode: AppMode;
  title: string;
  description: string;
  input: string;
}

const menuOptions: MenuOption[] = [
  {
    mode: 'create',
    title: 'エントリーリストの作成',
    description: 'エントリーリストからスタート時刻とゼッケン番号を割り当て、Mulka用・役職用・公開用のスタートリストを作ります。',
    input: 'JOYのエントリーリスト、部内のエントリーリスト（.csv / .xlsx / .xls）',
  },
  {
    mode: 'edit',
    title: 'エントリーリストの修正',
    description: '作成済みのスタートリストを読み込み、出走順の入れ替え、選手の追加・削除、カード番号などの修正をします。',
    input: '生成時の .zip、Startlist.csv、Role_Startlist.csv',
  },
  {
    mode: 'update',
    title: 'エントリーリストの更新',
    description: '手元で直したスタートリストを読み込み、中身は変えずに全形式のファイルを出力し直します。',
    input: 'Startlist.csv、Role_Startlist.csv、Public_Startlist.tex、Role_Startlist.tex',
  },
];

export default function MenuScreen() {
  const { dispatch } = useApp();

  const handleSelectMode = (mode: AppMode) => {
    dispatch({ type: 'SET_APP_MODE', payload: mode });
    dispatch({ type: 'SET_STEP', payload: 'step0' });
  };

  return (
    <div className="mx-auto max-w-3xl pt-6">
      <h2 className="mb-3">作業を選んでください</h2>
      <ul className="divide-y divide-gray-200 overflow-hidden rounded-md border border-gray-300 bg-white">
        {menuOptions.map((option) => (
          <li key={option.mode}>
            <button
              onClick={() => handleSelectMode(option.mode)}
              className="group flex w-full items-center gap-6 px-5 py-4 text-left transition-colors hover:bg-accent-50 focus-visible:-outline-offset-2"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold text-accent-700">{option.title}</span>
                <span className="mt-1 block text-sm text-gray-800">{option.description}</span>
                <span className="mt-1.5 block text-xs text-gray-600">読み込むファイル: {option.input}</span>
              </span>
              <svg
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-gray-400 group-hover:text-accent-600"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
