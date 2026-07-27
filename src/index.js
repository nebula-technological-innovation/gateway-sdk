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
// GatewayClient
// ---------------------------------------------------------------------------
export class GatewayClient {
  baseUrl;
  apiKey;
  jwtToken;
  timeout;
  defaultHeaders;
  constructor(opts = {}) {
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
  async request(method, path, body) {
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
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
      if (!res.ok) {
        return { ok: false, error: data?.detail ?? res.statusText, status: res.status, data };
      }
      return { ok: true, data, status: res.status };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, error: message, status: 0 };
    } finally {
      clearTimeout(timer);
    }
  }
  // Customer-facing endpoints (freemium)
  async chat(req) {
    const parsed = ChatRequestSchema.parse(req);
    return this.request('POST', '/v1/chat/completions', parsed);
  }
  async dispatch(req) {
    const parsed = TaskDispatchSchema.parse(req);
    return this.request('POST', '/v1/tasks/dispatch', parsed);
  }
  async executeTool(req) {
    const parsed = ToolExecutionSchema.parse(req);
    return this.request('POST', '/v1/tools/execute', parsed);
  }
  // Auth endpoints
  async me() {
    return this.request('GET', '/auth/me');
  }
  async getPlans() {
    return this.request('GET', '/v1/billing/plans');
  }
  // Admin endpoints (internal gateway)
  async getAgents() {
    return this.request('GET', '/admin/agents');
  }
  async getAgent(name) {
    return this.request('GET', `/admin/agents/${name}`);
  }
  async getDeployments() {
    return this.request('GET', '/admin/deployments');
  }
  async getConfig() {
    return this.request('GET', '/admin/config');
  }
  async getOrchestratorStatus() {
    return this.request('GET', '/admin/orchestrator/status');
  }
  async restartOrchestrator() {
    return this.request('POST', '/admin/orchestrator/restart');
  }
  async getSystemHealth() {
    return this.request('GET', '/admin/system/health');
  }
  async health() {
    return this.request('GET', '/health');
  }
  // DocuSign endpoints
  async createDocuSignEnvelope(req) {
    const parsed = DocuSignEnvelopeRequestSchema.parse(req);
    return this.request('POST', '/v1/docusign/create-envelope', parsed);
  }
  async getDocuSignEnvelopeStatus(envelopeId) {
    return this.request('GET', `/v1/envelopes/${envelopeId}/status`);
  }
  async voidDocuSignEnvelope(envelopeId, reason = 'User cancellation') {
    return this.request('POST', `/v1/envelopes/${envelopeId}/void`, { reason });
  }
  async getDocuSignAuditRecord(envelopeId) {
    return this.request('GET', `/v1/audit/envelopes/${envelopeId}`);
  }
}
export default GatewayClient;
