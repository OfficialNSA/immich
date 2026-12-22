import { Injectable } from '@nestjs/common';
import { SemVer, lt } from 'semver';
import { serverVersion } from 'src/constants.js';
import { OnEvent } from 'src/decorators.js';
import { ServerVersionResponseDto } from 'src/dtos/server.dto.js';
import { DatabaseLock, ImmichWorker, JobName } from 'src/enum.js';
import type { ArgOf } from 'src/repositories/event.repository.js';
import { BaseService } from 'src/services/base.service.js';

@Injectable()
export class VersionService extends BaseService {
  @OnEvent({ name: 'AppBootstrap', workers: [ImmichWorker.Microservices] })
  async onBootstrap(): Promise<void> {
    await this.databaseRepository.withLock(DatabaseLock.VersionHistory, async () => {
      const previous = await this.versionRepository.getLatest();
      const current = serverVersion.toString();

      if (!previous) {
        await this.versionRepository.create({ version: current });
        return;
      }

      if (previous.version === current) {
        return;
      }

      const previousVersion = new SemVer(previous.version);

      this.logger.log(`Adding ${current} to upgrade history`);
      await this.versionRepository.create({ version: current });

      const isNeedsNewMemories = lt(previousVersion, '1.129.0');
      if (isNeedsNewMemories) {
        await this.jobRepository.queue({ name: JobName.MemoryGenerate });
      }
    });
  }

  getVersion() {
    return ServerVersionResponseDto.fromSemVer(serverVersion);
  }

  getVersionHistory() {
    return this.versionRepository.getAll();
  }

  @OnEvent({ name: 'WebsocketConnect' })
  onWebsocketConnection({ userId }: ArgOf<'WebsocketConnect'>) {
    this.websocketRepository.clientSend(
      'on_server_version',
      userId,
      ServerVersionResponseDto.fromSemVer(serverVersion),
    );
  }
}
