import type { ReactNode } from 'react';

const TONES = {
  notice: 'bg-notice-bg text-notice',
  success: 'bg-canvas text-sign-dark',
  danger: 'bg-danger-bg text-danger',
};

type NoticeProps = { tone?: keyof typeof TONES; children: ReactNode };

export const Notice = ({ tone = 'notice', children }: NoticeProps) => (
  <div
    role={tone === 'danger' ? 'alert' : 'status'}
    className={`rounded-lg px-3 py-2 text-sm ${TONES[tone]}`}
  >
    {children}
  </div>
);
