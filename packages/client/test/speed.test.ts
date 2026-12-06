import { describe, expect, it } from 'vitest';
import { SpeedControl } from '../src/speed';

describe('speed buttons', () => {
  it('highlight the clicked speed immediately, before the server answers', () => {
    const s = new SpeedControl();
    s.click(4, 0);
    expect(s.displayed()).toBe(4);
    // An older state update arriving before the answer does not undo the click.
    s.onSnapshot(1, 50);
    expect(s.displayed()).toBe(4);
  });

  it('settle on the server-confirmed speed', () => {
    const s = new SpeedControl();
    const id = s.click(4, 0);
    expect(s.onReply({ id, ok: true, speed: 4 })).toBeNull();
    expect(s.displayed()).toBe(4);
    s.onSnapshot(4, 100);
    expect(s.displayed()).toBe(4);
  });

  it('revert and report when the server refuses', () => {
    const s = new SpeedControl();
    const id = s.click(8, 0);
    expect(s.onReply({ id, ok: false, speed: 1, error: 'Only the host can change the game speed.' })).toBe('Only the host can change the game speed.');
    expect(s.displayed()).toBe(1);
  });

  it('give up on a request that never got an answer', () => {
    const s = new SpeedControl();
    s.click(8, 0);
    s.onSnapshot(1, 5000);
    expect(s.displayed()).toBe(1);
  });
});
