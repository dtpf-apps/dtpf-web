import { MotionGlobalConfig } from 'framer-motion';

/**
 * Framer Motion runs opacity and transforms through the Web Animations API and constructs
 * `KeyframeEffect` without checking that it exists. An engine without it (the headless browsers
 * agents read the site with) throws on every reveal, and what the reveal was bringing in stays at
 * its hidden start. There the animations are skipped, so each element is at its final state at once.
 */
export function skipAnimationsWithoutWebAnimations(
  scope: { KeyframeEffect?: unknown } = globalThis
): boolean {
  if (typeof scope.KeyframeEffect !== 'undefined') return false;
  MotionGlobalConfig.skipAnimations = true;
  return true;
}
