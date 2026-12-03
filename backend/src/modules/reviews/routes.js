'use strict';
const router = require('express').Router();
const { body, param } = require('express-validator');
const { validate } = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const ctrl = require('./controller');
const STAFF = ['admin', 'super_admin', 'moderator'];

// Public, read-only review summaries and published comments.
router.get('/products/:id', [param('id').isUUID()], validate, ctrl.listProduct);
router.get('/vendors/:id', [param('id').isUUID()], validate, ctrl.listVendor);
router.get('/riders/:id', [param('id').isUUID()], validate, ctrl.listRider);

// A review can only be created by the customer who owns a delivered order.
router.post('/', authenticate, authorize('customer'), [
  body('orderId').isUUID(),
  body('targetType').isIn(['product', 'vendor', 'rider']),
  body('targetId').isUUID(),
  body('rating').isInt({ min: 1, max: 5 }),
  body('comment').optional({ nullable: true }).isString().isLength({ max: 1000 }),
], validate, ctrl.create);
router.get('/mine', authenticate, authorize('customer'), ctrl.mine);

// Moderation is limited to authorised Admin / Super Admin / Moderator roles.
router.get('/admin', authenticate, authorize(...STAFF), ctrl.adminList);
router.patch('/admin/:id/status', authenticate, authorize(...STAFF), [
  param('id').isUUID(),
  body('status').isIn(['published', 'flagged', 'removed']),
], validate, ctrl.moderate);

module.exports = router;
