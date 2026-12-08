import { Body, Controller, Get, Put } from '@nestjs/common';
import { officeInfoSchema, officeInfoUpdateSchema } from '@repo/shared';
import {
  AllowAnonymous,
  Session,
  type UserSession,
} from '@thallesp/nestjs-better-auth';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { Roles } from '../auth/roles.decorator.js';
import { InfoService } from './info.service.js';

class OfficeInfoDto extends createZodDto(officeInfoSchema) {}
class OfficeInfoUpdateDto extends createZodDto(officeInfoUpdateSchema) {}

@Controller('info/office')
export class OfficeController {
  constructor(private readonly info: InfoService) {}

  /** The office details `/info` shows (FR18). */
  @Get()
  @AllowAnonymous()
  @ZodResponse({ type: OfficeInfoDto })
  get() {
    return this.info.office();
  }

  /** Replaces every office field; the admin's save updates `/info` and chat. */
  @Put()
  @Roles(['admin'])
  @ZodResponse({ type: OfficeInfoDto })
  update(@Body() body: OfficeInfoUpdateDto, @Session() session: UserSession) {
    return this.info.saveOffice(body, session.user.id);
  }
}
