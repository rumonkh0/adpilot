import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

interface DecimalLike {
  readonly d?: unknown;
  readonly e?: unknown;
  readonly s?: unknown;
  toFixed?: (fractionDigits?: number) => string;
  toString: () => string;
}

function isDecimalLike(val: unknown): val is DecimalLike {
  if (typeof val !== 'object' || val === null) {
    return false;
  }
  const ctorName = (val as { constructor?: { name?: string } }).constructor?.name;
  if (ctorName === 'Decimal') {
    return true;
  }
  const candidate = val as Record<string, unknown>;
  return (
    Array.isArray(candidate['d']) &&
    typeof candidate['e'] === 'number' &&
    typeof candidate['s'] === 'number' &&
    typeof candidate['toString'] === 'function'
  );
}

export function serializeValueForJson(value: unknown): unknown {
  if (typeof value === 'bigint') {
    return value.toString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (isDecimalLike(value)) {
    return value.toString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => serializeValueForJson(item));
  }
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = serializeValueForJson(v);
    }
    return out;
  }
  return value;
}

@Injectable()
export class BigIntDecimalInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((data: unknown) => serializeValueForJson(data)));
  }
}
