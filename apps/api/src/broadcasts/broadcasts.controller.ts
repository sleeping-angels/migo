import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  advisoryCreateSchema,
  advisoryPublishSchema,
  broadcastDetailSchema,
  broadcastIdParamsSchema,
  broadcastPageQuerySchema,
  broadcastPageSchema,
  broadcastReachQuerySchema,
  broadcastReachSchema,
  broadcastResponseParamsSchema,
  broadcastSummarySchema,
  createdReportSchema,
  dashboardReportInputSchema,
  surveyCreateSchema,
} from '@repo/shared';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { Roles } from '../auth/roles.decorator.js';
import { BroadcastsService } from './broadcasts.service.js';

class BroadcastSummaryDto extends createZodDto(broadcastSummarySchema, {
  codec: true,
}) {}
class BroadcastDetailDto extends createZodDto(broadcastDetailSchema, {
  codec: true,
}) {}
class BroadcastPageDto extends createZodDto(broadcastPageSchema, {
  codec: true,
}) {}
class AdvisoryCreateDto extends createZodDto(advisoryCreateSchema) {}
class AdvisoryPublishDto extends createZodDto(advisoryPublishSchema) {}
class SurveyCreateDto extends createZodDto(surveyCreateSchema) {}
class BroadcastIdParamsDto extends createZodDto(broadcastIdParamsSchema) {}
class BroadcastResponseParamsDto extends createZodDto(
  broadcastResponseParamsSchema,
) {}
class DashboardReportInputDto extends createZodDto(
  dashboardReportInputSchema,
) {}
class BroadcastPageQueryDto extends createZodDto(broadcastPageQuerySchema) {}
class BroadcastReachQueryDto extends createZodDto(broadcastReachQuerySchema) {}
class BroadcastReachDto extends createZodDto(broadcastReachSchema) {}
class CreatedReportDto extends createZodDto(createdReportSchema) {}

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

  @Post('surveys')
  @ZodResponse({ status: 201, type: BroadcastSummaryDto })
  createSurvey(
    @Body() input: SurveyCreateDto,
    @Session() session: UserSession,
  ) {
    return this.broadcasts.createSurvey(input, session.user.id);
  }

  /** Counts who a broadcast to this target would reach; sends nothing. */
  @Post('reach')
  @HttpCode(200)
  @ZodResponse({ type: BroadcastReachDto })
  estimateReach(@Body() target: BroadcastReachQueryDto) {
    return this.broadcasts.estimateReach(target);
  }

  @Get(['advisories', 'advisories/recent'])
  @ZodResponse({ type: [BroadcastSummaryDto] })
  findRecentAdvisories() {
    return this.broadcasts.findRecentAdvisories();
  }

  @Get()
  @ZodResponse({ type: BroadcastPageDto })
  findBroadcastPage(@Query() query: BroadcastPageQueryDto) {
    return this.broadcasts.findBroadcastPage(query);
  }

  @Get(':id')
  @ZodResponse({ type: BroadcastDetailDto })
  async findOne(@Param() { id }: BroadcastIdParamsDto) {
    const details = await this.broadcasts.findBroadcastDetails(id);
    if (!details) throw new NotFoundException('Broadcast not found');
    return details;
  }

  @Patch(':id/publish')
  @ZodResponse({ type: BroadcastDetailDto })
  setPublished(
    @Param() { id }: BroadcastIdParamsDto,
    @Body() input: AdvisoryPublishDto,
  ) {
    return this.broadcasts.setAdvisoryPublished(id, input.isPublished);
  }

  @Post(':id/responses/:responseId/escalate')
  @ZodResponse({ status: 201, type: CreatedReportDto })
  escalateSurveyResponse(
    @Param() { id, responseId }: BroadcastResponseParamsDto,
    @Body() input: DashboardReportInputDto,
    @Session() session: UserSession,
  ) {
    return this.broadcasts.escalateSurveyResponse(
      id,
      responseId,
      input,
      session.user.id,
    );
  }
}
