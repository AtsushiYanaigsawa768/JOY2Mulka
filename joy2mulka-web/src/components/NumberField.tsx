import { useState, useEffect } from 'react';

interface Props {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  className?: string;
}

/**
 * 数字の入力欄。入力の途中（空の欄など）では値を変えない。
 * 途中で既定値に戻すと、続けて打った数字がその後ろに付いてしまう。
 */
export default function NumberField({ value, onChange, min = 0, max, className }: Props) {
  const [text, setText] = useState(String(value));

  useEffect(() => {
    setText((prev) => (prev !== '' && Number(prev) === value ? prev : String(value)));
  }, [value]);

  return (
    <input
      type="number"
      min={min}
      max={max}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (/^\d+$/.test(e.target.value) && n >= min && (max === undefined || n <= max)) onChange(n);
      }}
      onBlur={() => setText(String(value))}
      className={className}
    />
  );
}
