jest.mock('../../config/db', () => ({ query: jest.fn(), withTransaction: jest.fn() }));
const { query, withTransaction } = require('../../config/db');
const { create, listForTarget, moderate } = require('./service');

describe('verified customer reviews', () => {
  const customerId = '11111111-1111-4111-8111-111111111111';
  const orderId = '22222222-2222-4222-8222-222222222222';
  const productId = '33333333-3333-4333-8333-333333333333';
  let clientQuery;

  beforeEach(() => {
    jest.clearAllMocks();
    clientQuery = jest.fn();
    withTransaction.mockImplementation(fn => fn({ query: clientQuery }));
  });

  test('creates a product review only for a product in the customer delivered order and refreshes the aggregate', async () => {
    const review = { id: 'review-1', order_id: orderId, product_id: productId, customer_id: customerId, rating: 5, status: 'published' };
    clientQuery
      .mockResolvedValueOnce({ rows: [{ id: orderId, customer_id: customerId, vendor_id: 'vendor-1', status: 'delivered', rider_id: 'rider-1', delivery_status: 'delivered' }] })
      .mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [review] })
      .mockResolvedValueOnce({ rows: [{ id: productId }] })
      .mockResolvedValueOnce({ rows: [{ rating_count: 1, rating_avg: '5.00' }] })
      .mockResolvedValueOnce({ rows: [] });

    const result = await create({ customerId, orderId, targetType: 'product', targetId: productId, rating: 5, comment: 'Fresh and good' });

    expect(result).toMatchObject({ id: 'review-1', rating_avg: 5, rating_count: 1 });
    expect(clientQuery.mock.calls[0][0]).toContain('FOR UPDATE OF o');
    expect(clientQuery.mock.calls[1][0]).toContain('FROM order_items');
    expect(clientQuery.mock.calls[2][0]).toContain("status<>'removed'");
    expect(clientQuery.mock.calls[3][0]).toContain("VALUES ($1,$2,$3,$4,$5,'published')");
    expect(clientQuery.mock.calls[4][0]).toContain('FROM products WHERE id=$1 FOR UPDATE');
    expect(clientQuery.mock.calls[6][0]).toContain('UPDATE products SET rating_avg=$1, rating_count=$2');
  });

  test('rejects a review when the order is not delivered', async () => {
    clientQuery.mockResolvedValueOnce({ rows: [{ id: orderId, customer_id: customerId, vendor_id: 'vendor-1', status: 'preparing', delivery_status: 'assigned' }] });
    await expect(create({ customerId, orderId, targetType: 'vendor', targetId: 'vendor-1', rating: 4 }))
      .rejects.toMatchObject({ statusCode: 409, code: 'ORDER_NOT_DELIVERED' });
    expect(clientQuery).toHaveBeenCalledTimes(1);
  });

  test('prevents a customer from reviewing another customer order', async () => {
    clientQuery.mockResolvedValueOnce({ rows: [{ id: orderId, customer_id: 'other-customer', vendor_id: 'vendor-1', status: 'delivered', delivery_status: 'delivered' }] });
    await expect(create({ customerId, orderId, targetType: 'vendor', targetId: 'vendor-1', rating: 4 }))
      .rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    expect(clientQuery).toHaveBeenCalledTimes(1);
  });

  test('returns the existing review idempotently when the same order target is submitted again', async () => {
    clientQuery
      .mockResolvedValueOnce({ rows: [{ id: orderId, customer_id: customerId, vendor_id: 'vendor-1', status: 'delivered', rider_id: 'rider-1', delivery_status: 'delivered' }] })
      .mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
      .mockResolvedValueOnce({ rows: [{ id: 'existing-review', rating: 5, status: 'published' }] });
    const result = await create({ customerId, orderId, targetType: 'product', targetId: productId, rating: 5 });
    expect(result).toMatchObject({ id: 'existing-review', already_submitted: true });
    expect(clientQuery).toHaveBeenCalledTimes(3);
  });

  test('lists only published product reviews and clamps pagination', async () => {
    query.mockResolvedValueOnce({ rows: [{ id: 'review-1', rating: 4 }] }).mockResolvedValueOnce({ rows: [{ total: 1 }] });
    const result = await listForTarget('product', productId, { page: -3, limit: 500 });
    expect(result).toMatchObject({ total: 1, page: 1, limit: 50, pages: 1 });
    expect(query.mock.calls[0][0]).toContain("r.status='published'");
    expect(query.mock.calls[0][1]).toEqual([productId, 50, 0]);
  });

  test('recalculates aggregates after Admin removes a review', async () => {
    clientQuery
      .mockResolvedValueOnce({ rows: [{ id: 'review-1', product_id: productId, vendor_id: null, rider_id: null }] })
      .mockResolvedValueOnce({ rows: [{ id: 'review-1', status: 'removed' }] })
      .mockResolvedValueOnce({ rows: [{ id: productId }] })
      .mockResolvedValueOnce({ rows: [{ rating_count: 0, rating_avg: '0' }] })
      .mockResolvedValueOnce({ rows: [] });
    const result = await moderate('review-1', 'removed');
    expect(result).toMatchObject({ status: 'removed', rating_avg: 0, rating_count: 0 });
    expect(clientQuery.mock.calls[3][0]).toContain("status='published'");
    expect(clientQuery.mock.calls[4][0]).toContain('UPDATE products SET rating_avg=$1, rating_count=$2');
  });
});
