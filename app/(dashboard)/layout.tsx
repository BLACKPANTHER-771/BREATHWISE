import { Navbar }             from '@/components/navigation/navbar'
import { MobileNav }         from '@/components/navigation/mobile-nav'
import { FloatingAssistant } from '@/components/assistant/floating-assistant'
import { SiteFooter }        from '@/components/navigation/site-footer'

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col justify-between overflow-x-hidden w-full max-w-full" style={{ background: 'var(--bw-bg)' }}>
      <div className="w-full">
        <Navbar />
        <main className="mx-auto max-w-7xl px-4">
          {children}
        </main>
      </div>
      <div className="w-full min-w-full m-0 p-0 pb-20 md:pb-0 overflow-x-hidden">
        <SiteFooter />
      </div>
      <MobileNav />
      <FloatingAssistant />
    </div>
  )
}
