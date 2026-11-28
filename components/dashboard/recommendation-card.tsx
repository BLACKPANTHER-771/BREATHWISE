"use client"

import { useState } from 'react'
import {
  Sparkles,
  ThumbsUp,
  ThumbsDown,
  ChevronRight,
  ChevronLeft,
  ShieldCheck,
  Info,
  ExternalLink,
  Bot,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import type { PersonalizedRecommendation } from '@/lib/personalization/types'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { recordRecommendationFeedback } from '@/lib/supabase/impact-service'

interface LegacyRecommendation {
  id: string
  title: string
  description: string
  priority: 'high' | 'medium' | 'low'
  evidence: string
  caveats?: string
}

interface RecommendationCardProps {
  recommendations: Array<PersonalizedRecommendation | LegacyRecommendation>
  stationContext?: {
    stationName?: string
    aqi?: number | null
    category?: string
    dominantPollutant?: string
  }
}

export function RecommendationCard({
  recommendations,
  stationContext,
}: RecommendationCardProps) {
  const [index, setIndex] = useState(0)
  const [feedback, setFeedback] = useState<Record<string, string>>({})
  const [explaining, setExplaining] = useState(false)
  const [explanations, setExplanations] = useState<
    Record<
      string,
      {
        explanation: string
        practicalTip: string
        caveat: string
        isAiGenerated: boolean
      }
    >
  >({})
  const [showPassport, setShowPassport] = useState(false)
  const supabase = createClient()

  if (!recommendations || recommendations.length === 0) {
    return (
      <Card className="flex flex-col gap-3 p-6" glow>
        <div className="flex items-center gap-2 text-sm text-[var(--bw-text-muted)]">
          <Sparkles className="h-4 w-4 text-[var(--bw-primary)]" />
          <span>No recommendations active for current air parameters.</span>
        </div>
      </Card>
    )
  }

  const safeIndex = Math.min(index, recommendations.length - 1)
  const item = recommendations[safeIndex]

  // Detect whether item is a PersonalizedRecommendation
  const isPersonalized = 'evidence' in item && typeof item.evidence === 'object'
  const persRec = isPersonalized ? (item as PersonalizedRecommendation) : null
  const legacyRec = !isPersonalized ? (item as LegacyRecommendation) : null

  const id = item.id
  const title = item.title
  const actionText = persRec ? persRec.action : legacyRec?.description || ''
  const guidance = persRec ? persRec.reason : ''
  const priority = persRec ? persRec.priority : legacyRec?.priority || 'high'
  const evidenceOrg = persRec?.evidence?.organization || 'CPCB / WHO'
  const evidenceRef = persRec?.evidence?.reference || (legacyRec?.evidence ?? 'National Ambient Air Standards')
  const caveats = persRec?.evidence?.limitations || legacyRec?.caveats
  const confidence = persRec?.evidence?.confidence || 'high'

  const priorityStyles: Record<
    string,
    { label: string; bg: string; color: string; border: string }
  > = {
    'critical-safety': {
      label: 'Critical Safety Action',
      bg: 'rgba(239, 68, 68, 0.15)',
      color: '#EF4444',
      border: 'rgba(239, 68, 68, 0.4)',
    },
    high: {
      label: 'High Priority',
      bg: 'rgba(249, 115, 22, 0.15)',
      color: '#F97316',
      border: 'rgba(249, 115, 22, 0.35)',
    },
    general: {
      label: 'Preventive Action',
      bg: 'rgba(21, 88, 201, 0.15)',
      color: '#1558C9',
      border: 'rgba(21, 88, 201, 0.35)',
    },
    medium: {
      label: 'Moderate Priority',
      bg: 'rgba(245, 158, 11, 0.15)',
      color: '#F59E0B',
      border: 'rgba(245, 158, 11, 0.35)',
    },
    low: {
      label: 'Low Priority',
      bg: 'rgba(16, 185, 129, 0.15)',
      color: '#10B981',
      border: 'rgba(16, 185, 129, 0.35)',
    },
  }

  const pCfg = priorityStyles[priority] || priorityStyles.high
  const activeExplanation = explanations[id]

  async function handleExplainWithGemini() {
    if (activeExplanation || explaining) return
    setExplaining(true)

    try {
      const res = await fetch('/api/ai/recommendations/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recommendation: {
            id,
            title,
            action: actionText,
            reason: guidance || actionText,
            category: persRec?.category || 'general',
            pollutantContext: stationContext?.dominantPollutant || 'PM2.5',
            limitations: caveats,
            evidence: {
              organization: evidenceOrg,
              reference: evidenceRef,
            },
          },
          userContext: {
            ageGroup: 'adult',
            sensitivities: [],
            commuteMode: 'metro',
            workoutTiming: 'morning',
          },
        }),
      })

      if (res.ok) {
        const data = await res.json()
        setExplanations((prev) => ({
          ...prev,
          [id]: {
            explanation: data.explanation,
            practicalTip: data.practicalTip,
            caveat: data.caveat,
            isAiGenerated: data.isAiGenerated ?? true,
          },
        }))
      }
    } catch (err) {
      console.error('Failed to get Gemini explanation:', err)
    } finally {
      setExplaining(false)
    }
  }

  return (
    <Card className="flex flex-col gap-3 relative overflow-hidden" glow>
      {/* Top Accent Gradient Line */}
      <div
        className="absolute top-0 left-0 right-0 h-0.5"
        style={{
          background:
            priority === 'critical-safety'
              ? 'linear-gradient(90deg, #EF4444, #F97316, transparent)'
              : 'linear-gradient(90deg, #1558C9, #D4FF24, transparent)',
        }}
      />

      <CardHeader>
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4" style={{ color: 'var(--bw-primary)' }} />
          <CardTitle>Evidence-Based Guidance</CardTitle>
        </div>
        <span
          className="rounded-full px-2.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider"
          style={{
            color: pCfg.color,
            background: pCfg.bg,
            border: `1px solid ${pCfg.border}`,
          }}
        >
          {pCfg.label}
        </span>
      </CardHeader>

      <AnimatePresence mode="wait">
        <motion.div
          key={id}
          initial={{ opacity: 0, x: 10 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -10 }}
          transition={{ duration: 0.18 }}
          className="flex flex-col gap-3"
        >
          {/* Title */}
          <h3
            className="text-base font-bold leading-snug tracking-tight"
            style={{ color: 'var(--bw-text)' }}
          >
            {title}
          </h3>

          {/* Action Summary */}
          <p className="text-sm font-medium leading-relaxed" style={{ color: 'var(--bw-text)' }}>
            {actionText}
          </p>

          {/* Detailed guidance if present */}
          {guidance && (
            <p className="text-xs leading-relaxed" style={{ color: 'var(--bw-text-muted)' }}>
              {guidance}
            </p>
          )}

          {/* Evidence Passport Section */}
          <div
            className="rounded-xl p-3 flex flex-col gap-2 transition-all"
            style={{
              background: 'var(--bw-surface-2)',
              border: '1px solid var(--bw-border)',
            }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5" style={{ color: 'var(--bw-primary)' }} />
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--bw-text)]">
                  Evidence Passport
                </span>
              </div>
              <span
                className="text-[9px] font-mono px-1.5 py-0.2 rounded"
                style={{
                  background: 'rgba(21, 88, 201, 0.2)',
                  color: 'var(--bw-primary)',
                  border: '1px solid rgba(21, 88, 201, 0.4)',
                }}
              >
                {confidence.toUpperCase()} CONFIDENCE
              </span>
            </div>

            <div className="flex flex-col gap-1 text-[11px]">
              <div className="flex items-baseline gap-1 text-[var(--bw-text-muted)]">
                <strong className="text-[var(--bw-text)] font-semibold">{evidenceOrg}:</strong>
                <span className="font-mono text-[10px]">{evidenceRef}</span>
              </div>

              {caveats && (
                <div className="flex items-start gap-1 text-[10px] text-[var(--bw-text-subtle)] mt-0.5">
                  <Info className="h-3 w-3 shrink-0 mt-0.5 text-amber-400" />
                  <span className="italic">{caveats}</span>
                </div>
              )}
            </div>
          </div>

          {/* Gemini AI Explanation Section */}
          {activeExplanation ? (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              className="rounded-xl p-3 flex flex-col gap-2"
              style={{
                background: 'rgba(21, 88, 201, 0.08)',
                border: '1px solid rgba(21, 88, 201, 0.3)',
              }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Bot className="h-3.5 w-3.5" style={{ color: '#D4FF24' }} />
                  <span className="text-[10px] font-mono font-bold uppercase" style={{ color: '#D4FF24' }}>
                    Gemini AI Explanation
                  </span>
                </div>
                <span className="text-[9px] font-mono text-[var(--bw-text-subtle)]">
                  {activeExplanation.isAiGenerated ? 'Contextual Analysis' : 'Deterministic Mode'}
                </span>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--bw-text)' }}>
                {activeExplanation.explanation}
              </p>
              <div className="p-2 rounded-lg bg-[var(--bw-surface-3)] text-[11px] flex items-center gap-1.5 font-medium text-[var(--bw-text)]">
                <CheckCircle2 className="h-3 w-3 text-[var(--bw-accent-lime)] shrink-0" />
                <span>{activeExplanation.practicalTip}</span>
              </div>
            </motion.div>
          ) : (
            <button
              onClick={handleExplainWithGemini}
              disabled={explaining}
              className="flex items-center justify-center gap-2 rounded-xl py-2 px-3 text-xs font-semibold transition-all cursor-pointer accent-border-lime hover:scale-[1.01]"
              style={{
                background: 'rgba(212, 255, 36, 0.06)',
                color: '#D4FF24',
              }}
            >
              {explaining ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span>Synthesizing Environmental Evidence...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Explain with Gemini AI</span>
                </>
              )}
            </button>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Footer controls: Feedback + Pagination */}
      <div
        className="flex items-center justify-between pt-2 mt-auto"
        style={{ borderTop: '1px solid var(--bw-border)' }}
      >
        <div className="flex items-center gap-2">
          {(['helpful', 'not-helpful'] as const).map((f) => (
            <button
              key={f}
              onClick={() => {
                const nextVal = feedback[id] === f ? '' : f
                setFeedback((prev) => ({
                  ...prev,
                  [id]: nextVal,
                }))
                if (nextVal) {
                  supabase.auth.getUser().then(({ data }) => {
                    if (data?.user) {
                      recordRecommendationFeedback(supabase, data.user.id, {
                        recommendation_id: id,
                        status: nextVal as 'helpful' | 'not-helpful',
                        title,
                        description: actionText,
                        category: persRec?.category || 'indoor',
                        priority: (persRec?.priority || legacyRec?.priority || 'general') as any,
                        evidence_citation: `${evidenceOrg}: ${evidenceRef}`,
                        caveats,
                      }).catch((err) => console.warn('Failed to record feedback:', err))
                    }
                  })
                }
              }}
              className={cn(
                'flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-all duration-200 cursor-pointer'
              )}
              style={{
                background:
                  feedback[id] === f
                    ? f === 'helpful'
                      ? 'var(--bw-primary)'
                      : 'rgba(239,68,68,0.15)'
                    : 'var(--bw-surface-2)',
                color:
                  feedback[id] === f
                    ? f === 'helpful'
                      ? '#fff'
                      : '#f87171'
                    : 'var(--bw-text-muted)',
                border: `1px solid ${
                  feedback[id] === f
                    ? f === 'helpful'
                      ? 'var(--bw-primary)'
                      : 'rgba(239,68,68,0.4)'
                    : 'var(--bw-border)'
                }`,
              }}
            >
              {f === 'helpful' ? (
                <ThumbsUp className="h-3 w-3" />
              ) : (
                <ThumbsDown className="h-3 w-3" />
              )}
              {f === 'helpful' && <span>Helpful</span>}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[10px] font-mono text-[var(--bw-text-subtle)]">
            {safeIndex + 1} of {recommendations.length}
          </span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              disabled={safeIndex === 0}
              className="h-7 w-7 flex items-center justify-center rounded-lg transition-all cursor-pointer disabled:opacity-30"
              style={{ color: 'var(--bw-text-muted)' }}
              aria-label="Previous recommendation"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={() => setIndex((i) => Math.min(recommendations.length - 1, i + 1))}
              disabled={safeIndex === recommendations.length - 1}
              className="h-7 w-7 flex items-center justify-center rounded-lg transition-all cursor-pointer disabled:opacity-30"
              style={{ color: 'var(--bw-text-muted)' }}
              aria-label="Next recommendation"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </Card>
  )
}
