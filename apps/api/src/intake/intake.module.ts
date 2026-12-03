import { Module } from '@nestjs/common';
import { ChannelsModule } from '../channels/channels.module.js';
import { env } from '../config/env.js';
import { GeoModule } from '../geo/geo.module.js';
import { InfoModule } from '../info/info.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { TriageModule } from '../triage/triage.module.js';
import { ChatIntakeService } from './chat-intake.service.js';
import { ClairicClassifier } from './clairic-classifier.js';
import {
  FallbackClassifier,
  MESSAGE_CLASSIFIER,
  type MessageClassifier,
  UnavailableClassifier,
} from './classifier.js';
import { GeminiClassifier } from './gemini-classifier.js';
import { IntakeController } from './intake.controller.js';
import { IntakeRepository } from './intake.repository.js';
import { IntakeService } from './intake.service.js';

@Module({
  imports: [
    ChannelsModule,
    GeoModule,
    InfoModule,
    RealtimeModule,
    TriageModule,
  ],
  controllers: [IntakeController],
  providers: [
    IntakeService,
    IntakeRepository,
    ChatIntakeService,
    ClairicClassifier,
    GeminiClassifier,
    {
      provide: MESSAGE_CLASSIFIER,
      inject: [ClairicClassifier, GeminiClassifier],
      // Clairic first, Gemini if it fails, then the guided form.
      useFactory: (clairic: ClairicClassifier, gemini: GeminiClassifier) => {
        const classifiers: MessageClassifier[] = [];
        if (env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN) {
          classifiers.push(clairic);
        }
        if (env.GOOGLE_GENERATIVE_AI_API_KEY) classifiers.push(gemini);
        if (classifiers.length === 0) return new UnavailableClassifier();
        if (classifiers.length === 1) return classifiers[0];
        return new FallbackClassifier(...classifiers);
      },
    },
  ],
})
export class IntakeModule {}
