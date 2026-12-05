'use strict';

// Conservative completeness/consistency screening only. This module does not
// authenticate government IDs, licences, businesses, or vehicle ownership.
// Anything uncertain is routed to a human reviewer.
const present = value => value !== undefined && value !== null && String(value).trim() !== '';
const urlLike = value => {
  if (!present(value)) return false;
  try { const u = new URL(String(value)); return u.protocol === 'https:'; }
  catch (_) { return false; }
};
const result = (checks) => {
  const failed = checks.filter(c => c.status === 'FAIL');
  const review = checks.filter(c => c.status === 'REVIEW');
  return {
    outcome: failed.length ? 'FAIL' : review.length ? 'REVIEW' : 'PASS',
    checks,
    requiresHumanReview: failed.length > 0 || review.length > 0,
    limitations: ['Automated screening checks completeness and basic consistency only; it does not prove that identity documents, licences, business registrations, or vehicle documents are genuine.']
  };
};
const check = (code, label, ok, missingStatus='FAIL') => ({
  code, label, status: ok ? 'PASS' : missingStatus,
});

function screenVendor(v = {}) {
  return result([
    check('business_name','Business name',present(v.businessName)),
    check('business_address','Business address',present(v.businessAddress)),
    check('business_phone','Business phone',present(v.phone)),
    check('national_id','National ID number',present(v.nationalId)),
    check('identity_document','Identity document URL',urlLike(v.idDocumentUrl)),
    check('shop_photo','Shop photo URL',urlLike(v.shopPhotoUrl),'REVIEW'),
    check('business_category','Business category',present(v.businessCategory) && v.businessCategoryIsActive !== false),
  ]);
}
function screenRider(r = {}) {
  return result([
    check('vehicle_type','Vehicle type',present(r.vehicleType)),
    check('plate_number','Vehicle registration number',present(r.plateNumber)),
    check('licence_number','Driving licence number',present(r.licenseNumber)),
    check('national_id','National ID number',present(r.nationalId)),
    check('identity_document','Identity document URL',urlLike(r.idDocumentUrl)),
    check('licence_document','Driving licence document URL',urlLike(r.licenseDocumentUrl)),
    check('vehicle_photo','Vehicle photo URL',urlLike(r.vehiclePhotoUrl),'REVIEW'),
    check('mobile_number','Mobile number',present(r.mobileNumber)),
    check('address','Residential address',present(r.address)),
  ]);
}
function screenProduct(p = {}) {
  const price = Number(p.price);
  const oldPrice = p.compareAtPrice == null || p.compareAtPrice === '' ? null : Number(p.compareAtPrice);
  const checks = [
    check('product_name','Product name',present(p.name)),
    check('product_image','Product image URL',urlLike(p.imageUrl)),
    check('category','Selected category',Number.isInteger(Number(p.categoryId)) && Number(p.categoryId) > 0),
    check('price','Current price',Number.isFinite(price) && price > 0),
    check('old_price','Old price is greater than current price',oldPrice === null || (Number.isFinite(oldPrice) && oldPrice > price),'REVIEW'),
    check('description','Product description',present(p.description),'REVIEW'),
  ];
  if (p.categorySuggestion && p.categoryId && String(p.categorySuggestion.categoryId) !== String(p.categoryId)) {
    checks.push(check('category_mismatch','Suggested category matches selected category',false,'REVIEW'));
  }
  return result(checks);
}
module.exports = { screenVendor, screenRider, screenProduct };
