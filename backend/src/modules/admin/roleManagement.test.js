jest.mock('../../config/db',()=>({query:jest.fn(),withTransaction:jest.fn()}));
const {withTransaction}=require('../../config/db');
const {grantAdminRole,suspendUser,reinstateUser}=require('./service');

const actor={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',role:'super_admin'};
const targetId='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('Admin CRM account suspension controls',()=>{
 const adminActor={id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',role:'admin'};
 const marketerId='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
 let tx;
 beforeEach(()=>{
  jest.clearAllMocks();
  tx=jest.fn(async(sql)=>{
   if(sql.includes('SELECT id,full_name,status FROM users'))return{rows:[{id:marketerId,full_name:'Affiliate Marketer',status:'active'}]};
   if(sql.includes('SELECT r.name FROM user_roles'))return{rows:[{name:'affiliate_marketer'}]};
   if(sql.includes("UPDATE users SET status='suspended'"))return{rows:[{id:marketerId,full_name:'Affiliate Marketer',status:'suspended'}]};
   if(sql.includes("UPDATE users SET status='active'"))return{rows:[{id:marketerId,full_name:'Affiliate Marketer',status:'active'}]};
   return{rows:[]};
  });
  withTransaction.mockImplementation(fn=>fn({query:tx}));
 });
 test('Admin can suspend an Affiliate Marketer and atomically record the reason and audit action',async()=>{
  const result=await suspendUser(marketerId,'Policy violation',adminActor);
  expect(result).toMatchObject({id:marketerId,status:'suspended'});
  expect(tx).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO suspensions'),[marketerId,'Policy violation',adminActor.id]);
  expect(tx.mock.calls.some(([sql])=>sql.includes("'user.suspended'"))).toBe(true);
 });
 test('Admin cannot suspend another administrator',async()=>{
  tx.mockImplementation(async(sql)=>{
   if(sql.includes('SELECT id,full_name,status FROM users'))return{rows:[{id:marketerId,full_name:'Admin',status:'active'}]};
   if(sql.includes('SELECT r.name FROM user_roles'))return{rows:[{name:'admin'}]};
   return{rows:[]};
  });
  await expect(suspendUser(marketerId,'reason',adminActor))
   .rejects.toMatchObject({statusCode:403,code:'ADMIN_TARGET_RESTRICTED'});
  expect(tx.mock.calls.some(([sql])=>sql.includes("UPDATE users SET status='suspended'"))).toBe(false);
 });
 test('Admin cannot reinstate another administrator',async()=>{
  tx.mockImplementation(async(sql)=>{
   if(sql.includes('SELECT id,full_name FROM users'))return{rows:[{id:marketerId,full_name:'Admin'}]};
   if(sql.includes('SELECT r.name FROM user_roles'))return{rows:[{name:'admin'}]};
   return{rows:[]};
  });
  await expect(reinstateUser(marketerId,adminActor))
   .rejects.toMatchObject({statusCode:403,code:'ADMIN_TARGET_RESTRICTED'});
  expect(tx.mock.calls.some(([sql])=>sql.includes("UPDATE users SET status='active'"))).toBe(false);
 });
 test('protects the last active super administrator from suspension',async()=>{
  const superActor={id:actor.id,role:'super_admin'};
  tx.mockImplementation(async(sql)=>{
   if(sql.includes('SELECT id,full_name,status FROM users'))return{rows:[{id:marketerId,full_name:'Last Super Admin',status:'active'}]};
   if(sql.includes('SELECT r.name FROM user_roles'))return{rows:[{name:'super_admin'}]};
   if(sql.includes('SELECT count(*)::int AS active_super_admins'))return{rows:[{active_super_admins:1}]};
   return{rows:[]};
  });
  await expect(suspendUser(marketerId,'reason',superActor))
   .rejects.toMatchObject({statusCode:409,code:'LAST_SUPER_ADMIN_PROTECTED'});
  expect(tx.mock.calls.some(([sql])=>sql.includes("UPDATE users SET status='suspended'"))).toBe(false);
 });
});

describe('administrator role assignment',()=>{
 let tx;
 beforeEach(()=>{
  jest.clearAllMocks();
  tx=jest.fn(async(sql)=>{
   if(sql.includes('SELECT id,full_name,status FROM users'))return{rows:[{id:targetId,full_name:'MarketLink Customer',status:'active'}]};
   if(sql.includes('SELECT r.name FROM user_roles'))return{rows:[{name:'customer'}]};
   if(sql.includes("SELECT id FROM roles WHERE name='admin'"))return{rows:[{id:4}]};
   return{rows:[]};
  });
  withTransaction.mockImplementation(fn=>fn({query:tx}));
 });
 test('only super administrators can grant the admin role',async()=>{
  await expect(grantAdminRole(targetId,{id:actor.id,role:'admin'}))
   .rejects.toMatchObject({statusCode:403,code:'ADMIN_ROLE_GRANT_FORBIDDEN'});
  expect(withTransaction).not.toHaveBeenCalled();
 });
 test('adds admin role while preserving customer role and writes audit log atomically',async()=>{
  const result=await grantAdminRole(targetId,actor);
  expect(result).toMatchObject({user:{id:targetId,status:'active'},roles:['customer','admin'],alreadyAssigned:false});
  expect(tx).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO user_roles'),[targetId,4]);
  expect(tx.mock.calls.some(([sql])=>sql.includes('user.admin_role_granted'))).toBe(true);
 });
 test('does not duplicate an existing admin role',async()=>{
  tx.mockImplementation(async(sql)=>{
   if(sql.includes('SELECT id,full_name,status FROM users'))return{rows:[{id:targetId,full_name:'MarketLink Customer',status:'active'}]};
   if(sql.includes('SELECT r.name FROM user_roles'))return{rows:[{name:'customer'},{name:'admin'}]};
   return{rows:[]};
  });
  const result=await grantAdminRole(targetId,actor);
  expect(result.alreadyAssigned).toBe(true);
  expect(tx.mock.calls.some(([sql])=>sql.includes('INSERT INTO user_roles'))).toBe(false);
 });
 test('rejects suspended accounts',async()=>{
  tx.mockImplementation(async(sql)=>{
   if(sql.includes('SELECT id,full_name,status FROM users'))return{rows:[{id:targetId,full_name:'Suspended Account',status:'suspended'}]};
   return{rows:[]};
  });
  await expect(grantAdminRole(targetId,actor))
   .rejects.toMatchObject({statusCode:409,code:'ADMIN_ROLE_TARGET_INACTIVE'});
 });
 test('does not downgrade or duplicate a super administrator',async()=>{
  tx.mockImplementation(async(sql)=>{
   if(sql.includes('SELECT id,full_name,status FROM users'))return{rows:[{id:targetId,full_name:'Existing Super Admin',status:'active'}]};
   if(sql.includes('SELECT r.name FROM user_roles'))return{rows:[{name:'super_admin'}]};
   return{rows:[]};
  });
  const result=await grantAdminRole(targetId,actor);
  expect(result.roles).toEqual(['super_admin']);
  expect(result.alreadyAssigned).toBe(true);
  expect(tx.mock.calls.some(([sql])=>sql.includes('INSERT INTO user_roles'))).toBe(false);
 });
});
