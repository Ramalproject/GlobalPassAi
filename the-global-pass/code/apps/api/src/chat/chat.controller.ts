import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Allow, Caller, type Principal } from '../common/principal';
import { ChatService } from './chat.service';
import { ChatMessageDto, ListConversationsDto } from './dto';

const Id = () => Param('id', new ParseUUIDPipe({ version: '4' }));

@ApiTags('Assistant and conversations') @ApiBearerAuth()
@Controller({ path: 'chat', version: '1' })
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get() @Allow({ roles: ['client'] })
  @ApiOperation({ summary: 'The client’s current conversation', description: 'With the portal assistant or, after a handover, with the portal’s team. Opening it marks the team’s replies as read.' })
  open(@Caller() p: Principal) { return this.chat.open(p); }

  @Post('messages') @HttpCode(200) @Throttle({ default: { limit: 30, ttl: 60_000 } }) @Allow({ roles: ['client'] })
  @ApiOperation({ summary: 'Send a message', description: 'The assistant answers from the catalogue, the portal’s fees and the client’s own applications. It is a set of rules, not a language model. Once the conversation is with the team, the team answers.' })
  say(@Caller() p: Principal, @Body() dto: ChatMessageDto) { return this.chat.say(p, dto.text); }

  @Post('handover') @HttpCode(200) @Allow({ roles: ['client'] })
  @ApiOperation({ summary: 'Pass the conversation to the portal’s team' })
  handover(@Caller() p: Principal) { return this.chat.handover(p); }

  @Post('end') @HttpCode(200) @Allow({ roles: ['client'] })
  @ApiOperation({ summary: 'End the conversation' })
  end(@Caller() p: Principal) { return this.chat.end(p); }

  @Get('waiting')
  @ApiOperation({ summary: 'Unread team replies for a client, or conversations waiting for the team' })
  waiting(@Caller() p: Principal) { return this.chat.waiting(p); }

  @Get('conversations') @Allow({ roles: ['admin', 'superadmin'] })
  @ApiOperation({ summary: 'Conversations handed to the team', description: 'Newest first. Add status=assistant to see the ones the assistant handled alone.' })
  list(@Caller() p: Principal, @Query() q: ListConversationsDto) { return this.chat.list(p, q.status); }

  @Get('conversations/:id') @Allow({ roles: ['admin', 'superadmin'] })
  @ApiOperation({ summary: 'One conversation with every message' })
  get(@Caller() p: Principal, @Id() id: string) { return this.chat.get(p, id); }

  @Post('conversations/:id/reply') @HttpCode(200) @Allow({ roles: ['admin', 'superadmin'] })
  @ApiOperation({ summary: 'Reply to the client as the team' })
  reply(@Caller() p: Principal, @Id() id: string, @Body() dto: ChatMessageDto) { return this.chat.reply(p, id, dto.text); }

  @Post('conversations/:id/close') @HttpCode(200) @Allow({ roles: ['admin', 'superadmin'] })
  @ApiOperation({ summary: 'Close a conversation' })
  close(@Caller() p: Principal, @Id() id: string) { return this.chat.close(p, id); }
}
