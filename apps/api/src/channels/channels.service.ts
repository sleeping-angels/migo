import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { SourceChannel } from '@repo/shared';
import { type ActionEvent, Message, type Thread } from 'chat';
import { BOT, type Bot } from './bot.js';
import {
  ChannelsRepository,
  type RecordedMessage,
} from './channels.repository.js';

export type { RecordedMessage } from './channels.repository.js';
import { profileName, sendQuickReplies } from './messenger.js';

type Handler = (
  thread: Thread,
  message: Message,
  recorded: RecordedMessage,
) => Promise<boolean | void>;

interface RegisteredHandler {
  priority: number;
  handle: Handler;
}

export interface SendOptions {
  reportId?: string;
  /** The responder who wrote it; omit for the bot. */
  senderId?: string;
  /**
   * Answers the resident can tap instead of typing; a tap arrives as a
   * message with that text. Listed in the text where taps aren't supported.
   */
  choices?: string[];
  /** Opaque values sent by a platform quick reply instead of its title. */
  choicePayloads?: string[];
}

/** Messenger shares locations as coordinates, which Chat SDK drops. */
function attachmentsOf(message: Message) {
  const raw = message.raw as {
    message?: {
      attachments?: {
        type: string;
        payload?: { coordinates?: { lat: number; long: number } };
      }[];
    };
  };
  const locations = (raw.message?.attachments ?? []).flatMap(
    ({ type, payload }) =>
      type === 'location' && payload?.coordinates
        ? [
            {
              type,
              lng: payload.coordinates.long,
              lat: payload.coordinates.lat,
            },
          ]
        : [],
  );
  const media = message.attachments.map(({ type, url }) => ({ type, url }));
  const all = [...locations, ...media];
  return all.length ? all : null;
}

/**
 * Wraps the Chat SDK bot. Every inbound message is saved before modules see
 * it, and every outbound one after it is sent.
 */
@Injectable()
export class ChannelsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChannelsService.name);
  private readonly handlers: RegisteredHandler[] = [];
  /** Each resident's pending handler runs, so their messages go in order. */
  private readonly queues = new Map<string, Promise<void>>();

  constructor(
    @Inject(BOT) private readonly bot: Bot,
    private readonly repository: ChannelsRepository,
  ) {
    bot.onDirectMessage((thread, message) => this.receive(thread, message));
    bot.onAction((event) => this.receiveAction(event));
  }

  async onModuleInit() {
    if (!this.bot.webhooks.messenger) {
      this.logger.warn('Messenger is disabled: FACEBOOK_* env vars are unset');
    }
    await this.bot.initialize();
  }

  async onModuleDestroy() {
    while (this.queues.size) await Promise.all(this.queues.values());
    await this.bot.shutdown();
  }

  /**
   * Runs for each new resident message, including postbacks, after it is
   * saved and the webhook is answered. A resident's messages reach handlers one at a time, in order.
   */
  onMessage(handler: Handler, priority = 0) {
    this.handlers.push({ priority, handle: handler });
    this.handlers.sort((left, right) => right.priority - left.priority);
  }

  /**
   * Waits for inbound messages to be saved before answering, so a failed
   * save makes the platform retry the delivery.
   */
  async handleWebhook(platform: string, request: Request) {
    const webhook = this.bot.webhooks[platform];
    if (!webhook) return new Response('Not Found', { status: 404 });
    const tasks: Promise<unknown>[] = [];
    const response = await webhook(request, {
      waitUntil: (task) => tasks.push(task),
      propagateHandlerErrors: true,
      // The Message table dedupes permanently, and Chat SDK's dedup would
      // drop the retry of a failed save.
      deduplicate: false,
    });
    const results = await Promise.allSettled(tasks);
    return results.some((result) => result.status === 'rejected')
      ? new Response('Internal Server Error', { status: 500 })
      : response;
  }

  /**
   * The name the sender goes by on the platform, such as their Facebook
   * name, or null when the platform has none or the lookup fails. It may be
   * a nickname, so treat it as a guess.
   */
  async senderName(thread: Thread): Promise<string | null> {
    if (thread.adapter.name !== 'messenger') return null;
    try {
      const info = await thread.adapter.fetchThread(thread.id);
      return profileName(info.metadata);
    } catch (error) {
      this.logger.warn(`Looking up a sender's name failed: ${String(error)}`);
      return null;
    }
  }

  /** Sends to a resident and saves the Message. Returns its ID. */
  async send(
    residentId: string,
    channel: SourceChannel,
    text: string,
    options: SendOptions = {},
  ) {
    const recipient = await this.repository.findExternalId(residentId, channel);
    if (!recipient) {
      throw new Error(`Resident ${residentId} has no ${channel} identity`);
    }
    const { choices, choicePayloads, ...record } = options;
    let externalId: string;
    if (choices?.length && channel === 'messenger') {
      externalId = await sendQuickReplies(
        recipient,
        text,
        choices,
        choicePayloads,
      );
    } else {
      const body = choices?.length ? `${text}\n${choices.join(' · ')}` : text;
      externalId = (await this.bot.thread(`${channel}:${recipient}`).post(body))
        .id;
    }
    return this.repository.recordOutbound({
      ...record,
      residentId,
      channel,
      body: text,
      externalId,
    });
  }

  private async receive(thread: Thread, message: Message) {
    const text = typeof message.text === 'string' ? message.text.trim() : '';
    const recorded = await this.repository.recordInbound({
      channel: thread.adapter.name as SourceChannel,
      senderExternalId: message.author.userId,
      externalId: message.id,
      body: text || null,
      attachments: attachmentsOf(message),
    });
    if (!recorded) return;
    // Don't hold the webhook: the message is saved, so a retry can't help.
    const key = recorded.residentId;
    const run = (this.queues.get(key) ?? Promise.resolve()).then(() =>
      this.dispatch(thread, message, recorded),
    );
    this.queues.set(key, run);
    void run.then(() => {
      if (this.queues.get(key) === run) this.queues.delete(key);
    });
  }

  /**
   * A postback, such as a persistent menu or Get Started tap, handled as a
   * message whose text is its payload, so a tap works like typing it.
   */
  private async receiveAction(event: ActionEvent) {
    if (!event.thread) return;
    // Without a mid the adapter falls back to `postback:<timestamp>`, which
    // two residents could share; the sender keeps it unique per channel.
    const id = event.messageId.startsWith('postback:')
      ? `${event.messageId}:${event.user.userId}`
      : event.messageId;
    await this.receive(
      event.thread as Thread,
      new Message({
        id,
        threadId: event.threadId,
        text: event.actionId,
        formatted: { type: 'root', children: [] },
        raw: event.raw,
        author: event.user,
        metadata: { dateSent: new Date(), edited: false },
        attachments: [],
      }),
    );
  }

  private async dispatch(
    thread: Thread,
    message: Message,
    recorded: RecordedMessage,
  ) {
    for (const handler of this.handlers) {
      try {
        const handled = await handler.handle(thread, message, recorded);
        if (handled) return;
      } catch (error) {
        this.logger.error(`Message handler failed: ${String(error)}`);
      }
    }
  }
}
