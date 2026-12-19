import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

const TONES = {
  good: 'bg-good-bg text-good',
  danger: 'bg-danger-bg text-danger',
  accent: 'bg-accent-soft text-accent-text',
  neutral: 'bg-soft text-muted',
};

type ChipProps = { tone: keyof typeof TONES; icon?: LucideIcon; children: ReactNode };

export const Chip = ({ tone, icon: Icon, children }: ChipProps) => (
  <p
    className={`flex w-fit items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold ${TONES[tone]}`}
  >
    {Icon && <Icon aria-hidden="true" className="size-4 shrink-0" />}
    {children}
  </p>
);
