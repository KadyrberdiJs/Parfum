import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma, ReturnKind } from '../../../generated/prisma/client';
import { ownedByShopWhere, ownedOrderWhere } from '../../common/auth/ownership';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { ReturnedSoFar } from './return-pricing';

export type SourceLine = {
  id: number;
  productId: number;
  productName: string;
  // In return units: bottles for an order line, millilitres for an invoice line.
  quantity: number;
  amount: Prisma.Decimal;
  mlPerUnit: number;
};

export type ReturnSource = {
  kind: ReturnKind;
  shopId: number;
  orderId: number | null;
  invoiceId: number | null;
  supplierId: number | null;
  total: Prisma.Decimal;
  lines: SourceLine[];
};

export async function loadOrderSource(
  transaction: Prisma.TransactionClient,
  orderId: number,
  user: AuthUser,
): Promise<ReturnSource> {
  const order = await transaction.order.findFirst({
    where: { id: orderId, ...ownedOrderWhere(user) },
    include: { items: { orderBy: { id: 'asc' } } },
  });
  if (!order) throw new NotFoundException('Order not found');
  if (order.status !== 'COMPLETED') {
    throw new BadRequestException('Only completed orders can be returned');
  }
  return {
    kind: 'CUSTOMER',
    shopId: order.shopId,
    orderId: order.id,
    invoiceId: null,
    supplierId: null,
    total: order.total,
    lines: order.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productName: item.productName,
      quantity: item.quantity,
      amount: item.lineTotal,
      mlPerUnit: item.ml,
    })),
  };
}

export async function loadInvoiceSource(
  transaction: Prisma.TransactionClient,
  invoiceId: number,
  user: AuthUser,
): Promise<ReturnSource> {
  const invoice = await transaction.invoice.findFirst({
    where: { id: invoiceId, ...ownedByShopWhere(user) },
    include: {
      items: {
        orderBy: { id: 'asc' },
        include: { product: { select: { name: true } } },
      },
    },
  });
  if (!invoice) throw new NotFoundException('Invoice not found');
  if (invoice.status !== 'POSTED') {
    throw new BadRequestException('Only posted invoices can be returned');
  }
  return {
    kind: 'SUPPLIER',
    shopId: invoice.shopId,
    orderId: null,
    invoiceId: invoice.id,
    supplierId: invoice.supplierId,
    total: invoice.total,
    // Delivery and customs costs stay with us; the supplier takes back the goods value.
    lines: invoice.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productName: item.product.name,
      quantity: item.quantityMl,
      amount: item.amount,
      mlPerUnit: 1,
    })),
  };
}

export async function findReturnedByLine(
  transaction: Prisma.TransactionClient,
  source: ReturnSource,
) {
  const lineIds = source.lines.map((line) => line.id);
  const lineWhere: Prisma.ProductReturnItemWhereInput =
    source.kind === 'CUSTOMER'
      ? { orderItemId: { in: lineIds } }
      : { invoiceItemId: { in: lineIds } };
  const items = await transaction.productReturnItem.findMany({
    where: { ...lineWhere, productReturn: { status: 'POSTED' } },
    select: {
      orderItemId: true,
      invoiceItemId: true,
      quantity: true,
      amount: true,
    },
  });
  const returned = new Map<number, ReturnedSoFar>();
  for (const item of items) {
    const lineId = (item.orderItemId ?? item.invoiceItemId)!;
    const soFar = returned.get(lineId) ?? {
      quantity: 0,
      amount: new Prisma.Decimal(0),
    };
    returned.set(lineId, {
      quantity: soFar.quantity + item.quantity,
      amount: soFar.amount.plus(item.amount),
    });
  }
  return returned;
}
