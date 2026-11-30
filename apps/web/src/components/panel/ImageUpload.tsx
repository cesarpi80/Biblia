'use client';

import { UPLOAD_CONTENT_TYPES, UPLOAD_MAX_BYTES } from '@bibleapp/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { requestUploadAction } from '@/app/dashboard/church/actions';
import styles from './panel.module.css';

/**
 * Uploads an image straight to storage with a signed URL and keeps its key in a
 * hidden field named `name`; `${name}Changed` tells the action whether the
 * image was replaced or removed. The file never passes through our servers.
 */
export function ImageUpload({
  name,
  kind,
  label,
  defaultKey,
  defaultUrl,
}: {
  name: string;
  kind: 'logo' | 'announcement';
  label: string;
  defaultKey?: string | null;
  defaultUrl?: string | null;
}) {
  const { t } = useTranslation();
  const [key, setKey] = useState(defaultKey ?? '');
  const [preview, setPreview] = useState(defaultUrl ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);

  async function upload(file: File) {
    setError(null);
    if (!(UPLOAD_CONTENT_TYPES as readonly string[]).includes(file.type)) {
      setError('errors.validation');
      return;
    }
    if (file.size > UPLOAD_MAX_BYTES) {
      setError('validation.fileTooLarge');
      return;
    }
    setBusy(true);
    try {
      const signed = await requestUploadAction({ kind, contentType: file.type, size: file.size });
      if (!signed.ok) {
        setError(signed.error);
        return;
      }
      const response = await fetch(signed.uploadUrl, {
        method: 'PUT',
        headers: { 'content-type': file.type },
        body: file,
      });
      if (!response.ok) {
        setError('errors.storageUnavailable');
        return;
      }
      setKey(signed.key);
      setChanged(true);
      setPreview(URL.createObjectURL(file));
    } catch {
      setError('errors.network');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.field}>
      <span>{label}</span>
      {preview ? <img src={preview} alt="" className={styles.preview} /> : null}
      <input
        type="file"
        accept={UPLOAD_CONTENT_TYPES.join(',')}
        aria-label={t('panel.uploadImage')}
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
        }}
      />
      {busy ? <span className={styles.hint}>{t('panel.uploading')}</span> : null}
      {key || preview ? (
        <button
          type="button"
          className={styles.secondary}
          onClick={() => {
            setKey('');
            setChanged(true);
            setPreview(null);
          }}
        >
          {t('panel.removeImage')}
        </button>
      ) : null}
      {error ? (
        <span role="alert" className={styles.hint}>
          {t(error)}
        </span>
      ) : null}
      <input type="hidden" name={name} value={key} />
      <input type="hidden" name={`${name}Changed`} value={changed ? '1' : ''} />
    </div>
  );
}
