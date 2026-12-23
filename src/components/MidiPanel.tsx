// MIDI controls (PLAN 14b, roadmap 1.43), in the Mixer: connect, where the scanner's notes
// go, the keyboard that picks the key, and which knob moves what.
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { MidiEngine } from '../midi/engine';
import { TARGETS, TARGET_IDS } from '../midi/targets';
import { NOTE_NAMES } from '../lib/perceptual';

const label = 'text-[10px] text-white/80 uppercase font-black tracking-widest';
const value = 'font-mono text-[10px] font-black text-emerald-400';
const hint = 'text-[10px] text-white/40 leading-relaxed';
const select = 'w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 min-h-[44px] text-[11px] text-white outline-none focus:border-emerald-500/50 font-mono font-black';
const button = 'min-h-[44px] px-5 rounded-full text-[10px] font-black uppercase tracking-widest transition-all';

export default function MidiPanel({ midi, compact }: { midi: MidiEngine; compact?: boolean }) {
  useSyncExternalStore(midi.subscribe, midi.snapshot);
  const [playing, setPlaying] = useState(0);
  const on = midi.status === 'on';
  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => setPlaying(midi.notes.sounding), 100);
    return () => window.clearInterval(id);
  }, [on, midi]);

  const { outputs, inputs } = midi;
  const missing = midi.outputName && !outputs.includes(midi.outputName);
  return (
    <section data-testid="midi" className={`bg-white/5 border border-white/10 rounded-3xl ${compact ? 'p-4 space-y-4' : 'p-6 @sm:p-8 space-y-6'}`}>
      <div className="flex items-center justify-between gap-4">
        <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-white/60">MIDI</h3>
        {on && <button onClick={() => midi.disconnect()} className="px-3 -mr-3 text-[10px] font-black uppercase tracking-widest text-white/60 hover:text-white">Disconnect</button>}
      </div>

      {midi.status === 'unsupported' && (
        <p className={hint}>This browser has no MIDI. Safari leaves it out, and so does every browser on an iPhone or iPad. Chrome, Edge and Firefox on a computer have it, and so does Chrome on Android.</p>
      )}

      {(midi.status === 'off' || midi.status === 'asking' || midi.status === 'refused') && (
        <div className="space-y-4">
          <p className={hint}>Play the picture into a DAW or a synth as notes, turn the scan and the effects with a controller's knobs, and pick the key from a keyboard.</p>
          {midi.status === 'refused' && <p role="alert" className="text-[11px] text-amber-300 leading-relaxed">The browser didn't allow MIDI. Allow it in this site's settings (the icon beside the address), then try again.</p>}
          <button onClick={() => void midi.connect()} disabled={midi.status === 'asking'} className={`${button} bg-emerald-500 text-white`}>
            {midi.status === 'asking' ? 'Asking the browser…' : 'Connect MIDI'}
          </button>
        </div>
      )}

      {on && (
        <>
          <div className="space-y-3">
            <div className="flex justify-between items-baseline">
              <span className={label}>Send notes to</span>
              <span data-testid="midi-playing" className={value}>{midi.sending ? `${playing} playing` : 'off'}</span>
            </div>
            <select aria-label="Send notes to" value={midi.outputName} onChange={e => midi.setOutput(e.target.value)} className={select}>
              <option value="" className="bg-[#0a0a0a]">Nothing</option>
              {outputs.map(n => <option key={n} value={n} className="bg-[#0a0a0a]">{n}</option>)}
              {missing && <option value={midi.outputName} className="bg-[#0a0a0a]">{midi.outputName} (unplugged)</option>}
            </select>
            {midi.sending && (
              <select aria-label="Channels" value={midi.notes.mode === 'each' ? 'each' : midi.notes.channel} className={select}
                onChange={e => { if (e.target.value === 'each') midi.setMode('each'); else { midi.setMode('one'); midi.setChannel(Number(e.target.value)); } }}>
                {Array.from({ length: 16 }, (_, i) => <option key={i} value={i} className="bg-[#0a0a0a]">All on channel {i + 1}</option>)}
                <option value="each" className="bg-[#0a0a0a]">A channel per point</option>
              </select>
            )}
            <p className={hint}>
              {!outputs.length ? 'No MIDI output found. To reach a DAW on this computer, turn on a virtual cable first: the IAC Driver on a Mac, loopMIDI on Windows.'
                : !midi.sending ? 'Each of the sixteen scan points plays its note.'
                : midi.notes.mode === 'each' ? 'Sixteen channels, with pitch bend (2 semitones) between the notes. Channel 10 is often drums.'
                : 'Rounded to the nearest note. Mute silences the app and keeps the notes going.'}
            </p>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <span className={label}>Keyboard sets the key</span>
              <p className={`${hint} mt-1`}>
                {midi.key && midi.keys ? `${NOTE_NAMES[midi.key.root]}${midi.key.scale ? ` ${midi.key.scale}` : ''}. ` : ''}
                One key is the root; hold a chord for its scale.
              </p>
            </div>
            <button role="switch" aria-checked={midi.keys} aria-label="Keyboard sets the key" onClick={() => midi.setKeys(!midi.keys)}
              className={`shrink-0 ${button} ${midi.keys ? 'bg-emerald-500 text-white' : 'bg-white/10 text-white/60 border border-white/10'}`}>
              {midi.keys ? 'On' : 'Off'}
            </button>
          </div>

          <div className="space-y-3">
            <div className="flex justify-between items-center gap-4">
              <span className={label}>Knobs</span>
              <button onClick={() => midi.resetBindings()} className="px-3 -mr-3 text-[10px] font-black uppercase tracking-widest text-white/60 hover:text-white">Defaults</button>
            </div>
            <p className={hint}>
              {inputs.length ? `Listening to ${inputs.join(', ')}. ` : 'No controller found. Plug one in and it appears here. '}
              Press a control's button, then move the knob you want for it.
            </p>
            <ul className="grid gap-x-6 @sm:grid-cols-2">
              {TARGET_IDS.map(id => {
                const b = midi.controls.bindings[id], learning = midi.controls.learning === id, own = midi.labelOf(id);
                return (
                  <li key={id} className="flex items-center justify-between gap-2 py-1">
                    <span className="min-w-0 text-[11px] leading-tight text-white/80">
                      {TARGETS[id].label}
                      {own && <span className="block text-[10px] text-white/60">{own}</span>}
                      {!midi.has(id) && <span className="block text-[10px] text-white/60">No effect here</span>}
                      {b && midi.controls.waiting(id) && <span className="block text-[10px] text-amber-300">Turn to its value</span>}
                    </span>
                    <span className="flex shrink-0">
                      <button aria-pressed={learning} aria-label={`Learn a knob for ${TARGETS[id].label}`} onClick={() => midi.learn(learning ? null : id)}
                        className={`px-3 py-1 rounded-full font-mono text-[10px] font-black transition-colors ${learning ? 'bg-amber-400 text-black' : b ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-white/60'}`}>
                        {learning ? 'Move it' : b ? `CC ${b.cc}` : 'Learn'}
                      </button>
                      <button aria-label={`Free ${TARGETS[id].label}`} onClick={() => midi.unbind(id)} className={`text-white/60 hover:text-white ${b ? '' : 'invisible'}`}>✕</button>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}
    </section>
  );
}
