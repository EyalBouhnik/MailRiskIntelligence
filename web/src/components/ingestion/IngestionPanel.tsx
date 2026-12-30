import { useState, type DragEvent, type FormEvent } from 'react';
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  MAX_PASTE_CHARS,
  MAX_UPLOAD_BYTES,
} from '@mri/contracts';
import { api } from '../../api/client.js';
import { formatBytes, toDisplayError, type DisplayError } from '../format.js';
import { ErrorNotice } from '../ui/Feedback.js';
import { Icon } from '../ui/icons.js';
import { validateFile, validatePaste } from './validate.js';

type Mode = 'paste' | 'upload';

const MODES: { value: Mode; label: string }[] = [
  { value: 'paste', label: 'Paste text' },
  { value: 'upload', label: 'Upload file' },
];

export function IngestionPanel({ onCreated }: { onCreated: (id: string) => void }) {
  const [mode, setMode] = useState<Mode>('paste');
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [failure, setFailure] = useState<DisplayError | null>(null);

  function clearErrors(): void {
    setInvalid(null);
    setFailure(null);
  }

  function chooseFile(next: File | null): void {
    clearErrors();
    setFile(next);
    if (next) setInvalid(validateFile(next));
  }

  function drop(event: DragEvent): void {
    event.preventDefault();
    setDragging(false);
    const dropped = event.dataTransfer.files[0];
    if (dropped && !submitting) chooseFile(dropped);
  }

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    clearErrors();
    const problem = mode === 'paste' ? validatePaste(text) : validateFile(file);
    if (problem) {
      setInvalid(problem);
      return;
    }
    setSubmitting(true);
    try {
      const created =
        mode === 'paste' ? await api.createFromPaste(text) : await api.createFromFile(file!);
      onCreated(created.id);
    } catch (cause) {
      setFailure(toDisplayError(cause));
      setSubmitting(false);
    }
  }

  const describedBy = invalid ? 'ingest-hint ingest-error' : 'ingest-hint';

  return (
    <form className="ingest" onSubmit={(event) => void submit(event)} noValidate>
      <header>
        <h2>Add email</h2>
        <p className="muted">It goes through the same analysis as the rest of the mailbox.</p>
      </header>

      <fieldset className="segmented" disabled={submitting}>
        <legend className="visually-hidden">How to add the email</legend>
        {MODES.map(({ value, label }) => (
          <label key={value}>
            <input
              type="radio"
              name="ingest-mode"
              value={value}
              checked={mode === value}
              onChange={() => {
                clearErrors();
                setMode(value);
              }}
            />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>

      {mode === 'paste' ? (
        <div className="field">
          <label htmlFor="ingest-text">Email text</label>
          <textarea
            id="ingest-text"
            value={text}
            onChange={(event) => {
              clearErrors();
              setText(event.target.value);
            }}
            rows={12}
            disabled={submitting}
            aria-describedby={describedBy}
            aria-invalid={invalid !== null}
            placeholder={'From: …\nTo: …\nSubject: …\n\nMessage'}
          />
          <p id="ingest-hint" className="muted">
            Include the From, To, Date and Subject lines if you have them. Up to{' '}
            {MAX_PASTE_CHARS.toLocaleString('en-US')} characters.
          </p>
        </div>
      ) : (
        <div className="field">
          <input
            id="ingest-file"
            className="visually-hidden"
            type="file"
            accept={ALLOWED_UPLOAD_EXTENSIONS.join(',')}
            disabled={submitting}
            aria-describedby={describedBy}
            aria-invalid={invalid !== null}
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              // Cancelling the picker keeps the earlier choice.
              if (chosen) chooseFile(chosen);
              // Lets the same file be picked again after it was edited on disk.
              event.target.value = '';
            }}
          />
          <label
            htmlFor="ingest-file"
            className="dropzone"
            data-dragging={dragging}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={drop}
          >
            <Icon name="upload" />
            {file ? (
              <span className="dropzone__file untrusted">
                {file.name} ({formatBytes(file.size)})
              </span>
            ) : (
              <span>Choose a file or drop it here</span>
            )}
            {file && <span className="muted">Choose a different file</span>}
          </label>
          <p id="ingest-hint" className="muted">
            One .txt, .pdf or .eml file, up to {formatBytes(MAX_UPLOAD_BYTES)}. Scanned PDFs without
            text cannot be read.
          </p>
        </div>
      )}

      {invalid && (
        <p id="ingest-error" className="field__error" role="alert">
          <Icon name="failed" />
          {invalid}
        </p>
      )}
      {failure && <ErrorNotice title="The email was not added" error={failure} />}

      <button type="submit" className="button button--primary" disabled={submitting}>
        <Icon name={submitting ? 'spinner' : 'plus'} />
        {submitting ? 'Adding…' : 'Add to mailbox'}
      </button>
    </form>
  );
}
