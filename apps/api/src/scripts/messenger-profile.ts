/**
 * Sets the MIGO Page's Get Started button and persistent menu through the
 * Messenger Profile API. Run with `pnpm --filter api messenger:profile` after
 * the Page token is set, and again whenever the menu changes.
 */
import { env } from '../config/env.js';
import {
  CHECK_STATUS_CHOICE,
  GET_STARTED_PAYLOAD,
  NEW_REPORT_CHOICE,
} from '../intake/chat-intake.service.js';
import { EDIT_PROFILE_CHOICE } from '../residents/profile-chat.service.js';
import { GRAPH_API } from '../channels/messenger.js';

const token = env.FACEBOOK_PAGE_ACCESS_TOKEN;
if (!token) {
  console.error('FACEBOOK_PAGE_ACCESS_TOKEN is unset');
  process.exit(1);
}

// A tap sends its payload as a message, so each payload is the text a
// resident would type.
const menu = [
  { title: 'Report an incident', payload: NEW_REPORT_CHOICE },
  { title: CHECK_STATUS_CHOICE, payload: CHECK_STATUS_CHOICE },
  { title: EDIT_PROFILE_CHOICE, payload: EDIT_PROFILE_CHOICE },
];

const url = new URL(`${GRAPH_API}/me/messenger_profile`);
url.searchParams.set('access_token', token);
const response = await fetch(url, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    // Messenger shows the persistent menu only once Get Started is set.
    get_started: { payload: GET_STARTED_PAYLOAD },
    persistent_menu: [
      {
        locale: 'default',
        composer_input_disabled: false,
        call_to_actions: menu.map((item) => ({ type: 'postback', ...item })),
      },
    ],
  }),
});
const body = (await response.json()) as { error?: { message: string } };
if (!response.ok || body.error) {
  console.error(
    `Setting the Messenger profile failed: ${body.error?.message ?? response.status}`,
  );
  process.exit(1);
}
console.log('Set the Get Started button and persistent menu.');
