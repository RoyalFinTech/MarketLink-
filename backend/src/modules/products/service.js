'use strict';
const { query, withTransaction } = require('../../config/db');
const { AppError } = require('../../middleware/errorHandler');
const { screenProduct } = require('../approvals/screening');
const { assertOwnedUploadReference } = require('../uploads/service');
async function list({ page=1, limit=20, search, categoryId, vendorId, minPrice, maxPrice, sort='newest', includeAllStatuses=false }) {
  const safePage=Math.max(1,Number.parseInt(page,10)||1),safeLimit=Math.min(100,Math.max(1,Number.parseInt(limit,10)||20));
  const off=(safePage-1)*safeLimit, conds = includeAllStatuses ? [] : ["p.status='active'", "v.kyc_status='approved'"], params = []; let pi = 1;
  if (includeAllStatuses && !vendorId) throw new AppError('Vendor ownership is required to view unpublished products.',403,'FORBIDDEN');
  if (search)     { conds.push(`to_tsvector('english', p.name||' '||coalesce(p.description,'')) @@ plainto_tsquery('english',$${pi++})`); params.push(search); }
  if (categoryId) {
    conds.push(`p.category_id IN (
      WITH RECURSIVE category_branch AS (
        SELECT id FROM categories WHERE id=$${pi} AND deleted_at IS NULL AND is_active=TRUE
        UNION ALL
        SELECT child.id FROM categories child
        JOIN category_branch parent ON child.parent_id=parent.id
        WHERE child.deleted_at IS NULL AND child.is_active=TRUE
      ) SELECT id FROM category_branch
    )`);
    params.push(categoryId); pi++;
  }
  if (vendorId)   { conds.push(`p.vendor_id=$${pi++}`);   params.push(vendorId); }
  if (minPrice)   { conds.push(`(CASE WHEN p.admin_price_override_enabled THEN p.admin_price_override ELSE p.price END)>=$${pi++}`); params.push(minPrice); }
  if (maxPrice)   { conds.push(`(CASE WHEN p.admin_price_override_enabled THEN p.admin_price_override ELSE p.price END)<=$${pi++}`); params.push(maxPrice); }
  const effectivePrice = '(CASE WHEN p.admin_price_override_enabled THEN p.admin_price_override ELSE p.price END)';
  const priceProjection = includeAllStatuses
    ? `p.price AS price,${effectivePrice} AS effective_customer_price,p.admin_price_override_enabled AS admin_pricing_adjusted`
    : `${effectivePrice} AS price`;
  const orderMap = { newest:'p.created_at DESC', price_asc:effectivePrice+' ASC', price_desc:effectivePrice+' DESC', top_rated:'p.rating_avg DESC' };
  const ob = orderMap[sort]||'p.created_at DESC', wh = conds.length ? 'WHERE '+conds.join(' AND ') : '';
  const [d,c] = await Promise.all([
    query(`SELECT p.id,p.vendor_id,p.name,p.slug,${priceProjection},p.compare_at_price,p.status,p.rating_avg,p.rating_count,p.sold_count,c.name AS category_name,v.business_name AS vendor_name,v.whatsapp_number AS vendor_whatsapp,(SELECT image_url FROM product_images WHERE product_id=p.id AND is_primary=TRUE LIMIT 1) AS primary_image,inv.quantity AS stock FROM products p LEFT JOIN categories c ON c.id=p.category_id LEFT JOIN vendors v ON v.user_id=p.vendor_id LEFT JOIN inventory inv ON inv.product_id=p.id AND inv.variant_id IS NULL ${wh} ORDER BY ${ob} LIMIT $${pi++} OFFSET $${pi++}`, [...params, safeLimit, off]),
    query(`SELECT count(*) FROM products p LEFT JOIN vendors v ON v.user_id=p.vendor_id ${wh}`, params),
  ]);
  return { items: d.rows, total: parseInt(c.rows[0].count), page:safePage, limit:safeLimit, totalPages: Math.ceil(parseInt(c.rows[0].count)/safeLimit) };
}
async function getById(id) {
  const { rows } = await query(`SELECT p.*,p.price AS vendor_listed_price,(CASE WHEN p.admin_price_override_enabled THEN p.admin_price_override ELSE p.price END) AS effective_customer_price,c.name AS category_name,v.business_name AS vendor_name,v.whatsapp_number AS vendor_whatsapp,inv.quantity AS stock FROM products p LEFT JOIN categories c ON c.id=p.category_id LEFT JOIN vendors v ON v.user_id=p.vendor_id LEFT JOIN inventory inv ON inv.product_id=p.id AND inv.variant_id IS NULL WHERE p.id=$1 AND p.status='active' AND v.kyc_status='approved'`, [id]);
  if (!rows.length) throw new AppError('Product not found.',404,'PRODUCT_NOT_FOUND');
  const product=rows[0];
  product.price=Number(product.effective_customer_price);
  // Admin override amounts, audit notes and actor identifiers are private.
  // Public product details return only the final customer price.
  delete product.admin_price_override;
  delete product.admin_price_override_enabled;
  delete product.admin_price_override_by;
  delete product.admin_price_override_at;
  delete product.admin_price_override_note;
  delete product.vendor_listed_price;
  delete product.effective_customer_price;
  return product;
}
async function create({ vendorId, categoryId, suggestedCategoryId, brandId, name, description, price, compareAtPrice, sku, imageUrl }) {
  // Product photos must be uploaded through MarketLink and belong to the
  // authenticated vendor; an arbitrary HTTPS URL is not proof of ownership.
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')+'-'+Date.now().toString(36);
  // Keep the product, inventory row, and primary photo atomic.
  return withTransaction(async (client) => {
    if (imageUrl) await assertOwnedUploadReference(imageUrl, vendorId, 'product-image', 'image', 'Product photo', client);
    await client.query("SELECT pg_advisory_xact_lock_shared(hashtext('marketlink_approval_controls'))");
    const { rows:[approvalSetting] } = await client.query("SELECT value FROM system_settings WHERE key='approval_controls' LIMIT 1");
    const approvalControls = approvalSetting && approvalSetting.value && typeof approvalSetting.value === 'object' ? approvalSetting.value : {};
    const { rows:[category] } = await client.query('SELECT id FROM categories WHERE id=$1 AND is_active=TRUE AND deleted_at IS NULL',[categoryId]);
    const screening = screenProduct({name,categoryId:category && category.id,categorySuggestion:suggestedCategoryId?{categoryId:suggestedCategoryId}:null,price,compareAtPrice,description,imageUrl});
    if (!category) { screening.outcome='FAIL'; screening.requiresHumanReview=true; screening.checks.push({code:'active_category',label:'Category is active and available',status:'FAIL'}); }
    const { rows:[duplicate] } = await client.query("SELECT id FROM products WHERE vendor_id=$1 AND lower(name)=lower($2) AND status<>'archived' LIMIT 1",[vendorId,name]);
    if (duplicate) { screening.outcome='REVIEW'; screening.requiresHumanReview=true; screening.checks.push({code:'possible_duplicate_listing',label:'Possible duplicate listing from this vendor',status:'REVIEW'}); }
    const auto = approvalControls.productAutoApprove === true && screening.outcome === 'PASS';
    const { rows: [p] } = await client.query(`INSERT INTO products (vendor_id,category_id,brand_id,name,slug,description,price,compare_at_price,sku,status,approved_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,CASE WHEN $10='active' THEN now() ELSE NULL END) RETURNING *`,
      [vendorId, categoryId, brandId||null, name, slug, description||null, price, compareAtPrice||null, sku||null, auto?'active':'pending_review']);
    await client.query('INSERT INTO inventory (product_id,quantity) VALUES($1,0)', [p.id]);
    if (imageUrl) {
      await client.query('INSERT INTO product_images (product_id,image_url,sort_order,is_primary) VALUES($1,$2,0,TRUE)', [p.id, imageUrl]);
    }
    if (auto) {
      await client.query(
        `INSERT INTO admin_action_logs(actor_id,actor_role,action,entity_type,entity_id,before_data,after_data)
         VALUES(NULL,'system','product.auto_approved','product',$1,$2,$3)`,
        [String(p.id),JSON.stringify({status:'pending_review'}),JSON.stringify({status:'active',screeningOutcome:screening.outcome})]
      );
    } else {
      await client.query(
        `INSERT INTO notifications(user_id,type,title,body,reference_type,reference_id)
         SELECT DISTINCT ur.user_id,'product_pending_review','Product listing awaiting review','A new product listing requires administrator review.','product',$1
         FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE r.name IN ('admin','super_admin','moderator')`,
        [p.id]
      );
    }
    return p;
  });
}
async function update(id, vendorId, isAdmin, fields) {
  const { rows } = await query('SELECT vendor_id,category_id,price,compare_at_price FROM products WHERE id=$1', [id]);
  if (!rows.length) throw new AppError('Product not found.',404,'PRODUCT_NOT_FOUND');
  if (!isAdmin && rows[0].vendor_id !== vendorId) throw new AppError('Forbidden.',403,'FORBIDDEN');
  const nextPrice=fields.price===undefined?Number(rows[0].price):Number(fields.price);
  const compareProvided=fields.compareAtPrice!==undefined||fields.compare_at_price!==undefined;
  const compareInput=fields.compareAtPrice===undefined?fields.compare_at_price:fields.compareAtPrice;
  const nextCompare=!compareProvided
    ? (rows[0].compare_at_price==null?null:Number(rows[0].compare_at_price))
    : (compareInput===null||compareInput===''?null:Number(compareInput));
  if(!Number.isFinite(nextPrice)||nextPrice<=0)throw new AppError('Product selling price must be greater than zero.',400,'INVALID_PRODUCT_PRICE');
  if(nextCompare!==null&&(!Number.isFinite(nextCompare)||nextCompare<=nextPrice))throw new AppError('Compare-at price must be higher than the selling price.',400,'INVALID_COMPARE_AT_PRICE');
  const nextCategory=fields.categoryId===undefined&&fields.category_id===undefined?null:Number(fields.categoryId===undefined?fields.category_id:fields.categoryId);
  if(nextCategory!==null){
    const {rows:[category]}=await query('SELECT id FROM categories WHERE id=$1 AND is_active=TRUE AND deleted_at IS NULL',[nextCategory]);
    if(!category)throw new AppError('Choose an active MarketLink category.',400,'INVALID_PRODUCT_CATEGORY');
    if(!isAdmin&&String(nextCategory)!==String(rows[0].category_id))throw new AppError('Category changes to an existing listing must be reviewed by MarketLink Admin. Contact Admin to request a category correction.',409,'CATEGORY_CHANGE_REQUIRES_ADMIN_REVIEW');
  }
  const allowed = ['name','description','price','compare_at_price','category_id','brand_id','sku'];
  const sets=[], params=[]; let pi=1;
  for (const [k,v] of Object.entries(fields)) { const col=k.replace(/([A-Z])/g,'_$1').toLowerCase(); if(allowed.includes(col)){sets.push(`${col}=$${pi++}`);params.push(v);} }
  if (!sets.length) throw new AppError('No valid fields.',400);
  params.push(id);
  const { rows:[up] } = await query(`UPDATE products SET ${sets.join(',')} WHERE id=${pi} RETURNING *`, params);
  if (!isAdmin) {
    up.effective_customer_price=Number(up.admin_price_override_enabled?up.admin_price_override:up.price);
    up.admin_pricing_adjusted=Boolean(up.admin_price_override_enabled);
    delete up.admin_price_override;
    delete up.admin_price_override_enabled;
    delete up.admin_price_override_by;
    delete up.admin_price_override_at;
    delete up.admin_price_override_note;
  }
  return up;
}
async function remove(id, vendorId, isAdmin) {
  const { rows } = await query('SELECT vendor_id FROM products WHERE id=$1', [id]);
  if (!rows.length) throw new AppError('Product not found.',404,'PRODUCT_NOT_FOUND');
  if (!isAdmin && rows[0].vendor_id !== vendorId) throw new AppError('Forbidden.',403,'FORBIDDEN');
  await query("UPDATE products SET status='archived' WHERE id=$1", [id]);
}
async function updateInventory(id, vendorId, isAdmin, { quantity, variantId, lowStockThreshold }) {
  const { rows } = await query('SELECT vendor_id FROM products WHERE id=$1', [id]);
  if (!rows.length) throw new AppError('Product not found.',404,'PRODUCT_NOT_FOUND');
  if (!isAdmin && rows[0].vendor_id !== vendorId) throw new AppError('Forbidden.',403,'FORBIDDEN');
  const { rows:[inv] } = await query(`INSERT INTO inventory (product_id,variant_id,quantity,low_stock_threshold) VALUES($1,$2,$3,$4) ON CONFLICT (product_id,variant_id) DO UPDATE SET quantity=EXCLUDED.quantity,low_stock_threshold=coalesce(EXCLUDED.low_stock_threshold,inventory.low_stock_threshold),updated_at=now() RETURNING *`, [id, variantId||null, quantity, lowStockThreshold||5]);
  return inv;
}
async function updateStatus(id, actor, { status }) {
  if(!actor||!actor.id||!['admin','super_admin'].includes(actor.role)) throw new AppError('Only an Admin or Super Admin can review product listings.',403,'PRODUCT_REVIEW_FORBIDDEN');
  const adminId=actor.id;
  return withTransaction(async client => {
    const {rows:[before]}=await client.query(
      `SELECT p.*,c.id AS active_category_id,
        (SELECT pi.image_url FROM product_images pi WHERE pi.product_id=p.id AND pi.is_primary=TRUE ORDER BY pi.sort_order ASC LIMIT 1) AS primary_image_url,
        (SELECT fu.id FROM product_images pi
          JOIN file_uploads fu ON (fu.file_url=pi.image_url OR pi.image_url LIKE '%' || fu.id::text || '/profile-content')
          WHERE pi.product_id=p.id AND pi.is_primary=TRUE AND fu.deleted_at IS NULL
            AND fu.uploaded_by=p.vendor_id
            AND lower(replace(fu.purpose,'_','-'))='product-image' AND fu.file_type='image'
          ORDER BY pi.sort_order ASC LIMIT 1) AS owned_primary_image_id
       FROM products p
       LEFT JOIN categories c ON c.id=p.category_id AND c.is_active=TRUE AND c.deleted_at IS NULL
       WHERE p.id=$1 FOR UPDATE OF p`,[id]);
    if(!before) throw new AppError('Product not found.',404,'PRODUCT_NOT_FOUND');
    if(status==='active') {
      if(!before.active_category_id) throw new AppError('A product must have an active MarketLink category before approval.',409,'PRODUCT_CATEGORY_NOT_APPROVABLE');
      if(!before.primary_image_url || !/^https:\/\//i.test(String(before.primary_image_url))) throw new AppError('A valid product photo is required before approval.',409,'PRODUCT_IMAGE_REQUIRED');
      if(!before.owned_primary_image_id) throw new AppError('The primary product photo must be an active MarketLink upload owned by this vendor.',409,'PRODUCT_IMAGE_NOT_OWNED');
      // Hold the upload row until activation commits so concurrent deletion cannot invalidate it.
      await assertOwnedUploadReference(before.primary_image_url,before.vendor_id,'product-image','image','Product photo',client);
      const price=Number(before.price);
      const compare=before.compare_at_price==null?null:Number(before.compare_at_price);
      if(!String(before.name||'').trim()||!Number.isFinite(price)||price<=0) throw new AppError('A valid product name and selling price are required before approval.',409,'PRODUCT_DETAILS_INCOMPLETE');
      if(compare!==null&&(!Number.isFinite(compare)||compare<=price)) throw new AppError('Correct the old price so it is higher than the selling price before approval.',409,'INVALID_COMPARE_AT_PRICE');
    }
    const {rows:[updated]}=await client.query(
      `UPDATE products SET status=$1,approved_by=$2,
       approved_at=CASE WHEN $1='active' THEN now() ELSE NULL END
       WHERE id=$3 RETURNING *`,[status,adminId,id]);
    await client.query(
      `INSERT INTO admin_action_logs(actor_id,actor_role,action,entity_type,entity_id,before_data,after_data)
       VALUES($1,$2,'product.status_changed','product',$3,$4,$5)`,
      [adminId,actor.role,String(id),JSON.stringify({status:before.status}),JSON.stringify({
        status:updated.status,categoryId:updated.category_id,price:updated.price,
        compareAtPrice:updated.compare_at_price,reviewedAt:updated.approved_at
      })]);
    return updated;
  });
}
module.exports = { list, getById, create, update, remove, updateInventory, updateStatus };
