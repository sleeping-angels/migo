import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import {
  advisoryCreateSchema,
  broadcastIdParamsSchema,
  broadcastSummarySchema,
} from '@repo/shared';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { Roles } from '../auth/roles.decorator.js';
import { BroadcastsService } from './broadcasts.service.js';

class BroadcastSummaryDto extends createZodDto(broadcastSummarySchema, {
  codec: true,
}) {}
class AdvisoryCreateDto extends createZodDto(advisoryCreateSchema) {}
class BroadcastIdParamsDto extends createZodDto(broadcastIdParamsSchema) {}

@Roles(['responder', 'admin'])
@Controller('broadcasts')
export class BroadcastsController {
  constructor(private readonly broadcasts: BroadcastsService) {}

  @Post('advisories')
  @ZodResponse({ status: 201, type: BroadcastSummaryDto })
  createAdvisory(
    @Body() input: AdvisoryCreateDto,
    @Session() session: UserSession,
  ) {
    return this.broadcasts.createAdvisory(input, session.user.id);
  }

  @Post(':id/resend')
  @ZodResponse({ status: 201, type: BroadcastSummaryDto })
  async resendAdvisory(
    @Param() { id }: BroadcastIdParamsDto,
    @Session() session: UserSession,
  ) {
    const summary = await this.broadcasts.resendAdvisory(id, session.user.id);
    if (!summary) throw new NotFoundException('Broadcast not found');
    return summary;
  }

  @Get(['advisories', 'advisories/recent'])
  @ZodResponse({ type: [BroadcastSummaryDto] })
  findRecentAdvisories() {
    return this.broadcasts.findRecentAdvisories();
  }

  @Get(':id')
  @ZodResponse({ type: BroadcastSummaryDto })
  async findOne(@Param() { id }: BroadcastIdParamsDto) {
    const summary = await this.broadcasts.findAdvisorySummary(id);
    if (!summary) throw new NotFoundException('Broadcast not found');
    return summary;
  }
}
