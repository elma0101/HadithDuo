import React from 'react';

/** The main button: one per screen at most. The pixel face sinks when pressed. */
export const GoldButton: React.FC<React.ComponentPropsWithRef<'button'>> = ({ className = '', type = 'button', ...props }) => (
  <button type={type} data-sound="main" className={`ui-gold ${className}`} {...props} />
);
