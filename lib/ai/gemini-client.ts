import { SafetyValidator } from '@/lib/personalization/safety'

export interface GeminiCallOptions {
  prompt: string
  systemInstruction?: string
  temperature?: number
  jsonMode?: boolean
  model?: string
}

export interface GeminiCallResult {
  success: boolean
  text: string
  modelUsed?: string
  error?: string
  fallbackNotice?: string
}

export class GeminiClient {
  /**
   * Retrieves the configured Gemini model from the environment variable GEMINI_MODEL,
   * defaulting to 'gemini-3.8-flash'.
   */
  static getModel(): string {
    return process.env.GEMINI_MODEL || 'gemini-3.8-flash'
  }

  /**
   * Returns the list of primary and verified fallback candidate models.
   */
  static getCandidateModels(overrideModel?: string): string[] {
    const primary = overrideModel || this.getModel()
    return [primary, 'gemini-2.5-flash', 'gemini-2.0-flash'].filter(
      (m, idx, arr) => arr.indexOf(m) === idx
    )
  }

  private static getApiKey(): string | null {
    const key = process.env.GEMINI_API_KEY
    if (!key || key.trim() === '' || key.includes('placeholder')) {
      return null
    }
    return key.trim()
  }

  /**
   * Dispatches a structured prompt to the Google Gemini Developer API
   * with strict PII redaction, JSON enforcement, configurable model name,
   * candidate model fallback, and robust error handling.
   */
  static async generate(options: GeminiCallOptions): Promise<GeminiCallResult> {
    const apiKey = this.getApiKey()
    const primaryModel = options.model || this.getModel()

    if (!apiKey) {
      return {
        success: false,
        text: '',
        modelUsed: primaryModel,
        error: 'GEMINI_API_KEY is not configured or contains a placeholder on the server.',
        fallbackNotice: 'Operating in deterministic offline mode (no external API key).',
      }
    }

    // Pre-sanitize and redact sensitive PII before transmission
    const sanitizedPrompt = SafetyValidator.redactSensitiveInfo(options.prompt)

    // Primary model and candidate fallback list
    const candidateModels = [primaryModel, 'gemini-2.5-flash', 'gemini-2.0-flash'].filter(
      (m, idx, arr) => arr.indexOf(m) === idx
    )

    let lastError = ''

    for (const modelToTry of candidateModels) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelToTry}:generateContent?key=${apiKey}`

      const requestBody: any = {
        contents: [
          {
            role: 'user',
            parts: [{ text: sanitizedPrompt }],
          },
        ],
        generationConfig: {
          temperature: options.temperature ?? 0.2,
        },
      }

      if (options.systemInstruction) {
        requestBody.systemInstruction = {
          parts: [{ text: options.systemInstruction }],
        }
      }

      if (options.jsonMode) {
        requestBody.generationConfig.responseMimeType = 'application/json'
      }

      try {
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), 9000) // 9-second timeout

        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
          signal: controller.signal,
        })

        clearTimeout(timeoutId)

        if (!res.ok) {
          const errorText = await res.text()
          lastError = `Gemini API HTTP ${res.status} on model ${modelToTry}: ${errorText}`
          console.warn(`[GeminiClient] Model ${modelToTry} failed (${res.status}).`)
          // If 404 (model not found / retired), continue to next candidate
          if (res.status === 404 || res.status === 400) {
            continue
          }
          break
        }

        const data = await res.json()
        const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text || ''

        if (candidateText) {
          return {
            success: true,
            text: candidateText.trim(),
            modelUsed: modelToTry,
          }
        }
      } catch (err: any) {
        lastError = err?.name === 'AbortError' ? 'Gemini request timed out (9s limit)' : err?.message || 'Network error'
        console.warn(`[GeminiClient] Network/timeout exception on model ${modelToTry}:`, lastError)
        break // network/timeout likely affects other models too
      }
    }

    return {
      success: false,
      text: '',
      modelUsed: primaryModel,
      error: lastError || 'All candidate Gemini models failed to return content.',
      fallbackNotice: 'Operating in verified deterministic fallback mode.',
    }
  }
}
