import React from 'react';
import {Composition, registerRoot} from 'remotion';
import {Showcase} from './Showcase';
import {duration, fps} from './edit.js';

const Root = () => <>
  {(['pt', 'en'] as const).map(language => (
    <Composition key={language} id={'Showcase' + language.toUpperCase()} component={Showcase}
      durationInFrames={duration * fps} fps={fps} width={1920} height={1080}
      defaultProps={{language}} />
  ))}
</>;
registerRoot(Root);
