export default function GoldClawLogo({ size = 120, animated = false }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={animated ? { animation: 'pulse-gold 3s ease-in-out infinite' } : {}}
    >
      <defs>
        <radialGradient id="bgGrad" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#0d1f3c" />
          <stop offset="100%" stopColor="#07111f" />
        </radialGradient>
        <linearGradient id="goldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f5d060" />
          <stop offset="40%" stopColor="#c9a84c" />
          <stop offset="100%" stopColor="#8a6020" />
        </linearGradient>
        <linearGradient id="goldGrad2" x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#f5d060" />
          <stop offset="40%" stopColor="#c9a84c" />
          <stop offset="100%" stopColor="#8a6020" />
        </linearGradient>
        <linearGradient id="bodyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#d44f28" />
          <stop offset="60%" stopColor="#a03218" />
          <stop offset="100%" stopColor="#6e1e08" />
        </linearGradient>
        <linearGradient id="waveGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="transparent" />
          <stop offset="30%" stopColor="#0d3a6e" />
          <stop offset="70%" stopColor="#0d3a6e" />
          <stop offset="100%" stopColor="transparent" />
        </linearGradient>
        <filter id="goldGlow">
          <feGaussianBlur stdDeviation="2" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="over" />
        </filter>
        <filter id="softShadow">
          <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#000" floodOpacity="0.6" />
        </filter>
        <clipPath id="circleClip">
          <circle cx="100" cy="100" r="90" />
        </clipPath>
      </defs>

      {/* Outer ring - dark navy background */}
      <circle cx="100" cy="100" r="99" fill="url(#bgGrad)" />

      {/* Ship's wheel / compass border ring */}
      <circle cx="100" cy="100" r="93" fill="none" stroke="url(#goldGrad)" strokeWidth="2.5" opacity="0.9" />
      <circle cx="100" cy="100" r="85" fill="none" stroke="url(#goldGrad)" strokeWidth="1" opacity="0.4" />

      {/* Compass spokes - 8 spokes like a ship wheel */}
      {[0, 45, 90, 135, 180, 225, 270, 315].map((angle, i) => {
        const rad = (angle * Math.PI) / 180;
        const x1 = 100 + 85 * Math.cos(rad);
        const y1 = 100 + 85 * Math.sin(rad);
        const x2 = 100 + 72 * Math.cos(rad);
        const y2 = 100 + 72 * Math.sin(rad);
        return (
          <line key={i} x1={x1} y1={y1} x2={x2} y2={y2}
            stroke="url(#goldGrad)" strokeWidth="2.5" opacity="0.8" />
        );
      })}

      {/* Hub of wheel */}
      <circle cx="100" cy="100" r="8" fill="none" stroke="url(#goldGrad)" strokeWidth="1.5" opacity="0.5" />

      {/* Diamond ornaments at cardinal directions */}
      {[0, 90, 180, 270].map((angle, i) => {
        const rad = (angle * Math.PI) / 180;
        const cx = 100 + 89 * Math.cos(rad);
        const cy = 100 + 89 * Math.sin(rad);
        return (
          <polygon key={i}
            points={`${cx},${cy - 4} ${cx + 3},${cy} ${cx},${cy + 4} ${cx - 3},${cy}`}
            fill="url(#goldGrad)" opacity="0.9" />
        );
      })}

      {/* Sea waves at the bottom */}
      <g clipPath="url(#circleClip)">
        {/* Wave layer 1 */}
        <path d="M 7 148 Q 30 138 52 148 Q 74 158 97 148 Q 120 138 142 148 Q 164 158 193 148 L 193 200 L 7 200 Z"
          fill="#061428" opacity="0.8" />
        {/* Wave layer 2 */}
        <path d="M 7 156 Q 27 146 49 156 Q 71 166 93 156 Q 115 146 137 156 Q 159 166 193 156 L 193 200 L 7 200 Z"
          fill="#040e1e" opacity="0.9" />
      </g>

      {/* ── LOBSTER BODY ── */}
      {/* Tail fan */}
      <g filter="url(#softShadow)">
        <path d="M 88 162 Q 82 175 74 178 Q 80 165 83 158 Z" fill="url(#bodyGrad)" />
        <path d="M 93 164 Q 91 178 86 182 Q 86 168 89 160 Z" fill="url(#bodyGrad)" />
        <path d="M 100 165 Q 100 180 100 184 Q 97 170 97 162 Z" fill="url(#bodyGrad)" />
        <path d="M 107 164 Q 109 178 114 182 Q 111 168 108 160 Z" fill="url(#bodyGrad)" />
        <path d="M 112 162 Q 118 175 126 178 Q 120 165 117 158 Z" fill="url(#bodyGrad)" />
      </g>

      {/* Abdomen segments */}
      <g filter="url(#softShadow)">
        <ellipse cx="100" cy="148" rx="18" ry="8" fill="url(#bodyGrad)" />
        <path d="M 82 148 Q 84 153 100 154 Q 116 153 118 148" stroke="#6e1e08" strokeWidth="1" fill="none" />
        <ellipse cx="100" cy="139" rx="19" ry="8" fill="url(#bodyGrad)" />
        <path d="M 81 139 Q 83 144 100 145 Q 117 144 119 139" stroke="#6e1e08" strokeWidth="1" fill="none" />
        <ellipse cx="100" cy="130" rx="20" ry="8" fill="url(#bodyGrad)" />
        <path d="M 80 130 Q 82 135 100 136 Q 118 135 120 130" stroke="#6e1e08" strokeWidth="1" fill="none" />
      </g>

      {/* Cephalothorax (main body shell) */}
      <ellipse cx="100" cy="110" rx="26" ry="24" fill="url(#bodyGrad)" filter="url(#softShadow)" />
      {/* Shell texture lines */}
      <path d="M 90 96 Q 100 94 110 96" stroke="#6e1e08" strokeWidth="1.2" fill="none" opacity="0.8" />
      <path d="M 85 103 Q 100 101 115 103" stroke="#6e1e08" strokeWidth="1.2" fill="none" opacity="0.8" />
      <path d="M 84 110 Q 100 108 116 110" stroke="#6e1e08" strokeWidth="1.2" fill="none" opacity="0.8" />

      {/* Head / rostrum */}
      <path d="M 86 88 Q 100 80 114 88 Q 110 96 100 94 Q 90 96 86 88 Z" fill="url(#bodyGrad)" />
      {/* Rostrum spike */}
      <path d="M 97 84 L 100 72 L 103 84" fill="url(#bodyGrad)" />
      {/* Eyes */}
      <circle cx="91" cy="88" r="3.5" fill="#1a0a00" />
      <circle cx="109" cy="88" r="3.5" fill="#1a0a00" />
      <circle cx="90.5" cy="87.5" r="1.2" fill="#ff6a3a" opacity="0.9" />
      <circle cx="108.5" cy="87.5" r="1.2" fill="#ff6a3a" opacity="0.9" />

      {/* Antennae */}
      <path d="M 91 86 Q 72 75 58 58" stroke="#a03218" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <path d="M 109 86 Q 128 75 142 58" stroke="#a03218" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      {/* Short antennules */}
      <path d="M 93 84 Q 82 76 78 68" stroke="#a03218" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <path d="M 107 84 Q 118 76 122 68" stroke="#a03218" strokeWidth="1.2" fill="none" strokeLinecap="round" />

      {/* Walking legs (left side) */}
      <path d="M 84 112 Q 72 118 64 128" stroke="#8a2a10" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <path d="M 83 118 Q 70 126 62 138" stroke="#8a2a10" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <path d="M 83 124 Q 72 134 66 145" stroke="#8a2a10" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      {/* Walking legs (right side) */}
      <path d="M 116 112 Q 128 118 136 128" stroke="#8a2a10" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <path d="M 117 118 Q 130 126 138 138" stroke="#8a2a10" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <path d="M 117 124 Q 128 134 134 145" stroke="#8a2a10" strokeWidth="1.8" fill="none" strokeLinecap="round" />

      {/* ── GOLDEN CLAWS ── */}
      {/* Left claw arm */}
      <path d="M 84 100 Q 68 92 54 88" stroke="url(#goldGrad2)" strokeWidth="5" fill="none"
        strokeLinecap="round" filter="url(#goldGlow)" />
      {/* Left claw - lower jaw */}
      <path d="M 54 88 Q 42 84 36 82 Q 30 88 34 96 Q 38 100 48 98 Q 54 97 58 93"
        stroke="url(#goldGrad)" strokeWidth="2" fill="url(#goldGrad2)" filter="url(#goldGlow)" />
      {/* Left claw - upper jaw */}
      <path d="M 54 88 Q 46 78 40 76 Q 32 78 32 85 Q 34 90 40 92 Q 48 93 56 90"
        stroke="url(#goldGrad)" strokeWidth="2" fill="url(#goldGrad)" filter="url(#goldGlow)" />
      {/* Left claw tip shine */}
      <path d="M 32 83 Q 34 80 38 81" stroke="#f5d060" strokeWidth="1.5" fill="none" opacity="0.7" />

      {/* Right claw arm */}
      <path d="M 116 100 Q 132 92 146 88" stroke="url(#goldGrad)" strokeWidth="5" fill="none"
        strokeLinecap="round" filter="url(#goldGlow)" />
      {/* Right claw - lower jaw */}
      <path d="M 146 88 Q 158 84 164 82 Q 170 88 166 96 Q 162 100 152 98 Q 146 97 142 93"
        stroke="url(#goldGrad2)" strokeWidth="2" fill="url(#goldGrad)" filter="url(#goldGlow)" />
      {/* Right claw - upper jaw */}
      <path d="M 146 88 Q 154 78 160 76 Q 168 78 168 85 Q 166 90 160 92 Q 152 93 144 90"
        stroke="url(#goldGrad2)" strokeWidth="2" fill="url(#goldGrad2)" filter="url(#goldGlow)" />
      {/* Right claw tip shine */}
      <path d="M 168 83 Q 166 80 162 81" stroke="#f5d060" strokeWidth="1.5" fill="none" opacity="0.7" />

      {/* ── SCANNING WAVES between claws ── */}
      {/* Wave 1 - top */}
      <path d="M 72 96 Q 82 90 100 90 Q 118 90 128 96"
        stroke="#8bff3a" strokeWidth="1.2" fill="none" opacity="0.7" strokeLinecap="round" />
      {/* Wave 2 - middle */}
      <path d="M 68 102 Q 80 95 100 95 Q 120 95 132 102"
        stroke="#8bff3a" strokeWidth="1.2" fill="none" opacity="0.5" strokeLinecap="round" />
      {/* Wave 3 - bottom */}
      <path d="M 70 108 Q 81 101 100 101 Q 119 101 130 108"
        stroke="#8bff3a" strokeWidth="1" fill="none" opacity="0.35" strokeLinecap="round" />

      {/* Inner gold ring */}
      <circle cx="100" cy="100" r="68" fill="none" stroke="url(#goldGrad)" strokeWidth="0.8" opacity="0.3" />

      {/* App name arc text via simple path — replaced with a gold banner */}
      {/* Bottom text banner */}
      <path d="M 30 170 Q 100 185 170 170" fill="none" id="textArc" />

      {/* Gold bottom band */}
      <path d="M 16 172 Q 100 188 184 172 L 178 162 Q 100 178 22 162 Z"
        fill="url(#goldGrad)" opacity="0.18" />

      {/* GOLDCLAW lettering approximated by small text */}
      <text
        x="100" y="178"
        textAnchor="middle"
        fontFamily="'Oswald', sans-serif"
        fontSize="10"
        fontWeight="700"
        letterSpacing="3"
        fill="url(#goldGrad)"
        opacity="0.9"
      >
        GOLDCLAW
      </text>

      {/* Top text */}
      <text
        x="100" y="30"
        textAnchor="middle"
        fontFamily="'Oswald', sans-serif"
        fontSize="8"
        fontWeight="600"
        letterSpacing="4"
        fill="url(#goldGrad)"
        opacity="0.7"
      >
        MARITIME · AI
      </text>

      {/* Outer decorative dots */}
      {[22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5].map((angle, i) => {
        const rad = (angle * Math.PI) / 180;
        return (
          <circle key={i}
            cx={100 + 91 * Math.cos(rad)}
            cy={100 + 91 * Math.sin(rad)}
            r="2"
            fill="url(#goldGrad)"
            opacity="0.6"
          />
        );
      })}
    </svg>
  );
}
