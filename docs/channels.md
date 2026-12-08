# Channels

The only path between MIGO and the chat platforms. Intake, feedback and broadcasts go through `ChannelsService` and never call Meta directly.

- API: `apps/api/src/channels/`

One Chat SDK bot (`bot.ts`) holds an adapter per channel, keyed by `source_channel`. Chat SDK's `Thread` and `Message` are the shared internal format. Its state (`chat_state_*` tables) comes from `@chat-adapter/state-pg` on the same database.

## Receiving

`/webhooks/:platform` forwards to that adapter, which verifies the request. Each resident message:

1. is saved as a `Message` row, creating a `Resident` and `ResidentChannel` on first contact, before the webhook is answered. If the save fails, the webhook returns 500 and the platform retries.
2. is dropped if its `(channel, external_id)` already exists, so retries never reach handlers twice
3. goes to every handler registered with `onMessage`, after the webhook is answered

Import `ChannelsModule` and inject `ChannelsService`:

```ts
@Injectable()
export class IntakeService implements OnModuleInit {
  constructor(private readonly channels: ChannelsService) {}

  onModuleInit() {
    this.channels.onMessage(
      async (thread, message, { messageId, residentId }) => {
        // ...
      },
    );
  }
}
```

Handlers run after the webhook is answered, so slow work such as a Gemini call doesn't delay the acknowledgment. A resident's messages reach handlers one at a time, in order; different residents' run in parallel. A failing handler is logged; the message stays saved. On shutdown, pending handlers finish first.

Messenger postbacks, the taps on the persistent menu and Get Started, are saved and handled the same way: as a message whose text is the postback's payload. The menu's payloads are the texts a resident would type ("New report", "Check status", "Edit profile"), so a tap works like typing it. Get Started sends "Get started", which intake answers with a greeting and the hotline.

The third argument also carries `firstContact`, true when the message created the resident.

`senderName(thread)` returns the name the sender goes by on the platform: on Messenger, `first_name` and `last_name` from the profile Chat SDK fetches through the Graph API (`profileName` in `channels/messenger.ts`). It's null on other channels, when the profile has no name, or when the lookup fails. It may be a nickname, so treat it as a guess.

## Sending

```ts
await this.channels.send(residentId, 'messenger', text, { reportId });
```

`send` posts to the resident's identity on that channel and saves an outbound `Message` row. It throws when the resident has never used the channel or the platform refuses, for example outside Meta's 24-hour window.

Broadcasts create a Messenger delivery record for every opted-in resident in the selected target. Residents without a Messenger identity or inbound-message timestamp are recorded as `failed` without a send. A last inbound message older than 24 hours is recorded as `outside_window` without contacting Meta; sends within the window are recorded as `sent` or `failed`.

Pass `choices` to offer answers the resident can tap instead of typing:

```ts
await this.channels.send(residentId, 'messenger', 'Is anyone hurt?', {
  reportId,
  choices: ['Yes', 'No', "Don't know"],
});
```

On Messenger they're quick replies (up to 13, titles cut at 20 characters), sent straight to the Graph API by `channels/messenger.ts` because Chat SDK's adapter doesn't support them. A tap arrives as an ordinary message whose text is the choice, so handlers treat it like typed text. Other channels list the choices under the text.

## Messenger setup

Messenger is disabled, and its webhook returns 404, unless all three env vars are set:

| Var                          | Where to get it                                                                                                  |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `FACEBOOK_APP_SECRET`        | Meta app > App settings > Basic > App secret                                                                     |
| `FACEBOOK_PAGE_ACCESS_TOKEN` | Use cases > Messenger from Meta > Customize > Messenger API Settings > Generate access tokens, for the MIGO Page |
| `FACEBOOK_VERIFY_TOKEN`      | Any random string (`openssl rand -hex 16`)                                                                       |

In the same Messenger API Settings:

1. Set the callback URL to `https://<api host>/webhooks/messenger` and the verify token to `FACEBOOK_VERIFY_TOKEN`, then Verify and save. The API must be running and reachable over HTTPS.
2. Subscribe the Page to the `messages` and `messaging_postbacks` fields.
3. Set the Page's Get Started button and persistent menu (Report an incident, Check status, Edit profile) with `pnpm --filter api messenger:profile`. Run it again whenever the menu changes in `src/scripts/messenger-profile.ts`.

For local development, expose the API with a tunnel (`ngrok http 3000`) and use its URL as the callback. Until App Review (#21) is approved, only people with an admin, developer or tester role on the app can message the Page.
