import { useApp } from './context/AppContext';
import MenuScreen from './components/MenuScreen';
import Step0Upload from './components/Step0Upload';
import Step0Edit from './components/Step0Edit';
import Step0Update from './components/Step0Update';
import Step1ClassConfig from './components/Step1ClassConfig';
import Step2AreaLanes from './components/Step2AreaLanes';
import Step3Constraints from './components/Step3Constraints';
import Step4Generate from './components/Step4Generate';
import DoneScreen from './components/DoneScreen';

const allSteps = [
  { id: 'step0', label: 'アップロード', shortLabel: 'Step 0' },
  { id: 'step1', label: 'クラス設定', shortLabel: 'Step 1' },
  { id: 'step2', label: 'スタート設定', shortLabel: 'Step 2' },
  { id: 'step3', label: '制約設定', shortLabel: 'Step 3' },
  { id: 'step4', label: '生成', shortLabel: 'Step 4' },
  { id: 'done', label: 'ダウンロード', shortLabel: 'Done' },
];

function StepIndicator() {
  const { state, goToStep, canProceedToStep } = useApp();

  // 練習会モードではスタート時刻を扱わないため Step 2 を通らない
  const steps = state.globalSettings.practiceMode
    ? allSteps.filter((s) => s.id !== 'step2')
    : allSteps;

  const currentIndex = steps.findIndex((s) => s.id === state.step);

  return (
    <nav aria-label="作業の手順" className="border-b border-gray-300 bg-white">
      <ol className="mx-auto flex max-w-7xl px-4 lg:px-6">
        {steps.map((step, index) => {
          const isActive = index === currentIndex;
          const isCompleted = currentIndex > index;
          const canClick = canProceedToStep(step.id as any);

          return (
            <li key={step.id} className="flex-1">
              <button
                onClick={() => canClick && goToStep(step.id as any)}
                disabled={!canClick}
                aria-current={isActive ? 'step' : undefined}
                className={`flex w-full items-baseline gap-2 border-b-2 px-2 py-2 text-left text-sm transition-colors ${
                  isActive
                    ? 'border-accent-600 font-semibold text-accent-700'
                    : isCompleted
                    ? 'border-accent-200 text-gray-800'
                    : 'border-transparent text-gray-600'
                } ${canClick ? 'hover:bg-gray-100' : 'cursor-not-allowed text-gray-500'}`}
              >
                <span className="whitespace-nowrap text-xs">{step.shortLabel}</span>
                <span className="whitespace-nowrap">{step.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function App() {
  const { state, dispatch } = useApp();

  // 修正画面は、ダウンロード画面から戻れるように、隠すだけで残しておく
  const keepEdit = state.appMode === 'edit' && (state.step === 'step0' || state.step === 'done');

  const renderStep = () => {
    // Menu screen is shown first
    if (state.step === 'menu') {
      return <MenuScreen />;
    }

    // For edit and update modes, show different Step0 component
    if (state.step === 'step0') {
      if (state.appMode === 'edit') {
        return null;
      } else if (state.appMode === 'update') {
        return <Step0Update />;
      }
      return <Step0Upload />;
    }

    switch (state.step) {
      case 'step1':
        return <Step1ClassConfig />;
      case 'step2':
        return <Step2AreaLanes />;
      case 'step3':
        return <Step3Constraints />;
      case 'step4':
        return <Step4Generate />;
      case 'done':
        return <DoneScreen />;
      default:
        return <MenuScreen />;
    }
  };

  // Determine if we should show the step indicator
  // 修正・更新モードには Step 1〜4 が無いので出さない
  const showStepIndicator = state.step !== 'menu' && state.appMode === 'create';

  // Get mode label for header
  const getModeLabel = () => {
    switch (state.appMode) {
      case 'create':
        return 'エントリーリスト作成';
      case 'edit':
        return 'エントリーリスト修正';
      case 'update':
        return 'エントリーリスト更新';
      default:
        return '';
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 text-gray-900">
      <header className="bg-accent-800 text-white">
        <div className="mx-auto flex h-11 max-w-7xl items-center gap-3 px-4 lg:px-6">
          <h1 className="text-base font-semibold">JOY2Mulka</h1>
          <span className="text-sm text-accent-100">
            {state.step === 'menu' ? 'スタートリスト生成ツール' : getModeLabel()}
          </span>
          {state.step !== 'menu' && (
            <button
              onClick={() => {
                if (confirm('メニューに戻ります。読み込んだデータと設定は消えます。よろしいですか？')) {
                  dispatch({ type: 'RESET' });
                }
              }}
              className="ml-auto rounded px-2 py-1 text-sm text-accent-100 hover:bg-accent-700 hover:text-white focus-visible:outline-white"
            >
              メニューに戻る
            </button>
          )}
        </div>
      </header>

      {showStepIndicator && <StepIndicator />}

      <main className="mx-auto max-w-7xl px-4 py-4 lg:px-6">
        {state.error && (
          <div role="alert" className="notice-error mb-4 flex items-start gap-3">
            <span className="min-w-0 break-words">{state.error}</span>
            <button
              onClick={() => dispatch({ type: 'SET_ERROR', payload: null })}
              aria-label="エラー表示を閉じる"
              className="ml-auto rounded px-1 hover:bg-red-100"
            >
              ✕
            </button>
          </div>
        )}

        {keepEdit && (
          <div hidden={state.step !== 'step0'}>
            <Step0Edit />
          </div>
        )}
        {renderStep()}
      </main>
    </div>
  );
}

export default App;
