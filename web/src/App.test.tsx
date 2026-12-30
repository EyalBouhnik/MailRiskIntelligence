/** ARCHITECT-OWNED Phase 0 smoke test: proves the web test harness runs. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import App from './App.js';

import { FakeServer } from './components/testing/fakeServer.js';

describe('App', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('renders the application shell', async () => {
    new FakeServer();
    await act(async () => { render(<App />); });
    expect(screen.getByRole('heading', { name: /mail risk intelligence/i })).toBeInTheDocument();
  });
});
