import React from "react";
import {
  AbsoluteFill,
  Img,
  interpolate,
  staticFile,
  useCurrentFrame,
} from "remotion";
import {
  AppIcon,
  BODY,
  C,
  Chip,
  FeatureLayout,
  GradText,
  HEAD,
  Headline,
  Phone,
  phoneHeight,
  useLayout,
  usePop,
  useProgress,
} from "./ui";

const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;

/* ---------- 1. Hook ---------- */

const HOOK_CHIPS = [
  { label: "Rs 1,250 · Food", x: -300, y: -430, d: 6 },
  { label: "Rs 32,000 · Rent", x: 250, y: -330, d: 10 },
  { label: "Rs 4,800 · Fuel", x: -260, y: 360, d: 14 },
  { label: "Rs 2,990 · Bills", x: 270, y: 470, d: 18 },
];

export const HookScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { landscape } = useLayout();
  const words = ["Where", "did", "your", "money", "go?"];
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      {HOOK_CHIPS.map((c) => (
        <HookChip key={c.label} {...c} landscape={landscape} />
      ))}
      <div
        style={{
          fontFamily: HEAD,
          fontWeight: 800,
          fontSize: landscape ? 150 : 150,
          lineHeight: 1.0,
          letterSpacing: -3,
          color: C.text,
          textAlign: "center",
          width: landscape ? 1500 : 900,
          scale: String(interpolate(frame, [0, 66], [1, 1.06], clamp)),
        }}
      >
        {words.map((w, i) => (
          <HookWord key={w} word={w} delay={i * 2} accent={w === "money"} />
        ))}
      </div>
    </AbsoluteFill>
  );
};

const HookWord: React.FC<{ word: string; delay: number; accent: boolean }> = ({
  word,
  delay,
  accent,
}) => {
  const p = usePop(delay, 13);
  return (
    <span
      style={{
        display: "inline-block",
        margin: "0 18px",
        opacity: Math.min(1, p * 1.5),
        translate: `0px ${(1 - p) * 60}px`,
      }}
    >
      {accent ? <GradText>{word}</GradText> : word}
    </span>
  );
};

const HookChip: React.FC<{
  label: string;
  x: number;
  y: number;
  d: number;
  landscape: boolean;
}> = ({ label, x, y, d, landscape }) => {
  const frame = useCurrentFrame();
  const p = usePop(d, 12);
  const lx = landscape ? x * 2.1 : x;
  const ly = landscape ? y * 0.75 : y;
  const drift = frame * 0.6;
  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        top: "50%",
        translate: `calc(-50% + ${lx}px) calc(-50% + ${ly - drift}px)`,
        rotate: `${x > 0 ? 4 : -4}deg`,
      }}
    >
      <Chip pop={p} size={44}>
        <span style={{ color: "#f87171" }}>−</span> {label}
      </Chip>
    </div>
  );
};

/* ---------- 2. Brand ---------- */

export const BrandScene: React.FC = () => {
  const { landscape } = useLayout();
  const icon = usePop(0, 11);
  const name = useProgress(6, 22);
  const tag = useProgress(12, 28);
  return (
    <AbsoluteFill
      style={{
        alignItems: "center",
        justifyContent: "center",
        flexDirection: landscape ? "row" : "column",
        gap: landscape ? 70 : 50,
        color: C.text,
      }}
    >
      <AppIcon
        size={landscape ? 300 : 340}
        style={{ scale: String(0.4 + 0.6 * icon), opacity: Math.min(1, icon * 2) }}
      />
      <div style={{ textAlign: landscape ? "left" : "center" }}>
        <div
          style={{
            fontFamily: HEAD,
            fontWeight: 800,
            fontSize: 130,
            letterSpacing: -2,
            opacity: name,
            translate: `0px ${(1 - name) * 40}px`,
          }}
        >
          Vault Manager
        </div>
        <div
          style={{
            fontFamily: BODY,
            fontWeight: 500,
            fontSize: 52,
            color: C.muted,
            marginTop: 10,
            opacity: tag,
          }}
        >
          Your money, <GradText>private and simple.</GradText>
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ---------- 3. All in one place ---------- */

const ONE_PLACE_CHIPS = [
  { label: "🏦 Accounts", side: -1, y: 0.2 },
  { label: "🧾 Bills", side: 1, y: 0.3 },
  { label: "📊 Budgets", side: -1, y: 0.46 },
  { label: "💳 Credit cards", side: 1, y: 0.56 },
  { label: "🤝 Loans", side: -1, y: 0.7 },
  { label: "🎯 Goals", side: 1, y: 0.8 },
];

export const OnePlaceScene: React.FC = () => {
  const { landscape } = useLayout();
  const ph = phoneHeight(landscape);
  const phone = usePop(4, 16);
  return (
    <FeatureLayout
      headline={
        <Headline
          align={landscape ? "left" : "center"}
          kicker="All in one place"
          title={
            <>
              Every rupee, <GradText>one app</GradText>
            </>
          }
          sub="Track it all in LKR, USD and other currencies."
        />
      }
      visual={
        <div style={{ position: "relative" }}>
          <Phone
            src="img/1-dashboard.png"
            height={ph}
            style={{
              translate: `0px ${(1 - phone) * 300}px`,
              opacity: Math.min(1, phone * 2),
            }}
          />
          {ONE_PLACE_CHIPS.map((c, i) => (
            <SideChip
              key={c.label}
              label={c.label}
              side={c.side}
              top={c.y * ph}
              delay={14 + i * 5}
            />
          ))}
        </div>
      }
    />
  );
};

const SideChip: React.FC<{
  label: string;
  side: number;
  top: number;
  delay: number;
}> = ({ label, side, top, delay }) => {
  const p = usePop(delay, 13);
  return (
    <div
      style={{
        position: "absolute",
        top,
        [side < 0 ? "left" : "right"]: -150,
        translate: `${(1 - p) * side * 80}px 0px`,
      }}
    >
      <Chip pop={p} size={38}>
        {label}
      </Chip>
    </div>
  );
};

/* ---------- 4. Budgets & insights ---------- */

export const BudgetsScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { landscape } = useLayout();
  const ph = phoneHeight(landscape);
  const phone = usePop(2, 16);
  const swap = interpolate(frame, [50, 62], [0, 1], clamp);
  const alert = usePop(24, 12);
  return (
    <FeatureLayout
      headline={
        <Headline
          align={landscape ? "left" : "center"}
          kicker="Budgets & insights"
          title={
            <>
              Know where it <GradText>all goes</GradText>
            </>
          }
          sub="Budget alerts at 80% and 100%, plus clear reports."
        />
      }
      visual={
        <div style={{ position: "relative" }}>
          <Phone
            src=""
            height={ph}
            style={{
              translate: `0px ${(1 - phone) * 300}px`,
              opacity: Math.min(1, phone * 2),
            }}
          >
            <Img
              src={staticFile("img/3-budgets.png")}
              style={{ position: "absolute", width: "100%", height: "100%" }}
            />
            <Img
              src={staticFile("img/5-analytics.png")}
              style={{
                position: "absolute",
                width: "100%",
                height: "100%",
                translate: `${(1 - swap) * 100}% 0px`,
              }}
            />
          </Phone>
          <div
            style={{
              position: "absolute",
              top: ph * 0.32,
              left: -170,
              opacity: 1 - swap,
            }}
          >
            <Chip pop={alert} size={38}>
              🔔 Food budget: 80% used
            </Chip>
          </div>
        </div>
      }
    />
  );
};

/* ---------- 5. Offline + sync ---------- */

export const SyncScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { landscape } = useLayout();
  const ph = phoneHeight(landscape);
  const phone = usePop(2, 16);
  const offline = usePop(18, 12);
  const synced = usePop(48, 12);
  const spin = frame * 6;
  return (
    <FeatureLayout
      headline={
        <Headline
          align={landscape ? "left" : "center"}
          kicker="Offline & synced"
          title={
            <>
              Works offline. <GradText>Syncs</GradText> everywhere.
            </>
          }
          sub="Same account on your phone and on the web."
        />
      }
      visual={
        <div style={{ position: "relative" }}>
          <Phone
            src="img/4-accounts.png"
            height={ph}
            style={{
              translate: `0px ${(1 - phone) * 300}px`,
              opacity: Math.min(1, phone * 2),
            }}
          />
          <div style={{ position: "absolute", top: -60, left: -120 }}>
            <Chip pop={offline} size={38}>
              <WifiOff /> No internet? No problem
            </Chip>
          </div>
          <div style={{ position: "absolute", top: ph * 0.72, right: -140 }}>
            <Chip pop={synced} size={38}>
              <span
                style={{
                  display: "inline-block",
                  rotate: `${synced < 0.95 ? spin : 0}deg`,
                }}
              >
                🔄
              </span>
              Synced to web
              <span style={{ color: C.green }}>✓</span>
            </Chip>
          </div>
        </div>
      }
    />
  );
};

const WifiOff: React.FC = () => (
  <svg width="40" height="40" viewBox="0 0 24 24" fill="none">
    <path
      d="M2 8.8a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"
      stroke={C.muted}
      strokeWidth="2"
      strokeLinecap="round"
    />
    <circle cx="12" cy="19.5" r="1.3" fill={C.muted} />
    <path d="M3 3l18 18" stroke="#f87171" strokeWidth="2.4" strokeLinecap="round" />
  </svg>
);

/* ---------- 6. Fingerprint + PIN ---------- */

const PRINT_PATHS = [
  "M50 18c-14 0-26 9-30 22",
  "M80 40c-3-12-14-22-30-22",
  "M28 62c0-14 10-25 22-25s22 11 22 25",
  "M36 80c-2-6-3-12-3-18 0-10 7-17 17-17s17 7 17 17c0 5-1 10-2 14",
  "M44 86c-2-7-3-15-3-24 0-5 4-9 9-9s9 4 9 9c0 10-1 19-4 26",
  "M50 62c0 10-1 19-3 27",
  "M18 55c-1 4-1 8-1 12",
  "M83 55c1 5 1 10 0 15",
];

export const UnlockScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { landscape } = useLayout();
  const draw = interpolate(frame, [8, 34], [0, 1], clamp);
  const ok = interpolate(frame, [36, 42], [0, 1], clamp);
  const size = landscape ? 460 : 520;
  const ringColor = ok > 0.5 ? C.green : C.violet;
  return (
    <FeatureLayout
      headline={
        <Headline
          align={landscape ? "left" : "center"}
          kicker="Private by design"
          title={
            <>
              Unlock with a <GradText>touch</GradText>
            </>
          }
          sub="Fingerprint or face unlock, backed by your app PIN."
        />
      }
      visual={
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 70,
            marginTop: landscape ? 0 : 90,
          }}
        >
          <div
            style={{
              width: size,
              height: size,
              borderRadius: "50%",
              background: "rgba(22,25,33,0.9)",
              border: `6px solid ${ringColor}`,
              boxShadow: `0 0 ${80 + ok * 60}px ${ok > 0.5 ? "rgba(52,211,153,0.45)" : "rgba(139,124,246,0.4)"}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              scale: String(1 + Math.sin(ok * Math.PI) * 0.06),
            }}
          >
            <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 100 100">
              <defs>
                <linearGradient id="fp" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor={ok > 0.5 ? C.green : C.blue} />
                  <stop offset="1" stopColor={ok > 0.5 ? C.green : C.violet} />
                </linearGradient>
              </defs>
              {PRINT_PATHS.map((d, i) => (
                <path
                  key={d}
                  d={d}
                  pathLength={1}
                  fill="none"
                  stroke="url(#fp)"
                  strokeWidth={4.5}
                  strokeLinecap="round"
                  strokeDasharray="1 1"
                  strokeDashoffset={
                    1 -
                    interpolate(draw, [i * 0.06, i * 0.06 + 0.55], [0, 1], clamp)
                  }
                />
              ))}
            </svg>
          </div>
          <PinDots />
        </div>
      }
    />
  );
};

const PinDots: React.FC = () => {
  const frame = useCurrentFrame();
  const label = interpolate(frame, [44, 54], [0, 1], clamp);
  return (
    <div style={{ textAlign: "center" }}>
      <div style={{ display: "flex", gap: 34, justifyContent: "center" }}>
        {[0, 1, 2, 3].map((i) => {
          const on = frame > 38 + i * 3;
          return (
            <div
              key={i}
              style={{
                width: 40,
                height: 40,
                borderRadius: "50%",
                border: `4px solid ${on ? C.green : "rgba(167,176,194,0.5)"}`,
                background: on ? C.green : "transparent",
              }}
            />
          );
        })}
      </div>
      <div
        style={{
          fontFamily: BODY,
          fontWeight: 600,
          fontSize: 44,
          color: C.green,
          marginTop: 34,
          opacity: label,
        }}
      >
        Vault unlocked ✓
      </div>
    </div>
  );
};

/* ---------- 7. Guest mode ---------- */

export const GuestScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { landscape } = useLayout();
  const card = usePop(4, 15);
  const tap = interpolate(frame, [26, 40], [0, 1], clamp);
  const saved = usePop(48, 13);
  const w = landscape ? 720 : 820;
  return (
    <FeatureLayout
      headline={
        <Headline
          align={landscape ? "left" : "center"}
          kicker="Guest mode"
          title={
            <>
              No sign-up. <GradText>Just start.</GradText>
            </>
          }
          sub="Try it as a guest, then save your data to an account any time."
        />
      }
      visual={
        <div
          style={{
            width: w,
            marginTop: landscape ? 0 : 110,
            padding: 56,
            borderRadius: 48,
            background: "rgba(22,25,33,0.92)",
            border: "2px solid rgba(139,124,246,0.35)",
            boxShadow: "0 40px 120px rgba(0,0,0,0.5)",
            display: "flex",
            flexDirection: "column",
            gap: 34,
            opacity: Math.min(1, card * 2),
            translate: `0px ${(1 - card) * 200}px`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
            <AppIcon size={110} style={{ boxShadow: "none" }} />
            <div
              style={{
                fontFamily: HEAD,
                fontWeight: 700,
                fontSize: 60,
                color: C.text,
              }}
            >
              Vault Manager
            </div>
          </div>
          <div style={{ position: "relative" }}>
            <div
              style={{
                fontFamily: BODY,
                fontWeight: 700,
                fontSize: 48,
                color: "white",
                textAlign: "center",
                padding: "34px 0",
                borderRadius: 26,
                background: C.grad,
                scale: String(1 - Math.sin(tap * Math.PI) * 0.05),
              }}
            >
              Continue as guest
            </div>
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: 260,
                height: 260,
                borderRadius: "50%",
                background: "rgba(255,255,255,0.35)",
                translate: "-50% -50%",
                scale: String(tap * 1.6),
                opacity: tap > 0 ? 1 - tap : 0,
              }}
            />
          </div>
          <div
            style={{
              fontFamily: BODY,
              fontWeight: 600,
              fontSize: 42,
              color: C.green,
              textAlign: "center",
              opacity: Math.min(1, saved * 1.5),
              translate: `0px ${(1 - saved) * 30}px`,
            }}
          >
            ☁️ Save to an account later ✓
          </div>
        </div>
      }
    />
  );
};

/* ---------- 8. Smooth on Android ---------- */

const STRIP = [
  "img/2-transactions.png",
  "img/3-budgets.png",
  "img/4-accounts.png",
  "img/5-analytics.png",
  "img/1-dashboard.png",
];

export const SmoothScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { landscape } = useLayout();
  const ph = phoneHeight(landscape);
  const phone = usePop(0, 16);
  // Fast, eased scroll through the real screens.
  const scroll = interpolate(frame, [10, 66], [0, STRIP.length - 1], {
    ...clamp,
    easing: (t) => 1 - Math.pow(1 - t, 3),
  });
  return (
    <FeatureLayout
      headline={
        <Headline
          align={landscape ? "left" : "center"}
          kicker="Built for Android"
          title={
            <>
              Smooth, fast and <GradText>light</GradText>
            </>
          }
          sub="Opens instantly and scrolls smoothly."
        />
      }
      visual={
        <Phone
          src=""
          height={ph}
          style={{
            translate: `0px ${(1 - phone) * 300}px`,
            opacity: Math.min(1, phone * 2),
          }}
        >
          <div style={{ translate: `0px ${-scroll * ph}px` }}>
            {STRIP.map((s) => (
              <Img
                key={s}
                src={staticFile(s)}
                style={{ width: "100%", height: ph, display: "block" }}
              />
            ))}
          </div>
        </Phone>
      }
    />
  );
};

/* ---------- 9. End card ---------- */

export const EndScene: React.FC = () => {
  const { landscape } = useLayout();
  const icon = usePop(0, 12);
  const name = useProgress(6, 22);
  const cta = usePop(14, 13);
  const web = useProgress(22, 38);
  return (
    <AbsoluteFill
      style={{
        alignItems: "center",
        justifyContent: landscape ? "center" : "flex-start",
        paddingTop: landscape ? 0 : 300,
        color: C.text,
        textAlign: "center",
      }}
    >
      <AppIcon
        size={landscape ? 220 : 300}
        style={{ scale: String(0.4 + 0.6 * icon), opacity: Math.min(1, icon * 2) }}
      />
      <div
        style={{
          fontFamily: HEAD,
          fontWeight: 800,
          fontSize: landscape ? 110 : 120,
          letterSpacing: -2,
          marginTop: 40,
          opacity: name,
          translate: `0px ${(1 - name) * 40}px`,
        }}
      >
        Vault Manager
      </div>
      <div
        style={{
          marginTop: 50,
          padding: "34px 70px",
          borderRadius: 999,
          background: C.grad,
          fontFamily: BODY,
          fontWeight: 700,
          fontSize: 56,
          color: "white",
          boxShadow: "0 24px 80px rgba(91,141,239,0.45)",
          opacity: Math.min(1, cta * 2),
          scale: String(0.7 + 0.3 * cta),
        }}
      >
        Get it on Google Play
      </div>
      <div
        style={{
          marginTop: 50,
          fontFamily: BODY,
          fontWeight: 500,
          fontSize: 44,
          color: C.muted,
          opacity: web,
        }}
      >
        or use it on the web
      </div>
      <div
        style={{
          marginTop: 12,
          fontFamily: BODY,
          fontWeight: 700,
          fontSize: 50,
          opacity: web,
        }}
      >
        <GradText>money-manager-isuru.web.app</GradText>
      </div>
    </AbsoluteFill>
  );
};
