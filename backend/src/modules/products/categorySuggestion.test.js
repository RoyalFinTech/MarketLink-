jest.mock('../../config/db',()=>({query:jest.fn()}));
const {query}=require('../../config/db');
const {suggestCategory}=require('./categorySuggestion');

const categories=[
 {id:5,name:'Groceries',slug:'groceries'},
 {id:6,name:'Pharmacies',slug:'pharmacies'},
 {id:7,name:'Electronics',slug:'electronics'},
 {id:8,name:'Fashion',slug:'fashion'}
];

describe('vendor product category suggestions',()=>{
 beforeEach(()=>{jest.clearAllMocks();query.mockResolvedValue({rows:categories});});
 test('suggests Groceries for fresh tomatoes and vegetables',async()=>{
  const result=await suggestCategory({name:'Fresh tomatoes'});
  expect(result).toMatchObject({suggested:true,category:{id:5,name:'Groceries',slug:'groceries'}});
 });
 test('suggests Pharmacies for medicine',async()=>{
  const result=await suggestCategory({name:'Paracetamol tablets'});
  expect(result).toMatchObject({suggested:true,category:{id:6,name:'Pharmacies'}});
 });
 test('does not guess when no category rule matches',async()=>{
  const result=await suggestCategory({name:'Handmade wooden keepsake'});
  expect(result.suggested).toBe(false);
  expect(result.category).toBeNull();
 });
 test('does not guess on a short or empty product name',async()=>{
  const result=await suggestCategory({name:' '});
  expect(result.suggested).toBe(false);
  expect(query).not.toHaveBeenCalled();
 });
});
