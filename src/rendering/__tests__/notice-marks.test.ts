import { describe, expect, it } from 'vitest';
import { CATCH_FX } from '../../utils/constants';
import { ringSteps } from '../EntityRenderer';
import { noticeOf } from '../noticeMarks';

describe('The signs over and under an animal', () => {
  it('amber while it looks up, red once it runs, and nothing on one that settles', () => {
    expect(noticeOf({ active: true, aiState: 'wander', wary: true }, false)).toBe('wary');
    expect(noticeOf({ active: true, aiState: 'flee', wary: false }, false)).toBe('flee');
    expect(noticeOf({ active: true, aiState: 'wander', wary: true }, true)).toBe('none');
    expect(noticeOf({ active: true, aiState: 'wander', wary: false }, false)).toBe('none');
    expect(noticeOf({ active: false, aiState: 'flee', wary: false }, false)).toBe('none');
  });

  it('the ring fills in step with the settling, and never vanishes', () => {
    expect(ringSteps(0)).toBe(1);
    expect(ringSteps(0.5)).toBe(CATCH_FX.ringSegments / 2);
    expect(ringSteps(1)).toBe(CATCH_FX.ringSegments);
  });
});
