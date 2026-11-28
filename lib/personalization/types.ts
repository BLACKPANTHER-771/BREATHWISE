import { z } from 'zod'

export type AgeGroup = 'child' | 'teen' | 'adult' | 'senior'
export type HealthSensitivity = 'asthma' | 'copd' | 'allergic-rhinitis' | 'cardiovascular' | 'none'
export type CommuteMode = 'metro' | 'car-ac' | 'twowheeler' | 'bus' | 'walk' | 'wfh'
export type WorkoutTiming = 'morning' | 'afternoon' | 'evening' | 'none'
export type RecommendationPriority = 'critical-safety' | 'high' | 'general'
export type RecommendationCategory = 'exercise' | 'commute' | 'indoor' | 'masking' | 'routine' | 'alert'
export type EvidenceConfidence = 'high' | 'moderate' | 'emerging'

export interface UserContext {
  ageGroup: AgeGroup
  sensitivities: HealthSensitivity[]
  isPregnant?: boolean
  commuteMode: CommuteMode
  workoutTiming: WorkoutTiming
  hasIndoorPurifier: boolean
  homeFloorAreaSqFt: number
  budgetTier: 'low' | 'medium' | 'high'
  isAnonymous?: boolean
}

export interface EnvironmentalContext {
  aqi: number
  category: 'good' | 'satisfactory' | 'moderate' | 'poor' | 'very-poor' | 'severe' | 'insufficient-data'
  dominantPollutant: string
  pollutants: Record<string, { value: number; unit: string }>
  stationName: string
  stationId: number | string
  observedAtUtc: string
  isStale: boolean
  temperatureC?: number
  humidityPct?: number
}

export interface EvidencePassport {
  organization: 'WHO' | 'CPCB' | 'ICMR' | 'AIIMS' | 'TERI' | 'US-EPA' | 'BIS' | 'CAQM' | 'GINA'
  reference: string
  guideline: string
  year: number | string
  applicability: string
  limitations: string
  confidence: EvidenceConfidence
}

export interface PersonalizedRecommendation {
  id: string
  title: string
  action: string
  priority: RecommendationPriority
  category: RecommendationCategory
  reason: string
  pollutantContext: string
  evidence: EvidencePassport
  timestamp: string
  limitations: string
  confidence: EvidenceConfidence
  alternatives: string[]
  explanation?: string
}

export interface WhatIfScenarioInput {
  scenarioType: 'workout-shift' | 'commute-shift' | 'purifier-usage' | 'mask-adherence' | 'custom'
  proposedChange: string
  context: {
    user: UserContext
    environment: EnvironmentalContext
  }
}

export interface WhatIfScenarioResult {
  scenarioId: string
  title: string
  baselineDescription: string
  proposedChange: string
  qualitativeImpact: 'significant-reduction' | 'moderate-reduction' | 'minor-reduction' | 'no-change' | 'increased-exposure'
  modeledExposureDeltaPct: number // estimated percentage
  inhaledPm25AvoidedUgApprox: number // estimated dosage in micrograms
  assumptions: string[]
  limitations: string[]
  confidence: EvidenceConfidence
  modelStatus: string // 'Illustrative unvalidated model — not a measured clinical result'
  calculationMethodology: string
  sourceReference: string
  aiExplanation?: string
}

/* ── Zod Schemas for Runtime & API Validation ────────────────────────── */

export const EvidencePassportSchema = z.object({
  organization: z.enum(['WHO', 'CPCB', 'ICMR', 'AIIMS', 'TERI', 'US-EPA', 'BIS', 'CAQM', 'GINA']),
  reference: z.string(),
  guideline: z.string(),
  year: z.union([z.number(), z.string()]),
  applicability: z.string(),
  limitations: z.string(),
  confidence: z.enum(['high', 'moderate', 'emerging']),
})

export const PersonalizedRecommendationSchema = z.object({
  id: z.string(),
  title: z.string(),
  action: z.string(),
  priority: z.enum(['critical-safety', 'high', 'general']),
  category: z.enum(['exercise', 'commute', 'indoor', 'masking', 'routine', 'alert']),
  reason: z.string(),
  pollutantContext: z.string(),
  evidence: EvidencePassportSchema,
  timestamp: z.string(),
  limitations: z.string(),
  confidence: z.enum(['high', 'moderate', 'emerging']),
  alternatives: z.array(z.string()),
  explanation: z.string().optional(),
})

export const GeminiExplanationResponseSchema = z.object({
  simplifiedExplanation: z.string().min(10),
  practicalTip: z.string().min(5),
  caveat: z.string().min(5),
})

export const GeminiWhatIfResponseSchema = z.object({
  summary: z.string(),
  qualitativeImpact: z.enum(['significant-reduction', 'moderate-reduction', 'minor-reduction', 'no-change', 'increased-exposure']),
  estimatedBenefitExplanation: z.string(),
  scientificAssumptions: z.array(z.string()),
  practicalNextStep: z.string(),
})
