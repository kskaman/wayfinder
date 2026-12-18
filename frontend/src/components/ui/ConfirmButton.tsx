import { useState } from 'react';
import { Button } from './Button';

type ConfirmButtonProps = {
  label: string;
  confirmLabel: string;
  /** Needed when several buttons share a label, such as one per list row. */
  accessibleLabel?: string;
  disabled?: boolean;
  onConfirm: () => void;
};

/** For actions that cannot be undone: the first press only asks. */
export function ConfirmButton(props: ConfirmButtonProps) {
  const { label, confirmLabel, accessibleLabel = label, disabled, onConfirm } = props;
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <Button
        variant="secondary"
        disabled={disabled}
        aria-label={accessibleLabel}
        onClick={() => setAsking(true)}
      >
        {label}
      </Button>
    );
  }
  return (
    <div className="flex gap-2">
      <Button variant="secondary" autoFocus onClick={() => setAsking(false)}>
        Keep
      </Button>
      <Button
        variant="danger"
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </Button>
    </div>
  );
}
