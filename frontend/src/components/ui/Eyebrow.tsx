import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

type EyebrowProps = { icon: LucideIcon; className?: string; children: ReactNode };

/** The small label above a fact. */
export const Eyebrow = ({ icon: Icon, className = 'text-muted', children }: EyebrowProps) => (
  <p className={`flex items-center gap-1.5 text-xs font-medium uppercase ${className}`}>
    <Icon aria-hidden="true" className="size-3.5 shrink-0" />
    {children}
  </p>
);
