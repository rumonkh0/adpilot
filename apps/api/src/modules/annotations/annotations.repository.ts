import { AnnotationsQuery, CreateAnnotationRequest } from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { Annotation } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AnnotationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: AnnotationsQuery): Promise<Annotation[]> {
    return this.prisma.annotation.findMany({
      where: {
        ...(query.from || query.to
          ? {
              date: {
                ...(query.from ? { gte: new Date(`${query.from}T00:00:00.000Z`) } : {}),
                ...(query.to ? { lte: new Date(`${query.to}T00:00:00.000Z`) } : {}),
              },
            }
          : {}),
        ...(query.platform ? { OR: [{ platform: query.platform }, { platform: null }] } : {}),
      },
      orderBy: { date: 'asc' },
    });
  }

  async findById(id: string): Promise<Annotation | null> {
    return this.prisma.annotation.findUnique({ where: { id } });
  }

  async create(input: CreateAnnotationRequest): Promise<Annotation> {
    return this.prisma.annotation.create({
      data: {
        date: new Date(`${input.date}T00:00:00.000Z`),
        text: input.text,
        platform: input.platform ?? null,
      },
    });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.annotation.delete({ where: { id } });
  }
}
