import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { startSession } from '../../services/session.service';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';

/** Every API call needs the anonymous session, so nothing renders until it exists. */
export function SessionGate({ children }: { children: ReactNode }) {
  const session = useQuery({ queryKey: ['session'], queryFn: startSession, staleTime: Infinity });

  if (session.isSuccess) return children;
  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-4 p-6">
      {session.isError ? (
        <>
          <Notice tone="danger">{session.error.message}</Notice>
          <Button onClick={() => session.refetch()} disabled={session.isFetching}>
            Try again
          </Button>
        </>
      ) : (
        <p className="text-muted">Starting Wayfinder…</p>
      )}
    </main>
  );
}
