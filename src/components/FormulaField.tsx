import React, { useEffect, useId, useRef, useState } from 'react';

interface FormulaFieldProps {
  label: string;
  value: string;
  onChange: (text: string) => void;
  /** Why this formula isn't the one playing, or null when it is. */
  error: string | null;
}

/** How long typing must pause before a formula is tried, in ms. */
const SETTLE = 400;

/** One axis of the Mathematical Path Editor, with what is wrong with its formula under it. The
 * text is handed on once typing pauses, so the scan doesn't jump to what a half-typed
 * formula happens to mean: `w` on the way to `width` is a formula too. */
const FormulaField: React.FC<FormulaFieldProps> = ({ label, value, onChange, error }) => {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null); // null when not typing
  const pending = useRef<{ text: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const send = useRef(onChange);
  send.current = onChange;

  const settle = () => {
    if (!pending.current) return;
    clearTimeout(pending.current.timer);
    const { text } = pending.current;
    pending.current = null;
    setDraft(null);
    send.current(text);
  };
  const type = (text: string) => {
    if (pending.current) clearTimeout(pending.current.timer);
    setDraft(text);
    pending.current = { text, timer: setTimeout(settle, SETTLE) };
  };

  // A patch or preset loaded while typing wins over the half-typed text.
  useEffect(() => {
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = null;
    setDraft(null);
  }, [value]);
  // Closing the panel mid-pause keeps what was typed.
  useEffect(() => () => settle(), []);

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-[10px] text-white/40 font-mono block font-black tracking-widest">{label}</label>
      <textarea
        id={id}
        value={draft ?? value}
        onChange={(e) => type(e.target.value)}
        onBlur={settle}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`w-full bg-white/5 border rounded-xl p-4 font-mono text-xs text-white outline-none h-24 resize-none font-medium ${error ? 'border-amber-300/60 focus:border-amber-300' : 'border-white/10 focus:border-emerald-500/50'}`}
      />
      {error && (
        <p id={`${id}-error`} role="status" className="text-xs leading-relaxed text-amber-200 break-words">
          {error}. The last working formula is still playing.
        </p>
      )}
    </div>
  );
};

export default FormulaField;
