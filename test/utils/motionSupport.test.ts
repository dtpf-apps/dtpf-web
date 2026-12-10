import { MotionGlobalConfig } from 'framer-motion';
import { skipAnimationsWithoutWebAnimations } from '../../src/utils/motionSupport';

describe('skipAnimationsWithoutWebAnimations', () => {
  afterEach(() => {
    MotionGlobalConfig.skipAnimations = false;
  });

  it('skips animations in an engine that has no KeyframeEffect', () => {
    expect(skipAnimationsWithoutWebAnimations({})).toBe(true);
    expect(MotionGlobalConfig.skipAnimations).toBe(true);
  });

  it('leaves animations on where KeyframeEffect exists', () => {
    expect(skipAnimationsWithoutWebAnimations({ KeyframeEffect: class {} })).toBe(false);
    expect(MotionGlobalConfig.skipAnimations).toBe(false);
  });
});
