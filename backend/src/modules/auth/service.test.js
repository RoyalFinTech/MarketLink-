jest.mock('../../config/db',()=>({query:jest.fn(),withTransaction:jest.fn()}));
jest.mock('../../utils/logger',()=>({info:jest.fn(),warn:jest.fn(),error:jest.fn()}));
jest.mock('../notifications/service',()=>({sendSms:jest.fn()}));
const {query,withTransaction}=require('../../config/db'),notifications=require('../notifications/service');
const bcrypt=require('bcryptjs');
const jwt=require('jsonwebtoken');
const {registerInitiate,registerComplete,requestPinReset,refreshAccessToken,login}=require('./service');
describe('Affiliate Marketer phone and PIN login',()=>{
 const oldEnv={...process.env};
 beforeEach(()=>{
  jest.clearAllMocks();
  process.env.JWT_ACCESS_SECRET='marketlink-test-access-secret';
  process.env.JWT_REFRESH_SECRET='marketlink-test-refresh-secret';
  process.env.JWT_ACCESS_EXPIRES_IN='15m';
 });
 afterAll(()=>{process.env=oldEnv;});
 test('returns the approved Affiliate Marketer role and affiliate code after a nine-digit phone and four-digit PIN login',async()=>{
  const pinHash=await bcrypt.hash('4826',8);
  query.mockImplementation(async(sql)=>{
   if(sql.startsWith('SELECT u.id,u.full_name,u.phone,u.pin_hash'))return{rows:[{
    id:'affiliate-user',full_name:'Approved Marketer',phone:'+220871234567',pin_hash:pinHash,status:'active',
    admin_totp_enabled:false,roles:['affiliate_marketer'],affiliate_code:'MLABC1234'
   }]};
   return{rows:[]};
  });
  const result=await login({phone:'871234567',pin:'4826'});
  expect(result.user).toMatchObject({id:'affiliate-user',roles:['affiliate_marketer'],affiliateCode:'MLABC1234'});
  expect(jwt.verify(result.accessToken,process.env.JWT_ACCESS_SECRET).roles).toContain('affiliate_marketer');
  expect(query).toHaveBeenCalledWith(expect.stringContaining('WHERE u.phone=$1 GROUP BY u.id'),['+220871234567']);
  expect(query).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO refresh_tokens'),expect.any(Array));
 });
});

describe('OTP delivery mode',()=>{
 const oldEnv={...process.env};
 beforeEach(()=>{jest.clearAllMocks();delete process.env.OTP_DEV_ALLOWED_PHONES;process.env.OTP_EXPIRY_MINUTES='5';process.env.NODE_ENV='test';process.env.RENDER='false';query.mockImplementation(async sql=>{if(sql.startsWith('SELECT id FROM users WHERE phone=$1'))return{rows:[]};if(sql.startsWith('INSERT INTO otp_verifications'))return{rows:[{id:'otp-id'}]};return{rows:[]};});});
 afterAll(()=>{process.env=oldEnv;});
 test('dev mode returns dashboard OTP and sends no SMS',async()=>{
  process.env.OTP_DEV_MODE='true';const r=await registerInitiate({fullName:'Test',phone:'871234567'});expect(r.devOtp).toMatch(/^\d{6}$/);expect(notifications.sendSms).not.toHaveBeenCalled();
 });
 test('production development mode returns OTP only for allowlisted test phones',async()=>{
  process.env.OTP_DEV_MODE='true';process.env.NODE_ENV='production';process.env.RENDER='true';process.env.OTP_DEV_ALLOWED_PHONES='+220871234567';
  const r=await registerInitiate({fullName:'Test',phone:'871234567'});
  expect(r.devOtp).toMatch(/^\d{6}$/);expect(r.message).toBe('Development OTP ready.');expect(notifications.sendSms).not.toHaveBeenCalled();
 });
 test('production development mode still requires SMS for non-allowlisted customers',async()=>{
  process.env.OTP_DEV_MODE='true';process.env.NODE_ENV='production';process.env.RENDER='true';process.env.OTP_DEV_ALLOWED_PHONES='+220871234567';
  notifications.sendSms.mockResolvedValue({sent:true,provider:'twilio'});
  const r=await registerInitiate({fullName:'Test',phone:'831234567'});
  expect(r).not.toHaveProperty('devOtp');expect(r.message).toBe('OTP sent by SMS.');expect(notifications.sendSms).toHaveBeenCalledTimes(1);
 });
 test('production never returns a development OTP even when the flag is left enabled',async()=>{
  process.env.OTP_DEV_MODE='true';process.env.NODE_ENV='production';process.env.RENDER='true';
  notifications.sendSms.mockResolvedValue({sent:true,provider:'twilio'});
  const result=await registerInitiate({fullName:'Test',phone:'871234567'});
  expect(result).not.toHaveProperty('devOtp');
  expect(result.message).toBe('OTP sent by SMS.');
  expect(notifications.sendSms).toHaveBeenCalledTimes(1);
 });
 test('when dev mode is off it sends and hides OTP',async()=>{
  process.env.OTP_DEV_MODE='false';notifications.sendSms.mockResolvedValue({sent:true,provider:'twilio'});const r=await registerInitiate({fullName:'Test',phone:'871234567'});expect(r).not.toHaveProperty('devOtp');expect(notifications.sendSms).toHaveBeenCalledWith(expect.objectContaining({to:'+220871234567',message:expect.stringMatching(/\d{6}/)}));
 });
 test('deletes OTP after provider rejection',async()=>{
  process.env.OTP_DEV_MODE='false';notifications.sendSms.mockResolvedValue({sent:false,provider:'twilio'});await expect(registerInitiate({fullName:'Test',phone:'871234567'})).rejects.toMatchObject({code:'OTP_DELIVERY_FAILED',statusCode:503});expect(query).toHaveBeenCalledWith('DELETE FROM otp_verifications WHERE id=$1 AND verified_at IS NULL',['otp-id']);
 });
 test('PIN reset keeps development OTP response',async()=>{
  process.env.OTP_DEV_MODE='true';query.mockImplementation(async sql=>{if(sql.startsWith('SELECT id FROM users WHERE phone=$1 AND status'))return{rows:[{id:'user-id'}]};if(sql.startsWith('INSERT INTO otp_verifications'))return{rows:[{id:'otp-id'}]};return{rows:[]};});const r=await requestPinReset('871234567');expect(r.devOtp).toMatch(/^\d{6}$/);expect(notifications.sendSms).not.toHaveBeenCalled();
 });

 test('rejects legacy seven-digit Gambian numbers for new registrations',async()=>{
  process.env.OTP_DEV_MODE='true';
  await expect(registerInitiate({fullName:'Test',phone:'9123456'})).rejects.toMatchObject({code:'INVALID_PHONE',statusCode:400});
  expect(query).not.toHaveBeenCalled();
 });
 test('accepts a complete nine-digit Gambian number for new registrations',async()=>{
  process.env.OTP_DEV_MODE='true';
  const result=await registerInitiate({fullName:'Test',phone:'871234567'});
  expect(result.phone).toBe('+220871234567');
 });

});

describe('customer Referrer commission separation',()=>{
 test('new customer registration creates a non-earning referral profile',async()=>{
  process.env.JWT_ACCESS_SECRET='marketlink-test-access-secret';
  process.env.JWT_REFRESH_SECRET='marketlink-test-refresh-secret';
  const codeHash=await bcrypt.hash('123456',8);
  query.mockImplementation(async(sql)=>{
   if(sql.startsWith('SELECT * FROM otp_verifications'))return{rows:[{id:'otp-1',code_hash:codeHash,expires_at:new Date(Date.now()+60000),attempts:0}]};
   if(sql.startsWith('SELECT id FROM users WHERE phone=$1'))return{rows:[]};
   return{rows:[]};
  });
  const clientQuery=jest.fn(async(sql)=>{
   if(sql.startsWith('INSERT INTO users'))return{rows:[{id:'new-user',full_name:'Test Customer',phone:'+220871234567',status:'active'}]};
   return{rows:[]};
  });
  withTransaction.mockImplementation(fn=>fn({query:clientQuery}));
  const result=await registerComplete({fullName:'Test Customer',phone:'871234567',otp:'123456',pin:'1234'});
  expect(result.affiliateCode).toMatch(/^ML[A-F0-9]{8}$/);
  const affiliateInsert=clientQuery.mock.calls.find(([sql])=>sql.startsWith('INSERT INTO affiliates'));
  expect(affiliateInsert).toBeDefined();
  expect(affiliateInsert[0]).toContain('VALUES($1,$2,0)');
  expect(affiliateInsert[1]).toHaveLength(2);
 });
});

describe('atomic refresh-token rotation',()=>{
 const oldEnv={...process.env};
 const userId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 let clientQuery;
 beforeEach(()=>{
  jest.clearAllMocks();
  process.env.JWT_REFRESH_SECRET='marketlink-test-refresh-secret';
  process.env.JWT_ACCESS_SECRET='marketlink-test-access-secret';
  process.env.JWT_ACCESS_EXPIRES_IN='15m';
  clientQuery=jest.fn();
  withTransaction.mockImplementation(fn=>fn({query:clientQuery}));
 });
 afterAll(()=>{process.env=oldEnv;});
 test('locks, revokes once, and inserts the replacement token atomically',async()=>{
  const oldToken=jwt.sign({sub:userId},process.env.JWT_REFRESH_SECRET,{expiresIn:'1h'});
  const oldHash=await bcrypt.hash(oldToken,8);
  clientQuery
   .mockResolvedValueOnce({rows:[{id:'old-token',token_hash:oldHash}]})
   .mockResolvedValueOnce({rows:[{id:'old-token'}]})
   .mockResolvedValueOnce({rows:[{name:'customer'}]})
   .mockResolvedValueOnce({rows:[]});
  const result=await refreshAccessToken(oldToken);
  expect(result.refreshToken).toBeTruthy();
  expect(result.refreshToken).not.toBe(oldToken);
  expect(jwt.verify(result.accessToken,process.env.JWT_ACCESS_SECRET).roles).toEqual(['customer']);
  expect(clientQuery.mock.calls[0][0]).toContain('FOR UPDATE');
  expect(clientQuery.mock.calls[1][0]).toContain('revoked_at IS NULL RETURNING id');
  expect(clientQuery.mock.calls[3][0]).toContain('INSERT INTO refresh_tokens');
  expect(clientQuery).toHaveBeenCalledTimes(4);
  expect(withTransaction).toHaveBeenCalledTimes(1);
 });
 test('rejects a reused or revoked token without creating another session',async()=>{
  const oldToken=jwt.sign({sub:userId},process.env.JWT_REFRESH_SECRET,{expiresIn:'1h'});
  clientQuery.mockResolvedValueOnce({rows:[]});
  await expect(refreshAccessToken(oldToken)).rejects.toMatchObject({statusCode:401,code:'INVALID_REFRESH_TOKEN'});
  expect(clientQuery).toHaveBeenCalledTimes(1);
 });
});
