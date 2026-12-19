import { Outlet } from 'react-router';
import { MainBar } from './TopBar';

export const AppLayout = () => (
  <>
    <MainBar />
    <Outlet />
  </>
);
