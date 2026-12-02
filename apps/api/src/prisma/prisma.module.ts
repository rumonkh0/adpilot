import { Global, Module } from '@nestjs/common';
import { ApiCallLogService } from '../common/resilience/api-call-log.service';
import { PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [PrismaService, ApiCallLogService],
  exports: [PrismaService, ApiCallLogService],
})
export class PrismaModule {}
