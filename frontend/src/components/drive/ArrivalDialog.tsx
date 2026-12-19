import { useEffect, useRef } from 'react';
import { Button } from '../ui/Button';

type ArrivalDialogProps = { label: string; onDone: () => void; onNotYet: () => void };

/** Asks whether a stop is done. Driving away answers it too, so nobody has to tap while moving. */
export function ArrivalDialog({ label, onDone, onNotYet }: ArrivalDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="arrival-title"
      aria-describedby="arrival-text"
      onClose={onNotYet}
      className="mx-auto mt-auto mb-4 w-[calc(100%-2rem)] max-w-sm rounded-sheet bg-panel p-6 text-ink shadow-float backdrop:bg-ink/40 sm:mb-auto"
    >
      <h2 id="arrival-title" className="text-2xl font-semibold break-words">
        You have reached {label}
      </h2>
      <p id="arrival-text" className="mt-2 text-muted">
        Mark this stop done when you are ready to go on. If you just drive away, it is marked for
        you.
      </p>
      <div className="mt-6 grid gap-2">
        <Button variant="go" onClick={onDone}>
          Mark done and continue
        </Button>
        <Button variant="secondary" onClick={onNotYet}>
          Not yet
        </Button>
      </div>
    </dialog>
  );
}
