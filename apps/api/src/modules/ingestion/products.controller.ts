import {
  ProductsListResponse,
  UpsertProductsCogsRequestSchema,
  UpsertProductsCogsResponse,
} from '@adpilot/shared';
import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReqContext, RequestContext } from '../../common/request-id/request-context.decorator';
import { IngestionService } from './ingestion.service';

@ApiTags('Products & Unit Economics COGS')
@ApiBearerAuth()
@Controller('products')
export class ProductsController {
  constructor(private readonly ingestionService: IngestionService) {}

  @Get()
  @ApiOperation({ summary: 'List SKU catalog with unit price and COGS micros' })
  @ApiOkResponse({ description: 'List of products.' })
  async listProducts(): Promise<ProductsListResponse> {
    return this.ingestionService.listProducts();
  }

  @Put('cogs')
  @ApiOperation({ summary: 'Bulk upsert SKU catalog prices and unit COGS micros (audited)' })
  @ApiOkResponse({ description: 'Products updated.' })
  async upsertProductsCogs(
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ): Promise<UpsertProductsCogsResponse> {
    const parsed = UpsertProductsCogsRequestSchema.parse(body);
    return this.ingestionService.upsertProductsCogs(parsed, ctx);
  }
}
