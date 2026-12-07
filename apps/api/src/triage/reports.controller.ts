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
  attentionQueueSchema,
  reportCorrectionSchema,
  reportDetailSchema,
  reportFeedItemSchema,
  reportIdParamsSchema,
  reportListQuerySchema,
  reportPageQuerySchema,
  reportPageSchema,
  reportStatusChangeSchema,
  reportStatusUndoSchema,
  reportSummarySchema,
  reportTrendsQuerySchema,
  reportTrendsSchema,
  responseTimesSchema,
} from '@repo/shared';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { Roles } from '../auth/roles.decorator.js';
import { ReportInsightsService } from './report-insights.service.js';
import { ReportsService } from './reports.service.js';

// codec: the methods return Dates; the serializer encodes them to ISO strings.
class ReportFeedItemDto extends createZodDto(reportFeedItemSchema, {
  codec: true,
}) {}
class ReportDetailDto extends createZodDto(reportDetailSchema, {
  codec: true,
}) {}
class ReportPageDto extends createZodDto(reportPageSchema, { codec: true }) {}
class ReportPageQueryDto extends createZodDto(reportPageQuerySchema) {}
class ReportListQueryDto extends createZodDto(reportListQuerySchema) {}
class ReportSummaryDto extends createZodDto(reportSummarySchema) {}
class ResponseTimesDto extends createZodDto(responseTimesSchema) {}
class ReportTrendsDto extends createZodDto(reportTrendsSchema, {
  codec: true,
}) {}
class ReportTrendsQueryDto extends createZodDto(reportTrendsQuerySchema) {}
class AttentionQueueDto extends createZodDto(attentionQueueSchema, {
  codec: true,
}) {}

// The global ZodValidationPipe rejects a non-UUID id with a 400.
class ReportIdParamsDto extends createZodDto(reportIdParamsSchema) {}
class ReportCorrectionDto extends createZodDto(reportCorrectionSchema) {}
class ReportStatusChangeDto extends createZodDto(reportStatusChangeSchema) {}
class ReportStatusUndoDto extends createZodDto(reportStatusUndoSchema) {}

// Every route exposes incident and resident data, so the role check runs on the API (#41).
@Roles(['responder', 'admin'])
@Controller('triage/reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly insights: ReportInsightsService,
  ) {}

  /** Every report that matches `?search=`, `?sort=`, `?dir=` and the filters; all of them without any. */
  @Get()
  @ZodResponse({ type: [ReportFeedItemDto] })
  findAll(@Query() query: ReportListQueryDto) {
    return this.reports.findFeed(query);
  }

  // These routes are declared before `:id` so they match first.

  /** One page of the feed: `?page=`, `?search=`, `?sort=`, `?dir=` and the filters. */
  @Get('page')
  @ZodResponse({ type: ReportPageDto })
  findPage(@Query() query: ReportPageQueryDto) {
    return this.reports.findFeedPage(query);
  }

  /** Open report counts. */
  @Get('summary')
  @ZodResponse({ type: ReportSummaryDto })
  summary() {
    return this.insights.summarize();
  }

  /** Open reports that need a responder, most urgent first. */
  @Get('attention')
  @ZodResponse({ type: AttentionQueueDto })
  attention() {
    return this.insights.attention();
  }

  /** Median times from report to help, this week and last. */
  @Get('response-times')
  @ZodResponse({ type: ResponseTimesDto })
  responseTimes() {
    return this.insights.responseTimes();
  }

  /** Report counts over a range, for the trend charts; `?range=7d` by default. */
  @Get('trends')
  @ZodResponse({ type: ReportTrendsDto })
  trends(@Query() { range }: ReportTrendsQueryDto) {
    return this.insights.trends(range);
  }

  @Get(':id')
  @ZodResponse({ type: ReportDetailDto })
  async findOne(@Param() { id }: ReportIdParamsDto) {
    const detail = await this.reports.findDetail(id);
    if (!detail) throw new NotFoundException('Report not found');
    return detail;
  }

  /** Corrects fields and victims; the responder comes from the session, never the body. */
  @Patch(':id')
  @ZodResponse({ type: ReportDetailDto })
  correct(
    @Param() { id }: ReportIdParamsDto,
    @Body() changes: ReportCorrectionDto,
    @Session() session: UserSession,
  ) {
    return this.reports.correct(id, changes, session.user.id);
  }

  /** Moves the report to the next status; 409 when the lifecycle doesn't allow it. */
  @Post(':id/status')
  @HttpCode(200)
  @ZodResponse({ type: ReportDetailDto })
  changeStatus(
    @Param() { id }: ReportIdParamsDto,
    @Body() { status }: ReportStatusChangeDto,
    @Session() session: UserSession,
  ) {
    return this.reports.changeStatus(id, status, session.user.id);
  }

  /** Reverses this responder's `from` → `to` move from the last few seconds; 409 once it's too late or a newer move came after. */
  @Post(':id/status/undo')
  @HttpCode(200)
  @ZodResponse({ type: ReportDetailDto })
  undoStatusChange(
    @Param() { id }: ReportIdParamsDto,
    @Body() move: ReportStatusUndoDto,
    @Session() session: UserSession,
  ) {
    return this.reports.undoStatusChange(id, move, session.user.id);
  }
}
