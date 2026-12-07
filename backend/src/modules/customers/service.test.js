jest.mock('../../config/db',()=>({query:jest.fn(),withTransaction:jest.fn()}));
jest.mock('../../utils/logger',()=>({info:jest.fn(),warn:jest.fn(),error:jest.fn()}));

const {query,withTransaction}=require('../../config/db');
const {getProfile,updateProfile,addAddress,updateAddress,getWishlist}=require('./service');

describe('customer profile photo persistence',()=>{
 const customerId='77777777-7777-4777-8777-777777777777';
 beforeEach(()=>jest.clearAllMocks());
 test('returns the persisted profile photo URL from the authenticated customer profile query',async()=>{
  const photoUrl='https://api.marketlink.test/api/v1/uploads/66666666-6666-4666-8666-666666666666/profile-content';
  query.mockResolvedValueOnce({rows:[{user_id:customerId,profile_photo_url:photoUrl}]});
  const result=await getProfile(customerId);
  expect(result.profile_photo_url).toBe(photoUrl);
  expect(query.mock.calls[0][0]).toContain('SELECT c.*');
  expect(query.mock.calls[0][1]).toEqual([customerId]);
 });

 test('validates and share-locks an owned profile-photo upload in the profile update transaction',async()=>{
  const photoUrl='https://api.marketlink.test/api/v1/uploads/66666666-6666-4666-8666-666666666666/profile-content';
  const clientQuery=jest.fn()
   .mockResolvedValueOnce({rows:[{id:'66666666-6666-4666-8666-666666666666',uploaded_by:customerId,purpose:'profile-photo',file_type:'image',deleted_at:null,file_url:photoUrl}]})
   .mockResolvedValueOnce({rows:[]});
  withTransaction.mockImplementation(callback=>callback({query:clientQuery}));
  query.mockResolvedValueOnce({rows:[{user_id:customerId,profile_photo_url:photoUrl}]});
  await updateProfile(customerId,{profilePhotoUrl:photoUrl});
  expect(clientQuery.mock.calls[0][0]).toContain('FROM file_uploads WHERE id=$1 AND deleted_at IS NULL LIMIT 1 FOR SHARE');
  expect(clientQuery.mock.calls[1][0]).toContain('UPDATE customers SET profile_photo_url');
  expect(clientQuery.mock.calls[1][1]).toEqual([photoUrl,customerId]);
 });
 test('rejects a profile-photo upload owned by another account before changing the profile',async()=>{
  const photoUrl='https://api.marketlink.test/api/v1/uploads/66666666-6666-4666-8666-666666666666/profile-content';
  const clientQuery=jest.fn().mockResolvedValueOnce({rows:[{id:'66666666-6666-4666-8666-666666666666',uploaded_by:'99999999-9999-4999-8999-999999999999',purpose:'profile-photo',file_type:'image',deleted_at:null,file_url:photoUrl}]});
  withTransaction.mockImplementation(callback=>callback({query:clientQuery}));
  await expect(updateProfile(customerId,{profilePhotoUrl:photoUrl})).rejects.toMatchObject({statusCode:403,code:'UPLOAD_NOT_OWNED'});
  expect(clientQuery).toHaveBeenCalledTimes(1);
 });
 test('rejects wrong-purpose and non-image uploads as customer profile photos',async()=>{
  const photoUrl='https://api.marketlink.test/api/v1/uploads/66666666-6666-4666-8666-666666666666/profile-content';
  for (const upload of [
   {uploaded_by:customerId,purpose:'vendor-logo',file_type:'image'},
   {uploaded_by:customerId,purpose:'profile-photo',file_type:'document'},
  ]) {
   const clientQuery=jest.fn().mockResolvedValueOnce({rows:[{id:'66666666-6666-4666-8666-666666666666',...upload,deleted_at:null,file_url:photoUrl}]});
   withTransaction.mockImplementation(callback=>callback({query:clientQuery}));
   await expect(updateProfile(customerId,{profilePhotoUrl:photoUrl})).rejects.toMatchObject({statusCode:400});
   expect(clientQuery).toHaveBeenCalledTimes(1);
  }
 });

});

describe('customer wishlist price privacy',()=>{
 const customerId='77777777-7777-4777-8777-777777777777';
 beforeEach(()=>jest.clearAllMocks());
 test('returns Admin-effective price without vendor raw price or override audit metadata',async()=>{
  query.mockResolvedValueOnce({rows:[{product_id:'product-1',name:'Rice',price:'125.00'}]});
  const result=await getWishlist(customerId,{page:1,limit:20});
  expect(result[0]).toMatchObject({price:'125.00'});
  expect(result[0]).not.toHaveProperty('vendor_listed_price');
  const sql=query.mock.calls[0][0];
  expect(sql).toContain('CASE WHEN p.admin_price_override_enabled THEN p.admin_price_override ELSE p.price END AS price');
  expect(sql).not.toContain('p.price AS vendor_listed_price');
  expect(sql).not.toContain('admin_price_override_note');
 });
});

describe('customer saved delivery addresses',()=>{
 const customerId='77777777-7777-4777-8777-777777777777';
 const addressId='88888888-8888-4888-8888-888888888888';
 let clientQuery;
 beforeEach(()=>{
  jest.clearAllMocks();
  clientQuery=jest.fn();
  withTransaction.mockImplementation(callback=>callback({query:clientQuery}));
 });
 test('saves the selected Gambian place pin and preserves a valid zero coordinate',async()=>{
  const saved={id:addressId,customer_id:customerId,full_address:'Banjul, The Gambia',latitude:'0',longitude:'-16.58',is_default:true};
  clientQuery
   .mockResolvedValueOnce({rows:[{user_id:customerId}]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[saved]});
  const result=await addAddress(customerId,{
   label:'Home',fullAddress:'Banjul, The Gambia',area:'Banjul',
   latitude:0,longitude:-16.58,isDefault:true
  });
  expect(result).toEqual(saved);
  expect(clientQuery.mock.calls[0][0]).toContain('FROM customers WHERE user_id = $1 FOR UPDATE');
  expect(clientQuery.mock.calls[1][0]).toContain('SET is_default = FALSE');
  expect(clientQuery.mock.calls[2][0]).toContain('latitude, longitude, is_default');
  expect(clientQuery.mock.calls[2][1]).toEqual([customerId,'Home','Banjul, The Gambia','Banjul',0,-16.58,true]);
 });
 test('updates a saved delivery address pin only for the authenticated customer owner',async()=>{
  const updated={id:addressId,customer_id:customerId,latitude:'13.27',longitude:'-16.65'};
  clientQuery
   .mockResolvedValueOnce({rows:[{user_id:customerId}]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[updated]});
  const result=await updateAddress(customerId,addressId,{latitude:13.27,longitude:-16.65,isDefault:true});
  expect(result).toEqual(updated);
  expect(clientQuery.mock.calls[0][0]).toContain('FROM customers WHERE user_id = $1 FOR UPDATE');
  expect(clientQuery.mock.calls[1][0]).toContain('SET is_default = FALSE');
  expect(clientQuery.mock.calls[2][0]).toContain('WHERE id = $4 AND customer_id = $5 RETURNING *');
  expect(clientQuery.mock.calls[2][1]).toEqual([13.27,-16.65,true,addressId,customerId]);
 });
 test('does not change a different customer’s saved address',async()=>{
  clientQuery.mockResolvedValueOnce({rows:[]});
  await expect(updateAddress(customerId,addressId,{latitude:13.27,longitude:-16.65}))
   .rejects.toMatchObject({statusCode:404,code:'ADDRESS_NOT_FOUND'});
 });

 test('rejects a latitude without a longitude before writing',async()=>{
  await expect(addAddress(customerId,{fullAddress:'Banjul',latitude:13.45}))
   .rejects.toMatchObject({statusCode:400,code:'INCOMPLETE_COORDINATES'});
  expect(clientQuery).not.toHaveBeenCalled();
 });

 test('rejects partial coordinate edits without changing the saved pin',async()=>{
  await expect(updateAddress(customerId,addressId,{latitude:13.45}))
   .rejects.toMatchObject({statusCode:400,code:'INCOMPLETE_COORDINATES'});
  expect(clientQuery).not.toHaveBeenCalled();
 });

 test('locks the customer row before changing the default address',async()=>{
  clientQuery
   .mockResolvedValueOnce({rows:[{user_id:customerId}]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[{id:addressId,customer_id:customerId,is_default:true}]});
  await addAddress(customerId,{fullAddress:'Serrekunda',isDefault:true});
  expect(clientQuery.mock.calls[0][0]).toContain('FOR UPDATE');
 });
});
