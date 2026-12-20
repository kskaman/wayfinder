type AcceptUnconfirmedProps = {
  text: string;
  accepted: boolean;
  onChange: (accepted: boolean) => void;
};

/** For something the user has to agree to. A notice alone is easy to overlook. */
export const AcceptUnconfirmed = ({ text, accepted, onChange }: AcceptUnconfirmedProps) => (
  <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl bg-notice-bg px-4 py-3 text-sm text-notice">
    <input
      type="checkbox"
      checked={accepted}
      onChange={(event) => onChange(event.target.checked)}
      className="size-5 shrink-0 accent-ink"
    />
    {text}
  </label>
);
