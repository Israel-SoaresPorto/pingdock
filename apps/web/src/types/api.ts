import type { HttpMethod } from './app';

export type ProxyHeaders = Record<string, string>;

export interface ProxyRequestPayload {
  url: string;
  method: HttpMethod;
  headers: ProxyHeaders;
  body?: unknown;
}

export interface ProxyResponse {
  status: number;
  statusText: string;
  durationMs: number;
  headers: ProxyHeaders;
  data: unknown;
}

export interface ProxyErrorResponse {
  error: string;
}