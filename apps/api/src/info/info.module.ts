import { Module } from '@nestjs/common';
import { FaqController } from './faq.controller.js';
import { HotlinesController } from './hotlines.controller.js';
import { InfoRepository } from './info.repository.js';
import { InfoService } from './info.service.js';
import { KnowledgeController } from './knowledge.controller.js';
import { OfficeController } from './office.controller.js';

/** Office info, hotlines and the knowledge base (EP4). */
@Module({
  controllers: [
    HotlinesController,
    FaqController,
    OfficeController,
    KnowledgeController,
  ],
  providers: [InfoService, InfoRepository],
  exports: [InfoService],
})
export class InfoModule {}
