import { ArrowRight, History, Navigation, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';

const ROUND = 'grid size-12 shrink-0 place-content-center rounded-full bg-panel shadow-float';

/** Floats over the map. On a wide screen it is as wide as the panel below it. */
const Bar = ({ children }: { children: ReactNode }) => (
  <header className="absolute inset-x-3 top-3 z-20 flex gap-2 lg:top-4 lg:right-auto lg:left-4 lg:w-105">
    {children}
  </header>
);

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-10 items-center rounded-full px-4 text-sm font-semibold ${
    isActive ? 'bg-ink text-white' : 'text-muted hover:text-ink'
  }`;

export const MainBar = () => (
  <Bar>
    <div className="flex h-12 flex-1 items-center justify-between rounded-full bg-panel pr-1 pl-2 shadow-float">
      <span className="flex items-center gap-2 font-semibold">
        <span className="grid size-8 place-content-center rounded-full bg-accent text-white">
          <Navigation aria-hidden="true" className="size-4 fill-current" />
        </span>
        Wayfinder
      </span>
      <nav aria-label="Main" className="flex">
        <NavLink to="/" end className={navLinkClass}>
          Plan
        </NavLink>
        <NavLink to="/history" className={navLinkClass}>
          History
        </NavLink>
      </nav>
    </div>
  </Bar>
);

type TripBarProps = { from?: string; to?: string };

/** For one trip: where it goes, and the ways out. */
export const TripBar = ({ from, to }: TripBarProps) => (
  <Bar>
    <Link to="/" aria-label="Close this trip" className={ROUND}>
      <X aria-hidden="true" className="size-5" />
    </Link>
    <div className="flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-panel px-5 font-semibold shadow-float">
      {from && to ? (
        <>
          <span className="truncate first-letter:uppercase">{from}</span>
          <ArrowRight aria-label="to" className="size-4 shrink-0" />
          <span className="truncate first-letter:uppercase">{to}</span>
        </>
      ) : (
        'Your trip'
      )}
    </div>
    <Link to="/history" aria-label="History" className={ROUND}>
      <History aria-hidden="true" className="size-5" />
    </Link>
  </Bar>
);
