import { describe, expect, it } from 'vitest';
import { projectResetState, type LabEngineState } from './useLabEngine';

describe('projectResetState', () => {
  it('复位时丢掉播放过程写入的临时字段，并回到初始 extra', () => {
    const previous = {
      slug: 'rivers',
      views: ['basin', 'hangingRiver'],
      step: 2,
      stepTitle: '地上河',
      full: true,
      closing: false,
      panel: true,
      teachVisible: false,
      view: 'hangingRiver',
      freeCam: true,
      viewSeq: 3,
      resetSeq: 1,
      legend: [['黄河', '#b23a38', 'line']] as LabEngineState['legend'],
      spin: true,
      play: true,
      pop: true,
      boatT: 0.62,
      river: 'huanghe',
      month: 9,
    } as LabEngineState;

    const next = projectResetState(
      previous,
      { river: 'changjiang', month: 1 },
      'basin',
      '长江与黄河',
      2,
    );

    expect(next.step).toBe(0);
    expect(next.stepTitle).toBe('长江与黄河');
    expect(next.view).toBe('basin');
    expect(next.freeCam).toBe(false);
    expect(next.resetSeq).toBe(2);
    expect(next.viewSeq).toBe(3);
    expect(next.full).toBe(true);
    expect(next.spin).toBe(false);
    expect(next.play).toBe(false);
    expect(next.pop).toBe(false);
    expect(next.river).toBe('changjiang');
    expect(next.month).toBe(1);
    expect(next.boatT).toBeUndefined();
    expect(next.legend).toEqual(previous.legend);
  });
});
