// src/modules/uploads/service.js
// Durable Supabase Storage in production, local storage for development only.
'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { query, withTransaction } = require('../../config/db');
const { AppError } = require('../../middleware/errorHandler');
const logger = require('../../utils/logger');

const ALLOWED_IMAGE_TYPES = ['image/jpeg','image/png','image/webp','image/gif'];
const ALLOWED_DOC_TYPES = ['application/pdf','image/jpeg','image/png'];
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const MAX_DOC_SIZE = 10 * 1024 * 1024;
const EXT_BY_MIME = {'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp','image/gif':'.gif','application/pdf':'.pdf'};

const PROFILE_IMAGE_MIN_DIMENSION = 512;
const PRODUCT_IMAGE_MIN_DIMENSION = 600;
const VENDOR_LOGO_MIN_SHORT_SIDE = 256;
const RIDER_PHOTO_MIN_DIMENSION = 512;
function imageDimensions(buffer, mime) {
  if (!Buffer.isBuffer(buffer)) return null;
  if (mime === 'image/png' && buffer.length >= 24 &&
      buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) &&
      buffer.toString('ascii',12,16) === 'IHDR') {
    return {width:buffer.readUInt32BE(16),height:buffer.readUInt32BE(20)};
  }
  if (mime === 'image/jpeg' && buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset=2;
    while(offset+9<buffer.length) {
      if(buffer[offset]!==0xff){offset++;continue;}
      const marker=buffer[offset+1];offset+=2;
      if(marker===0xd8||marker===0xd9||marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;
      if(offset+2>buffer.length)break;
      const length=buffer.readUInt16BE(offset);
      if(length<2||offset+length>buffer.length)break;
      if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) {
        return {height:buffer.readUInt16BE(offset+3),width:buffer.readUInt16BE(offset+5)};
      }
      offset+=length;
    }
  }
  if (mime === 'image/webp' && buffer.length >= 30 &&
      buffer.toString('ascii',0,4)==='RIFF' && buffer.toString('ascii',8,12)==='WEBP') {
    let offset=12;
    while(offset+8<=buffer.length) {
      const chunk=buffer.toString('ascii',offset,offset+4);
      const size=buffer.readUInt32LE(offset+4);
      const payload=offset+8;
      if(payload+size>buffer.length)break;
      if(chunk==='VP8X' && size>=10) {
        return {width:1+buffer.readUIntLE(payload+4,3),height:1+buffer.readUIntLE(payload+7,3)};
      }
      if(chunk==='VP8 ' && size>=10 && buffer[payload+3]===0x9d && buffer[payload+4]===0x01 && buffer[payload+5]===0x2a) {
        return {width:buffer.readUInt16LE(payload+6)&0x3fff,height:buffer.readUInt16LE(payload+8)&0x3fff};
      }
      if(chunk==='VP8L' && size>=5 && buffer[payload]===0x2f) {
        const b1=buffer[payload+1],b2=buffer[payload+2],b3=buffer[payload+3],b4=buffer[payload+4];
        return {width:1+(((b2&0x3f)<<8)|b1),height:1+(((b4&0x0f)<<10)|(b3<<2)|((b2>>6)&0x03))};
      }
      offset=payload+size+(size%2);
    }
  }
  return null;
}
function detectFileMimeType(buffer) {
  if (!Buffer.isBuffer(buffer)) return null;
  if (buffer.length >= 8 && buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 12 && buffer.toString('ascii',0,4) === 'RIFF' && buffer.toString('ascii',8,12) === 'WEBP') return 'image/webp';
  if (buffer.length >= 6 && ['GIF87a','GIF89a'].includes(buffer.toString('ascii',0,6))) return 'image/gif';
  if (buffer.length >= 5 && buffer.toString('ascii',0,5) === '%PDF-') return 'application/pdf';
  return null;
}
function isProfilePhoto(purpose) {
  const p=String(purpose||'').toLowerCase().replace(/_/g,'-').replace(/\s+/g,'-');
  return p==='profile-photo'||p==='profile-image'||p==='avatar';
}
function validateFile(file, purpose) {
  const p=String(purpose||'general').toLowerCase();
  const profilePhoto=isProfilePhoto(p);
  const normalizedPurpose=p.replace(/_/g,'-');
  const productImage=normalizedPurpose==='product-image';
  const vendorLogo=normalizedPurpose==='vendor-logo';
  const vendorShopPhoto=normalizedPurpose==='vendor-shop-photo';
  const riderPhoto=normalizedPurpose==='rider-photo';
  const isDoc=p.includes('document')||p.includes('doc')||file.mimetype==='application/pdf';
  const roleImage=productImage||vendorLogo||vendorShopPhoto||riderPhoto;
  const allowed=profilePhoto?['image/jpeg','image/png']:(roleImage?['image/jpeg','image/png','image/webp']:(isDoc?ALLOWED_DOC_TYPES:ALLOWED_IMAGE_TYPES));
  const maxSize=isDoc?MAX_DOC_SIZE:MAX_IMAGE_SIZE;
  if(!allowed.includes(file.mimetype)) throw new AppError(profilePhoto?'Profile photos must be JPG/JPEG or PNG.':'This file type is not supported for this upload.',400,'INVALID_FILE_TYPE');
  if(!Number.isFinite(Number(file.size))||file.size<=0) throw new AppError('The selected file is empty or invalid.',400,'INVALID_FILE');
  if(file.size>maxSize) throw new AppError('File is too large. Maximum size is '+(maxSize/1024/1024)+' MB.',400,'FILE_TOO_LARGE');
  if(!Buffer.isBuffer(file.buffer) || file.buffer.length !== Number(file.size)) {
    throw new AppError('The uploaded file is incomplete or invalid. Please select it again.',400,'INVALID_FILE');
  }
  const detectedMime=detectFileMimeType(file.buffer);
  if(detectedMime !== file.mimetype) {
    throw new AppError('The file content does not match its declared type. Please choose a valid file.',400,'INVALID_FILE_SIGNATURE');
  }
  if(profilePhoto) {
    const dimensions=imageDimensions(file.buffer,file.mimetype);
    if(!dimensions) throw new AppError('MarketLink could not read this image. Please choose a valid JPG or PNG file.',400,'INVALID_IMAGE');
    if(dimensions.width<PROFILE_IMAGE_MIN_DIMENSION||dimensions.height<PROFILE_IMAGE_MIN_DIMENSION) {
      throw new AppError('Profile photos must be at least 512 × 512 pixels. Please choose a larger image.',400,'IMAGE_DIMENSIONS_TOO_SMALL');
    }
  }
  if(roleImage) {
    const dimensions=imageDimensions(file.buffer,file.mimetype);
    if(!dimensions) throw new AppError('MarketLink could not read this image. Please choose a valid JPG, PNG or WebP file.',400,'INVALID_IMAGE');
    const tooSmall=productImage
      ?dimensions.width<PRODUCT_IMAGE_MIN_DIMENSION||dimensions.height<PRODUCT_IMAGE_MIN_DIMENSION
      :vendorLogo
        ?Math.min(dimensions.width,dimensions.height)<VENDOR_LOGO_MIN_SHORT_SIDE
        :dimensions.width<RIDER_PHOTO_MIN_DIMENSION||dimensions.height<RIDER_PHOTO_MIN_DIMENSION;
    if(tooSmall) {
      const required=productImage?'600 × 600 pixels or larger':vendorLogo?'at least 256 pixels on the shorter side':'512 × 512 pixels or larger';
      throw new AppError('This image is too small. Please upload an image '+required+' so it stays clear on MarketLink.',400,'IMAGE_DIMENSIONS_TOO_SMALL');
    }
  }
}

function publicApiBase() {
  return String(process.env.API_PUBLIC_URL || process.env.PUBLIC_API_URL || process.env.RENDER_EXTERNAL_URL || 'https://marketlink-gambia.onrender.com').replace(/\/+$/, '');
}
function supabaseConfig() {
  const url = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const bucket = String(process.env.SUPABASE_STORAGE_BUCKET || 'marketlink-uploads').trim();
  return {url, key, bucket, privateBucket:String(process.env.SUPABASE_PRIVATE_STORAGE_BUCKET || (bucket + '-private')).trim()};
}
function getStorageProvider() {
  const configured=String(process.env.STORAGE_PROVIDER||'').trim().toLowerCase();
  const supabase=supabaseConfig();
  const hasSupabaseCredentials=Boolean(supabase.url&&supabase.key);
  const isProduction=process.env.NODE_ENV==='production'||Boolean(process.env.RENDER);

  // A stale STORAGE_PROVIDER=supabase setting must not disable the documented
  // database-backed profile-photo fallback when the required credentials are
  // absent. Non-profile uploads still fail safely in the database provider path.
  if(configured==='supabase') {
    if(hasSupabaseCredentials) return 'supabase';
    return isProduction?'database':'local';
  }
  if(configured==='database') return 'database';
  if(configured==='local'&&!isProduction) return 'local';
  if(hasSupabaseCredentials) return 'supabase';
  if(isProduction) return 'database';
  return 'local';
}
function encodeObjectPath(value) {
  return String(value).split('/').map(encodeURIComponent).join('/');
}
function safePurpose(value) {
  return String(value || 'general').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'general';
}
function authHeaders(config, contentType) {
  const h = {'apikey':config.key, 'Authorization':'Bearer ' + config.key};
  if (contentType) h['Content-Type'] = contentType;
  return h;
}
async function supabaseRequest(url, options, operation) {
  let response;
  try { response = await fetch(url, options); }
  catch (err) {
    logger.error('Supabase Storage request failed', {operation, error:err.message});
    throw new AppError('Secure image storage could not be reached. Please try again shortly.', 503, 'STORAGE_UNAVAILABLE');
  }
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch(e) {}
  if (!response.ok) {
    logger.error('Supabase Storage rejected request', {operation, status:response.status, message:data.message || data.error || ''});
    throw new AppError(response.status === 413 ? 'The selected file is too large.' : 'Secure file storage could not complete the request. Please contact support if this continues.', response.status === 413 ? 413 : 503, 'STORAGE_REQUEST_FAILED');
  }
  return {response, data};
}
async function ensureBucket(config, bucket, isPublic) {
  const base = config.url + '/storage/v1/bucket/' + encodeURIComponent(bucket);
  let existing;
  try {
    const response = await fetch(base, {headers:authHeaders(config)});
    if (response.ok) existing = await response.json();
    else if (response.status !== 404) {
      const body = await response.text();
      logger.error('Could not inspect Supabase Storage bucket', {bucket, status:response.status, message:body.slice(0,180)});
      throw new AppError('Storage configuration needs attention. Please contact support.', 503, 'STORAGE_BUCKET_ERROR');
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('Secure file storage could not be reached.', 503, 'STORAGE_UNAVAILABLE');
  }
  if (existing) {
    if (Boolean(existing.public) !== Boolean(isPublic)) {
      throw new AppError('The configured Supabase Storage bucket has the wrong privacy setting. Check the bucket configuration.', 503, 'STORAGE_BUCKET_PRIVACY_MISMATCH');
    }
    return;
  }
  const createUrl = config.url + '/storage/v1/bucket';
  const payload = {id:bucket,name:bucket,public:Boolean(isPublic),file_size_limit:MAX_DOC_SIZE,allowed_mime_types:isPublic?ALLOWED_IMAGE_TYPES:ALLOWED_DOC_TYPES};
  let response;
  try {
    response = await fetch(createUrl, {method:'POST',headers:authHeaders(config,'application/json'),body:JSON.stringify(payload)});
  } catch (err) { throw new AppError('Secure file storage could not be reached.', 503, 'STORAGE_UNAVAILABLE'); }
  if (!response.ok && response.status !== 409) {
    const body = await response.text();
    logger.error('Could not create Supabase Storage bucket', {bucket,status:response.status,message:body.slice(0,180)});
    throw new AppError('The required Supabase Storage bucket is not available. Check storage credentials and bucket permissions.', 503, 'STORAGE_BUCKET_ERROR');
  }
}
async function uploadSupabase(file, purpose) {
  const config = supabaseConfig();
  if (!config.url || !config.key) throw new AppError('Supabase Storage credentials are missing on the backend.', 503, 'STORAGE_NOT_CONFIGURED');
  const purposeKey=safePurpose(purpose);
  const privateFile = purposeKey==='affiliate-selfie' || purposeKey==='rider-photo' || purposeKey==='vendor-shop-photo' || purposeKey.includes('document') || purposeKey.includes('doc') || file.mimetype === 'application/pdf';
  const bucket = privateFile ? config.privateBucket : config.bucket;
  await ensureBucket(config, bucket, !privateFile);
  const key = safePurpose(purpose) + '/' + Date.now() + '-' + crypto.randomUUID() + (EXT_BY_MIME[file.mimetype] || '.bin');
  const endpoint = config.url + '/storage/v1/object/' + encodeURIComponent(bucket) + '/' + encodeObjectPath(key);
  await supabaseRequest(endpoint, {
    method:'POST',
    headers:Object.assign(authHeaders(config,file.mimetype), {'x-upsert':'false','cache-control':'3600'}),
    body:file.buffer,
  }, 'upload');
  if (privateFile) return {storedUrl:'supabase://' + bucket + '/' + key, publicUrl:null, privateFile:true};
  return {
    storedUrl:config.url + '/storage/v1/object/public/' + encodeURIComponent(bucket) + '/' + encodeObjectPath(key),
    publicUrl:config.url + '/storage/v1/object/public/' + encodeURIComponent(bucket) + '/' + encodeObjectPath(key),
    privateFile:false,
  };
}
async function uploadLocal(file, purpose) {
  const purposeKey=safePurpose(purpose);
  const privateFile=purposeKey==='affiliate-selfie'||purposeKey==='rider-photo'||purposeKey==='vendor-shop-photo'||purposeKey.includes('document')||purposeKey.includes('doc')||file.mimetype==='application/pdf';
  if(privateFile) throw new AppError('Private identity and verification files cannot use publicly served local storage. Configure private database or Supabase Storage.',503,'PRIVATE_STORAGE_NOT_CONFIGURED');
  const uploadsDir = path.join(process.cwd(), 'uploads', purposeKey);
  fs.mkdirSync(uploadsDir, {recursive:true});
  const filename = Date.now() + '-' + crypto.randomUUID() + (EXT_BY_MIME[file.mimetype] || '.bin');
  fs.writeFileSync(path.join(uploadsDir, filename), file.buffer, {flag:'wx'});
  const relative = '/uploads/' + safePurpose(purpose) + '/' + filename;
  logger.info('File stored locally', {purpose});
  return {storedUrl:publicApiBase() + relative, publicUrl:publicApiBase() + relative, privateFile:false};
}
async function upload(file, purpose, uploaderId) {
  validateFile(file,purpose);
  const type=privateDocumentType(file,purpose);
  const provider=getStorageProvider();
  let stored;
  if(provider==='database') {
    const publicBanner=['banner','vendor-logo','product-image'].includes(safePurpose(purpose));
    const privateOnboardingDoc=['vendor-document','rider-document','license-document','rider-photo','vendor-shop-photo','cod-remittance-document','affiliate-document','affiliate-selfie'].includes(safePurpose(purpose));
    if(!isProfilePhoto(purpose)&&!publicBanner&&!privateOnboardingDoc) {
      throw new AppError('Secure cloud storage is not configured for this type of file. Please contact MarketLink support.',503,'STORAGE_NOT_CONFIGURED');
    }
    // Small profile photos and vendor banners can use the durable database fallback
    // when object storage credentials are unavailable; other file types still fail closed.
    const id=crypto.randomUUID();
    const url=publicApiBase()+'/api/v1/uploads/'+id+(privateOnboardingDoc?'/content':'/profile-content');
    const {rows:[record]}=await query(
      'INSERT INTO file_uploads (id,uploaded_by,file_url,file_type,purpose,file_size_kb,content_bytes,content_type,storage_backend) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',
      [id,uploaderId||null,url,type,purpose,Math.ceil(file.size/1024),file.buffer,file.mimetype,'database']
    );
    return {url,record:Object.assign({},record,{file_url:url})};
  }
  if(provider==='supabase') stored=await uploadSupabase(file,purpose);
  else if(provider==='local') stored=await uploadLocal(file,purpose);
  else throw new AppError('The configured storage provider is not available.',503,'STORAGE_NOT_CONFIGURED');
  const {rows:[record]}=await query(
    'INSERT INTO file_uploads (uploaded_by,file_url,file_type,purpose,file_size_kb,storage_backend,content_type) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
    [uploaderId||null,stored.storedUrl,type,purpose,Math.ceil(file.size/1024),provider,file.mimetype]
  );
  const url=stored.publicUrl||(publicApiBase()+'/api/v1/uploads/'+record.id+'/content');
  return {url,record:Object.assign({},record,{file_url:url})};
}
async function uploadProfilePhoto(file, uploaderId) {
  const uploaded = await upload(file, 'profile-photo', uploaderId);
  try {
    await withTransaction(async (client) => {
      // Keep the upload row share-locked until the customer reference commits,
      // matching the FOR UPDATE lock used by deletion.
      await assertOwnedUploadReference(
        uploaded.url, uploaderId, 'profile-photo', 'image', 'Profile photo', client
      );
      const { rows:[profile] } = await client.query(
        'UPDATE customers SET profile_photo_url=$1, updated_at=now() WHERE user_id=$2 RETURNING user_id',
        [uploaded.url, uploaderId]
      );
      if (!profile) throw new AppError('A customer profile could not be found for this account.',404,'CUSTOMER_NOT_FOUND');
    });
    return Object.assign({}, uploaded, { profilePhotoUrl: uploaded.url });
  } catch (error) {
    // Do not leave an unreferenced object behind if the profile link cannot be saved.
    await deleteFileByUrl(uploaded.url, uploaderId).catch(() => {});
    throw error;
  }
}

async function assertOwnedUploadReference(url, uploaderId, expectedPurpose, expectedFileType, label, executor = null) {
  if (url == null || String(url).trim() === '') return null;
  const value = String(url).trim();
  let fileId = null;
  try {
    const pathname = new URL(value, publicApiBase()).pathname;
    const match = pathname.match(/\/uploads\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i);
    if (match) fileId = match[1];
  } catch (e) {}
  // When an attachment is written inside a transaction, share-lock the
  // upload row until that reference commits. Deletion uses FOR UPDATE, so
  // attachment and deletion now serialize on the same file row.
  const db = executor || { query };
  const result = fileId
    ? await db.query('SELECT id,uploaded_by,purpose,file_type,deleted_at,file_url FROM file_uploads WHERE id=$1 AND deleted_at IS NULL LIMIT 1' + (executor ? ' FOR SHARE' : ''), [fileId])
    : await db.query('SELECT id,uploaded_by,purpose,file_type,deleted_at,file_url FROM file_uploads WHERE file_url=$1 AND deleted_at IS NULL LIMIT 1' + (executor ? ' FOR SHARE' : ''), [value]);
  const file = result.rows[0];
  if (!file) throw new AppError((label || 'Uploaded file') + ' was not found. Upload it again before submitting.', 400, 'UPLOAD_NOT_FOUND');
  if (String(file.uploaded_by) !== String(uploaderId)) {
    throw new AppError((label || 'Uploaded file') + ' must belong to your MarketLink account.', 403, 'UPLOAD_NOT_OWNED');
  }
  const actualPurpose = String(file.purpose || '').toLowerCase().replace(/_/g, '-');
  const allowedPurposes = Array.isArray(expectedPurpose) ? expectedPurpose : [expectedPurpose];
  if (!allowedPurposes.map(x => String(x).toLowerCase().replace(/_/g, '-')).includes(actualPurpose)) {
    throw new AppError((label || 'Uploaded file') + ' has the wrong upload category.', 400, 'UPLOAD_PURPOSE_MISMATCH');
  }
  if (expectedFileType && file.file_type !== expectedFileType) {
    throw new AppError((label || 'Uploaded file') + ' has the wrong file type.', 400, 'UPLOAD_TYPE_MISMATCH');
  }
  return file;
}

async function getPublicProfileContent(fileId) {
  // A public-looking upload purpose is not sufficient: KYC uploads can share
  // image purposes with profile artwork. Only serve an image while it is
  // actively attached to an approved/public-facing record.
  const {rows:[f]}=await query(
    `SELECT f.content_bytes,f.content_type,f.purpose,f.file_type,
      (
        (f.purpose='vendor-logo' AND EXISTS(
          SELECT 1 FROM vendors v WHERE v.kyc_status='approved'
            AND v.logo_url LIKE '%' || f.id::text || '/profile-content'))
        OR (f.purpose='banner' AND EXISTS(
          SELECT 1 FROM vendors v WHERE v.kyc_status='approved'
            AND v.banner_url LIKE '%' || f.id::text || '/profile-content'))
        OR (f.purpose='profile-photo' AND (
          EXISTS(SELECT 1 FROM customers c
            WHERE c.profile_photo_url LIKE '%' || f.id::text || '/profile-content')
          OR EXISTS(SELECT 1 FROM riders r WHERE r.kyc_status='approved'
            AND r.profile_photo_url LIKE '%' || f.id::text || '/profile-content')))
        OR (f.purpose='product-image' AND EXISTS(
          SELECT 1 FROM product_images pi
          JOIN products p ON p.id=pi.product_id
          JOIN vendors v ON v.user_id=p.vendor_id
          WHERE p.status='active' AND v.kyc_status='approved'
            AND pi.image_url LIKE '%' || f.id::text || '/profile-content'))
      ) AS public_linked
     FROM file_uploads f WHERE f.id=$1 AND f.deleted_at IS NULL`,
    [fileId]
  );
  if(!f || !f.content_bytes || !f.public_linked || f.file_type!=='image') {
    throw new AppError('Public image not found.',404,'FILE_NOT_FOUND');
  }
  return {buffer:f.content_bytes,contentType:f.content_type || 'image/jpeg'};
}
function privateDocumentType(file,purpose) {
  const p=safePurpose(purpose);
  // Affiliate selfies are private KYC images, not identity documents. Keep
  // them in private storage while preserving the image type required by KYC.
  if(p==='affiliate-selfie' && file.mimetype!=='application/pdf') return 'image';
  return file.mimetype === 'application/pdf' || p.includes('document') || p.includes('doc') ? 'document' : 'image';
}
async function storageDelete(storedUrl) {
  const raw = String(storedUrl || '');
  if (raw.startsWith('supabase://')) {
    const config=supabaseConfig();
    const rest=raw.slice('supabase://'.length);
    const sep=rest.indexOf('/');
    if (sep < 1) throw new AppError('Stored file reference is invalid.',500,'INVALID_STORAGE_REFERENCE');
    const bucket=rest.slice(0,sep), key=rest.slice(sep+1);
    if (!config.url || !config.key) throw new AppError('Supabase Storage credentials are missing.',503,'STORAGE_NOT_CONFIGURED');
    await supabaseRequest(config.url + '/storage/v1/object/' + encodeURIComponent(bucket) + '/' + encodeObjectPath(key), {
      method:'DELETE',headers:authHeaders(config)
    },'delete');
    return;
  }
  const config=supabaseConfig();
  if (config.url && config.key && raw.startsWith(config.url + '/storage/v1/object/public/')) {
    const pathPart=raw.slice((config.url + '/storage/v1/object/public/').length);
    const sep=pathPart.indexOf('/');
    if (sep < 1) return;
    const bucket=decodeURIComponent(pathPart.slice(0,sep));
    const key=pathPart.slice(sep+1).split('/').map(decodeURIComponent).join('/');
    await supabaseRequest(config.url + '/storage/v1/object/' + encodeURIComponent(bucket) + '/' + encodeObjectPath(key), {
      method:'DELETE',headers:authHeaders(config)
    },'delete');
    return;
  }
  let pathname='';
  try { pathname = new URL(raw, publicApiBase()).pathname; } catch(e) { pathname=raw; }
  if (pathname.startsWith('/uploads/')) {
    const root=path.resolve(process.cwd(),'uploads');
    const target=path.resolve(process.cwd(),'.' + pathname);
    if (target === root || !target.startsWith(root + path.sep)) return;
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
}
function parseSupabaseRef(storedUrl) {
  const raw=String(storedUrl || '');
  if(!raw.startsWith('supabase://')) return null;
  const rest=raw.slice('supabase://'.length),sep=rest.indexOf('/');
  if(sep<1) return null;
  return {bucket:rest.slice(0,sep),key:rest.slice(sep+1)};
}
async function moderatorCanReviewKycFile(file) {
  // Moderators may review vendor/rider onboarding evidence, but must never
  // receive broad access to affiliate, customer, payout, or other private files.
  const purpose=String(file && file.purpose || '').toLowerCase().replace(/_/g,'-');
  const allowedPurposes=['vendor-document','rider-document','license-document','vendor-shop-photo','rider-photo'];
  if(!allowedPurposes.includes(purpose)) return false;
  const {rows:[linked]}=await query(
    `SELECT (
       EXISTS(SELECT 1 FROM vendors v WHERE
         (v.id_document_url LIKE '%' || $1 || '/content%' AND $2='vendor-document')
         OR (v.shop_photo_url LIKE '%' || $1 || '/content%' AND $2='vendor-shop-photo'))
       OR EXISTS(SELECT 1 FROM riders r WHERE
         (r.id_document_url LIKE '%' || $1 || '/content%' AND $2='rider-document')
         OR (r.license_document_url LIKE '%' || $1 || '/content%' AND $2='license-document')
         OR (r.vehicle_photo_url LIKE '%' || $1 || '/content%' AND $2='rider-photo'))
     ) AS in_use`,
    [String(file.id),purpose]
  );
  return Boolean(linked && linked.in_use);
}

async function getFile(fileId, requesterId, roles) {
  const {rows:[f]}=await query('SELECT * FROM file_uploads WHERE id=$1 AND deleted_at IS NULL',[fileId]);
  if(!f) throw new AppError('File not found.',404,'FILE_NOT_FOUND');
  const roleList=roles||[];
  const isAdmin=roleList.some(r=>['admin','super_admin'].includes(r));
  const isOwner=String(f.uploaded_by)===String(requesterId);
  const isScopedModerator=roleList.includes('moderator') && await moderatorCanReviewKycFile(f);
  if(!isAdmin && !isOwner && !isScopedModerator) throw new AppError('You are not allowed to access this file.',403,'FORBIDDEN');
  if(f.content_bytes) return {buffer:Buffer.from(f.content_bytes),contentType:f.content_type||'application/octet-stream'};
  const ref=parseSupabaseRef(f.file_url);
  if(ref) {
    const config=supabaseConfig();
    let response;
    try {
      response=await fetch(config.url + '/storage/v1/object/' + encodeURIComponent(ref.bucket) + '/' + encodeObjectPath(ref.key), {method:'GET',headers:authHeaders(config)});
    } catch(err) {
      throw new AppError('Secure file storage could not be reached.',503,'STORAGE_UNAVAILABLE');
    }
    if(!response.ok) {
      logger.warn('Supabase Storage file download failed',{fileId,status:response.status});
      throw new AppError('File content is temporarily unavailable.',503,'STORAGE_DOWNLOAD_FAILED');
    }
    const contentType=response.headers.get('content-type') || 'application/octet-stream';
    return {buffer:Buffer.from(await response.arrayBuffer()),contentType};
  }
  let pathname='';
  try { pathname=new URL(f.file_url,publicApiBase()).pathname; } catch(e) { pathname=String(f.file_url); }
  if (!pathname.startsWith('/uploads/')) throw new AppError('File content is not available from this server.',404,'FILE_NOT_FOUND');
  const root=path.resolve(process.cwd(),'uploads'), target=path.resolve(process.cwd(),'.'+pathname);
  if(target===root || !target.startsWith(root+path.sep) || !fs.existsSync(target)) throw new AppError('File content is no longer available.',404,'FILE_NOT_FOUND');
  return {buffer:fs.readFileSync(target),contentType:EXT_CONTENT_TYPE(target)};
}
function EXT_CONTENT_TYPE(filePath) {
  const ext=path.extname(filePath).toLowerCase();
  return ({'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.gif':'image/gif','.pdf':'application/pdf'})[ext] || 'application/octet-stream';
}
async function isCodRemittanceProof(fileId) {
  const {rows:[reference]}=await query(
    "SELECT EXISTS(SELECT 1 FROM cod_cash_remittances WHERE proof_url LIKE '%' || $1 || '/content') AS in_use",
    [String(fileId)]
  );
  return Boolean(reference && reference.in_use);
}
async function deleteFile(fileId, requesterId, roles) {
  return withTransaction(async(client)=>{
    const {rows:[f]}=await client.query(
      'SELECT * FROM file_uploads WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[fileId]);
    if(!f) throw new AppError('File not found.',404,'FILE_NOT_FOUND');
    // Moderators are read-only KYC reviewers. Only Admin/Super Admin or
    // the original uploader may delete a file; attached KYC evidence is
    // separately protected by the in-use checks below.
    const isAdmin=(roles||[]).some(r=>['admin','super_admin'].includes(r));
    if(!isAdmin && String(f.uploaded_by)!==String(requesterId)) throw new AppError('You are not allowed to delete this file.',403,'FORBIDDEN');
    const {rows:[reference]}=await client.query(
      "SELECT EXISTS(SELECT 1 FROM cod_cash_remittances WHERE proof_url LIKE '%' || $1 || '/content') AS in_use",
      [String(fileId)]);
    if(reference && reference.in_use) throw new AppError('This receipt is attached to a cash remittance and must be retained for payment audit records.',409,'FILE_IN_USE');
    const {rows:[attached]}=await client.query(
      "SELECT (EXISTS(SELECT 1 FROM customers WHERE profile_photo_url=$2) " +
      "OR EXISTS(SELECT 1 FROM vendors WHERE id_document_url LIKE '%' || $1 || '/content' OR shop_photo_url=$2 OR logo_url=$2 OR banner_url=$2) " +
      "OR EXISTS(SELECT 1 FROM riders WHERE id_document_url LIKE '%' || $1 || '/content' OR license_document_url LIKE '%' || $1 || '/content' OR vehicle_photo_url=$2 OR profile_photo_url=$2) " +
      "OR EXISTS(SELECT 1 FROM product_images WHERE image_url=$2) " +
      "OR EXISTS(SELECT 1 FROM affiliate_marketer_applications WHERE identity_document_file_id=$1::uuid OR selfie_file_id=$1::uuid OR address_proof_file_id=$1::uuid)) AS in_use",
      [String(fileId), f.file_url]);
    if(attached && attached.in_use) throw new AppError('This file is attached to a customer profile or a vendor/rider application and must be retained for account and KYC records.',409,'FILE_IN_USE');
    if(f.storage_backend==='database') {
      await client.query('UPDATE file_uploads SET deleted_at=now(),content_bytes=NULL WHERE id=$1',[fileId]);
    } else {
      // Keep the file row locked until the storage object has been removed so
      // a remittance cannot attach a receipt while its object is disappearing.
      await storageDelete(f.file_url);
      await client.query('UPDATE file_uploads SET deleted_at=now(),content_bytes=NULL WHERE id=$1',[fileId]);
    }
    return {deleted:true,id:fileId};
  });
}
async function deleteFileByUrl(url, requesterId) {
  return withTransaction(async(client)=>{
    const {rows:[f]}=await client.query(
      'SELECT * FROM file_uploads WHERE file_url=$1 AND uploaded_by=$2 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1 FOR UPDATE',
      [url,requesterId]);
    if(!f) return {deleted:false,reason:'NOT_OWNED_OR_NOT_FOUND'};
    const {rows:[reference]}=await client.query(
      "SELECT EXISTS(SELECT 1 FROM cod_cash_remittances WHERE proof_url LIKE '%' || $1 || '/content') AS in_use",
      [String(f.id)]);
    if(reference && reference.in_use) return {deleted:false,reason:'STILL_IN_USE'};
    const {rows:[refs]}=await client.query(
      "SELECT EXISTS(SELECT 1 FROM customers WHERE profile_photo_url=$1) AS customer_ref, " +
      "EXISTS(SELECT 1 FROM riders WHERE profile_photo_url=$1 OR vehicle_photo_url=$1 OR id_document_url LIKE '%' || $2 || '/content' OR license_document_url LIKE '%' || $2 || '/content') AS rider_ref, " +
      "EXISTS(SELECT 1 FROM vendors WHERE logo_url=$1 OR shop_photo_url=$1 OR banner_url=$1 OR id_document_url LIKE '%' || $2 || '/content') AS vendor_ref, " +
      "EXISTS(SELECT 1 FROM product_images WHERE image_url=$1) AS product_ref, " +
      "EXISTS(SELECT 1 FROM affiliate_marketer_applications WHERE identity_document_file_id=$2::uuid OR selfie_file_id=$2::uuid OR address_proof_file_id=$2::uuid) AS affiliate_ref",
      [url,String(f.id)]);
    if(refs && (refs.customer_ref || refs.rider_ref || refs.vendor_ref || refs.product_ref || refs.affiliate_ref)) return {deleted:false,reason:'STILL_IN_USE'};
    if(f.storage_backend==='database') await client.query('UPDATE file_uploads SET deleted_at=now(),content_bytes=NULL WHERE id=$1',[f.id]);
    else {
      await storageDelete(f.file_url);
      await client.query('UPDATE file_uploads SET deleted_at=now(),content_bytes=NULL WHERE id=$1',[f.id]);
    }
    return {deleted:true,id:f.id};
  });
}
async function removeProfilePhoto(requesterId) {
  // Lock and detach the currently saved photo atomically. A concurrent profile
  // update must not be accidentally cleared using a stale URL read.
  const oldUrl=await withTransaction(async(client)=>{
    const {rows:[customer]}=await client.query(
      'SELECT profile_photo_url FROM customers WHERE user_id=$1 FOR UPDATE',[requesterId]);
    if(!customer) throw new AppError('Customer profile not found.',404,'CUSTOMER_NOT_FOUND');
    await client.query('UPDATE customers SET profile_photo_url=NULL WHERE user_id=$1',[requesterId]);
    return customer.profile_photo_url;
  });
  // Cleanup happens after the profile transaction commits. deleteFileByUrl
  // rechecks every reference under the upload row lock, so a concurrent
  // reattachment either wins first and preserves the file, or fails after
  // deletion has marked the upload inactive.
  if(oldUrl) {
    try { await deleteFileByUrl(oldUrl,requesterId); }
    catch(err) { logger.warn('Profile image removed from account but old stored file could not be cleaned up',{requesterId,error:err.message}); }
  }
  return {removed:true,profilePhotoUrl:null};
}
module.exports={upload,uploadProfilePhoto,deleteFile,deleteFileByUrl,removeProfilePhoto,getFile,getPublicProfileContent,assertOwnedUploadReference,validateFile};
