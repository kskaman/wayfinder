import type { DataSource } from '@wayfinder/shared';

export const SourceLabel = ({ source }: { source: DataSource }) =>
  source === 'simulated' ? (
    <p className="w-fit rounded-full bg-notice-bg px-3 py-1 text-sm font-medium text-notice">
      Simulated data: these places are not real
    </p>
  ) : (
    <p className="text-sm text-muted">© TomTom</p>
  );
