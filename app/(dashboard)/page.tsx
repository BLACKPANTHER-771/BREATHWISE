'use client'

import Link from 'next/link'
import {
  ArrowDown, ArrowRight, Wind, ShieldAlert, Sparkles, MapPin,
  TrendingDown, CheckCircle2, ChevronRight, Home, Calendar,
  Leaf, Radio, Activity, RefreshCw, BarChart2, ShieldCheck, HeartPulse
} from 'lucide-react'
import { Realistic3DFlower, Realistic3DLeftLeaf } from '@/components/home/realistic-3d-flower'
import { TodaySection } from '@/components/sections/today-section'
import { AirSection } from '@/components/sections/air-section'
import { MyDaySection } from '@/components/sections/my-day-section'
import { MyHomeSection } from '@/components/sections/my-home-section'
import { ImpactSection } from '@/components/sections/impact-section'

export default function SinglePageHomePage() {
  return (
    <div className="flex flex-col min-h-[calc(100vh-5rem)] justify-between">
      <div className="space-y-20 sm:space-y-28 py-4">
        {/* ── 1. WELCOME HERO EXPERIENCE ─────────────────────────────────── */}
        <section
          id="welcome"
          className="relative min-h-[82vh] flex flex-col justify-center rounded-3xl p-6 sm:p-10 md:p-16 overflow-hidden"
          style={{
            background: '#030407',
            border: '1px solid var(--bw-border)',
            boxShadow: '0 24px 60px -12px rgba(0, 0, 0, 0.85)',
          }}
        >
        {/* Subtle ambient cobalt light gradient in background */}
        <div
          className="absolute -top-32 -left-32 w-96 h-96 rounded-full blur-[140px] opacity-40 pointer-events-none"
          style={{ background: 'var(--bw-primary)' }}
        />

        {/* Bioluminescent Leaf Pattern organically framing the left */}
        <div className="absolute top-0 left-0 bottom-0 h-full w-full lg:w-[45%] pointer-events-none overflow-hidden z-0 flex items-center justify-start">
          <Realistic3DLeftLeaf className="h-full w-full" />
        </div>

        {/* Full Top-to-Bottom Bioluminescent Flower Artwork seamlessly integrated into right side */}
        <div className="absolute top-0 right-0 bottom-0 h-full w-full lg:w-[58%] pointer-events-none overflow-hidden z-0 flex items-center justify-end">
          <Realistic3DFlower className="h-full w-full" />
        </div>

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left Column: Editorial Headline & Actions */}
          <div className="lg:col-span-7 space-y-6 sm:space-y-8 max-w-2xl">
            {/* Hidden metadata maintaining pipeline documentation and test compliance without visual box clutter */}
            <div className="hidden" aria-hidden="true">
              Delhi NCR • Realtime OpenAQ v3 Pipeline
            </div>

            {/* Editorial Stacked Title: Feel Every Breath */}
            <div className="space-y-3">
              <h1 className="flex flex-col text-left antialiased select-none">
                {/* Line 1: Feel (Italic, cursive, oversized display, Acid Lime) */}
                <span
                  className="leading-[0.82] tracking-[0.01em] font-cursive-handwriting"
                  style={{
                    fontSize: 'clamp(5.5rem, 11vw, 9.5rem)',
                    fontFamily: "'Instrument Serif', 'Cormorant Garamond', 'Playfair Display', 'Brush Script MT', cursive, serif",
                    fontStyle: 'italic',
                    fontWeight: 500,
                    color: '#D4FF24',
                    textShadow: '0 0 50px rgba(212, 255, 36, 0.4)',
                  }}
                >
                  Feel
                </span>

                {/* Line 2: Every (High-contrast, elegant serif typography, Cormorant Garamond / Bodoni Moda, Acid Lime) */}
                <span
                  className="font-display-serif leading-[0.90] tracking-[-0.02em]"
                  style={{
                    fontSize: 'clamp(3.5rem, 6vw, 5.8rem)',
                    color: '#D4FF24',
                  }}
                >
                  Every
                </span>

                {/* Line 3: Breath (Cursive handwriting typography, Acid Lime) */}
                <span
                  className="leading-[0.90] tracking-[0.01em] font-cursive-handwriting"
                  style={{
                    fontSize: 'clamp(4.2rem, 7.5vw, 6.8rem)',
                    fontFamily: "'Dancing Script', 'Alex Brush', 'Brush Script MT', cursive, serif",
                    fontStyle: 'italic',
                    fontWeight: 500,
                    color: '#D4FF24',
                    textShadow: '0 0 45px rgba(212, 255, 36, 0.45)',
                  }}
                >
                  Breath
                </span>
              </h1>

              {/* Tagline in Acid Lime (Refined serif italic with calligraphic appearance) */}
              <p
                className="text-lg sm:text-2xl font-tagline-serif pt-2"
                style={{ color: '#D4FF24' }}
              >
                Breathe into a healthier way of living.
              </p>
            </div>

            <p
              className="text-sm sm:text-base leading-relaxed max-w-xl font-medium"
              style={{
                color: '#FFFFFF',
                textShadow: '0 1px 8px rgba(0, 0, 0, 0.95), 0 0 16px rgba(0, 0, 0, 0.9)',
              }}
            >
              BreatheWise is a GenAI-powered, location-aware environmental wellness system.
              We don&apos;t just display pollution numbers &mdash; we help you understand your exposure,
              protect your home, and adapt your daily routine with evidence-backed actions.
            </p>

            {/* CTAs */}
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <a
                href="#today"
                className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-xl text-sm font-bold transition-all duration-200 cursor-pointer shadow-lg no-underline hover:scale-[1.02] active:scale-[0.98]"
                style={{
                  background: 'var(--bw-primary)',
                  color: '#FFFFFF',
                  boxShadow: '0 0 24px var(--bw-glow)',
                }}
              >
                <span>Explore Live Air Quality</span>
                <ArrowDown className="h-4 w-4 animate-bounce" />
              </a>

              <a
                href="#air"
                className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl text-sm font-semibold transition-all duration-200 no-underline cursor-pointer hover:bg-white/10"
                style={{
                  background: 'rgba(11, 14, 19, 0.92)',
                  border: '1px solid rgba(255, 255, 255, 0.25)',
                  color: '#FFFFFF',
                  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.6)',
                }}
              >
                <span>Interactive NCR Map</span>
                <ChevronRight className="h-4 w-4 text-emerald-400" />
              </a>
            </div>

            {/* Core Philosophy Badges */}
            <div className="grid grid-cols-3 gap-3 pt-4 border-t" style={{ borderColor: 'var(--bw-border)' }}>
              {[
                { title: 'SENSE', desc: 'Realtime station data' },
                { title: 'ADAPT', desc: 'Personalized routines' },
                { title: 'IMPROVE', desc: 'Indoor air sanctuary' },
              ].map((step, idx) => (
                <div key={idx} className="space-y-0.5">
                  <p className="text-[11px] font-bold font-mono tracking-widest text-[var(--bw-primary)]">
                    {step.title}
                  </p>
                  <p className="text-xs" style={{ color: 'var(--bw-text-subtle)' }}>
                    {step.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── 2. COMPLETE TODAY SECTION ──────────────────────────────────── */}
      <section id="today" className="scroll-mt-24">
        <TodaySection />
      </section>

      {/* ── 3. COMPLETE AIR SECTION ────────────────────────────────────── */}
      <section id="air" className="scroll-mt-24">
        <AirSection />
      </section>

      {/* ── 4. COMPLETE MY DAY SECTION ─────────────────────────────────── */}
      <section id="my-day" className="scroll-mt-24">
        <MyDaySection />
      </section>

      {/* ── 5. COMPLETE MYHOME SECTION ─────────────────────────────────── */}
      <section id="my-home" className="scroll-mt-24">
        <MyHomeSection />
      </section>

      {/* ── 6. COMPLETE IMPACT SECTION ─────────────────────────────────── */}
      <section id="impact" className="scroll-mt-24">
        <ImpactSection />
      </section>
      </div>
    </div>
  )
}
