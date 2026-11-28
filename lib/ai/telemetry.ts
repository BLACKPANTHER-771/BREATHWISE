import { createClient } from '@supabase/supabase-js'
import { SafetyValidator } from '@/lib/personalization/safety'

export interface AiTelemetryParams {
  userId?: string | null
  promptId: string
  modelName: string
  inputTokens?: number | null
  outputTokens?: number | null
  latencyMs: number
  validationStatus: 'passed' | 'failed' | 'fallback_used'
  errorMessage?: string | null
}

/**
 * Sanitizes and redacts any identifying information, auth credentials, or sensitive data
 * before telemetry insertion.
 */
function sanitizeErrorMessage(msg?: string | null): string | null {
  if (!msg) return null
  // Redact potential API keys or tokens (e.g. key=AIza..., Bearer ...)
  let clean = msg
    .replace(/(?:key|apiKey|token|secret)=([a-zA-Z0-9_\-]{16,})/gi, '$1=[REDACTED]')
    .replace(/Bearer\s+[a-zA-Z0-9_\-\.]+/gi, 'Bearer [REDACTED]')
    .replace(/([a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+)/g, '[EMAIL REDACTED]')

  // Run through standard SafetyValidator PII redactor
  clean = SafetyValidator.redactSensitiveInfo(clean)
  return clean.slice(0, 500) // Ensure bounded length
}

/**
 * Server-Side AI Audit & Telemetry Logger.
 * Records operational metadata (latency, tokens, status, model) into public.ai_audit_log.
 * 
 * SECURITY INVARIANTS:
 * 1. Executes strictly server-side using service_role authorization.
 * 2. Never records raw prompts, conversational text, or sensitive user health profiles.
 * 3. Never records API keys, passwords, or bearer tokens.
 * 4. Gracefully degrades if service-role key is unconfigured in development.
 */
export async function logAiAudit(params: AiTelemetryParams): Promise<boolean> {
  const sanitizedError = sanitizeErrorMessage(params.errorMessage)

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SECRET_KEY

  // Structured operational log for server observability
  const telemetrySummary = {
    timestamp: new Date().toISOString(),
    promptId: params.promptId,
    modelName: params.modelName,
    latencyMs: params.latencyMs,
    validationStatus: params.validationStatus,
    userId: params.userId ? `${params.userId.slice(0, 8)}...` : 'anonymous',
    hasError: Boolean(sanitizedError),
  }

  // If service role credentials are not present or placeholder, log to server stdout
  if (!supabaseUrl || !serviceKey || serviceKey.length < 30 || serviceKey.includes('placeholder')) {
    console.info('[AI Telemetry (Local)]', JSON.stringify(telemetrySummary))
    return true
  }

  try {
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const { error } = await supabase.from('ai_audit_log').insert({
      user_id: params.userId || null,
      prompt_id: params.promptId,
      model_name: params.modelName,
      input_tokens: params.inputTokens ?? null,
      output_tokens: params.outputTokens ?? null,
      latency_ms: params.latencyMs,
      validation_status: params.validationStatus,
      error_message: sanitizedError,
      created_at: new Date().toISOString(),
    })

    if (error) {
      console.warn('[AI Telemetry] Database insert skipped or blocked:', error.message)
      return false
    }

    return true
  } catch (err: any) {
    console.warn('[AI Telemetry] Exception during audit logging:', err?.message || err)
    return false
  }
}
