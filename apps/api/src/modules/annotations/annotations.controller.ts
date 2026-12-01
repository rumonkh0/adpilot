import {
  AnnotationItem,
  AnnotationsQuerySchema,
  AnnotationsResponse,
  CreateAnnotationRequestSchema,
} from '@adpilot/shared';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AnnotationsService } from './annotations.service';

@ApiTags('Annotations')
@ApiBearerAuth()
@Controller('annotations')
export class AnnotationsController {
  constructor(private readonly annotationsService: AnnotationsService) {}

  @Get()
  @ApiOperation({ summary: 'List timeline chart annotations' })
  @ApiOkResponse({ description: 'Annotations list.' })
  async list(@Query() query: Record<string, unknown>): Promise<AnnotationsResponse> {
    const parsed = AnnotationsQuerySchema.parse(query);
    return this.annotationsService.list(parsed);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a chart annotation' })
  @ApiCreatedResponse({ description: 'Annotation created.' })
  async create(@Body() body: unknown): Promise<AnnotationItem> {
    const parsed = CreateAnnotationRequestSchema.parse(body);
    return this.annotationsService.create(parsed);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a chart annotation' })
  @ApiOkResponse({ description: 'Annotation deleted.' })
  async remove(@Param('id') id: string): Promise<{ deleted: true }> {
    return this.annotationsService.remove(id);
  }
}
