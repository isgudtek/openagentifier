import React from "react";
import { AbsoluteFill } from "remotion";
import { C, MONO, SANS, appear, rise } from "./theme";

/** Scene props injected by Track (accepted whether or not Track forwards them). */
export type SceneProps = {
  readonly name?: string;
  readonly from?: number;
  readonly durationInFrames?: number;
};

/** Shared dark gradient backdrop with a soft accent glow. */
export const Backdrop: React.FC<{
  readonly children: React.ReactNode;
  readonly glow?: "left" | "right" | "top";
}> = ({ children, glow = "top" }) => {
  const pos =
    glow === "left"
      ? "radial-gradient(1100px 700px at -5% 40%, rgba(67,83,232,.28), transparent 60%), radial-gradient(900px 600px at 105% 80%, rgba(94,234,212,.10), transparent 55%)"
      : glow === "right"
        ? "radial-gradient(1100px 700px at 105% 30%, rgba(67,83,232,.28), transparent 60%), radial-gradient(900px 600px at -5% 85%, rgba(94,234,212,.10), transparent 55%)"
        : "radial-gradient(1300px 750px at 50% -15%, rgba(67,83,232,.30), transparent 62%), radial-gradient(900px 550px at 10% 100%, rgba(94,234,212,.09), transparent 55%)";
  return (
    <AbsoluteFill
      style={{
        background: `${pos}, ${C.bg}`,
        fontFamily: SANS,
        color: C.text,
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

const Lights: React.FC = () => (
  <div style={{ display: "flex", gap: 12 }}>
    {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
      <div
        key={c}
        style={{ width: 20, height: 20, borderRadius: "50%", background: c }}
      />
    ))}
  </div>
);

/** macOS-style browser window with an address pill. */
export const BrowserFrame: React.FC<{
  readonly url: string;
  readonly children: React.ReactNode;
  readonly style?: React.CSSProperties;
}> = ({ url, children, style }) => (
  <div
    style={{
      background: C.bg2,
      border: `1.5px solid ${C.line2}`,
      borderRadius: 20,
      overflow: "hidden",
      boxShadow: "0 40px 120px rgba(0,0,0,.55)",
      display: "flex",
      flexDirection: "column",
      ...style,
    }}
  >
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 28,
        padding: "20px 26px",
        background: C.card2,
        borderBottom: `1.5px solid ${C.line}`,
      }}
    >
      <Lights />
      <div
        style={{
          flex: 1,
          background: "#0d1022",
          border: `1.5px solid ${C.line}`,
          borderRadius: 999,
          padding: "12px 26px",
          fontFamily: MONO,
          fontSize: 26,
          color: C.soft,
          display: "flex",
          alignItems: "center",
          gap: 14,
        }}
      >
        <span style={{ color: C.ok }}>●</span>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {url}
        </span>
      </div>
    </div>
    <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>{children}</div>
  </div>
);

/** macOS-style terminal window. */
export const TerminalWindow: React.FC<{
  readonly children: React.ReactNode;
}> = ({ children }) => (
  <div
    style={{
      width: 1480,
      background: "#0a0c1a",
      border: `1.5px solid ${C.line2}`,
      borderRadius: 20,
      overflow: "hidden",
      boxShadow: "0 40px 120px rgba(0,0,0,.6)",
    }}
  >
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 20,
        padding: "20px 26px",
        background: C.card2,
        borderBottom: `1.5px solid ${C.line}`,
      }}
    >
      <Lights />
      <span style={{ fontFamily: MONO, fontSize: 24, color: C.mut }}>
        zsh — openagentifier
      </span>
    </div>
    <div style={{ padding: "36px 44px", fontFamily: MONO, fontSize: 31, lineHeight: 1.75 }}>
      {children}
    </div>
  </div>
);

/** 1 Analyze → 2 Review → 3 Generate indicator. */
export const StepBar: React.FC<{ readonly current: 1 | 2 | 3 }> = ({ current }) => (
  <div style={{ display: "flex", gap: 18, justifyContent: "center" }}>
    {[1, 2, 3].map((n) => {
      const label = ["", "Analyze", "Review", "Generate"][n];
      const on = n === current;
      const done = n < current;
      return (
        <div
          key={n}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "14px 30px",
            borderRadius: 999,
            border: `1.5px solid ${on ? C.acc : C.line}`,
            background: on ? "rgba(67,83,232,.18)" : "rgba(21,25,53,.7)",
            color: on || done ? C.text : C.mut,
            fontSize: 27,
            fontWeight: 600,
          }}
        >
          <span
            style={{
              width: 34,
              height: 34,
              borderRadius: "50%",
              display: "grid",
              placeItems: "center",
              fontSize: 20,
              background: on ? C.acc : done ? C.ok : C.line2,
              color: done ? "#04231a" : C.text,
            }}
          >
            {n}
          </span>
          {label}
        </div>
      );
    })}
  </div>
);

/** A card with a small heading. */
export const Card: React.FC<{
  readonly title?: string;
  readonly children: React.ReactNode;
  readonly style?: React.CSSProperties;
  readonly bodyStyle?: React.CSSProperties;
}> = ({ title, children, style, bodyStyle }) => (
  <div
    style={{
      background: `linear-gradient(180deg, ${C.card}, rgba(18,21,42,.92))`,
      border: `1.5px solid ${C.line}`,
      borderRadius: 20,
      padding: "30px 36px",
      boxShadow: "0 18px 60px rgba(0,0,0,.3)",
      ...style,
    }}
  >
    {title ? (
      <div
        style={{
          fontSize: 26,
          fontWeight: 700,
          letterSpacing: ".03em",
          textTransform: "uppercase",
          color: C.mut,
          marginBottom: 20,
        }}
      >
        {title}
      </div>
    ) : null}
    <div style={bodyStyle}>{children}</div>
  </div>
);

/** One animated log/stream line. */
export const LogLine: React.FC<{
  readonly o: number;
  readonly kind?: "ok" | "mut" | "bad" | "plain";
  readonly mono?: boolean;
  readonly children: React.ReactNode;
}> = ({ o, kind = "plain", mono = true, children }) => (
  <div
    style={{
      ...rise(o, 12),
      fontFamily: mono ? MONO : SANS,
      fontSize: 30,
      lineHeight: 1.7,
      color: kind === "ok" ? C.soft : kind === "mut" ? C.mut : kind === "bad" ? C.bad : C.soft,
      display: "flex",
      gap: 16,
      whiteSpace: "nowrap",
    }}
  >
    {kind === "ok" ? <span style={{ color: C.ok }}>✓</span> : null}
    {kind === "bad" ? <span style={{ color: C.bad }}>✗</span> : null}
    <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{children}</span>
  </div>
);

/** A small pill badge. */
export const Pill: React.FC<{
  readonly children: React.ReactNode;
  readonly color?: string;
  readonly o?: number;
  readonly style?: React.CSSProperties;
}> = ({ children, color = C.mint, o = 1, style }) => (
  <span
    style={{
      ...rise(o, 8),
      display: "inline-flex",
      alignItems: "center",
      gap: 10,
      padding: "10px 22px",
      borderRadius: 999,
      border: `1.5px solid ${color}`,
      background: "rgba(255,255,255,.05)",
      color,
      fontSize: 25,
      fontWeight: 700,
      letterSpacing: ".04em",
      ...style,
    }}
  >
    {children}
  </span>
);

/** Cursor block used after typed commands. */
export const Cursor: React.FC<{ readonly frame: number }> = ({ frame }) => (
  <span
    style={{
      display: "inline-block",
      width: 18,
      height: 38,
      marginLeft: 6,
      background: C.mint,
      opacity: Math.floor(frame / 15) % 2 === 0 ? 1 : 0.15,
      verticalAlign: "text-bottom",
    }}
  />
);

export const fadeIn = (frame: number, at: number, dur = 14): React.CSSProperties => ({
  opacity: appear(frame, at, dur),
});
