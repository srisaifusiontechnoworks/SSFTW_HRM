import { Module } from '@nestjs/common';
import { LeavesModule } from '../leaves/leaves.module.js';
import { OvertimeModule } from '../overtime/overtime.module.js';
import { InternalCronController } from './cron.controller.js';

@Module({
  imports: [LeavesModule, OvertimeModule],
  controllers: [InternalCronController],
})
export class CronModule {}
