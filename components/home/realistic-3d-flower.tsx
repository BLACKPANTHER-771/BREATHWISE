"use client"

import Image from 'next/image'

export function Realistic3DFlower({ className = "w-full h-full" }: { className?: string }) {
  return (
    <div className={`relative flex items-center justify-end w-full h-full select-none ${className}`}>
      {/* Soft atmospheric cobalt ambient aura behind the flower */}
      <div
        className="absolute w-[600px] h-[600px] rounded-full blur-[160px] opacity-40 lg:opacity-70 pointer-events-none right-4"
        style={{
          background: 'radial-gradient(circle, rgba(21, 88, 201, 0.8) 0%, rgba(56, 189, 248, 0.3) 45%, transparent 75%)',
        }}
      />

      {/* 
        Full top-to-bottom seamless biological artwork.
        No rectangular box, no border, no outline.
        Feathered radial edge mask ensures the dark background melts directly into the Midnight Black hero.
        Object positioning calibrated so the left petal, leaf, and glowing tips remain completely visible.
      */}
      <div
        className="relative w-full h-full min-h-[460px] flex items-center justify-end overflow-hidden"
        style={{
          maskImage: 'radial-gradient(ellipse 90% 92% at 75% 50%, black 55%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(ellipse 90% 92% at 75% 50%, black 55%, transparent 100%)',
        }}
      >
        <Image
          src="/images/bioluminescent-flower.jpg"
          alt="Bioluminescent Cobalt Blue Flower"
          fill
          priority
          sizes="(max-width: 1024px) 100vw, 65vw"
          className="object-cover object-center lg:object-[45%_center] scale-100 opacity-55 sm:opacity-70 lg:opacity-100 transition-opacity"
        />
      </div>
    </div>
  )
}

export function Realistic3DLeftLeaf({ className = "w-full h-full" }: { className?: string }) {
  return (
    <div className={`relative flex items-center justify-start w-full h-full select-none pointer-events-none ${className}`}>
      {/* Soft atmospheric lime & cobalt ambient aura behind the left leaf */}
      <div
        className="absolute w-[420px] h-[420px] rounded-full blur-[140px] opacity-20 lg:opacity-40 pointer-events-none -left-12"
        style={{
          background: 'radial-gradient(circle, rgba(212, 255, 36, 0.25) 0%, rgba(21, 88, 201, 0.4) 50%, transparent 75%)',
        }}
      />

      {/* Bioluminescent leaf and petal pattern mirrored at left, organically masked */}
      <div
        className="relative w-full h-full min-h-[460px] flex items-center justify-start overflow-hidden opacity-20 lg:opacity-30"
        style={{
          maskImage: 'radial-gradient(ellipse 85% 90% at 20% 50%, black 40%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(ellipse 85% 90% at 20% 50%, black 40%, transparent 100%)',
        }}
      >
        <Image
          src="/images/bioluminescent-flower.jpg"
          alt="Bioluminescent Leaf and Petal Pattern"
          fill
          sizes="(max-width: 1024px) 100vw, 45vw"
          className="object-cover object-[75%_center] scale-x-[-1] scale-105 opacity-60 lg:opacity-100 transition-opacity"
        />
      </div>
    </div>
  )
}
