import React from 'react';
import { ChevronLeft } from 'lucide-react';

/** A titled, rounded group of rows. */
export const ListGroup: React.FC<{ title?: string; children: React.ReactNode; className?: string; testId?: string }> = ({
  title,
  children,
  className = '',
  testId,
}) => (
  <section className={className} data-testid={testId}>
    {title !== undefined && <h2 className="ui-label tb-ink">{title}</h2>}
    <div className="ui-group tb-board">{children}</div>
  </section>
);

interface ListRowProps {
  icon?: React.ReactNode;
  label: React.ReactNode;
  value?: React.ReactNode;
  /** Shows an arrow and makes the row a button. */
  onClick?: () => void;
  testId?: string;
  className?: string;
  children?: React.ReactNode;
}

/** A row with an icon, a label, and a value or an arrow. */
export const ListRow: React.FC<ListRowProps> = ({ icon, label, value, onClick, testId, className = '', children }) => {
  const content = (
    <>
      {icon}
      <span className="ui-row-label">{label}</span>
      {value !== undefined && <span className="ui-row-value">{value}</span>}
      {children}
      {onClick && <ChevronLeft className="ui-chevron" aria-hidden="true" />}
    </>
  );
  return onClick ? (
    <button type="button" className={`ui-row ${className}`} data-testid={testId} data-sound="open" onClick={onClick}>
      {content}
    </button>
  ) : (
    <div className={`ui-row ${className}`} data-testid={testId}>
      {content}
    </div>
  );
};
