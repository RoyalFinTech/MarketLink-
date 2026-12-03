'use strict';
const svc = require('./service');
const wrap = fn => async (req, res, next) => { try { await fn(req, res); } catch (error) { next(error); } };

exports.create = wrap(async (req, res) => res.status(201).json({ success: true, data: await svc.create({
  customerId: req.user.id, orderId: req.body.orderId, targetType: req.body.targetType,
  targetId: req.body.targetId, rating: req.body.rating, comment: req.body.comment
}) }));
exports.listProduct = wrap(async (req, res) => res.json({ success: true, data: await svc.listForTarget('product', req.params.id, req.query) }));
exports.listVendor = wrap(async (req, res) => res.json({ success: true, data: await svc.listForTarget('vendor', req.params.id, req.query) }));
exports.listRider = wrap(async (req, res) => res.json({ success: true, data: await svc.listForTarget('rider', req.params.id, req.query) }));
exports.mine = wrap(async (req, res) => res.json({ success: true, data: await svc.listMine(req.user.id, req.query) }));
exports.adminList = wrap(async (req, res) => res.json({ success: true, data: await svc.listAdmin(req.query) }));
exports.moderate = wrap(async (req, res) => res.json({ success: true, data: await svc.moderate(req.params.id, req.body.status) }));
