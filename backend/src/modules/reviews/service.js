'use strict';
const { query, withTransaction } = require('../../config/db');
const { AppError } = require('../../middleware/errorHandler');

const TARGETS = {
  product: { column: 'product_id', table: 'products', key: 'id' },
  vendor: { column: 'vendor_id', table: 'vendors', key: 'user_id' },
  rider: { column: 'rider_id', table: 'riders', key: 'user_id' },
};

function targetFor(type) {
  const target = TARGETS[String(type || '').toLowerCase()];
  if (!target) throw new AppError('Choose a valid review target.', 400, 'INVALID_REVIEW_TARGET');
  return target;
}

async function refreshAggregate(client, type, targetId) {
  const target = targetFor(type);
  const locked = await client.query(`SELECT ${target.key} FROM ${target.table} WHERE ${target.key}=$1 FOR UPDATE`, [targetId]);
  if (!locked.rows.length) throw new AppError('Review target not found.', 404, 'REVIEW_TARGET_NOT_FOUND');
  const { rows } = await client.query(
    `SELECT COUNT(*)::int AS rating_count, COALESCE(ROUND(AVG(rating)::numeric,2),0) AS rating_avg
       FROM reviews WHERE ${target.column}=$1 AND status='published'`,
    [targetId]
  );
  const aggregate = rows[0] || { rating_count: 0, rating_avg: 0 };
  await client.query(
    `UPDATE ${target.table} SET rating_avg=$1, rating_count=$2 WHERE ${target.key}=$3`,
    [Number(aggregate.rating_avg || 0), Number(aggregate.rating_count || 0), targetId]
  );
  return aggregate;
}

async function create({ customerId, orderId, targetType, targetId, rating, comment }) {
  const target = targetFor(targetType);
  const score = Number(rating);
  if (!Number.isInteger(score) || score < 1 || score > 5) {
    throw new AppError('Rating must be between 1 and 5.', 400, 'INVALID_RATING');
  }
  const text = String(comment || '').trim();
  if (text.length > 1000) throw new AppError('Review comment must be 1,000 characters or fewer.', 400, 'REVIEW_TOO_LONG');

  return withTransaction(async client => {
    // Locking the order serializes review creation for that order and prevents
    // duplicate submissions even before a dedicated unique index is added.
    const { rows: orders } = await client.query(
      `SELECT o.id,o.customer_id,o.vendor_id,o.status,d.rider_id,d.status AS delivery_status
         FROM orders o LEFT JOIN deliveries d ON d.order_id=o.id
        WHERE o.id=$1 FOR UPDATE OF o`,
      [orderId]
    );
    if (!orders.length) throw new AppError('Completed order not found.', 404, 'ORDER_NOT_FOUND');
    const order = orders[0];
    if (String(order.customer_id) !== String(customerId)) {
      throw new AppError('You can only review your own order.', 403, 'FORBIDDEN');
    }
    if (order.status !== 'delivered' || order.delivery_status !== 'delivered') {
      throw new AppError('You can review an order after delivery is confirmed.', 409, 'ORDER_NOT_DELIVERED');
    }

    if (targetType === 'product') {
      const item = await client.query(
        'SELECT 1 FROM order_items WHERE order_id=$1 AND product_id=$2 LIMIT 1',
        [orderId, targetId]
      );
      if (!item.rows.length) throw new AppError('This product was not part of the order.', 403, 'PRODUCT_NOT_IN_ORDER');
    } else if (targetType === 'vendor') {
      if (String(order.vendor_id) !== String(targetId)) {
        throw new AppError('This vendor did not fulfil the order.', 403, 'VENDOR_NOT_IN_ORDER');
      }
    } else if (targetType === 'rider') {
      if (!order.rider_id || String(order.rider_id) !== String(targetId)) {
        throw new AppError('This rider was not assigned to the order.', 403, 'RIDER_NOT_ON_ORDER');
      }
    }

    const duplicate = await client.query(
      `SELECT id,order_id,${target.column},customer_id,rating,comment,status,created_at
         FROM reviews WHERE order_id=$1 AND customer_id=$2 AND ${target.column}=$3 AND status<>'removed' LIMIT 1`,
      [orderId, customerId, targetId]
    );
    if (duplicate.rows.length) {
      return { ...duplicate.rows[0], already_submitted: true };
    }

    const inserted = await client.query(
      `INSERT INTO reviews (order_id,${target.column},customer_id,rating,comment,status)
       VALUES ($1,$2,$3,$4,$5,'published') RETURNING id,order_id,${target.column},customer_id,rating,comment,status,created_at`,
      [orderId, targetId, customerId, score, text || null]
    );
    const aggregate = await refreshAggregate(client, targetType, targetId);
    return { ...inserted.rows[0], rating_avg: Number(aggregate.rating_avg || 0), rating_count: Number(aggregate.rating_count || 0) };
  });
}

async function listForTarget(type, targetId, { page = 1, limit = 10 } = {}) {
  const target = targetFor(type);
  const page_ = Math.max(parseInt(page, 10) || 1, 1);
  const limit_ = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 50);
  const offset = (page_ - 1) * limit_;
  const [items, count] = await Promise.all([
    query(
      `SELECT r.id,r.rating,r.comment,r.created_at,
              COALESCE(NULLIF(c.display_name,''),'MarketLink customer') AS reviewer_name
         FROM reviews r LEFT JOIN customers c ON c.user_id=r.customer_id
        WHERE r.${target.column}=$1 AND r.status='published'
        ORDER BY r.created_at DESC LIMIT $2 OFFSET $3`,
      [targetId, limit_, offset]
    ),
    query(`SELECT COUNT(*)::int AS total FROM reviews WHERE ${target.column}=$1 AND status='published'`, [targetId]),
  ]);
  const total = Number(count.rows[0] && count.rows[0].total || 0);
  return { items: items.rows, total, page: page_, limit: limit_, pages: Math.ceil(total / limit_) };
}

async function listMine(customerId, { page = 1, limit = 20 } = {}) {
  const page_ = Math.max(parseInt(page, 10) || 1, 1);
  const limit_ = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 50);
  const offset = (page_ - 1) * limit_;
  const { rows } = await query(
    `SELECT r.id,r.order_id,r.product_id,r.vendor_id,r.rider_id,r.rating,r.comment,r.status,r.created_at,
            COALESCE(p.name,v.business_name,u.full_name) AS target_name
       FROM reviews r
       LEFT JOIN products p ON p.id=r.product_id
       LEFT JOIN vendors v ON v.user_id=r.vendor_id
       LEFT JOIN riders rd ON rd.user_id=r.rider_id
       LEFT JOIN users u ON u.id=rd.user_id
      WHERE r.customer_id=$1 ORDER BY r.created_at DESC LIMIT $2 OFFSET $3`,
    [customerId, limit_, offset]
  );
  return rows;
}

async function listAdmin({ page = 1, limit = 50, status } = {}) {
  const page_ = Math.max(parseInt(page, 10) || 1, 1);
  const limit_ = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 100);
  const offset = (page_ - 1) * limit_;
  const params = [];
  const where = [];
  if (status && ['published', 'flagged', 'removed'].includes(status)) {
    params.push(status); where.push(`r.status=$${params.length}`);
  }
  params.push(limit_, offset);
  const { rows } = await query(
    `SELECT r.id,r.order_id,r.product_id,r.vendor_id,r.rider_id,r.customer_id,r.rating,r.comment,r.status,r.created_at,
            COALESCE(p.name,v.business_name,ru.full_name) AS target_name,
            COALESCE(c.display_name,cu.full_name,'MarketLink customer') AS customer_name
       FROM reviews r
       LEFT JOIN products p ON p.id=r.product_id
       LEFT JOIN vendors v ON v.user_id=r.vendor_id
       LEFT JOIN riders rd ON rd.user_id=r.rider_id
       LEFT JOIN users ru ON ru.id=rd.user_id
       LEFT JOIN customers c ON c.user_id=r.customer_id
       LEFT JOIN users cu ON cu.id=r.customer_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY r.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return rows;
}

async function moderate(reviewId, status) {
  if (!['published', 'flagged', 'removed'].includes(status)) {
    throw new AppError('Choose a valid review status.', 400, 'INVALID_REVIEW_STATUS');
  }
  return withTransaction(async client => {
    const { rows } = await client.query('SELECT * FROM reviews WHERE id=$1 FOR UPDATE', [reviewId]);
    if (!rows.length) throw new AppError('Review not found.', 404, 'REVIEW_NOT_FOUND');
    const current = rows[0];
    const targetType = current.product_id ? 'product' : current.vendor_id ? 'vendor' : 'rider';
    const targetId = current.product_id || current.vendor_id || current.rider_id;
    const updated = await client.query(
      'UPDATE reviews SET status=$1 WHERE id=$2 RETURNING id,order_id,product_id,vendor_id,rider_id,customer_id,rating,comment,status,created_at',
      [status, reviewId]
    );
    const aggregate = await refreshAggregate(client, targetType, targetId);
    return { ...updated.rows[0], rating_avg: Number(aggregate.rating_avg || 0), rating_count: Number(aggregate.rating_count || 0) };
  });
}

module.exports = { create, listForTarget, listMine, listAdmin, moderate };
