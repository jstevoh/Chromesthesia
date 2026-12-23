// A recording that was running when the app crashed (roadmap 1.57). The app saves it as it
// goes; the crash screen, which is all that is left by then, offers it once more in case the
// browser would not download a file nobody tapped for.
import { recordingName } from '../audio/recordingFormats';

export type Take = { url: string; name: string };

let crashed = false, take: Take | null = null;
const listeners = new Set<() => void>();

/** The app is going away with a recording running: its file is one to rescue. */
export const expectTake = () => { crashed = true; };

/** Every finished recording is offered here; only one a crash cut short is kept. */
export function rescueTake(file: Blob): void {
  if (!crashed) return;
  take = { url: URL.createObjectURL(file), name: recordingName(file) }; // kept until the page goes
  listeners.forEach((tell) => tell());
}

export const rescuedTake = () => take;
export const onRescue = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };
