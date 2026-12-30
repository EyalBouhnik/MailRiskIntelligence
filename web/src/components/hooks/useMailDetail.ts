/**
 * Loads the open email and keeps it in step with the inbox list. Each request
 * remembers the list version it was issued after, so a refresh happens at most once
 * per list update and the last one always follows the final (terminal) update.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isTerminalStatus,
  type MailDetailResponse,
  type ProcessingStatus,
} from '@mri/contracts';
import { ApiRequestError, api } from '../../api/client.js';
import { toDisplayError, type DisplayError } from '../format.js';

export interface MailDetailState {
  detail: MailDetailResponse | null;
  error: DisplayError | null;
  notFound: boolean;
  loading: boolean;
  reload: () => Promise<void>;
}

/** Mount with key={id}: state belongs to exactly one email. */
export function useMailDetail(
  id: string,
  listVersion: number,
  listStatus: ProcessingStatus | undefined,
): MailDetailState {
  const [detail, setDetail] = useState<MailDetailResponse | null>(null);
  const [error, setError] = useState<DisplayError | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);
  const requestedVersion = useRef(0);
  const currentVersion = useRef(listVersion);
  currentVersion.current = listVersion;

  const reload = useCallback(async () => {
    const request = ++latest.current;
    requestedVersion.current = currentVersion.current;
    setLoading(true);
    try {
      const response = await api.getMail(id);
      if (request !== latest.current) return;
      setDetail(response);
      setError(null);
      setNotFound(false);
    } catch (cause) {
      if (request !== latest.current) return;
      setError(toDisplayError(cause));
      setNotFound(cause instanceof ApiRequestError && cause.status === 404);
    }
    setLoading(false);
  }, [id]);

  useEffect(() => {
    void reload();
    return () => {
      latest.current++;
    };
  }, [reload]);

  const status = detail?.run.status;
  useEffect(() => {
    if (loading || !status || listVersion <= requestedVersion.current) return;
    const outOfStep = listStatus !== undefined && listStatus !== status;
    if (!isTerminalStatus(status) || outOfStep) void reload();
  }, [loading, status, listStatus, listVersion, reload]);

  return { detail, error, notFound, loading, reload };
}
