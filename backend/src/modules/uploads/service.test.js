jest.mock('../../config/db',()=>({query:jest.fn(),withTransaction:jest.fn()}));
jest.mock('../../utils/logger',()=>({info:jest.fn(),warn:jest.fn(),error:jest.fn()}));

const {query,withTransaction}=require('../../config/db');
const {deleteFile,deleteFileByUrl,upload,uploadProfilePhoto,removeProfilePhoto,getFile,getPublicProfileContent,assertOwnedUploadReference,validateFile}=require('./service');

const fileId='66666666-6666-4666-8666-666666666666';
const riderId='33333333-3333-4333-8333-333333333333';
const file={id:fileId,uploaded_by:riderId,file_url:'https://api.marketlink.test/api/v1/uploads/'+fileId+'/content',storage_backend:'database'};

describe('COD receipt retention',()=>{
 beforeEach(()=>{jest.clearAllMocks();withTransaction.mockImplementation(async work=>work({query}));});

 test('prevents riders and admins from deleting a file linked to a COD remittance',async()=>{
  query.mockImplementation(async(sql)=>{
   if(sql.startsWith('SELECT * FROM file_uploads'))return{rows:[file]};
   if(sql.includes('FROM cod_cash_remittances'))return{rows:[{in_use:true}]};
   return{rows:[]};
  });
  await expect(deleteFile(fileId,riderId,['rider']))
   .rejects.toMatchObject({statusCode:409,code:'FILE_IN_USE'});
  expect(query).not.toHaveBeenCalledWith(expect.stringContaining('UPDATE file_uploads'),expect.anything());
  await expect(deleteFile(fileId,'admin-user',['admin']))
   .rejects.toMatchObject({statusCode:409,code:'FILE_IN_USE'});
 });

 test('prevents profile cleanup from deleting a COD receipt linked to a remittance',async()=>{
  query.mockImplementation(async(sql)=>{
   if(sql.startsWith('SELECT * FROM file_uploads'))return{rows:[file]};
   if(sql.includes('FROM cod_cash_remittances'))return{rows:[{in_use:true}]};
   return{rows:[]};
  });
  await expect(deleteFileByUrl(file.file_url,riderId))
   .resolves.toMatchObject({deleted:false,reason:'STILL_IN_USE'});
  expect(query).not.toHaveBeenCalledWith(expect.stringContaining('UPDATE file_uploads'),expect.anything());
 });

 test('prevents deletion of images still referenced by product listings or vendor banners',async()=>{
  query.mockImplementation(async(sql)=>{
   if(sql.startsWith('SELECT * FROM file_uploads'))return{rows:[file]};
   if(sql.includes('FROM cod_cash_remittances'))return{rows:[{in_use:false}]};
   if(sql.includes('FROM customers WHERE profile_photo_url'))return{rows:[{in_use:true}]};
   return{rows:[]};
  });
  await expect(deleteFile(fileId,riderId,['rider'])).rejects.toMatchObject({statusCode:409,code:'FILE_IN_USE'});
  const attachedSql=query.mock.calls.find(([sql])=>sql.includes('FROM customers WHERE profile_photo_url'))[0];
  expect(attachedSql).toContain('FROM product_images WHERE image_url=$2');
  expect(attachedSql).toContain('banner_url=$2');
  expect(query).not.toHaveBeenCalledWith(expect.stringContaining('UPDATE file_uploads'),expect.anything());
 });

 test('prevents URL-based cleanup of images still attached to product listings',async()=>{
  query.mockImplementation(async(sql)=>{
   if(sql.startsWith('SELECT * FROM file_uploads'))return{rows:[file]};
   if(sql.includes('FROM cod_cash_remittances'))return{rows:[{in_use:false}]};
   if(sql.includes('AS product_ref'))return{rows:[{product_ref:true}]};
   return{rows:[]};
  });
  await expect(deleteFileByUrl(file.file_url,riderId)).resolves.toMatchObject({deleted:false,reason:'STILL_IN_USE'});
  const refsSql=query.mock.calls.find(([sql])=>sql.includes('AS product_ref'))[0];
  expect(refsSql).toContain('EXISTS(SELECT 1 FROM product_images WHERE image_url=$1)');
  expect(query).not.toHaveBeenCalledWith(expect.stringContaining('UPDATE file_uploads'),expect.anything());
 });

 test('removes a customer photo using a locked read and atomic profile detach',async()=>{
  query.mockImplementation(async(sql)=>{
   if(sql.includes('SELECT profile_photo_url FROM customers'))return{rows:[{profile_photo_url:file.file_url}]};
   if(sql.startsWith('SELECT * FROM file_uploads'))return{rows:[]};
   return{rows:[]};
  });
  await expect(removeProfilePhoto(riderId)).resolves.toMatchObject({removed:true,profilePhotoUrl:null});
  expect(query).toHaveBeenCalledWith(expect.stringContaining('SELECT profile_photo_url FROM customers WHERE user_id=$1 FOR UPDATE'),[riderId]);
  expect(query).toHaveBeenCalledWith(expect.stringContaining('UPDATE customers SET profile_photo_url=NULL WHERE user_id=$1'),[riderId]);
 });

 test('allows deletion of an unreferenced database-backed file',async()=>{
  query.mockImplementation(async(sql)=>{
   if(sql.startsWith('SELECT * FROM file_uploads'))return{rows:[file]};
   if(sql.includes('FROM cod_cash_remittances'))return{rows:[{in_use:false}]};
   return{rows:[]};
  });
  await expect(deleteFile(fileId,riderId,['rider'])).resolves.toMatchObject({deleted:true,id:fileId});
  expect(query).toHaveBeenCalledWith(expect.stringContaining('UPDATE file_uploads'),[fileId]);
 });
});

describe('vendor and rider onboarding uploads',()=>{
 const previous={storage:process.env.STORAGE_PROVIDER,node:process.env.NODE_ENV,render:process.env.RENDER,api:process.env.API_PUBLIC_URL};
 beforeEach(()=>{
  process.env.STORAGE_PROVIDER='database';
  process.env.NODE_ENV='production';
  process.env.RENDER='true';
  process.env.API_PUBLIC_URL='https://api.marketlink.test';
 });
 afterAll(()=>{
  if(previous.storage===undefined)delete process.env.STORAGE_PROVIDER;else process.env.STORAGE_PROVIDER=previous.storage;
  if(previous.node===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=previous.node;
  if(previous.render===undefined)delete process.env.RENDER;else process.env.RENDER=previous.render;
  if(previous.api===undefined)delete process.env.API_PUBLIC_URL;else process.env.API_PUBLIC_URL=previous.api;
 });
 test('stores a vendor logo in the durable database fallback and serves its public image URL',async()=>{
  const logo=Buffer.alloc(24);
  Buffer.from([137,80,78,71,13,10,26,10]).copy(logo,0);
  logo.write('IHDR',12,'ascii');logo.writeUInt32BE(512,16);logo.writeUInt32BE(512,20);
  query.mockImplementation(async(sql,params)=>{
   if(sql.includes('INSERT INTO file_uploads'))return{rows:[{id:params[0],uploaded_by:params[1],file_url:params[2],file_type:params[3],purpose:params[4],content_bytes:params[6],content_type:params[7],storage_backend:params[8]}]};
   if(sql.includes('FROM file_uploads WHERE id=$1 AND deleted_at IS NULL LIMIT 1'))return{rows:[{id:params[0],uploaded_by:customerId,purpose:'profile-photo',file_type:'image',deleted_at:null,file_url:'https://api.marketlink.test/api/v1/uploads/'+params[0]+'/profile-content'}]};
   if(sql.includes('SELECT f.content_bytes'))return{rows:[{content_bytes:logo,content_type:'image/png',purpose:'vendor-logo',file_type:'image',public_linked:true}]};
   return{rows:[]};
  });
  const file={mimetype:'image/png',size:logo.length,buffer:logo,originalname:'shop-logo.png'};
  const result=await upload(file,'vendor-logo',riderId);
  expect(result.url).toContain('/api/v1/uploads/');
  expect(result.url.endsWith('/profile-content')).toBe(true);
  expect(result.record.storage_backend).toBe('database');
  const image=await getPublicProfileContent(result.record.id);
  expect(image).toMatchObject({contentType:'image/png'});
  expect(image.buffer.toString()).toBe(logo.toString());
 });
 test('stores vendor shop verification photos privately while keeping logo purpose separate',async()=>{
  const shop=Buffer.alloc(24);
  Buffer.from([137,80,78,71,13,10,26,10]).copy(shop,0);
  shop.write('IHDR',12,'ascii');shop.writeUInt32BE(512,16);shop.writeUInt32BE(512,20);
  query.mockImplementation(async(sql,params=[])=>{
   if(sql.includes('INSERT INTO file_uploads'))return{rows:[{id:params[0],uploaded_by:params[1],file_url:params[2],file_type:params[3],purpose:params[4],content_bytes:params[6],content_type:params[7],storage_backend:params[8]}]};
   if(sql.startsWith('SELECT * FROM file_uploads'))return{rows:[{id:params[0],uploaded_by:riderId,content_bytes:shop,content_type:'image/png',purpose:'vendor-shop-photo',file_type:'image'}]};
   if(sql.includes('SELECT f.content_bytes'))return{rows:[{content_bytes:shop,content_type:'image/png',purpose:'vendor-shop-photo',file_type:'image',public_linked:false}]};
   return{rows:[]};
  });
  const result=await upload({mimetype:'image/png',size:shop.length,buffer:shop,originalname:'shop-front.png'},'vendor-shop-photo',riderId);
  expect(result.url.endsWith('/content')).toBe(true);
  const downloaded=await getFile(result.record.id,riderId,['vendor']);
  expect(downloaded.contentType).toBe('image/png');
  await expect(getPublicProfileContent(result.record.id)).rejects.toMatchObject({statusCode:404,code:'FILE_NOT_FOUND'});
 });

 test('stores rider vehicle photos privately and never serves them from the public image endpoint',async()=>{
  const vehicle=Buffer.alloc(24);
  Buffer.from([137,80,78,71,13,10,26,10]).copy(vehicle,0);
  vehicle.write('IHDR',12,'ascii');vehicle.writeUInt32BE(512,16);vehicle.writeUInt32BE(512,20);
  query.mockImplementation(async(sql,params=[])=>{
   if(sql.includes('INSERT INTO file_uploads'))return{rows:[{id:params[0],uploaded_by:params[1],file_url:params[2],file_type:params[3],purpose:params[4],content_bytes:params[6],content_type:params[7],storage_backend:params[8]}]};
   if(sql.startsWith('SELECT * FROM file_uploads'))return{rows:[{id:params[0],uploaded_by:riderId,content_bytes:vehicle,content_type:'image/png',purpose:'rider-photo',file_type:'image'}]};
   if(sql.includes('SELECT f.content_bytes'))return{rows:[{content_bytes:vehicle,content_type:'image/png',purpose:'rider-photo',file_type:'image',public_linked:false}]};
   return{rows:[]};
  });
  const result=await upload({mimetype:'image/png',size:vehicle.length,buffer:vehicle,originalname:'vehicle.png'},'rider-photo',riderId);
  expect(result.url.endsWith('/content')).toBe(true);
  expect(result.record.storage_backend).toBe('database');
  await expect(getFile(result.record.id,riderId,['rider'])).resolves.toMatchObject({contentType:'image/png'});
  await expect(getPublicProfileContent(result.record.id)).rejects.toMatchObject({statusCode:404,code:'FILE_NOT_FOUND'});
 });

 test('rejects a spoofed browser MIME type before storing content',async()=>{
  query.mockClear();
  const buffer=Buffer.from('not-an-image');
  await expect(upload({mimetype:'image/png',size:buffer.length,buffer,originalname:'fake.png'},'vendor-logo',riderId))
   .rejects.toMatchObject({statusCode:400,code:'INVALID_FILE_SIGNATURE'});
  expect(query).not.toHaveBeenCalled();
 });
 test('rejects a size that does not match the received buffer',async()=>{
  query.mockClear();
  const buffer=Buffer.from([137,80,78,71,13,10,26,10]);
  await expect(upload({mimetype:'image/png',size:buffer.length+3,buffer,originalname:'logo.png'},'vendor-logo',riderId))
   .rejects.toMatchObject({statusCode:400,code:'INVALID_FILE'});
  expect(query).not.toHaveBeenCalled();
 });
 test.each(['vendor-document','rider-document','license-document','affiliate-document'])('%s stays private and can be retrieved by its owner',async purpose=>{
  const pdf=Buffer.from('%PDF-1.7\\nidentity-pdf');
  query.mockImplementation(async(sql,params)=>{
   if(sql.includes('INSERT INTO file_uploads'))return{rows:[{id:params[0],uploaded_by:params[1],file_url:params[2],file_type:params[3],purpose:params[4],content_bytes:params[6],content_type:params[7],storage_backend:params[8]}]};
   if(sql.startsWith('SELECT * FROM file_uploads'))return{rows:[{id:fileId,uploaded_by:riderId,content_bytes:pdf,content_type:'application/pdf',purpose,file_type:'document'}]};
   return{rows:[]};
  });
  const file={mimetype:'application/pdf',size:pdf.length,buffer:pdf,originalname:'identity.pdf'};
  const result=await upload(file,purpose,riderId);
  expect(result.url).toContain('/api/v1/uploads/');
  expect(result.url.endsWith('/content')).toBe(true);
  expect(result.record.storage_backend).toBe('database');
  const downloaded=await getFile(result.record.id,riderId,['rider']);
  expect(downloaded.buffer.toString()).toBe(pdf.toString());
  expect(downloaded.contentType).toBe('application/pdf');
 });

 test('affiliate selfie uploads as a private image and remains owner-readable',async()=>{
  const previous={storage:process.env.STORAGE_PROVIDER,node:process.env.NODE_ENV,render:process.env.RENDER,api:process.env.API_PUBLIC_URL};
  process.env.STORAGE_PROVIDER='database';
  process.env.NODE_ENV='production';
  process.env.RENDER='true';
  process.env.API_PUBLIC_URL='https://api.marketlink.test';
  const png=Buffer.alloc(24);
  Buffer.from([137,80,78,71,13,10,26,10]).copy(png,0);
  png.write('IHDR',12,'ascii');png.writeUInt32BE(512,16);png.writeUInt32BE(512,20);
  query.mockImplementation(async(sql,params=[])=>{
   if(sql.includes('INSERT INTO file_uploads'))return{rows:[{id:params[0],uploaded_by:params[1],file_url:params[2],file_type:params[3],purpose:params[4],content_bytes:params[6],content_type:params[7],storage_backend:params[8]}]};
   if(sql.startsWith('SELECT * FROM file_uploads'))return{rows:[{id:fileId,uploaded_by:riderId,content_bytes:png,content_type:'image/png',purpose:'affiliate-selfie',file_type:'image'}]};
   return{rows:[]};
  });
  try{
   const result=await upload({mimetype:'image/png',size:png.length,buffer:png,originalname:'selfie.png'},'affiliate-selfie',riderId);
   expect(result.record.file_type).toBe('image');
   expect(result.record.purpose).toBe('affiliate-selfie');
   expect(result.url).toContain('/api/v1/uploads/');
   expect(result.url.endsWith('/content')).toBe(true);
   const downloaded=await getFile(result.record.id,riderId,['customer']);
   expect(downloaded.contentType).toBe('image/png');
   expect(downloaded.buffer.toString()).toBe(png.toString());
  }finally{
   for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key==='storage'?'STORAGE_PROVIDER':key==='node'?'NODE_ENV':key==='render'?'RENDER':'API_PUBLIC_URL'];else process.env[key==='storage'?'STORAGE_PROVIDER':key==='node'?'NODE_ENV':key==='render'?'RENDER':'API_PUBLIC_URL']=value;}
  }
 });
});


describe('customer profile photo upload',()=>{
 const previous={storage:process.env.STORAGE_PROVIDER,node:process.env.NODE_ENV,render:process.env.RENDER,api:process.env.API_PUBLIC_URL};
 const customerId='77777777-7777-4777-8777-777777777777';
 const png=Buffer.alloc(24);
 beforeAll(()=>{
  Buffer.from([137,80,78,71,13,10,26,10]).copy(png,0);
  png.write('IHDR',12,'ascii');
  png.writeUInt32BE(512,16);png.writeUInt32BE(512,20);
 });
 beforeEach(()=>{
  jest.clearAllMocks();
  process.env.STORAGE_PROVIDER='database';
  process.env.NODE_ENV='production';
  process.env.RENDER='true';
  process.env.API_PUBLIC_URL='https://api.marketlink.test';
  withTransaction.mockImplementation(async work=>work({query}));
 });
 afterAll(()=>{
  if(previous.storage===undefined)delete process.env.STORAGE_PROVIDER;else process.env.STORAGE_PROVIDER=previous.storage;
  if(previous.node===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=previous.node;
  if(previous.render===undefined)delete process.env.RENDER;else process.env.RENDER=previous.render;
  if(previous.api===undefined)delete process.env.API_PUBLIC_URL;else process.env.API_PUBLIC_URL=previous.api;
 });
 test('uploads the photo, persists its URL on the customer and serves the same image',async()=>{
  query.mockImplementation(async(sql,params=[])=>{
   if(sql.includes('INSERT INTO file_uploads'))return{rows:[{id:params[0],uploaded_by:params[1],file_url:params[2],file_type:params[3],purpose:params[4],content_bytes:params[6],content_type:params[7],storage_backend:params[8]}]};
   if(sql.includes('FROM file_uploads WHERE id=$1 AND deleted_at IS NULL LIMIT 1'))return{rows:[{id:params[0],uploaded_by:customerId,purpose:'profile-photo',file_type:'image',deleted_at:null,file_url:'https://api.marketlink.test/api/v1/uploads/'+params[0]+'/profile-content'}]};
   if(sql.includes('UPDATE customers SET profile_photo_url'))return{rows:[{user_id:customerId}]};
   if(sql.includes('SELECT f.content_bytes'))return{rows:[{content_bytes:png,content_type:'image/png',purpose:'profile-photo',file_type:'image',public_linked:true}]};
   return{rows:[]};
  });
  const result=await uploadProfilePhoto({mimetype:'image/png',size:png.length,buffer:png,originalname:'profile.png'},customerId);
  expect(result.profilePhotoUrl).toBe(result.url);
  expect(result.url).toContain('/api/v1/uploads/');
  expect(result.url.endsWith('/profile-content')).toBe(true);
  expect(query.mock.calls.some(([sql])=>sql.includes('FOR SHARE'))).toBe(true);
  expect(query).toHaveBeenCalledWith(expect.stringContaining('UPDATE customers SET profile_photo_url'),[result.url,customerId]);
  const image=await getPublicProfileContent(result.record.id);
  expect(image.contentType).toBe('image/png');
  expect(image.buffer).toEqual(png);
 });
 test('rejects profile photo upload when the account has no customer profile',async()=>{
  query.mockImplementation(async(sql,params=[])=>{
   if(sql.includes('INSERT INTO file_uploads'))return{rows:[{id:params[0],uploaded_by:params[1],file_url:params[2],file_type:params[3],purpose:params[4],file_size_kb:params[5],content_bytes:params[6],content_type:params[7],storage_backend:params[8]}]};
   if(sql.includes('FROM file_uploads WHERE id=$1 AND deleted_at IS NULL LIMIT 1'))return{rows:[{id:params[0],uploaded_by:customerId,purpose:'profile-photo',file_type:'image',deleted_at:null,file_url:'https://api.marketlink.test/api/v1/uploads/'+params[0]+'/profile-content'}]};
   if(sql.includes('UPDATE customers SET profile_photo_url'))return{rows:[]};
   if(sql.includes('SELECT * FROM file_uploads'))return{rows:[{id:params[0],uploaded_by:customerId,file_url:'https://api.marketlink.test/api/v1/uploads/file/profile-content',storage_backend:'database'}]};
   return{rows:[]};
  });
  await expect(uploadProfilePhoto({mimetype:'image/png',size:png.length,buffer:png,originalname:'profile.png'},customerId))
   .rejects.toMatchObject({statusCode:404,code:'CUSTOMER_NOT_FOUND'});
 });
});

describe('applicant upload ownership validation',()=>{
 beforeEach(()=>jest.clearAllMocks());
 test('accepts a file owned by the applicant and with the expected KYC purpose',async()=>{
  query.mockResolvedValueOnce({rows:[{id:fileId,uploaded_by:riderId,purpose:'rider-document',file_type:'document',file_url:file.file_url}]});
  const result=await assertOwnedUploadReference(file.file_url,riderId,'rider-document','document','Rider identity document');
  expect(result).toMatchObject({id:fileId,uploaded_by:riderId,purpose:'rider-document'});
  expect(query.mock.calls[0][1]).toEqual([fileId]);
 });
 test('rejects a file belonging to another account',async()=>{
  query.mockResolvedValueOnce({rows:[{id:fileId,uploaded_by:'another-user',purpose:'rider-document',file_type:'document'}]});
  await expect(assertOwnedUploadReference(file.file_url,riderId,'rider-document','document','Rider identity document')).rejects.toMatchObject({statusCode:403,code:'UPLOAD_NOT_OWNED'});
 });
 test('rejects an image used as an identity document',async()=>{
  query.mockResolvedValueOnce({rows:[{id:fileId,uploaded_by:riderId,purpose:'rider-photo',file_type:'image'}]});
  await expect(assertOwnedUploadReference(file.file_url,riderId,'rider-document','document','Rider identity document')).rejects.toMatchObject({statusCode:400,code:'UPLOAD_PURPOSE_MISMATCH'});
 });
});

describe('scoped moderator access to private KYC files',()=>{
 beforeEach(()=>{jest.clearAllMocks();withTransaction.mockImplementation(async work=>work({query}));});

 test('allows a moderator to read only a vendor KYC file linked to a vendor record',async()=>{
  const vendorFile={...file,purpose:'vendor-document',content_bytes:Buffer.from('%PDF-test'),content_type:'application/pdf'};
  query.mockImplementation(async(sql)=>{
   if(sql.startsWith('SELECT * FROM file_uploads'))return{rows:[vendorFile]};
   if(sql.includes('FROM vendors v WHERE'))return{rows:[{in_use:true}]};
   return{rows:[]};
  });
  await expect(getFile(fileId,'moderator-user',['moderator']))
   .resolves.toMatchObject({contentType:'application/pdf'});
 });

 test.each([
  ['vendor-shop-photo','FROM vendors v WHERE'],
  ['rider-photo','FROM riders r WHERE']
 ])('allows moderator to view only an attached %s application photo',async(purpose,expectedSql)=>{
  const photoFile={...file,purpose,content_bytes:Buffer.from('image-bytes'),content_type:'image/jpeg',file_type:'image'};
  query.mockImplementation(async(sql)=>{
   if(sql.startsWith('SELECT * FROM file_uploads'))return{rows:[photoFile]};
   if(sql.includes(expectedSql))return{rows:[{in_use:true}]};
   return{rows:[]};
  });
  await expect(getFile(fileId,'moderator-user',['moderator']))
   .resolves.toMatchObject({contentType:'image/jpeg'});
 });
 test.each([
  ['vendor-logo','FROM vendors v WHERE'],
  ['rider-photo','FROM riders r WHERE']
 ])('denies moderator access to an unattached %s photo',async(purpose,expectedSql)=>{
  const photoFile={...file,purpose,content_bytes:Buffer.from('image-bytes'),content_type:'image/jpeg',file_type:'image'};
  query.mockImplementation(async(sql)=>{
   if(sql.startsWith('SELECT * FROM file_uploads'))return{rows:[photoFile]};
   if(sql.includes(expectedSql))return{rows:[{in_use:false}]};
   return{rows:[]};
  });
  await expect(getFile(fileId,'moderator-user',['moderator']))
   .rejects.toMatchObject({statusCode:403,code:'FORBIDDEN'});
 });

 test('denies moderator access to affiliate marketer KYC documents',async()=>{
  const affiliateFile={...file,purpose:'affiliate-document',content_bytes:Buffer.from('%PDF-test')};
  query.mockImplementation(async(sql)=>{
   if(sql.startsWith('SELECT * FROM file_uploads'))return{rows:[affiliateFile]};
   return{rows:[]};
  });
  await expect(getFile(fileId,'moderator-user',['moderator']))
   .rejects.toMatchObject({statusCode:403,code:'FORBIDDEN'});
 });

 test('denies moderator access to vendor KYC files not linked to a vendor or rider record',async()=>{
  const orphanFile={...file,purpose:'vendor-document',content_bytes:Buffer.from('%PDF-test')};
  query.mockImplementation(async(sql)=>{
   if(sql.startsWith('SELECT * FROM file_uploads'))return{rows:[orphanFile]};
   if(sql.includes('FROM vendors v WHERE'))return{rows:[{in_use:false}]};
   return{rows:[]};
  });
  await expect(getFile(fileId,'moderator-user',['moderator']))
   .rejects.toMatchObject({statusCode:403,code:'FORBIDDEN'});
 });

 test('does not allow a moderator to delete another users KYC file',async()=>{
  const vendorFile={...file,purpose:'vendor-document'};
  query.mockImplementation(async(sql)=>{
   if(sql.startsWith('SELECT * FROM file_uploads'))return{rows:[vendorFile]};
   return{rows:[]};
  });
  await expect(deleteFile(fileId,'moderator-user',['moderator']))
   .rejects.toMatchObject({statusCode:403,code:'FORBIDDEN'});
 });
});


describe('public image URL linkage enforcement',()=>{
 beforeEach(()=>jest.clearAllMocks());
 test.each(['vendor-logo','vendor-shop-photo','banner','profile-photo','product-image','rider-photo','vendor-document'])(
  'rejects an image with purpose %s when it is not attached to a public record',async purpose=>{
   query.mockResolvedValueOnce({rows:[{content_bytes:Buffer.from('image'),content_type:'image/jpeg',purpose,file_type:'image',public_linked:false}]});
   await expect(getPublicProfileContent(fileId)).rejects.toMatchObject({statusCode:404,code:'FILE_NOT_FOUND'});
  });
 test('rejects an unlinked private vendor shop photo from the public image endpoint',async()=>{
  query.mockResolvedValueOnce({rows:[{content_bytes:Buffer.from('private'),content_type:'image/jpeg',purpose:'vendor-logo',file_type:'image',public_linked:false}]});
  await expect(getPublicProfileContent(fileId)).rejects.toMatchObject({statusCode:404,code:'FILE_NOT_FOUND'});
 });
});

describe('role image clarity validation',()=>{
  function png(width,height){
    const buffer=Buffer.alloc(24);
    Buffer.from([137,80,78,71,13,10,26,10]).copy(buffer,0);
    buffer.write('IHDR',12,'ascii');buffer.writeUInt32BE(width,16);buffer.writeUInt32BE(height,20);
    return {mimetype:'image/png',size:buffer.length,buffer,originalname:'test.png'};
  }
  function webpVP8X(width,height){
    const buffer=Buffer.alloc(30);
    buffer.write('RIFF',0,'ascii');buffer.writeUInt32LE(22,4);buffer.write('WEBP',8,'ascii');
    buffer.write('VP8X',12,'ascii');buffer.writeUInt32LE(10,16);
    buffer.writeUIntLE(width-1,24,3);buffer.writeUIntLE(height-1,27,3);
    return {mimetype:'image/webp',size:buffer.length,buffer,originalname:'test.webp'};
  }
  function expectCode(callback,code){
    let thrown=null;try{callback();}catch(error){thrown=error;}
    expect(thrown).toMatchObject({code:code});
  }
  test('requires product photos to be at least 600 by 600 pixels',()=>{
    expect(()=>validateFile(png(600,600),'product-image')).not.toThrow();
    expectCode(()=>validateFile(png(599,800),'product-image'),'IMAGE_DIMENSIONS_TOO_SMALL');
  });
  test('accepts clear WebP product images and reads their dimensions',()=>{
    expect(()=>validateFile(webpVP8X(1200,900),'product-image')).not.toThrow();
  });
  test('requires a sufficiently large vendor logo without forcing a square aspect ratio',()=>{
    expect(()=>validateFile(png(1200,320),'vendor-logo')).not.toThrow();
    expectCode(()=>validateFile(png(1200,220),'vendor-logo'),'IMAGE_DIMENSIONS_TOO_SMALL');
  });
  test('fails closed instead of placing private vendor shop photos in public local storage',async()=>{
    const previous={storage:process.env.STORAGE_PROVIDER,node:process.env.NODE_ENV,render:process.env.RENDER};
    process.env.STORAGE_PROVIDER='local';process.env.NODE_ENV='test';delete process.env.RENDER;
    try{
      const photo=png(512,512);
      await expect(upload(photo,'vendor-shop-photo',riderId)).rejects.toMatchObject({statusCode:503,code:'PRIVATE_STORAGE_NOT_CONFIGURED'});
    }finally{
      if(previous.storage===undefined)delete process.env.STORAGE_PROVIDER;else process.env.STORAGE_PROVIDER=previous.storage;
      if(previous.node===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=previous.node;
      if(previous.render===undefined)delete process.env.RENDER;else process.env.RENDER=previous.render;
    }
  });
  test('requires private vendor shop photos to be at least 512 by 512 pixels',()=>{
    expect(()=>validateFile(png(512,512),'vendor-shop-photo')).not.toThrow();
    expectCode(()=>validateFile(png(400,600),'vendor-shop-photo'),'IMAGE_DIMENSIONS_TOO_SMALL');
  });
  test('requires rider photos to be at least 512 by 512 pixels',()=>{
    expect(()=>validateFile(png(512,512),'rider-photo')).not.toThrow();
    expectCode(()=>validateFile(png(400,600),'rider-photo'),'IMAGE_DIMENSIONS_TOO_SMALL');
  });
  test('does not allow animated GIF files for product photos',()=>{
    const gif=Buffer.from('GIF89a');
    expectCode(()=>validateFile({mimetype:'image/gif',size:gif.length,buffer:gif},'product-image'),'INVALID_FILE_TYPE');
  });
});
