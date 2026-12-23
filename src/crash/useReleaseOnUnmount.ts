import { useEffect, type RefObject } from 'react';

/**
 * Turns the sound and the camera off when the app goes away. Only a crash unmounts it, and
 * neither stops by itself: the oscillators hold their last chord with no Stop button left.
 * The context is closed, not suspended, because watchAudio resumes a suspended one on the
 * next tap. The refs are emptied so that a hot reload in development builds both again.
 */
export function useReleaseOnUnmount(audio: RefObject<AudioContext | null>, camera: RefObject<MediaStream | null>): void {
  useEffect(() => () => {
    camera.current?.getTracks().forEach((t) => t.stop());
    camera.current = null;
    if (audio.current && audio.current.state !== 'closed') void audio.current.close().catch(() => {});
    audio.current = null;
  }, [audio, camera]);
}
