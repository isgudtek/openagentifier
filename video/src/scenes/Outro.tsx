import React from "react";
import { useCurrentFrame } from "remotion";
import { Backdrop, Pill, SceneProps } from "../ui";
import { C, MONO, appear, rise } from "../theme";

const LINKS: Array<{ label: string; url: string; sub: string; at: number }> = [
  { label: "Source", url: "github.com/isgudtek/openagentifier", sub: "MIT · zero dependencies", at: 56 },
  { label: "Live", url: "isgudtek.github.io/openagentifier", sub: "wizard + transformed demo", at: 76 },
];

const BADGES = ["worldwide-agentic-web-mvp-0.2", "CORS *", "38 checks", "human-approved writes"];

export const Outro: React.FC<SceneProps> = () => {
  const f = useCurrentFrame();
  const h1 = appear(f, 8, 16);
  const foot = appear(f, 170, 16);

  return (
    <Backdrop glow="top">
      <div
        style={{
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 44,
          padding: "100px 120px",
          textAlign: "center",
        }}
      >
        <h1
          style={{
            ...rise(h1, 26),
            margin: 0,
            fontSize: 122,
            fontWeight: 800,
            letterSpacing: "-0.02em",
            lineHeight: 1.1,
          }}
        >
          Ship an{" "}
          <span
            style={{
              background: `linear-gradient(92deg, ${C.mint}, ${C.acc2} 60%, #c4b5fd)`,
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              color: "transparent",
            }}
          >
            open agentic site
          </span>
          .
        </h1>

        <div style={{ display: "flex", gap: 30 }}>
          {LINKS.map((l) => (
            <div
              key={l.url}
              style={{
                ...rise(appear(f, l.at, 16), 22),
                width: 700,
                padding: "34px 40px",
                borderRadius: 20,
                background: `linear-gradient(180deg, ${C.card}, rgba(18,21,42,.92))`,
                border: `1.5px solid ${C.line2}`,
                textAlign: "left",
              }}
            >
              <div
                style={{
                  fontSize: 24,
                  fontWeight: 700,
                  color: C.mint,
                  textTransform: "uppercase",
                  letterSpacing: ".08em",
                  marginBottom: 12,
                }}
              >
                {l.label}
              </div>
              <div style={{ fontFamily: MONO, fontSize: 33, fontWeight: 700, color: C.text, wordBreak: "break-all" }}>
                {l.url}
              </div>
              <div style={{ fontSize: 25, color: C.mut, marginTop: 10 }}>{l.sub}</div>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", justifyContent: "center" }}>
          {BADGES.map((b, i) => (
            <Pill key={b} color={i % 2 ? C.acc2 : C.mint} o={appear(f, 116 + i * 12, 12)}>
              {b}
            </Pill>
          ))}
        </div>

        <div
          style={{
            ...rise(foot, 14),
            fontSize: 26,
            color: C.mut,
            maxWidth: 1400,
            lineHeight: 1.5,
          }}
        >
          Follows the Minimum Viable Specification for a Worldwide Agentic Web ·
          Neuro SAN agent-network data model
        </div>
      </div>
    </Backdrop>
  );
};
