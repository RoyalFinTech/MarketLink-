// src/modules/vendors/service.js
// Vendor registration, KYC approval workflow, store profile, analytics.
'use strict';

const { query, withTransaction } = require('../../config/db');
const { AppError } = require('../../middleware/errorHandler');
const logger = require('../../utils/logger');
const { assertOwnedUploadReference } = require('../uploads/service');
const { normalizePhone } = require('../../utils/phone');
const { screenVendor } = require('../approvals/screening');
function normalizeGambianContact(value, label) {
  if (value == null || String(value).trim() === '') return null;
  try {
    const parsed = normalizePhone(String(value), 'GM');
    if (!parsed.e164.startsWith('+220') || String(parsed.national).length !== 9) throw new Error('Invalid Gambian mobile number');
    return parsed.e164;
  } catch (error) {
    throw new AppError((label || 'Contact number') + ' must be a valid Gambian mobile number with 9 national digits.', 400, 'INVALID_PHONE');
  }
}


function actorLog(actor, action, entityId, before, after) {
  return query(
    `INSERT INTO admin_action_logs
       (actor_id, actor_role, action, entity_type, entity_id, before_data, after_data, ip_address, user_agent)
     VALUES ($1,$2,$3,'vendor',$4,$5,$6,$7,$8)`,
    [actor.id, actor.role, action, String(entityId),
     before ? JSON.stringify(before) : null,
     after  ? JSON.stringify(after)  : null,
     actor.meta?.ip || null, actor.meta?.ua || null]
  ).catch(err => logger.error('Vendor audit log failed', { err: err.message }));
}

// ── REGISTER (called after user account already exists) ──────────────
async function register(userId, data) {
  const { businessName, businessCategory, businessCategoryGroup, businessAddress, phone, email, whatsappNumber,
          description, servicesOffered, workingDays, openingTime, closingTime, nationalId, idDocumentUrl, shopPhotoUrl, logoUrl, latitude, longitude, socialLinks } = data;

  if (!businessName?.trim()) throw new AppError('Business name is required.', 400, 'VALIDATION_ERROR');
  const vendorFiles = [
    [idDocumentUrl, 'vendor-document', 'document', 'Vendor identity document'],
    [shopPhotoUrl, 'vendor-shop-photo', 'image', 'Vendor shop photo'],
    [logoUrl, 'vendor-logo', 'image', 'Vendor logo'],
  ];
  const normalizedBusinessPhone = normalizeGambianContact(phone, 'Business phone');
  const normalizedWhatsapp = normalizeGambianContact(whatsappNumber, 'WhatsApp contact');
  const safeSocialLinks = Object.fromEntries(['facebook','instagram','tiktok','youtube','whatsapp','website']
    .map(key => [key, String(socialLinks?.[key] || '').trim()])
    .filter(([,value]) => value)
    .map(([key,value]) => {
      let url;
      try { url = new URL(value); } catch (error) { throw new AppError('A social profile link is invalid.',400,'VALIDATION_ERROR'); }
      if (url.protocol !== 'https:') throw new AppError('Social profile links must use HTTPS.',400,'VALIDATION_ERROR');
      if (key === 'whatsapp' && !['wa.me','whatsapp.com'].includes(url.hostname.toLowerCase()) && !url.hostname.toLowerCase().endsWith('.whatsapp.com')) {
        throw new AppError('Use an official WhatsApp link such as https://wa.me/220XXXXXXXXX.',400,'VALIDATION_ERROR');
      }
      return [key,url.toString()];
    }));
  let resolvedBusinessCategory = businessCategory ? String(businessCategory).trim() : null;
  let resolvedBusinessCategoryGroup = businessCategoryGroup || null;
  let businessCategoryIsActive = false;
  if (resolvedBusinessCategory) {
    const { rows: categoryRows } = await query(
      `SELECT c.name, parent.name AS parent_name
       FROM categories c LEFT JOIN categories parent ON parent.id=c.parent_id
       WHERE lower(c.name)=lower($1) AND c.is_active=TRUE AND c.deleted_at IS NULL
       ORDER BY c.id ASC LIMIT 1`,
      [resolvedBusinessCategory]
    );
    if (categoryRows.length) {
      businessCategoryIsActive = true;
      resolvedBusinessCategory = categoryRows[0].name;
      resolvedBusinessCategoryGroup = categoryRows[0].parent_name || resolvedBusinessCategoryGroup;
    }
  }

  // Check user exists and doesn't already have a vendor profile
  const { rows: existing } = await query(
    'SELECT user_id FROM vendors WHERE user_id = $1', [userId]);
  if (existing.length) throw new AppError('A vendor profile already exists for this account.', 409, 'VENDOR_EXISTS');

  return withTransaction(async (client) => {
    const checkedVendorUrls = new Set();
    for (const [url, purpose, type, label] of vendorFiles) {
      if (url && !checkedVendorUrls.has(String(url))) {
        checkedVendorUrls.add(String(url));
        await assertOwnedUploadReference(url, userId, purpose, type, label, client);
      }
    }
    await client.query("SELECT pg_advisory_xact_lock_shared(hashtext('marketlink_approval_controls'))");
    const { rows:[approvalSetting] } = await client.query("SELECT value FROM system_settings WHERE key='approval_controls' LIMIT 1");
    const controls = approvalSetting && approvalSetting.value && typeof approvalSetting.value === 'object' ? approvalSetting.value : {};
    const screening = screenVendor({businessName,businessAddress,phone:normalizedBusinessPhone,nationalId,idDocumentUrl,shopPhotoUrl,businessCategory:resolvedBusinessCategory,businessCategoryIsActive});
    if (nationalId) {
      const { rows:[duplicate] } = await client.query('SELECT user_id FROM vendors WHERE national_id=$1 AND user_id<>$2 LIMIT 1',[nationalId,userId]);
      if (duplicate) { screening.checks.push({code:'duplicate_national_id',label:'National ID already used by another vendor',status:'REVIEW'}); screening.outcome='REVIEW'; screening.requiresHumanReview=true; }
    }
    const autoApproved = controls.vendorAutoApprove === true && screening.outcome === 'PASS';
    let { rows: [vendor] } = await client.query(
      `INSERT INTO vendors
         (user_id, business_name, business_category, business_category_group, business_address, phone, email, whatsapp_number,
          description, services_offered, working_days, opening_time, closing_time, national_id, id_document_url, shop_photo_url, logo_url, latitude, longitude, social_links, kyc_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,'pending') RETURNING *`,
      [userId, businessName.trim(), resolvedBusinessCategory, resolvedBusinessCategoryGroup, businessAddress || null,
       normalizedBusinessPhone, email || null, normalizedWhatsapp, description || null, servicesOffered || null,
       Array.isArray(workingDays) ? workingDays : [], openingTime || null, closingTime || null,
       nationalId || null, idDocumentUrl || null, shopPhotoUrl || null, logoUrl || null,
       latitude ?? null, longitude ?? null, JSON.stringify(safeSocialLinks)]
    );

    // Grant vendor role to user
    await client.query(
      `INSERT INTO user_roles (user_id, role_id)
       SELECT $1, id FROM roles WHERE name = 'vendor'
       ON CONFLICT DO NOTHING`,
      [userId]
    );

    // Create wallet if not exists
    await client.query(
      `INSERT INTO wallets (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, [userId]);

    if (autoApproved) {
      const { rows:[approved] } = await client.query(
        "UPDATE vendors SET kyc_status='approved',kyc_reviewed_at=now(),kyc_notes='Automatically approved: required-field and consistency screening passed. Document authenticity still requires independent verification.' WHERE user_id=$1 RETURNING *",
        [userId]
      );
      vendor = approved;
      await client.query(
        `INSERT INTO notifications (user_id,type,title,body,reference_type,reference_id)
         VALUES ($1,'vendor_approved','Application Approved 🎉','Your vendor application passed the automatic screening checks. You can now start listing products.','vendor',$1)`,
        [userId]
      );
      await client.query(
        `INSERT INTO admin_action_logs(actor_id,actor_role,action,entity_type,entity_id,before_data,after_data)
         VALUES(NULL,'system','vendor.auto_approved','vendor',$1,$2,$3)`,
        [String(userId),JSON.stringify({kyc_status:'pending'}),JSON.stringify({kyc_status:'approved',screeningOutcome:screening.outcome,requiresHumanVerification:true})]
      );
    } else {
      await client.query(
        `INSERT INTO notifications (user_id,type,title,body,reference_type,reference_id)
         SELECT DISTINCT ur.user_id,'vendor_application_submitted','New vendor application',$2,'vendor',$1
         FROM user_roles ur JOIN roles r ON r.id=ur.role_id
         WHERE r.name IN ('admin','super_admin','moderator')`,
        [userId, `Vendor application from ${businessName.trim()} is awaiting review (${screening.outcome}).`]
      );
    }
    logger.info('Vendor registered', { userId, businessName, approval:autoApproved?'auto-approved':screening.outcome });
    return vendor;
  });
}

// ── GET VENDOR (public store view) ───────────────────────────────────
async function getById(userId, includePrivate = false) {
  const { rows } = await query(
    `SELECT v.*,
            u.full_name AS owner_name,
            u.phone     AS owner_phone,
            u.email     AS owner_email,
            (SELECT count(*) FROM products p
             WHERE p.vendor_id = v.user_id AND p.status = 'active') AS active_products
     FROM vendors v
     JOIN users u ON u.id = v.user_id
     WHERE v.user_id = $1`,
    [userId]
  );
  if (!rows.length) throw new AppError('Vendor not found.', 404, 'VENDOR_NOT_FOUND');
  const v = rows[0];
  if (!includePrivate) {
    // Never expose application documents, business account phone/email, internal
    // financial totals, or moderation fields through the public store endpoint.
    // Only approved stores have a customer-facing profile.
    if (v.kyc_status !== 'approved') throw new AppError('Vendor not found.', 404, 'VENDOR_NOT_FOUND');
    return {
      user_id: v.user_id,
      business_name: v.business_name,
      business_category: v.business_category,
      business_category_group: v.business_category_group,
      business_address: v.business_address,
      latitude: v.latitude,
      longitude: v.longitude,
      whatsapp_number: v.whatsapp_number,
      social_links: v.social_links || {},
      services_offered: v.services_offered,
      working_days: v.working_days,
      opening_time: v.opening_time,
      closing_time: v.closing_time,
      logo_url: v.logo_url,
      banner_url: v.banner_url,
      description: v.description,
      rating_avg: v.rating_avg,
      rating_count: v.rating_count,
      is_open: v.is_open,
      vacation_mode: v.vacation_mode,
      kyc_status: v.kyc_status,
      owner_name: v.owner_name,
      active_products: v.active_products,
      created_at: v.created_at
    };
  }
  const {rows:[correction]}=await query("SELECT action FROM admin_action_logs WHERE entity_type='vendor' AND entity_id=$1 AND action IN ('vendor.correction_requested','vendor.correction_resubmitted') ORDER BY created_at DESC,id DESC LIMIT 1",[String(userId)]);
  v.kyc_correction_state=correction?.action==='vendor.correction_requested'?'requested':correction?.action==='vendor.correction_resubmitted'?'resubmitted':'none';
  return v;
}

// ── LIST (admin: all vendors; public: approved only) ─────────────────
async function list({ page = 1, limit = 20, search, kycStatus, category, isOpen, actor }) {
  const limit_ = Math.min(parseInt(limit) || 20, 100);
  const offset  = (Math.max(parseInt(page) || 1, 1) - 1) * limit_;
  const isAdmin = actor && ['admin','super_admin','moderator'].includes(actor.role);
  const conditions = [], params = [];
  let pi = 1;

  if (!isAdmin) {
    conditions.push("v.kyc_status = 'approved'");
    conditions.push('v.vacation_mode = FALSE');
  } else if (kycStatus) {
    conditions.push(`v.kyc_status = $${pi++}`);
    params.push(kycStatus);
  }

  if (search) {
    conditions.push(`(v.business_name ILIKE $${pi} OR v.business_category ILIKE $${pi})`);
    params.push(`%${search}%`); pi++;
  }
  if (category) {
    conditions.push(`v.business_category ILIKE $${pi++}`);
    params.push(`%${category}%`);
  }
  if (isOpen !== undefined) {
    conditions.push(`v.is_open = $${pi++}`);
    params.push(isOpen === 'true' || isOpen === true);
  }

  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';

  const [data, count] = await Promise.all([
    query(
      `SELECT v.user_id, v.business_name, v.business_category, v.business_category_group, v.business_address,
              v.latitude, v.longitude, v.whatsapp_number, v.social_links, v.logo_url, v.banner_url, v.description, v.services_offered, v.working_days, v.opening_time, v.closing_time, v.rating_avg, v.rating_count,
              v.is_open, v.vacation_mode, v.kyc_status, v.created_at
              ${isAdmin ? ', v.commission_pct, v.total_sales, v.total_revenue, v.social_links' : ''},
              u.full_name AS owner_name
              ${isAdmin ? `, v.phone AS business_phone, v.email AS business_email,
                v.id_document_url, v.shop_photo_url, v.kyc_notes, v.kyc_reviewed_at,
                (SELECT f.id FROM file_uploads f WHERE f.id::text=substring(v.id_document_url from '/uploads/([0-9a-f-]{36})/') AND f.deleted_at IS NULL ORDER BY f.created_at DESC LIMIT 1) AS id_document_file_id,
                (SELECT f.id FROM file_uploads f WHERE f.id::text=substring(v.shop_photo_url from '/uploads/([0-9a-f-]{36})/') AND f.deleted_at IS NULL ORDER BY f.created_at DESC LIMIT 1) AS shop_photo_file_id,
                COALESCE((SELECT CASE WHEN log.action='vendor.correction_requested' THEN 'requested' WHEN log.action='vendor.correction_resubmitted' THEN 'resubmitted' ELSE 'none' END FROM admin_action_logs log WHERE log.entity_type='vendor' AND log.entity_id=v.user_id::text AND log.action IN ('vendor.correction_requested','vendor.correction_resubmitted') ORDER BY log.created_at DESC,log.id DESC LIMIT 1),'none') AS kyc_correction_state,
                u.phone AS owner_phone, u.email AS owner_email` : ''}
              , (SELECT count(*) FROM products p
               WHERE p.vendor_id = v.user_id AND p.status = 'active') AS active_products
       FROM vendors v
       JOIN users u ON u.id = v.user_id
       ${where}
       ORDER BY v.rating_avg DESC, v.total_sales DESC
       LIMIT $${pi} OFFSET $${pi+1}`,
      [...params, limit_, offset]
    ),
    query(`SELECT count(*) FROM vendors v ${where}`, params),
  ]);

  return {
    items: data.rows,
    total: parseInt(count.rows[0].count),
    page: parseInt(page), limit: limit_,
    totalPages: Math.ceil(parseInt(count.rows[0].count) / limit_),
  };
}

// ── UPDATE STORE PROFILE ─────────────────────────────────────────────
async function updateProfile(userId, data) {
  const kycUpdate=['nationalId','idDocumentUrl','shopPhotoUrl'].some(key=>data[key]!==undefined);
  const allowed = {
    businessName:'business_name',businessCategory:'business_category',nationalId:'national_id',
    idDocumentUrl:'id_document_url',shopPhotoUrl:'shop_photo_url',businessCategoryGroup:'business_category_group',
    whatsappNumber:'whatsapp_number',businessAddress:'business_address',phone:'phone',email:'email',
    description:'description',servicesOffered:'services_offered',workingDays:'working_days',openingTime:'opening_time',
    closingTime:'closing_time',logoUrl:'logo_url',bannerUrl:'banner_url',returnPolicy:'return_policy',
    minOrderValue:'min_order_value',deliveryTimeMin:'delivery_time_min',deliveryTimeMax:'delivery_time_max',
    latitude:'latitude',longitude:'longitude',socialLinks:'social_links',isOpen:'is_open',vacationMode:'vacation_mode'
  };
  const sets=[],params=[];let pi=1;
  for(const [key,column] of Object.entries(allowed)) if(data[key]!==undefined) {
    sets.push(column+' = $'+pi++);
    const value=key==='phone'?normalizeGambianContact(data[key],'Business phone')
      :key==='whatsappNumber'?normalizeGambianContact(data[key],'WhatsApp contact'):data[key];
    params.push(key==='socialLinks'?JSON.stringify(value):value);
  }
  if(!sets.length) throw new AppError('No valid fields to update.',400,'VALIDATION_ERROR');
  return withTransaction(async client=>{
    if (data.logoUrl !== undefined) await assertOwnedUploadReference(data.logoUrl,userId,'vendor-logo','image','Vendor logo',client);
    if (data.bannerUrl !== undefined) await assertOwnedUploadReference(data.bannerUrl,userId,'banner','image','Vendor banner',client);
    if (data.idDocumentUrl !== undefined && data.idDocumentUrl) await assertOwnedUploadReference(data.idDocumentUrl,userId,'vendor-document','document','Vendor identity document',client);
    if (data.shopPhotoUrl !== undefined && data.shopPhotoUrl) await assertOwnedUploadReference(data.shopPhotoUrl,userId,'vendor-shop-photo','image','Vendor shop photo',client);
    const {rows:[application]}=await client.query('SELECT * FROM vendors WHERE user_id=$1 FOR UPDATE',[userId]);
    if(!application) throw new AppError('Vendor application not found.',404,'VENDOR_NOT_FOUND');
    if(kycUpdate && application.kyc_status!=='pending') throw new AppError('KYC documents can only be changed while your application is pending Admin review.',403,'KYC_UPDATE_NOT_ALLOWED');
    const {rows:[correction]}=await client.query(
      "SELECT action,before_data FROM admin_action_logs WHERE entity_type='vendor' AND entity_id=$1 AND action IN ('vendor.correction_requested','vendor.correction_resubmitted') ORDER BY created_at DESC,id DESC LIMIT 1",
      [String(userId)]);
    params.push(userId);
    const {rows:[updated]}=await client.query(
      'UPDATE vendors SET '+sets.join(', ')+' WHERE user_id=$'+pi+' RETURNING *',params);
    if(!updated) throw new AppError('Vendor not found.',404,'VENDOR_NOT_FOUND');
    if(kycUpdate && correction?.action==='vendor.correction_requested') {
      const baseline=typeof correction.before_data==='string'?JSON.parse(correction.before_data||'{}'):(correction.before_data||{});
      const allRequired=['id_document_url','shop_photo_url'];
      const required=Array.isArray(baseline._correction_required_documents)&&baseline._correction_required_documents.length
        ?baseline._correction_required_documents.filter(field=>allRequired.includes(field)):allRequired;
      const complete=required.every(field=>updated[field] && String(updated[field])!==String(baseline[field]||''));
      if(complete) await client.query(
        "INSERT INTO admin_action_logs(actor_id,actor_role,action,entity_type,entity_id,after_data) VALUES($1,'vendor','vendor.correction_resubmitted','vendor',$2,$3)",
        [userId,String(userId),JSON.stringify({kyc_status:updated.kyc_status,documentsUpdated:required})]);
    }
    return updated;
  });
}


// ── KYC APPROVAL WORKFLOW ────────────────────────────────────────────
async function approve(vendorId, actor, notes) {
  // Serialize approval with correction requests and resubmissions. The row
  // lock is held until status change, notification and audit all commit.
  return withTransaction(async client => {
    const { rows:[before] } = await client.query(
      'SELECT * FROM vendors WHERE user_id = $1 FOR UPDATE', [vendorId]
    );
    if (!before) throw new AppError('Vendor not found.',404,'VENDOR_NOT_FOUND');
    if (before.kyc_status === 'approved') {
      throw new AppError('Vendor is already approved.',400,'ALREADY_APPROVED');
    }
    const { rows:[latestKycAction] } = await client.query(
      "SELECT action FROM admin_action_logs WHERE entity_type='vendor' AND entity_id=$1 AND action IN ('vendor.correction_requested','vendor.correction_resubmitted') ORDER BY created_at DESC,id DESC LIMIT 1",
      [String(vendorId)]
    );
    if (latestKycAction?.action === 'vendor.correction_requested') {
      throw new AppError('The applicant must resubmit the requested documents before approval.',409,'KYC_CORRECTION_NOT_RESUBMITTED');
    }
    const { rows:[updated] } = await client.query(
      `UPDATE vendors SET kyc_status='approved',kyc_reviewed_by=$1,
         kyc_reviewed_at=now(),kyc_notes=$2 WHERE user_id=$3 AND kyc_status='pending'
       RETURNING *`,
      [actor.id,notes||null,vendorId]
    );
    if (!updated) throw new AppError('Application status changed. Refresh the review queue before trying again.',409,'KYC_STATUS_CHANGED');
    await client.query(
      `INSERT INTO notifications (user_id,type,title,body,reference_type,reference_id)
       VALUES ($1,'vendor_approved','Application Approved 🎉',$2,'vendor',$1)`,
      [vendorId,'Congratulations! Your vendor application has been approved. You can now start listing products.']
    );
    await client.query(
      `INSERT INTO admin_action_logs
       (actor_id,actor_role,action,entity_type,entity_id,before_data,after_data,ip_address,user_agent)
       VALUES ($1,$2,'vendor.approved','vendor',$3,$4,$5,$6,$7)`,
      [actor.id,actor.role||'admin',String(vendorId),JSON.stringify(before),JSON.stringify(updated),actor.meta?.ip||null,actor.meta?.ua||null]
    );
    logger.info('Vendor approved',{vendorId,actor:actor.id});
    return updated;
  });
}

async function reject(vendorId, actor, reason) {
  if (!reason?.trim()) throw new AppError('Rejection reason is required.', 400, 'VALIDATION_ERROR');
  const { rows } = await query('SELECT * FROM vendors WHERE user_id = $1', [vendorId]);
  if (!rows.length) throw new AppError('Vendor not found.', 404, 'VENDOR_NOT_FOUND');
  const before = rows[0];

  const { rows: [updated] } = await query(
    `UPDATE vendors
     SET kyc_status = 'rejected', kyc_reviewed_by = $1, kyc_reviewed_at = now(), kyc_notes = $2
     WHERE user_id = $3 RETURNING *`,
    [actor.id, reason.trim(), vendorId]
  );

  await query(
    `INSERT INTO notifications (user_id, type, title, body, reference_type, reference_id)
     VALUES ($1,'vendor_rejected','Application Update',
             $2,'vendor',$1)`,
    [vendorId, `Your vendor application was not approved. Reason: ${reason.trim()}`]
  );

  await actorLog(actor, 'vendor.rejected', vendorId, before, updated);
  return updated;
}

async function requestCorrection(vendorId, actor, message, requiredDocuments) {
  const note=String(message||'').trim();
  if(!note) throw new AppError('Please explain what the vendor must correct.',400,'VALIDATION_ERROR');
  return withTransaction(async client=>{
    const {rows:[before]}=await client.query('SELECT * FROM vendors WHERE user_id=$1 FOR UPDATE',[vendorId]);
    if(!before) throw new AppError('Vendor not found.',404,'VENDOR_NOT_FOUND');
    if(before.kyc_status==='approved')throw new AppError('Approved vendor credentials must be reviewed through the suspension and compliance process.',409,'KYC_ALREADY_APPROVED');
    const {rows:[updated]}=await client.query(
      "UPDATE vendors SET kyc_status='pending',kyc_reviewed_by=$1,kyc_reviewed_at=now(),kyc_notes=$2 WHERE user_id=$3 RETURNING *",
      [actor.id,note,vendorId]
    );
    const allowedDocuments=['id_document_url','shop_photo_url'];
    const requested=Array.isArray(requiredDocuments)&&requiredDocuments.length?requiredDocuments:allowedDocuments;
    if(requested.some(field=>!allowedDocuments.includes(field))||new Set(requested).size!==requested.length) throw new AppError('Invalid vendor correction document selection.',400,'VALIDATION_ERROR');
    const correctionBaseline=Object.assign({},before,{_correction_required_documents:requested});
    await client.query(
      "INSERT INTO notifications(user_id,type,title,body,reference_type,reference_id) VALUES($1,'vendor_correction_requested','More information needed for your vendor application',$2,'vendor',$1)",
      [vendorId,note]
    );
    await client.query(
      "INSERT INTO admin_action_logs(actor_id,actor_role,action,entity_type,entity_id,before_data,after_data,ip_address,user_agent) VALUES($1,$2,'vendor.correction_requested','vendor',$3,$4,$5,$6,$7)",
      [actor.id,actor.role,String(vendorId),JSON.stringify(correctionBaseline),JSON.stringify(updated),actor.meta?.ip||null,actor.meta?.ua||null]
    );
    return updated;
  });
}

async function suspend(vendorId, actor, reason) {
  if (!reason?.trim()) throw new AppError('Suspension reason is required.', 400, 'VALIDATION_ERROR');
  const { rows } = await query('SELECT * FROM vendors WHERE user_id = $1', [vendorId]);
  if (!rows.length) throw new AppError('Vendor not found.', 404, 'VENDOR_NOT_FOUND');
  const before = rows[0];

  const { rows: [updated] } = await query(
    `UPDATE vendors
     SET kyc_status = 'suspended', suspension_reason = $1, kyc_reviewed_by = $2, kyc_reviewed_at = now()
     WHERE user_id = $3 RETURNING *`,
    [reason.trim(), actor.id, vendorId]
  );

  await query(
    `UPDATE users SET status = 'suspended' WHERE id = $1`, [vendorId]);

  await actorLog(actor, 'vendor.suspended', vendorId, before, updated);
  return updated;
}

async function reinstate(vendorId, actor) {
  const { rows: [updated] } = await query(
    `UPDATE vendors SET kyc_status = 'approved', suspension_reason = NULL,
                        kyc_reviewed_by = $1, kyc_reviewed_at = now()
     WHERE user_id = $2 RETURNING *`,
    [actor.id, vendorId]
  );
  if (!updated) throw new AppError('Vendor not found.', 404, 'VENDOR_NOT_FOUND');
  await query(`UPDATE users SET status = 'active' WHERE id = $1`, [vendorId]);
  await actorLog(actor, 'vendor.reinstated', vendorId, null, updated);
  return updated;
}

// ── ANALYTICS ────────────────────────────────────────────────────────
async function getAnalytics(vendorId, { period = '30d' } = {}) {
  const days = period === '7d' ? 7 : period === '90d' ? 90 : 30;

  const [summary, daily, topProducts, recentOrders] = await Promise.all([
    // Overall summary
    query(
      `SELECT
         count(*) AS total_orders,
         coalesce(sum(o.total) FILTER (WHERE o.status='delivered' AND o.payment_status='confirmed'),0) AS total_revenue,
         coalesce(avg(o.total) FILTER (WHERE o.status='delivered' AND o.payment_status='confirmed'),0) AS avg_order_value,
         coalesce(sum(o.vendor_payout) FILTER (WHERE o.status='delivered' AND o.payment_status='confirmed'),0) AS vendor_earnings,
         coalesce(sum(o.vendor_payout) FILTER (WHERE o.status='delivered' AND o.payment_status='confirmed'
           AND EXISTS (SELECT 1 FROM commission_records c WHERE c.order_id=o.id AND c.status='pending')),0) AS pending_vendor_settlement,
         coalesce(sum(o.vendor_payout) FILTER (WHERE o.status='delivered' AND o.payment_status='confirmed'
           AND EXISTS (SELECT 1 FROM commission_records c WHERE c.order_id=o.id AND c.status='paid')),0) AS settled_vendor_earnings,
         count(*) FILTER (WHERE o.status='delivered') AS completed_orders,
         count(*) FILTER (WHERE o.status='cancelled') AS cancelled_orders
       FROM orders o
       WHERE o.vendor_id = $1
         AND o.placed_at >= now() - ($2 || ' days')::INTERVAL`,
      [vendorId, days]
    ),
    // Daily revenue for chart
    query(
      `SELECT date_trunc('day', placed_at) AS day,
              count(*)                      AS orders,
              coalesce(sum(total), 0)       AS revenue
       FROM orders
       WHERE vendor_id = $1
         AND status='delivered' AND payment_status='confirmed'
         AND placed_at >= now() - ($2 || ' days')::INTERVAL
       GROUP BY 1 ORDER BY 1`,
      [vendorId, days]
    ),
    // Top products by sales
    query(
      `SELECT oi.product_name_snapshot AS name,
              sum(oi.quantity)         AS units_sold,
              sum(oi.line_total)       AS revenue
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.vendor_id = $1
         AND o.placed_at >= now() - ($2 || ' days')::INTERVAL
         AND o.status = 'delivered' AND o.payment_status = 'confirmed'
       GROUP BY 1
       ORDER BY units_sold DESC LIMIT 5`,
      [vendorId, days]
    ),
    // Recent orders
    query(
      `SELECT o.id, o.order_number, o.status, o.total, o.placed_at,
              u.full_name AS customer_name
       FROM orders o
       JOIN users u ON u.id = o.customer_id
       WHERE o.vendor_id = $1
       ORDER BY o.placed_at DESC LIMIT 10`,
      [vendorId]
    ),
  ]);

  return {
    period,
    summary: summary.rows[0],
    dailyChart: daily.rows,
    topProducts: topProducts.rows,
    recentOrders: recentOrders.rows,
  };
}

module.exports = { register, getById, list, updateProfile, approve, reject, requestCorrection, suspend, reinstate, getAnalytics };
