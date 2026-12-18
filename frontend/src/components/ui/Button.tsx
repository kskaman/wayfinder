import type { ComponentProps } from 'react';
import { Link } from 'react-router';

const VARIANTS = {
  primary: 'bg-sign text-white hover:bg-sign-dark disabled:opacity-60',
  secondary: 'border border-line bg-panel hover:border-sign disabled:opacity-60',
  danger: 'bg-danger text-white hover:opacity-90 disabled:opacity-60',
  link: 'px-0! text-sign underline underline-offset-4 hover:text-sign-dark',
};

type Variant = { variant?: keyof typeof VARIANTS };

const buttonClass = (variant: keyof typeof VARIANTS, className: string) =>
  `min-h-11 rounded-lg px-4 font-semibold whitespace-nowrap ${VARIANTS[variant]} ${className}`;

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
  <Link
    className={`inline-grid place-content-center ${buttonClass(variant, className)}`}
    {...props}
  />
);
