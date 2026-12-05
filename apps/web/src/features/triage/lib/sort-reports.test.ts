import type { ReportFeedItem } from '@repo/shared';
import { describe, expect, it } from 'vitest';
import { sortReports } from './sort-reports';

// Only the fields the sort reads; the rest don't matter here.
function report(
  id: string,
  fields: Partial<Pick<ReportFeedItem, 'severity' | 'incidentType'>> & {
    createdAt?: string;
  },
) {
  return {
    id,
    severity: fields.severity ?? null,
    incidentType: fields.incidentType ?? null,
    createdAt: new Date(fields.createdAt ?? '2026-12-01T00:00:00Z'),
  } as ReportFeedItem;
}

const ids = (reports: ReportFeedItem[]) => reports.map((r) => r.id);
const type = (name: string) => ({ id: name, code: name, name });

describe('sortReports', () => {
  const bySeverity = [
    report('high', { severity: 'high' }),
    report('unrated', {}),
    report('critical', { severity: 'critical' }),
    report('low', { severity: 'low' }),
    report('moderate', { severity: 'moderate' }),
  ];

  it('ranks severity by urgency, not alphabetically, unrated last', () => {
    expect(ids(sortReports(bySeverity, 'severity', 'desc'))).toEqual([
      'critical',
      'high',
      'moderate',
      'low',
      'unrated',
    ]);
    expect(ids(sortReports(bySeverity, 'severity', 'asc'))).toEqual([
      'low',
      'moderate',
      'high',
      'critical',
      'unrated',
    ]);
  });

  it('sorts by type name, unclassified last', () => {
    const reports = [
      report('none', {}),
      report('flood', { incidentType: type('Flood') }),
      report('fire', { incidentType: type('Fire') }),
    ];
    expect(ids(sortReports(reports, 'type', 'asc'))).toEqual([
      'fire',
      'flood',
      'none',
    ]);
    expect(ids(sortReports(reports, 'type', 'desc'))).toEqual([
      'flood',
      'fire',
      'none',
    ]);
  });

  it('sorts by time received', () => {
    const reports = [
      report('mid', { createdAt: '2026-12-02T00:00:00Z' }),
      report('old', { createdAt: '2026-12-01T00:00:00Z' }),
      report('new', { createdAt: '2026-12-03T00:00:00Z' }),
    ];
    expect(ids(sortReports(reports, 'received', 'desc'))).toEqual([
      'new',
      'mid',
      'old',
    ]);
    expect(ids(sortReports(reports, 'received', 'asc'))).toEqual([
      'old',
      'mid',
      'new',
    ]);
  });
});
