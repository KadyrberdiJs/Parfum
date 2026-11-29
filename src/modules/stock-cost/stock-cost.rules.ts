import { Prisma } from '../../../generated/prisma/client';
import { roundMoney } from '../../common/money';

export type CostState = { quantityMl: number; value: Prisma.Decimal };

export type CostStep = { state: CostState; value: Prisma.Decimal };

const ZERO = new Prisma.Decimal(0);

export function averageCostPerMl(state: CostState) {
  if (state.quantityMl <= 0) return ZERO;
  return state.value.div(state.quantityMl);
}

// An empty shelf is worth nothing, and a shelf is never worth less than nothing:
// cancelling an expensive invoice after cheaper stock was sold could otherwise go negative.
export function applyCost(
  state: CostState,
  quantityMl: number,
  value: Prisma.Decimal,
): CostStep {
  const nextQuantity = state.quantityMl + quantityMl;
  const nextValue =
    nextQuantity <= 0
      ? ZERO
      : Prisma.Decimal.max(0, roundMoney(state.value.plus(value)));
  return {
    state: { quantityMl: nextQuantity, value: nextValue },
    value: nextValue.minus(state.value),
  };
}

export function applyAtAverageCost(state: CostState, quantityMl: number) {
  const value = roundMoney(averageCostPerMl(state).mul(Math.abs(quantityMl)));
  return applyCost(state, quantityMl, quantityMl < 0 ? value.neg() : value);
}
