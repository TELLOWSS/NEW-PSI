import { describe, expect, it } from 'vitest';
import { findTrailBack, positionBelongsToPage, pushTrail } from '../config/psiNavigationTrail';

describe('PSI feature return trail', () => {
  it('preserves repeated visits and returns one step at a time', () => {
    const visits = ['ocr', 'education', 'ocr', 'governance'];
    const trail = visits.reduce((previous, page) => pushTrail(previous, page), [] as string[]);
    const back = findTrailBack<string>(trail, () => true);
    expect(back).toEqual({ target: 'governance', remaining: ['ocr', 'education', 'ocr'] });
    expect(findTrailBack<string>(back.remaining, () => true).target).toBe('ocr');
    expect(trail).toEqual(visits);
  });
  it('does not return to unavailable modes or stale record entries', () => {
    expect(findTrailBack<string>(['home', 'training', 'deleted'], item => item === 'home')).toEqual({ target: 'home', remaining: [] });
    expect(findTrailBack<string>(['training'], () => false)).toEqual({ target: undefined, remaining: [] });
  });
  it('bounds the in-memory trail', () => {
    const trail = [...Array(80).keys()].reduce((history, next) => pushTrail(history, next), [] as number[]);
    expect(trail).toEqual([...Array(24).keys()].map(i => 56+i));
  });
  it('rejects passing a hub snapshot to a different product page', () => {
    expect(positionBelongsToPage('education-return', { hub: 'education', tab: 'return' })).toBe(true);
    expect(positionBelongsToPage('safety-compliance-hub', { hub: 'education', tab: 'return' })).toBe(false);
    expect(positionBelongsToPage('admin-training', { hub: 'education', tab: 'qr' })).toBe(false);
  });
});
