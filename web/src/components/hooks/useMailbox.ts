/**
 * Owns the inbox list and its polling: one request at a time, every
 * POLL_INTERVAL_MS, only while the server reports work in progress.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { POLL_INTERVAL_MS, type MailSummary } from '@mri/contracts';
import { api } from '../../api/client.js';
import { toDisplayError, type DisplayError } from '../format.js';

export interface Mailbox {
  /** Null until the first successful load. Kept on screen if a later poll fails. */
  mails: MailSummary[] | null;
  processing: boolean;
  error: DisplayError | null;
  loading: boolean;
  /** Increments on every applied list response; lets the detail view stay in step. */
  version: number;
  refresh: () => Promise<void>;
}

interface Snapshot {
  mails: MailSummary[] | null;
  processing: boolean;
  version: number;
}

export function useMailbox(): Mailbox {
  const [snapshot, setSnapshot] = useState<Snapshot>({
    mails: null,
    processing: false,
    version: 0,
  });
  const [error, setError] = useState<DisplayError | null>(null);
  const [loading, setLoading] = useState(true);
  /** Settled requests, including failures, so a failed poll still schedules the next. */
  const [settled, setSettled] = useState(0);
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    // A response from before a submit/retry could say "nothing processing" and
    // stop polling, so only the newest request may be applied.
    const request = ++latest.current;
    setLoading(true);
    try {
      const response = await api.listMails();
      if (request !== latest.current) return;
      setSnapshot((previous) => ({ ...response, version: previous.version + 1 }));
      setError(null);
    } catch (cause) {
      if (request !== latest.current) return;
      setError(toDisplayError(cause));
    }
    setLoading(false);
    setSettled((count) => count + 1);
  }, []);

  useEffect(() => {
    void refresh();
    return () => {
      latest.current++;
    };
  }, [refresh]);

  useEffect(() => {
    if (!snapshot.processing) return;
    const timer = setTimeout(() => void refresh(), POLL_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [snapshot.processing, settled, refresh]);

  return { ...snapshot, error, loading, refresh };
}
