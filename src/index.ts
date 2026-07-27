import { z } from 'zod';

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

export const MessageSchema = z.object({
  role: z.enum(['system', 'user', 'assistant', 'tool']).default('user'),
  content: z.string(),
});

export const ChatRequestSchema = z.object({
  namespace: z.string().default('customer'),
  mode: z.string().default('chat'),
  messages: z.array(MessageSchema),
  metadata: z.record(z.any()).optional(),
});

export const TaskDispatchSchema = z.object({
  namespace: z.string().default('customer'),
  task: z.string(),
  channel: z.enum(['gateway', 'openclaw']).default('openclaw'),
  mode: z.string().default('ops'),
  messages: z.array(MessageSchema).default([]),
  metadata: z.record(z.any()).optional(),
});

export const ToolExecutionSchema = z.object({
  namespace: z.string(),
  tool: z.string(),
  input: z.record(z.any()).default({}),
});

// ---------------------------------------------------------------------------
// DocuSign Schemas
// ---------------------------------------------------------------------------

export const DocuSignSignerSchema = z.object({
  email: z.string(),
  name: z.string(),
  smsPhone: z.string().optional(),
  clientUserId: z.string().optional(),
  routingOrder: z.number(),
});

export const DocuSignEnvelopeRequestSchema = z.object({
  documentPath: z.string(),
  signers: z.array(DocuSignSignerSchema),
  signatureLevel: z.enum(['AES', 'QES']).default('AES'),
  jurisdiction: z.enum(['US', 'EU', 'AU']).default('US'),
  enableSmsOtp: z.boolean().default(true),
  enableKba: z.boolean().default(false),
  enableIdVerification: z.boolean().default(false),
  embedded: z.boolean().default(false),
  retentionYears: z.number().optional(),
});

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Message = z.infer<typeof MessageSchema>;
export type ChatRequest = z.infer<typeof ChatRequestSchema>;
export type TaskDispatch = z.infer<typeof TaskDispatchSchema>;
export type ToolExecution = z.infer<typeof ToolExecutionSchema>;
export type DocuSignSigner = z.infer<typeof DocuSignSignerSchema>;
export type DocuSignEnvelopeRequest = z.infer<typeof DocuSignEnvelopeRequestSchema>;

export interface GatewayResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
  status: number;
}

export interface GatewayClientOptions {
  baseUrl?: string;
  apiKey?: string;
  jwtToken?: string;
  timeout?: number;
  headers?: Record<string, string>;
}

// ---------------------------------------------------------------------------
// GatewayClient
// ---------------------------------------------------------------------------

export class GatewayClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly jwtToken: string;
  private readonly timeout: number;
  private readonly defaultHeaders: Record<string, string>;

  constructor(opts: GatewayClientOptions = {}) {
    this.baseUrl = (
      opts.baseUrl ??
      process.env.GATEWAY_BASE_URL ??
      'http://localhost:4010'
    ).replace(/\/+$/, '');
    this.apiKey = opts.apiKey ?? process.env.GATEWAY_API_KEY ?? '';
    this.jwtToken = opts.jwtToken ?? process.env.GATEWAY_JWT ?? '';
    this.timeout = opts.timeout ?? 30_000;
    this.defaultHeaders = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
      ...(this.jwtToken ? { Authorization: `Bearer ${this.jwtToken}` } : {}),
      ...(opts.headers ?? {}),
    };
  }

  private async request<T = unknown>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<GatewayResponse<T>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout);

    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: this.defaultHeaders,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      const text = await res.text();
      let data: T | undefined;
      try {
        data = JSON.parse(text) as T;
      } catch {
        data = text as unknown as T;
      }

      if (!res.ok) {
        return {
          ok: false,
          error: (data as any)?.detail ?? res.statusText,
          status: res.status,
          data,
        };
      }

      return { ok: true, data, status: res.status };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, error: message, status: 0 };
    } finally {
      clearTimeout(timer);
    }
  }

  // Customer-facing endpoints (freemium)
  async chat(req: ChatRequest): Promise<GatewayResponse> {
    const parsed = ChatRequestSchema.parse(req);
    return this.request('POST', '/v1/chat/completions', parsed);
  }

  async dispatch(req: TaskDispatch): Promise<GatewayResponse> {
    const parsed = TaskDispatchSchema.parse(req);
    return this.request('POST', '/v1/tasks/dispatch', parsed);
  }

  async executeTool(req: ToolExecution): Promise<GatewayResponse> {
    const parsed = ToolExecutionSchema.parse(req);
    return this.request('POST', '/v1/tools/execute', parsed);
  }

  // Auth endpoints
  async me(): Promise<GatewayResponse> {
    return this.request('GET', '/auth/me');
  }

  async getPlans(): Promise<GatewayResponse> {
    return this.request('GET', '/v1/billing/plans');
  }

  // Admin endpoints (internal gateway)
  async getAgents(): Promise<GatewayResponse> {
    return this.request('GET', '/admin/agents');
  }

  async getAgent(name: string): Promise<GatewayResponse> {
    return this.request('GET', `/admin/agents/${name}`);
  }

  async getDeployments(): Promise<GatewayResponse> {
    return this.request('GET', '/admin/deployments');
  }

  async getConfig(): Promise<GatewayResponse> {
    return this.request('GET', '/admin/config');
  }

  async getOrchestratorStatus(): Promise<GatewayResponse> {
    return this.request('GET', '/admin/orchestrator/status');
  }

  async restartOrchestrator(): Promise<GatewayResponse> {
    return this.request('POST', '/admin/orchestrator/restart');
  }

  async getSystemHealth(): Promise<GatewayResponse> {
    return this.request('GET', '/admin/system/health');
  }

  async health(): Promise<GatewayResponse> {
    return this.request('GET', '/health');
  }

  // DocuSign endpoints
  async createDocuSignEnvelope(req: DocuSignEnvelopeRequest): Promise<GatewayResponse> {
    const parsed = DocuSignEnvelopeRequestSchema.parse(req);
    return this.request('POST', '/v1/docusign/create-envelope', parsed);
  }

  async getDocuSignEnvelopeStatus(envelopeId: string): Promise<GatewayResponse> {
    return this.request('GET', `/v1/envelopes/${envelopeId}/status`);
  }

  async voidDocuSignEnvelope(
    envelopeId: string,
    reason: string = 'User cancellation',
  ): Promise<GatewayResponse> {
    return this.request('POST', `/v1/envelopes/${envelopeId}/void`, { reason });
  }

  async getDocuSignAuditRecord(envelopeId: string): Promise<GatewayResponse> {
    return this.request('GET', `/v1/audit/envelopes/${envelopeId}`);
  }
}

export default GatewayClient;
