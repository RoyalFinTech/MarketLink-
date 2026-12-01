jest.mock('../config/db',()=>({query:jest.fn()}));

const {query}=require('../config/db');
const {authorize}=require('./auth');

describe('vendor and rider operational approval guard',()=>{
  beforeEach(()=>jest.clearAllMocks());

  test('blocks a pending vendor even though the application already granted the vendor role',async()=>{
    query.mockResolvedValueOnce({rows:[{kyc_status:'pending'}]});
    const req={user:{id:'vendor-user',roles:['customer','vendor']}};
    const next=jest.fn();
    await authorize('vendor')(req,{},next);
    expect(query).toHaveBeenCalledWith(
      'SELECT kyc_status FROM vendors WHERE user_id = $1',
      ['vendor-user']
    );
    expect(next).toHaveBeenCalledWith(expect.objectContaining({
      statusCode:403,code:'VENDOR_NOT_APPROVED'
    }));
  });

  test('blocks a pending rider from operational routes',async()=>{
    query.mockResolvedValueOnce({rows:[{kyc_status:'pending'}]});
    const req={user:{id:'rider-user',roles:['customer','rider']}};
    const next=jest.fn();
    await authorize('rider')(req,{},next);
    expect(query).toHaveBeenCalledWith(
      'SELECT kyc_status FROM riders WHERE user_id = $1',
      ['rider-user']
    );
    expect(next).toHaveBeenCalledWith(expect.objectContaining({
      statusCode:403,code:'RIDER_NOT_APPROVED'
    }));
  });

  test('allows an approved vendor and rider after their live KYC checks',async()=>{
    query
      .mockResolvedValueOnce({rows:[{kyc_status:'approved'}]})
      .mockResolvedValueOnce({rows:[{kyc_status:'approved'}]});
    const vendorNext=jest.fn();
    const riderNext=jest.fn();
    await authorize('vendor')({user:{id:'vendor-user',roles:['vendor']}},{},vendorNext);
    await authorize('rider')({user:{id:'rider-user',roles:['rider']}},{},riderNext);
    expect(vendorNext).toHaveBeenCalledWith();
    expect(riderNext).toHaveBeenCalledWith();
  });

  test('does not let a missing application or missing KYC row through',async()=>{
    query.mockResolvedValueOnce({rows:[]});
    const next=jest.fn();
    await authorize('vendor')({user:{id:'unregistered-user',roles:['vendor']}},{},next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({code:'VENDOR_NOT_APPROVED'}));
  });

  test('allows explicitly authorized Admin staff without requiring a personal vendor or rider application',async()=>{
    const req={user:{id:'admin-user',roles:['admin','vendor','rider']}};
    const next=jest.fn();
    await authorize('vendor','admin','super_admin')(req,{},next);
    expect(query).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith();
  });

  test('keeps a mixed staff/vendor account subject to approval on vendor-only routes',async()=>{
    query.mockResolvedValueOnce({rows:[{kyc_status:'pending'}]});
    const next=jest.fn();
    await authorize('vendor')({user:{id:'staff-vendor',roles:['admin','vendor']}},{},next);
    expect(query).toHaveBeenCalledWith(
      'SELECT kyc_status FROM vendors WHERE user_id = $1',
      ['staff-vendor']
    );
    expect(next).toHaveBeenCalledWith(expect.objectContaining({code:'VENDOR_NOT_APPROVED'}));
  });
});
