import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { nav, setLocation } from '@/test/navigationMock';
import { Notice } from './Notice';

vi.mock('next/navigation', async () => (await import('@/test/navigationMock')).navigationModule);

describe('Notice (W14)', () => {
  it('shows the fixed text for a known key and removes the param', () => {
    setLocation('/signup?notice=account-deleted');
    render(<Notice />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your account and all your data were deleted.',
    );
    expect(nav.router.replace).toHaveBeenCalledWith('/signup');
  });

  it('renders nothing for an unknown key, whatever it contains', () => {
    setLocation(`/signup?notice=${encodeURIComponent('<script>alert(1)</script>')}`);
    const { container } = render(<Notice />);
    expect(container).toBeEmptyDOMElement();
  });

  it('keeps other query params when removing notice', () => {
    setLocation('/login?notice=account-deleted&next=%2Fchat');
    render(<Notice />);
    expect(nav.router.replace).toHaveBeenCalledWith('/login?next=%2Fchat');
  });
});
