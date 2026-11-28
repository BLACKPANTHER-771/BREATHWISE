"use client"
import { AnimatePresence, motion } from 'framer-motion'
import Link from 'next/link'
import {
  Compass, Wind, Bell, Sparkles, Map, Radio, TrendingUp, Database,
  CalendarDays, Train, Dumbbell, HelpCircle, Bot, ScanLine,
  Layers, Users, AirVent, ClipboardList, BookOpen, FileText,
  Trophy, Leaf, BarChart2, Calendar, Home, Sun, ChevronRight
} from 'lucide-react'
import type { NavItem } from './nav-config'

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  Compass, Wind, Bell, Sparkles, Map, Radio, TrendingUp, Database,
  CalendarDays, Train, Dumbbell, HelpCircle, Bot, ScanLine,
  Layers, Users, AirVent, ClipboardList, BookOpen, FileText,
  Trophy, Leaf, BarChart2, Calendar, Home, Sun,
}

interface MegaMenuProps {
  item: NavItem | null
  onClose: () => void
  onMouseEnter?: () => void
  onMouseLeave?: () => void
}

export function MegaMenu({ item, onClose, onMouseEnter, onMouseLeave }: MegaMenuProps) {
  return (
    <AnimatePresence>
      {item && (
        <motion.div
          key={item.key}
          initial={{ opacity: 0, y: -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.98 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
          className="absolute left-1/2 top-full mt-2.5 -translate-x-1/2 w-[540px] max-w-[92vw] rounded-2xl p-4 md:p-5 z-50 pointer-events-auto
                     before:absolute before:-top-3 before:left-0 before:right-0 before:h-3 before:content-['']"
          style={{
            background: 'var(--bw-surface-1)',
            border: '1px solid var(--bw-border)',
            boxShadow: '0 20px 48px -8px rgba(0, 0, 0, 0.65), 0 0 0 1px var(--bw-border)',
            backdropFilter: 'blur(20px)',
          }}
        >
          {/* Header indicator */}
          <div className="flex items-center justify-between pb-3 mb-3 border-b" style={{ borderColor: 'var(--bw-border)' }}>
            <div className="flex items-center gap-2">
              <span
                className="flex h-5 w-5 items-center justify-center rounded-md"
                style={{ background: 'var(--bw-primary-muted)', color: 'var(--bw-primary)' }}
              >
                {(() => {
                  const Icon = ICONS[item.icon] ?? Compass
                  return <Icon className="h-3 w-3" />
                })()}
              </span>
              <span className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--bw-text)' }}>
                {item.label} Navigation
              </span>
            </div>
            <Link
              href={item.href}
              onClick={onClose}
              className="text-[11px] font-medium flex items-center gap-1 hover:underline transition-colors"
              style={{ color: 'var(--bw-primary)' }}
            >
              Open Overview <ChevronRight className="h-3 w-3" />
            </Link>
          </div>

          <div
            className="grid gap-4 sm:gap-6"
            style={{ gridTemplateColumns: `repeat(${Math.max(1, item.sections.length)}, minmax(0, 1fr))` }}
          >
            {item.sections.map((section) => (
              <div key={section.title} className="flex flex-col">
                <p
                  className="mb-2 text-[10px] font-bold uppercase tracking-wider"
                  style={{ color: 'var(--bw-text-subtle)' }}
                >
                  {section.title}
                </p>
                <div className="flex flex-col gap-1">
                  {section.links.map((link) => {
                    const Icon = ICONS[link.icon] ?? Compass
                    return (
                      <Link
                        key={link.href}
                        href={link.href}
                        onClick={onClose}
                        className="group flex items-start gap-2.5 rounded-xl p-2 transition-all duration-150 no-underline"
                        style={{ color: 'var(--bw-text)' }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = 'var(--bw-surface-2)'
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'transparent'
                        }}
                      >
                        <span
                          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-transform duration-150 group-hover:scale-105"
                          style={{
                            background: 'var(--bw-surface-3)',
                            color: 'var(--bw-primary)',
                            border: '1px solid var(--bw-border)',
                          }}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <div className="flex-1 min-w-0">
                          <p
                            className="text-xs font-semibold leading-tight group-hover:text-[var(--bw-primary)] transition-colors"
                            style={{ color: 'var(--bw-text)' }}
                          >
                            {link.label}
                          </p>
                          <p
                            className="text-[11px] mt-0.5 leading-snug line-clamp-1"
                            style={{ color: 'var(--bw-text-muted)' }}
                          >
                            {link.description}
                          </p>
                        </div>
                      </Link>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
