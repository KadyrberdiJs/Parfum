import { Prisma } from '../../../generated/prisma/client';
import {
  applyAtAverageCost,
  applyCost,
  averageCostPerMl,
  CostState,
} from './stock-cost.rules';

const money = (value: string) => new Prisma.Decimal(value);
const empty: CostState = { quantityMl: 0, value: money('0') };

describe('stock cost rules', () => {
  it('follows the moving weighted average through refills and sales', () => {
    let state = applyCost(empty, 10, money('1000')).state;
    state = applyAtAverageCost(state, -9).state;
    expect(state).toEqual({ quantityMl: 1, value: money('100') });

    state = applyCost(state, 15, money('1950')).state;
    expect(state.value.toFixed(2)).toBe('2050.00');

    const sale = applyAtAverageCost(state, -1);
    expect(sale.value.toFixed(2)).toBe('-128.13');
    expect(sale.state.value.toFixed(2)).toBe('1921.87');
  });

  it('values an emptied shelf at zero', () => {
    const state = applyCost(empty, 3, money('10')).state;
    const sale = applyAtAverageCost(state, -3);
    expect(sale.state).toEqual({ quantityMl: 0, value: money('0') });
    expect(sale.value.toFixed(2)).toBe('-10.00');
  });

  it('never lets the shelf value drop below zero', () => {
    const state = { quantityMl: 15, value: money('825') };
    const step = applyCost(state, -10, money('-1000'));
    expect(step.state.value.toFixed(2)).toBe('0.00');
    expect(step.value.toFixed(2)).toBe('-825.00');
  });

  it('reports a zero average for an empty shelf', () => {
    expect(averageCostPerMl(empty).toFixed(2)).toBe('0.00');
  });
});
