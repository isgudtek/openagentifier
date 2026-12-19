import React from "react";
import { Audio, staticFile, Track } from "remotion";
import { T, TOTAL } from "./theme";
import { Intro } from "./scenes/Intro";
import { TerminalScene } from "./scenes/Terminal";
import { AnalyzeScene } from "./scenes/Analyze";
import { ReviewScene } from "./scenes/Review";
import { GenerateScene } from "./scenes/Generate";
import { DemoScene } from "./scenes/Demo";
import { Outro } from "./scenes/Outro";

/**
 * One Track per scene: a Track is itself a Sequence, so from/durationInFrames
 * go on the Track (plain function components don't self-time — only
 * Interactive.create components do). 1:29 total; timings mirrored in
 * ../voiceover-tts.txt.
 */
export const Video: React.FC = () => {
  return (
    <>
      <Track name="Intro" from={T.intro.from} durationInFrames={T.intro.dur}>
        <Intro />
      </Track>
      <Track name="Terminal" from={T.terminal.from} durationInFrames={T.terminal.dur}>
        <TerminalScene />
      </Track>
      <Track name="Analyze" from={T.analyze.from} durationInFrames={T.analyze.dur}>
        <AnalyzeScene />
      </Track>
      <Track name="Review" from={T.review.from} durationInFrames={T.review.dur}>
        <ReviewScene />
      </Track>
      <Track name="Generate" from={T.generate.from} durationInFrames={T.generate.dur}>
        <GenerateScene />
      </Track>
      <Track name="Demo — usage example" from={T.demo.from} durationInFrames={T.demo.dur}>
        <DemoScene />
      </Track>
      <Track name="Outro" from={T.outro.from} durationInFrames={T.outro.dur}>
        <Outro />
      </Track>
      <Track name="Voiceover" from={0} durationInFrames={TOTAL}>
        <Audio src={staticFile("openagentifier_timed.wav")} />
      </Track>
    </>
  );
};
