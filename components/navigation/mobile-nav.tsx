"use client"
import { useState, useEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Compass, Sun, BarChart2, Calendar, Home, Leaf } from 'lucide-react'
import { cn } from '@/lib/utils'

const ITEMS = [
  { key: 'home-overview', label: 'Home',   href: '/',        sectionId: 'welcome', Icon: Compass   },
  { key: 'today',         label: 'Today',  href: '/today',   sectionId: 'today',   Icon: Sun       },
  { key: 'air',           label: 'Air',    href: '/air',     sectionId: 'air',     Icon: BarChart2 },
  { key: 'my-day',        label: 'My Day', href: '/my-day',  sectionId: 'my-day',  Icon: Calendar  },
  { key: 'my-home',       label: 'MyHome', href: '/my-home', sectionId: 'my-home', Icon: Home      },
  { key: 'impact',        label: 'Impact', href: '/impact',  sectionId: 'impact',  Icon: Leaf      },
]

export function MobileNav() {
  const pathname = usePathname()
  const isHomePage = pathname === '/'
  const [activeSection, setActiveSection] = useState<string>('home-overview')

  // Scroll spy on Home
  useEffect(() => {
    if (!isHomePage) return
    const sectionIds = ['welcome', 'today', 'air', 'my-day', 'my-home', 'impact']

    function handleScroll() {
      const scrollPos = window.scrollY + 200
      for (let i = sectionIds.length - 1; i >= 0; i--) {
        const id = sectionIds[i]
        const el = document.getElementById(id)
        if (el && scrollPos >= el.offsetTop) {
          const matched = ITEMS.find(item => item.sectionId === id)
          if (matched) setActiveSection(matched.key)
          break
        }
      }
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    handleScroll()
    return () => window.removeEventListener('scroll', handleScroll)
  }, [isHomePage])

  function handleItemClick(e: React.MouseEvent, item: typeof ITEMS[number]) {
    if (isHomePage) {
      e.preventDefault()
      const el = document.getElementById(item.sectionId)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' })
        setActiveSection(item.key)
      }
    }
  }

  return (
    <nav className="fixed bottom-0 inset-x-0 z-50 md:hidden">
      <div
        className="mx-2 mb-2.5 flex items-center justify-around rounded-2xl px-1.5 py-1.5"
        style={{
          background: 'var(--bw-surface-1)',
          border: '1px solid var(--bw-border)',
          boxShadow: '0 -4px 24px rgba(0,0,0,0.6)',
          backdropFilter: 'blur(16px)',
        }}
      >
        {ITEMS.map((item) => {
          const { key, label, href, Icon } = item
          const isActive = isHomePage
            ? activeSection === key
            : pathname.startsWith(href)

          return (
            <Link
              key={key}
              href={isHomePage ? `#${item.sectionId}` : href}
              onClick={(e) => handleItemClick(e, item)}
              className={cn(
                'flex flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 min-w-[48px]',
                'transition-all duration-150 no-underline cursor-pointer',
              )}
              style={{ color: isActive ? 'var(--bw-primary)' : 'var(--bw-text-subtle)' }}
            >
              <Icon className={cn('h-4.5 w-4.5 transition-all duration-150', isActive && 'scale-110 text-[var(--bw-primary)]')} />
              <span className="text-[10px] font-medium leading-none mt-0.5">{label}</span>
              {isActive && (
                <span className="mt-0.5 h-1 w-1 rounded-full" style={{ background: 'var(--bw-primary)' }} />
              )}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
