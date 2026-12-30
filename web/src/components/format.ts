/** Display formatting only. Absent values stay visibly absent; nothing is inferred. */
import { ApiRequestError } from '../api/client.js';

const LOCALE = 'en-US';

const DAY = new Intl.DateTimeFormat(LOCALE, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

const DAY_TIME = new Intl.DateTimeFormat(LOCALE, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'UTC',
});

/** The contract regex admits impossible dates (month 13), so show those as received. */
function formatWith(formatter: Intl.DateTimeFormat, iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : formatter.format(date);
}

export const formatDay = (iso: string): string => formatWith(DAY, iso);

/** Always UTC and labelled, so two reviewers never read different times. */
export function formatDateTime(iso: string): string {
  const text = formatWith(DAY_TIME, iso);
  return text === iso ? iso : `${text} UTC`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const plural = (count: number, noun: string): string =>
  `${count} ${noun}${count === 1 ? '' : 's'}`;

/** "requests_transfer_to" / "financial-anomaly" -> readable words. */
export const humanize = (value: string): string => value.replace(/[_-]+/g, ' ');

export interface DisplayError {
  message: string;
  details: string[];
}

export function toDisplayError(error: unknown): DisplayError {
  if (error instanceof ApiRequestError) {
    return { message: error.message, details: error.body.details ?? [] };
  }
  return {
    message: 'Could not reach the server. Check that it is running, then try again.',
    details: [],
  };
}
