import type { ReactNode } from 'react';

const TONES = {
  notice: 'bg-notice-bg text-notice',
  success: 'bg-good-bg text-good',
  danger: 'bg-danger-bg text-danger',
};

type NoticeProps = { tone?: keyof typeof TONES; children: ReactNode };

export const Notice = ({ tone = 'notice', children }: NoticeProps) => (
  <div
    role={tone === 'danger' ? 'alert' : 'status'}
    className={`rounded-2xl px-4 py-3 text-sm ${TONES[tone]}`}
  >
    {children}
  </div>
);
