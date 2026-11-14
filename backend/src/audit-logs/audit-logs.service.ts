import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { AuditAction, AuditLog } from './entities/audit-log.entity';

@Injectable()
export class AuditLogsService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditRepository: Repository<AuditLog>,
  ) {}

  async register(
    data: {
      userId?: string | null;
      userName?: string | null;
      action: AuditAction;
      entity: string;
      entityId?: string | null;
      description: string;
      result?: string;
    },
    manager?: EntityManager,
  ) {
    const repo = manager
      ? manager.getRepository(AuditLog)
      : this.auditRepository;

    const log = repo.create({
      userId: data.userId ?? null,
      userName: data.userName ?? null,
      action: data.action,
      entity: data.entity,
      entityId: data.entityId ?? null,
      description: data.description,
      result: data.result ?? 'SUCCESS',
    });

    return repo.save(log);
  }

  async findAll() {
    return this.auditRepository.find({
      order: {
        createdAt: 'DESC',
      },
    });
  }
}
