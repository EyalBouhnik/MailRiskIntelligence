/** Whole-app behaviour through the real API client, with fetch replaced. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MAX_PASTE_CHARS, MAX_UPLOAD_BYTES, POLL_INTERVAL_MS } from '@mri/contracts';
import App from '../../App.js';
import { accepted, apiError, FakeServer } from './fakeServer.js';
import { makeDetail, RUNS } from './fixtures.js';

const LIST = 'GET /api/mails';
const DETAIL = 'GET /api/mails/T001';
const CREATE = 'POST /api/mails';
const RETRY = 'POST /api/mails/T001/retry';

let server: FakeServer;

const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

async function open(hash = ''): Promise<void> {
  window.location.hash = hash;
  render(<App />);
  await flush();
}

const click = async (element: HTMLElement) => {
  fireEvent.click(element);
  await flush(1);
};
const button = (name: RegExp) => screen.getByRole('button', { name });
const pane = () => within(screen.getByRole('region', { name: 'Selected item' }));
const card = (name: string) => within(screen.getByRole('region', { name }));

beforeEach(() => {
  vi.useFakeTimers();
  server = new FakeServer();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.location.hash = '';
});

describe('inbox', () => {
  it('shows loading, then the empty state', async () => {
    window.location.hash = '';
    render(<App />);
    expect(screen.getByText('Loading inbox')).toBeInTheDocument();
    await flush();
    expect(screen.queryByText('Loading inbox')).not.toBeInTheDocument();
    expect(screen.getByText('No emails yet')).toBeInTheDocument();
  });

  it('shows a load failure and recovers on request', async () => {
    server.overrides.set(LIST, () => {
      throw new TypeError('Failed to fetch');
    });
    await open();
    expect(screen.getByRole('alert')).toHaveTextContent('Could not reach the server');

    server.overrides.clear();
    server.put(makeDetail(RUNS.completed));
    await click(button(/try again/i));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /test subject/i })).toHaveTextContent('High risk');
  });

  it('labels absent metadata instead of inventing it', async () => {
    server.put(makeDetail(RUNS.unassessed, { sender: null, subject: null, sentAt: null }));
    await open();
    const row = screen.getByRole('link', { name: /no subject/i });
    expect(row).toHaveTextContent('Unknown sender');
    expect(row).toHaveTextContent('No date');
    expect(row).toHaveTextContent('Not assessed');
  });

  it('counts unassessed and failed emails apart from "no risk found"', async () => {
    server.put(
      makeDetail(RUNS.unassessed, { id: 'A' }),
      makeDetail(RUNS.failedAfterExtraction, { id: 'B' }),
    );
    await open();
    const overview = within(screen.getByRole('region', { name: 'Mailbox overview' }));
    const count = (label: string) => overview.getByText(label).nextElementSibling?.textContent;
    expect(count('Without assessment')).toBe('2');
    expect(count('No risk found')).toBe('0');
  });

  it('toggles between buckets without changing global counts or refetching', async () => {
    server.put(
      makeDetail(RUNS.completed, { id: 'A', subject: 'High example' }),
      makeDetail(RUNS.unassessed, { id: 'B', subject: 'Unassessed example' }),
      makeDetail(RUNS.failedAfterExtraction, { id: 'C', subject: 'Failed example' }),
      makeDetail({ ...RUNS.completed, risk: { ...RUNS.completed.risk, level: 'none' } }, { id: 'D', subject: 'Safe example' }),
    );
    await open();
    const high = button(/high risk/i);
    await click(high);
    expect(high).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('1 of 4 emails')).toBeInTheDocument();
    expect(screen.getByText('High example')).toBeInTheDocument();
    await click(button(/without assessment.*2/i));
    expect(screen.getByText('2 of 4 emails')).toBeInTheDocument();
    expect(screen.getByText('Unassessed example')).toBeInTheDocument();
    expect(screen.getByText('Failed example')).toBeInTheDocument();
    expect(screen.queryByText('Safe example')).toBeNull();
    await click(button(/no risk found/i));
    expect(screen.getByText('Safe example')).toBeInTheDocument();
    await click(button(/no risk found/i));
    expect(screen.getByText('4 emails')).toBeInTheDocument();
    expect(server.count(LIST)).toBe(1);
  });

  it('clears a hidden selection and restores all rows when clearing an empty filter', async () => {
    server.put(makeDetail(RUNS.completed));
    await open('#/mail/T001');
    await click(button(/low risk/i));
    expect(screen.getByText('No matching emails')).toBeInTheDocument();
    expect(screen.getByText('Select an email')).toBeInTheDocument();
    await click(button(/clear filter/i));
    expect(button(/low risk/i)).toHaveFocus();
    expect(screen.getByRole('link', { name: /test subject/i })).toBeInTheDocument();
  });

  it('updates the filtered list when an email leaves the queue', async () => {
    server.put(makeDetail(RUNS.queued));
    await open();
    await click(button(/in progress/i));
    expect(screen.getByText('1 of 1 email')).toBeInTheDocument();
    server.put(makeDetail(RUNS.completed));
    await flush(POLL_INTERVAL_MS);
    expect(screen.getByText('No matching emails')).toBeInTheDocument();
    expect(button(/high risk/i)).toHaveTextContent('1');
    expect(button(/in progress/i)).toHaveAttribute('aria-pressed', 'true');
  });

  it('moves between rows with the arrow keys', async () => {
    server.put(
      makeDetail(RUNS.completed, { id: 'A', subject: 'First' }),
      makeDetail(RUNS.completed, { id: 'B', subject: 'Second' }),
    );
    await open();
    const first = screen.getByRole('link', { name: /first/i });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    expect(screen.getByRole('link', { name: /second/i })).toHaveFocus();
  });
});

describe('polling', () => {
  it('polls while work is in progress and stops when everything is terminal', async () => {
    server.put(makeDetail(RUNS.queued));
    await open();
    expect(server.count(LIST)).toBe(1);
    await flush(POLL_INTERVAL_MS);
    expect(server.count(LIST)).toBe(2);

    server.put(makeDetail(RUNS.completed));
    await flush(POLL_INTERVAL_MS);
    expect(server.count(LIST)).toBe(3);
    await flush(POLL_INTERVAL_MS * 5);
    expect(server.count(LIST)).toBe(3);
  });

  it('keeps the list on screen and keeps polling through a failed poll', async () => {
    server.put(makeDetail(RUNS.queued));
    await open();
    server.overrides.set(LIST, () => apiError(500, 'internal_error', 'Something went wrong.'));
    await flush(POLL_INTERVAL_MS);
    expect(screen.getByRole('alert')).toHaveTextContent('Inbox may be out of date');
    expect(screen.getByRole('link', { name: /test subject/i })).toBeInTheDocument();

    server.overrides.clear();
    await flush(POLL_INTERVAL_MS);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('ignores a list response that is older than the latest request', async () => {
    server.put(makeDetail(RUNS.queued));
    await open();
    // The next poll hangs, and its eventual answer claims nothing is processing.
    let release: (response: Response) => void = () => undefined;
    server.overrides.set(LIST, () => {
      server.overrides.delete(LIST);
      return new Promise<Response>((resolve) => (release = resolve));
    });
    await flush(POLL_INTERVAL_MS);
    server.overrides.set(CREATE, () => accepted('T001'));
    window.location.hash = '#/new';
    await flush(1);
    fireEvent.change(screen.getByLabelText('Email text'), { target: { value: 'hello' } });
    await click(button(/add to mailbox/i));
    release(new Response(JSON.stringify({ mails: [], processing: false })));
    await flush();
    expect(screen.getByRole('link', { name: /test subject/i })).toBeInTheDocument();
    const requests = server.count(LIST);
    await flush(POLL_INTERVAL_MS);
    expect(server.count(LIST)).toBe(requests + 1);
  });

  it('updates an open email when it finishes, then leaves it alone', async () => {
    server.put(makeDetail(RUNS.assessing));
    await open('#/mail/T001');
    expect(card('Risk assessment').getByText('Assessment pending')).toBeInTheDocument();

    server.put(makeDetail(RUNS.completed));
    await flush(POLL_INTERVAL_MS);
    expect(card('Risk assessment').getByText('High risk')).toBeInTheDocument();
    const requests = server.count(DETAIL);
    await flush(POLL_INTERVAL_MS * 5);
    expect(server.count(DETAIL)).toBe(requests);
  });
});

describe('email detail', () => {
  it('shows content, extraction, risk, entities and relationships', async () => {
    server.put(
      makeDetail(RUNS.completed, {
        attachments: [
          {
            filename: 'scan.pdf',
            contentType: null,
            text: null,
            extractionNote: 'No extractable text.',
          },
        ],
      }),
    );
    await open('#/mail/T001');
    expect(card('Risk assessment').getByText(/without independent/)).toBeInTheDocument();
    expect(card('Risk assessment').getByText('payment detail change')).toBeInTheDocument();
    expect(card('Extracted information').getByText('$47,300')).toBeInTheDocument();
    expect(card('Extracted information').getByText('ending 9902')).toBeInTheDocument();
    expect(card('Original content').getByText('Please use the new account.')).toBeInTheDocument();
    expect(card('Original content').getByText('No extractable text.')).toBeInTheDocument();
    const map = screen.getByRole('list', { name: 'Relationships' });
    expect(map).toHaveTextContent(/Example Supplies.*references account.*Account ending 9902/);
  });

  it('renders hostile content as inert text', async () => {
    const body = '<img src=x onerror="alert(1)"> https://evil.example/reset';
    server.put(makeDetail(RUNS.unassessed, { body }));
    await open('#/mail/T001');
    const source = card('Original content').getByText(body);
    expect(source.querySelector('img, a')).toBeNull();
  });

  it('does not describe an unassessed email as safe', async () => {
    server.put(makeDetail(RUNS.unassessed));
    await open('#/mail/T001');
    expect(pane().getByText('This email has not been assessed')).toBeInTheDocument();
    expect(card('Risk assessment').getByText('Not assessed')).toBeInTheDocument();
    expect(pane().queryByText('No risk found')).not.toBeInTheDocument();
  });

  it('flags recorded responses and truncated input', async () => {
    const provenance = { ...RUNS.completed.provenance, mode: 'fixture' as const };
    server.put(makeDetail({ ...RUNS.completed, provenance }, { truncated: true }));
    await open('#/mail/T001');
    expect(pane().getByText('Recorded AI response')).toBeInTheDocument();
    expect(pane().getByText(/only part of this email/i)).toBeInTheDocument();
  });

  it('distinguishes a missing email from a load failure', async () => {
    await open('#/mail/T001');
    expect(screen.getByText('Email not found')).toBeInTheDocument();
  });

  it('offers another attempt when loading fails', async () => {
    server.put(makeDetail(RUNS.completed));
    server.overrides.set(DETAIL, () => apiError(500, 'internal_error', 'Something went wrong.'));
    await open('#/mail/T001');
    expect(screen.getByRole('alert')).toHaveTextContent('Email could not be loaded');
    server.overrides.clear();
    await click(button(/try again/i));
    expect(screen.getByRole('heading', { name: 'Test subject' })).toBeInTheDocument();
  });
});

describe('re-analysis', () => {
  const post = 'POST /api/mails/T001/reanalyze';
  it('requires confirmation and keeps the old assessment visible until replacement', async () => {
    server.put(makeDetail(RUNS.completed));
    await open('#/mail/T001');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    try {
      await click(button(/^re-analyze$/i));
      expect(server.count(post)).toBe(0);
      server.overrides.set(post, () => {
        server.put({ ...makeDetail(RUNS.queued), previousRun: RUNS.completed });
        return accepted('T001');
      });
      await click(button(/^re-analyze$/i));
      expect(server.count(post)).toBe(1);
      expect(screen.getByText('Re-analysis in progress')).toBeInTheDocument();
      expect(card('Risk assessment').getByText('High risk')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /re-analyze/i })).toBeNull();
      server.put(makeDetail({ ...RUNS.completed, risk: { ...RUNS.completed.risk, level: 'low' } }));
      await flush(POLL_INTERVAL_MS);
      expect(card('Risk assessment').getByText('Low risk')).toBeInTheDocument();
      expect(button(/^re-analyze$/i)).toBeEnabled();
    } finally {
      confirm.mockRestore();
    }
  });

  it('explains a failed replacement and displays the previous verdict', async () => {
    server.put(makeDetail({ ...RUNS.completed, error: RUNS.failedAfterExtraction.error }));
    await open('#/mail/T001');
    expect(screen.getByRole('alert')).toHaveTextContent('Re-analysis failed');
    expect(card('Risk assessment').getByText('High risk')).toBeInTheDocument();
    expect(button(/^re-analyze$/i)).toBeEnabled();
  });
});

describe('retry', () => {
  it('keeps the extraction visible after a failure and follows a retry to completion', async () => {
    server.put(makeDetail(RUNS.failedAfterExtraction));
    await open('#/mail/T001');
    expect(pane().getByText('The AI provider did not answer in time.')).toBeInTheDocument();
    expect(card('Extracted information').getByText('$47,300')).toBeInTheDocument();

    server.overrides.set(RETRY, () => {
      server.put(makeDetail(RUNS.queued));
      return accepted('T001');
    });
    await click(button(/retry analysis/i));
    expect(server.count(RETRY)).toBe(1);
    expect(screen.getByRole('list', { name: 'Processing progress' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /retry analysis/i })).not.toBeInTheDocument();

    server.put(makeDetail(RUNS.completed));
    await flush(POLL_INTERVAL_MS);
    expect(card('Risk assessment').getByText('High risk')).toBeInTheDocument();
  });

  it('explains a rejected retry', async () => {
    server.put(makeDetail(RUNS.unassessed));
    server.overrides.set(RETRY, () => apiError(409, 'conflict', 'Already being processed.'));
    await open('#/mail/T001');
    await click(button(/retry analysis/i));
    expect(screen.getByRole('alert')).toHaveTextContent('Already being processed.');
    expect(button(/retry analysis/i)).toBeEnabled();
  });
});

describe('adding an email', () => {
  const submit = () => click(button(/add to mailbox/i));
  const chooseUpload = () => click(screen.getByRole('radio', { name: 'Upload file' }));
  const pick = (file: File) =>
    fireEvent.change(screen.getByLabelText(/choose a file/i), { target: { files: [file] } });

  it('submits pasted text and opens the new email', async () => {
    server.overrides.set(CREATE, () => {
      server.put(makeDetail(RUNS.queued, { subject: 'Pasted', source: 'paste' }));
      return accepted('T001');
    });
    await open('#/new');
    fireEvent.change(screen.getByLabelText('Email text'), { target: { value: 'Subject: Pasted' } });
    await submit();
    const sent = server.calls.find((call) => call.key === CREATE)?.body;
    expect(JSON.parse(String(sent))).toEqual({ source: 'paste', text: 'Subject: Pasted' });
    expect(window.location.hash).toBe('#/mail/T001');
    expect(screen.getByRole('heading', { name: 'Pasted' })).toBeInTheDocument();
  });

  it('rejects blank and oversized text without calling the server', async () => {
    await open('#/new');
    await submit();
    expect(screen.getByRole('alert')).toHaveTextContent('Paste the email text first.');
    fireEvent.change(screen.getByLabelText('Email text'), {
      target: { value: 'x'.repeat(MAX_PASTE_CHARS + 1) },
    });
    await submit();
    expect(screen.getByRole('alert')).toHaveTextContent('200,001 characters');
    expect(server.count(CREATE)).toBe(0);
  });

  it('keeps the text when the server rejects it', async () => {
    server.overrides.set(CREATE, () => apiError(400, 'validation_error', 'Could not parse this.'));
    await open('#/new');
    fireEvent.change(screen.getByLabelText('Email text'), { target: { value: 'hello' } });
    await submit();
    expect(screen.getByRole('alert')).toHaveTextContent('Could not parse this.');
    expect(screen.getByLabelText('Email text')).toHaveValue('hello');
    expect(button(/add to mailbox/i)).toBeEnabled();
  });

  it('uploads a file under the multipart field "file"', async () => {
    server.overrides.set(CREATE, () => {
      server.put(makeDetail(RUNS.queued, { source: 'upload' }));
      return accepted('T001');
    });
    await open('#/new');
    await chooseUpload();
    pick(new File(['Subject: x'], 'MAIL.EML'));
    await submit();
    const body = server.calls.find((call) => call.key === CREATE)?.body as FormData;
    expect((body.get('file') as File).name).toBe('MAIL.EML');
    expect(window.location.hash).toBe('#/mail/T001');
  });

  it.each([
    ['wrong type', new File(['x'], 'macro.docm'), /not supported/],
    ['empty', new File([], 'a.txt'), /empty/],
    ['too large', new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], 'a.pdf'), /limit is 2.0 MB/],
  ])('rejects a file that is %s', async (_name, file, message) => {
    await open('#/new');
    await chooseUpload();
    pick(file);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    await submit();
    expect(server.count(CREATE)).toBe(0);
  });
});

it('says when AI analysis is not configured', async () => {
  server.llmConfigured = false;
  await open();
  expect(screen.getByText('AI analysis is not available')).toBeInTheDocument();
});
