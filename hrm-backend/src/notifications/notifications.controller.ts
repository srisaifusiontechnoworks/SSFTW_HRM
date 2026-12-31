import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { DeactivatePushDto } from './dto/deactivate-push.dto.js';
import { SubscribePushDto } from './dto/subscribe-push.dto.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('push/vapid-public-key')
  @ApiOperation({ summary: 'Get public VAPID key for Web Push' })
  getVapidPublicKey() {
    return this.notificationsService.getVapidPublicKey();
  }

  @Post('push/subscribe')
  @ApiOperation({ summary: 'Register or reassign browser push subscription' })
  subscribePush(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SubscribePushDto,
  ) {
    return this.notificationsService.subscribePush(user.id, dto);
  }

  @Post('push/deactivate')
  @ApiOperation({ summary: 'Deactivate current user push subscription' })
  deactivatePush(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: DeactivatePushDto,
  ) {
    return this.notificationsService.deactivatePush(user.id, dto.endpoint);
  }

  @Get('in-app')
  @ApiOperation({ summary: 'List current user in-app notifications' })
  getInAppNotifications(
    @CurrentUser() user: AuthenticatedUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('unreadOnly') unreadOnly?: string,
  ) {
    const p = page ? Number(page) : 1;
    const l = limit ? Number(limit) : 20;
    const unread = unreadOnly === 'true';
    return this.notificationsService.getInAppNotifications(
      user.id,
      p,
      l,
      unread,
    );
  }

  @Patch('in-app/:id/read')
  @ApiOperation({ summary: 'Mark own in-app notification as read' })
  markAsRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.notificationsService.markAsRead(user.id, id);
  }
}
