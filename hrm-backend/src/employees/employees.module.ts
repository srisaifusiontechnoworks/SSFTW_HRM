import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { BinaryStorageService } from '../common/binary-storage.service.js';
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
    BinaryStorageService,
  ],
  exports: [EmployeesService, EmployeeIdentityService, EmployeeDocumentsService],
})
export class EmployeesModule {}
