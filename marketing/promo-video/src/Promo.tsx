import React from "react";
import { AbsoluteFill, Sequence, useVideoConfig } from "remotion";
import { Background, SceneFade } from "./ui";
import {
  BrandScene,
  BudgetsScene,
  EndScene,
  GuestScene,
  HookScene,
  OnePlaceScene,
  SmoothScene,
  SyncScene,
  UnlockScene,
} from "./scenes";

// Scenes overlap by OVERLAP frames so they cross-fade.
const OVERLAP = 8;

const SCENES: { name: string; seconds: number; Comp: React.FC }[] = [
  { name: "Hook", seconds: 2.2, Comp: HookScene },
  { name: "Brand", seconds: 2.2, Comp: BrandScene },
  { name: "All in one place", seconds: 3.6, Comp: OnePlaceScene },
  { name: "Budgets", seconds: 3.4, Comp: BudgetsScene },
  { name: "Offline & sync", seconds: 3.4, Comp: SyncScene },
  { name: "Unlock", seconds: 3.0, Comp: UnlockScene },
  { name: "Guest mode", seconds: 3.0, Comp: GuestScene },
  { name: "Smooth", seconds: 2.8, Comp: SmoothScene },
  { name: "End card", seconds: 4.0, Comp: EndScene },
];

export const totalFrames = (fps: number) =>
  SCENES.reduce((sum, s) => sum + Math.round(s.seconds * fps), 0) -
  OVERLAP * (SCENES.length - 1);

export const Promo: React.FC = () => {
  const { fps } = useVideoConfig();
  let from = 0;
  return (
    <AbsoluteFill>
      <Background />
      {SCENES.map(({ name, seconds, Comp }, i) => {
        const duration = Math.round(seconds * fps);
        const start = from;
        from += duration - OVERLAP;
        return (
          <Sequence
            key={name}
            name={name}
            from={start}
            durationInFrames={duration}
          >
            <SceneFade
              duration={duration}
              edge={OVERLAP}
              fadeIn={i !== 0}
              fadeOut={i !== SCENES.length - 1}
            >
              <Comp />
            </SceneFade>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
