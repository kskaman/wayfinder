import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useWakeLock } from '../src/hooks/useWakeLock';

/** Stands in for the browser's lock, which it ends by itself when the page is hidden. */
function fakeLock() {
  const lock = {
    released: false,
    release: vi.fn(async () => void (lock.released = true)),
  };
  return lock;
}

let locks: ReturnType<typeof fakeLock>[];
let visibility: DocumentVisibilityState;
const request = vi.fn(async () => {
  const lock = fakeLock();
  locks.push(lock);
  return lock;
});

const setVisibility = (state: DocumentVisibilityState) => {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
};
/** Lets the requests that were started finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

const setWakeLock = (wakeLock: unknown) =>
  Object.defineProperty(navigator, 'wakeLock', { value: wakeLock, configurable: true });

beforeEach(() => {
  locks = [];
  visibility = 'visible';
  request.mockClear();
  setWakeLock({ request });
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
});
afterEach(() => {
  setWakeLock(undefined);
  vi.restoreAllMocks();
});

it('keeps the screen on while driving, and lets it go after', async () => {
  const { rerender, unmount } = renderHook(({ isOn }) => useWakeLock(isOn), {
    initialProps: { isOn: true },
  });
  await settle();
  expect(request).toHaveBeenCalledWith('screen');

  rerender({ isOn: false });
  expect(locks[0]!.release).toHaveBeenCalled();
  unmount();
  expect(request).toHaveBeenCalledTimes(1);
});

it('takes the lock again when the page is back in view', async () => {
  renderHook(() => useWakeLock(true));
  await settle();

  // Hidden, the browser ends the lock.
  locks[0]!.released = true;
  setVisibility('hidden');
  await settle();
  expect(request).toHaveBeenCalledTimes(1);

  setVisibility('visible');
  await settle();
  expect(request).toHaveBeenCalledTimes(2);
  // Still in view, so the lock it has is kept.
  setVisibility('visible');
  await settle();
  expect(request).toHaveBeenCalledTimes(2);
});

it('lets go of a lock that arrives after the drive ended', async () => {
  const { unmount } = renderHook(() => useWakeLock(true));
  unmount();
  await settle();
  expect(locks[0]!.release).toHaveBeenCalled();
});

it('does nothing where the browser has no lock, or refuses it', async () => {
  request.mockRejectedValueOnce(new DOMException('Low battery', 'NotAllowedError'));
  renderHook(() => useWakeLock(true));
  await settle();

  setWakeLock(undefined);
  expect(() => renderHook(() => useWakeLock(true))).not.toThrow();
});
