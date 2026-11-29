'use strict';

var assert = require('node:assert/strict');
var test = require('node:test');
var invoice = require('../lib/invoice');
var config = require('../config');
var pricing = require('../lib/pricing');
var reports = require('../lib/reports');
var tax = require('../lib/tax');

function orderFromPricing(items, coupon) {
  var totals = pricing.computeTotals(items, coupon || '');
  return {
    id: 41,
    date: '2026-11-29',
    customer: 'Test Customer',
    coupon: coupon || '',
    items: items,
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
}

test('invoice uses the billed HSN slab when gstRate is absent', function () {
  // This matches the line item fields routes/orders.js stores on a new order.
  var items = [{
    id: 7,
    sku: 'RICE-01',
    name: 'Rice',
    hsn: '1006',
    price: 100,
    qty: 2
  }];
  var order = orderFromPricing(items, '');
  var invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.equal(Object.prototype.hasOwnProperty.call(items[0], 'gstRate'), false);
  assert.equal(tax.getRateForItem(items[0]), 0.05);

  assert.equal(order.subtotal, 200);
  assert.equal(order.tax, 10);
  assert.equal(order.total, 210);
  assert.equal(invoiceFigures.rows[0].gstPercent, 5);
  assert.equal(invoiceFigures.tax, order.tax);
  assert.equal(invoiceFigures.cgst, 5);
  assert.equal(invoiceFigures.sgst, 5);
  assert.equal(invoiceFigures.total, order.total);
});

test('invoice applies the capped coupon to taxable value before calculating GST', function () {
  var items = [{
    id: 8,
    sku: 'TEA-01',
    name: 'Packaged Tea',
    hsn: '0902',
    price: 100,
    qty: 20
  }];
  var order = orderFromPricing(items, 'SAVE10');
  var invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.equal(order.subtotal, 2000);
  assert.equal(order.discount, 150);
  assert.equal(order.tax, 333);
  assert.equal(order.total, 2183);

  assert.equal(invoiceFigures.discount, 150);
  assert.equal(invoiceFigures.tax, order.tax);
  assert.equal(invoiceFigures.cgst, 166.5);
  assert.equal(invoiceFigures.sgst, 166.5);
  assert.equal(invoiceFigures.total, order.total);
});

test('GST reconciliation matches an order and its invoice figures', function () {
  var items = [{
    id: 7,
    sku: 'RICE-01',
    name: 'Rice',
    hsn: '1006',
    price: 100,
    qty: 2
  }];
  var order = orderFromPricing(items, '');
  var result = reports.getGstReconciliation({ orders: [order] });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.deepEqual(result.rows[0], {
    orderId: 41,
    date: '2026-11-29',
    customer: 'Test Customer',
    coupon: '',
    ledgerSubtotal: 200,
    ledgerDiscount: 0,
    ledgerTax: 10,
    ledgerTotal: 210,
    invoiceDiscount: 0,
    invoiceTax: 10,
    invoiceTotal: 210,
    delta: 0,
    matched: true
  });
});
