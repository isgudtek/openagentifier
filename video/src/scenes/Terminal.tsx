import React from "react";
import { useCurrentFrame } from "remotion";
import { Backdrop, Cursor, SceneProps, TerminalWindow } from "../ui";
import { C, MONO, appear, rise, typed } from "../theme";

const CMD = "node openagentifier/server.js";

const OUT: Array<{ text: string; color: string; at: number }> = [
  { text: "openagentifier  http://127.0.0.1:62270/", color: C.mint, at: 78 },
  { text: "  wizard:   paste a URL, review the draft, download the overlay bundle", color: C.soft, at: 104 },
  { text: "  self:     GET /agent-manifest.json  (this app is an open agentic site)", color: C.soft, at: 130 },
  { text: "  verify:   node server.js verify <deployed-base-url>", color: C.soft, at: 156 },
];

export const TerminalScene: React.FC<SceneProps> = () => {
  const f = useCurrentFrame();
  const cmd = typed(`$ ${CMD}`, f, 14, 26);
  const typingDone = cmd.length >= CMD.length + 2;
  const badge = appear(f, 196, 16);

  return (
    <Backdrop glow="left">
      <div
        style={{
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 44,
          padding: "100px 120px",
        }}
      >
        <TerminalWindow>
          <div style={{ color: C.mint, minHeight: 54 }}>
            {cmd}
            {typingDone ? <Cursor frame={f} /> : null}
          </div>
          {OUT.map((l, i) => (
            <div
              key={i}
              style={{
                ...rise(appear(f, l.at, 12), 14),
                color: l.color,
                minHeight: 54,
                opacity: appear(f, l.at, 12),
              }}
            >
              {l.text}
            </div>
          ))}
        </TerminalWindow>
        <div style={{ ...rise(badge, 14), display: "flex", gap: 20 }}>
          {["zero dependencies", "no backend", "Node 18+"].map((t) => (
            <span
              key={t}
              style={{
                padding: "12px 26px",
                borderRadius: 999,
                border: `1.5px solid ${C.line2}`,
                background: "rgba(21,25,53,.75)",
                color: C.mut,
                fontSize: 26,
                fontWeight: 600,
                fontFamily: MONO,
              }}
            >
              {t}
            </span>
          ))}
        </div>
      </div>
    </Backdrop>
  );
};
