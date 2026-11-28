'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const pricing = require('../lib/pricing');
const invoice = require('../lib/invoice');

// Keep the order and calculations in memory; these tests never access data/db.json.
function order(items, coupon) {
  const billed = pricing.computeTotals(items, coupon || '');
  return {
    id: 9001,
    date: '28/11/2026',
    customer: 'Characterization Customer',
    paymentMode: 'cash',
    status: 'completed',
    items,
    coupon: coupon || '',
    subtotal: billed.subtotal,
    discount: billed.discount,
    tax: billed.tax,
    total: billed.total
  };
}

function assertInvoiceMatchesBilled(placedOrder) {
  const billed = pricing.computeTotals(placedOrder.items, placedOrder.coupon);
  const printed = invoice.computeInvoiceFigures(placedOrder);

  assert.deepEqual({
    subtotal: printed.subtotal,
    discount: printed.discount,
    tax: printed.tax,
    cgst: printed.cgst,
    sgst: printed.sgst,
    total: printed.total,
    lines: printed.rows.map(function (row) {
      return { gstPercent: row.gstPercent, lineTax: row.lineTax };
    })
  }, {
    subtotal: billed.subtotal,
    discount: billed.discount,
    tax: billed.tax,
    cgst: billed.cgst,
    sgst: billed.sgst,
    total: billed.total,
    lines: billed.lines.map(function (line) {
      return { gstPercent: line.gstPercent, lineTax: line.tax };
    })
  });

  const html = invoice.render(placedOrder);
  assert.match(html, new RegExp('<td>CGST</td><td class="r">₹' + billed.cgst.toFixed(2) + '</td>'));
  assert.match(html, new RegExp('<td>SGST</td><td class="r">₹' + billed.sgst.toFixed(2) + '</td>'));
  assert.match(html, new RegExp('Invoice Total</td><td class="r">₹' + billed.total.toFixed(2)));
  assert.doesNotMatch(html, /differs from Order Ledger recorded total/);
}

test('invoice matches billed HSN GST and split breakdown for an HSN-only order', function () {
  const placedOrder = order([
    { id: 1, sku: 'RICE-1', name: 'Rice', hsn: '1006', price: 640, qty: 1 }
  ]);

  assert.equal(placedOrder.tax, 32);
  assert.equal(placedOrder.total, 672);
  assertInvoiceMatchesBilled(placedOrder);
});

test('invoice matches billed GST, coupon discount, and total for a discounted order', function () {
  const placedOrder = order([
    { id: 2, sku: 'RICE-2', name: 'Bulk rice', hsn: '1006', price: 1000, qty: 1 }
  ], 'SAVE10');

  assert.equal(placedOrder.discount, 100);
  assert.equal(placedOrder.tax, 45);
  assert.equal(placedOrder.total, 945);
  assertInvoiceMatchesBilled(placedOrder);
});

test('invoice preserves the reconciliation warning when stored billed total differs', function () {
  const placedOrder = order([
    { id: 1, sku: 'RICE-1', name: 'Rice', hsn: '1006', price: 640, qty: 1 }
  ]);
  placedOrder.total += 5;

  const html = invoice.render(placedOrder);
  assert.match(html, /Invoice computed total \(₹672\.00\).*differs from Order Ledger recorded total \(₹677\.00\) by -₹5\.00/);
});

