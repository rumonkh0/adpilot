import {
  AnnotationItem,
  AnnotationsQuery,
  AnnotationsResponse,
  CreateAnnotationRequest,
} from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { Annotation } from '@prisma/client';
import { formatIsoDateUtc } from '../../common/dates/date.utils';
import { NotFoundError } from '../../common/errors/adpilot.error';
import { AnnotationsRepository } from './annotations.repository';

function mapAnnotation(a: Annotation): AnnotationItem {
  return {
    id: a.id,
    date: formatIsoDateUtc(a.date),
    text: a.text,
    platform: a.platform,
  };
}

@Injectable()
export class AnnotationsService {
  constructor(private readonly repo: AnnotationsRepository) {}

  async list(query: AnnotationsQuery): Promise<AnnotationsResponse> {
    const items = await this.repo.list(query);
    return { data: items.map(mapAnnotation) };
  }

  async create(body: CreateAnnotationRequest): Promise<AnnotationItem> {
    const created = await this.repo.create(body);
    return mapAnnotation(created);
  }

  async remove(id: string): Promise<{ deleted: true }> {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new NotFoundError(`Annotation ${id} was not found.`);
    }
    await this.repo.delete(id);
    return { deleted: true };
  }
}
