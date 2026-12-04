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

  test('requires an authenticated Admin actor',async()=>{
    await expect(updateApprovalControls({
      vendorAutoApprove:true,riderAutoApprove:true,productAutoApprove:true
    },null)).rejects.toMatchObject({statusCode:403,code:'FORBIDDEN'});
    expect(withTransaction).not.toHaveBeenCalled();
  });
});
