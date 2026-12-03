import { Link } from "../lib/router.jsx";
import { LogoMark } from "./brand/Logo.jsx";
import AuthDoodles from "./AuthDoodles.jsx";
import ThemeToggle from "./ThemeToggle.jsx";
import "./auth-layout.css";

// Deterministic star field so the sky looks the same on every render.
function makeStars(count, seed = 7) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: count }, (_, i) => ({
    x: rand() * 800,
    // Denser near the top, thinning towards the horizon.
    y: Math.pow(rand(), 1.6) * 620,
    r: rand() < 0.08 ? 1.9 : 0.6 + rand() * 0.9,
    delay: (rand() * 6).toFixed(2),
    twinkle: i % 3 === 0,
  }));
}
const STARS = makeStars(140);

const PANEL_COPY = {
  login: {
    kicker: "Welcome back",
    title: (
      <>
        Pick up where <em>the light</em> left off.
      </>
    ),
    lead: "Your campaigns, reports and clients are right where you left them.",
  },
  signup: {
    kicker: "Start free",
    title: (
      <>
        Every campaign, <em>one horizon.</em>
      </>
    ),
    lead: "Engage, strategize, visualize, yield, report, automate. Free for your first workspace.",
  },
  forgot: {
    kicker: "Account recovery",
    title: (
      <>
        Lost your way? <em>We'll light it.</em>
      </>
    ),
    lead: "We'll email you a secure link to choose a new password.",
  },
  reset: {
    kicker: "Account recovery",
    title: (
      <>
        A fresh start, <em>right here.</em>
      </>
    ),
    lead: "Choose a new password and head straight back to your workspace.",
  },
};

function DuneScene() {
  return (
    <svg
      className="dunes"
      viewBox="0 0 800 1200"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b1240" />
          <stop offset="0.22" stopColor="#1d2a78" />
          <stop offset="0.36" stopColor="#47358a" />
          <stop offset="0.45" stopColor="#a24f92" />
          <stop offset="0.5" stopColor="#f2708a" />
          <stop offset="0.56" stopColor="#ffb98a" />
        </linearGradient>
        {/* Sunrise sky: cool blue overhead warming to gold at the horizon. */}
        <linearGradient id="sky-dawn" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#24346f" />
          <stop offset="0.2" stopColor="#4b63a8" />
          <stop offset="0.36" stopColor="#9a9fd0" />
          <stop offset="0.46" stopColor="#f2b8b0" />
          <stop offset="0.52" stopColor="#ffd09a" />
          <stop offset="0.58" stopColor="#fff0cc" />
        </linearGradient>
        <linearGradient id="dune-dawn-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffc98a" stopOpacity="0" />
          <stop offset="0.25" stopColor="#ffc98a" />
        </linearGradient>
        <linearGradient id="dune-night-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b0b2e" stopOpacity="0" />
          <stop offset="0.25" stopColor="#0b0b2e" />
        </linearGradient>
        <radialGradient id="glow">
          <stop offset="0" stopColor="#ffe6c4" stopOpacity="0.95" />
          <stop offset="0.12" stopColor="#ffb98a" stopOpacity="0.55" />
          <stop offset="0.45" stopColor="#f2708a" stopOpacity="0.12" />
          <stop offset="1" stopColor="#f2708a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="d1" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c45a8a" />
          <stop offset="1" stopColor="#6c3a86" />
        </linearGradient>
        <linearGradient id="d2" x1="0" y1="0" x2="1" y2="0.6">
          <stop offset="0" stopColor="#ff6d84" />
          <stop offset="0.55" stopColor="#a8418a" />
          <stop offset="1" stopColor="#4d2d78" />
        </linearGradient>
        <linearGradient id="d3" x1="0" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#ff5d7a" />
          <stop offset="0.5" stopColor="#a33a7c" />
          <stop offset="1" stopColor="#2a1d5c" />
        </linearGradient>
        <linearGradient id="d4" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#ff4f72" />
          <stop offset="0.45" stopColor="#7a2f78" />
          <stop offset="1" stopColor="#160f3d" />
        </linearGradient>
        <linearGradient id="haze" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffc89a" stopOpacity="0" />
          <stop offset="0.5" stopColor="#ffc89a" stopOpacity="0.45" />
          <stop offset="1" stopColor="#ffc89a" stopOpacity="0" />
        </linearGradient>
        <filter id="soft" x="-10%" y="-200%" width="120%" height="500%"><feGaussianBlur stdDeviation="4" /></filter>
        <pattern id="ripples" width="40" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(-8)">
          <path d="M0 5 Q10 1 20 5 T40 5" fill="none" stroke="#ffffff" strokeOpacity="0.07" strokeWidth="1.2" />
        </pattern>
      </defs>

      <rect width="800" height="1200" fill="url(#sky)" />
      {/* The day cycle: night deepens after sunset, dawn colours fade in for sunrise. */}
      <rect className="cycle cycle--night" width="800" height="1200" fill="#070a24" />
      <rect className="cycle cycle--dawn" width="800" height="1200" fill="url(#sky-dawn)" />

      <g className="dunes__veil" fill="none" strokeLinecap="round" filter="url(#soft)">
        <path d="M-20 548 C 160 528 330 566 520 540 S 760 520 840 530" stroke="#ff9ab0" strokeOpacity="0.35" strokeWidth="10" />
        <path d="M-20 584 C 220 566 380 592 560 572 S 760 566 830 574" stroke="#ffb59a" strokeOpacity="0.3" strokeWidth="6" />
        <path d="M-10 606 C 140 598 300 618 470 604 S 700 596 820 606" stroke="#ffd1a8" strokeOpacity="0.28" strokeWidth="4" />
        <path d="M-20 516 C 200 500 420 524 640 506 S 800 500 840 504" stroke="#f08ab8" strokeOpacity="0.22" strokeWidth="5" />
      </g>

      <g className="cycle cycle--stars">
      <g className="dunes__stars">
        {STARS.map((s, i) => (
          <circle
            key={i}
            cx={s.x.toFixed(1)}
            cy={s.y.toFixed(1)}
            r={s.r.toFixed(2)}
            fill="#fff"
            className={s.twinkle ? "star star--twinkle" : "star"}
            style={s.twinkle ? { animationDelay: `${s.delay}s` } : undefined}
          />
        ))}
      </g>
      </g>

      {/* Sun and its glow travel together: down behind the dunes, then back up. */}
      <g className="cycle cycle--sun">
        <circle cx="440" cy="690" r="430" fill="url(#glow)" />
        <circle className="dunes__sun" cx="440" cy="690" r="13" fill="#fff6e6" />
      </g>

      <rect y="600" width="800" height="120" fill="url(#haze)" />

      <g className="dunes__layer dunes__layer--far">
        <path d="M-40 720 C 80 690 170 650 300 676 S 520 700 610 668 S 760 640 860 668 L 860 1200 L -40 1200 Z" fill="url(#d1)" />
      </g>
      <g className="dunes__layer dunes__layer--mid">
        <path d="M-40 800 C 90 760 210 742 330 780 C 430 812 480 735 600 748 S 790 800 860 776 L 860 1200 L -40 1200 Z" fill="url(#d2)" />
        <path d="M330 780 C 430 812 480 735 600 748 C 520 770 460 820 330 780 Z" fill="#ffd0b0" opacity="0.18" />
        <path d="M-40 800 C 90 760 210 742 330 780 S 520 760 600 748 S 790 800 860 776 L 860 1200 L -40 1200 Z" fill="url(#ripples)" />
      </g>
      <g className="dunes__layer dunes__layer--near">
        <path d="M-40 930 C 120 860 260 840 420 890 S 700 960 860 880 L 860 1200 L -40 1200 Z" fill="url(#d3)" />
        <path d="M-40 930 C 120 860 260 840 420 890 C 300 870 150 890 -40 950 Z" fill="#ffc2a6" opacity="0.22" />
        <path d="M-40 930 C 120 860 260 840 420 890 S 700 960 860 880 L 860 1200 L -40 1200 Z" fill="url(#ripples)" />
      </g>
      <g className="dunes__layer dunes__layer--front">
        <path d="M-40 1060 C 160 990 330 1010 520 1050 S 760 1040 860 1000 L 860 1200 L -40 1200 Z" fill="url(#d4)" />
        <path d="M-40 1060 C 160 990 330 1010 520 1050 C 360 1030 170 1030 -40 1085 Z" fill="#ff8a9e" opacity="0.28" />
      </g>
      {/* Morning light warms the dunes; night cools them. */}
      <rect className="cycle cycle--dune-dawn" y="600" width="800" height="600" fill="url(#dune-dawn-fill)" />
      <rect className="cycle cycle--dune-night" y="600" width="800" height="600" fill="url(#dune-night-fill)" />
    </svg>
  );
}

export default function AuthLayout({ variant = "login", children }) {
  const panel = PANEL_COPY[variant] ?? PANEL_COPY.login;
  return (
    <div className="auth-split">
      <aside className="auth-split__art">
        <DuneScene />
        <div className="auth-split__shade" aria-hidden="true" />
        <Link to="/" className="auth-split__brand">
          <LogoMark size={32} />
          Esvyra
        </Link>
        <p className="auth-split__phase" aria-hidden="true">
          <span className="phase phase--dusk">Sunset</span>
          <span className="phase phase--night">Nightfall</span>
          <span className="phase phase--dawn">Sunrise</span>
        </p>
        <div className="auth-split__copy">
          <p className="auth-split__kicker">{panel.kicker}</p>
          <p className="auth-split__title">{panel.title}</p>
          <p className="auth-split__lead">{panel.lead}</p>
        </div>
      </aside>

      <main className="auth-split__main">
        <AuthDoodles />
        <div className="auth-split__top">
          <Link to="/" className="auth-split__brand auth-split__brand--mobile">
            <LogoMark size={32} />
            Esvyra
          </Link>
          <div className="auth-split__tools">
            <Link to="/" className="auth-split__home">← Back to home</Link>
            <ThemeToggle />
          </div>
        </div>
        <div className="auth-split__form">{children}</div>
        <p className="auth-split__legal">© {new Date().getFullYear()} Esvyra</p>
      </main>
    </div>
  );
}
