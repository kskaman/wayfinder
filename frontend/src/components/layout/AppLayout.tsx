import { NavLink, Outlet } from 'react-router';

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-11 items-center border-b-2 px-1 font-medium ${
    isActive ? 'border-white' : 'border-transparent opacity-85 hover:opacity-100'
  }`;

export const AppLayout = () => (
  <div className="flex min-h-dvh flex-col lg:h-dvh">
    <header className="flex items-center justify-between bg-sign px-4 py-1 text-white sm:px-6">
      <span className="text-lg font-bold">Wayfinder</span>
      <nav aria-label="Main" className="flex gap-5">
        <NavLink to="/" end className={navLinkClass}>
          Plan
        </NavLink>
        <NavLink to="/history" className={navLinkClass}>
          History
        </NavLink>
      </nav>
    </header>
    <Outlet />
  </div>
);
