import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PiiCryptoService } from '../common/pii-crypto.service.js';
import { EmployeeDocumentsService } from './employee-documents.service.js';
import { EmployeeIdentityService } from './employee-identity.service.js';
import { EmployeesController } from './employees.controller.js';
import { EmployeesService } from './employees.service.js';

@Module({
  imports: [AuthModule],
  controllers: [EmployeesController],
  providers: [
    EmployeesService,
    EmployeeIdentityService,
    EmployeeDocumentsService,
    PiiCryptoService,
  ],
  exports: [EmployeesService, EmployeeIdentityService, EmployeeDocumentsService],
})
export class EmployeesModule {}
