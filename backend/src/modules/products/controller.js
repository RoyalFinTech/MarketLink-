'use strict';
const svc = require('./service');
const isAdmin = u => (u.roles||[]).some(r => ['admin','super_admin'].includes(r));
const w = fn => async(req,res,next) => { try { await fn(req,res); } catch(e) { next(e); } };
exports.list           = w(async(req,res) => res.json({ success:true, data: await svc.list({ page:+req.query.page||1, limit:+req.query.limit||20, search:req.query.search, categoryId:req.query.categoryId, vendorId:req.query.vendorId, minPrice:req.query.minPrice, maxPrice:req.query.maxPrice, sort:req.query.sort||'newest' }) }));
exports.listMine       = w(async(req,res) => res.json({ success:true, data: await svc.list({ page:+req.query.page||1, limit:+req.query.limit||20, sort:req.query.sort||'newest', vendorId:req.user.id, includeAllStatuses:true }) }));
exports.suggestCategory = w(async(req,res) => res.json({success:true,data:await require('./categorySuggestion').suggestCategory({name:req.body.name,description:req.body.description})}));
exports.getById        = w(async(req,res) => res.json({ success:true, data: await svc.getById(req.params.id) }));
exports.create         = w(async(req,res) => {
  const payload = { ...req.body };
  const requestedVendorId = payload.vendorId;
  delete payload.vendorId;
  // A vendor must never be able to create a listing under another account by
  // supplying vendorId in the request body. Admins may explicitly select one.
  const vendorId = isAdmin(req.user) && requestedVendorId ? requestedVendorId : req.user.id;
  return res.status(201).json({ success:true, data: await svc.create({ ...payload, vendorId }) });
});
exports.update         = w(async(req,res) => res.json({ success:true, data: await svc.update(req.params.id, req.user.id, isAdmin(req.user), req.body) }));
exports.remove         = w(async(req,res) => { await svc.remove(req.params.id,req.user.id,isAdmin(req.user)); res.json({success:true,message:'Archived.'}); });
exports.updateInventory= w(async(req,res) => res.json({ success:true, data: await svc.updateInventory(req.params.id,req.user.id,isAdmin(req.user),req.body) }));
exports.updateStatus   = w(async(req,res) => res.json({ success:true, data: await svc.updateStatus(req.params.id,{id:req.user.id,role:(req.user.roles||[]).includes('super_admin')?'super_admin':'admin'},req.body) }));
