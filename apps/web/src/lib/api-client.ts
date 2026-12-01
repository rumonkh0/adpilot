import { HealthResponse, HealthResponseSchema } from '@adpilot/shared';
import { z } from 'zod';

const API_BASE_URL = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:4000/api/v1';
const API_TOKEN = process.env['NEXT_PUBLIC_API_TOKEN'] ?? 'adpilot-demo-token';

export async function apiGet<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${API_TOKEN}`,
    },
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`API GET ${path} failed with status ${response.status}`);
  }

  const raw: unknown = await response.json();
  return schema.parse(raw);
}

export async function fetchApiHealth(): Promise<HealthResponse> {
  return apiGet('/health', HealthResponseSchema);
}
