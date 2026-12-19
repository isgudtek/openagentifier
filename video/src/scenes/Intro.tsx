import React from "react";
import { useCurrentFrame } from "remotion";
import { Backdrop, Pill, SceneProps } from "../ui";
import { C, MONO, appear, rise, typed } from "../theme";

export const Intro: React.FC<SceneProps> = () => {
  const f = useCurrentFrame();
  const mark = appear(f, 4, 16);
  const h1 = appear(f, 14, 18);
  const sub = appear(f, 34, 16);
  const url = appear(f, 62, 14);
  const glow = 0.5 + 0.5 * Math.sin(f / 24);

  return (
    <Backdrop>
      <div
        style={{
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 34,
          padding: "100px 120px",
          textAlign: "center",
        }}
      >
        <div
          style={{
            ...rise(mark, 26),
            fontSize: 92,
            color: C.mint,
            filter: `drop-shadow(0 0 ${18 + glow * 22}px rgba(94,234,212,.75))`,
            lineHeight: 1,
          }}
        >
          ◆
        </div>
        <h1
          style={{
            ...rise(h1, 30),
            margin: 0,
            fontSize: 148,
            fontWeight: 800,
            letterSpacing: "-0.02em",
            lineHeight: 1.05,
          }}
        >
          openagentifier
        </h1>
        <p
          style={{
            ...rise(sub, 22),
            margin: 0,
            fontSize: 56,
            color: C.soft,
            fontWeight: 500,
          }}
        >
          turn any website into an{" "}
          <span
            style={{
              background: `linear-gradient(92deg, ${C.mint}, ${C.acc2} 60%, #c4b5fd)`,
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              color: "transparent",
              fontWeight: 700,
            }}
          >
            open agentic site
          </span>
        </p>
        <div style={rise(url, 16)}>
          <Pill color={C.acc2} style={{ fontFamily: MONO, fontSize: 27, fontWeight: 500 }}>
            github.com/isgudtek/openagentifier
          </Pill>
        </div>
      </div>
    </Backdrop>
  );
};

export const IntroText: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <span style={{ opacity: 0 }}>
      {typed("openagentifier", f, 0)}
    </span>
  );
};
