import { Payment } from '../../../generated/prisma/client';
import { toMoneyString } from '../../common/money';

export function presentPayment(payment: Payment) {
  return { ...payment, amount: toMoneyString(payment.amount) };
}
