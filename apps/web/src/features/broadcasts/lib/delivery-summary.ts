import type { BroadcastSummary, DeliveryStatus } from '@repo/shared';

const deliveryLabels: Record<DeliveryStatus, string> = {
  sent: 'sent',
  queued: 'queued',
  failed: 'failed',
  outside_window: 'outside window',
};

/** Counts come from delivery records, not from the advisory's target. */
export function formatDeliverySummary(
  deliveries: BroadcastSummary['deliveries'],
) {
  const parts = (Object.keys(deliveryLabels) as DeliveryStatus[])
    .filter((status) => deliveries[status] > 0)
    .map((status) => `${deliveries[status]} ${deliveryLabels[status]}`);
  return parts.length ? parts.join(' · ') : 'No recipients';
}
