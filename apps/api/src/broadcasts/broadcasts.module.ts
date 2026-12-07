import { Module } from '@nestjs/common';
import { ChannelsModule } from '../channels/channels.module.js';
import { IntakeModule } from '../intake/intake.module.js';
import { BroadcastsController } from './broadcasts.controller.js';
import { BroadcastsRepository } from './broadcasts.repository.js';
import { BroadcastsService } from './broadcasts.service.js';
import { PublicAdvisoriesController } from './public-advisories.controller.js';

@Module({
  imports: [ChannelsModule, IntakeModule],
  controllers: [BroadcastsController, PublicAdvisoriesController],
  providers: [BroadcastsService, BroadcastsRepository],
})
export class BroadcastsModule {}
