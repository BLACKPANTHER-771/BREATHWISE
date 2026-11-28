"use client"

import { motion } from 'framer-motion'

export function CobaltFlowerGraphic({ className = "w-full max-w-[480px] h-[440px]" }: { className?: string }) {
  return (
    <div className={`relative flex items-center justify-center select-none pointer-events-none ${className}`}>
      {/* Deep atmospheric radial glow */}
      <div
        className="absolute inset-0 rounded-full blur-3xl opacity-60"
        style={{
          background: 'radial-gradient(circle, rgba(21, 88, 201, 0.55) 0%, rgba(16, 42, 84, 0.3) 45%, transparent 75%)',
        }}
      />

      {/* Secondary accent glow behind flower core */}
      <div
        className="absolute w-44 h-44 rounded-full blur-2xl opacity-40"
        style={{
          background: 'radial-gradient(circle, rgba(212, 255, 36, 0.45) 0%, rgba(21, 88, 201, 0.4) 60%, transparent 80%)',
        }}
      />

      {/* High-definition stylized glowing cobalt bloom */}
      <svg
        viewBox="0 0 500 500"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative z-10 w-full h-full drop-shadow-[0_0_35px_rgba(21,88,201,0.6)]"
      >
        <defs>
          {/* Cobalt electric gradients */}
          <linearGradient id="cobaltDeep" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1E6BE6" stopOpacity="0.95" />
            <stop offset="60%" stopColor="#1558C9" stopOpacity="0.75" />
            <stop offset="100%" stopColor="#0B1C3D" stopOpacity="0.4" />
          </linearGradient>

          <linearGradient id="cobaltVibrant" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#1558C9" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#08142B" stopOpacity="0.3" />
          </linearGradient>

          <linearGradient id="cobaltGlowEdge" x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stopColor="#60A5FA" stopOpacity="1" />
            <stop offset="70%" stopColor="#1558C9" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#030407" stopOpacity="0.1" />
          </linearGradient>

          {/* Acid Lime inner stamen highlight */}
          <radialGradient id="limeStamen" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#E2FF66" stopOpacity="1" />
            <stop offset="40%" stopColor="#D4FF24" stopOpacity="0.85" />
            <stop offset="85%" stopColor="#1558C9" stopOpacity="0.4" />
            <stop offset="100%" stopColor="transparent" stopOpacity="0" />
          </radialGradient>

          {/* Soft bloom filter */}
          <filter id="softGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="8" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* Outer Background Petals */}
        <g opacity="0.65" filter="url(#softGlow)">
          <path
            d="M250 250 C180 80, 80 140, 140 250 C80 340, 160 410, 250 360 C340 410, 420 340, 360 250 C420 140, 320 80, 250 250 Z"
            fill="url(#cobaltDeep)"
          />
        </g>

        {/* Sculpted Mid-layer Petals - clockwise arranged */}
        {/* Top Petal */}
        <path
          d="M250 250 C210 110, 220 50, 250 40 C280 50, 290 110, 250 250 Z"
          fill="url(#cobaltVibrant)"
          stroke="#60A5FA"
          strokeWidth="1.5"
          opacity="0.85"
        />
        {/* Top-Right Petal */}
        <path
          d="M250 250 C330 140, 390 110, 410 135 C410 170, 360 230, 250 250 Z"
          fill="url(#cobaltDeep)"
          stroke="#38BDF8"
          strokeWidth="1.2"
          opacity="0.9"
        />
        {/* Right Petal */}
        <path
          d="M250 250 C380 200, 440 230, 450 260 C440 290, 380 300, 250 250 Z"
          fill="url(#cobaltVibrant)"
          stroke="#1E6BE6"
          strokeWidth="1.2"
          opacity="0.8"
        />
        {/* Bottom-Right Petal */}
        <path
          d="M250 250 C350 320, 380 380, 355 405 C320 415, 270 370, 250 250 Z"
          fill="url(#cobaltDeep)"
          stroke="#60A5FA"
          strokeWidth="1.5"
          opacity="0.88"
        />
        {/* Bottom-Left Petal */}
        <path
          d="M250 250 C210 360, 160 420, 135 400 C115 370, 160 310, 250 250 Z"
          fill="url(#cobaltVibrant)"
          stroke="#38BDF8"
          strokeWidth="1.2"
          opacity="0.85"
        />
        {/* Left Petal */}
        <path
          d="M250 250 C120 280, 60 260, 50 230 C60 200, 120 210, 250 250 Z"
          fill="url(#cobaltDeep)"
          stroke="#1E6BE6"
          strokeWidth="1.2"
          opacity="0.8"
        />
        {/* Top-Left Petal */}
        <path
          d="M250 250 C150 160, 110 110, 135 90 C170 80, 210 140, 250 250 Z"
          fill="url(#cobaltVibrant)"
          stroke="#60A5FA"
          strokeWidth="1.5"
          opacity="0.9"
        />

        {/* Inner Curved Floral Core with Sculptural Depth */}
        <g opacity="0.95">
          <path
            d="M250 250 C230 180, 235 150, 250 140 C265 150, 270 180, 250 250 Z"
            fill="url(#cobaltGlowEdge)"
            stroke="#93C5FD"
            strokeWidth="1"
          />
          <path
            d="M250 250 C290 200, 320 205, 330 220 C325 240, 295 250, 250 250 Z"
            fill="url(#cobaltGlowEdge)"
            stroke="#93C5FD"
            strokeWidth="1"
          />
          <path
            d="M250 250 C280 280, 285 310, 270 320 C250 315, 245 285, 250 250 Z"
            fill="url(#cobaltGlowEdge)"
            stroke="#93C5FD"
            strokeWidth="1"
          />
          <path
            d="M250 250 C210 270, 190 275, 180 260 C185 240, 215 235, 250 250 Z"
            fill="url(#cobaltGlowEdge)"
            stroke="#93C5FD"
            strokeWidth="1"
          />
        </g>

        {/* Glowing Acid Lime Center Accent - as featured in reference card */}
        <circle cx="250" cy="250" r="28" fill="url(#limeStamen)" filter="url(#softGlow)" />
        <circle cx="250" cy="250" r="14" fill="#D4FF24" opacity="0.9" />
        <circle cx="250" cy="250" r="6" fill="#FFFFFF" />

        {/* Ambient pollen/light particles */}
        <circle cx="210" cy="190" r="2.5" fill="#D4FF24" opacity="0.75" />
        <circle cx="295" cy="180" r="2" fill="#60A5FA" opacity="0.9" />
        <circle cx="310" cy="290" r="2" fill="#D4FF24" opacity="0.8" />
        <circle cx="195" cy="305" r="3" fill="#60A5FA" opacity="0.7" />
        <circle cx="260" cy="340" r="1.5" fill="#D4FF24" opacity="0.85" />
      </svg>
    </div>
  )
}
