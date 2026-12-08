import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import {
  knowledgeEntryCreateSchema,
  knowledgeEntryIdParamsSchema,
  knowledgeEntrySchema,
  knowledgeEntryUpdateSchema,
} from '@repo/shared';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { Roles } from '../auth/roles.decorator.js';
import { InfoService } from './info.service.js';

class KnowledgeEntryDto extends createZodDto(knowledgeEntrySchema, {
  codec: true,
}) {}
class KnowledgeEntryIdParamsDto extends createZodDto(
  knowledgeEntryIdParamsSchema,
) {}
class KnowledgeEntryCreateDto extends createZodDto(
  knowledgeEntryCreateSchema,
) {}
class KnowledgeEntryUpdateDto extends createZodDto(
  knowledgeEntryUpdateSchema,
) {}

@Roles(['admin'])
@Controller('info/knowledge')
export class KnowledgeController {
  constructor(private readonly info: InfoService) {}

  /** Every entry, retired ones included (FR17). */
  @Get()
  @ZodResponse({ type: [KnowledgeEntryDto] })
  list() {
    return this.info.knowledge();
  }

  /** Adds an active entry that `/faq` and chat answers use at once. */
  @Post()
  @ZodResponse({ status: 201, type: KnowledgeEntryDto })
  create(
    @Body() body: KnowledgeEntryCreateDto,
    @Session() session: UserSession,
  ) {
    return this.info.createKnowledge(body, session.user.id);
  }

  /** Edits, retires or restores one entry. */
  @Patch(':id')
  @ZodResponse({ type: KnowledgeEntryDto })
  update(
    @Param() { id }: KnowledgeEntryIdParamsDto,
    @Body() body: KnowledgeEntryUpdateDto,
    @Session() session: UserSession,
  ) {
    return this.info.updateKnowledge(id, body, session.user.id);
  }
}
