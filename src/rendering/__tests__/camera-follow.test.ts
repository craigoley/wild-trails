import { expect, it } from 'vitest';
import { CAMERA, CATCH, TUNING } from '../../utils/constants';
import { followDeadZone } from '../../utils/math';

const { deadZone: maxDeadZone, deadZoneEdgeMargin: margin } = TUNING;
const { attemptRadius: reach } = CATCH;

it('WILDTRAILS-T31 on a phone an animal in reach stays on screen', () => {
  const halfWidth = CAMERA.viewSize * (390 / 844);
  const deadZone = followDeadZone(halfWidth, maxDeadZone, reach, margin);

  expect(halfWidth - deadZone).toBeCloseTo(reach + margin, 10);
});

it('WILDTRAILS-T31 a very narrow screen gets no dead zone at all', () => {
  const halfWidth = CAMERA.viewSize * (240 / 844);

  expect(followDeadZone(halfWidth, maxDeadZone, reach, margin)).toBe(0);
});

it('WILDTRAILS-T31 a wide screen keeps the full dead zone', () => {
  const halfWidth = CAMERA.viewSize * (960 / 600);

  expect(followDeadZone(halfWidth, maxDeadZone, reach, margin)).toBe(maxDeadZone);
});
