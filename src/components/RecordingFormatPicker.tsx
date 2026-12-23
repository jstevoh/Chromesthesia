// The format buttons in Recording Settings (PLAN 9): only what this browser can make,
// each named for what the file is.
import { pickFormat, type RecordingFormat } from '../audio/recordingFormats';

type Props = {
  title: string;
  formats: RecordingFormat[];
  value: string;
  onChange: (id: string) => void;
};

export default function RecordingFormatPicker({ title, formats, value, onChange }: Props) {
  const chosen = pickFormat(formats, value);
  return (
    <div className="space-y-2">
      <label className="text-[10px] font-bold uppercase tracking-widest text-white/40">{title}</label>
      <div className="grid grid-cols-2 gap-2">
        {formats.map(f => (
          <button
            key={f.id}
            onClick={() => onChange(f.id)}
            aria-pressed={f === chosen}
            className={`px-3 py-2 rounded-lg border text-[10px] font-bold uppercase transition-all ${
              f === chosen
                ? 'bg-emerald-500 text-white border-emerald-500 shadow-lg'
                : 'border-white/10 text-white/40 hover:border-white/20'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>
      {formats.length === 0 && (
        <p className="text-[10px] text-white/60 leading-relaxed">This browser can't record this. Try Audio, or another browser.</p>
      )}
      {chosen && chosen.mimeType === null && (
        <p className="text-[10px] text-white/60 leading-relaxed">Lossless: the exact sound you hear, about 17 MB a minute. Opens in any music app.</p>
      )}
    </div>
  );
}
