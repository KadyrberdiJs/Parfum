import { Prisma } from '../../../generated/prisma/client';
import { roundMoney, roundUnitPrice, sumMoney } from '../../common/money';
import { InvoiceExpenseDto, InvoiceItemDto } from './dto/invoice.dto';
import { splitExpenses } from './invoice-expense-split';

export function calculateInvoiceLines(
  items: InvoiceItemDto[],
  expenses: InvoiceExpenseDto[],
) {
  const amounts = items.map((item) =>
    roundMoney(new Prisma.Decimal(item.pricePerMl).mul(item.quantityMl)),
  );
  const expensesTotal = sumMoney(expenses.map((expense) => expense.amount));
  const shares = splitExpenses(expensesTotal, amounts);
  const goodsTotal = sumMoney(amounts);

  const lines = items.map((item, index) => ({
    productId: item.productId,
    quantityMl: item.quantityMl,
    pricePerMl: new Prisma.Decimal(item.pricePerMl),
    amount: amounts[index],
    expenseShare: shares[index],
    landedPricePerMl: roundUnitPrice(
      amounts[index].plus(shares[index]).div(item.quantityMl),
    ),
  }));

  return {
    lines,
    expenses: expenses.map((expense) => ({
      name: expense.name,
      amount: new Prisma.Decimal(expense.amount),
    })),
    goodsTotal,
    expensesTotal,
    total: goodsTotal.plus(expensesTotal),
  };
}
