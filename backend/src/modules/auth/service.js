'use strict';
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { query, withTransaction } = require('../../config/db');
const { AppError } = require('../../middleware/errorHandler');
const logger = require('../../utils/logger');
const { normalizePhone } = require('../../utils/phone');
const notificationsService = require('../notifications/service');
const adminTotp = require('./totp');
function signAccess(id, roles) { return jwt.sign({ sub: id, roles }, process.env.JWT_ACCESS_SECRET, { expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m' }); }
function signRefresh(id) { return jwt.sign({ sub: id }, process.env.JWT_REFRESH_SECRET, { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d' }); }
function genOtp() { return String(crypto.randomInt(100000, 999999)); }
function canonicalPhone(raw) { try { return normalizePhone(raw, 'GM').e164; } catch (e) { throw new AppError(e.message || 'Please enter a valid phone number.',400,'INVALID_PHONE'); } }
function canonicalRegistrationPhone(raw) {
  const phone = canonicalPhone(raw);
  if (phone.startsWith('+220') && phone.slice(4).length !== 9) {
    throw new AppError('Enter the full 9-digit Gambian mobile number, including its network prefix.', 400, 'INVALID_PHONE');
  }
  return phone;
}
async function storeOtp(destination,channel,purpose,otp,userId=null){
 const hash=await bcrypt.hash(otp,8),exp=new Date(Date.now()+(parseInt(process.env.OTP_EXPIRY_MINUTES)||5)*60000);
 await query('DELETE FROM otp_verifications WHERE destination=$1 AND purpose=$2 AND verified_at IS NULL',[destination,purpose]);
 const {rows:[record]}=await query('INSERT INTO otp_verifications (user_id,destination,channel,code_hash,purpose,expires_at) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[userId,destination,channel,hash,purpose,exp]);
 return record.id;
}
async function issueOtp(destination,purpose,otp,userId=null){
 const otpId=await storeOtp(destination,'sms',purpose,otp,userId);
 const devOtpEnabled=String(process.env.OTP_DEV_MODE||'').trim().toLowerCase()==='true';
 const isProduction=String(process.env.NODE_ENV||'').trim().toLowerCase()==='production' ||
   String(process.env.RENDER||'').trim().toLowerCase()==='true';
 const devOtpAllowedPhones=new Set(String(process.env.OTP_DEV_ALLOWED_PHONES||'').split(',').map(value=>value.trim()).filter(Boolean));
 const isAllowlistedDevPhone=devOtpAllowedPhones.has(destination);
 // On hosted Render, development OTP is restricted to explicitly allowlisted test numbers.
 // All other users continue through the normal SMS delivery path.
 if(devOtpEnabled && (!isProduction || isAllowlistedDevPhone))return{devOtp:otp,deliveryMode:'development'};
 if(devOtpEnabled && isProduction && !isAllowlistedDevPhone)logger.warn('Development OTP withheld for non-allowlisted production number',{purpose});
 const minutes=parseInt(process.env.OTP_EXPIRY_MINUTES,10)||5,label=purpose==='pin_reset'?'PIN reset':'verification';
 const delivery=await notificationsService.sendSms({to:destination,message:'MarketLink '+label+' code: '+otp+'. Expires in '+minutes+' minutes. Do not share this code.'});
 if(!delivery||!delivery.sent){
  await query('DELETE FROM otp_verifications WHERE id=$1 AND verified_at IS NULL',[otpId]).catch(()=>{});
  logger.error('OTP delivery failed',{purpose,provider:delivery&&delivery.provider||process.env.SMS_PROVIDER||'africastalking',reason:delivery&&delivery.reason||'UNKNOWN'});
  throw new AppError('MarketLink could not deliver your code by SMS. Please try again later.',503,'OTP_DELIVERY_FAILED');
 }
 return{deliveryMode:'sms',smsProvider:delivery.provider||process.env.SMS_PROVIDER||'africastalking'};
}
async function verifyOtp(destination,purpose,otp){const {rows}=await query('SELECT * FROM otp_verifications WHERE destination=$1 AND purpose=$2 AND verified_at IS NULL ORDER BY created_at DESC LIMIT 1',[destination,purpose]);if(!rows.length)throw new AppError('No OTP was requested for this number.',400,'OTP_NOT_FOUND');const rec=rows[0];if(new Date()>new Date(rec.expires_at))throw new AppError('OTP has expired. Please request a new one.',400,'OTP_EXPIRED');await query('UPDATE otp_verifications SET attempts=attempts+1 WHERE id=$1',[rec.id]);if(rec.attempts>=5)throw new AppError('Too many attempts. Please request a new OTP.',429,'OTP_MAX_ATTEMPTS');if(!await bcrypt.compare(otp,rec.code_hash))throw new AppError('Incorrect OTP. Please try again.',400,'INVALID_OTP');await query('UPDATE otp_verifications SET verified_at=now() WHERE id=$1',[rec.id]);return rec;}
async function registerInitiate({fullName,phone,userType='customer'}){
 const e164=canonicalRegistrationPhone(phone),{rows}=await query('SELECT id FROM users WHERE phone=$1',[e164]);
 if(rows.length)throw new AppError('An account already exists with this phone number.',409,'PHONE_ALREADY_REGISTERED');
 const otp=genOtp(),delivery=await issueOtp(e164,'registration',otp);
 logger.info('Registration OTP issued',{deliveryMode:delivery.deliveryMode,provider:delivery.smsProvider||null});
 return{message:delivery.deliveryMode==='development'?'Development OTP ready.':'OTP sent by SMS.',phone:e164,...(delivery.devOtp?{devOtp:delivery.devOtp}:{})};
}
function generateAffiliateCode(){return 'ML'+crypto.randomBytes(4).toString('hex').toUpperCase();}
async function createAffiliateForCustomer(client,userId){for(let i=0;i<5;i++){const code=generateAffiliateCode();try{await client.query('INSERT INTO affiliates (user_id,affiliate_code,commission_pct) VALUES($1,$2,0)',[userId,code]);return code;}catch(e){if(e.code==='23505')continue;throw e;}}throw new AppError('Could not create affiliate profile.',500,'AFFILIATE_SETUP_FAILED');}
async function registerComplete({fullName,phone,otp,pin}){const e164=canonicalRegistrationPhone(phone);await verifyOtp(e164,'registration',otp);const {rows}=await query('SELECT id FROM users WHERE phone=$1',[e164]);if(rows.length)throw new AppError('An account already exists with this phone number.',409,'PHONE_ALREADY_REGISTERED');const hash=await bcrypt.hash(pin,12);return withTransaction(async(client)=>{const {rows:[user]}=await client.query('INSERT INTO users (full_name,phone,password_hash,pin_hash,phone_verified,status) VALUES($1,$2,$3,$4,TRUE,\'active\') RETURNING id,full_name,phone,status',[fullName,e164,hash,hash]);
  // Public registration must never grant privileged roles from client-supplied userType.
  // Vendor/rider roles are assigned only by their dedicated application workflows.
  const types=['customer'];
  await client.query('INSERT INTO user_roles (user_id,role_id) SELECT $1,id FROM roles WHERE name=$2',[user.id,'customer']);
  const ref='ML'+Math.random().toString(36).toUpperCase().slice(2,8);
  await client.query('INSERT INTO customers (user_id,referral_code) VALUES($1,$2)',[user.id,ref]);
  await client.query('INSERT INTO wallets (user_id) VALUES($1)',[user.id]);
  const affiliateCode=await createAffiliateForCustomer(client,user.id);
  const accessToken=signAccess(user.id,types);const rt=signRefresh(user.id);const rth=await bcrypt.hash(rt,8);await client.query('INSERT INTO refresh_tokens (user_id,token_hash,expires_at) VALUES($1,$2,$3)',[user.id,rth,new Date(Date.now()+30*24*60*60*1000)]);return{user,accessToken,refreshToken:rt,roles:types,affiliateCode};});}
async function issueSessionForUser(user) {
  const roles=(user.roles||[]).filter(Boolean);
  const accessToken=signAccess(user.id,roles);
  const rt=signRefresh(user.id);
  const rth=await bcrypt.hash(rt,8);
  await query('INSERT INTO refresh_tokens (user_id,token_hash,expires_at) VALUES($1,$2,$3)',[user.id,rth,new Date(Date.now()+30*24*60*60*1000)]);
  await query('UPDATE users SET last_login_at=now() WHERE id=$1',[user.id]);
  return {user:{id:user.id,fullName:user.full_name,phone:user.phone,roles,affiliateCode:user.affiliate_code||null},accessToken,refreshToken:rt};
}
async function login({phone,pin}) {
  const e164=canonicalPhone(phone);
  const {rows}=await query('SELECT u.id,u.full_name,u.phone,u.pin_hash,u.status,COALESCE(u.admin_totp_enabled,FALSE) AS admin_totp_enabled,array_agg(r.name) AS roles,(SELECT affiliate_code FROM affiliates a WHERE a.user_id=u.id) AS affiliate_code FROM users u LEFT JOIN user_roles ur ON ur.user_id=u.id LEFT JOIN roles r ON r.id=ur.role_id WHERE u.phone=$1 GROUP BY u.id',[e164]);
  if(!rows.length)throw new AppError('No account found with this phone number.',401,'USER_NOT_FOUND');
  const user=rows[0];
  if(user.status==='suspended')throw new AppError('Account suspended. Contact support.',403,'ACCOUNT_SUSPENDED');
  if(user.status==='deleted')throw new AppError('Account unavailable.',403,'ACCOUNT_UNAVAILABLE');
  if(!user.pin_hash)throw new AppError('Account setup incomplete.',401,'INCOMPLETE_SETUP');
  if(!await bcrypt.compare(pin,user.pin_hash))throw new AppError('Incorrect PIN.',401,'INVALID_PIN');
  const roles=(user.roles||[]).filter(Boolean);
  const isAdmin=roles.some(role=>['admin','super_admin'].includes(role));
  if(isAdmin&&user.admin_totp_enabled) {
    const jti=crypto.randomUUID();
    const expiresAt=new Date(Date.now()+5*60*1000);
    await query('DELETE FROM admin_totp_login_challenges WHERE expires_at<now() OR consumed_at IS NOT NULL');
    await query('INSERT INTO admin_totp_login_challenges(user_id,token_jti,expires_at) VALUES($1,$2,$3)',[user.id,jti,expiresAt]);
    const challengeToken=jwt.sign({sub:user.id,purpose:'admin_totp_login',jti},process.env.JWT_ACCESS_SECRET,{expiresIn:'5m'});
    return {requiresTwoFactor:true,challengeToken,expiresIn:300,message:'Enter the current code from your authenticator app.'};
  }
  return issueSessionForUser(user);
}
async function verifyAdminTotpLogin(challengeToken,code) {
  let decoded;
  try { decoded=jwt.verify(String(challengeToken||''),process.env.JWT_ACCESS_SECRET); }
  catch { throw new AppError('Your authenticator login challenge has expired. Sign in again.',401,'ADMIN_TOTP_CHALLENGE_INVALID'); }
  if(!decoded||decoded.purpose!=='admin_totp_login'||!decoded.sub||!decoded.jti)throw new AppError('Invalid authenticator login challenge.',401,'ADMIN_TOTP_CHALLENGE_INVALID');
  const result=await withTransaction(async client=>{
    const {rows:[challenge]}=await client.query('SELECT * FROM admin_totp_login_challenges WHERE token_jti=$1 AND user_id=$2 FOR UPDATE',[decoded.jti,decoded.sub]);
    if(!challenge||challenge.consumed_at||new Date(challenge.expires_at)<=new Date())throw new AppError('This authenticator challenge has expired or was already used. Sign in again.',401,'ADMIN_TOTP_CHALLENGE_INVALID');
    const {rows:[user]}=await client.query('SELECT u.id,u.full_name,u.phone,u.status,u.admin_totp_enabled,u.admin_totp_secret_encrypted,u.admin_totp_last_used_step,(SELECT array_agg(r.name) FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id) AS roles,(SELECT affiliate_code FROM affiliates a WHERE a.user_id=u.id) AS affiliate_code FROM users u WHERE u.id=$1 FOR UPDATE',[decoded.sub]);
    if(!user||user.status!=='active'||!user.admin_totp_enabled||!user.admin_totp_secret_encrypted)throw new AppError('Authenticator protection is no longer active. Sign in again.',401,'ADMIN_TOTP_NOT_ENABLED');
    const roles=(user.roles||[]).filter(Boolean);
    if(!roles.some(role=>['admin','super_admin'].includes(role)))throw new AppError('Administrator access is required.',403,'FORBIDDEN');
    let secret;
    try{secret=adminTotp.decryptSecret(user.admin_totp_secret_encrypted);}catch{throw new AppError('Authenticator configuration needs administrator recovery.',503,'ADMIN_TOTP_CONFIGURATION_ERROR');}
    const usedStep=adminTotp.matchingStep(secret,code);
    if(usedStep===null)throw new AppError('Incorrect authenticator code. Try the current 6-digit code.',401,'INVALID_ADMIN_TOTP');
    if(user.admin_totp_last_used_step!==null&&user.admin_totp_last_used_step!==undefined&&usedStep<=Number(user.admin_totp_last_used_step))throw new AppError('This authenticator code has already been used. Wait for the next code.',401,'ADMIN_TOTP_REPLAYED');
    await client.query('UPDATE users SET admin_totp_last_used_step=$1 WHERE id=$2',[usedStep,user.id]);
    await client.query('UPDATE admin_totp_login_challenges SET consumed_at=now() WHERE id=$1',[challenge.id]);
    return user;
  });
  return issueSessionForUser(result);
}
async function getAdminTotpStatus(userId) {
  const {rows:[user]}=await query('SELECT COALESCE(admin_totp_enabled,FALSE) AS enabled,admin_totp_pending_secret_encrypted FROM users WHERE id=$1',[userId]);
  if(!user)throw new AppError('Administrator account not found.',404,'USER_NOT_FOUND');
  return {enabled:!!user.enabled,setupPending:!!user.admin_totp_pending_secret_encrypted,issuer:'MarketLink Gambia'};
}
async function beginAdminTotpSetup(userId,pin) {
  const {rows:[user]}=await query('SELECT full_name,phone,COALESCE(admin_totp_enabled,FALSE) AS enabled FROM users WHERE id=$1 AND status=$2',[userId,'active']);
  if(!user)throw new AppError('Active administrator account not found.',404,'USER_NOT_FOUND');
  if(user.enabled)throw new AppError('Two-factor authentication is already enabled.',409,'ADMIN_TOTP_ALREADY_ENABLED');
  const {rows:[account]}=await query('SELECT pin_hash FROM users WHERE id=$1',[userId]);
  if(!account||!account.pin_hash||!await bcrypt.compare(String(pin||''),account.pin_hash))throw new AppError('Enter your correct 4-digit Admin PIN before setting up an authenticator.',401,'INVALID_PIN');
  const secret=adminTotp.generateSecret();
  await query('UPDATE users SET admin_totp_pending_secret_encrypted=$1 WHERE id=$2',[adminTotp.encryptSecret(secret),userId]);
  return {secret,otpauthUrl:adminTotp.provisioningUri(secret,user.phone||user.full_name),issuer:'MarketLink Gambia',account:user.phone||user.full_name};
}
async function enableAdminTotp(userId,code) {
  const {rows:[user]}=await query('SELECT admin_totp_pending_secret_encrypted,COALESCE(admin_totp_enabled,FALSE) AS enabled FROM users WHERE id=$1 AND status=$2',[userId,'active']);
  if(!user)throw new AppError('Active administrator account not found.',404,'USER_NOT_FOUND');
  if(user.enabled)throw new AppError('Two-factor authentication is already enabled.',409,'ADMIN_TOTP_ALREADY_ENABLED');
  if(!user.admin_totp_pending_secret_encrypted)throw new AppError('Start authenticator setup first.',409,'ADMIN_TOTP_SETUP_REQUIRED');
  let secret;
  try{secret=adminTotp.decryptSecret(user.admin_totp_pending_secret_encrypted);}catch{throw new AppError('Authenticator setup expired. Start again.',409,'ADMIN_TOTP_SETUP_INVALID');}
  const usedStep=adminTotp.matchingStep(secret,code);
  if(usedStep===null)throw new AppError('The authenticator code is incorrect. Scan the QR code and try again.',400,'INVALID_ADMIN_TOTP');
  await query('UPDATE users SET admin_totp_secret_encrypted=admin_totp_pending_secret_encrypted,admin_totp_pending_secret_encrypted=NULL,admin_totp_enabled=TRUE,admin_totp_enabled_at=now(),admin_totp_last_used_step=$1 WHERE id=$2',[usedStep,userId]);
  logger.info('Admin authenticator enabled',{userId});
  return {enabled:true,message:'Two-factor authentication is now enabled for this administrator.'};
}
async function disableAdminTotp(userId,{pin,code}) {
  if(!/^\d{4}$/.test(String(pin||'')))throw new AppError('Enter your 4-digit Admin PIN to disable two-factor authentication.',400,'ADMIN_PIN_REQUIRED');
  if(!/^\d{6}$/.test(String(code||'')))throw new AppError('Enter the current 6-digit authenticator code.',400,'ADMIN_TOTP_REQUIRED');
  const {rows:[user]}=await query('SELECT pin_hash,admin_totp_secret_encrypted,admin_totp_last_used_step,COALESCE(admin_totp_enabled,FALSE) AS enabled FROM users WHERE id=$1 AND status=$2',[userId,'active']);
  if(!user)throw new AppError('Active administrator account not found.',404,'USER_NOT_FOUND');
  if(!user.enabled) return {enabled:false,message:'Two-factor authentication is already disabled.'};
  if(!await bcrypt.compare(String(pin),user.pin_hash||''))throw new AppError('Incorrect Admin PIN. Two-factor authentication remains enabled.',401,'INVALID_PIN');
  let secret;
  try{secret=adminTotp.decryptSecret(user.admin_totp_secret_encrypted);}catch{throw new AppError('Authenticator configuration needs administrator recovery.',503,'ADMIN_TOTP_CONFIGURATION_ERROR');}
  const usedStep=adminTotp.matchingStep(secret,code);
  if(usedStep===null)throw new AppError('Incorrect authenticator code. Two-factor authentication remains enabled.',401,'INVALID_ADMIN_TOTP');
  if(user.admin_totp_last_used_step!==null&&user.admin_totp_last_used_step!==undefined&&usedStep<=Number(user.admin_totp_last_used_step))throw new AppError('This authenticator code has already been used. Wait for the next code.',401,'ADMIN_TOTP_REPLAYED');
  await query('UPDATE users SET admin_totp_enabled=FALSE,admin_totp_secret_encrypted=NULL,admin_totp_pending_secret_encrypted=NULL,admin_totp_enabled_at=NULL,admin_totp_last_used_step=NULL WHERE id=$1',[userId]);
  logger.info('Admin authenticator disabled',{userId});
  return {enabled:false,message:'Two-factor authentication has been disabled. Admin PIN remains active.'};
}
async function requestPinReset(rawPhone){
  const phone=canonicalPhone(rawPhone);
  const {rows}=await query('SELECT id FROM users WHERE phone=$1 AND status <> $2 LIMIT 1',[phone,'deleted']);
  if(!rows.length)throw new AppError('No active MarketLink account was found for this phone number.',404,'USER_NOT_FOUND');
  const otp=genOtp(),delivery=await issueOtp(phone,'pin_reset',otp,rows[0].id);
  logger.info('PIN reset OTP issued',{userId:rows[0].id,deliveryMode:delivery.deliveryMode,provider:delivery.smsProvider||null});
  return{message:delivery.deliveryMode==='development'?'Development reset code ready.':'PIN reset code sent by SMS.',phone,...(delivery.devOtp?{devOtp:delivery.devOtp}:{})};
}
async function confirmPinReset({phone:rawPhone,otp,newPin}){
  const phone=canonicalPhone(rawPhone);
  if(!/^\d{6}$/.test(String(otp||'')))throw new AppError('Enter the 6-digit reset code.',400,'INVALID_OTP');
  if(!/^\d{4}$/.test(String(newPin||'')))throw new AppError('Your new PIN must contain 4 digits.',400,'INVALID_PIN');
  const rec=await verifyOtp(phone,'pin_reset',String(otp));
  if(!rec.user_id)throw new AppError('This reset code is not linked to an account. Request a new code.',400,'OTP_NOT_FOUND');
  const pinHash=await bcrypt.hash(String(newPin),12);
  const {rows}=await query('UPDATE users SET pin_hash=$1,password_hash=$1 WHERE id=$2 AND phone=$3 AND status <> $4 RETURNING id',[pinHash,rec.user_id,phone,'deleted']);
  if(!rows.length)throw new AppError('The account could not be updated. Please request a new reset code.',400,'PIN_RESET_FAILED');
  logger.info('PIN reset completed',{userId:rec.user_id});
  return {message:'PIN reset successfully.'};
}
async function refreshAccessToken(rt) {
  let decoded;
  try { decoded = jwt.verify(rt, process.env.JWT_REFRESH_SECRET); }
  catch { throw new AppError('Invalid refresh token.',401,'INVALID_REFRESH_TOKEN'); }
  if (!decoded || !decoded.sub) throw new AppError('Invalid refresh token.',401,'INVALID_REFRESH_TOKEN');

  // Prepare the replacement token before taking row locks, then rotate the old
  // token and insert its replacement in one transaction. Concurrent refresh
  // requests serialize on the active-token rows and only one can consume them.
  const newRt = signRefresh(decoded.sub);
  const newRth = await bcrypt.hash(newRt,8);
  const roles = await withTransaction(async client => {
    const {rows} = await client.query(
      'SELECT id,token_hash FROM refresh_tokens WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>now() FOR UPDATE',
      [decoded.sub]
    );
    let matched = null;
    for (const row of rows) {
      if (await bcrypt.compare(rt,row.token_hash)) { matched = row; break; }
    }
    if (!matched) throw new AppError('Refresh token not recognised or already used.',401,'INVALID_REFRESH_TOKEN');

    const {rows:revoked} = await client.query(
      'UPDATE refresh_tokens SET revoked_at=now() WHERE id=$1 AND revoked_at IS NULL RETURNING id',
      [matched.id]
    );
    if (!revoked.length) throw new AppError('Refresh token has already been used.',401,'INVALID_REFRESH_TOKEN');

    const {rows:roleRows} = await client.query(
      'SELECT r.name FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=$1',
      [decoded.sub]
    );
    const currentRoles = roleRows.map(r => r.name);
    await client.query(
      'INSERT INTO refresh_tokens (user_id,token_hash,expires_at) VALUES($1,$2,$3)',
      [decoded.sub,newRth,new Date(Date.now()+30*24*60*60*1000)]
    );
    return currentRoles;
  });
  return {accessToken:signAccess(decoded.sub,roles),refreshToken:newRt};
}
async function logout(userId,rt){if(!rt)return;const {rows}=await query('SELECT id,token_hash FROM refresh_tokens WHERE user_id=$1 AND revoked_at IS NULL',[userId]);for(const row of rows){if(await bcrypt.compare(rt,row.token_hash)){await query('UPDATE refresh_tokens SET revoked_at=now() WHERE id=$1',[row.id]);break;}}}
module.exports={registerInitiate,registerComplete,login,verifyAdminTotpLogin,getAdminTotpStatus,beginAdminTotpSetup,enableAdminTotp,disableAdminTotp,refreshAccessToken,logout,requestPinReset,confirmPinReset};
