import type { DataSource } from '@wayfinder/shared';

export const SourceLabel = ({ source }: { source: DataSource }) =>
  source === 'simulated' ? (
    <p className="w-fit rounded bg-notice-bg px-2 py-0.5 text-sm font-medium text-notice">
      Simulated data: these places are not real
    </p>
  ) : (
    <p className="text-sm text-muted">{source === 'google' ? 'Google Maps' : '© TomTom'}</p>
  );
