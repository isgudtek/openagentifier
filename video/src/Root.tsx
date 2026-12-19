import React from "react";
import { Composition } from "remotion";
import { TOTAL } from "./theme";
import { Video } from "./Video";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="OpenagentifierDemo"
        component={Video}
        durationInFrames={TOTAL}
        fps={30}
        width={1920}
        height={1080}
      />
    </>
  );
};
