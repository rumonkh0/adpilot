import { Module } from '@nestjs/common';
import { GuardedWriteExecutor } from './guarded-write.executor';

@Module({
  providers: [GuardedWriteExecutor],
  exports: [GuardedWriteExecutor],
})
export class WritePipelineModule {}
