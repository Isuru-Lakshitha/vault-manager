import React from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

export const C = {
  bg: "#0e1013",
  blue: "#5b8def",
  violet: "#8b7cf6",
  green: "#34d399",
  text: "#f4f6fb",
  muted: "#a7b0c2",
  grad: "linear-gradient(90deg, #5b8def 0%, #8b7cf6 100%)",
};

export const HEAD = "Outfit, sans-serif";
export const BODY = "Inter, sans-serif";

export const useLayout = () => {
  const { width, height } = useVideoConfig();
  return { landscape: width > height, width, height };
};

const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;

/** 0→1 eased progress between two local frames. */
export const useProgress = (start: number, end: number) => {
  const frame = useCurrentFrame();
  return interpolate(frame, [start, end], [0, 1], {
    ...clamp,
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
};

export const usePop = (delay = 0, damping = 14) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping } });
};

/** Dark brand background with slowly drifting glows. */
export const Background: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const t = frame / 30;
  const x1 = 25 + Math.sin(t * 0.5) * 10;
  const y1 = 20 + Math.cos(t * 0.4) * 8;
  const x2 = 75 + Math.cos(t * 0.45) * 10;
  const y2 = 80 + Math.sin(t * 0.35) * 8;
  const r = Math.max(width, height) * 0.55;
  return (
    <AbsoluteFill
      style={{
        backgroundColor: C.bg,
        backgroundImage: `radial-gradient(${r}px circle at ${x1}% ${y1}%, rgba(91,141,239,0.28), transparent 60%), radial-gradient(${r}px circle at ${x2}% ${y2}%, rgba(139,124,246,0.30), transparent 60%)`,
      }}
    />
  );
};

/** Fades a scene in and out over `edge` frames at each end. */
export const SceneFade: React.FC<{
  duration: number;
  edge?: number;
  fadeIn?: boolean;
  fadeOut?: boolean;
  children: React.ReactNode;
}> = ({ duration, edge = 8, fadeIn = true, fadeOut = true, children }) => {
  const frame = useCurrentFrame();
  const inO = fadeIn ? interpolate(frame, [0, edge], [0, 1], clamp) : 1;
  const outO = fadeOut
    ? interpolate(frame, [duration - edge, duration], [1, 0], clamp)
    : 1;
  return <AbsoluteFill style={{ opacity: inO * outO }}>{children}</AbsoluteFill>;
};

export const GradText: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => (
  <span
    style={{
      backgroundImage: C.grad,
      WebkitBackgroundClip: "text",
      backgroundClip: "text",
      color: "transparent",
    }}
  >
    {children}
  </span>
);

/** Kicker + headline + supporting line. Position comes from the parent. */
export const Headline: React.FC<{
  kicker: string;
  title: React.ReactNode;
  sub: string;
  align?: "left" | "center";
}> = ({ kicker, title, sub, align = "center" }) => {
  const { landscape } = useLayout();
  const k = useProgress(0, 14);
  const t = useProgress(3, 20);
  const s = useProgress(8, 26);
  const titleSize = landscape ? 96 : 100;
  return (
    <div style={{ textAlign: align, color: C.text }}>
      <div
        style={{
          fontFamily: BODY,
          fontWeight: 700,
          fontSize: 38,
          letterSpacing: 4,
          textTransform: "uppercase",
          opacity: k,
          translate: `0px ${(1 - k) * 20}px`,
        }}
      >
        <GradText>{kicker}</GradText>
      </div>
      <div
        style={{
          fontFamily: HEAD,
          fontWeight: 800,
          fontSize: titleSize,
          lineHeight: 1.04,
          letterSpacing: -1.5,
          marginTop: 18,
          textWrap: "balance",
          opacity: t,
          translate: `0px ${(1 - t) * 40}px`,
        }}
      >
        {title}
      </div>
      <div
        style={{
          fontFamily: BODY,
          fontWeight: 500,
          fontSize: 46,
          lineHeight: 1.3,
          color: C.muted,
          marginTop: 26,
          opacity: s,
          translate: `0px ${(1 - s) * 30}px`,
        }}
      >
        {sub}
      </div>
    </div>
  );
};

/** A phone frame showing a real app screenshot. */
export const Phone: React.FC<{
  src: string;
  height: number;
  children?: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ src, height, children, style }) => {
  const width = (height * 1080) / 1920;
  const radius = height * 0.06;
  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        borderRadius: radius,
        padding: 12,
        background: "linear-gradient(160deg, #3a3f52, #15171d 60%)",
        boxShadow:
          "0 40px 120px rgba(0,0,0,0.6), 0 0 80px rgba(139,124,246,0.25)",
        boxSizing: "content-box",
        ...style,
      }}
    >
      <div
        style={{
          position: "relative",
          width,
          height,
          borderRadius: radius - 8,
          overflow: "hidden",
          background: C.bg,
        }}
      >
        {children ?? (
          <Img
            src={staticFile(src)}
            style={{ width: "100%", height: "100%", display: "block" }}
          />
        )}
      </div>
    </div>
  );
};

export const Chip: React.FC<{
  children: React.ReactNode;
  pop: number;
  style?: React.CSSProperties;
  size?: number;
}> = ({ children, pop, style, size = 40 }) => (
  <div
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 14,
      padding: `${size * 0.45}px ${size * 0.8}px`,
      borderRadius: 999,
      background: "rgba(22,25,33,0.92)",
      border: "2px solid rgba(139,124,246,0.55)",
      boxShadow: "0 16px 40px rgba(0,0,0,0.45)",
      color: C.text,
      fontFamily: BODY,
      fontWeight: 600,
      fontSize: size,
      whiteSpace: "nowrap",
      opacity: Math.min(1, pop * 1.4),
      scale: String(0.6 + 0.4 * pop),
      ...style,
    }}
  >
    {children}
  </div>
);

export const AppIcon: React.FC<{ size: number; style?: React.CSSProperties }> = ({
  size,
  style,
}) => (
  <Img
    src={staticFile("img/icon-512.png")}
    style={{
      width: size,
      height: size,
      borderRadius: size * 0.22,
      boxShadow: "0 30px 90px rgba(139,124,246,0.45)",
      ...style,
    }}
  />
);

/**
 * Standard feature layout: headline on top (vertical) or left (landscape),
 * visual below / right.
 */
export const FeatureLayout: React.FC<{
  headline: React.ReactNode;
  visual: React.ReactNode;
}> = ({ headline, visual }) => {
  const { landscape } = useLayout();
  if (landscape) {
    return (
      <AbsoluteFill style={{ flexDirection: "row", alignItems: "center" }}>
        <div style={{ width: 960, paddingLeft: 150, paddingRight: 40 }}>
          {headline}
        </div>
        <div
          style={{
            flex: 1,
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            paddingRight: 80,
          }}
        >
          {visual}
        </div>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", top: 170, left: 90, right: 90 }}>
        {headline}
      </div>
      <div
        style={{
          position: "absolute",
          top: 700,
          left: 0,
          right: 0,
          bottom: 0,
          display: "flex",
          justifyContent: "center",
          alignItems: "flex-start",
        }}
      >
        {visual}
      </div>
    </AbsoluteFill>
  );
};

export const phoneHeight = (landscape: boolean) => (landscape ? 880 : 1060);
