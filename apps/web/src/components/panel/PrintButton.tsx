'use client';

import styles from './panel.module.css';

export function PrintButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      className={`${styles.secondary} ${styles.noPrint}`}
      onClick={() => window.print()}
    >
      {label}
    </button>
  );
}
