/** ARCHITECT-OWNED Phase 0 smoke test: proves the web test harness runs. */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from './App.js';

describe('App', () => {
  it('renders the application shell', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: /mail risk intelligence/i })).toBeInTheDocument();
  });
});
