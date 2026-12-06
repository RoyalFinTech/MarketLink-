jest.mock('../../config/db',()=>({query:jest.fn(),withTransaction:jest.fn()}));
const {query,withTransaction}=require('../../config/db');
const {list,getById,update,create}=require('./service');

describe('product category filtering',()=>{
 beforeEach(()=>jest.clearAllMocks());
 test('binds a category ID in both the product list and count queries',async()=>{
  query.mockResolvedValueOnce({rows:[]}).mockResolvedValueOnce({rows:[{count:'0'}]});
  const result=await list({categoryId:17});
  expect(result.total).toBe(0);
  expect(query).toHaveBeenCalledTimes(2);
  const [listSql,listParams]=query.mock.calls[0];
  const [countSql,countParams]=query.mock.calls[1];
  expect(listSql).toContain('SELECT id FROM categories WHERE id=$1');
  expect(countSql).toContain('SELECT id FROM categories WHERE id=$1');
  expect(listParams).toEqual([17,20,0]);
  expect(countParams).toEqual([17]);
 });
 test('keeps search and category placeholders in the correct order',async()=>{
  query.mockResolvedValueOnce({rows:[]}).mockResolvedValueOnce({rows:[{count:'0'}]});
  await list({search:'rice',categoryId:17});
  const [listSql,listParams]=query.mock.calls[0];
  const [countSql,countParams]=query.mock.calls[1];
  expect(listSql).toContain('plainto_tsquery(\'english\',$1)');
  expect(listSql).toContain('SELECT id FROM categories WHERE id=$2');
  expect(countSql).toContain('plainto_tsquery(\'english\',$1)');
  expect(countSql).toContain('SELECT id FROM categories WHERE id=$2');
  expect(listParams).toEqual(['rice',17,20,0]);
  expect(countParams).toEqual(['rice',17]);
 });
 test('uses the recursive category branch so parent categories include active descendants',async()=>{
  query.mockResolvedValueOnce({rows:[]}).mockResolvedValueOnce({rows:[{count:'0'}]});
  await list({categoryId:17});
  expect(query.mock.calls[0][0]).toContain('WITH RECURSIVE category_branch');
  expect(query.mock.calls[0][0]).toContain('JOIN category_branch parent ON child.parent_id=parent.id');
 });
 test('clamps invalid catalog pagination before querying',async()=>{
  query.mockResolvedValueOnce({rows:[]}).mockResolvedValueOnce({rows:[{count:'0'}]});
  const result=await list({page:-5,limit:-2});
  expect(result).toMatchObject({page:1,limit:1});
  expect(query.mock.calls[0][1]).toEqual([1,0]);
 });

 test('keeps vendor and price filters aligned across list and count queries',async()=>{
  query.mockResolvedValueOnce({rows:[]}).mockResolvedValueOnce({rows:[{count:'0'}]});
  await list({vendorId:'vendor-1',minPrice:10,maxPrice:50});
  const [listSql,listParams]=query.mock.calls[0];
  const [countSql,countParams]=query.mock.calls[1];
  expect(listSql).toContain('p.vendor_id=$1');
  expect(listSql).toContain('(CASE WHEN p.admin_price_override_enabled THEN p.admin_price_override ELSE p.price END)>=$2');
  expect(listSql).toContain('(CASE WHEN p.admin_price_override_enabled THEN p.admin_price_override ELSE p.price END)<=$3');
  expect(countSql).toContain('p.vendor_id=$1');
  expect(countSql).toContain('(CASE WHEN p.admin_price_override_enabled THEN p.admin_price_override ELSE p.price END)>=$2');
  expect(countSql).toContain('(CASE WHEN p.admin_price_override_enabled THEN p.admin_price_override ELSE p.price END)<=$3');
  expect(listParams).toEqual(['vendor-1',10,50,20,0]);
  expect(countParams).toEqual(['vendor-1',10,50]);
 });
 test('keeps the vendors join in the count query for vendor-owned unpublished listings',async()=>{
  query.mockResolvedValueOnce({rows:[]}).mockResolvedValueOnce({rows:[{count:'0'}]});
  await list({vendorId:'vendor-1',includeAllStatuses:true});
  const [countSql,countParams]=query.mock.calls[1];
  expect(countSql).toContain('LEFT JOIN vendors v ON v.user_id=p.vendor_id');
  expect(countSql).toContain('WHERE p.vendor_id=$1');
  expect(countSql).not.toContain("p.status='active'");
  expect(countParams).toEqual(['vendor-1']);
 });
 test('rejects unpublished catalogue access without vendor ownership before querying',async()=>{
  await expect(list({includeAllStatuses:true})).rejects.toMatchObject({statusCode:403,code:'FORBIDDEN'});
  expect(query).not.toHaveBeenCalled();
 });

 test('public product listing returns only the effective customer price, not Admin or vendor-private data',async()=>{
  query.mockResolvedValueOnce({rows:[{id:'product-1',price:'125.00'}]}).mockResolvedValueOnce({rows:[{count:'1'}]});
  const result=await list({page:1,limit:20});
  expect(result.items[0]).toMatchObject({price:'125.00'});
  expect(result.items[0]).not.toHaveProperty('vendor_listed_price');
  expect(result.items[0]).not.toHaveProperty('admin_price_override');
  expect(result.items[0]).not.toHaveProperty('admin_price_override_enabled');
  expect(result.items[0]).not.toHaveProperty('admin_price_override_note');
  const sql=query.mock.calls[0][0];
  expect(sql).toContain('(CASE WHEN p.admin_price_override_enabled THEN p.admin_price_override ELSE p.price END) AS price');
  expect(sql).not.toContain('p.price AS vendor_listed_price');
  expect(sql).not.toContain('p.admin_price_override_note');
 });

 test('vendor-owned product listing keeps the vendor price separate from the customer price',async()=>{
  query.mockResolvedValueOnce({rows:[{id:'product-1',price:'100.00',effective_customer_price:'125.00',admin_pricing_adjusted:true}]}).mockResolvedValueOnce({rows:[{count:'1'}]});
  const result=await list({vendorId:'vendor-1',includeAllStatuses:true});
  expect(result.items[0]).toMatchObject({price:'100.00',effective_customer_price:'125.00',admin_pricing_adjusted:true});
  expect(query.mock.calls[0][0]).toContain('p.price AS price');
  expect(query.mock.calls[0][0]).toContain('AS effective_customer_price');
  expect(query.mock.calls[0][0]).toContain('AS admin_pricing_adjusted');
  expect(query.mock.calls[0][0]).not.toContain('admin_price_override_note');
 });

 test('public product details strip Admin override metadata and vendor base price',async()=>{
  query.mockResolvedValueOnce({rows:[{
    id:'product-1',price:'100.00',effective_customer_price:'125.00',vendor_listed_price:'100.00',
    admin_price_override:'125.00',admin_price_override_enabled:true,admin_price_override_by:'admin-id',
    admin_price_override_at:'2026-11-23T16:00:00.000Z',admin_price_override_note:'Private reason'
  }]});
  const product=await getById('product-1');
  expect(product.price).toBe(125);
  for(const key of ['vendor_listed_price','effective_customer_price','admin_price_override','admin_price_override_enabled','admin_price_override_by','admin_price_override_at','admin_price_override_note']){
    expect(product).not.toHaveProperty(key);
  }
 });

 test('product edits reject a selling price of zero',async()=>{
  query.mockResolvedValueOnce({rows:[{vendor_id:'vendor-1',price:'100.00',compare_at_price:null}]});
  await expect(update('product-1','vendor-1',false,{price:0})).rejects.toMatchObject({code:'INVALID_PRODUCT_PRICE'});
 });

 test('product edits reject a compare-at price that is not higher than the selling price',async()=>{
  query.mockResolvedValueOnce({rows:[{vendor_id:'vendor-1',price:'100.00',compare_at_price:null}]});
  await expect(update('product-1','vendor-1',false,{price:120,compareAtPrice:110})).rejects.toMatchObject({code:'INVALID_COMPARE_AT_PRICE'});
 });

 test('vendor category changes on existing listings require Admin review',async()=>{
  query.mockResolvedValueOnce({rows:[{vendor_id:'vendor-1',category_id:17,price:'100.00',compare_at_price:null}]})
    .mockResolvedValueOnce({rows:[{id:18}]});
  await expect(update('product-1','vendor-1',false,{categoryId:18})).rejects.toMatchObject({statusCode:409,code:'CATEGORY_CHANGE_REQUIRES_ADMIN_REVIEW'});
  expect(query).toHaveBeenCalledTimes(2);
 });

 test('product edits reject inactive categories',async()=>{
  query.mockResolvedValueOnce({rows:[{vendor_id:'vendor-1',price:'100.00',compare_at_price:null}]}).mockResolvedValueOnce({rows:[]});
  await expect(update('product-1','vendor-1',true,{categoryId:999})).rejects.toMatchObject({code:'INVALID_PRODUCT_CATEGORY'});
 });

 test('vendor product edits return their listed price and effective customer price without Admin audit fields',async()=>{
  query.mockResolvedValueOnce({rows:[{vendor_id:'vendor-1',price:'100.00',compare_at_price:null}]}).mockResolvedValueOnce({rows:[{
   id:'product-1',vendor_id:'vendor-1',price:'100.00',admin_price_override:'125.00',
   admin_price_override_enabled:true,admin_price_override_by:'admin-id',
   admin_price_override_at:'2026-11-23T16:00:00.000Z',admin_price_override_note:'Private reason'
  }]});
  const result=await update('product-1','vendor-1',false,{name:'Rice Plus'});
  expect(result).toMatchObject({price:'100.00',effective_customer_price:125,admin_pricing_adjusted:true});
  for(const key of ['admin_price_override','admin_price_override_enabled','admin_price_override_by','admin_price_override_at','admin_price_override_note']){
   expect(result).not.toHaveProperty(key);
  }
 });


 test('rejects arbitrary external product image URLs that are not registered MarketLink uploads',async()=>{
  const tx=jest.fn().mockResolvedValueOnce({rows:[]});
  withTransaction.mockImplementation(callback=>callback({query:tx}));
  await expect(create({
   vendorId:'22222222-2222-4222-8222-222222222222',categoryId:17,
   name:'Fresh tomatoes',price:100,imageUrl:'https://images.example.test/tomatoes.jpg'
  })).rejects.toMatchObject({statusCode:400,code:'UPLOAD_NOT_FOUND'});
  expect(tx.mock.calls[0][0]).toContain('FOR SHARE');
 });

 test('auto-approves a product only when the switch is ON and the listing passes screening',async()=>{
  const tx=jest.fn().mockResolvedValueOnce({rows:[{id:'66666666-6666-4666-8666-666666666666',uploaded_by:'22222222-2222-4222-8222-222222222222',purpose:'product-image',file_type:'image'}]});
  withTransaction.mockImplementation(callback=>callback({query:tx}));
  tx
   .mockResolvedValueOnce({rows:[]}) // shared settings lock
   .mockResolvedValueOnce({rows:[{value:{productAutoApprove:true}}]})
   .mockResolvedValueOnce({rows:[{id:17}]}) // active category
   .mockResolvedValueOnce({rows:[]}) // no duplicate listing
   .mockResolvedValueOnce({rows:[{id:'product-1',status:'active'}]})
   .mockResolvedValueOnce({rows:[]}) // inventory
   .mockResolvedValueOnce({rows:[]}) // primary image
   .mockResolvedValueOnce({rows:[]}); // system audit
  const result=await create({
   vendorId:'22222222-2222-4222-8222-222222222222',categoryId:17,name:'Fresh tomatoes',
   description:'Fresh local tomatoes',price:100,compareAtPrice:130,imageUrl:'https://api.marketlink.test/api/v1/uploads/66666666-6666-4666-8666-666666666666/profile-content'
  });
  expect(result).toMatchObject({id:'product-1',status:'active'});
  expect(tx.mock.calls[5][1][9]).toBe('active');
  expect(tx.mock.calls[8][0]).toContain('product.auto_approved');
 });

 test('keeps a product pending when the old price is invalid even if auto-approval is ON',async()=>{
  const tx=jest.fn().mockResolvedValueOnce({rows:[{id:'66666666-6666-4666-8666-666666666666',uploaded_by:'22222222-2222-4222-8222-222222222222',purpose:'product-image',file_type:'image'}]});
  withTransaction.mockImplementation(callback=>callback({query:tx}));
  tx
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[{value:{productAutoApprove:true}}]})
   .mockResolvedValueOnce({rows:[{id:17}]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[{id:'product-2',status:'pending_review'}]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[]}) // image
   .mockResolvedValueOnce({rows:[]}); // admin notification
  const result=await create({
   vendorId:'22222222-2222-4222-8222-222222222222',categoryId:17,name:'Fresh tomatoes',
   description:'Fresh local tomatoes',price:100,compareAtPrice:80,imageUrl:'https://api.marketlink.test/api/v1/uploads/66666666-6666-4666-8666-666666666666/profile-content'
  });
  expect(result.status).toBe('pending_review');
  expect(tx.mock.calls[5][1][9]).toBe('pending_review');
  expect(tx.mock.calls[8][0]).toContain('product_pending_review');
 });

 test('keeps a listing pending when the vendor chooses a different category from the confirmed suggestion',async()=>{
  query.mockResolvedValueOnce({rows:[{id:'66666666-6666-4666-8666-666666666666',uploaded_by:'22222222-2222-4222-8222-222222222222',purpose:'product-image',file_type:'image'}]});
  const tx=jest.fn();
  withTransaction.mockImplementation(callback=>callback({query:tx}));
  tx
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[{value:{productAutoApprove:true}}]})
   .mockResolvedValueOnce({rows:[{id:18}]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[{id:'product-3',status:'pending_review'}]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[]})
   .mockResolvedValueOnce({rows:[]});
  const result=await create({
   vendorId:'22222222-2222-4222-8222-222222222222',categoryId:18,suggestedCategoryId:17,
   name:'Fresh tomatoes',description:'Fresh local tomatoes',price:100,
   imageUrl:'https://api.marketlink.test/api/v1/uploads/66666666-6666-4666-8666-666666666666/profile-content'
  });
  expect(result.status).toBe('pending_review');
  expect(tx.mock.calls[4][1][9]).toBe('pending_review');
  expect(tx.mock.calls[7][0]).toContain('product_pending_review');
 });

 test('manual product approval requires an active category, valid photo and valid prices, then audits the decision',async()=>{
  const tx=jest.fn();
  withTransaction.mockImplementation(callback=>callback({query:tx}));
  tx.mockResolvedValueOnce({rows:[{
    id:'product-review-1',vendor_id:'22222222-2222-4222-8222-222222222222',status:'pending_review',name:'Rice',price:'100.00',
    compare_at_price:'130.00',category_id:17,active_category_id:17,
    primary_image_url:'https://api.marketlink.test/api/v1/uploads/66666666-6666-4666-8666-666666666666/profile-content',owned_primary_image_id:'66666666-6666-4666-8666-666666666666'
  }]})
   .mockResolvedValueOnce({rows:[{id:'66666666-6666-4666-8666-666666666666',uploaded_by:'22222222-2222-4222-8222-222222222222',purpose:'product-image',file_type:'image'}]})
   .mockResolvedValueOnce({rows:[{
    id:'product-review-1',status:'active',name:'Rice',price:'100.00',
    compare_at_price:'130.00',category_id:17,approved_at:'2026-12-05T21:00:00.000Z'
   }]})
   .mockResolvedValueOnce({rows:[]});
  const result=await require('./service').updateStatus('product-review-1',{id:'admin-1',role:'super_admin'},{status:'active'});
  expect(result.status).toBe('active');
  expect(tx.mock.calls[1][0]).toContain('FOR SHARE');
  expect(tx.mock.calls[2][0]).toContain("CASE WHEN $1='active' THEN now() ELSE NULL END");
  expect(tx.mock.calls[3][0]).toContain('product.status_changed');
 });

 test('manual product approval refuses a primary photo not uploaded by the listing vendor',async()=>{
  const tx=jest.fn();
  withTransaction.mockImplementation(callback=>callback({query:tx}));
  tx.mockResolvedValueOnce({rows:[{
    id:'product-review-unowned',status:'pending_review',name:'Rice',price:'100.00',
    compare_at_price:null,category_id:17,active_category_id:17,
    primary_image_url:'https://cdn.marketlink.test/rice.jpg',owned_primary_image_id:null
  }]});
  await expect(require('./service').updateStatus('product-review-unowned',{id:'admin-1',role:'admin'},{status:'active'}))
   .rejects.toMatchObject({statusCode:409,code:'PRODUCT_IMAGE_NOT_OWNED'});
  expect(tx).toHaveBeenCalledTimes(1);
 });

 test('manual product approval refuses a listing without a valid primary photo',async()=>{
  const tx=jest.fn();
  withTransaction.mockImplementation(callback=>callback({query:tx}));
  tx.mockResolvedValueOnce({rows:[{
    id:'product-review-2',status:'pending_review',name:'Rice',price:'100.00',
    compare_at_price:null,category_id:17,active_category_id:17,primary_image_url:null
  }]});
  await expect(require('./service').updateStatus('product-review-2',{id:'admin-1',role:'admin'},{status:'active'}))
   .rejects.toMatchObject({statusCode:409,code:'PRODUCT_IMAGE_REQUIRED'});
  expect(tx).toHaveBeenCalledTimes(1);
 });

 test('manual product approval refuses inactive or deleted categories',async()=>{
  const tx=jest.fn();
  withTransaction.mockImplementation(callback=>callback({query:tx}));
  tx.mockResolvedValueOnce({rows:[{
    id:'product-review-3',status:'pending_review',name:'Rice',price:'100.00',
    compare_at_price:null,category_id:17,active_category_id:null,
    primary_image_url:'https://cdn.marketlink.test/rice.jpg'
  }]});
  await expect(require('./service').updateStatus('product-review-3',{id:'admin-1',role:'admin'},{status:'active'}))
   .rejects.toMatchObject({statusCode:409,code:'PRODUCT_CATEGORY_NOT_APPROVABLE'});
  expect(tx).toHaveBeenCalledTimes(1);
 });

 test('product status review rejects non-Admin actors at the service boundary',async()=>{
  await expect(require('./service').updateStatus('product-review-4',{id:'moderator-1',role:'moderator'},{status:'active'}))
   .rejects.toMatchObject({statusCode:403,code:'PRODUCT_REVIEW_FORBIDDEN'});
  expect(withTransaction).not.toHaveBeenCalled();
 });

});
