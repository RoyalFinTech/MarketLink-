-- Migration 051: complete the production MarketLink marketplace category set.
-- Production currently contains 22 active top-level categories. The original
-- category seed migration (007) created the first 14 only. This additive seed
-- fills the remaining eight categories in fresh or older environments.
-- Existing category records, IDs, names and relationships are left untouched.

INSERT INTO categories (name, slug, icon, sort_order, description) VALUES
  ('Agriculture & Farming', 'agriculture-farming', '🌾', 15, 'Farm inputs, seeds, livestock and agricultural products'),
  ('Retail & General Trading', 'retail-general-trading', '🛍️', 16, 'General retail shops, trading businesses and everyday merchandise'),
  ('Office & Professional Services', 'office-professional-services', '💼', 17, 'Office supplies and professional business services'),
  ('Education & Community', 'education-community', '📚', 18, 'Education, learning resources and community services'),
  ('Manufacturing & Production', 'manufacturing-production', '🏭', 19, 'Manufactured goods, workshops and production businesses'),
  ('Travel & Hospitality', 'travel-hospitality', '✈️', 20, 'Travel, accommodation, tourism and hospitality services'),
  ('Health & Wellness', 'health-wellness', '🩺', 21, 'Wellness, fitness and non-pharmacy health services'),
  ('Arts & Events', 'arts-events', '🎭', 22, 'Arts, entertainment, events and creative services')
ON CONFLICT (slug) DO NOTHING;
