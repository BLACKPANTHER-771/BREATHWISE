"use client"
import { useState, useRef, useEffect } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import {
  Compass, Sun, BarChart2, Calendar, Home, Leaf, Bell, ChevronDown
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { NAV_ITEMS, type NavItem } from './nav-config'
import { MegaMenu } from './mega-menu'
import { ThemeToggle } from './theme-toggle'
import { UserNavMenu } from './user-nav-menu'
import { motion } from 'framer-motion'

const NAV_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  Compass,
  Sun,
  BarChart2,
  Calendar,
  Home,
  Leaf,
}

// Map nav keys to single-page section element IDs
const SECTION_ID_MAP: Record<string, string> = {
  'home-overview': 'welcome',
  'today': 'today',
  'air': 'air',
  'my-day': 'my-day',
  'my-home': 'my-home',
  'impact': 'impact',
}

export function Navbar() {
  const pathname = usePathname()
  const isHomePage = pathname === '/'
  const [activeSection, setActiveSection] = useState<string>('home-overview')
  const [openItem, setOpenItem] = useState<NavItem | null>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const navContainerRef = useRef<HTMLElement>(null)

  // Scroll spy active section detection on Home page
  useEffect(() => {
    if (!isHomePage) return

    const sectionIds = ['welcome', 'today', 'air', 'my-day', 'my-home', 'impact']
    const observers: IntersectionObserver[] = []

    function handleScroll() {
      const scrollPos = window.scrollY + 200
      for (let i = sectionIds.length - 1; i >= 0; i--) {
        const id = sectionIds[i]
        const el = document.getElementById(id)
        if (el) {
          const top = el.offsetTop
          if (scrollPos >= top) {
            const key = Object.keys(SECTION_ID_MAP).find(k => SECTION_ID_MAP[k] === id) || 'home-overview'
            setActiveSection(key)
            break
          }
        }
      }
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    handleScroll()

    return () => window.removeEventListener('scroll', handleScroll)
  }, [isHomePage])

  function open(item: NavItem) {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
    setOpenItem(item)
  }

  function scheduledClose(delay = 220) {
    if (closeTimer.current) clearTimeout(closeTimer.current)
    closeTimer.current = setTimeout(() => {
      setOpenItem(null)
    }, delay)
  }

  function cancelClose() {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }

  function handleNavClick(e: React.MouseEvent, item: NavItem) {
    setOpenItem(null)
    if (isHomePage) {
      const targetSectionId = SECTION_ID_MAP[item.key]
      if (targetSectionId) {
        e.preventDefault()
        const el = document.getElementById(targetSectionId)
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' })
          setActiveSection(item.key)
        }
      }
    }
  }

  // Close when clicking outside or pressing Escape
  useEffect(() => {
    function handlePointerDown(e: PointerEvent) {
      if (navContainerRef.current && !navContainerRef.current.contains(e.target as Node)) {
        setOpenItem(null)
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpenItem(null)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  // Close on path change
  useEffect(() => {
    setOpenItem(null)
  }, [pathname])

  return (
    <header className="sticky top-0 z-50 flex justify-center px-3 sm:px-4 py-3">
      <nav
        ref={navContainerRef}
        className="relative flex w-full max-w-6xl items-center justify-between px-3 sm:px-4 py-2 rounded-2xl"
        style={{
          background: 'var(--bw-surface-1)',
          border: '1px solid var(--bw-border)',
          boxShadow: '0 4px 20px -2px rgba(0,0,0,0.4)',
          backdropFilter: 'blur(16px)',
        }}
      >
        {/* Logo */}
        <Link
          href="/"
          onClick={(e) => {
            if (isHomePage) {
              e.preventDefault()
              window.scrollTo({ top: 0, behavior: 'smooth' })
              setActiveSection('home-overview')
            }
          }}
          className="flex items-center gap-2.5 shrink-0 no-underline group cursor-pointer"
        >
          <span
            className="relative flex h-8 w-8 items-center justify-center rounded-xl overflow-hidden transition-transform duration-200 group-hover:scale-105 shrink-0"
            style={{
              background: '#030407',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              boxShadow: '0 0 16px rgba(21, 88, 201, 0.65), 0 0 8px rgba(212, 255, 36, 0.3)',
            }}
          >
            <Image
              src="/images/bioluminescent-flower.jpg"
              alt="BreatheWise Flower Logo"
              fill
              priority
              sizes="32px"
              className="object-cover object-center scale-110"
            />
          </span>
          <div className="hidden sm:block">
            <p className="text-sm font-bold tracking-tight leading-none" style={{ color: 'var(--bw-text)' }}>
              Breathe<span style={{ color: 'var(--bw-primary)' }}>Wise</span>
            </p>
            <p className="text-[10px] leading-none mt-0.5 tracking-tight" style={{ color: 'var(--bw-text-subtle)' }}>
              Clean-Air Intelligence
            </p>
          </div>
        </Link>

        {/* Center Nav items */}
        <div
          className="flex items-center gap-0.5 sm:gap-1"
          onMouseLeave={() => scheduledClose(220)}
          onMouseEnter={cancelClose}
        >
          {NAV_ITEMS.map((item) => {
            const isItemActive = isHomePage
              ? activeSection === item.key
              : pathname.startsWith(`/${item.key}`) || (item.key === 'home-overview' && pathname === '/')

            const Icon = NAV_ICONS[item.icon] ?? Compass
            const isOpen = openItem?.key === item.key
            const targetHref = isHomePage ? `#${SECTION_ID_MAP[item.key]}` : item.href

            return (
              <div
                key={item.key}
                className="relative"
                onMouseEnter={() => open(item)}
                onMouseLeave={() => scheduledClose(220)}
              >
                <div className="flex items-center">
                  <Link
                    href={targetHref}
                    onClick={(e) => handleNavClick(e, item)}
                    className={cn(
                      'flex items-center gap-1.5 rounded-xl px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium',
                      'transition-all duration-150 no-underline cursor-pointer select-none',
                    )}
                    style={{
                      background: isItemActive ? 'var(--bw-primary-muted)' : 'transparent',
                      color: isItemActive ? 'var(--bw-primary)' : 'var(--bw-text-muted)',
                    }}
                    onMouseEnter={(e) => {
                      if (!isItemActive) e.currentTarget.style.background = 'var(--bw-surface-2)'
                    }}
                    onMouseLeave={(e) => {
                      if (!isItemActive) e.currentTarget.style.background = 'transparent'
                    }}
                  >
                    <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    <span className="hidden lg:inline">{item.label}</span>
                  </Link>

                  {/* Dropdown chevron trigger */}
                  <button
                    type="button"
                    aria-label={`Toggle ${item.label} menu`}
                    onClick={(e) => {
                      e.stopPropagation()
                      isOpen ? setOpenItem(null) : open(item)
                    }}
                    className={cn(
                      'p-1 -ml-1 rounded-md text-xs transition-colors duration-150 cursor-pointer hidden lg:flex items-center justify-center',
                      isOpen ? 'text-[var(--bw-primary)]' : 'text-[var(--bw-text-subtle)] hover:text-[var(--bw-text)]'
                    )}
                  >
                    <ChevronDown className={cn('h-3 w-3 transition-transform duration-200', isOpen && 'rotate-180')} />
                  </button>
                </div>

                {isItemActive && (
                  <motion.div
                    layoutId="nav-indicator"
                    className="absolute -bottom-[9px] left-1/2 h-0.5 w-5 -translate-x-1/2 rounded-full"
                    style={{ background: 'var(--bw-primary)', boxShadow: '0 0 8px var(--bw-glow)' }}
                  />
                )}
              </div>
            )
          })}

          {/* Unified MegaMenu anchored to nav */}
          <MegaMenu
            item={openItem}
            onClose={() => setOpenItem(null)}
            onMouseEnter={cancelClose}
            onMouseLeave={() => scheduledClose(220)}
          />
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <ThemeToggle />

          <button
            aria-label="Notifications"
            className="relative h-8.5 w-8.5 flex items-center justify-center rounded-xl transition-all duration-150 cursor-pointer"
            style={{
              background: 'var(--bw-surface-2)',
              border: '1px solid var(--bw-border)',
              color: 'var(--bw-text-muted)',
            }}
          >
            <Bell className="h-4 w-4" />
            <span
              className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full"
              style={{ background: '#3B82F6', border: '2px solid var(--bw-surface-1)' }}
            />
          </button>

          <UserNavMenu />
        </div>
      </nav>
    </header>
  )
}
