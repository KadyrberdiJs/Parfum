import { Prisma, StockCostSource } from '../../../generated/prisma/client';
import { applyAtAverageCost, applyCost, CostState } from './stock-cost.rules';

export type CostLine = {
  productId: number;
  quantityMl: number;
  sourceItemId?: number;
  // Leave out to move the millilitres at the shelf's current average cost.
  value?: Prisma.Decimal;
};

type CostSource = { source: StockCostSource; sourceId: number };

async function loadCostStates(
  transaction: Prisma.TransactionClient,
  productIds: number[],
) {
  const rows = await transaction.stockCost.findMany({
    where: { productId: { in: productIds } },
  });
  const states = new Map<number, CostState>(
    productIds.map((productId) => [
      productId,
      { quantityMl: 0, value: new Prisma.Decimal(0) },
    ]),
  );
  for (const row of rows) {
    states.set(row.productId, { quantityMl: row.quantityMl, value: row.value });
  }
  return states;
}

async function saveCostStates(
  transaction: Prisma.TransactionClient,
  states: Map<number, CostState>,
) {
  for (const [productId, state] of states) {
    await transaction.stockCost.upsert({
      where: { productId },
      create: { productId, ...state },
      update: state,
    });
  }
}

function applyLine(state: CostState, line: CostLine) {
  if (line.value === undefined)
    return applyAtAverageCost(state, line.quantityMl);
  return applyCost(state, line.quantityMl, line.value);
}

// Lines of the same product see each other's effect, so two lines of one invoice stack correctly.
export async function postCostMoves(
  transaction: Prisma.TransactionClient,
  { source, sourceId }: CostSource,
  lines: CostLine[],
) {
  if (lines.length === 0) return [];
  const states = await loadCostStates(transaction, [
    ...new Set(lines.map((line) => line.productId)),
  ]);
  const moves = lines.map((line) => {
    const step = applyLine(states.get(line.productId)!, line);
    states.set(line.productId, step.state);
    return {
      productId: line.productId,
      source,
      sourceId,
      sourceItemId: line.sourceItemId ?? null,
      quantityMl: line.quantityMl,
      value: step.value,
    };
  });
  await transaction.stockCostMove.createMany({ data: moves });
  await saveCostStates(transaction, states);
  return moves;
}

// Takes back exactly what was posted (not today's average) and keeps both rows for the history.
export async function voidCostMoves(
  transaction: Prisma.TransactionClient,
  { source, sourceId }: CostSource,
) {
  const posted = await transaction.stockCostMove.findMany({
    where: { source, sourceId, isVoid: false },
    orderBy: { id: 'asc' },
  });
  if (posted.length === 0) return 0;
  const states = await loadCostStates(transaction, [
    ...new Set(posted.map((move) => move.productId)),
  ]);
  const reversals = posted.map((move) => {
    const step = applyCost(
      states.get(move.productId)!,
      -move.quantityMl,
      move.value.neg(),
    );
    states.set(move.productId, step.state);
    return {
      productId: move.productId,
      source,
      sourceId,
      sourceItemId: move.sourceItemId,
      quantityMl: -move.quantityMl,
      value: step.value,
      isVoid: true,
    };
  });
  await transaction.stockCostMove.updateMany({
    where: { id: { in: posted.map((move) => move.id) } },
    data: { isVoid: true },
  });
  await transaction.stockCostMove.createMany({ data: reversals });
  await saveCostStates(transaction, states);
  return posted.length;
}
