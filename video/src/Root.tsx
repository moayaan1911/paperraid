import React from "react";
import { Composition } from "remotion";
import { DemoVideo } from "./DemoVideo";
import { TOTAL_DURATION_FRAMES, FPS } from "./timings";

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="Main"
      component={DemoVideo}
      durationInFrames={TOTAL_DURATION_FRAMES}
      fps={FPS}
      width={1920}
      height={1080}
    />
  );
};
