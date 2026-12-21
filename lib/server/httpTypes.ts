export type ServerHeaderValue = string | string[] | undefined;

export interface ServerApiRequest {
    method?: string;
    headers?: Record<string, ServerHeaderValue>;
    query?: Record<string, string | string[] | undefined>;
    body?: unknown;
    url?: string;
}

export interface ServerApiResponse {
    setHeader(name: string, value: string | string[]): unknown;
    status(code: number): ServerApiResponse;
    json(body: unknown): unknown;
    end?(chunk?: unknown): unknown;
}
