import type { PlanProgress } from '@wayfinder/shared';
import { useId } from 'react';
import { describeProgress } from '../../utils/plan-text';
import { Button } from '../ui/Button';

type RequestFormProps = {
  label: string;
  placeholder: string;
  submitLabel: string;
  text: string;
  onTextChange: (text: string) => void;
  isPending: boolean;
  /** What is being done while the request is pending. */
  progress: PlanProgress;
  /** Why the request cannot be sent yet. */
  blockedReason?: string;
  onSubmit: () => void;
};

export function RequestForm(props: RequestFormProps) {
  const { label, placeholder, submitLabel, text, onTextChange } = props;
  const { isPending, progress, blockedReason, onSubmit } = props;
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
      <label htmlFor={inputId} className="block text-lg font-semibold tracking-tight">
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
        className="block w-full resize-none rounded-2xl border border-transparent bg-soft px-4 py-3 outline-none focus:border-ink focus:bg-panel placeholder:text-muted"
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={!canSubmit}>
          {isPending ? 'Planning…' : submitLabel}
        </Button>
        <p role="status" className="text-sm text-muted">
          {isPending ? describeProgress(progress) : blockedReason}
        </p>
      </div>
    </form>
  );
}
