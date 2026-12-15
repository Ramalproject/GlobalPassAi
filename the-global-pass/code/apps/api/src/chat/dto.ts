import { IsIn, IsOptional, IsString, Length } from 'class-validator';

export class ChatMessageDto {
  @IsString() @Length(1, 2000) text: string;
}

export class ListConversationsDto {
  @IsOptional() @IsIn(['waiting', 'answered', 'closed', 'assistant']) status?: 'waiting' | 'answered' | 'closed' | 'assistant';
}
