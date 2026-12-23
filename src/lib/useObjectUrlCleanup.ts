import { useEffect } from 'react';

/**
 * Lets go of an uploaded file once its object URL is no longer the one shown (PLAN item
 * 10). Data URLs, such as the generated art, are left alone.
 */
export function useObjectUrlCleanup(url: string | null): void {
  useEffect(() => {
    if (!url?.startsWith('blob:')) return;
    return () => URL.revokeObjectURL(url);
  }, [url]);
}
