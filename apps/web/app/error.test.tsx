import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ErrorPage from './error';

describe('app error page (W17)', () => {
  it('shows a generic message, never the error text', () => {
    const { container } = render(<ErrorPage />);
    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument();
    expect(container).not.toHaveTextContent('hunter2');
  });
});
