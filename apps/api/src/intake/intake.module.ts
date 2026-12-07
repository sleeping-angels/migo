import { Module } from '@nestjs/common';
import { ChannelsModule } from '../channels/channels.module.js';
import { env } from '../config/env.js';
import { FeedbackModule } from '../feedback/feedback.module.js';
import { GeoModule } from '../geo/geo.module.js';
import { InfoModule } from '../info/info.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { ResidentsModule } from '../residents/residents.module.js';
import { TriageModule } from '../triage/triage.module.js';
import { ChatIntakeService } from './chat-intake.service.js';
import { ClairicClassifier } from './clairic-classifier.js';
import {
  firstOf,
  MESSAGE_CLASSIFIER,
  type MessageClassifier,
} from './classifier.js';
import { ExtractionSpecService } from './extraction.js';
import { GeminiClassifier } from './gemini-classifier.js';
import { IntakeController } from './intake.controller.js';
import { IntakeRepository } from './intake.repository.js';
import { IntakeService } from './intake.service.js';

@Module({
  imports: [
    ChannelsModule,
    FeedbackModule,
    GeoModule,
    InfoModule,
    RealtimeModule,
    ResidentsModule,
    TriageModule,
  ],
  controllers: [IntakeController],
  providers: [
    IntakeService,
    IntakeRepository,
    ChatIntakeService,
    ExtractionSpecService,
    ClairicClassifier,
    GeminiClassifier,
    {
      provide: MESSAGE_CLASSIFIER,
      inject: [ClairicClassifier, GeminiClassifier],
      useFactory: (clairic: ClairicClassifier, gemini: GeminiClassifier) => {
        // System 1: typed models that answer in one pass, in under a second.
        const system1: MessageClassifier[] = [];
        if (env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN) {
          system1.push(clairic);
        }
        // System 2: LLMs, only when every System 1 model fails.
        const system2: MessageClassifier[] = [];
        if (env.GOOGLE_GENERATIVE_AI_API_KEY) system2.push(gemini);
        // When both tiers fail, chat falls back to the guided form.
        return firstOf([firstOf(system1), firstOf(system2)]);
      },
    },
  ],
  exports: [IntakeService, IntakeRepository],
})
export class IntakeModule {}
