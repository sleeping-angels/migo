import { reportEditSchema } from '@repo/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ReportEditHistory } from './report-edit-history';

const responder = { id: 'responder-1', name: 'Maria Santos' };
const victim = {
  id: '2d3e4f5a-6b0b-4a3f-9e8c-1d2e3f4a5b6c',
  sex: 'female',
  ageMin: 72,
  ageMax: 72,
  medicalCondition: 'Cannot walk',
};

// Rows as GET /triage/reports/:id sends them, barangay already as names.
const edits = [
  { field: 'victim', oldValue: victim, newValue: null },
  { field: 'barangayId', oldValue: 'Dingle', newValue: 'Damilisan' },
  { field: 'status', oldValue: 'pending', newValue: 'validated' },
  { field: 'severityEstimated', oldValue: true, newValue: false },
].map((edit, n) =>
  reportEditSchema.parse({
    ...edit,
    id: `0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6${n}`,
    responder,
    editedAt: '2026-12-01T08:30:00.000Z',
  }),
);

describe('ReportEditHistory', () => {
  it('describes each change in words with who made it', () => {
    render(<ReportEditHistory edits={edits} />);
    expect(
      screen.getByText('Removed: Female, 72 years old, Cannot walk'),
    ).toBeDefined();
    expect(screen.getByText('Dingle → Damilisan')).toBeDefined();
    expect(screen.getByText('Pending → Validated')).toBeDefined();
    expect(screen.getByText("Confirmed MIGO's estimate")).toBeDefined();
    expect(screen.getAllByText(/Maria Santos/)).toHaveLength(4);
  });

  it('names the resident for a change they made from chat', () => {
    const cancel = reportEditSchema.parse({
      ...edits[2],
      editedAt: '2026-12-01T08:30:00.000Z',
      newValue: 'invalid',
      responder: null,
    });
    render(<ReportEditHistory edits={[cancel]} />);
    expect(screen.getByText(/^Resident/)).toBeDefined();
  });

  it('says so when nothing was edited', () => {
    render(<ReportEditHistory edits={[]} />);
    expect(screen.getByText('No edits yet')).toBeDefined();
  });
});
