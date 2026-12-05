'use strict';

const { query } = require('../../config/db');

const RULES = [
  { key:'groceries', terms:['vegetable','vegetables','tomato','tomatoes','onion','onions','pepper','potato','potatoes','carrot','cabbage','lettuce','cucumber','okra','spinach','fruit','fruits','banana','bananas','orange','mango','mangos','watermelon','rice','flour','sugar','salt','oil','palm oil','bread','milk','egg','eggs','beans','maize','corn','fish','meat','chicken','beef','fresh produce','grocery','groceries','juice','bottle water','water'] },
  { key:'pharmacies', terms:['medicine','medicines','drug','drugs','pharmacy','pharmacies','paracetamol','panadol','vitamin','vitamins','first aid','bandage','antiseptic','cough syrup','tablet','capsule','prescription','medical mask','thermometer'] },
  { key:'electronics', terms:['phone','smartphone','iphone','samsung','laptop','computer','tablet device','television','tv','radio','speaker','headphone','charger','power bank','cable','camera','printer','router','electronics'] },
  { key:'fashion', terms:['shirt','t shirt','trouser','trousers','dress','skirt','jeans','shoe','shoes','sneaker','sneakers','sandal','sandals','bag','handbag','hat','cap','clothing','clothes','fashion','watch','belt'] },
  { key:'beauty', terms:['makeup','cosmetic','cosmetics','skincare','skin care','lotion','perfume','fragrance','shampoo','conditioner','soap','hair cream','wig','nail polish','beauty'] },
  { key:'household', terms:['furniture','chair','table','bed','mattress','sofa','curtain','bedding','bucket','broom','cleaning liquid','detergent','kitchenware','cooker','refrigerator','fridge','fan','household'] },
  { key:'construction', terms:['cement','sand','gravel','iron rod','rebar','brick','bricks','paint','roofing','tiles','tile','plumbing pipe','building material','construction','nail','screw','timber'] },
  { key:'vehicles', terms:['car','cars','motorcycle','motorbike','bike','tyre','tire','car part','spare part','engine oil','helmet','vehicle','automotive'] },
  { key:'digital-goods', terms:['software','ebook','e book','online course','digital download','subscription code','game code','gift card','domain name','hosting'] },
  { key:'restaurants', terms:['restaurant meal','cooked meal','takeaway','take away','food delivery','catering','ready meal','lunch pack'] },
  { key:'gambian-food', terms:['domoda','benachin','benechin','yassa','plasas','superkanja','ebbeh','chereh','tapalapa','akara','mbahal'] },
  { key:'nigerian-food', terms:['jollof rice','egusi','pounded yam','suya','ofada','amala','eba','moi moi'] },
  { key:'international', terms:['pasta','pizza','sushi','noodles','taco','burger','imported food','international food'] },
  { key:'services', terms:['plumbing service','electrical repair','cleaning service','car wash','laundry service','repair service','photography service','delivery service','tailoring service'] },
  { key:'agriculture-farming', terms:['seed','seeds','fertilizer','fertiliser','animal feed','livestock','poultry feed','farm tool','farming','irrigation'] },
  { key:'retail-general-trading', terms:['general merchandise','wholesale goods','retail goods','trading goods'] },
  { key:'office-professional-services', terms:['office paper','printer ink','stationery','notebook','office supplies','accounting service','legal service','consulting'] },
  { key:'education-community', terms:['textbook','school book','exercise book','school supplies','learning material','educational toy'] },
  { key:'manufacturing-production', terms:['manufactured','packaging material','production equipment','workshop equipment'] },
  { key:'travel-hospitality', terms:['hotel booking','guest house','accommodation','tour package','travel ticket','tourism'] },
  { key:'health-wellness', terms:['gym equipment','fitness band','yoga mat','protein shaker','wellness service','fitness class','massage service'] },
  { key:'arts-events', terms:['event ticket','party decoration','artwork','painting','musical instrument','event planning','wedding decoration'] }
];

function normalize(value) {
  return String(value || '').toLowerCase().normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

function scoreCategory(name, description, category) {
  const text = ' ' + normalize(name + ' ' + (description || '')) + ' ';
  const rule = RULES.find(item => item.key === category.slug);
  if (!rule) return 0;
  let score = 0;
  for (const term of rule.terms) {
    const needle = ' ' + normalize(term) + ' ';
    if (text.includes(needle)) score = Math.max(score, term.includes(' ') ? 0.94 : 0.86);
  }
  return score;
}

async function suggestCategory({ name, description }) {
  const cleanName = String(name || '').trim();
  if (cleanName.length < 2) return { suggested:false, reason:'Enter a product name to receive a category suggestion.', category:null, confidence:0 };
  const { rows } = await query(
    'SELECT id,name,slug FROM categories WHERE deleted_at IS NULL AND is_active=TRUE ORDER BY sort_order ASC,name ASC'
  );
  const ranked = rows.map(category => ({ category, confidence:scoreCategory(cleanName, description, category) }))
    .filter(item => item.confidence > 0)
    .sort((a,b) => b.confidence-a.confidence);
  if (!ranked.length) return { suggested:false, reason:'No confident match. Please choose the category yourself; Admin can correct it during review.', category:null, confidence:0 };
  const best = ranked[0], second = ranked[1];
  if (best.confidence < 0.8 || (second && best.confidence === second.confidence)) {
    return { suggested:false, reason:'This product could fit more than one category. Please select the best category; Admin will review it.', category:null, confidence:best.confidence };
  }
  return { suggested:true, reason:'Suggested from the product name. Please confirm before submitting.', category:{id:best.category.id,name:best.category.name,slug:best.category.slug}, confidence:best.confidence };
}

module.exports = { suggestCategory, normalize, scoreCategory };
