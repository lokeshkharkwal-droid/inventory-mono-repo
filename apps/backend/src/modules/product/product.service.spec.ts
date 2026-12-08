import { Prisma } from '@prisma/client';
import { ProductService } from './product.service';
import type { PrismaService } from '../../prisma/prisma.service';
import type { CategoryService } from '../category/category.service';
import type { SubCategoryService } from '../sub-category/sub-category.service';
import type { UnitService } from '../unit/unit.service';
import type { BrandService } from '../brand/brand.service';
import type { ManufacturerService } from '../manufacturer/manufacturer.service';
import type { SupplierService } from '../supplier/supplier.service';
import type { TaxRateService } from '../tax-rate/tax-rate.service';
import type { TenantRegistryService } from '../alerts/tenant-registry.service';

const D = (v: number) => new Prisma.Decimal(v);

/** A product row shaped like the `findAll` select (only the fields it reads). */
function product(id: string, warehouseQty?: number) {
  return {
    id,
    code: id,
    name: id,
    taxRate: null,
    warehouseStocks:
      warehouseQty == null ? [] : [{ quantity: D(warehouseQty) }],
  };
}

/**
 * Fake PrismaService exposing just what `findAll` touches: a `$transaction`
 * that runs the callback against a tx with `inventoryProduct.findMany`/`count`,
 * and a top-level `inventoryWarehouseProduct.groupBy` for the org-wide sum.
 */
function makePrisma(opts: {
  products: ReturnType<typeof product>[];
  groupBy?: { productId: string; _sum: { quantity: Prisma.Decimal | null } }[];
}) {
  const tx = {
    inventoryProduct: {
      findMany: jest.fn().mockResolvedValue(opts.products),
      count: jest.fn().mockResolvedValue(opts.products.length),
    },
  };
  const groupBy = jest.fn().mockResolvedValue(opts.groupBy ?? []);
  const prisma = {
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    inventoryWarehouseProduct: { groupBy },
  };
  return { prisma, groupBy };
}

function makeService(prisma: unknown) {
  return new ProductService(
    prisma as PrismaService,
    {} as unknown as CategoryService,
    {} as unknown as SubCategoryService,
    {} as unknown as UnitService,
    {} as unknown as BrandService,
    {} as unknown as ManufacturerService,
    {} as unknown as SupplierService,
    {} as unknown as TaxRateService,
    {} as unknown as TenantRegistryService,
  );
}

describe('ProductService.findAll (quantity scoping)', () => {
  it('reads the active branch on-hand quantity (no cross-branch sum)', async () => {
    const { prisma, groupBy } = makePrisma({
      products: [product('p1', 5)],
    });
    const service = makeService(prisma);

    const res = await service.findAll('t1', 'b1', {});
    const row = res.data[0] as { quantity: Prisma.Decimal };

    expect(row.quantity.toNumber()).toBe(5);
    // A specific branch must never trigger the organization-wide sum.
    expect(groupBy).not.toHaveBeenCalled();
  });

  it('sums quantity across all branches when there is no active branch (Organization-wide)', async () => {
    const { prisma, groupBy } = makePrisma({
      // Active-branch warehouse read matches nothing (null branch), so quantity
      // must come entirely from the cross-branch sum below.
      products: [product('p1'), product('p2')],
      groupBy: [{ productId: 'p1', _sum: { quantity: D(30) } }],
    });
    const service = makeService(prisma);

    const res = await service.findAll('t1', null, {});
    const [p1, p2] = res.data as { id: string; quantity: Prisma.Decimal }[];

    // p1: 30 summed across branches; p2: no stock anywhere ⇒ 0.
    expect(p1!.quantity.toNumber()).toBe(30);
    expect(p2!.quantity.toNumber()).toBe(0);
    // The sum is scoped to the tenant and the current page's products.
    expect(groupBy).toHaveBeenCalledTimes(1);
    expect(groupBy).toHaveBeenCalledWith({
      by: ['productId'],
      where: {
        tenantId: 't1',
        deletedAt: null,
        productId: { in: ['p1', 'p2'] },
      },
      _sum: { quantity: true },
    });
  });
});
