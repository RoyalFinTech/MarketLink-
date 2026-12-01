# MarketLink Gambia — 22 production marketplace categories

## Source of truth

The additive seed for the eight categories absent from the original 007 seed is tracked as migration `051_seed_remaining_marketplace_categories.sql` (the live Supabase migration history already uses version 050 for financial onboarding indexes). The ordered category list below was read from the live MarketLink Supabase `public.categories` table on 2026-12-01. All 22 rows were active, top-level records with no parent category and no deletion timestamp. Preserve their production IDs, names, slugs and sort order. The customer frontend must continue loading the category tree from `ML_API.categories.getTree()`; do not replace it with a separate hardcoded category catalogue.

| ID | Sort order | Category | Slug | Artwork filename |
|---:|---:|---|---|---|
| 1 | 1 | Gambian Food | `gambian-food` | `gambian-food.webp` |
| 2 | 2 | Nigerian Food | `nigerian-food` | `nigerian-food.webp` |
| 3 | 3 | International | `international` | `international.webp` |
| 4 | 4 | Restaurants | `restaurants` | `restaurants.webp` |
| 5 | 5 | Groceries | `groceries` | `groceries.webp` |
| 6 | 6 | Pharmacies | `pharmacies` | `pharmacies.webp` |
| 7 | 7 | Electronics | `electronics` | `electronics.webp` |
| 8 | 8 | Fashion | `fashion` | `fashion.webp` |
| 9 | 9 | Beauty | `beauty` | `beauty.webp` |
| 10 | 10 | Household | `household` | `household.webp` |
| 11 | 11 | Construction | `construction` | `construction.webp` |
| 12 | 12 | Vehicles | `vehicles` | `vehicles.webp` |
| 13 | 13 | Services | `services` | `services.webp` |
| 14 | 14 | Digital Goods | `digital-goods` | `digital-goods.webp` |
| 15 | 15 | Agriculture & Farming | `agriculture-farming` | `agriculture-farming.webp` |
| 16 | 16 | Retail & General Trading | `retail-general-trading` | `retail-general-trading.webp` |
| 17 | 17 | Office & Professional Services | `office-professional-services` | `office-professional-services.webp` |
| 18 | 18 | Education & Community | `education-community` | `education-community.webp` |
| 19 | 19 | Manufacturing & Production | `manufacturing-production` | `manufacturing-production.webp` |
| 20 | 20 | Travel & Hospitality | `travel-hospitality` | `travel-hospitality.webp` |
| 21 | 21 | Health & Wellness | `health-wellness` | `health-wellness.webp` |
| 22 | 22 | Arts & Events | `arts-events` | `arts-events.webp` |

## Artwork preparation

- A 22-image, one-image-per-category WebP pack and visual contact-sheet preview have been generated for review.
- The images use a 3:2 crop and distinct scenes; the first six depict Gambian food, Nigerian food, international cuisine, restaurant dining, groceries and pharmacy products.
- The supplied nine-panel reference is used for matching clothing/fashion, beauty, electronics, household, construction, vehicles and health imagery where applicable.
- Remaining scenes cover services, digital goods, agriculture, general retail, office services, education, manufacturing, travel and hospitality, and arts/events.
- **Important release gate:** the generated WebP pack is not yet committed to `frontend/assets/` and is not yet referenced by the production frontend. Do not mark the category-photo rollout Live until the binary assets are committed, the frontend maps all 22 exact category slugs to unique atlas cells, and the deployed site is checked at mobile and desktop sizes.
- Keep the older fresh-produce subcategory atlas for tomato, onion, rice/grain, cooking oil/spices, carrots/root vegetables and leafy greens. Do not reuse those tiles for unrelated top-level categories.
- Do not use infographic/poster artwork with baked-in labels as category thumbnails. Keep category names as live frontend text, separate from the photos.

## Release checks

1. Verify 22 active production categories still arrive through the live category API.
2. Assert each top-level slug resolves to exactly one unique image cell.
3. Check each image loads, has the expected 3:2 crop, and is not blurry or stretched.
4. Confirm pharmacy artwork is pharmacy-specific and grocery artwork is grocery-specific.
5. Confirm no duplicate image positions across the 22 categories.
6. Test light/day and dark/night modes at 320–430 px mobile widths and desktop.
7. Bump the frontend service-worker cache version after the assets are committed.
8. Verify the Render frontend deployment is Live before calling the image rollout complete.
