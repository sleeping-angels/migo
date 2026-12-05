import { Module } from '@nestjs/common';
import { ChannelsModule } from '../channels/channels.module.js';
import { BroadcastsController } from './broadcasts.controller.js';
import { BroadcastsRepository } from './broadcasts.repository.js';
import { BroadcastsService } from './broadcasts.service.js';

@Module({
  imports: [ChannelsModule],
  controllers: [BroadcastsController],
  providers: [BroadcastsService, BroadcastsRepository],
})
export class BroadcastsModule {}
