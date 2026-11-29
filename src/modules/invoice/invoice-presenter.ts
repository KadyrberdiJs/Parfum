import { toMoneyString } from '../../common/money';
import { LoadedInvoice } from './invoice.types';

export function presentInvoice(invoice: LoadedInvoice) {
  return {
    id: invoice.id,
    shopId: invoice.shopId,
    code: invoice.code,
    status: invoice.status,
    supplier: invoice.supplier,
    note: invoice.note,
    goodsTotal: toMoneyString(invoice.goodsTotal),
    expensesTotal: toMoneyString(invoice.expensesTotal),
    total: toMoneyString(invoice.total),
    createdById: invoice.createdById,
    postedAt: invoice.postedAt,
    cancelledAt: invoice.cancelledAt,
    createdAt: invoice.createdAt,
    items: invoice.items.map((item) => ({
      id: item.id,
      product: item.product,
      quantityMl: item.quantityMl,
      pricePerMl: item.pricePerMl.toFixed(4),
      amount: toMoneyString(item.amount),
      expenseShare: toMoneyString(item.expenseShare),
      landedPricePerMl: item.landedPricePerMl.toFixed(4),
    })),
    expenses: invoice.expenses.map((expense) => ({
      id: expense.id,
      name: expense.name,
      amount: toMoneyString(expense.amount),
    })),
  };
}
