"use client"

import { useState, useRef, useEffect } from 'react'
import { Sparkles, X, Send, Bot, RefreshCw, AlertCircle, ArrowUpRight } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { cn } from '@/lib/utils'

interface Message {
  role: 'user' | 'assistant'
  content: string
  source?: string
}

const QUICK_PROMPTS = [
  'Should I go for an outdoor run today?',
  'What mask provides certified PM2.5 protection?',
  'How should I ventilate without outdoor pollution?',
  'Explain CPCB AQI vs US AQI calculation.',
]

export function FloatingAssistant() {
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [activeSource, setActiveSource] = useState<'gemini' | 'rules'>('rules')
  const [activeLocationLabel, setActiveLocationLabel] = useState<string>('Delhi NCR Airshed Context')
  const [stationContext, setStationContext] = useState<any>(null)
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      content:
        'Hello! I am your BreatheWise environmental exposure assistant. Ask me anything about Delhi NCR air quality, safe workout timing, HEPA filtration, or evidence-based particulate protection.',
      source: 'system',
    },
  ])
  const endRef = useRef<HTMLDivElement>(null)

  // Load current reference station context on mount
  useEffect(() => {
    const targetStationId = (typeof window !== 'undefined' ? localStorage.getItem('bw_selected_station_id') : null) || '235'
    fetch(`/api/aqi/live?stationId=${targetStationId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && data.station) {
          const hasValidAqi = data.cpcbAqi?.status === 'valid' && typeof data.cpcbAqi.aqi === 'number'
          const isStale = Boolean(data.isStale)
          setStationContext({
            stationName: data.station.name,
            aqi: hasValidAqi ? data.cpcbAqi.aqi : undefined,
            category: data.cpcbAqi?.category || 'elevated',
            dominantPollutant: data.cpcbAqi?.dominantPollutant || 'PM2.5',
            isStale,
          })
          setActiveLocationLabel(
            `${data.station.name?.split(',')[0]} • ${hasValidAqi ? `AQI ${data.cpcbAqi.aqi}` : 'Live Station'}${isStale ? ' (Stale)' : ''}`
          )
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, open])

  async function handleSend(textToSend?: string) {
    const text = (textToSend || input).trim()
    if (!text || loading) return

    setInput('')
    const newMessages: Message[] = [...messages, { role: 'user', content: text }]
    setMessages(newMessages)
    setLoading(true)

    try {
      const res = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          stationContext,
          history: newMessages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        }),
      })

      if (res.ok) {
        const data = await res.json()
        const isGem = Boolean(data.source && data.source.toLowerCase().includes('gemini'))
        setActiveSource(isGem ? 'gemini' : 'rules')

        if (data.locationContext) {
          if (data.locationContext.status === 'no_local_station' && data.locationContext.requestedLocation) {
            setActiveLocationLabel(`${data.locationContext.requestedLocation} • No Station Available`)
          } else if (data.locationContext.stationName) {
            const staleNote = data.locationContext.status === 'matched_stale' ? ' • [Stale Data]' : ''
            setActiveLocationLabel(`${data.locationContext.stationName.split(',')[0]}${staleNote}`)
          }
        }

        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: data.reply || 'No response generated.',
            source: data.source || 'gemini',
          },
        ])
      } else {
        throw new Error('Assistant API returned an error')
      }
    } catch {
      setActiveSource('rules')
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content:
            'Particulate levels in Delhi NCR are currently elevated. For outdoor transit, an IS 9473 / NIOSH N95 certified respirator is strongly recommended. Avoid strenuous outdoor cardio during morning inversion peaks.',
          source: 'emergency-fallback',
        },
      ])
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      {/* Floating Trigger Button */}
      <motion.button
        onClick={() => setOpen((prev) => !prev)}
        className="fixed bottom-20 right-4 z-40 md:bottom-8 md:right-8 flex h-13 w-13 items-center justify-center rounded-full shadow-2xl transition-transform hover:scale-105 active:scale-95 cursor-pointer"
        style={{
          background: 'linear-gradient(135deg, #1558C9 0%, #030407 100%)',
          border: '1px solid rgba(212, 255, 36, 0.4)',
          boxShadow: '0 8px 30px rgba(21, 88, 201, 0.5)',
        }}
        aria-label="Open AI Assistant"
      >
        <Sparkles className="h-5 w-5" style={{ color: '#D4FF24' }} />
      </motion.button>

      {/* Assistant Modal Window */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-24 right-4 z-50 md:bottom-24 md:right-8 w-[calc(100vw-32px)] sm:w-[420px] rounded-2xl flex flex-col overflow-hidden shadow-2xl"
            style={{
              background: '#0B0E13',
              border: '1px solid var(--bw-border)',
              boxShadow: '0 24px 60px rgba(0,0,0,0.85), 0 0 30px rgba(21,88,201,0.2)',
              maxHeight: '580px',
              height: '520px',
            }}
          >
            {/* Header */}
            <div
              className="flex items-center justify-between px-4 py-3.5 border-b"
              style={{ background: 'var(--bw-surface-2)', borderColor: 'var(--bw-border)' }}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-8 w-8 items-center justify-center rounded-xl"
                  style={{ background: 'rgba(21, 88, 201, 0.2)', border: '1px solid rgba(21, 88, 201, 0.4)' }}
                >
                  <Bot className="h-4 w-4" style={{ color: 'var(--bw-primary)' }} />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold" style={{ color: 'var(--bw-text)' }}>
                      BreatheWise AI
                    </span>
                    <span
                      className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase transition-colors"
                      style={
                        activeSource === 'gemini'
                          ? { background: 'rgba(212, 255, 36, 0.15)', color: '#D4FF24', border: '1px solid rgba(212, 255, 36, 0.3)' }
                          : { background: 'rgba(34, 211, 238, 0.15)', color: '#22D3EE', border: '1px solid rgba(34, 211, 238, 0.3)' }
                      }
                    >
                      {activeSource === 'gemini' ? 'Gemini' : 'Rule Engine'}
                    </span>
                  </div>
                  <p className="text-[10px] text-sky-300 font-medium truncate max-w-[240px]">
                    Ask Gemini clean-air intelligence questions regarding your local air quality and health precautions.
                  </p>
                  <p className="text-[9px] font-mono truncate max-w-[240px]" style={{ color: 'var(--bw-text-muted)' }}>
                    {activeLocationLabel}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setOpen(false)}
                className="h-7 w-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer"
                style={{ color: 'var(--bw-text-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Messages Body */}
            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
              {messages.map((m, i) => (
                <div
                  key={i}
                  className={cn(
                    'max-w-[88%] rounded-2xl p-3 text-xs leading-relaxed flex flex-col gap-1',
                    m.role === 'user' ? 'self-end' : 'self-start'
                  )}
                  style={
                    m.role === 'user'
                      ? {
                          background: 'linear-gradient(135deg, #1558C9 0%, #114298 100%)',
                          color: '#FFFFFF',
                          border: '1px solid rgba(255,255,255,0.1)',
                        }
                      : {
                          background: 'var(--bw-surface-1)',
                          border: '1px solid var(--bw-border)',
                          color: 'var(--bw-text)',
                        }
                  }
                >
                  <p className="whitespace-pre-wrap">{m.content}</p>
                  {m.role === 'assistant' && m.source && (
                    <span className="text-[9px] font-mono text-[var(--bw-text-subtle)] self-end pt-0.5">
                      {m.source.toLowerCase().includes('gemini') ? `Powered by ${m.source}` : 'Verified Rule Engine'}
                    </span>
                  )}
                </div>
              ))}

              {loading && (
                <div
                  className="self-start rounded-2xl p-3 text-xs flex items-center gap-2"
                  style={{ background: 'var(--bw-surface-1)', border: '1px solid var(--bw-border)' }}
                >
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" style={{ color: 'var(--bw-primary)' }} />
                  <span style={{ color: 'var(--bw-text-muted)' }}>Consulting environmental evidence...</span>
                </div>
              )}

              <div ref={endRef} />
            </div>

            {/* Quick Prompts Carousel (when message count is low) */}
            {messages.length <= 2 && (
              <div className="px-3 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {QUICK_PROMPTS.map((prompt, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleSend(prompt)}
                    className="shrink-0 px-2.5 py-1 rounded-lg text-[10px] transition-all text-left cursor-pointer"
                    style={{
                      background: 'var(--bw-surface-2)',
                      border: '1px solid var(--bw-border)',
                      color: 'var(--bw-text-muted)',
                    }}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            {/* Input Bar */}
            <div
              className="p-3 border-t flex items-center gap-2"
              style={{ background: 'var(--bw-surface-2)', borderColor: 'var(--bw-border)' }}
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                placeholder="Ask about air quality, workout timing, filters..."
                className="flex-1 rounded-xl px-3 py-2 text-xs outline-none transition-colors"
                style={{
                  background: 'var(--bw-surface-1)',
                  border: '1px solid var(--bw-border)',
                  color: 'var(--bw-text)',
                }}
              />
              <button
                onClick={() => handleSend()}
                disabled={loading || !input.trim()}
                className="h-8 w-8 rounded-xl flex items-center justify-center transition-opacity cursor-pointer disabled:opacity-40"
                style={{ background: 'var(--bw-primary)', color: '#FFFFFF' }}
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
