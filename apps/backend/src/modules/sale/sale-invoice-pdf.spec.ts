import { Prisma } from '@prisma/client';
import { SaleService } from './sale.service';
import type { PrismaService } from '../../prisma/prisma.service';
import type { CustomerService } from '../customer/customer.service';
import type { ProductService } from '../product/product.service';
import type { ProductStockService } from '../product/product-stock.service';
import type { ProductBatchService } from '../product/product-batch.service';
import type { NumberingService } from '../settings/numbering.service';
import type { SettingsService } from '../settings/settings.service';
import type { KalnosticsBranchClient } from '../../integration/clients/kalnostics-branch.client';
import type { KalnosticsUsersClient } from '../../integration/clients/kalnostics-users.client';
import type {
  KalnosticsPrintTemplateClient,
  PdfRenderContext,
} from '../../integration/clients/kalnostics-print-template.client';

/**
 * `SaleService.renderInvoicePdf` — the `inventory_invoice` render context.
 * Guards the rule of the legacy-tag port: every tag that existed before keeps
 * its exact value (the formulas below are copied from the pre-port code); the
 * legacy tags are only ADDED.
 */

const D = (v: number | string) => new Prisma.Decimal(v);

/** Legacy EZHT sale 7454 (two GST rates, order discount, round-off). */
const SALE = {
  id: 's1',
  tenantId: 't1',
  branchId: 'b1',
  customerId: 'c1',
  reference: 'S-2025-0029',
  date: new Date('2025-02-06T09:51:00Z'),
  subtotal: D('1084.1400'),
  orderTax: D(0),
  orderDiscount: D('154.35'),
  productDiscount: D(0),
  totalTax: D('175.86'),
  shipping: D(0),
  roundoff: D('-0.15'),
  grandTotal: D('1105.50'),
  paid: D('1105.50'),
  paymentStatus: 'PAID',
  note: null,
  gstNumber: 'GST-1',
  referralName: 'Dr Test',
  createdBy: null,
  customer: {
    id: 'c1',
    name: 'Walk-in Customer',
    phone: null,
    email: null,
    address: null,
    gstNo: null,
  },
  payments: [],
  items: [
    {
      productId: 'p1',
      productName: 'Inclusive Product',
      productCode: 'IP-0025',
      hsnCode: '3004_18',
      quantity: D(30),
      price: D(30),
      netUnitPrice: D('25.4237'),
      discount: D(0),
      taxRate: D(18),
      taxAmount: D('137.289'),
      cgst: D('68.6445'),
      sgst: D('68.6445'),
      igst: D(0),
      subtotal: D(900),
      packSize: D(15),
      serialNo: '4545',
      expiryDate: new Date('2030-05-31T00:00:00Z'),
    },
    {
      productId: 'p1',
      productName: 'Bill Check 2',
      productCode: null,
      hsnCode: null,
      quantity: D(10),
      price: D(36),
      netUnitPrice: D('32.1429'),
      discount: D(0),
      taxRate: D(12),
      taxAmount: D('38.571'),
      cgst: D('19.2855'),
      sgst: D('19.2855'),
      igst: D(0),
      subtotal: D(360),
      packSize: null,
      serialNo: null,
      expiryDate: null,
    },
  ],
};

function setup(customerRecord: unknown) {
  const renderByType = jest.fn().mockResolvedValue(Buffer.from('%PDF'));
  const customerFindFirst = jest.fn().mockResolvedValue(customerRecord);
  const prisma = {
    inventorySale: { findFirst: jest.fn().mockResolvedValue(SALE) },
    inventoryProduct: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: 'p1', unit: { name: 'Strip' } }]),
    },
    inventoryCustomer: {
      findFirst: customerFindFirst,
    },
  } as unknown as PrismaService;
  const service = new SaleService(
    prisma,
    {} as unknown as CustomerService,
    {} as unknown as ProductService,
    {} as unknown as ProductStockService,
    {} as unknown as ProductBatchService,
    {} as unknown as NumberingService,
    {
      get: jest.fn().mockResolvedValue({
        businessName: 'Biz',
        businessAddress: 'Addr',
        businessPhone: '123',
        businessEmail: 'b@x',
      }),
    } as unknown as SettingsService,
    {
      findById: jest.fn().mockResolvedValue({ id: 'b1', name: 'Test1' }),
    } as unknown as KalnosticsBranchClient,
    {
      getOptions: jest.fn().mockResolvedValue({ data: [], total: 0 }),
    } as unknown as KalnosticsUsersClient,
    { renderByType } as unknown as KalnosticsPrintTemplateClient,
  );
  const calls = renderByType.mock.calls as unknown as Array<
    [string, PdfRenderContext]
  >;
  const context = () => calls[0]![1];
  return { service, customerFindFirst, renderByType, context };
}

/** The pre-port `renderInvoicePdf` formulas, verbatim. */
function headExpectations() {
  const sale = { ...SALE, warehouse: { name: 'Test1' } };
  const money = (v: Prisma.Decimal | number | string) => D(v).toFixed(2);
  const settings = {
    businessName: 'Biz',
    businessAddress: 'Addr',
    businessPhone: '123',
    businessEmail: 'b@x',
  };
  return {
    variables: {
      invoice_number: sale.reference,
      invoice_date: sale.date.toISOString().slice(0, 10),
      customer_name: sale.customer?.name ?? '',
      customer_phone: sale.customer?.phone ?? '',
      customer_email: sale.customer?.email ?? '',
      customer_address: sale.customer?.address ?? '',
      customer_gst: sale.customer?.gstNo ?? '',
      business_name: settings.businessName ?? sale.warehouse?.name ?? '',
      business_address: settings.businessAddress ?? '',
      business_phone: settings.businessPhone ?? '',
      business_email: settings.businessEmail ?? '',
      business_gst: sale.gstNumber ?? '',
      subtotal: money(sale.subtotal),
      order_discount: money(sale.orderDiscount),
      total_tax: money(sale.totalTax),
      shipping: money(sale.shipping),
      roundoff: money(sale.roundoff),
      grand_total: money(sale.grandTotal),
      paid: money(sale.paid),
      balance: money(D(sale.grandTotal.toString()).sub(sale.paid)),
      payment_status: sale.paymentStatus,
      note: sale.note ?? '',
    },
    items: sale.items.map((it) => ({
      product_name: it.productName,
      product_code: it.productCode ?? '',
      hsn_code: it.hsnCode ?? '',
      quantity: D(it.quantity.toString()).toFixed(2),
      unit: 'Strip',
      unit_price: money(it.price),
      discount: money(it.discount),
      tax_rate: D(it.taxRate.toString()).toFixed(2),
      tax_amount: money(it.taxAmount),
      subtotal: money(it.subtotal),
      serial_no: it.serialNo ?? '',
      expiry: it.expiryDate ? it.expiryDate.toISOString().slice(0, 10) : '',
    })),
  };
}

describe('SaleService.renderInvoicePdf — inventory_invoice context', () => {
  it('keeps every pre-existing tag value unchanged', async () => {
    const { service, context } = setup(null);
    await service.renderInvoicePdf('s1', 't1');
    const head = headExpectations();
    const ctx = context();
    expect(ctx.variables).toEqual(expect.objectContaining(head.variables));
    head.items.forEach((row, i) =>
      expect(ctx.sections!.items![i]).toEqual(expect.objectContaining(row)),
    );
  });

  it('adds the legacy invoice tags (legacy sale 7454 values)', async () => {
    const { service, context, renderByType } = setup(null);
    await service.renderInvoicePdf('s1', 't1');
    expect(renderByType).toHaveBeenCalledWith(
      'inventory_invoice',
      expect.anything(),
    );
    const { variables, sections } = context();
    expect(variables).toEqual(
      expect.objectContaining({
        client_age: '',
        client_gender: '--',
        referral_name: 'Dr Test',
        warehouse_name: 'Test1',
        product_discount: '0.00',
        quantity_total: '40',
        grand_total_amount: '1260.00',
        text_total_amount:
          'One Thousand One Hundred and Five and Fifty Paise Only',
        tax_statement:
          'GST: 762.71*9%+9% =68.64SGST+68.64CGST GST: 321.43*6%+6% =19.29SGST+19.29CGST',
      }),
    );
    expect(sections!.items![0]).toEqual(
      expect.objectContaining({
        no: '1',
        pack_size: '15.00',
        item_cgst: '68.64',
        item_sgst: '68.64',
      }),
    );
    expect(sections!.items![1]).toEqual(
      expect.objectContaining({
        no: '2',
        pack_size: '0.00',
        item_cgst: '19.29',
        item_sgst: '19.29',
      }),
    );
    expect(sections!.tax_items).toEqual([
      { tax_gst_name: '9% CGST', tax_gst_tax: '68.64' },
      { tax_gst_name: '9% SGST', tax_gst_tax: '68.64' },
      { tax_gst_name: '6% CGST', tax_gst_tax: '19.29' },
      { tax_gst_name: '6% SGST', tax_gst_tax: '19.29' },
    ]);
  });

  it('reads age/gender from the customer record', async () => {
    const { service, context, customerFindFirst } = setup({
      dob: null,
      age: '36',
      gender: 'Female',
    });
    await service.renderInvoicePdf('s1', 't1');
    expect(customerFindFirst).toHaveBeenCalledWith({
      where: { id: 'c1', tenantId: 't1' },
      select: { dob: true, age: true, gender: true },
    });
    expect(context().variables).toEqual(
      expect.objectContaining({ client_age: '36 Year', client_gender: 'F' }),
    );
  });

  it('only adds keys: the legacy tags never overwrite an existing one', async () => {
    const { service, context } = setup(null);
    await service.renderInvoicePdf('s1', 't1');
    const head = headExpectations();
    const added = Object.keys(context().variables!).filter(
      (k) => !(k in head.variables),
    );
    expect(added.sort()).toEqual(
      [
        'client_age',
        'client_gender',
        'grand_total_amount',
        'product_discount',
        'quantity_total',
        'referral_name',
        'tax_statement',
        'text_total_amount',
        'warehouse_name',
      ].sort(),
    );
  });
});
