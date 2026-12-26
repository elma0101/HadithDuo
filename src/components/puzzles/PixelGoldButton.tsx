import React from 'react';

/** The gold button of the splash, full width: the one main button of a session step. */
export const PixelGoldButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(
  ({ children, className = '', type = 'button', ...props }, ref) => (
    <button ref={ref} type={type} data-sound="main" className={`ui-pixel-btn pz-gold ${className}`} {...props}>
      <b>{children}</b>
    </button>
  )
);
PixelGoldButton.displayName = 'PixelGoldButton';
