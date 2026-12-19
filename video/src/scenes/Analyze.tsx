import React from "react";
import { useCurrentFrame } from "remotion";
import { Backdrop, BrowserFrame, Card, LogLine, SceneProps, StepBar } from "../ui";
import { C, MONO, appear, typed } from "../theme";

const URL_IN = "https://example.com";

const LOG: Array<{ kind: "ok" | "mut" | "plain"; text: string; at: number }> = [
  { kind: "plain", text: `GET ${URL_IN}`, at: 96 },
  { kind: "ok", text: "fetched 577 B · 0 internal links · 0 headings · 96ms", at: 136 },
  { kind: "ok", text: "classified as Website — minimal page, no strong type signals", at: 176 },
  { kind: "ok", text: 'drafted 3 tools (site.describe, page.extract, page.navigate) · 2 agents · network "example_website"', at: 222 },
  { kind: "mut", text: "deterministic draft ready — enable LLM refinement for model-written agents", at: 276 },
  { kind: "mut", text: "endpoint https://example.com/oaw/", at: 322 },
];

export const AnalyzeScene: React.FC<SceneProps> = () => {
  const f = useCurrentFrame();
  const url = typed(URL_IN, f, 24, 20);
  const btnOn = appear(f, 84, 6);
  const logCard = appear(f, 88, 14);

  return (
    <Backdrop glow="right">
      <div
        style={{
          height: "100%",
          display: "flex",
          flexDirection: "column",
          gap: 34,
          padding: "70px 140px 70px",
        }}
      >
        <BrowserFrame url="127.0.0.1:62270" style={{ flex: 1 }}>
          <div
            style={{
              height: "100%",
              display: "flex",
              flexDirection: "column",
              gap: 30,
              padding: "36px 48px",
              background: C.bg,
            }}
          >
            <StepBar current={1} />
            <Card title="Website URL" style={{ padding: "28px 40px" }}>
              <div style={{ display: "flex", gap: 22, alignItems: "center" }}>
                <div
                  style={{
                    flex: 1,
                    background: "#0d1022",
                    border: `1.5px solid ${btnOn > 0.5 ? C.acc2 : C.line2}`,
                    borderRadius: 14,
                    padding: "20px 28px",
                    fontFamily: MONO,
                    fontSize: 33,
                    color: C.text,
                    minHeight: 52,
                  }}
                >
                  {url}
                  {url.length === URL_IN.length ? (
                    <span
                      style={{
                        display: "inline-block",
                        width: 16,
                        height: 36,
                        marginLeft: 4,
                        background: C.acc2,
                        opacity: Math.floor(f / 15) % 2 === 0 ? 1 : 0.2,
                        verticalAlign: "text-bottom",
                      }}
                    />
                  ) : null}
                </div>
                <div
                  style={{
                    padding: "20px 38px",
                    borderRadius: 12,
                    background: `linear-gradient(180deg, #5464f2, #3a48d6)`,
                    border: "1.5px solid #6d7bff",
                    fontSize: 31,
                    fontWeight: 700,
                    color: C.text,
                    boxShadow: `0 ${6 + btnOn * 10}px ${20 + btnOn * 18}px rgba(67,83,232,${0.3 + btnOn * 0.35})`,
                    transform: `scale(${1 + btnOn * 0.03})`,
                  }}
                >
                  Analyze site
                </div>
              </div>
            </Card>
            <Card title="Analysis" style={{ flex: 1, opacity: logCard, padding: "28px 40px" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {LOG.map((l, i) => (
                  <LogLine key={i} o={appear(f, l.at, 12)} kind={l.kind}>
                    {l.text}
                  </LogLine>
                ))}
              </div>
            </Card>
          </div>
        </BrowserFrame>
      </div>
    </Backdrop>
  );
};
