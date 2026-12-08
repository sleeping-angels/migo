import { defaultOfficeInfo } from '@repo/shared';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders, respondWith } from '@/testing/render';
import { OfficeInfoPage } from './office-info-page';

describe('OfficeInfoPage', () => {
  it('shows the office details the API returns', async () => {
    respondWith(200, {
      ...defaultOfficeInfo,
      address: 'New Municipal Hall, Miagao, Iloilo',
      staff: 'Head · Operations · Volunteers',
    });
    renderWithProviders(<OfficeInfoPage />);

    expect(
      await screen.findByText('New Municipal Hall, Miagao, Iloilo'),
    ).toBeDefined();
    expect(screen.getByText('Head · Operations · Volunteers')).toBeDefined();
  });

  it('keeps showing the defaults when the API fails', async () => {
    respondWith(500);
    renderWithProviders(<OfficeInfoPage />);

    expect(await screen.findByText(defaultOfficeInfo.address)).toBeDefined();
  });
});
