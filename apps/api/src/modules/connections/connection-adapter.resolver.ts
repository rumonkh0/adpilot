import { Injectable } from '@nestjs/common';
import { Connection } from '@prisma/client';
import { AdapterFactory } from '../../adapters/adapter.factory';
import { PlatformAdapter } from '../../adapters/platform-adapter.interface';
import { ConnectionsService } from './connections.service';

@Injectable()
export class ConnectionAdapterResolver {
  constructor(
    private readonly connectionsService: ConnectionsService,
    private readonly adapterFactory: AdapterFactory,
  ) {}

  forConnection(connection: Connection, requestId?: string): PlatformAdapter {
    const creds = this.connectionsService.resolveCredentials(connection);
    return this.adapterFactory.getAdapter(connection.platform, connection.mode, creds, requestId);
  }
}
