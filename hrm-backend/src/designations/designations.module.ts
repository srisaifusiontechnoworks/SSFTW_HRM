import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DesignationsController } from './designations.controller.js';
import { DesignationsService } from './designations.service.js';

@Module({
  imports: [AuthModule],
  controllers: [DesignationsController],
  providers: [DesignationsService],
  exports: [DesignationsService],
})
export class DesignationsModule {}
