import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'fs';
import { join } from 'path';
import Layout from './Layout';

const read = (rel) => readFileSync(join(process.cwd(), rel), 'utf8');

const renderLayout = () => {
  render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Routes>
        <Route path="/dashboard" element={<Layout />}>
          <Route index element={<div>Dashboard page</div>} />
          <Route path="purchase" element={<div>Purchase page</div>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
};

const drawer = () => document.getElementById('mobile-nav-drawer');

// The hamburger is display:none above 768px (where jsdom renders), so it
// has no computed accessible name there; select it by its aria-label.
const menuButton = () =>
  document.querySelector('button[aria-label="Open navigation menu"]');

describe('mobile navigation drawer (<= 768px)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    document.body.style.overflow = '';
  });

  it('hamburger in the navbar opens the drawer with a backdrop; backdrop tap closes it', async () => {
    const user = userEvent.setup({ delay: null });
    renderLayout();

    expect(drawer()).not.toHaveClass('mobile-open');
    expect(screen.queryByTestId('mobile-nav-backdrop')).not.toBeInTheDocument();

    await user.click(menuButton());
    expect(drawer()).toHaveClass('mobile-open');
    expect(screen.getByTestId('mobile-nav-backdrop')).toBeInTheDocument();

    await user.click(screen.getByTestId('mobile-nav-backdrop'));
    await waitFor(() => expect(drawer()).not.toHaveClass('mobile-open'));
    expect(screen.queryByTestId('mobile-nav-backdrop')).not.toBeInTheDocument();
  });

  it('tapping a navigation link closes the drawer', async () => {
    const user = userEvent.setup({ delay: null });
    renderLayout();

    await user.click(menuButton());
    expect(drawer()).toHaveClass('mobile-open');

    await user.click(screen.getByRole('link', { name: /purchase/i }));
    await waitFor(() => expect(screen.getByText('Purchase page')).toBeInTheDocument());
    expect(drawer()).not.toHaveClass('mobile-open');
  });

  it('Escape closes the open drawer', async () => {
    const user = userEvent.setup({ delay: null });
    renderLayout();

    await user.click(menuButton());
    expect(drawer()).toHaveClass('mobile-open');

    await user.keyboard('{Escape}');
    await waitFor(() => expect(drawer()).not.toHaveClass('mobile-open'));
  });
});

describe('mobile styles (source guards)', () => {
  it('index.html declares the viewport and the shell cannot overflow horizontally', () => {
    expect(read('index.html')).toContain(
      '<meta name="viewport" content="width=device-width, initial-scale=1.0" />'
    );
    const css = read('src/index.css');
    expect(css).toMatch(/@media \(max-width: 768px\)[\s\S]*?overflow-x: hidden/);
    expect(css).toMatch(/@media \(max-width: 768px\)[\s\S]*?min-height: 44px/);
    expect(css).toContain('box-sizing: border-box');
  });

  it('sidebar becomes an off-canvas drawer only under 768px (desktop sticky preserved)', () => {
    const src = read('src/Components/SideBar.jsx');
    expect(src).toMatch(/position: sticky/);
    expect(src).toMatch(/@media \(max-width: 768px\) \{[^}]*position: fixed[^}]*translateX\(-105%\)/s);
    expect(src).toMatch(/&\.mobile-open \{[^}]*translateX\(0\)/s);
  });

  it('dashboard cards stack to one column on mobile without touching print rules', () => {
    const css = read('src/Components/Dashboard.css');
    expect(css).toMatch(/@media \(max-width: 768px\) \{[\s\S]*?\.home-grid-db \{\s*grid-template-columns: 1fr;/);
    expect(css).toMatch(/@media print \{[\s\S]*?@page dashboard/s);
  });

  it('photo thumbnails use a two-column grid and login is a centered card on phones', () => {
    const photos = read('src/Components/EventPhotos.jsx');
    expect(photos).toMatch(/@media \(max-width: 768px\) \{\s*grid-template-columns: repeat\(2, 1fr\);/);
    const login = read('src/Components/LoginPage.jsx');
    // Outer wrapper centers the card without horizontal overflow.
    expect(login).toMatch(/@media \(max-width: 768px\) \{[^}]*min-height: 100dvh[^}]*overflow-x: hidden/s);
    // Card is a plain full-width box (no absolute offset / fixed width).
    expect(login).toMatch(/@media \(max-width: 768px\) \{[^}]*position: static[^}]*max-width: 420px[^}]*padding: 24px 18px/s);
    // Inputs and Sign In button: 46px tall, 16px text (no iOS zoom).
    expect(login).toMatch(/const Input = styled\.input`[\s\S]*?@media \(max-width: 768px\) \{[^}]*min-height: 46px[^}]*font-size: 16px/s);
    expect(login).toMatch(/const SubmitButton = styled\.button`[\s\S]*?@media \(max-width: 768px\) \{[^}]*width: 100%[^}]*min-height: 46px[^}]*font-size: 16px/s);
  });

  it('wide tables sit in touch-scroll wrappers', () => {
    for (const file of [
      'src/Components/AddItems.jsx',
      'src/Components/EventList.jsx',
      'src/Components/CategoryReport.jsx',
      'src/Components/ComparisonReport.jsx',
      'src/Components/CategoryComparison.jsx',
    ]) {
      const src = read(file);
      expect(src, file).toMatch(/overflow-x: auto;\s*\n\s*-webkit-overflow-scrolling: touch;/);
      expect(src, file).toContain('<TableScroll>');
    }
  });
});
