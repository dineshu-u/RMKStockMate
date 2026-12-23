import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { readFileSync } from 'fs';
import { join } from 'path';
import axios from 'axios';
import EventDetail from './EventDetail';

const captured = vi.hoisted(() => ({ options: null }));

vi.mock('axios');
vi.mock('react-to-print', () => ({
  useReactToPrint: (options) => {
    captured.options = options;
    return () => {};
  },
}));

const EVENT = {
  id: 7,
  event_name: 'Annual Day',
  institution: 'RMK',
  event_date: '2026-12-20',
  day: 'Sunday',
  no_of_people: '500',
  meal_details: [
    {
      mealType: 'Lunch',
      meal_time: '13:30',
      items: [
        { name: 'Gulab Jamun', quantity: '5 kg', type: 'Sweets' },
        { name: 'Chicken Curry', quantity: '10 kg', type: 'Non-Veg' },
        { name: 'Dal Fry', quantity: '8 kg', type: 'Veg' },
        { name: 'Ice Cream', quantity: '500 nos', type: 'Desserts' },
      ],
    },
  ],
};

const readSrc = (file) => readFileSync(join(process.cwd(), 'src/Components', file), 'utf8');

describe('View Event Menu print (A4 portrait, headings kept with content)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    captured.options = null;
    axios.get.mockImplementation((url) =>
      String(url).includes('/event/eventdetail')
        ? Promise.resolve({ data: EVENT })
        : Promise.reject(new Error(`Unexpected GET ${url}`))
    );
  });

  afterEach(() => {
    cleanup();
  });

  const renderDetail = async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard/event/7']}>
        <Routes>
          <Route path="/dashboard/event/:eventId" element={<EventDetail />} />
        </Routes>
      </MemoryRouter>
    );
    await screen.findByText('Gulab Jamun');
  };

  it('Print button is configured with A4 portrait @page at 10mm margins', async () => {
    await renderDetail();
    expect(captured.options).not.toBeNull();
    expect(captured.options.pageStyle).toContain('size: A4 portrait');
    expect(captured.options.pageStyle).toContain('margin: 10mm');
  });

  it('named event-menu page is injected and applied to the print card', async () => {
    await renderDetail();
    // The component renders the named @page rule verbatim.
    const styleText = Array.from(document.querySelectorAll('style'))
      .map((s) => s.textContent)
      .join('\n');
    expect(styleText).toContain('@page event-menu');
    expect(styleText).toContain('A4 portrait');
    expect(styleText).toContain('margin: 10mm');

    const src = readSrc('EventDetail.jsx');
    expect(src).toContain('page: event-menu');
    expect(src).toContain('@page event-menu');
  });

  it('meal/section headings are kept with their content in print', () => {
    const src = readSrc('EventDetail.jsx');
    // Meal heading (and section headers) never strand at a page bottom.
    expect(src).toMatch(/const MealHeader = styled\.div`[\s\S]*?break-after: avoid/);
    expect(src).toMatch(/const MenuSectionHeader = styled\.div`[\s\S]*?break-after: avoid/);
    // Whole meal cards and sections do not split when they fit a page.
    expect(src).toMatch(/const MealCard = styled\.div`[\s\S]*?break-inside: avoid/);
    expect(src).toMatch(/const MenuSection = styled\.div`[\s\S]*?break-inside: avoid/);
    expect(src).toMatch(/const MenuMiddleRow = styled\.div`[\s\S]*?break-inside: avoid/);
  });

  it('print keeps the exact on-screen desktop format (no small-screen stacking)', () => {
    const src = readSrc('EventDetail.jsx');
    // Card fills the printable width at desktop padding.
    expect(src).toMatch(/const EventCard = styled\.div`[\s\S]*?@media print \{[^}]*width: 100%[^}]*padding: 32px 36px 36px/s);
    expect(src).toMatch(/const PageWrapper = styled\.div`[\s\S]*?@media print \{[^}]*max-width: none/s);
    // Desktop row/columns restored in print even though portrait
    // printable width (~718px) is below the responsive breakpoints.
    expect(src).toMatch(/const EventInfoRow = styled\.div`[\s\S]*?@media print \{[^}]*flex-direction: row/s);
    expect(src).toMatch(/const MenuMiddleRow = styled\.div`[\s\S]*?@media print \{[^}]*grid-template-columns: 1fr 1fr/s);
    expect(src).toMatch(/const EventTitle = styled\.h1`[\s\S]*?@media print \{[^}]*font-size: 1\.75rem/s);
    expect(src).toMatch(/const DatePanel = styled\.div`[\s\S]*?@media print \{[^}]*justify-content: flex-start/s);
  });

  it('PrintEventDetail wrapper also forces A4 portrait', () => {
    const src = readSrc('PrintEventDetail.jsx');
    expect(src).toContain('size: A4 portrait');
    expect(src).toContain('margin: 10mm');
  });

  it('meal time formatting and sections still render (print source unchanged)', async () => {
    await renderDetail();
    expect(screen.getByText('Lunch')).toBeInTheDocument();
    expect(screen.getByText('1:30 PM')).toBeInTheDocument();
    expect(screen.getByText('Sweets')).toBeInTheDocument();
    expect(screen.getByText('Desserts')).toBeInTheDocument();
  });
});
