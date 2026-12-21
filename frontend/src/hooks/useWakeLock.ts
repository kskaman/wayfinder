import { useEffect } from 'react';

/**
 * Keeps the screen on while `isOn`. A phone that locks itself stops the page, and the position
 * with it. The browser ends the lock whenever the page is hidden, so it is taken again when the
 * page is back. Where there is no lock, or the browser refuses it, the screen locks as usual.
 */
export function useWakeLock(isOn: boolean) {
  useEffect(() => {
    if (!isOn || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | undefined;
    let isDone = false;

    const take = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try {
        const taken = await navigator.wakeLock.request('screen');
        if (isDone) void taken.release();
        else lock = taken;
      } catch {
        // Refused, for example in power saving mode.
      }
    };

    void take();
    document.addEventListener('visibilitychange', take);
    return () => {
      isDone = true;
      document.removeEventListener('visibilitychange', take);
      void lock?.release();
    };
  }, [isOn]);
}
