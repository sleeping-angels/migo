import { env } from '../config/env.js';

/**
 * The sender's name from the Messenger profile Chat SDK fetches with a
 * thread (`first_name`, `last_name`), or null when it has none.
 */
export function profileName(metadata: unknown): string | null {
  const profile = (
    metadata as { profile?: Record<string, unknown> } | undefined
  )?.profile;
  const name = [profile?.first_name, profile?.last_name]
    .filter((part): part is string => typeof part === 'string')
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ');
  return name || null;
}

/** Meta's standard messaging window after a resident's last message. */
export const MESSAGING_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Messenger's limits for quick replies. */
export const MAX_QUICK_REPLIES = 13;
const MAX_QUICK_REPLY_TITLE = 20;

/** Matches the Graph API version Chat SDK's Messenger adapter uses. */
export const GRAPH_API = 'https://graph.facebook.com/v21.0';

/**
 * Sends text with tappable quick replies, which Chat SDK's adapter doesn't
 * support. A tap returns the title and payload as an inbound message.
 * Returns the sent message's ID.
 */
export async function sendQuickReplies(
  recipientId: string,
  text: string,
  choices: string[],
  choicePayloads?: string[],
): Promise<string> {
  if (choicePayloads && choicePayloads.length !== choices.length) {
    throw new Error('Messenger quick reply payload count must match choices');
  }
  const url = new URL(`${GRAPH_API}/me/messages`);
  url.searchParams.set('access_token', env.FACEBOOK_PAGE_ACCESS_TOKEN ?? '');
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      recipient: { id: recipientId },
      messaging_type: 'RESPONSE',
      message: {
        text,
        quick_replies: choices
          .slice(0, MAX_QUICK_REPLIES)
          .map((choice, index) => ({
            content_type: 'text',
            title: choice.slice(0, MAX_QUICK_REPLY_TITLE),
            payload: choicePayloads?.[index] ?? choice,
          })),
      },
    }),
  });
  const body = (await response.json()) as {
    message_id?: string;
    error?: { message: string };
  };
  if (!response.ok || !body.message_id) {
    throw new Error(
      `Messenger quick replies failed: ${body.error?.message ?? response.status}`,
    );
  }
  return body.message_id;
}
