/**
 * Chromesthesia Analytics Module
 *
 * Typed event functions for Google Analytics (GA4), through src/lib/firebase.ts.
 * Nothing is loaded or sent unless the visitor said yes (src/consent/); until then,
 * and after a later no, every call here does nothing.
 * What is sent is listed for visitors in public/privacy.html: keep the two in step.
 */

import type { Answer } from '../consent/consent';

type Params = Record<string, string | number | boolean>;
export type Sender = {
  event: (name: string, params?: Params) => void;
  user: (properties: Record<string, string>) => void;
  collect: (on: boolean) => void;
};

let sender: Sender | null = null;
let opening: Promise<Sender | null> | null = null;
let allowed = false;
let sessionStartTime: number = 0;
let playbackStartTime: number = 0;
let session: { performanceMode: boolean; voiceCount: number } | null = null;

// ─── Starting and stopping ───────────────────────────────────────

export async function setAnalyticsAnswer(answer: Answer) {
  allowed = answer === 'yes';
  if (!allowed && !opening) return;
  const first = !opening;
  try {
    opening ??= import('./firebase').then(m => m.openAnalytics());
    sender = await opening;
    // The answer may have changed while it loaded.
    sender?.collect(allowed);
  } catch {
    return; // Blocked or offline: the visit goes uncounted.
  }
  if (!first || !allowed) return;
  sessionStartTime = Date.now();
  track('app_loaded');
  sendSessionConfig();
  window.addEventListener('beforeunload', () => {
    track('session_end', { duration_seconds: Math.round((Date.now() - sessionStartTime) / 1000) });
  });
}

// ─── Core Track Function ──────────────────────────────────────────

function track(eventName: string, params?: Params) {
  if (!allowed || !sender) return;
  try {
    sender.event(eventName, params);
  } catch (e) {
    // Never let analytics break the app
  }
}

// ─── Session & Device ─────────────────────────────────────────────

/** Kept when the audio starts, which can be before the visitor says yes. */
export function trackSessionConfig(performanceMode: boolean, voiceCount: number) {
  if (session) return;
  session = { performanceMode, voiceCount };
  sendSessionConfig();
}

function sendSessionConfig() {
  if (!allowed || !sender || !session) return;
  const { performanceMode, voiceCount } = session;
  const tier = voiceCount <= 8 ? 'low' : voiceCount <= 12 ? 'mid' : 'high';
  try {
    sender.user({ device_tier: tier, performance_mode: String(performanceMode) });
  } catch (e) { /* as above */ }
  track('session_config', {
    performance_mode: performanceMode,
    device_tier: tier,
    voice_count: voiceCount,
  });
}

// ─── Media Input ──────────────────────────────────────────────────

export function trackMediaLoaded(mediaType: 'image' | 'video' | 'webcam' | 'procedural', source: 'upload' | 'generated' | 'webcam' | 'youtube' | 'demo') {
  track('media_loaded', { media_type: mediaType, source });
}

/** The first visit (PLAN 24): the demo was played, then how its hints were left. */
export function trackFirstRun(step: 'played' | 'closed' | 'own_media' | 'lucky') {
  track('first_run', { step });
}

export function trackFeelingLucky() {
  track('feeling_lucky');
}

/** A crash (roadmap 1.24): its kind and the error's type. The message may quote what was typed, so it stays in the browser. */
export function trackCrash(kind: string, errorName: string) {
  track('app_crash', { kind, error_name: errorName });
}

// ─── Playback ─────────────────────────────────────────────────────

export function trackPlaybackStart(modules: { synthMatrix: boolean; drone: boolean; sequencer: boolean }) {
  playbackStartTime = Date.now();
  track('playback_start', {
    synth_matrix: modules.synthMatrix,
    drone: modules.drone,
    sequencer: modules.sequencer,
  });
}

export function trackPlaybackStop() {
  const durationSec = playbackStartTime > 0
    ? Math.round((Date.now() - playbackStartTime) / 1000)
    : 0;
  playbackStartTime = 0;
  track('playback_stop', { duration_seconds: durationSec });
}

// ─── Effects ──────────────────────────────────────────────────────

export function trackEffectChange(
  module: 'main' | 'drone' | 'sequencer',
  chain: 'character' | 'movement' | 'diffusion' | 'texture',
  effectId: string
) {
  track('effect_change', { module, chain, effect_id: effectId });
}

export function trackEffectParamChange(
  module: 'main' | 'drone' | 'sequencer',
  chain: 'character' | 'movement' | 'diffusion' | 'texture',
  effectId: string,
  paramId: string
) {
  // Debounced — only track that a param was touched, not every slider tick
  track('effect_param_adjust', { module, chain, effect_id: effectId, param_id: paramId });
}

// ─── Modules ──────────────────────────────────────────────────────

export function trackModuleToggle(module: 'drone' | 'sequencer' | 'visuals' | 'synth_matrix' | 'mixer', enabled: boolean) {
  track('module_toggle', { module, enabled });
}

export function trackPanelOpen(panel: 'settings' | 'manual' | 'mixer' | 'drone' | 'sequencer' | 'visuals' | 'recording' | 'presets') {
  track('panel_open', { panel });
}

// ─── Patches & Presets ────────────────────────────────────────────

export function trackPatchApplied(patchIndex: number, patchName: string) {
  track('patch_applied', { patch_index: patchIndex, patch_name: patchName });
}

export function trackDronePatchApplied(patchIndex: number) {
  track('drone_patch_applied', { patch_index: patchIndex });
}

export function trackSeqPresetApplied(presetIndex: number) {
  track('seq_preset_applied', { preset_index: presetIndex });
}

// ─── Recording ────────────────────────────────────────────────────

export function trackRecordingStart(mode: string, quality: string, resolution: string, capture: string) {
  track('recording_start', { mode, quality, resolution, capture });
}

export function trackBounce(seconds: number) {
  track('bounce_complete', { seconds });
}

export function trackRecordingComplete(durationSeconds: number, mode: string) {
  track('recording_complete', { duration_seconds: durationSeconds, mode });
}

// ─── Scan & Scale ─────────────────────────────────────────────────

export function trackScanPresetChange(presetIndex: number, presetName: string) {
  track('scan_preset_change', { preset_index: presetIndex, preset_name: presetName });
}

export function trackScaleChange(scale: string, rootNote: string) {
  track('scale_change', { scale, root_note: rootNote });
}

// ─── Webcam ───────────────────────────────────────────────────────

export function trackWebcamActivated() {
  track('webcam_activated');
}

// ─── Master Bus FX ────────────────────────────────────────────────

export function trackMasterFxChange(param: 'reverb' | 'compression' | 'saturation' | 'filter', value: number) {
  track('master_fx_change', { param, value: Math.round(value * 100) });
}

// ─── Wave Table / Synth Settings ──────────────────────────────────

export function trackWaveTableChange(waveTable: string) {
  track('wave_table_change', { wave_table: waveTable });
}
