// src/modules/riders/routes.js
'use strict';
const router = require('express').Router();
const { body, param, query } = require('express-validator');
const { validate }            = require('../../middleware/validate');
const { authenticate, optionalAuthenticate, authorize } = require('../../middleware/auth');
const withdrawalPinLimiter = require('../withdrawals/pinLimiter');
const ctrl = require('./controller');

const ADMIN = ['admin', 'super_admin', 'moderator'];

// ── Public ────────────────────────────────────────────────────────────
router.get('/', ctrl.list);
router.get('/admin/applications', authenticate, authorize('admin','super_admin','moderator'),
  [query('page').optional().isInt({min:1}), query('limit').optional().isInt({min:1,max:100}),
   query('kycStatus').optional().isIn(['pending','approved','rejected','suspended'])],
  validate, ctrl.adminApplications
);

// ── Rider self-service ────────────────────────────────────────────────
// NOTE: all literal routes below (/register, /profile, /me/..., /location,
// /availability) MUST be registered before the GET /:id route further down.
// Express matches routes in registration order, and /:id matches any single
// path segment — including "me" — so if it came first, /me/earnings etc.
// would be swallowed by /:id (id="me"), fail UUID validation, and 400.
router.post('/register',
  authenticate,
  [
    body('vehicleType')
      .optional().isIn(['motorbike','tricycle','bicycle','car','van','truck','other'])
      .withMessage('Choose a supported vehicle type.'),
    body('plateNumber')
      .optional().trim().isLength({ max: 30 }),
    body('licenseNumber')
      .optional().trim().isLength({ max: 60 }),
    body('nationalId')
      .optional().trim().isLength({ max: 60 }),
    body('idDocumentUrl').optional({ nullable: true }).isURL({ require_protocol: true }),
    body('licenseDocumentUrl').optional({ nullable: true }).isURL({ require_protocol: true }),
    body('vehiclePhotoUrl').optional({ nullable: true }).isURL({ require_protocol: true }),
    body('emergencyContact')
      .optional().trim().isLength({ max: 20 }),
    body('address')
      .optional().trim().isLength({ max: 500 }),
    body('deliveryZone')
      .optional().trim().isLength({ max: 120 }),
    body('mobileNumber').optional({ nullable: true }).custom(value => (String(value).startsWith('+220') ? /^\+220\d{9}$/.test(String(value)) : /^\+?[1-9]\d{7,14}$/.test(String(value)))).withMessage('Enter a valid Gambian 9-digit mobile number or an international number.'),
    body('whatsappNumber').optional({ nullable: true }).custom(value => (String(value).startsWith('+220') ? /^\+220\d{9}$/.test(String(value)) : /^\+?[1-9]\d{7,14}$/.test(String(value)))).withMessage('Enter a valid Gambian 9-digit WhatsApp number or an international number.'),
    body('socialLinks').optional().isObject(),
    ...['facebook','instagram','tiktok','youtube','whatsapp','website'].map(key => body('socialLinks.' + key).optional({ checkFalsy: true }).isURL({ require_protocol: true })),
    body('profilePhotoUrl').optional({ nullable: true }).isURL(),
    body('latitude').optional({ nullable: true }).isFloat({ min: -90, max: 90 }),
    body('longitude').optional({ nullable: true }).isFloat({ min: -180, max: 180 }),
  ],
  validate, ctrl.register
);

router.put('/profile',
  authenticate, authorize('rider'),
  [
    body('socialLinks').optional().isObject(),
    ...['facebook','instagram','tiktok','youtube','whatsapp','website'].map(key => body('socialLinks.' + key).optional({ checkFalsy: true }).isURL({ require_protocol: true })),
    body('vehicleType').optional().isIn(['motorbike','tricycle','bicycle','car','van','truck','other']),
    body('plateNumber').optional().trim().isLength({ max: 30 }),
    body('licenseNumber').optional({nullable:true}).trim().isLength({max:60}),
    body('nationalId').optional({nullable:true}).trim().isLength({max:60}),
    body('idDocumentUrl').optional({nullable:true}).isURL({require_protocol:true}),
    body('licenseDocumentUrl').optional({nullable:true}).isURL({require_protocol:true}),
    body('vehiclePhotoUrl').optional({nullable:true}).isURL({require_protocol:true}),
    body('emergencyContact').optional().trim().isLength({ max: 20 }),
    body('address').optional().trim().isLength({ max: 500 }),
    body('deliveryZone').optional().trim().isLength({ max: 120 }),
    body('mobileNumber').optional({ nullable: true }).custom(value => (String(value).startsWith('+220') ? /^\+220\d{9}$/.test(String(value)) : /^\+?[1-9]\d{7,14}$/.test(String(value)))).withMessage('Enter a valid Gambian 9-digit contact number or an international number.'),
    body('whatsappNumber').optional({ nullable: true }).custom(value => (String(value).startsWith('+220') ? /^\+220\d{9}$/.test(String(value)) : /^\+?[1-9]\d{7,14}$/.test(String(value)))).withMessage('Enter a valid Gambian 9-digit contact number or an international number.'),
    body('profilePhotoUrl').optional({ nullable: true }).isURL(),
  ],
  validate, ctrl.updateProfile
);

router.get('/me/delivery-pricing',
  authenticate, authorize('rider'), ctrl.getDeliveryPricing
);
router.put('/me/delivery-pricing',
  authenticate, authorize('rider'),
  [
    body('enabled').optional().isBoolean(),
    body('baseFee').isFloat({ min: 0, max: 2000 }),
    body('perKmFee').isFloat({ min: 0, max: 500 }),
    body('minimumFee').isFloat({ gt: 0, max: 5000 }),
    body('routeRates').optional().isArray({ max: 20 }),
  ],
  validate, ctrl.saveDeliveryPricing
);

router.patch('/availability',
  authenticate, authorize('rider'),
  [body('isOnline').isBoolean().withMessage('isOnline must be a boolean.')],
  validate, ctrl.setAvailability
);

router.post('/location',
  authenticate, authorize('rider'),
  [
    body('lat').isFloat({ min: -90,  max: 90  }).withMessage('Invalid latitude.'),
    body('lng').isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude.'),
    body('accuracy').optional({ nullable:true }).isFloat({ min: 0, max: 10000 }).withMessage('Invalid GPS accuracy.'),
    body('deliveryId').optional({ nullable:true, checkFalsy:true }).isUUID().withMessage('Invalid delivery reference.'),
  ],
  validate, ctrl.updateLocation
);

router.get('/me/deliveries',
  authenticate, authorize('rider'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().isIn(['unassigned','assigned','picked_up','in_transit','delivered','failed','cancelled']),
  ],
  validate, ctrl.myDeliveries
);

router.get('/me/earnings',
  authenticate, authorize('rider'),
  [
    query('period').optional().isIn(['7d','30d','90d']),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ],
  validate, ctrl.myEarnings
);

router.get('/me/withdrawals',
  authenticate, authorize('rider'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().isIn(['processing','payout_pending','completed','rejected']),
  ],
  validate, ctrl.myWithdrawals
);
router.post('/me/withdrawals',
  authenticate, authorize('rider'),
  [
    body('amount').isFloat({ gt: 0 }).withMessage('Amount must be greater than zero.'),
    body('payoutMethod').trim().notEmpty().withMessage('Payout method is required.'),
    body('payoutDetails').optional().isObject(),
    body('pin').matches(/^\d{4}$/).withMessage('Enter your 4-digit MarketLink PIN.'),
  ],
  withdrawalPinLimiter, validate, ctrl.requestWithdrawal
);

// GET /riders/:id — public rider profile lookup. Registered after every
// literal self-service route above (see note near top of file).
router.get('/:id',
  optionalAuthenticate,
  [param('id').isUUID().withMessage('Invalid rider ID.')],
  validate, ctrl.getById
);

// ── Admin workflow ────────────────────────────────────────────────────
router.post('/:id/approve',
  authenticate, authorize('admin','super_admin'),
  [
    param('id').isUUID().withMessage('Invalid rider ID.'),
    body('notes').optional().trim().isLength({ max: 1000 }),
  ],
  validate, ctrl.approve
);

router.post('/:id/reject',
  authenticate, authorize('admin','super_admin'),
  [
    param('id').isUUID().withMessage('Invalid rider ID.'),
    body('reason').trim().notEmpty().withMessage('Reason is required.')
      .isLength({ max: 1000 }),
  ],
  validate, ctrl.reject
);

router.post('/:id/request-correction',
  authenticate, authorize(...ADMIN),
  [param('id').isUUID(),body('message').trim().notEmpty().isLength({max:1000}),body('requiredDocuments').optional().isArray({min:1,max:3}),body('requiredDocuments.*').optional().isIn(['id_document_url','license_document_url','vehicle_photo_url'])],
  validate, ctrl.requestCorrection
);

router.post('/:id/suspend',
  authenticate, authorize('admin', 'super_admin'),
  [
    param('id').isUUID().withMessage('Invalid rider ID.'),
    body('reason').trim().notEmpty().withMessage('Reason is required.')
      .isLength({ max: 1000 }),
  ],
  validate, ctrl.suspend
);

router.post('/:id/reinstate',
  authenticate, authorize('admin', 'super_admin'),
  [param('id').isUUID().withMessage('Invalid rider ID.')],
  validate, ctrl.reinstate
);

router.get('/:id/deliveries',
  authenticate, authorize(...ADMIN),
  [
    param('id').isUUID().withMessage('Invalid rider ID.'),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().isIn(['unassigned','assigned','picked_up','in_transit','delivered','failed','cancelled']),
  ],
  validate, ctrl.riderDeliveries
);

router.get('/:id/earnings',
  authenticate, authorize(...ADMIN),
  [
    param('id').isUUID().withMessage('Invalid rider ID.'),
    query('period').optional().isIn(['7d','30d','90d']),
  ],
  validate, ctrl.riderEarnings
);

module.exports = router;
