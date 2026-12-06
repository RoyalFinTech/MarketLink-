jest.mock('../../config/db',()=>({query:jest.fn(),withTransaction:jest.fn()}));
jest.mock('../../utils/logger',()=>({info:jest.fn(),warn:jest.fn(),error:jest.fn()}));
jest.mock('../uploads/service',()=>({assertOwnedUploadReference:jest.fn().mockResolvedValue(true)}));

const {query,withTransaction}=require('../../config/db');
const {assertOwnedUploadReference}=require('../uploads/service');
const {register,approve,updateProfile,requestCorrection}=require('./service');

describe('vendor application registration and approval',()=>{
 const userId='22222222-2222-4222-8222-222222222222';
 const adminId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 let clientQuery;
 beforeEach(()=>{
  jest.clearAllMocks();
  clientQuery=jest.fn();
  withTransaction.mockImplementation(callback=>callback({query:clientQuery}));
 });
 test('stores a pending vendor application, assigns the role, creates a wallet and alerts admins',async()=>{
  query
   .mockResolvedValueOnce({rows:[{name:'Groceries',parent_name:'Food'}]})
   .mockResolvedValueOnce({rows:[]});
  clientQuery
   .mockResolvedValueOnce({rows:[]}) // shared approval-settings lock
   .mockResolvedValueOnce({rows:[]}) // central controls default OFF
   .mockResolvedValueOnce({rows:[{user_id:userId,kyc_status:'pending'}]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[]});
  const result=await register(userId,{
   businessName:'Bakoteh Fresh Shop',businessCategory:'Groceries',businessAddress:'Bakoteh, Kanifing Municipality',
   phone:'+220871234567',whatsappNumber:'+220831234567',
   socialLinks:{facebook:'https://facebook.com/bakotehshop',whatsapp:'https://wa.me/220831234567'},
   idDocumentUrl:'https://api.marketlink.test/id.pdf',shopPhotoUrl:'https://api.marketlink.test/shop.jpg',
   latitude:13.43313,longitude:-16.69101
  });
  expect(result).toMatchObject({user_id:userId,kyc_status:'pending'});
  expect(assertOwnedUploadReference).toHaveBeenCalledWith('https://api.marketlink.test/id.pdf',userId,'vendor-document','document','Vendor identity document',expect.any(Object));
  expect(assertOwnedUploadReference).toHaveBeenCalledWith('https://api.marketlink.test/shop.jpg',userId,'vendor-shop-photo','image','Vendor shop photo',expect.any(Object));
  expect(clientQuery.mock.calls[2][0]).toContain("VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,'pending')");
  expect(clientQuery.mock.calls[2][1]).toContain('+220871234567');
  expect(clientQuery.mock.calls[2][1]).toContain('+220831234567');
  expect(clientQuery.mock.calls[2][1]).toContain(13.43313);
  expect(JSON.parse(clientQuery.mock.calls[2][1][19])).toEqual({facebook:'https://facebook.com/bakotehshop',whatsapp:'https://wa.me/220831234567'});
  expect(clientQuery.mock.calls[3][0]).toContain("name = 'vendor'");
  expect(clientQuery.mock.calls[4][0]).toContain('INSERT INTO wallets');
  expect(clientQuery.mock.calls[5][0]).toContain('vendor_application_submitted');
  expect(clientQuery.mock.calls[5][0]).toContain("r.name IN ('admin','super_admin','moderator')");
 });
 test('blocks duplicate vendor applications for the same account',async()=>{
  query.mockResolvedValueOnce({rows:[{user_id:userId}]});
  await expect(register(userId,{businessName:'Another Shop',phone:'+220871234567'}))
   .rejects.toMatchObject({statusCode:409,code:'VENDOR_EXISTS'});
  expect(withTransaction).not.toHaveBeenCalled();
 });
 test('vendor profile update locks the application and binds fields and owner ID',async()=>{
  clientQuery.mockResolvedValueOnce({rows:[{user_id:userId,kyc_status:'pending'}]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[{user_id:userId,whatsapp_number:'+220831234567'}]});
  const result=await updateProfile(userId,{whatsappNumber:'+220831234567'});
  expect(result.whatsapp_number).toBe('+220831234567');
  expect(withTransaction).toHaveBeenCalledTimes(1);
  expect(clientQuery.mock.calls[0][0]).toContain('FOR UPDATE');
  expect(clientQuery.mock.calls[2][0]).toContain('whatsapp_number = $1 WHERE user_id=$2 RETURNING *');
  expect(clientQuery.mock.calls[2][1]).toEqual(['+220831234567',userId]);
 });
 test('vendor self-service cannot change the global marketplace commission',async()=>{
  await expect(updateProfile(userId,{commissionPct:3.5})).rejects.toMatchObject({statusCode:400,code:'VALIDATION_ERROR'});
  expect(query).not.toHaveBeenCalled();
 });
 test('admin approval changes KYC state, notifies the vendor and writes an audit entry',async()=>{
  const before={user_id:userId,kyc_status:'pending'};
  const updated={user_id:userId,kyc_status:'approved'};
  clientQuery.mockResolvedValueOnce({rows:[before]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[updated]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[]});
  const result=await approve(userId,{id:adminId,role:'admin',meta:{}},'Documents reviewed');
  expect(result).toEqual(updated);
  expect(withTransaction).toHaveBeenCalledTimes(1);
  expect(clientQuery.mock.calls[0][0]).toContain('FOR UPDATE');
  expect(clientQuery.mock.calls[1][0]).toContain("action IN ('vendor.correction_requested','vendor.correction_resubmitted')");
  expect(clientQuery.mock.calls[2][0]).toContain("kyc_status='approved'");
  expect(clientQuery.mock.calls[3][0]).toContain('vendor_approved');
  expect(clientQuery.mock.calls[4][0]).toContain('vendor.approved');
 });
 test('records vendor correction request, notification and audit atomically',async()=>{
  const before={user_id:userId,kyc_status:'pending'};const updated={...before,kyc_notes:'Upload a clearer identity document'};
  clientQuery.mockResolvedValueOnce({rows:[before]}).mockResolvedValueOnce({rows:[updated]}).mockResolvedValueOnce({rows:[]}).mockResolvedValueOnce({rows:[]});
  const result=await requestCorrection(userId,{id:adminId,role:'admin',meta:{ip:'127.0.0.1',ua:'test'}},'Upload a clearer identity document',['id_document_url']);
  expect(result).toEqual(updated);expect(withTransaction).toHaveBeenCalledTimes(1);
  expect(clientQuery.mock.calls[0][0]).toContain('FOR UPDATE');
  expect(clientQuery.mock.calls[2][0]).toContain('vendor_correction_requested');
  expect(clientQuery.mock.calls[3][0]).toContain('vendor.correction_requested');
  expect(JSON.parse(clientQuery.mock.calls[3][1][3])._correction_required_documents).toEqual(['id_document_url']);
 });
 test('marks a vendor correction resubmitted when only the specifically requested document is replaced',async()=>{
  const baseline={id_document_url:'old-id',shop_photo_url:'old-shop',_correction_required_documents:['id_document_url']};
  const pending={user_id:userId,kyc_status:'pending',id_document_url:'old-id',shop_photo_url:'old-shop'};
  clientQuery.mockResolvedValueOnce({rows:[pending]}).mockResolvedValueOnce({rows:[{action:'vendor.correction_requested',before_data:baseline}]})
   .mockResolvedValueOnce({rows:[{...pending,id_document_url:'new-id'}]}).mockResolvedValueOnce({rows:[]});
  const result=await updateProfile(userId,{idDocumentUrl:'https://api.marketlink.test/new-id.pdf'});
  expect(result.id_document_url).toBe('new-id');
  expect(clientQuery.mock.calls[3][0]).toContain('vendor.correction_resubmitted');
  expect(JSON.parse(clientQuery.mock.calls[3][1][2]).documentsUpdated).toEqual(['id_document_url']);
 });
 test('blocks Admin approval until a requested vendor correction is resubmitted',async()=>{
  clientQuery.mockResolvedValueOnce({rows:[{user_id:userId,kyc_status:'pending'}]})
   .mockResolvedValueOnce({rows:[{action:'vendor.correction_requested'}]});
  await expect(approve(userId,{id:adminId,role:'admin',meta:{}},'Documents reviewed')).rejects.toMatchObject({statusCode:409,code:'KYC_CORRECTION_NOT_RESUBMITTED'});
  expect(withTransaction).toHaveBeenCalledTimes(1);
  expect(clientQuery).toHaveBeenCalledTimes(2);
  expect(clientQuery.mock.calls[0][0]).toContain('FOR UPDATE');
  expect(clientQuery.mock.calls[1][0]).toContain("ORDER BY created_at DESC,id DESC LIMIT 1");
 });
 test('auto-approves a vendor only when the switch is ON and every screening check passes',async()=>{
  query.mockResolvedValueOnce({rows:[{name:'Groceries',parent_name:'Food'}]}).mockResolvedValueOnce({rows:[]});
  clientQuery
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[{value:{vendorAutoApprove:true}}]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[{user_id:userId,kyc_status:'pending'}]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[{user_id:userId,kyc_status:'approved'}]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[]});
  const result=await register(userId,{
   businessName:'Bakoteh Fresh Shop',businessCategory:'Groceries',businessAddress:'Bakoteh, Kanifing Municipality',
   phone:'+220871234567',nationalId:'GM-ID-12345',
   idDocumentUrl:'https://api.marketlink.test/id.pdf',shopPhotoUrl:'https://api.marketlink.test/shop.jpg'
  });
  expect(result.kyc_status).toBe('approved');
  expect(clientQuery.mock.calls[6][0]).toContain("SET kyc_status='approved'");
  expect(clientQuery.mock.calls[7][0]).toContain('vendor_approved');
  expect(clientQuery.mock.calls[8][0]).toContain('vendor.auto_approved');
 });

 test('keeps a vendor pending when auto-approval is ON but identity evidence is missing',async()=>{
  query.mockResolvedValueOnce({rows:[{name:'Groceries',parent_name:'Food'}]}).mockResolvedValueOnce({rows:[]});
  clientQuery
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[{value:{vendorAutoApprove:true}}]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[{user_id:userId,kyc_status:'pending'}]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[]});
  const result=await register(userId,{
   businessName:'Bakoteh Fresh Shop',businessCategory:'Groceries',businessAddress:'Bakoteh, Kanifing Municipality',
   phone:'+220871234567',nationalId:'GM-ID-12345',shopPhotoUrl:'https://api.marketlink.test/shop.jpg'
  });
  expect(result.kyc_status).toBe('pending');
  expect(clientQuery.mock.calls.some(([sql])=>/SET kyc_status='approved'/i.test(sql))).toBe(false);
  expect(clientQuery.mock.calls[6][0]).toContain('vendor_application_submitted');
 });

 test('does not mark a vendor correction resubmitted until all replacement documents are uploaded',async()=>{
  const baseline={id_document_url:'old-id',shop_photo_url:'old-shop'};
  const pending={user_id:userId,kyc_status:'pending',...baseline};
  clientQuery
   .mockResolvedValueOnce({rows:[pending]}).mockResolvedValueOnce({rows:[{action:'vendor.correction_requested',before_data:baseline}]})
   .mockResolvedValueOnce({rows:[{...pending,id_document_url:'new-id'}]})
   .mockResolvedValueOnce({rows:[{...pending,id_document_url:'new-id'}]}).mockResolvedValueOnce({rows:[{action:'vendor.correction_requested',before_data:baseline}]})
   .mockResolvedValueOnce({rows:[{...pending,id_document_url:'new-id',shop_photo_url:'new-shop'}]})
   .mockResolvedValueOnce({rows:[]});
  await updateProfile(userId,{idDocumentUrl:'https://api.marketlink.test/new-id.pdf'});
  expect(clientQuery.mock.calls[2][0]).toContain('UPDATE vendors SET id_document_url = $1');
  expect(clientQuery.mock.calls[2][0]).not.toContain('vendor.correction_resubmitted');
  const result=await updateProfile(userId,{shopPhotoUrl:'https://api.marketlink.test/new-shop.jpg'});
  expect(result).toMatchObject({kyc_status:'pending',id_document_url:'new-id',shop_photo_url:'new-shop'});
  expect(assertOwnedUploadReference).toHaveBeenCalledWith('https://api.marketlink.test/new-id.pdf',userId,'vendor-document','document','Vendor identity document',expect.any(Object));
  expect(assertOwnedUploadReference).toHaveBeenCalledWith('https://api.marketlink.test/new-shop.jpg',userId,'vendor-shop-photo','image','Vendor shop photo',expect.any(Object));
  expect(clientQuery.mock.calls[6][0]).toContain('vendor.correction_resubmitted');
 });

});
