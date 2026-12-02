import { Global, Module } from '@nestjs/common';
import { ConnectionAdapterResolver } from './connection-adapter.resolver';
import { AccountsController, ConnectionsController } from './connections.controller';
import { ConnectionsRepository } from './connections.repository';
import { ConnectionsService } from './connections.service';
import { TokenVaultService } from './token-vault.service';

@Global()
@Module({
  controllers: [ConnectionsController, AccountsController],
  providers: [
    TokenVaultService,
    ConnectionsRepository,
    ConnectionsService,
    ConnectionAdapterResolver,
  ],
  exports: [TokenVaultService, ConnectionsService, ConnectionAdapterResolver],
})
export class ConnectionsModule {}
