import React, { useEffect, useRef, useState } from 'react';

interface ScrubNumberInputProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (val: number) => void;
  className?: string;
}

/**
 * Numeric input that lets users freely clear/type new numbers (committing cleanly on Enter/blur
 * or valid keystrokes without snapping mid-edit) AND hold-and-drag vertically to scrub fast!
 */
export const ScrubNumberInput: React.FC<ScrubNumberInputProps> = ({
  value,
  min = -9999,
  max = 9999,
  step = 1,
  onChange,
  className = '',
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const inputRef = useRef<HTMLInputElement>(null);
  const scrubRef = useRef<{
    startX: number;
    startY: number;
    startVal: number;
    moved: boolean;
    pointerId: number;
  } | null>(null);

  useEffect(() => {
    if (!focused) {
      setDraft(String(Number(value.toFixed(2))));
    }
  }, [value, focused]);

  const clampCommit = (rawStr: string) => {
    const parsed = parseFloat(rawStr);
    if (Number.isNaN(parsed)) {
      setDraft(String(Number(value.toFixed(2))));
      return;
    }
    const clamped = Math.max(min, Math.min(max, Number(parsed.toFixed(2))));
    onChange(clamped);
    setDraft(String(clamped));
  };

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode="decimal"
      className={`scrub-number-input ${className}`}
      value={focused ? draft : String(Number(value.toFixed(2)))}
      title="Type a value or hold & drag up/down to scrub"
      onFocus={(e) => {
        setFocused(true);
        setDraft(String(Number(value.toFixed(2))));
        e.target.select();
      }}
      onBlur={() => {
        setFocused(false);
        clampCommit(draft);
      }}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        // Live-update only if it's a valid complete number within bounds so typing never jumps
        if (/^-?\d+(\.\d+)?$/.test(next)) {
          const num = parseFloat(next);
          if (!Number.isNaN(num) && num >= min && num <= max) {
            onChange(Number(num.toFixed(2)));
          }
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          clampCommit(draft);
          inputRef.current?.blur();
        } else if (e.key === 'Escape') {
          setDraft(String(Number(value.toFixed(2))));
          inputRef.current?.blur();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          const mult = e.shiftKey ? 0.25 : 1;
          const next = Math.max(min, Math.min(max, Number((value + step * mult).toFixed(2))));
          onChange(next);
          setDraft(String(next));
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          const mult = e.shiftKey ? 0.25 : 1;
          const next = Math.max(min, Math.min(max, Number((value - step * mult).toFixed(2))));
          onChange(next);
          setDraft(String(next));
        }
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        scrubRef.current = {
          startX: e.clientX,
          startY: e.clientY,
          startVal: value,
          moved: false,
          pointerId: e.pointerId,
        };
      }}
      onPointerMove={(e) => {
        const s = scrubRef.current;
        if (!s) return;
        const dy = s.startY - e.clientY; // drag up = increase
        const dx = Math.abs(e.clientX - s.startX);
        if (!s.moved) {
          if (Math.abs(dy) < 5 || dx > Math.abs(dy)) return;
          s.moved = true;
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          inputRef.current?.blur();
        }
        const mult = e.shiftKey ? 0.25 : e.altKey ? 4 : 1;
        const delta = Math.round(dy / 4) * step * mult;
        const next = Math.max(min, Math.min(max, Number((s.startVal + delta).toFixed(2))));
        onChange(next);
        setDraft(String(next));
      }}
      onPointerUp={(e) => {
        const s = scrubRef.current;
        scrubRef.current = null;
        if (s && s.moved) {
          e.preventDefault();
          inputRef.current?.blur();
        }
      }}
    />
  );
};
