import React from 'react';

/** The main button: one per screen at most. It sinks 5 px when pressed. */
export const GoldButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({
  className = '',
  type = 'button',
  ...props
}) => <button type={type} className={`ui-gold ${className}`} {...props} />;
