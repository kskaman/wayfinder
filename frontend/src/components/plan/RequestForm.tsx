import { useId } from 'react';
import { Button } from '../ui/Button';

type RequestFormProps = {
  label: string;
  placeholder: string;
  submitLabel: string;
  text: string;
  onTextChange: (text: string) => void;
  isPending: boolean;
  /** Why the request cannot be sent yet. */
  blockedReason?: string;
  onSubmit: () => void;
};

export function RequestForm(props: RequestFormProps) {
  const { label, placeholder, submitLabel, text, onTextChange } = props;
  const { isPending, blockedReason, onSubmit } = props;
  const inputId = useId();
  const canSubmit = text.trim().length >= 2 && !isPending && !blockedReason;

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) onSubmit();
      }}
    >
      <label htmlFor={inputId} className="block font-bold">
        {label}
      </label>
      <textarea
        id={inputId}
        value={text}
        onChange={(event) => onTextChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }}
        placeholder={placeholder}
        maxLength={500}
        rows={3}
        className="block w-full resize-none rounded-lg border border-line bg-panel px-3 py-2.5 placeholder:text-muted"
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={!canSubmit}>
          {isPending ? 'Planning…' : submitLabel}
        </Button>
        <p role="status" className="text-sm text-muted">
          {isPending ? 'This can take up to 10 seconds.' : blockedReason}
        </p>
      </div>
    </form>
  );
}
