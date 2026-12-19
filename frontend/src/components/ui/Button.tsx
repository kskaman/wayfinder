import type { ComponentProps } from 'react';
import { Link } from 'react-router';

const FILLED = 'px-5 disabled:opacity-40';
const VARIANTS = {
  primary: `${FILLED} bg-ink text-white hover:bg-ink/85`,
  /** Moves the trip on. At most one on screen. */
  go: `${FILLED} bg-accent-strong text-white hover:bg-accent-strong/90`,
  secondary: `${FILLED} bg-ink/6 hover:bg-ink/12`,
  danger: `${FILLED} bg-danger text-white hover:bg-danger/90`,
  link: 'underline decoration-ink/25 decoration-2 underline-offset-4 hover:decoration-ink',
};

type Variant = { variant?: keyof typeof VARIANTS };

const buttonClass = (variant: keyof typeof VARIANTS, className: string) =>
  `inline-flex min-h-12 items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition-colors [&_svg]:size-4.5 [&_svg]:shrink-0 ${VARIANTS[variant]} ${className}`;

export const Button = ({
  variant = 'primary',
  className = '',
  ...props
}: ComponentProps<'button'> & Variant) => (
  <button type="button" className={buttonClass(variant, className)} {...props} />
);

/** Looks like a button, but goes to another page. */
export const ButtonLink = ({
  variant = 'primary',
  className = '',
  ...props
}: ComponentProps<typeof Link> & Variant) => (
  <Link className={buttonClass(variant, className)} {...props} />
);
