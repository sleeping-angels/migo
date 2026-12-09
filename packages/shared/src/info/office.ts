import { z } from 'zod';
import { geoPoint } from '../codecs.js';

/** MDRRMO's public office details, as `/info` and the chatbot show them. */
export const officeInfoSchema = z.object({
  name: z.string(),
  address: z.string(),
  /** Where the office is; `/info` and the responders' map pin it here. */
  location: geoPoint,
  /** When the office and its operations center are open. */
  hours: z.string(),
  /** The office's own landline, separate from the partner-agency hotlines. */
  phone: z.string(),
  /** The Facebook page residents can message, as shown on `/info`. */
  facebook: z.string(),
  /** Who works at the office, by role; there is no public directory yet. */
  staff: z.string(),
});
export type OfficeInfo = z.infer<typeof officeInfoSchema>;

const field = (message: string, max = 300) =>
  z.string().trim().min(1, message).max(max);

/** What the office-info form asks for; every field is edited together. */
export const officeInfoUpdateSchema = z.object({
  name: field('Enter the office name', 120),
  address: field('Enter the address'),
  location: geoPoint,
  hours: field('Enter the office hours', 120),
  phone: field('Enter the phone number', 40),
  facebook: field('Enter the Facebook page', 200),
  staff: field('Enter the staff roles', 500),
});
export type OfficeInfoUpdate = z.infer<typeof officeInfoUpdateSchema>;

/**
 * The office details a migration seeds and the API falls back to when the row
 * can't be read, so `/info` and chat answers survive a database outage.
 */
export const defaultOfficeInfo = {
  name: 'MDRRMO Miagao',
  address: 'MDRRM Emergency Operation Center, Igtuba, Miagao, Iloilo',
  /* The office's own Google Maps listing, given by the team. */
  location: { lng: 122.2445867, lat: 10.6435117 },
  hours: 'Open 24/7 for emergencies',
  phone: '(033) 315-0000',
  facebook: 'MIGO Miagao page',
  staff: 'Head: MDRRM Officer · Operations · Admin',
} satisfies OfficeInfo;
