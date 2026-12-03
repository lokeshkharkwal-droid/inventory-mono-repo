import {
  amountInWords,
  grandTotalAmount,
  gstSummary,
  legacyAge,
  legacyCustomerTags,
  legacyGender,
  legacyLineTags,
  packSize,
  quantityTotal,
} from './legacy-doc-tags.util';

/** Expected values are what the live legacy EZHT pharmacy invoice printed. */
const NOW = new Date('2026-12-01T06:30:00Z'); // 12:00 IST

describe('legacyAge ({client_age})', () => {
  const dob = (s: string) => new Date(`${s}T00:00:00Z`);

  it('prints whole years past 5 years without months (legacy sales 8559/7426/7147)', () => {
    expect(legacyAge(dob('2010-03-01'), null, NOW)).toBe('16 Year');
    expect(legacyAge(dob('1975-01-10'), null, NOW)).toBe('51 Year');
    expect(legacyAge(dob('2001-06-01'), null, NOW)).toBe('25 Year');
  });

  it('adds months up to 5 years, and days under a month', () => {
    expect(legacyAge(dob('2023-09-26'), null, NOW)).toBe('3 Year 2 Month');
    expect(legacyAge(dob('2021-12-01'), null, NOW)).toBe('5 Year');
    expect(legacyAge(dob('2021-10-01'), null, NOW)).toBe('5 Year 2 Month');
    expect(legacyAge(dob('2020-10-01'), null, NOW)).toBe('6 Year');
    expect(legacyAge(dob('2026-09-15'), null, NOW)).toBe('2 Month');
    expect(legacyAge(dob('2026-11-21'), null, NOW)).toBe('10 Day');
    expect(legacyAge(dob('2026-12-01'), null, NOW)).toBe('0 Day');
  });

  it('uses the business day (IST) as "today"', () => {
    // 2026-11-30 20:00 UTC is already 1 Dec in IST → exactly 1 year old.
    expect(
      legacyAge(dob('2025-12-01'), null, new Date('2026-11-30T20:00:00Z')),
    ).toBe('1 Year');
  });

  it('falls back to the stored age, else prints nothing', () => {
    expect(legacyAge(null, '36', NOW)).toBe('36 Year');
    expect(legacyAge(null, '4 Year 2 Month', NOW)).toBe('4 Year 2 Month');
    expect(legacyAge(null, null, NOW)).toBe('');
    expect(legacyAge(null, '  ', NOW)).toBe('');
    expect(legacyAge(dob('2030-01-01'), null, NOW)).toBe('');
  });
});

describe('legacyGender ({client_gender})', () => {
  it('first letter, "-" for Other, "--" when blank', () => {
    expect(legacyGender('Male')).toBe('M');
    expect(legacyGender('female')).toBe('F');
    expect(legacyGender('Other')).toBe('-');
    expect(legacyGender('')).toBe('--');
    expect(legacyGender(null)).toBe('--');
  });
});

describe('legacyCustomerTags', () => {
  it('walk-in (no customer): no age, "--" gender — as the legacy walk-in', () => {
    expect(legacyCustomerTags(null, NOW)).toEqual({
      client_age: '',
      client_gender: '--',
    });
  });

  it('customer record', () => {
    expect(
      legacyCustomerTags(
        { dob: new Date('2010-03-01T00:00:00Z'), age: null, gender: 'Male' },
        NOW,
      ),
    ).toEqual({ client_age: '16 Year', client_gender: 'M' });
  });
});

describe('amountInWords ({text_total_amount})', () => {
  it.each([
    ['1105.50', 'One Thousand One Hundred and Five and Fifty Paise Only'],
    ['188.50', 'One Hundred and Eighty Eight and Fifty Paise Only'],
    ['790', 'Seven Hundred and Ninety Only'],
    ['204.5', 'Two Hundred and Four and Fifty Paise Only'],
    ['75', 'Seventy Five Only'],
    ['0', 'Zero Only'],
    ['1000', 'One Thousand Only'],
    ['1005', 'One Thousand Five Only'],
    ['0.05', 'Zero and Five Paise Only'],
    ['12500000.75', 'One Crore Twenty Five Lakh and Seventy Five Paise Only'],
    ['-5.5', 'Minus Five and Fifty Paise Only'],
  ])('%s → %s', (amount, words) => {
    expect(amountInWords(amount)).toBe(words);
  });
});

describe('quantityTotal / grandTotalAmount / packSize', () => {
  it('Σ quantities as a plain number', () => {
    expect(quantityTotal([{ quantity: '30.0000' }, { quantity: '10' }])).toBe(
      '40',
    );
    expect(quantityTotal([{ quantity: '1.5' }])).toBe('1.5');
    expect(quantityTotal([])).toBe('0');
  });

  it('taxable + product tax (legacy total + product_tax), order tax excluded', () => {
    // legacy 7454: 1,084.14 + 175.86 → 1,260.00
    expect(
      grandTotalAmount({
        subtotal: '1084.14',
        totalTax: '175.86',
        orderTax: 0,
      }),
    ).toBe('1260.00');
    expect(
      grandTotalAmount({ subtotal: '200', totalTax: '46', orderTax: '10' }),
    ).toBe('236.00');
  });

  it('pack size: 2 decimals, null → 0.00', () => {
    expect(packSize('15')).toBe('15.00');
    expect(packSize(null)).toBe('0.00');
  });
});

/** Legacy fixture lines (sales 7454 / 7438). */
const IP = {
  quantity: '30',
  netUnitPrice: '25.4237',
  taxRate: '18',
  taxAmount: '137.289',
  cgst: '68.6445',
  sgst: '68.6445',
  igst: '0',
};
const BC2_10 = {
  quantity: '10',
  netUnitPrice: '32.1429',
  taxRate: '12',
  taxAmount: '38.571',
  cgst: '19.2855',
  sgst: '19.2855',
  igst: '0',
};
const BC1 = {
  quantity: '1',
  netUnitPrice: '25',
  taxRate: '18',
  taxAmount: '4.5',
  cgst: '2.25',
  sgst: '2.25',
  igst: '0',
};
const BC2_5 = {
  quantity: '5',
  netUnitPrice: '32.1429',
  taxRate: '12',
  taxAmount: '19.2855',
  cgst: '9.64275',
  sgst: '9.64275',
  igst: '0',
};
const UNTAXED = {
  quantity: '1',
  netUnitPrice: '200',
  taxRate: '0',
  taxAmount: '0',
  cgst: '0',
  sgst: '0',
  igst: '0',
};

describe('gstSummary ({tax_statement} + tax_items)', () => {
  it('legacy sale 7454 (two rates)', () => {
    expect(gstSummary([IP, BC2_10])).toEqual({
      tax_statement:
        'GST: 762.71*9%+9% =68.64SGST+68.64CGST GST: 321.43*6%+6% =19.29SGST+19.29CGST',
      tax_items: [
        { tax_gst_name: '9% CGST', tax_gst_tax: '68.64' },
        { tax_gst_name: '9% SGST', tax_gst_tax: '68.64' },
        { tax_gst_name: '6% CGST', tax_gst_tax: '19.29' },
        { tax_gst_name: '6% SGST', tax_gst_tax: '19.29' },
      ],
    });
  });

  it('legacy sales 7438 / 7476: first-seen order, integer taxable printed bare', () => {
    expect(gstSummary([BC1, BC2_5]).tax_statement).toBe(
      'GST: 25*9%+9% =2.25SGST+2.25CGST GST: 160.71*6%+6% =9.64SGST+9.64CGST',
    );
    expect(
      gstSummary([BC2_5, BC1]).tax_items.map((r) => r.tax_gst_name),
    ).toEqual(['6% CGST', '6% SGST', '9% CGST', '9% SGST']);
  });

  it('sums lines of the same rate into one bucket', () => {
    const { tax_statement, tax_items } = gstSummary([BC2_10, BC2_5]);
    expect(tax_statement).toBe('GST: 482.14*6%+6% =28.93SGST+28.93CGST');
    expect(tax_items).toEqual([
      { tax_gst_name: '6% CGST', tax_gst_tax: '28.93' },
      { tax_gst_name: '6% SGST', tax_gst_tax: '28.93' },
    ]);
  });

  it('IGST: one full-rate bucket, not part of the statement', () => {
    expect(
      gstSummary([
        {
          ...UNTAXED,
          quantity: '2',
          netUnitPrice: '100',
          taxRate: '18',
          taxAmount: '36',
          igst: '36',
        },
      ]),
    ).toEqual({
      tax_statement: '',
      tax_items: [{ tax_gst_name: '18% IGST', tax_gst_tax: '36.00' }],
    });
  });

  it('half rates keep their decimal (5% → 2.5%)', () => {
    expect(
      gstSummary([
        {
          ...UNTAXED,
          quantity: '1',
          netUnitPrice: '100',
          taxRate: '5',
          taxAmount: '5',
          cgst: '2.5',
          sgst: '2.5',
        },
      ]).tax_statement,
    ).toBe('GST: 100*2.5%+2.5% =2.5SGST+2.5CGST');
  });

  it('no tax → empty statement and no rows', () => {
    expect(gstSummary([UNTAXED])).toEqual({ tax_statement: '', tax_items: [] });
    expect(gstSummary([])).toEqual({ tax_statement: '', tax_items: [] });
  });
});

describe('legacyLineTags ({pack_size}, {item_cgst}, {item_sgst})', () => {
  it('taxed line', () => {
    expect(legacyLineTags({ ...IP, packSize: '15' })).toEqual({
      pack_size: '15.00',
      item_cgst: '68.64',
      item_sgst: '68.64',
    });
  });

  it('untaxed or IGST line → blank CGST/SGST; no pack size → 0.00', () => {
    expect(legacyLineTags({ ...UNTAXED, packSize: null })).toEqual({
      pack_size: '0.00',
      item_cgst: '',
      item_sgst: '',
    });
    expect(
      legacyLineTags({ packSize: '1', taxAmount: '36', cgst: '0', sgst: '0' }),
    ).toEqual({ pack_size: '1.00', item_cgst: '', item_sgst: '' });
  });
});
