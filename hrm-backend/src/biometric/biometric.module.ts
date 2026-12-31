import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import express from 'express';
import { AuthModule } from '../auth/auth.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { BiometricAdminController, BiometricController } from './biometric.controller.js';
import { BiometricService } from './biometric.service.js';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [BiometricController, BiometricAdminController],
  providers: [BiometricService],
  exports: [BiometricService],
})
export class BiometricModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(express.text({ type: '*/*', limit: '1mb' }))
      .forRoutes(BiometricController);
  }
}
