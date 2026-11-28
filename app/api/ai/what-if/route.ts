import { NextResponse } from 'next/server'
import { z } from 'zod'
import { WhatIfEngine } from '@/lib/personalization/what-if'
import { GeminiClient } from '@/lib/ai/gemini-client'
import { GeminiWhatIfResponseSchema } from '@/lib/personalization/types'
import { logAiAudit } from '@/lib/ai/telemetry'

const RequestSchema = z.object({
  scenarioType: z.enum(['workout-shift', 'commute-shift', 'purifier-usage', 'mask-adherence', 'custom']),
  proposedChange: z.string().optional(),
  context: z.object({
    environment: z.object({
      aqi: z.number(),
      category: z.string(),
      dominantPollutant: z.string(),
      pollutants: z.record(z.string(), z.object({ value: z.number(), unit: z.string() })).default({}),
      stationName: z.string(),
      stationId: z.union([z.number(), z.string()]),
      observedAtUtc: z.string(),
      isStale: z.boolean().default(false),
    }),
    user: z.object({
      userId: z.string().optional(),
      ageGroup: z.enum(['child', 'teen', 'adult', 'senior']).default('adult'),
      sensitivities: z.array(z.string()).default([]),
      commuteMode: z.enum(['metro', 'car-ac', 'twowheeler', 'bus', 'walk', 'wfh']).default('metro'),
      workoutTiming: z.enum(['morning', 'afternoon', 'evening', 'none']).default('morning'),
      hasIndoorPurifier: z.boolean().default(true),
      homeFloorAreaSqFt: z.number().default(200),
      budgetTier: z.enum(['low', 'medium', 'high']).default('medium'),
    }),
  }),
})

export async function POST(req: Request) {
  const startTime = Date.now()
  let userId: string | null = null

  try {
    const json = await req.json()
    const parsed = RequestSchema.safeParse(json)

    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid What-If payload', details: parsed.error.issues }, { status: 400 })
    }

    const { scenarioType, proposedChange, context } = parsed.data
    userId = context.user?.userId || null

    // 1. Run deterministic scientific simulation FIRST
    const deterministicResult = WhatIfEngine.simulate({
      scenarioType,
      proposedChange: proposedChange || '',
      context: context as any,
    })

    // 2. Optionally enrich with Gemini plain-language explanation
    const systemPrompt = `You are BreatheWise AI What-If Simulator.
You analyze an evidence-based air quality habit or schedule shift.
RULES:
1. NEVER fabricate medical guarantees or precision beyond the provided model.
2. Clearly distinguish modeled estimates from measured clinical outcomes.
3. Return ONLY a valid JSON object matching this schema:
{
  "summary": "string (clear 2-sentence summary of the exposure trade-off)",
  "qualitativeImpact": "significant-reduction" | "moderate-reduction" | "minor-reduction" | "no-change" | "increased-exposure",
  "estimatedBenefitExplanation": "string (how this shift affects inhalation volume and particulate dose)",
  "scientificAssumptions": ["string", "string"],
  "practicalNextStep": "string (1 immediate concrete action step)"
}`

    const userPrompt = `Scenario Simulation:
- Type: ${scenarioType}
- Title: ${deterministicResult.title}
- Baseline: ${deterministicResult.baselineDescription}
- Proposed Change: ${deterministicResult.proposedChange}
- Modeled Exposure Delta: -${deterministicResult.modeledExposureDeltaPct}% (~${deterministicResult.inhaledPm25AvoidedUgApprox} µg PM2.5 avoided)
- Baseline Assumptions: ${deterministicResult.assumptions.join('; ')}
- Known Limitations: ${deterministicResult.limitations.join('; ')}
- Current Ambient AQI: ${context.environment.aqi} (${context.environment.category})

Provide a structured, honest environmental health analysis in JSON format.`

    const geminiResult = await GeminiClient.generate({
      prompt: userPrompt,
      systemInstruction: systemPrompt,
      temperature: 0.2,
      jsonMode: true,
    })

    const latencyMs = Date.now() - startTime
    let aiExplanation = deterministicResult.baselineDescription
    let passedValidation = false

    if (geminiResult.success && geminiResult.text) {
      try {
        const parsedJson = JSON.parse(geminiResult.text)
        const validated = GeminiWhatIfResponseSchema.safeParse(parsedJson)
        if (validated.success) {
          aiExplanation = validated.data.summary
          if (validated.data.scientificAssumptions?.length > 0) {
            deterministicResult.assumptions = [
              ...deterministicResult.assumptions,
              ...validated.data.scientificAssumptions.slice(0, 2),
            ]
          }
          passedValidation = true

          await logAiAudit({
            userId,
            promptId: 'what_if_simulation:v1.0',
            modelName: geminiResult.modelUsed || GeminiClient.getModel(),
            latencyMs,
            validationStatus: 'passed',
          })
        }
      } catch (e: any) {
        console.warn('Failed to parse Gemini What-If response, using deterministic output:', e)
      }
    }

    if (!passedValidation) {
      await logAiAudit({
        userId,
        promptId: 'what_if_simulation:v1.0',
        modelName: geminiResult.modelUsed || GeminiClient.getModel(),
        latencyMs,
        validationStatus: 'fallback_used',
        errorMessage: geminiResult.error || 'Gemini output validation mismatch or offline',
      })
    }

    // Always return validated deterministic result with optional AI text summary
    return NextResponse.json({
      ...deterministicResult,
      aiSummary: aiExplanation,
      isAiEnhanced: passedValidation,
      fallbackNotice: geminiResult.error ? `Operating in deterministic mode (${geminiResult.error})` : undefined,
    })
  } catch (err: any) {
    const latencyMs = Date.now() - startTime
    console.error('API /what-if error:', err)

    await logAiAudit({
      userId,
      promptId: 'what_if_simulation:v1.0',
      modelName: GeminiClient.getModel(),
      latencyMs,
      validationStatus: 'failed',
      errorMessage: err?.message || 'Internal server error',
    })

    return NextResponse.json({ error: 'Internal server error simulating What-If scenario' }, { status: 500 })
  }
}
