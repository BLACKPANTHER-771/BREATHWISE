import { NextResponse } from 'next/server'
import { z } from 'zod'
import { GeminiClient } from '@/lib/ai/gemini-client'
import { GeminiExplanationResponseSchema } from '@/lib/personalization/types'
import { logAiAudit } from '@/lib/ai/telemetry'

const RequestSchema = z.object({
  recommendation: z.object({
    id: z.string(),
    title: z.string(),
    action: z.string(),
    reason: z.string(),
    category: z.string(),
    pollutantContext: z.string(),
    limitations: z.string().optional(),
    evidence: z.object({
      organization: z.string(),
      reference: z.string(),
    }).optional(),
  }),
  userContext: z.object({
    userId: z.string().optional(),
    ageGroup: z.string().optional(),
    sensitivities: z.array(z.string()).optional(),
    commuteMode: z.string().optional(),
    workoutTiming: z.string().optional(),
  }).optional(),
})

export async function POST(req: Request) {
  const startTime = Date.now()
  let userId: string | null = null

  try {
    const json = await req.json()
    const parsed = RequestSchema.safeParse(json)

    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid recommendation payload', details: parsed.error.issues }, { status: 400 })
    }

    const { recommendation: rec, userContext } = parsed.data
    userId = userContext?.userId || null

    const systemPrompt = `You are BreatheWise AI, an expert environmental wellness assistant.
Your task is to explain a verified, deterministic air pollution recommendation in clear, encouraging, evidence-backed language.
RULES:
1. NEVER invent new AQI readings, fake medical diagnoses, or claim plants replace air filtration.
2. Return ONLY a valid JSON object matching this schema:
{
  "simplifiedExplanation": "string (clear 2-3 sentence explanation of why this matters for the user)",
  "practicalTip": "string (1 immediate concrete action step)",
  "caveat": "string (important nuance, limitation or ventilation safety notice)"
}`

    const userPrompt = `Recommendation Details:
- Title: ${rec.title}
- Recommended Action: ${rec.action}
- Scientific Reason: ${rec.reason}
- Pollutant Context: ${rec.pollutantContext}
- Evidence Source: ${rec.evidence?.organization || 'Official CPCB / WHO Guidelines'} (${rec.evidence?.reference || 'Standards'})
- Documented Limitations: ${rec.limitations || 'None provided'}
- User Profile: Age ${userContext?.ageGroup || 'Adult'}, Sensitivities: ${userContext?.sensitivities?.join(', ') || 'None reported'}, Commute: ${userContext?.commuteMode || 'Standard'}

Explain this recommendation clearly in JSON format.`

    const geminiResult = await GeminiClient.generate({
      prompt: userPrompt,
      systemInstruction: systemPrompt,
      temperature: 0.2,
      jsonMode: true,
    })

    const latencyMs = Date.now() - startTime

    if (geminiResult.success && geminiResult.text) {
      try {
        const parsedJson = JSON.parse(geminiResult.text)
        const validated = GeminiExplanationResponseSchema.safeParse(parsedJson)
        if (validated.success) {
          await logAiAudit({
            userId,
            promptId: 'explain_recommendation:v1.2',
            modelName: geminiResult.modelUsed || GeminiClient.getModel(),
            latencyMs,
            validationStatus: 'passed',
          })

          return NextResponse.json({
            explanation: validated.data.simplifiedExplanation,
            practicalTip: validated.data.practicalTip,
            caveat: validated.data.caveat,
            isAiGenerated: true,
          })
        }
      } catch (parseErr: any) {
        console.warn('Failed to parse Gemini response as schema, falling back to deterministic:', parseErr)
      }
    }

    // Graceful deterministic fallback if Gemini is offline, timed out or returns invalid output
    await logAiAudit({
      userId,
      promptId: 'explain_recommendation:v1.2',
      modelName: geminiResult.modelUsed || GeminiClient.getModel(),
      latencyMs,
      validationStatus: 'fallback_used',
      errorMessage: geminiResult.error || 'Gemini output validation mismatch; served deterministic fallback',
    })

    return NextResponse.json({
      explanation: `${rec.reason} Following this recommendation helps limit the deposition of fine particulates and gaseous irritants into your deep respiratory tract.`,
      practicalTip: rec.action,
      caveat: rec.limitations || 'Ensure balanced indoor ventilation during safe midday hours to prevent CO2 buildup.',
      isAiGenerated: false,
      fallbackNotice: geminiResult.error ? `Operating in deterministic mode (${geminiResult.error})` : undefined,
    })
  } catch (err: any) {
    const latencyMs = Date.now() - startTime
    console.error('API /recommendations/explain error:', err)

    await logAiAudit({
      userId,
      promptId: 'explain_recommendation:v1.2',
      modelName: GeminiClient.getModel(),
      latencyMs,
      validationStatus: 'failed',
      errorMessage: err?.message || 'Internal server error',
    })

    return NextResponse.json({ error: 'Internal server error processing explanation' }, { status: 500 })
  }
}
