import { useApp } from '../context/AppContext';
import { GlobalSettings, TexTemplate } from '../types';
import { TEX_TEMPLATES } from '../utils/outputFormatter';

/** 修正・更新の画面で使う、大会名とファイル名と体裁の欄 */
export default function OutputSettings() {
  const { state, dispatch } = useApp();
  const { competitionName, outputFolder, texTemplate } = state.globalSettings;
  const update = (payload: Partial<GlobalSettings>) => dispatch({ type: 'SET_GLOBAL_SETTINGS', payload });

  return (
    <div className="grid grid-cols-3 gap-4">
      <label>
        <span className="field-label">大会名（表題）</span>
        <input
          type="text"
          value={competitionName}
          onChange={(e) => update({ competitionName: e.target.value })}
          className="field w-full"
          placeholder="例：第30回〇〇大会"
        />
      </label>
      <label>
        <span className="field-label">出力フォルダ名（ZIP とファイルの名前）</span>
        <input
          type="text"
          value={outputFolder}
          onChange={(e) => update({ outputFolder: e.target.value })}
          className="field w-full"
          placeholder="空なら大会名"
        />
      </label>
      <label>
        <span className="field-label">.tex と .docx の体裁</span>
        <select
          value={texTemplate}
          onChange={(e) => update({ texTemplate: e.target.value as TexTemplate })}
          className="field w-full"
        >
          {TEX_TEMPLATES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
