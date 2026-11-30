'use client';

import { useState } from 'react';
import styles from './panel.module.css';

const pad = (value: number) => String(value).padStart(2, '0');

/** ISO instant → value for <input type="datetime-local"> in the browser's time zone. */
function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

/**
 * A date-time picker in the browser's own time zone. The form receives the
 * instant as ISO in `name`, so the server never has to guess the time zone.
 */
export function LocalDateTime({
  name,
  label,
  hint,
  defaultValue,
  required,
}: {
  name: string;
  label: string;
  hint?: string;
  defaultValue?: string | null;
  required?: boolean;
}) {
  const [local, setLocal] = useState(() => toLocalInput(defaultValue));
  const date = local ? new Date(local) : null;
  const iso = date && !Number.isNaN(date.getTime()) ? date.toISOString() : '';
  return (
    <label className={styles.field}>
      <span>{label}</span>
      {hint ? <span className={styles.hint}>{hint}</span> : null}
      <input
        type="datetime-local"
        className={styles.input}
        value={local}
        required={required}
        onChange={(event) => setLocal(event.target.value)}
      />
      <input type="hidden" name={name} value={iso} />
    </label>
  );
}
