import React from "react";
import { useCurrentFrame } from "remotion";
import { Backdrop, BrowserFrame, Card, SceneProps, StepBar } from "../ui";
import { C, MONO, appear, rise } from "../theme";

const JSON_LINES: Array<{ text: string; at: number; hi?: boolean }> = [
  { text: "{", at: 70 },
  { text: '  "name": "Example Domain — Website",', at: 86 },
  { text: '  "profile": "worldwide-agentic-web-mvp-0.2",', at: 102 },
  { text: '  "networks": [{ "front_man": "site_concierge" }],', at: 118 },
  { text: '  "tools": [', at: 134 },
  { text: '    { "name": "site.describe",  "effect": "read" },', at: 150 },
  { text: '    { "name": "page.extract",   "effect": "read" },', at: 166 },
  { text: '    { "name": "page.navigate",  "effect": "preview" }', at: 182 },
  { text: "  ],", at: 196 },
  { text: '  "llm_router": { "base_url": "https://api.otari.ai/…" }', at: 216, hi: true },
  { text: "}", at: 236 },
];

const CHIPS = ["0 headings", "0 forms", "no JSON-LD", "lang —"];

export const ReviewScene: React.FC<SceneProps> = () => {
  const f = useCurrentFrame();
  const valid = appear(f, 268, 16);
  const pills = [296, 314, 332];

  return (
    <Backdrop glow="left">
      <div
        style={{
          height: "100%",
          display: "flex",
          flexDirection: "column",
          gap: 30,
          padding: "64px 130px",
        }}
      >
        <BrowserFrame url="127.0.0.1:62270" style={{ flex: 1 }}>
          <div
            style={{
              height: "100%",
              display: "flex",
              flexDirection: "column",
              gap: 26,
              padding: "32px 44px",
              background: C.bg,
            }}
          >
            <StepBar current={2} />
            <div style={{ display: "flex", gap: 26, flex: 1, minHeight: 0 }}>
              <Card style={{ width: 560, display: "flex", flexDirection: "column", gap: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 27, fontWeight: 700, color: C.mut, textTransform: "uppercase", letterSpacing: ".04em" }}>
                    Site profile
                  </span>
                  <span
                    style={{
                      padding: "8px 20px",
                      borderRadius: 999,
                      border: `1.5px solid rgba(94,234,212,.45)`,
                      background: "rgba(94,234,212,.12)",
                      color: C.mint,
                      fontSize: 23,
                      fontWeight: 700,
                      textTransform: "uppercase",
                    }}
                  >
                    Website
                  </span>
                </div>
                <div style={{ fontSize: 38, fontWeight: 700 }}>Example Domain</div>
                <div style={{ fontSize: 26, color: C.mut, lineHeight: 1.5 }}>
                  This domain is for use in documentation examples…
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
                  {CHIPS.map((c) => (
                    <span
                      key={c}
                      style={{
                        padding: "9px 18px",
                        borderRadius: 10,
                        background: "rgba(255,255,255,.05)",
                        border: `1.5px solid ${C.line}`,
                        color: C.soft,
                        fontFamily: MONO,
                        fontSize: 23,
                      }}
                    >
                      {c}
                    </span>
                  ))}
                </div>
                <div style={{ fontSize: 24, color: C.mut, marginTop: 4 }}>
                  • minimal page: 0 links, 0 forms, no strong type signals
                </div>
              </Card>

              <Card style={{ flex: 1, display: "flex", flexDirection: "column", gap: 14 }}>
                <span style={{ fontSize: 27, fontWeight: 700, color: C.mut, textTransform: "uppercase", letterSpacing: ".04em" }}>
                  Overlay settings
                </span>
                {[
                  ["Display name", "Example Domain — Website"],
                  ["Upload path", "/oaw/"],
                  ["Endpoint", "https://example.com/oaw/"],
                ].map(([k, v]) => (
                  <div key={k}>
                    <div style={{ fontSize: 22, color: C.mut, textTransform: "uppercase", letterSpacing: ".05em", marginBottom: 6 }}>
                      {k}
                    </div>
                    <div
                      style={{
                        background: "#0d1022",
                        border: `1.5px solid ${C.line2}`,
                        borderRadius: 10,
                        padding: "12px 20px",
                        fontFamily: MONO,
                        fontSize: 25,
                        color: C.text,
                      }}
                    >
                      {v}
                    </div>
                  </div>
                ))}
              </Card>
            </div>

            <Card style={{ padding: "24px 36px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                <span style={{ fontFamily: MONO, fontSize: 25, color: C.acc2, fontWeight: 700 }}>
                  agent-manifest.json
                </span>
                <span
                  style={{
                    ...rise(valid, 10),
                    fontFamily: MONO,
                    fontSize: 27,
                    fontWeight: 700,
                    color: valid > 0.5 ? C.ok : C.mut,
                  }}
                >
                  {valid > 0.5 ? "✓ 16/16 conformance checks" : "checking…"}
                </span>
              </div>
              <div
                style={{
                  background: "#0a0c1a",
                  border: `1.5px solid ${C.line}`,
                  borderRadius: 12,
                  padding: "18px 26px",
                  fontFamily: MONO,
                  fontSize: 24,
                  lineHeight: 1.55,
                  height: 268,
                  overflow: "hidden",
                }}
              >
                {JSON_LINES.map((l, i) => (
                  <div
                    key={i}
                    style={{
                      ...rise(appear(f, l.at, 10), 8),
                      color: l.hi ? C.mint : l.text.includes("site_concierge") ? C.acc2 : C.soft,
                      fontWeight: l.hi ? 700 : 400,
                    }}
                  >
                    {l.text}
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", gap: 14, marginTop: 16 }}>
                {[
                  ["site.describe · read", C.ok],
                  ["page.extract · read", C.ok],
                  ["page.navigate · preview", C.acc2],
                ].map(([t, c], i) => (
                  <span
                    key={t}
                    style={{
                      ...rise(appear(f, pills[i], 12), 8),
                      padding: "8px 20px",
                      borderRadius: 999,
                      border: `1.5px solid ${c}`,
                      color: c,
                      fontFamily: MONO,
                      fontSize: 23,
                    }}
                  >
                    {t}
                  </span>
                ))}
              </div>
            </Card>
          </div>
        </BrowserFrame>
      </div>
    </Backdrop>
  );
};
