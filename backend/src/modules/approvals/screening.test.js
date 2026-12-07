'use strict';
const {screenVendor,screenRider,screenProduct}=require('./screening');

describe('approval screening is conservative',()=>{
  test('vendor with missing identity file is failed and cannot auto-approve',()=>{
    const r=screenVendor({businessName:'Test Store',businessAddress:'Banjul',phone:'1234567',nationalId:'ID-1',shopPhotoUrl:'https://cdn.example/shop.jpg',businessCategory:'Groceries'});
    expect(r.outcome).toBe('FAIL');
    expect(r.requiresHumanReview).toBe(true);
  });
  test('vendor with an unknown or inactive category cannot pass auto-approval screening',()=>{
    const r=screenVendor({businessName:'Test Store',businessAddress:'Banjul',phone:'1234567',nationalId:'ID-1',idDocumentUrl:'https://cdn.example/id.pdf',shopPhotoUrl:'https://cdn.example/shop.jpg',businessCategory:'Unknown',businessCategoryIsActive:false});
    expect(r.outcome).toBe('FAIL');
    expect(r.checks.find(c=>c.code==='business_category').status).toBe('FAIL');
  });
  test('complete vendor information passes completeness checks only',()=>{
    const r=screenVendor({businessName:'Test Store',businessAddress:'Banjul',phone:'1234567',nationalId:'ID-1',idDocumentUrl:'https://cdn.example/id.pdf',shopPhotoUrl:'https://cdn.example/shop.jpg',businessCategory:'Groceries'});
    expect(r.outcome).toBe('PASS');
    expect(r.limitations[0]).toMatch(/does not prove/i);
  });
  test('rider with missing licence document is failed',()=>{
    const r=screenRider({vehicleType:'motorcycle',plateNumber:'BJL-123',licenseNumber:'LIC-1',nationalId:'ID-1',idDocumentUrl:'https://cdn.example/id.pdf',vehiclePhotoUrl:'https://cdn.example/bike.jpg',mobileNumber:'1234567',address:'Banjul'});
    expect(r.outcome).toBe('FAIL');
  });
  test('invalid old price routes product to review',()=>{
    const r=screenProduct({name:'Tomatoes',imageUrl:'https://cdn.example/tomatoes.jpg',categoryId:1,price:100,compareAtPrice:80,description:'Fresh tomatoes'});
    expect(r.outcome).toBe('REVIEW');
  });
  test('missing category fails rather than guessing',()=>{
    const r=screenProduct({name:'Fresh tomatoes',imageUrl:'https://cdn.example/tomatoes.jpg',price:100,description:'Fresh'});
    expect(r.outcome).toBe('FAIL');
  });
});
