import React from 'react';
import { PixelIcon } from './PixelIcon';
import { tapLight } from './haptics';

interface LanternSwitchProps {
  label: string;
  icon?: React.ReactNode;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  testId?: string;
}

/**
 * A switch drawn as a small lantern: lit when on, dark and closed when off, so
 * the state never depends on colour alone. The whole row is the touch target.
 */
export const LanternSwitch: React.FC<LanternSwitchProps> = ({ label, icon, checked, onChange, disabled, testId }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    data-testid={testId}
    data-sound={checked ? 'off' : 'on'}
    className="ui-row"
    onClick={() => {
      tapLight();
      onChange(!checked);
    }}
  >
    {icon}
    <span className="ui-row-label">{label}</span>
    <PixelIcon name={checked ? 'day-on' : 'day-off'} />
  </button>
);
