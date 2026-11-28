'use client'

export function SiteFooter() {
  return (
    <footer
      id="manifesto"
      role="contentinfo"
      className="w-screen max-w-[100vw] rounded-none py-3.5 sm:py-4 px-4 text-center space-y-2 relative overflow-hidden mt-6 mb-0"
      style={{
        background: '#030407',
        borderTop: '1px solid rgba(255, 255, 255, 0.14)',
        borderLeft: 'none',
        borderRight: 'none',
        borderBottom: 'none',
        boxShadow: '0 -8px 30px -10px rgba(0, 0, 0, 0.8)',
        width: '100vw',
        maxWidth: '100vw',
        position: 'relative',
        left: '50%',
        right: '50%',
        marginLeft: '-50vw',
        marginRight: '-50vw',
      }}
    >
      <div
        className="absolute inset-0 opacity-15 pointer-events-none"
        style={{
          background: 'radial-gradient(circle at center, var(--bw-primary) 0%, transparent 70%)',
        }}
      />

      <div className="relative z-10 max-w-xl mx-auto space-y-1.5">
        <p
          className="font-cursive-handwriting text-lg sm:text-xl md:text-2xl leading-snug tracking-wide"
          style={{
            fontFamily: "'Dancing Script', 'Alex Brush', 'Brush Script MT', cursive, serif",
            fontStyle: 'italic',
            fontWeight: 600,
            color: '#D4FF24',
            textShadow: '0 0 24px rgba(212, 255, 36, 0.4)',
          }}
        >
          &ldquo;Clean air is not a luxury. It is a daily practice.&rdquo;
        </p>
        <p
          className="text-xs sm:text-xs font-normal max-w-md mx-auto leading-relaxed"
          style={{
            color: '#F1F5F9',
            textShadow: '0 0 10px rgba(255, 255, 255, 0.3)',
          }}
        >
          Every action, commute choice, and closed window during peak smog compounds to protect your health.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer"
            style={{
              background: 'var(--bw-primary)',
              color: '#FFFFFF',
              boxShadow: '0 0 12px var(--bw-glow)',
            }}
          >
            Back to Top
          </button>
          <button
            type="button"
            onClick={() => {
              const el = document.getElementById('today')
              if (el) {
                el.scrollIntoView({ behavior: 'smooth' })
              } else {
                window.location.href = '/today'
              }
            }}
            className="px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all duration-150 cursor-pointer"
            style={{
              background: 'rgba(255, 255, 255, 0.08)',
              border: '1px solid rgba(255, 255, 255, 0.15)',
              color: '#FFFFFF',
            }}
          >
            Review Today&apos;s Air Metrics
          </button>
        </div>
      </div>
    </footer>
  )
}
