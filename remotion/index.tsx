import React from 'react';
import { Composition, registerRoot } from 'remotion';
import { Showcase } from './Showcase';
const Root = () => <>
  <Composition id="ShowcasePT" component={Showcase} durationInFrames={2700} fps={30} width={1280} height={720} defaultProps={{language:'pt' as const}} />
  <Composition id="ShowcaseEN" component={Showcase} durationInFrames={2700} fps={30} width={1280} height={720} defaultProps={{language:'en' as const}} />
</>;
registerRoot(Root);
