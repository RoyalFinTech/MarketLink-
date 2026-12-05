jest.mock('../../config/db',()=>({query:jest.fn(),withTransaction:jest.fn()}));

const {query,withTransaction}=require('../../config/db');
const {getApprovalControls,updateApprovalControls}=require('./service');

describe('central approval controls',()=>{
  const actor={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',role:'admin'};
  let tx;
  beforeEach(()=>{
    jest.clearAllMocks();
    tx=jest.fn();
    withTransaction.mockImplementation(callback=>callback({query:tx}));
  });

  test('defaults every automatic approval path to OFF and affiliate to manual-only',async()=>{
    query.mockResolvedValueOnce({rows:[]});
    await expect(getApprovalControls()).resolves.toMatchObject({
      vendorAutoApprove:false,
      riderAutoApprove:false,
      productAutoApprove:false,
      affiliateAutoApprove:false,
      updatedAt:null,
      updatedBy:null
    });
  });

  test('saves the three switches, tolerates role-only Admin accounts, and audits the actual actor',async()=>{
    tx
      .mockResolvedValueOnce({rows:[]}) // exclusive transaction lock
      .mockResolvedValueOnce({rows:[]}) // no previous setting
      .mockResolvedValueOnce({rows:[{updated_at:'2026-12-04T20:00:00.000Z',updated_by:null}]})
      .mockResolvedValueOnce({rows:[]}); // audit log

    const result=await updateApprovalControls({
      vendorAutoApprove:true,
      riderAutoApprove:false,
      productAutoApprove:true
    },actor);

    expect(result).toMatchObject({
      vendorAutoApprove:true,
      riderAutoApprove:false,
      productAutoApprove:true,
      affiliateAutoApprove:false,
      updatedBy:null
    });
    expect(tx.mock.calls[0][0]).toContain('pg_advisory_xact_lock');
    expect(tx.mock.calls[2][0]).toContain('SELECT user_id FROM admins WHERE user_id=$2');
    expect(tx.mock.calls[2][1][1]).toBe(actor.id);
    expect(tx.mock.calls[3][0]).toContain('INSERT INTO admin_action_logs');
    expect(tx.mock.calls[3][1][0]).toBe(actor.id);
    expect(tx.mock.calls[3][1][2]).toEqual(JSON.stringify({
      vendorAutoApprove:false,
      riderAutoApprove:false,
      productAutoApprove:false
    }));
    expect(JSON.parse(tx.mock.calls[3][1][3])).toEqual({
      vendorAutoApprove:true,
      riderAutoApprove:false,
      productAutoApprove:true,
      affiliateAutoApprove:false
    });
  });

  test('rejects incomplete switch payloads before opening a transaction',async()=>{
    await expect(updateApprovalControls({vendorAutoApprove:true},actor))
      .rejects.toMatchObject({statusCode:400,code:'INVALID_APPROVAL_CONTROLS'});
    expect(withTransaction).not.toHaveBeenCalled();
  });

  test('rejects moderator actors even when calling the service directly',async()=>{
    await expect(updateApprovalControls({
      vendorAutoApprove:true,riderAutoApprove:true,productAutoApprove:true
    },{id:actor.id,role:'moderator'})).rejects.toMatchObject({statusCode:403,code:'FORBIDDEN'});
    expect(withTransaction).not.toHaveBeenCalled();
  });

  test('requires an authenticated Admin actor',async()=>{
    await expect(updateApprovalControls({
      vendorAutoApprove:true,riderAutoApprove:true,productAutoApprove:true
    },null)).rejects.toMatchObject({statusCode:403,code:'FORBIDDEN'});
    expect(withTransaction).not.toHaveBeenCalled();
  });
});


describe('post-auto-approval credential verification',()=>{
  let verificationTx;
  const admin={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',role:'admin'};
  beforeEach(()=>{
    jest.clearAllMocks();
    verificationTx=jest.fn();
    withTransaction.mockImplementation(callback=>callback({query:verificationTx}));
  });

  test('lists only auto-approved applicants still awaiting human verification',async()=>{
    query
      .mockResolvedValueOnce({rows:[{total:1}]})
      .mockResolvedValueOnce({rows:[{
        kind:'vendor',applicant_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        business_or_vehicle:'Bakoteh Shop',auto_approved_at:'2026-12-05T10:00:00.000Z'
      }]});
    const result=await require('./service').listCredentialVerificationQueue({page:1,limit:20});
    expect(result.total).toBe(1);
    expect(result.items[0]).toMatchObject({kind:'vendor',business_or_vehicle:'Bakoteh Shop'});
    expect(query.mock.calls[0][0]).toContain("vendor.auto_approved");
    expect(query.mock.calls[0][0]).toContain("credentials_verified");
    expect(query.mock.calls[1][0]).toContain("f.id::text=substring(v.id_document_url");
    expect(query.mock.calls[1][0]).toContain("f.id::text=substring(r.license_document_url");
    expect(query.mock.calls[1][0]).toContain("f.file_url=v.id_document_url");
  });

  test('keeps the true total when the requested page is beyond the last result',async()=>{
    query.mockResolvedValueOnce({rows:[{total:7}]}).mockResolvedValueOnce({rows:[]});
    const result=await require('./service').listCredentialVerificationQueue({page:9,limit:2});
    expect(result.items).toEqual([]);
    expect(result.total).toBe(7);
    expect(result.totalPages).toBe(4);
    expect(query).toHaveBeenCalledTimes(2);
  });

  test('records a human verification audit without changing approved KYC status',async()=>{
    verificationTx.mockResolvedValueOnce({rows:[{user_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',kyc_status:'approved'}]})
      .mockResolvedValueOnce({rows:[{id:'audit-auto',created_at:'2026-12-05T10:00:00.000Z'}]})
      .mockResolvedValueOnce({rows:[]})
      .mockResolvedValueOnce({rows:[{identity_document:'file-id',shop_evidence:'file-shop'}]})
      .mockResolvedValueOnce({rows:[{id:'audit-verified',created_at:'2026-12-05T11:00:00.000Z'}]});
    const result=await require('./service').completeCredentialVerification('vendor','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','National ID and shop details checked against submitted records.',{identityDocument:true,businessDetails:true,shopEvidence:true},admin);
    expect(result).toMatchObject({kind:'vendor',verified:true,kycStatus:'approved'});
    expect(verificationTx.mock.calls[4][1][2]).toBe('vendor.credentials_verified');
    expect(verificationTx.mock.calls[4][1][0]).toBe(admin.id);
    expect(JSON.parse(verificationTx.mock.calls[4][1][6])).toMatchObject({verified:true,kycStatusRemains:'approved'});
    expect(verificationTx.mock.calls[3][0]).toContain("f.uploaded_by=v.user_id");
    expect(verificationTx.mock.calls[3][0].match(/FOR SHARE/g)).toHaveLength(2);
    expect(verificationTx.mock.calls[3][0]).toContain("f.purpose='vendor-document'");
  });

  test('records rider verification only when all three owned evidence uploads match',async()=>{
    verificationTx.mockResolvedValueOnce({rows:[{user_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',kyc_status:'approved'}]})
      .mockResolvedValueOnce({rows:[{id:'audit-rider-auto',created_at:'2026-12-05T10:00:00.000Z'}]})
      .mockResolvedValueOnce({rows:[]})
      .mockResolvedValueOnce({rows:[{identity_document:'file-id',licence_document:'file-license',vehicle_evidence:'file-vehicle'}]})
      .mockResolvedValueOnce({rows:[{id:'audit-rider-verified',created_at:'2026-12-05T11:00:00.000Z'}]});
    const result=await require('./service').completeCredentialVerification('rider','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Identity, licence and vehicle evidence checked against applicant records.',{identityDocument:true,licenceDocument:true,vehicleEvidence:true},admin);
    expect(result).toMatchObject({kind:'rider',verified:true,kycStatus:'approved'});
    const evidenceSql=verificationTx.mock.calls[3][0];
    expect(evidenceSql).toContain("f.purpose='rider-document'");
    expect(evidenceSql).toContain("f.purpose='license-document'");
    expect(evidenceSql).toContain("f.purpose='rider-photo'");
    expect(evidenceSql).toContain("f.uploaded_by=r.user_id");
    expect(evidenceSql.match(/FOR SHARE/g)).toHaveLength(3);
    expect(evidenceSql).toContain("f.file_url=r.license_document_url");
  });

  test('rejects moderators and blank verification notes',async()=>{
    await expect(require('./service').completeCredentialVerification('rider','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Checked',{identityDocument:true,licenceDocument:true,vehicleEvidence:true},{id:admin.id,role:'moderator'}))
      .rejects.toMatchObject({statusCode:403,code:'CREDENTIAL_VERIFICATION_FORBIDDEN'});
    await expect(require('./service').completeCredentialVerification('rider','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',' ',{identityDocument:true,licenceDocument:true,vehicleEvidence:true},admin))
      .rejects.toMatchObject({statusCode:400,code:'VERIFICATION_NOTES_REQUIRED'});
    expect(withTransaction).not.toHaveBeenCalled();
  });

  test('requires every kind-specific credential check before opening a transaction',async()=>{
    await expect(require('./service').completeCredentialVerification('vendor','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Identity document and business evidence reviewed.',{identityDocument:true,businessDetails:true},admin))
      .rejects.toMatchObject({statusCode:400,code:'CREDENTIAL_CHECKLIST_INCOMPLETE'});
    expect(withTransaction).not.toHaveBeenCalled();
  });

  test('blocks verification when evidence is deleted or not owned by the applicant',async()=>{
    verificationTx.mockResolvedValueOnce({rows:[{user_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',kyc_status:'approved'}]})
      .mockResolvedValueOnce({rows:[{id:'audit-auto',created_at:'2026-12-05T10:00:00.000Z'}]})
      .mockResolvedValueOnce({rows:[]})
      .mockResolvedValueOnce({rows:[{identity_document:null,shop_evidence:'file-shop'}]});
    await expect(require('./service').completeCredentialVerification('vendor','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','National ID and shop details checked against submitted records.',{identityDocument:true,businessDetails:true,shopEvidence:true},admin))
      .rejects.toMatchObject({statusCode:409,code:'CREDENTIAL_EVIDENCE_UNAVAILABLE'});
    expect(verificationTx).toHaveBeenCalledTimes(4);
  });

  test('prevents completing the same verification twice',async()=>{
    verificationTx.mockResolvedValueOnce({rows:[{user_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',kyc_status:'approved'}]})
      .mockResolvedValueOnce({rows:[{id:'audit-auto',created_at:'2026-12-05T10:00:00.000Z'}]})
      .mockResolvedValueOnce({rows:[{id:'audit-verified'}]});
    await expect(require('./service').completeCredentialVerification('rider','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Licence and vehicle details checked and matched the submitted rider records.',{identityDocument:true,licenceDocument:true,vehicleEvidence:true},admin))
      .rejects.toMatchObject({statusCode:409,code:'CREDENTIALS_ALREADY_VERIFIED'});
    expect(verificationTx).toHaveBeenCalledTimes(3);
  });
});
