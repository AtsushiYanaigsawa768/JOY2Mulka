import { useState, useEffect, useMemo, useRef } from 'react';
import { Entry } from '../types';
import { cardProblem, fillDittoClass, normalizeWhitespace, parseAffiliation, parseCardNumber } from '../utils/csvParser';

/**
 * Simple column mapping for non-JOY entry lists
 * Each row = one entry (no participant grouping)
 */
export interface SimpleColumnMapping {
  class: number | null;
  name1: number | null;
  name2: number | null;
  affiliation: number | null;
  cardNumber: number | null;
  joaNumber: number | null;
  gender: number | null;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (entries: Entry[], rowsWithoutClass: number[], dittoRows: number[]) => void;
  data: string[][];
  columnNames: string[];
  existingEntryCount: number;
}

const FIELD_LABELS: { [key in keyof SimpleColumnMapping]: string } = {
  class: 'クラス',
  name1: '氏名1 (漢字)',
  name2: '氏名2 (かな)',
  affiliation: '所属',
  cardNumber: 'カード番号',
  joaNumber: 'JOA競技者番号',
  gender: '性別',
};

/** クラスが空で読み込まない行の知らせ */
export function skippedRowsText(rows: number[]): string {
  const shown = rows.slice(0, 10).join('、');
  return `${rows.length} 人は、クラスが空なので読み込みません（${shown}${rows.length > 10 ? '、ほか' : ''} 行目）。`;
}

/** クラスが「〃」の行の知らせ */
export function dittoRowsText(rows: number[]): string {
  const shown = rows.slice(0, 10).join('、');
  return `クラスが「〃」の ${rows.length} 行は、上の行と同じクラスにしました（${shown}${rows.length > 10 ? '、ほか' : ''} 行目）。違うときは、元のファイルのクラスを直して、最初から読み込んでください。`;
}

const REQUIRED_FIELDS: (keyof SimpleColumnMapping)[] = ['class', 'name1'];

export default function ColumnMappingModal({
  isOpen,
  onClose,
  onConfirm,
  data,
  columnNames,
  existingEntryCount,
}: Props) {
  const [mapping, setMapping] = useState<SimpleColumnMapping>({
    class: null,
    name1: null,
    name2: null,
    affiliation: null,
    cardNumber: null,
    joaNumber: null,
    gender: null,
  });

  // Auto-detect columns on mount
  useEffect(() => {
    if (columnNames.length === 0) return;

    const newMapping: SimpleColumnMapping = {
      class: null,
      name1: null,
      name2: null,
      affiliation: null,
      cardNumber: null,
      joaNumber: null,
      gender: null,
    };

    // 「カードレンタル」より「カード番号」を優先する
    const exactCard = columnNames.findIndex(
      (col) => normalizeWhitespace(col).normalize('NFKC') === 'カード番号'
    );
    if (exactCard >= 0) newMapping.cardNumber = exactCard;

    columnNames.forEach((col, idx) => {
      const colLower = col.toLowerCase();
      const colNorm = normalizeWhitespace(col).normalize('NFKC'); // 「氏名１」→「氏名1」

      // Class detection
      if (colNorm === 'クラス' || colLower === 'class') {
        if (newMapping.class === null) newMapping.class = idx;
      }
      // Name1 detection
      else if (colNorm === '氏名' || colNorm === '氏名1' || colNorm === '名前' || colLower === 'name' || colLower === 'name1') {
        if (newMapping.name1 === null) newMapping.name1 = idx;
      }
      // Name2 detection
      else if (colNorm === '氏名2' || colNorm === 'ふりがな' || colNorm === 'フリガナ' || colLower === 'name2' || colLower === 'kana') {
        if (newMapping.name2 === null) newMapping.name2 = idx;
      }
      // Affiliation detection
      else if (colNorm === '所属' || colNorm === 'クラブ' || colNorm === 'チーム' || colLower === 'club' || colLower === 'team' || colLower === 'affiliation') {
        if (newMapping.affiliation === null) newMapping.affiliation = idx;
      }
      // Card number detection
      else if (!/レンタル|rental/i.test(colNorm) && (colNorm.includes('カード') || colLower.includes('card') || /(^|[^a-z])si([^a-z]|$)/.test(colNorm.toLowerCase()))) {
        if (newMapping.cardNumber === null) newMapping.cardNumber = idx;
      }
      // JOA number detection
      else if (colNorm.includes('JOA') || colNorm.includes('競技者番号') || colNorm.includes('競技者登録番号') || colLower.includes('joa')) {
        if (newMapping.joaNumber === null) newMapping.joaNumber = idx;
      }
      // Gender detection
      else if (colNorm === '性別' || colLower === 'gender' || colLower === 'sex') {
        if (newMapping.gender === null) newMapping.gender = idx;
      }
    });

    setMapping(newMapping);
  }, [columnNames]);

  // Parse entries based on current mapping
  const { entries: parsedEntries, rowsWithoutClass, dittoRows } = useMemo(() => {
    const entries: Entry[] = [];
    const rowsWithoutClass: number[] = [];
    if (mapping.class === null || mapping.name1 === null) {
      return { entries, rowsWithoutClass, dittoRows: [] };
    }
    const { data: rows, rows: dittoRows } = fillDittoClass(data, mapping.class);

    let entryId = existingEntryCount;

    const safeGet = (row: string[], idx: number | null): string => {
      if (idx === null || idx >= row.length) return '';
      const val = row[idx];
      return val ? normalizeWhitespace(val) : '';
    };

    for (let rowNum = 0; rowNum < rows.length; rowNum++) {
      const row = rows[rowNum];
      if (!row || row.every((cell) => !cell.trim())) {
        continue;
      }

      const className = safeGet(row, mapping.class);
      const name1 = safeGet(row, mapping.name1);

      // Skip rows without required fields
      if (!className || !name1) {
        if (name1) rowsWithoutClass.push(rowNum + 2);
        continue;
      }

      const affiliation = safeGet(row, mapping.affiliation);
      const affiliations = parseAffiliation(affiliation);
      const card = safeGet(row, mapping.cardNumber);

      entries.push({
        id: `entry-${entryId++}`,
        className,
        name1,
        name2: safeGet(row, mapping.name2),
        affiliation: affiliation && affiliation !== '-' ? affiliation : '',
        affiliations,
        cardNumber: parseCardNumber(card),
        unreadCard: cardProblem(card) && card,
        joaNumber: safeGet(row, mapping.joaNumber),
        isRental: card.includes('レンタル'),
        gender: safeGet(row, mapping.gender),
        rowNumber: rowNum + 2, // 1-indexed, after header row
        participantNumber: 1,
      });
    }

    return { entries, rowsWithoutClass, dittoRows: dittoRows.map((i) => i + 2) };
  }, [data, mapping, existingEntryCount]);

  const canConfirm = mapping.class !== null && mapping.name1 !== null && parsedEntries.length > 0;

  const handleFieldChange = (field: keyof SimpleColumnMapping, value: string) => {
    const newVal = value === '' ? null : parseInt(value);
    setMapping((prev) => ({ ...prev, [field]: newVal }));
  };

  // キーボードの操作が、後ろの画面ではなくこの画面に届くようにする
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isOpen) dialogRef.current?.focus();
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4">
      <div ref={dialogRef} tabIndex={-1} onKeyDown={(e) => e.key === 'Escape' && onClose()} role="dialog" aria-modal="true" aria-labelledby="mapping-title" className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-md bg-white shadow-xl outline-none">
        {/* Header */}
        <div className="border-b border-gray-300 px-5 py-3">
          <h2 id="mapping-title">列の指定</h2>
          <p className="lead">各項目に当たる列を選んでください。<span className="text-red-700">*</span> は必須です。</p>
        </div>

        {/* Content */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Column Mapping */}
          <div>
            <div className="grid grid-cols-4 gap-3">
              {(Object.keys(FIELD_LABELS) as (keyof SimpleColumnMapping)[]).map((field) => (
                <label key={field}>
                  <span className="field-label">
                    {FIELD_LABELS[field]}
                    {REQUIRED_FIELDS.includes(field) && <span className="ml-1 text-red-700">*</span>}
                  </span>
                  <select
                    value={mapping[field] ?? ''}
                    onChange={(e) => handleFieldChange(field, e.target.value)}
                    className={`field w-full ${
                      REQUIRED_FIELDS.includes(field) && mapping[field] === null
                        ? '!border-red-600 bg-red-50'
                        : ''
                    }`}
                  >
                    <option value="">-- 未選択 --</option>
                    {columnNames.map((col, idx) => (
                      <option key={idx} value={idx}>
                        {col || `列${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </div>

          {/* Preview */}
          <div>
            <h3 className="mb-2">
              プレビュー
              {parsedEntries.length > 0 && (
                <span className="num ml-2 font-normal text-gray-600">
                  ({parsedEntries.length}件検出)
                </span>
              )}
            </h3>
            {rowsWithoutClass.length > 0 && (
              <div className="notice-warn num mb-2">{skippedRowsText(rowsWithoutClass)}</div>
            )}
            {dittoRows.length > 0 && (
              <div className="notice-warn num mb-2">{dittoRowsText(dittoRows)}</div>
            )}
            {parsedEntries.length === 0 ? (
              <div className="notice-warn">
                {mapping.class === null || mapping.name1 === null
                  ? '「クラス」と「氏名1」の列を選んでください。'
                  : 'クラスと氏名の両方が入っている行がありません。列の選択を確認してください。'}
              </div>
            ) : (
              <div className="overflow-x-auto rounded border border-gray-300 max-h-64 overflow-y-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>クラス</th>
                      <th>氏名1</th>
                      <th>氏名2</th>
                      <th>所属</th>
                      <th>カード</th>
                      <th>JOA</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsedEntries.slice(0, 20).map((entry, i) => (
                      <tr key={i} className="hover:bg-gray-50">
                        <td className="num text-gray-500">{i + 1}</td>
                        <td>{entry.className}</td>
                        <td>{entry.name1}</td>
                        <td>{entry.name2 || '-'}</td>
                        <td className="truncate max-w-32">{entry.affiliation || '-'}</td>
                        <td>{entry.cardNumber || '-'}</td>
                        <td>{entry.joaNumber || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {parsedEntries.length > 20 && (
                  <div className="border-t border-gray-200 p-1.5 text-center text-xs text-gray-600">
                    他 {parsedEntries.length - 20} 件...
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Original Data Preview */}
          <div>
            <h3 className="mb-2">元データ (最初の10行・左から10列)</h3>
            <div className="overflow-x-auto rounded border border-gray-300 max-h-48 overflow-y-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    {columnNames.slice(0, 10).map((col, i) => (
                      <th key={i} className="truncate max-w-32">
                        {col || `列${i + 1}`}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.slice(0, 10).map((row, i) => (
                    <tr key={i} className="hover:bg-gray-50">
                      <td className="num text-gray-500">{i + 1}</td>
                      {row.slice(0, 10).map((cell, j) => (
                        <td key={j} className="truncate max-w-32" title={cell}>
                          {cell || '-'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-gray-300 px-5 py-3">
          <span className="num text-sm text-gray-700">
            {existingEntryCount > 0 && `既存: ${existingEntryCount}件 + `}
            追加: {parsedEntries.length}件
          </span>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="btn-secondary"
            >
              キャンセル
            </button>
            <button
              onClick={() => onConfirm(parsedEntries, rowsWithoutClass, dittoRows)}
              disabled={!canConfirm}
              className="btn-primary"
            >
              読み込む
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
