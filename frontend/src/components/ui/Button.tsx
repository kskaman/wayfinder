import type { ComponentProps } from 'react';

const VARIANTS = {
  primary: 'bg-sign text-white hover:bg-sign-dark disabled:opacity-60',
  secondary: 'border border-line bg-panel hover:border-sign disabled:opacity-60',
  danger: 'bg-danger text-white hover:opacity-90 disabled:opacity-60',
  link: 'px-0! text-sign underline underline-offset-4 hover:text-sign-dark',
};

type ButtonProps = ComponentProps<'button'> & { variant?: keyof typeof VARIANTS };

export const Button = ({ variant = 'primary', className = '', ...props }: ButtonProps) => (
  <button
    type="button"
    className={`min-h-11 rounded-lg px-4 font-semibold whitespace-nowrap ${VARIANTS[variant]} ${className}`}
    {...props}
  />
);
