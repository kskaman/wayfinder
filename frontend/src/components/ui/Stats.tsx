import type { LucideIcon } from 'lucide-react';

export type Stat = { icon: LucideIcon; label: string; value: string };

/** Up to three facts side by side, large enough to read at a glance. */
export const Stats = ({ items }: { items: Stat[] }) => (
  <dl className="grid grid-cols-3 gap-3">
    {items.map(({ icon: Icon, label, value }) => (
      <div key={label} className="min-w-0">
        <dt className="flex items-center gap-1.5 text-xs font-medium text-muted uppercase">
          <Icon aria-hidden="true" className="size-3.5 shrink-0" />
          {label}
        </dt>
        <dd className="mt-1 text-lg font-medium tracking-tight tabular-nums">{value}</dd>
      </div>
    ))}
  </dl>
);
