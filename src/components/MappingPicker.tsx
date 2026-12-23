import { MAPPING_PRESETS, type MappingPreset } from '../mapping/presets';

type Props = {
  active: MappingPreset | undefined;
  onPick: (p: MappingPreset) => void;
  /** Set once a preset has replaced the patch's own mapping. */
  onUndo?: () => void;
};

/** One tap says what the picture means; the line below says whose idea it was. */
export default function MappingPicker({ active, onPick, onUndo }: Props) {
  return (
    <section data-testid="mapping-presets" className="border-t border-white/10 pt-10">
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-[11px] text-white/40 uppercase tracking-[0.3em] font-black">Picture to Sound</h3>
        {onUndo && (
          <button type="button" onClick={onUndo} className="min-h-11 px-3 -my-3 text-[11px] text-emerald-400 hover:text-white">
            Undo
          </button>
        )}
      </div>
      <div className="bg-white/5 rounded-3xl border border-white/10 p-3 @sm:p-5 space-y-4">
        <div role="radiogroup" aria-label="Picture to sound" className="grid grid-cols-2 @sm:grid-cols-3 gap-2">
          {MAPPING_PRESETS.map(p => (
            <button key={p.id} type="button" role="radio" aria-checked={p === active} onClick={() => onPick(p)}
              className={`min-h-11 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${p === active ? 'bg-emerald-500 border-emerald-500 text-white' : 'bg-white/5 border-white/10 text-white/80 hover:text-white'}`}>
              {p.name}
            </button>
          ))}
        </div>
        <p className="text-xs text-white/80 leading-relaxed" aria-live="polite">
          {active ? active.says : 'This patch has a mapping of its own.'}
        </p>
        {active?.source && (
          <a href={active.source.url} target="_blank" rel="noreferrer" className="inline-flex items-center min-h-11 -my-2 text-xs text-emerald-400 underline underline-offset-4 hover:text-white">
            {active.source.name}
          </a>
        )}
      </div>
    </section>
  );
}
