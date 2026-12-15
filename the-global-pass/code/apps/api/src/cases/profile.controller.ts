import { Body, Controller, Get, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Allow, Caller, type Principal } from '../common/principal';
import { SaveAnswersDto } from './dto';
import { ProfileService } from './profile.service';

const Student = () => Query('clientId', new ParseUUIDPipe({ version: '4', optional: true }));

@ApiTags('Profile') @ApiBearerAuth()
@Controller({ path: 'profile', version: '1' })
export class ProfileController {
  constructor(private readonly profile: ProfileService) {}

  @Get() @Allow({ roles: ['client', 'agent'] })
  @ApiQuery({ name: 'clientId', required: false, description: 'For an agent: which of their students.' })
  @ApiOperation({ summary: 'The student’s profile', description: 'General details every application asks for: personal, passport, address, family, education and occupation. They are the same answers the forms use, so a detail saved here is already on every form.' })
  get(@Caller() p: Principal, @Student() clientId?: string) { return this.profile.get(p, clientId); }

  @Put() @Allow({ roles: ['client', 'agent'] })
  @ApiQuery({ name: 'clientId', required: false, description: 'For an agent: which of their students.' })
  @ApiOperation({ summary: 'Save profile details', description: 'Send field key to value. An empty string clears a detail.' })
  save(@Caller() p: Principal, @Body() dto: SaveAnswersDto, @Student() clientId?: string) { return this.profile.save(p, dto.answers, clientId); }
}
