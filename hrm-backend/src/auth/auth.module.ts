import { Module } from '@nestjs/common';
import { JwtModule, type JwtSignOptions } from '@nestjs/jwt';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { PermissionsGuard } from './guards/permissions.guard.js';
import { PermissionEvaluationService } from './services/permission-evaluation.service.js';

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => {
        const secret = process.env.JWT_ACCESS_SECRET;
        if (!secret) {
          throw new Error('JWT_ACCESS_SECRET environment variable is required');
        }
        const expiresIn = (process.env.JWT_ACCESS_EXPIRES_IN ||
          '15m') as JwtSignOptions['expiresIn'];

        return {
          secret,
          signOptions: {
            expiresIn,
          },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtAuthGuard,
    PermissionEvaluationService,
    PermissionsGuard,
  ],
  exports: [
    AuthService,
    JwtAuthGuard,
    PermissionEvaluationService,
    PermissionsGuard,
    JwtModule,
  ],
})
export class AuthModule {}
