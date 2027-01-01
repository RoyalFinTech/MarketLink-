import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const root = path.resolve('frontend');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
const adminEntry = fs.readFileSync(path.join(root, 'admin-entry.js'), 'utf8');
const premiumJs = fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8');
const parseJs = (source, label) => {
  try { new vm.Script(source, { filename: label }); }
  catch (error) { throw new Error(label + ': ' + error.message); }
};

for (const file of ['premium-marketlink.js', 'marketlink-i18n.js', 'service-worker.js']) {
  parseJs(fs.readFileSync(path.join(root, file), 'utf8'), file);
}

let inlineCount = 0;
const scriptTag = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
for (const match of html.matchAll(scriptTag)) {
  const attrs = match[1] || '';
  const source = match[2] || '';
  if (/\bsrc\s*=/.test(attrs) || /\btype\s*=\s*["'](?:application\/(?:ld\+json|json))["']/i.test(attrs) || !source.trim()) continue;
  parseJs(source, 'index.html inline script #' + (++inlineCount));
}

function pngDimensions(filePath) {
  const bytes = fs.readFileSync(filePath);
  assert.ok(bytes.length >= 24, 'PNG is too small: ' + filePath);
  assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'Invalid PNG signature: ' + filePath);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function jpegDimensions(bytes) {
  const startOfFrame = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) { offset++; continue; }
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length) break;
    const length = bytes.readUInt16BE(offset);
    if (length < 2 || offset + length > bytes.length) break;
    if (startOfFrame.has(marker)) {
      return { width: bytes.readUInt16BE(offset + 5), height: bytes.readUInt16BE(offset + 3) };
    }
    offset += length;
  }
  return null;
}

const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
assert.equal(manifest.display, 'standalone', 'PWA must use standalone display mode');
assert.equal(manifest.background_color, '#FFFFFF', 'PWA launch background must be white');
assert.ok(manifest.icons.length >= 1, 'PWA must declare at least one icon');
for (const icon of manifest.icons) {
  const iconPath = path.resolve(root, icon.src);
  assert.ok(fs.existsSync(iconPath), 'Missing PWA icon: ' + icon.src);
  if (icon.type === 'image/png') {
    const actual = pngDimensions(iconPath);
    const expected = String(icon.sizes || '').match(/^(\d+)x(\d+)$/);
    assert.ok(expected, 'PNG icon must declare explicit dimensions: ' + icon.src);
    assert.equal(actual.width, Number(expected[1]), 'Wrong PNG icon width: ' + icon.src);
    assert.equal(actual.height, Number(expected[2]), 'Wrong PNG icon height: ' + icon.src);
  }
}

const htmlJs = html.match(/<script\b[^>]*\bsrc=["']([^"']*premium-marketlink\.js[^"']*)["'][^>]*>/i);
const shellJs = serviceWorker.match(/["'](\.\/premium-marketlink\.js\?[^"']+)["']/i);
const htmlCss = html.match(/<link\b[^>]*href=["']([^"']*premium-marketlink\.css[^"']*)["'][^>]*>/i);
const shellCss = serviceWorker.match(/["'](\.\/premium-marketlink\.css\?[^"']+)["']/i);
assert.ok(htmlJs && shellJs, 'Homepage and service worker must both reference premium-marketlink.js');
assert.equal(htmlJs[1], shellJs[1], 'Service worker must cache the exact premium JS URL used by the homepage');
assert.ok(htmlCss && shellCss, 'Homepage and service worker must both reference premium-marketlink.css');
assert.equal(htmlCss[1], shellCss[1], 'Service worker must cache the exact premium CSS URL used by the homepage');
assert.match(serviceWorker, /CACHE_NAME\s*=\s*['"]marketlink-shell-v\d+['"]/, 'Service worker shell cache must be versioned');

const ogPreviewPath = path.join(root, 'assets', 'marketlink-og-preview.jpg');
assert.ok(fs.existsSync(ogPreviewPath), 'MarketLink WhatsApp/Open Graph preview image is missing');
const ogDimensions = jpegDimensions(fs.readFileSync(ogPreviewPath));
assert.deepEqual(ogDimensions, { width: 1200, height: 630 }, 'Open Graph preview must be exactly 1200 × 630 pixels');
assert.match(html, /property=["']og:image["']/, 'Open Graph image metadata is missing');
assert.match(html, /property=["']og:image:width["']\s+content=["']1200["']/, 'Open Graph image width metadata is missing');
assert.match(html, /property=["']og:image:height["']\s+content=["']630["']/, 'Open Graph image height metadata is missing');
const expectedOgUrl = 'https://marketlink-gambia-frontend.onrender.com/assets/marketlink-og-preview.jpg?v=20261104-r3';
assert.ok(html.includes('property="og:image" content="' + expectedOgUrl + '"'), 'Open Graph image URL must be current');
assert.ok(html.includes('property="og:image:secure_url" content="' + expectedOgUrl + '"'), 'Secure Open Graph image URL must match');
assert.ok(html.includes('name="twitter:image" content="' + expectedOgUrl + '"'), 'Twitter image URL must match');
assert.ok(fs.existsSync(path.join(root, 'assets', 'marketlink-logo.png')), 'Official MarketLink logo is missing');
assert.ok(fs.existsSync(path.join(root, 'assets', 'daha-wallet-eagle.webp')), 'Official DAHA eagle asset is missing');
assert.match(html, /daha-wallet-eagle\.webp/, 'Profile menu and legacy DAHA Wallet surfaces must use the eagle asset');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8'), /ml-app-footer[\s\S]*daha-wallet-eagle\.webp/, 'Persistent wallet navigation must carry the DAHA eagle');
const footerJs = fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8');
const productCategoryLoader = premiumJs.slice(premiumJs.indexOf('window.marketlinkLoadProductCategories=async function'), premiumJs.indexOf('window.marketlinkSuggestProductCategory='));
assert.ok(productCategoryLoader.includes('ML_API.categories.getTree()') && productCategoryLoader.includes('ML_API.categories.list({page:1,limit:200})') && productCategoryLoader.includes("select.dataset.loaded='1'"), 'Product category picker must load public category tree with paginated list fallback');
assert.doesNotMatch(premiumJs.slice(premiumJs.indexOf('window.marketlinkLoadProductCategories=async function'), premiumJs.indexOf('window.marketlinkSuggestProductCategory=')), /apiOk\\(\\)/, 'Public product categories must not be blocked by customer token state');
const footerCss = fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8');
assert.match(footerJs, /ml-footer-logo-plaque[\s\S]*marketlink-logo\.png/, 'Footer must display the official MarketLink logo plaque');
assert.match(footerJs, /ml-footer-main-links[\s\S]*ml-footer-wallet-group[\s\S]*ml-footer-policy-links/, 'Footer navigation must be divided into clearly named sections');
assert.match(footerJs, /ml-footer-credit[\s\S]*Powered by <strong>Royal FinTech Company/, 'Royal FinTech credit must appear in the footer bottom credit area');
assert.match(footerCss, /\.ml-footer-group\+\.ml-footer-group\s*\{[^}]*border-left/, 'Desktop footer sections must have clear separators');
assert.match(footerCss, /@media\(max-width:760px\)[\s\S]*\.ml-footer-group\+\.ml-footer-group\s*\{[^}]*border-left:0[^}]*border-top/, 'Mobile footer sections must stack with horizontal separators');
assert.match(footerCss, /body:has\(\.sheet-ov\.open\) #fab[\s\S]*#ai-min-bar/, 'Floating AI and support controls must hide while a sheet is open');
assert.match(footerCss, /#fab,#fab\.fab-visible\{z-index:450!important\}/, 'Floating controls must remain below sheet overlays');
assert.ok(fs.existsSync(path.join(root, 'assets', 'apple-touch-icon-180.png')), 'Apple touch icon is missing');

assert.match(html, /rel=["']manifest["'][^>]*manifest\.webmanifest/i, 'HTML must link the PWA manifest');
assert.match(html, /id=["']scr-returning["']/, 'Returning-user PIN screen is missing');
const returningLoginStart = html.indexOf('async function doLogin()');
const returningLoginEnd = html.indexOf('\nfunction doOTP', returningLoginStart + 1);
const returningLogin = html.slice(returningLoginStart, returningLoginEnd > returningLoginStart ? returningLoginEnd : returningLoginStart + 9000);
assert.ok(returningLogin.includes('if(returning){') && returningLogin.includes("fetch(apiBase+'/health'"), 'Returning-user PIN login must wake the production API before credential verification');
assert.ok(returningLogin.includes('120000') && returningLogin.includes('healthDeadlineTimer'), 'Returning-user API wake-up must allow Render Free cold starts');
assert.ok(returningLogin.includes('MarketLink server could not be reached'), 'Returning-user API wake-up must show a clear connection-specific error');
assert.match(html, /window\.ML_Premium&&typeof window\.ML_Premium\.load==='function'/, 'goApp must explicitly invoke the premium home renderer');
assert.match(html, /Opening your premium marketplace/, 'goApp must show the premium loading state immediately');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8'), /async function loadLiveHome\(\)[\s\S]*?renderPremiumHome\(\);[\s\S]*?var dataRequest=Promise\.all/, 'Premium home must paint before background API enrichment begins');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8'), /load:loadLiveHome/, 'Premium module must expose the startup entry point used by session restoration');
assert.match(html, /window\.__ML_START_PREMIUM_HOME=startPendingPremiumHome/, 'Session restoration must have a direct premium startup bridge');
assert.match(html, /legacy homepage renderer is intentionally/, 'Legacy home must not render over the premium home');
assert.doesNotMatch(html, /setTimeout\(function\(\)\{goApp\(\);toast\('Welcome,.*?\},(?:300|1000)\);/, 'Successful new-account creation must not wait on arbitrary post-auth timers');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8'), /Do not call or depend on the retired legacy homepage/, 'Premium bundle reconciliation must not depend on legacy renderer');
assert.match(fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8'), /Promise\.all\(APP_SHELL\.filter/, 'PWA installation must tolerate optional asset failures');
assert.match(html, /legacy homepage renderer is intentionally/, 'The legacy homepage must remain a compatibility bridge and never render over the premium home');
assert.doesNotMatch(html, /else\{renderHome\(\);\}/, 'Legacy homepage fallback must be removed');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8'), /reconcilePremiumHomeAfterBundleLoad/, 'Deferred premium bundle must reconcile sessions restored before it loaded');
assert.doesNotMatch(fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8'), /!ML_API\|\|!ML_API\.auth/, 'Premium reconciliation must not depend on ML_API initialization order');
assert.match(html, /navigator\.serviceWorker\.register\([^;]*updateViaCache:'none'/, 'PWA registration must bypass stale HTTP-cached service-worker scripts');
assert.match(html, /reg\.update\(\)/, 'PWA must check for the latest service-worker shell on app launch');
assert.ok(html.includes("host==='royalfintech.github.io'") && html.includes("path.indexOf('/MarketLink-/')===0"), 'Legacy Pages entry must be redirected');
assert.ok(html.includes("location.replace('https://marketlink-gambia-frontend.onrender.com/"), 'Legacy Pages must redirect to canonical premium app');
assert.doesNotMatch(html, /Modem Pay|Royal Wallet/i, 'Customer-facing HTML must use private payment branding and DAHA Wallet');
assert.match(html, /premium-canonical-r16/, 'Production shell version marker must be current');
assert.match(html, /marketlink-premium-canonical-r81/, 'Premium JS URL must be revised');
assert.match(html, /marketlink-premium-canonical-r57/, 'Premium CSS URL must be revised');
assert.match(serviceWorker, /marketlink-shell-v101/, 'PWA cache must be bumped');
assert.ok(serviceWorker.includes('MarketLink%20Affiliate%20Partner%20Programme.png'), 'PWA shell must precache the exact affiliate programme artwork');
assert.ok(serviceWorker.includes('MarketLink%20Office%20and%20Marketplace%20Hub.png'), 'PWA shell must precache the MarketLink office and marketplace artwork');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8'), /#scr-onboard\.ml-onboard-screen\{top:30px!important/, 'Onboarding screen must start below the fixed announcement ticker');


assert.ok(premiumJs.includes("if(label==='DAHA Wallet')return 'wallet';"), 'DAHA Wallet must route through the backend wallet payment method');
assert.match(premiumJs, /return \['facebook','instagram','tiktok','youtube','whatsapp','website'\]\.filter/, 'Admin application review must display submitted WhatsApp social profile URLs alongside other platforms');
assert.match(premiumJs, /function roleAccessCard\(role,application,icon,title,description,applyTitle,applyDescription,applyAction\)/, 'Profile role cards must use the current application KYC state');
assert.match(premiumJs, /if\(hasRole&&status==='approved'\)/, 'Vendor and rider dashboard cards must only advertise workspace access for approved applications');
assert.match(premiumJs, /Pending Admin review[\s\S]*?Workspace access opens after approval/, 'Pending vendor and rider applications must show an explicit review state instead of a dashboard invitation');
assert.ok(premiumJs.includes('Vendor workspace') && premiumJs.includes('Opens after Admin approval; pending applications remain locked.'), 'Vendor home entry must explain the approval gate');
assert.ok(premiumJs.includes('Rider workspace') && premiumJs.includes('Opens after Admin approval; pending applications remain locked.'), 'Rider home entry must explain the approval gate');
assert.match(premiumJs, /status==='rejected'[\s\S]*?status==='suspended'/, 'Rejected and suspended applications must remain out of the dashboard entry state');
assert.match(premiumJs, /var status=String\(profile&&profile\.kyc_status\|\|''\)\.toLowerCase\(\);[\s\S]*?if\(status!=='approved'\)/, 'Dashboard entry must verify the persisted server-side KYC status before switching workspaces');

assert.match(html, /S\.vForm\.socialLinks=\{\};[\s\S]*?\['facebook','instagram','tiktok','youtube','whatsapp','website'\]\.forEach/, 'Vendor application must retain all entered social-profile URLs, including WhatsApp');
assert.match(html, /S\.rForm\.socialLinks=\{\};[\s\S]*?\['facebook','instagram','tiktok','youtube','whatsapp','website'\]\.forEach/, 'Rider application must retain all entered social-profile URLs, including WhatsApp');
assert.equal((premiumJs.match(/socialLinks:f\.socialLinks\|\|\{\}/g)||[]).length, 2, 'Vendor and rider application submissions must both send saved social-profile URLs to the backend');

assert.match(premiumJs, /var options=\[\['Cash on Delivery','cod'\],\['DAHA Wallet','wallet'\]\]/, 'Cash on Delivery and DAHA Wallet must always remain available independently of external payment credentials');
assert.match(premiumJs, /capabilities&&capabilities\.directMobileMoney\)options\.push\(\['Wave','wave'\],\['AfriMoney','afrimoney'\],\['QMoney','qmoney'\]\)/, 'Direct mobile-money methods must only appear when the backend explicitly enables them');
assert.ok(premiumJs.includes('startRiderAvailabilityLocationSharing'), 'Rider online mode must support opt-in nearby availability location');
assert.ok(premiumJs.includes('resumeRiderAvailabilityLocationSharing'), 'Rider availability location must resume safely after dashboard refresh');
assert.ok(premiumJs.includes('await ML_API.delivery.decline(String(id))'), 'Rider decline must call the backend and free the delivery assignment');
assert.doesNotMatch(premiumJs, /Delivery decline is not exposed as a separate backend action/, 'Premium rider dashboard must not show a disabled decline placeholder');
assert.ok(premiumJs.includes('Powered by <b>Royal FinTech</b>'), 'DAHA Wallet must show Royal FinTech branding');
assert.ok(premiumJs.includes('confirmCodPayment'), 'Admin dashboard must expose COD reconciliation controls');
assert.ok(premiumJs.includes('pendingCod'), 'Admin dashboard must load the protected COD reconciliation queue');
assert.ok(fs.readFileSync(path.join(root, 'index.html'), 'utf8').includes("pendingCod: function(qs)"), 'Frontend payment API must expose the COD admin queue client');
assert.doesNotMatch(premiumJs, /Modem Pay/i, 'Internal payment gateway name must not appear in customer-facing frontend');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8'), /installPremiumPullToRefresh/, 'Pull-to-refresh handler is missing');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8'), /ml-home-refresh/, 'Premium desktop refresh control is missing');
assert.ok(premiumJs.includes('refreshCurrentView'), 'A shared refresh dispatcher must refresh the active app view');
assert.ok(html.includes("var roleLanding=(preferredRole&&marketLinkRoles.indexOf(preferredRole)>-1)?preferredRole:null;"), 'Sign-in must default to premium home unless a role dashboard was explicitly selected');
assert.match(html, /ml-vendor-dashboard/, 'Vendor dashboard must use the premium responsive shell');
assert.match(html, /ml-rider-dashboard/, 'Rider dashboard must use the premium responsive shell');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8'), /MarketLink premium role dashboards/, 'Premium role dashboard styling must be present');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8'), /@media\(min-width:821px\)\{\s*#app\{width:100%!important;max-width:none!important/, 'Desktop app must not remain trapped in the legacy 430px mobile frame');
assert.doesNotMatch(html, /marketLinkRoles\.indexOf\('vendor'\)>-1\?'vendor':marketLinkRoles\.indexOf\('rider'\)>-1\?'rider'/, 'Role claims must not silently redirect users into legacy role dashboards');
assert.match(fs.readFileSync(path.join(root, 'MarketLink (7).html'), 'utf8'), /ml_release=20261106-premium-r34/, 'Legacy HTML shortcut must force the current canonical app release');
assert.match(fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8'), /marketlink-shell-v101/, 'PWA shell cache must be invalidated for the current release');
assert.doesNotMatch(premiumJs, /ml-global-refresh|installDesktopRefresh/, 'Desktop app-wide floating refresh button must be removed');
assert.match(premiumJs, /if\(floatingAction\)\{[\s\S]*?window\.matchMedia&&window\.matchMedia\('\(min-width: 721px\)'\)\.matches[\s\S]*?floatingAction\.classList\.add\('fab-visible'\)/, 'Admin desktop workspace must keep floating AI and contact actions visible');
assert.match(premiumJs, /var dahaBalanceVisible=false;/, 'DAHA wallet balances must be masked by default until the user reveals them');
assert.match(premiumJs, /async function renderPremiumWalletPage\(root\)\{\s*if\(!root\)return;\s*\/\/ Re-mask balances whenever the wallet is opened or refreshed; revealing is session-local to this view\.\s*dahaBalanceVisible=false;/, 'Reopening or refreshing the wallet must re-mask balances');
assert.match(premiumJs, /ml-daha-top-refresh/, 'Wallet refresh action must remain in the wallet header');
assert.ok(premiumJs.includes("if(tab==='vendordash')") && premiumJs.includes('return loadVendorLiveData()'), 'Vendor refresh must reload backend data');
assert.ok(premiumJs.includes("if(tab==='riderdash')") && premiumJs.includes('return loadRiderLiveData()'), 'Rider refresh must reload backend data');
assert.ok(premiumJs.includes("apiOk()&&S.vSubTab==='wallet'") && premiumJs.includes("apiOk()&&S.rSubTab==='wallet'"), 'Vendor and rider wallet tabs must route to the shared DAHA ledger');
assert.doesNotMatch(fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8'), /\.ml-global-refresh/, 'Floating desktop refresh overlay must be removed');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8'), /font-family:inherit;font-size:13px;font-weight:600;line-height:1\.4/, 'DAHA wallet inputs must use explicit readable typography');
assert.doesNotMatch(fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8'), /font:600 13px inherit/, 'Invalid DAHA wallet font shorthand must be removed');
assert.match(html, /ml_onboarding_seen_v1/, 'Onboarding completion must persist');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8'), /#scr-onboard\.ml-onboard-screen\{background:#fff!important\}/, 'Onboarding white theme override is missing');
console.log('MarketLink frontend checks passed: external JS, ' + inlineCount + ' inline scripts, synchronized PWA cache, manifest/icons, 1200 × 630 social image, returning PIN route and white first-run theme.');

assert.match(html, /marketlink:premium-ready/, 'App startup must wait for the deferred premium bundle ready event');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8'), /dispatchEvent\(new Event\('marketlink:premium-ready'\)\)/, 'Premium bundle must signal readiness after initialization');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8'), /Module initialization failed before API registration/, 'Premium bundle must surface early initialization exceptions');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8'), /marketlink:premium-error/, 'Premium startup exceptions must emit a diagnostic event');

assert.match(html, /function retryPremiumBundle\(\)[\s\S]*?ml_retry=/, 'Premium startup must force a fresh bundle request when the entry point is missing');
assert.match(html, /var bootDetail=window\.__ML_PREMIUM_BOOT_ERROR\|\|window\.__ML_PREMIUM_SCRIPT_ERROR/, 'Premium retry diagnostic must include captured script execution errors');
assert.match(html, /Release: premium-r58 · Cache: shell-v66/, 'Premium startup diagnostic must identify the deployed release and cache versions');
assert.match(serviceWorker, /isPremiumExecutable[\s\S]*?fetch\(request\)/, 'Premium JavaScript must use network-first delivery to prevent stale bundle cache from masking releases');

assert.match(html, /function marketlinkUploadChoice\(/, 'Vendor and rider onboarding must use the shared device/camera upload control');
assert.match(html, /Choose from device/, 'Onboarding must expose a device file picker');
assert.match(html, /Take photo/, 'Onboarding must expose a camera option');
assert.match(html, /marketlinkUploadChoice\('va-shop-file','photoFile'/, 'Vendor shop logo must offer device and camera selection');
assert.match(html, /marketlinkUploadChoice\('ra-profile-input','profilePhotoFile'/, 'Rider profile photo must offer device and camera selection');
assert.match(html, /var cameraId=id\+'-camera'/, 'Camera capture must be a separate input, not a restriction on the device picker');

assert.match(html, /accept="image\/jpeg,image\/png" capture=/, 'Camera capture must use formats accepted by identity and profile-photo validators');

assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8'), /Cash deposit queue unavailable/, 'Admin must distinguish cash-deposit API errors from an empty queue');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8'), /COD payment queue unavailable/, 'Admin must distinguish COD payment API errors from an empty queue');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8'), /View rider receipt/, 'Admin financial reconciliation must expose the protected rider receipt');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8'), /Verify deposit/, 'Admin financial reconciliation must expose deposit verification');
assert.match(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), /codRemittanceNote/, 'Rider delivery history must receive the Admin remittance review note');
assert.match(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), /Previous deposit rejected/, 'Riders must see why a cash deposit was rejected before resubmitting');
assert.match(fs.readFileSync(path.join(root, 'admin-entry.js'), 'utf8'), /__ML_ADMIN_START_CHAT/, 'CRM must expose a direct chat action for customer, vendor and rider accounts');
assert.match(fs.readFileSync(path.join(root, 'admin-entry.js'), 'utf8'), /Start direct chat/, 'CRM profile must provide an obvious direct chat control');
assert.ok(fs.readFileSync(path.join(root, 'admin-entry.js'), 'utf8').includes("replace(/\\D/g, '')"), 'Admin phone normalization must strip non-digits before validating the selected network number');
assert.ok(!fs.readFileSync(path.join(root, 'admin-entry.js'), 'utf8').includes(String.raw`replace(/\\D/g, '')`), 'Admin phone selector must not use an escaped literal-backslash regex');
assert.match(html, /id="va-phone" maxlength="9"/, 'Vendor contact input must accept the full nine-digit Gambian number');
assert.match(html, /id="ra-phone" maxlength="9"/, 'Rider contact input must accept the full nine-digit Gambian number');
assert.match(html, /Gamcel \(full 9 digits\)/, 'Gamcel selector must request the complete nine-digit national number');
assert.match(html, /Other \(full 9 digits\)/, 'Other or unclassified Gambian prefixes must be entered as nine digits without guessing a carrier');
assert.ok(html.includes("if(d.length===9)return /^[1-9]\\d{8}$/.test(d)?d:null;"), 'Frontend phone normalization must accept structurally valid nine-digit Gambian numbers without stale carrier metadata');
assert.ok(premiumJs.includes("national.length===7?7:9"), 'Admin login must request nine digits for new Gamcel numbers while retaining legacy sign-in compatibility');
assert.ok(premiumJs.includes("OTHER:{prefix:'',legacy:/^\\d{9}$/}"), 'Admin login must accept a full nine-digit national number when no known carrier prefix applies');
assert.match(html, /slice\(0,9\)/, 'Rider/vendor onboarding must preserve all nine national digits');
const phoneUtil = fs.readFileSync(path.join(root, '..', 'backend/src/utils/phone.js'), 'utf8');
assert.ok(phoneUtil.includes("if (digits.length === 9) return /^[1-9]\\d{8}$/.test(digits) ? digits : null;"), 'Phone normalization must accept structurally valid nine-digit Gambian national numbers without guessing carrier prefixes');
assert.match(html, /Enter all 9 digits; MarketLink adds no extra prefix/, 'Gamcel phone guidance must ask for the full nine-digit number');
const riderPhoneRoutes = fs.readFileSync(path.join(root, '..', 'backend/src/modules/riders/routes.js'), 'utf8');
const vendorPhoneRoutes = fs.readFileSync(path.join(root, '..', 'backend/src/modules/vendors/routes.js'), 'utf8');
assert.match(riderPhoneRoutes, /\\\+220\\d\{9\}/, 'Rider contact routes must accept nine-digit Gambian national numbers');
assert.match(vendorPhoneRoutes, /\\\+220\\d\{9\}/, 'Vendor contact routes must accept nine-digit Gambian national numbers');
assert.equal(vendorPhoneRoutes.split("['facebook','instagram','tiktok','youtube','whatsapp','website']").length - 1, 2, 'Vendor registration and profile updates must allow WhatsApp social profile URLs');
assert.equal(riderPhoneRoutes.split("['facebook','instagram','tiktok','youtube','whatsapp','website']").length - 1, 2, 'Rider registration and profile updates must allow WhatsApp social profile URLs');
assert.ok(fs.readFileSync(path.join(root, '..', 'backend/src/modules/vendors/service.js'), 'utf8').includes("key === 'whatsapp'") && fs.readFileSync(path.join(root, '..', 'backend/src/modules/vendors/service.js'), 'utf8').includes('wa.me'), 'Vendor service must restrict WhatsApp profile links to official hosts');
assert.ok(fs.readFileSync(path.join(root, '..', 'backend/src/modules/riders/service.js'), 'utf8').includes("key === 'whatsapp'") && fs.readFileSync(path.join(root, '..', 'backend/src/modules/riders/service.js'), 'utf8').includes('wa.me'), 'Rider service must restrict WhatsApp profile links to official hosts');



assert.match(html, /whatsappNumber:f\.whatsappNumber\|\|null/, 'Vendor application must persist the supplied WhatsApp contact');
assert.match(html, /mobileNumber:f\.whatsappNumber\|\|null/, 'Rider application must persist the supplied nine-digit mobile contact');
assert.equal(html.split("['whatsapp','WhatsApp','https://wa.me/220XXXXXXXXX','whatsapp.svg']").length - 1, 2, 'Vendor and rider application forms must each show the official WhatsApp logo and social-profile URL field');
assert.ok(html.includes("['facebook','instagram','tiktok','youtube','whatsapp','website']"), 'Vendor and rider social-profile payloads must include WhatsApp alongside the other platforms');

assert.match(premiumJs, /ml-daha-deposit-number[\s\S]*?maxlength="7"/, 'DAHA mobile-money deposit must collect seven subscriber digits after a selected network prefix');
assert.match(premiumJs, /id="ml-daha-deposit-prefix"[\s\S]*?Africell \(87\)[\s\S]*?QCell \(83\)[\s\S]*?Comium \(86\)/, 'DAHA deposits must provide the supported Gambian mobile network prefixes');
assert.match(premiumJs, /depositPrefix\+depositDigits/, 'DAHA deposits must compose the full national number before calling the backend');
assert.match(premiumJs, /id="ml-daha-payout-number"[\s\S]*?maxlength="7"/, 'Saved vendor/rider payout profiles must collect seven subscriber digits');
assert.match(premiumJs, /id="ml-daha-withdraw-number"[\s\S]*?maxlength="7"/, 'Withdrawal requests must collect seven subscriber digits');
assert.match(premiumJs, /payoutPrefix\+payoutDigits/, 'Saved payout profiles must compose the full nine-digit national number');
assert.match(premiumJs, /prefix\+subscriber/, 'Withdrawal requests must compose the full nine-digit national number');
assert.match(premiumJs, /id="ml-checkout-mobile-prefix"[\s\S]*?Africell \(87\)[\s\S]*?QCell \(83\)[\s\S]*?Comium \(86\)/, 'Direct customer checkout must offer the supported Gambian network prefixes');
assert.match(premiumJs, /id="ml-checkout-mobile-number"[\s\S]*?maxlength="7"/, 'Direct customer checkout must collect seven subscriber digits after the selected prefix');
assert.match(premiumJs, /accountNumber=checkoutPrefix\+checkoutSubscriber/, 'Direct customer checkout must compose the complete nine-digit national number before payment');
assert.match(premiumJs, /\^\(87\|86\|83\)\\d\{7\}\$/, 'DAHA mobile-money input must validate its two-digit network prefix plus seven digits');
assert.match(fs.readFileSync(path.join(root, '..', 'backend/src/modules/wallets/service.js'), 'utf8'), /nationalAccountNumber\.slice\(2\)/, 'Backend must send the seven subscriber digits to Modem Pay only after validating the full nine-digit national number');
assert.match(fs.readFileSync(path.join(root, '..', 'backend/src/modules/wallets/routes.js'), 'utf8'), /matches\(\/\^\(87\|86\|83\)\\d\{7\}\$\/\)/, 'Wallet API must validate full nine-digit Gambian mobile numbers');


assert.match(html, /maxlength="9"[^>]*id="lphone"/, 'Customer login must accept the full nine-digit Gambian national number');
assert.match(html, /maxlength="9"[^>]*id="rphone"/, 'New customer registration must accept nine national digits');
assert.match(html, /Enter the full 9-digit Gambian mobile number/, 'Customer registration must reject legacy seven-digit numbers');
assert.match(fs.readFileSync(path.join(root, '..', 'backend/src/modules/auth/service.js'), 'utf8'), /canonicalRegistrationPhone/, 'Backend must enforce nine-digit Gambian numbers for new registrations');

assert.match(premiumJs, /function flattenMarketLinkCategoryTree/, 'Customer category rendering must flatten the live parent/child category tree');

const categoryPhotoBlock = premiumJs.match(/var categoryPhotoTiles=\{([\s\S]*?)\n    \};/);
assert.ok(categoryPhotoBlock, 'All production categories must use an explicit photo-atlas tile map');
const categoryPhotoEntries = [...categoryPhotoBlock[1].matchAll(/'([^']+)':\['([^']+)','([^']+)'\]/g)];
assert.equal(categoryPhotoEntries.length, 22, 'The category artwork map must cover all 22 production top-level categories');
assert.equal(new Set(categoryPhotoEntries.map(entry => entry[2])).size, 22, 'Every production category must use a unique photo-atlas position');
for (const name of [
  'gambian food','nigerian food','international','restaurants','groceries','pharmacies',
  'electronics','fashion','beauty','household','construction','vehicles','services',
  'digital goods','agriculture & farming','retail & general trading',
  'office & professional services','education & community','manufacturing & production',
  'travel & hospitality','health & wellness','arts & events'
]) assert.ok(categoryPhotoEntries.some(entry => entry[1] === name), 'Missing category artwork mapping: ' + name);
assert.match(premiumJs, /marketlink-category-atlas-22\.webp/, 'The unique 22-cell photographic atlas must be the primary category image layer');
assert.match(premiumJs, /--ml-category-size:400% 600%,300% 300%/, 'The 22-cell atlas must use its 4×6 crop grid and preserve the legacy photo fallback');

assert.ok(premiumJs.includes("if(/mobility|vehicle|car|motorbike|motorcycle|transport|delivery|automotive/.test(n))"), 'The Mobility category must map to the mobility artwork tile');
assert.match(premiumJs, /var atlas='\.\/assets\/marketlink-category-photo-atlas\.webp';/, 'Customer category cards must use the uploaded photographic category atlas');
for (const [label, rule] of [
  ['Clothing', "if(/clothing|fashion|shoe|fabric|tailor|apparel|garment|textile/.test(n))"],
  ['Beauty', "if(/beauty|hair|salon|cosmetic|skin care|skincare|jewel|accessor|personal care/.test(n))"],
  ['Electronics', "if(/electronics|digital|phone|computer|laptop|mobile|telecommunication|electrical/.test(n))"],
  ['Groceries', "if(/grocery|grocer|produce|vegetable|fruit|farm|agricultur|livestock|poultry|fish market/.test(n))"],
  ['Food', "if(/food|meal|restaurant|catering|fufu|benachin|benetin|domoda|gambian food|nigerian food|cooked|seafood|bakery|snack|drink/.test(n))"],
  ['Home', "if(/home|household|kitchen|furniture|appliance|homeware/.test(n))"],
  ['Hardware', "if(/construction|building|hardware|tools|plumbing|paint|industrial supplies/.test(n))"],
  ['Mobility', "if(/mobility|vehicle|car|motorbike|motorcycle|transport|delivery|automotive/.test(n))"],
  ['Health', "if(/pharmacy|medicine|health|medical|wellness|first aid/.test(n))"]
]) assert.ok(premiumJs.includes(rule), label + ' must retain its dedicated photo-atlas mapping');

assert.match(premiumJs, /flattenMarketLinkCategoryTree\(liveCategories\)/, 'Home and category browsing must expose nested live categories');
assert.match(fs.readFileSync(path.join(root, '..', 'backend/src/modules/products/service.js'), 'utf8'), /WITH RECURSIVE category_branch/, 'Selecting a parent category must include products in its active child categories');
assert.match(html, /marketlinkLoadVendorCategories/, 'Vendor onboarding must load categories from the live MarketLink category service');
assert.ok(html.includes('ML_API.categories.getTree()'), 'Vendor onboarding must load the canonical live MarketLink category tree first');
assert.ok(html.includes('ML_API.categories.list({page:1,limit:200})'), 'Vendor onboarding must fall back to the live paginated category list');
assert.ok(html.includes('ml-category-retry'), 'Vendor category load failures must expose a working retry action');
assert.ok(html.includes('var cats=[];'), 'Vendor onboarding must not offer a stale hard-coded category catalogue');
assert.ok(premiumJs.includes('MarketLink%20Affiliate%20Partner%20Programme.png'), 'Affiliate carousel must use the exact uploaded MarketLink partner-programme artwork');
assert.ok(premiumJs.includes('ml-promo-affiliate-artwork') && premiumJs.includes('ml-promo-affiliate-art'), 'Affiliate artwork must render as a complete image without duplicate overlay branding');
assert.ok(premiumJs.includes('ml-promo-affiliate-brand') && premiumJs.includes('ml-promo-commission') && premiumJs.includes('<strong>2%</strong>'), 'Affiliate slide must show the branded logo plaque and prominent 2% commission panel');
assert.ok(premiumJs.includes('successfully completed through your affiliate link'), 'Affiliate commission copy must explain that eligible sales must complete');
assert.ok(fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8').includes('.ml-promo-affiliate-brand>span'), 'Affiliate logo plaque must use the premium bordered brand treatment');
assert.ok(fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8').includes('.ml-promo-affiliate-action'), 'Affiliate apply action must sit in its own responsive footer below the artwork');
assert.ok(premiumJs.includes("esc(p.body)+'</p></div>'+") && premiumJs.includes('<button class="ml-promo-cta"'), 'Promo CTA must sit outside the text column so it can be positioned safely');
const promoCss = fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8');
assert.ok(promoCss.includes('.ml-promo-panel .ml-promo-cta{') && promoCss.includes('position:absolute!important'), 'Promo actions must use independent safe-area positioning');
assert.ok(promoCss.includes('.ml-promo-panel.ml-promo-shop .ml-promo-cta{left:auto!important;right:18px!important;bottom:18px!important}'), 'Mobile grocery CTA must move away from the shopper face');
assert.match(html, /dataset\.loaded!==\x271\x27/, 'Vendor onboarding must wait for the live category list instead of submitting stale hard-coded options');
assert.match(fs.readFileSync(path.join(root, '..', 'backend/src/modules/vendors/service.js'), 'utf8'), /normalizeGambianContact\(whatsappNumber/, 'Vendor backend must validate the independently supplied WhatsApp contact number');
const riderService = fs.readFileSync(path.join(root, '..', 'backend/src/modules/riders/service.js'), 'utf8');
assert.match(riderService, /normalizeGambianContact\(whatsappNumber/, 'Rider backend must validate the independently supplied WhatsApp contact number');
assert.match(riderService, /distanceMeters\(/, 'Rider GPS must calculate distance from a trusted saved delivery pin');
assert.match(riderService, /type='rider_arriving'/, 'Rider arrival notifications must be deduplicated per delivery');
assert.match(riderService, /Number\(accuracy\)<=120/, 'Arrival alerts must require a sufficiently accurate GPS fix');
const deliveryService = fs.readFileSync(path.join(root, '..', 'backend/src/modules/delivery/service.js'), 'utf8');
assert.match(deliveryService, /CASE WHEN r\.location_sharing_enabled=TRUE[\s\S]*?AS location_trail/, 'GPS trail must only be returned while sharing is enabled for the same active delivery');
const orderServiceForGps = fs.readFileSync(path.join(root, '..', 'backend/src/modules/orders/service.js'), 'utf8');
assert.match(orderServiceForGps, /dropoff_lat,dropoff_lng/, 'Order creation must persist the selected address GPS pin on its delivery');
assert.match(fs.readFileSync(path.join(root, '..', 'backend/src/modules/uploads/service.js'), 'utf8'), /PROFILE_IMAGE_MIN_DIMENSION = 512/, 'Backend profile photo validation must preserve the minimum image dimensions');

const uploadService = fs.readFileSync(path.join(root, '..', 'backend/src/modules/uploads/service.js'), 'utf8');
const uploadController = fs.readFileSync(path.join(root, '..', 'backend/src/modules/uploads/controller.js'), 'utf8');
const uploadTests = fs.readFileSync(path.join(root, '..', 'backend/src/modules/uploads/service.test.js'), 'utf8');
assert.match(uploadService, /async function uploadProfilePhoto/, 'Profile-photo uploads must have a dedicated backend persistence flow');
assert.match(uploadService, /UPDATE customers SET profile_photo_url=\$1, updated_at=now\(\) WHERE user_id=\$2/, 'Profile-photo uploads must link the stored URL to the authenticated customer');
assert.match(uploadController, /svc\.uploadProfilePhoto\(req\.file, req\.user\.id\)/, 'The multipart upload route must persist the customer profile photo');
assert.match(uploadTests, /uploads the photo, persists its URL on the customer and serves the same image/, 'Profile-photo upload tests must cover backend storage, profile linking and image retrieval');
assert.match(premiumJs, /ML_API\.uploads\.upload\(file,'profile-photo'\)/, 'Customer profile photo must upload through the authenticated backend endpoint');
assert.match(premiumJs, /var imageDisplayVerified=true[\s\S]*?verifyProfilePhotoImage\(uploadedUrl\)[\s\S]*?if\(imageDisplayVerified\)toast\('Your profile photo has been saved and verified\.'/ , 'Customer profile upload must report success only when the saved image can be displayed');
assert.match(premiumJs, /Your profile photo is saved to your account, but MarketLink could not confirm that the image is displaying/, 'Customer profile upload must show an honest warning when image display verification fails');
assert.doesNotMatch(premiumJs, /ML_API\.customers\.updateProfile\(\{profilePhotoUrl:uploadedUrl\}\)/, 'Profile photo must not depend on a second frontend profile-update request');
assert.match(fs.readFileSync(path.join(root, '..', 'frontend/admin-entry.js'), 'utf8'), /ml-crm-profile-photo[\s\S]*?ml-crm-profile-placeholder/, 'CRM profile photo must show a visible fallback when an image cannot load');
assert.ok(adminEntry.includes('encodeURIComponent(String(u.profile_photo_url))'), 'CRM profile photo cache keys must change with the saved image URL, not the last login time');

assert.match(premiumJs, /id="ml-daha-withdraw-number"/, 'Withdrawal must retain a manually entered payout destination independent of account sign-in phone');
assert.match(premiumJs, /Cancel order/, 'Customers must see the cancellation action for eligible pending or accepted orders');
assert.match(premiumJs, /ML_API\.orders\.cancel\(id,'Cancelled by customer\.'/,'Customer cancellation must call the authenticated order API');

assert.match(premiumJs, /pendingForThisOrder/, 'Checkout failures must preserve orders with a real pending payment attempt');
assert.match(premiumJs, /async function recoverPendingCheckoutPayment\(order,payMethod,accountNumber\)/, 'Checkout must recover an existing payment attempt when the initiation response is lost');
assert.match(premiumJs, /latestOrder\.payment_attempt/, 'Order detail must be used to locate an existing payment attempt without creating another order');
assert.match(premiumJs, /if\(status==='pending'&&payMethod!=='cod'\)/, 'Recovered Cash on Delivery orders must not be polled as provider transactions');
assert.match(premiumJs, /Payment instructions are not available yet/, 'Checkout must explain how to handle a recovered payment without a provider link');
assert.match(premiumJs, /payment attempt is still processing for this order\. Do not place another order/, 'Checkout must warn customers not to duplicate orders while payment remains pending');
assert.match(premiumJs, /Payment could not be completed; order cancelled and stock released/, 'Failed checkout attempts must cancel the unconfirmed order to release inventory');

assert.match(premiumJs, /payment_attempt_pending/, 'Order tracking must respect pending mobile-money attempts before showing cancellation');
assert.match(fs.readFileSync(path.join(root, '..', 'backend/src/modules/orders/service.js'), 'utf8'), /PAYMENT_ATTEMPT_PENDING/, 'Backend must block cancellation while a mobile-money payment is pending');

assert.match(fs.readFileSync(path.join(root, '..', 'backend/src/modules/products/routes.js'), 'utf8'), /router\.get\('\/mine', authenticate, authorize\('vendor'\), ctrl\.listMine\)/, 'Vendor-only product list must require an authenticated vendor role');
assert.match(fs.readFileSync(path.join(root, '..', 'backend/src/modules/products/controller.js'), 'utf8'), /vendorId:req\.user\.id, includeAllStatuses:true/, 'Vendor product list must scope unpublished listings to the authenticated owner');
assert.match(fs.readFileSync(path.join(root, '..', 'frontend/index.html'), 'utf8'), /ML_API\.products\.mine\(\{page:1,limit:100,sort:'newest'\}\)/, 'Vendor dashboard must load its own pending and published products');
assert.match(fs.readFileSync(path.join(root, '..', 'backend/src/modules/products/service.js'), 'utf8'), /p\.status,p\.rating_avg/, 'Product list must return publication status for the vendor dashboard');

const authService = fs.readFileSync(path.join(root, '..', 'backend/src/modules/auth/service.js'), 'utf8');
assert.match(authService, /const types=\['customer'\]/, 'Public registration must always create a customer role only; vendor/rider roles come from their application workflows');
assert.doesNotMatch(authService, /Array\.isArray\(userType\).*userType/, 'Client-supplied userType must never grant privileged roles during public registration');
assert.match(premiumJs, /function updateCustomerTrackingMap\(/, 'Customer order tracking must render an interactive live rider map');
assert.match(premiumJs, /L\.tileLayer\('https:\/\/\{s\}\.tile\.openstreetmap\.org\//, 'Customer tracking map must use real OpenStreetMap street tiles');
assert.match(premiumJs, /function animateCustomerRiderMarker\(/, 'The rider marker must animate smoothly between GPS updates');
assert.match(premiumJs, /function checkCustomerArrivalNotification\(/, 'Customers viewing an active order must receive an in-app alert for a new rider-arrival notification');
assert.match(premiumJs, /ml-customer-tracking-map-host/, 'The customer order page must include the persistent live map container');
assert.match(html, /style-src 'self' 'unsafe-inline' https:\/\/cdnjs\.cloudflare\.com/, 'Content security policy must permit the Leaflet map stylesheet');

// Moderator KYC review must be a distinct read-only workspace, not the full Admin console.
assert.match(adminEntry, /function adminIsModeratorOnly\(\)/, 'Admin entry must identify Moderator-only sessions from authenticated server roles');
assert.match(adminEntry, /moderatorVendors:\s*function\s*\(\)\s*\{\s*return adminModeratorReviewView\('vendor'\)/, 'Moderator vendor navigation must open the dedicated review view');
assert.match(adminEntry, /moderatorRiders:\s*function\s*\(\)\s*\{\s*return adminModeratorReviewView\('rider'\)/, 'Moderator rider navigation must open the dedicated review view');
assert.match(adminEntry, /function applyAdminRoleWorkspace\(shell\)[\s\S]*?if \(!shell \|\| !adminIsModeratorOnly\(\)\) return/, 'Moderator sessions must receive a role-specific workspace navigation');
assert.match(adminEntry, /tabName === 'admindash' && adminIsModeratorOnly\(\)/, 'Moderator login must bypass the full Admin dashboard loader');
const moderatorViewStart = adminEntry.indexOf('async function adminModeratorReviewView');
const moderatorViewEnd = adminEntry.indexOf('window.__ML_MODERATOR_REFRESH', moderatorViewStart);
assert.ok(moderatorViewStart >= 0 && moderatorViewEnd > moderatorViewStart, 'Dedicated Moderator application view must exist');
const moderatorViewSource = adminEntry.slice(moderatorViewStart, moderatorViewEnd);
assert.match(moderatorViewSource, /\/admin\/applications\?page=1&limit=50&kycStatus=pending/, 'Moderator review must load only the protected vendor/rider application queues');
assert.match(adminEntry, /window\.__ML_MODERATOR_REQUEST_CORRECTION[\s\S]*?request-correction/, 'Moderator review must support requesting document corrections');
assert.doesNotMatch(moderatorViewSource, /['\"]\/approve|['\"]\/reject|__ML_ADMIN_KYC_ACTION/i, 'Moderator review must not expose application approval or rejection actions');
assert.match(adminEntry, /window\.__ML_MODERATOR_OPEN_DOC[\s\S]*?viewApplicationDocument/, 'Moderator document viewing must reuse the authenticated application document viewer');

// Legacy analytics must never display seeded/sample business figures.
assert.doesNotMatch(html, /Charts use illustrative data|\[\['Mon',2100\]/, 'Legacy Admin analytics must not display fabricated sample figures');
assert.match(html, /refreshAdminAnalytics\('30d'\)/, 'Legacy analytics navigation must open the live production analytics workspace');
assert.match(premiumJs, /Order mix · pie chart[\s\S]*Sales by category · pie chart/, 'Live Admin analytics must include order and category distribution charts');
assert.match(premiumJs, /ML_API\.admin\.analytics\(\{period:selectedPeriod\}\)/, 'Live Admin charts must load their data from the authenticated analytics API');

// DAHA wallet balance privacy controls and desktop floating assistant visibility.
assert.match(premiumJs, /id="ml-daha-balance-toggle"/, 'DAHA wallet must expose a visible balance privacy toggle');
assert.match(adminEntry, /function secureDoc\(url,label(?:,fileId)?\)[\s\S]*?window\.__ML_ADMIN_VIEW_AFFILIATE_DOC\(/, 'Credential verification documents must use the authenticated Admin file-ID viewer');
assert.doesNotMatch(adminEntry, /function secureDoc\(url,label(?:,fileId)?\)[\s\S]*?ML_Premium\.viewApplicationDocument\(/, 'Credential verification must not pass a file ID to the URL-based document viewer');
assert.match(premiumJs, /dahaBalanceVisible\?money\(available\):'\*\*\*\*\*\*\*\*'/, 'Hidden DAHA balance must render asterisks');
assert.match(premiumJs, /ml-daha-top-refresh/, 'Wallet refresh action must live in the top wallet header');
assert.ok(premiumJs.includes('ml-daha-marketlink-logo') && premiumJs.includes('ml-daha-eagle-logo') && premiumJs.includes('Powered by <b>Royal FinTech</b>'), 'DAHA wallet header must show MarketLink and DAHA marks with a compact Royal FinTech credit');
const dahaWalletCss = fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8');
assert.ok(dahaWalletCss.includes('body:has(.ml-daha-shell) #fab') && dahaWalletCss.includes('#ai-min-bar'), 'Floating AI and support controls must not obscure wallet forms');
assert.ok(dahaWalletCss.includes('.ml-daha-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))'), 'DAHA wallet primary actions must use a structured responsive grid');

assert.doesNotMatch(premiumJs, /ml-daha-actions[\s\S]{0,900}onclick="window\.ML_Premium\.refreshWallet\(\)">↻ Refresh/, 'Wallet action row must not duplicate the top refresh action');
assert.match(html, /#fab\.fab-visible\{display:flex!important;visibility:visible!important;opacity:1!important;pointer-events:auto!important;\}/, 'Floating MarketLink AI and support controls must be force-visible when enabled');
assert.match(html, /@media\(min-width:721px\)\{#fab\.fab-visible\{position:fixed!important;right:22px!important;bottom:104px!important;z-index:12000!important/, 'Floating controls must remain visible on desktop');

assert.match(html, /function initFAB\(\)[\s\S]*?document\.addEventListener\('mouseup',fabMouseEnd\);\s*\}\s*initFAB\(\);/, 'Draggable floating assistant must initialize its desktop mouse and touch handlers');
// Auto-approved vendor/rider credentials require a separate audited human verification step.
assert.match(adminEntry, /credentialVerification:\s*adminCredentialVerificationView/, 'Admin workspace must expose the auto-approved credential verification queue');
assert.match(adminEntry, /async function adminNavigate\(key\)[\s\S]*?Loading this page from the MarketLink production services/, 'Admin navigation must show an explicit loading state while a page opens');
assert.match(adminEntry, /catch \(error\) \{[\s\S]*?mlAdminActiveRoute === key[\s\S]*?could not load[\s\S]*?__ML_ADMIN_RETRY_ROUTE/, 'Admin page failures must show a visible error and retry action instead of leaving a blank page');
assert.match(adminEntry, /window\.__ML_ADMIN_RETRY_ROUTE = function \(\) \{ return adminNavigate\(mlAdminActiveRoute \|\| 'overview'\); \}/, 'Admin navigation must provide a retry action for the currently selected page');

assert.match(adminEntry, /adminLoadAllPages\('\/admin\/credential-verifications',100\)/, 'Credential queue must use the protected, fully paginated Admin API');
assert.match(adminEntry, /adminLoadAllPages\('\/vendors\/admin\/applications\?kycStatus=pending',50\)/, 'Vendor review queue must load every pending application page');
assert.match(adminEntry, /adminLoadAllPages\('\/riders\/admin\/applications\?kycStatus=pending',50\)/, 'Rider review queue must load every pending application page');
assert.match(adminEntry, /adminLoadAllPages\('\/admin\/vendor-product-pricing\?status=pending_review',50\)/, 'Product review queue must load every pending listing page');
assert.match(adminEntry, /__ML_ADMIN_CREDENTIAL_VERIFY[\s\S]*?credentials_verified|credential-verifications[\s\S]*?complete/, 'Admin credential verification must call the audited completion endpoint');

// Admin two-factor security must be reachable from the hamburger drawer and resolve to its live view.
assert.match(adminEntry, /data-ml-admin-route="security"[\s\S]*?Two-Factor Authenticator/, 'Admin navigation must expose Two-Factor Authenticator');
assert.match(adminEntry, /security:\s*adminTwoFactorView/, 'The Two-Factor Authenticator menu entry must open its own settings view');
assert.match(adminEntry, /drawerLinks\.innerHTML\s*=\s*nav\.innerHTML/, 'The mobile hamburger drawer must receive the same protected Admin navigation entries');
assert.match(adminEntry, /target\.closest\('\[data-ml-admin-route\]'\)/, 'Admin navigation buttons must use the delegated route handler');
assert.match(adminEntry, /function installAdminWorkspaceEvents\(shell\)/, 'Admin workspace navigation events must have a reusable idempotent installer');
assert.match(adminEntry, /if \(mounted\) \{[\s\S]*?installAdminWorkspaceEvents\(mounted\);[\s\S]*?return;/, 'An already-mounted Admin workspace must restore its navigation event handler before returning');
assert.match(adminEntry, /installAdminWorkspaceEvents\(shell\);/, 'A newly-created Admin workspace must install its navigation event handler');
assert.match(adminEntry, /adminTotpStatus\(\)/, 'The authenticator view must load the current Admin TOTP status');
const adminNavRoutes = [...adminEntry.matchAll(/data-ml-admin-route="([^"]+)"/g)].map(match => match[1]);
const adminRoutesStart = adminEntry.indexOf('var actions = {', adminEntry.indexOf('function adminRouteAction'));
const adminRoutesEnd = adminEntry.indexOf('\n    };', adminRoutesStart);
assert.ok(adminRoutesStart >= 0 && adminRoutesEnd > adminRoutesStart, 'Admin route registry must be present');
const adminRouteKeys = [...adminEntry.slice(adminRoutesStart, adminRoutesEnd).matchAll(/([A-Za-z]\w*)\s*:/g)].map(match => match[1]);
for (const route of new Set(adminNavRoutes)) assert.ok(adminRouteKeys.includes(route), 'Admin navigation route has no handler: ' + route);
const adminTitlesStart = adminEntry.indexOf('var mlAdminRouteTitles = {');
const adminTitlesEnd = adminEntry.indexOf('};', adminTitlesStart);
assert.ok(adminTitlesStart >= 0 && adminTitlesEnd > adminTitlesStart, 'Admin route title registry must be present');
const adminTitleKeys = [...adminEntry.slice(adminTitlesStart, adminTitlesEnd).matchAll(/([A-Za-z]\w*)\s*:/g)].map(match => match[1]);
for (const route of new Set(adminNavRoutes)) assert.ok(adminTitleKeys.includes(route), 'Admin navigation route has no page title: ' + route);
const adminActionSource = adminEntry.slice(adminRoutesStart, adminRoutesEnd);
const adminDirectHandlers = [...adminActionSource.matchAll(/\b([A-Za-z]\w*)\s*:\s*(admin[A-Za-z0-9_$]+)\s*(?=,|\n)/g)].map(match => ({ route: match[1], handler: match[2] }));
for (const action of adminDirectHandlers) {
  const declaration = new RegExp('(?:function\\s+' + action.handler + '\\s*\\(|(?:var|let|const)\\s+' + action.handler + '\\s*=)');
  assert.match(adminEntry, declaration, 'Admin route "' + action.route + '" references a missing page module: ' + action.handler);
}


const productService = fs.readFileSync(path.join(root, '..', 'backend/src/modules/products/service.js'), 'utf8');
assert.match(productService, /conds = includeAllStatuses \? \[\] : \["p\.status='active'", "v\.kyc_status='approved'"\]/, 'Public product catalog must exclude products from vendors awaiting approval');
assert.match(productService, /WHERE p\.id=\$1 AND p\.status='active' AND v\.kyc_status='approved'/, 'Public product detail lookup must exclude products from vendors awaiting approval');
assert.match(productService, /SELECT count\(\*\) FROM products p LEFT JOIN vendors v ON v\.user_id=p\.vendor_id/, 'Product count query must join vendors when applying approved-vendor visibility filters');
assert.match(productService, /WHERE id=\$\$\{pi\}/, 'Recursive category filtering must bind category IDs as SQL parameters in both list and count queries');
const orderService = fs.readFileSync(path.join(root, '..', 'backend/src/modules/orders/service.js'), 'utf8');
assert.match(orderService, /JOIN vendors v ON v\.user_id=p\.vendor_id WHERE p\.id=\$1 FOR UPDATE OF p/, 'Checkout must lock the product row while checking vendor approval');
assert.match(orderService, /p\.vendor_kyc_status!=='approved'/, 'Checkout must reject products from unapproved vendors even if a client knows the product ID');

const paymentUi = premiumJs;
assert.match(paymentUi, /\['Cash on Delivery','cod'\]/, 'Checkout must offer Cash on Delivery');
assert.match(paymentUi, /\['DAHA Wallet','wallet'\]/, 'Checkout must offer DAHA Wallet');
assert.match(paymentUi, /window\.ML_Premium\.selectPayment/, 'Payment method choices must call the exported click handler');
assert.match(paymentUi, /selectPayment:selectPayment/, 'Payment method click handler must be exported to the checkout UI');
assert.match(paymentUi, /placeOrder:placeLiveOrder/, 'Checkout submit button must call the authenticated live order flow');
assert.match(paymentUi, /action!=='wallet_paid'/, 'DAHA Wallet checkout must require explicit confirmed wallet-payment response');

assert.match(paymentUi, /selectDahaDepositMethod:selectDahaDepositMethod/, 'DAHA deposit selector must expose its change handler');
assert.match(paymentUi, /onchange="window\.ML_Premium\.selectDahaDepositMethod\(this\.value\)"/, 'DAHA deposit selection must respond immediately to user input');
assert.match(paymentUi, /var depositChoices=rails\.length\?rails:\['wave','afrimoney','qmoney'\]/, 'DAHA deposit methods must remain selectable while provider setup is pending');
assert.match(paymentUi, /Provider credentials and webhook setup are still required/, 'DAHA must clearly explain that no deposit can start before payment configuration is ready');
assert.match(paymentUi, /Wallet deposit · '\+esc\(methodLabel\)/, 'Wallet deposit history must display the selected payment rail beside its status');
assert.match(paymentUi, /via '\+esc\(pendingMethodLabel\)/, 'Pending wallet deposits must display the selected payment rail');

const paymentApi = fs.readFileSync(path.join(root, '..', 'frontend/index.html'), 'utf8');
assert.match(paymentApi, /methods: function\(\)\{ return get\('\/payments\/methods'\); \}/, 'Checkout must load enabled payment capabilities from the backend');
assert.match(paymentApi, /initiate: function\(orderId, method, amount, accountNumber\)\{ return post\('\/payments\/initiate'/, 'Checkout must route payment initiation to the authenticated backend endpoint');
const paymentRoutes = fs.readFileSync(path.join(root, '..', 'backend/src/modules/payments/routes.js'), 'utf8');
assert.match(paymentRoutes, /router\.post\('\/initiate', authenticate, authorize\('customer'\)/, 'Payment initiation must require an authenticated customer');
const paymentService = fs.readFileSync(path.join(root, '..', 'backend/src/modules/payments/service.js'), 'utf8');
assert.match(paymentService, /action: 'cod_pending'/, 'Cash on Delivery must create a pending payment rather than mark cash as received');
assert.equal((paymentService.match(/PAYMENT_METHOD_MISMATCH/g) || []).length, 2, 'Both DAHA Wallet and Cash on Delivery must match the payment method saved on the order');
assert.match(paymentService, /SELECT id,customer_id,total,payment_status,payment_method FROM orders WHERE id=\$1 AND customer_id=\$2 FOR UPDATE/, 'DAHA Wallet must lock and verify the customer-owned order and saved payment method');
assert.match(paymentService, /SELECT id, customer_id, total, payment_status, payment_method FROM orders WHERE id=\$1 AND customer_id=\$2 FOR UPDATE/, 'COD must lock and verify the customer-owned order and saved payment method');
const paymentTests = fs.readFileSync(path.join(root, '..', 'backend/src/modules/payments/service.test.js'), 'utf8');
assert.match(paymentTests, /DAHA Wallet checkout debits the authenticated customer wallet and confirms payment atomically/, 'Payment tests must cover a successful DAHA Wallet checkout');
assert.match(paymentTests, /DAHA Wallet refuses checkout when available balance is insufficient/, 'Payment tests must cover insufficient DAHA Wallet funds');
assert.match(paymentTests, /rejects DAHA Wallet payment when the saved order selected Cash on Delivery/, 'Payment tests must block switching COD orders to DAHA Wallet');
assert.match(paymentTests, /rejects Cash on Delivery initiation when the saved order selected DAHA Wallet/, 'Payment tests must block switching DAHA Wallet orders to COD');

const adminRoutes = fs.readFileSync(path.join(root, '..', 'backend/src/modules/admin/routes.js'), 'utf8');
const adminService = fs.readFileSync(path.join(root, '..', 'backend/src/modules/admin/service.js'), 'utf8');
const adminController = fs.readFileSync(path.join(root, '..', 'backend/src/modules/admin/controller.js'), 'utf8');
assert.match(adminRoutes, /router\.post\('\/users\/:id\/roles', authenticate, authorize\(\.\.\.SA\)/, 'Only super administrators may grant admin roles');
assert.match(adminRoutes, /body\('role'\)\.equals\('admin'\)/, 'Role assignment endpoint must only grant the admin role, never super_admin');
assert.match(adminService, /ADMIN_ROLE_GRANT_FORBIDDEN/, 'Role assignment service must enforce super-admin authorization');
assert.match(adminService, /user\.admin_role_granted/, 'Administrator role grants must be recorded in the audit trail');
assert.match(adminService, /ADMIN_ROLE_TARGET_INACTIVE/, 'Suspended accounts must not receive administrator access');
assert.match(adminController, /canManageAdminRoles/, 'Admin users response must indicate whether the current actor can grant roles');
assert.match(adminEntry, /data-ml-admin-route="access"/, 'Admin hamburger navigation must include Staff & access management');
assert.match(adminEntry, /adminAccessManagement/, 'Staff & access page must load MarketLink accounts');
assert.match(adminEntry, /__ML_ADMIN_GRANT_ROLE/, 'Staff & access page must expose the protected Grant Admin role action');

const refundService = fs.readFileSync(path.join(root, '..', 'backend/src/modules/payments/service.js'), 'utf8');
const refundTests = fs.readFileSync(path.join(root, '..', 'backend/src/modules/payments/refund.test.js'), 'utf8');
assert.ok(refundService.includes('SELECT * FROM payments WHERE id=$1 AND order_id=$2 FOR UPDATE'), 'Refund processing must lock the payment row after locking its owning order');
assert.match(refundService, /ALREADY_REFUNDED/, 'Refund processing must reject repeated requests');
assert.match(refundService, /PARTIAL_REFUND_NOT_SUPPORTED/, 'Partial refunds must remain blocked until financial reconciliation supports them');
assert.match(refundService, /SELECT id,balance FROM wallets WHERE user_id=\$1 FOR UPDATE/, 'Refund processing must lock the customer wallet before crediting');
assert.match(refundService, /INSERT INTO admin_action_logs/, 'Refunds must be audited inside the same database transaction');
assert.match(refundTests, /rejects duplicate refund requests without a second wallet credit/, 'Refund tests must prove duplicate requests do not double-credit wallets');
assert.match(refundTests, /rejects partial refunds until refund reconciliation supports them/, 'Refund tests must prove unsupported partial refunds are blocked');

const withdrawalService = fs.readFileSync(path.join(root, '..', 'backend/src/modules/withdrawals/service.js'), 'utf8');
const withdrawalTests = fs.readFileSync(path.join(root, '..', 'backend/src/modules/withdrawals/service.test.js'), 'utf8');
assert.match(withdrawalService, /const MIN_WITHDRAWAL = 50/, 'DAHA withdrawals must preserve the GMD 50 minimum');
assert.match(withdrawalService, /\^\(87\|86\|83\)\\d\{7\}\$/, 'Wave and AfriMoney payout accounts must remain nine national digits');
assert.match(withdrawalService, /marketlink-withdrawal-/, 'Withdrawal retries must use a stable provider idempotency key');
assert.match(withdrawalService, /SELECT \* FROM withdrawals WHERE id=\$1 FOR UPDATE/, 'Admin payout processing must lock the withdrawal record');
assert.match(withdrawalService, /UPDATE wallets SET balance=balance-\$1/, 'Customer funds must only be debited after verified payout completion');
assert.match(withdrawalTests, /clamps customer withdrawal history pagination/, 'Customer withdrawal history must clamp pagination');
assert.match(html, /reconcileWithdrawal: function\(id,credentials\)\{return post\('\/admin\/withdrawals\/'\+encodeURIComponent\(id\)\+'\/reconcile',credentials\|\|\{\}\)/, 'Admin API client must expose provider reconciliation with the configured Admin factor');
assert.match(premiumJs, /async function reconcileDahaWithdrawal/, 'Admin payout page must provide a provider reconciliation action');
assert.match(premiumJs, /Check provider status/, 'Admin payout queue must expose a status-check control for transfers with provider references');




const addressIndex = JSON.parse(fs.readFileSync(path.join(root, 'data', 'gambia-address-index.json'), 'utf8'));
assert.ok(addressIndex.places.length >= 2347, 'The customer address index must retain the full Gambian place inventory');
assert.ok(addressIndex.places.some(place => place.name === 'Mariama Kunda' && (place.aliases || []).includes('Maria Makunda')), 'Address search must resolve Maria Makunda to Mariama Kunda');
assert.ok(addressIndex.places.some(place => place.name === 'Tipa Garage' && (place.aliases || []).includes('Tippa Garage')), 'Address search must include Tipa/Tippa Garage');
assert.ok(addressIndex.places.some(place => place.name === 'Sukuta Traffic Lights'), 'Address search must include Sukuta Traffic Lights');
assert.match(premiumJs, /async function loadGambiaAddressIndex/, 'Saved-address form must load the local Gambian place index');
assert.match(premiumJs, /function searchGambiaAddressSuggestions/, 'Saved-address entry must show local suggestions as customers type');
assert.match(premiumJs, /Maria Makunda/, 'Address autocomplete must account for the common Maria Makunda spelling');
assert.match(premiumJs, /function useCurrentAddressLocation/, 'Customers must be able to save their exact current GPS location');
assert.match(premiumJs, /latitude:latitude,longitude:longitude/, 'Saved addresses must send selected GPS coordinates to the backend');
assert.match(premiumJs, /function choosePaymentFromSettings/, 'Payment Methods must route selected choices into checkout');
assert.match(premiumJs, /ml-payment-setting-choice/, 'Cash on Delivery and DAHA Wallet must be rendered as clickable payment choices');

const vendorServiceTests = fs.readFileSync(path.join(root, '..', 'backend/src/modules/vendors/service.test.js'), 'utf8');
const riderServiceTests = fs.readFileSync(path.join(root, '..', 'backend/src/modules/riders/service.test.js'), 'utf8');
const customerServiceTests = fs.readFileSync(path.join(root, '..', 'backend/src/modules/customers/service.test.js'), 'utf8');
assert.match(vendorServiceTests, /stores a pending vendor application, assigns the role, creates a wallet and alerts admins/, 'Vendor application tests must cover persistence, role assignment and Admin notification');
assert.match(vendorServiceTests, /admin approval changes KYC state, notifies the vendor and writes an audit entry/, 'Vendor approval tests must cover state, notification and audit');
assert.match(riderServiceTests, /stores the rider application as pending, assigns the role, creates a wallet and alerts admins/, 'Rider application tests must cover persistence, role assignment and Admin notification');
assert.match(riderServiceTests, /admin approval changes KYC state and sends the rider an approval notification/, 'Rider approval tests must cover state and applicant notification');
assert.match(premiumJs, /await adminApprovals\(kind\)/, 'Admin approval must refresh the live pending queue after an applicant is approved');
assert.match(customerServiceTests, /saves the selected Gambian place pin and preserves a valid zero coordinate/, 'Customer address tests must cover coordinate persistence including valid zero values');


assert.match(premiumJs, /async function cancelEditAddress/, 'Customers must be able to cancel address edits without changing saved data');
assert.match(premiumJs, /updateAddress\(liveAddressEditId,\{label:label,fullAddress:full,area:area\|\|null,latitude:latitude,longitude:longitude\}\)/, 'Editing a saved delivery address must preserve or update its GPS coordinates');
assert.match(serviceWorker, /\.\/data\/gambia-address-index\.json/, 'PWA cache must keep Gambian place suggestions available offline');

assert.match(premiumJs, /settlementCreditMismatches/, 'Admin financial reconciliation must display exact settlement recipient and amount mismatches');
assert.match(premiumJs, /Vendor credit is in the wrong wallet/, 'Admin financial reconciliation must identify vendor credits sent to the wrong wallet');
assert.match(premiumJs, /Affiliate credit is in the wrong wallet/, 'Admin financial reconciliation must identify affiliate credits sent to the wrong wallet');

const affiliatePromotionJs = fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8');
const affiliateAuthHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
assert.match(affiliatePromotionJs, /function buildAffiliateProductShareLink\(productId\)/, 'Affiliate dashboard must generate product-specific share links');
assert.match(affiliatePromotionJs, /url\.searchParams\.set\('ref',code\)/, 'Affiliate product links must carry the approved marketer code');
assert.match(affiliatePromotionJs, /url\.searchParams\.set\('product',id\)/, 'Affiliate product links must carry the selected product ID');
assert.match(affiliatePromotionJs, /ML_API\.products\.list\(\{page:1,limit:60,sort:'newest'\}\)/, 'Affiliate dashboard must load the public approved-vendor product catalogue');
assert.match(affiliatePromotionJs, /copyAffiliateProductLink:copyAffiliateProductLink/, 'Affiliate product cards must expose the copy-link action');
assert.match(affiliatePromotionJs, /function maybeOpenAffiliateProductDeepLink\(\)/, 'Product share links must open the selected product after homepage loading');
assert.match(affiliateAuthHtml, /productUrl\.searchParams\.get\('product'\)/, 'Product deep links must preserve their product ID during referral capture');
assert.match(affiliatePromotionJs, /termsOfUse:\{title:'Terms of Use'/, 'Terms of Use must have its own policy page');
assert.match(affiliatePromotionJs, /if\(page==='termsOfUse'\)/, 'Footer Terms of Use must route to its dedicated page');
assert.match(affiliateAuthHtml, /ml-affiliate-login-entry/, 'Returning Affiliate Marketers must have a dedicated phone-and-PIN sign-in entry');
assert.match(affiliateAuthHtml, /openRoleAccess\('affiliate_marketer'\)/, 'Affiliate sign-in must reuse the authenticated role access flow');
assert.match(affiliatePromotionJs, /Affiliate Marketer Dashboard/, 'Approved Affiliate Marketers must see a dashboard action in their profile');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8'), /ml-affiliate-promo-grid/, 'Affiliate product catalogue must use the responsive branded grid');
assert.match(fs.readFileSync(path.join(root, '..', 'frontend/admin-entry.js'), 'utf8'), /Affiliate Marketer/, 'Admin CRM must identify Affiliate Marketer accounts');
assert.match(fs.readFileSync(path.join(root, '..', 'frontend/admin-entry.js'), 'utf8'), /__ML_ADMIN_CRM_ACCOUNT_ACTION/, 'Admin CRM must expose its protected account-management actions');

// Vendor-owned product links must never inherit an affiliate referral from browser storage.
const frontendShell = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const premiumBundle = fs.readFileSync(path.join(root, 'premium-marketlink.js'), 'utf8');
assert.match(frontendShell, /share=vendor|searchParams\.get\('share'\)[\s\S]{0,40}vendor/i, 'Vendor share links must be distinguishable from affiliate links');
assert.match(frontendShell, /if\(vendorShare\)[\s\S]*?S\.referredAffiliateCode=null[\s\S]*?localStorage\.removeItem\(affiliateStorageKey\(\)\)/, 'Vendor share links must clear stale affiliate attribution');
assert.match(premiumBundle, /async function openProduct\(id,expectedVendorId\)/, 'Product deep links must accept an expected vendor owner');
assert.match(premiumBundle, /p\.vendor_id\|\|p\.vendorId\|\|''\)!==String\(expectedVendorId\)/, 'Vendor share links must verify the product belongs to the named vendor');


const vendorApplicationHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const vendorApplicationCss = fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8');
assert.match(vendorApplicationHtml, /for="va-email">Business email/, 'Vendor business email must have a visible associated label');
assert.match(vendorApplicationHtml, /for="va-regno">Business registration \/ permit number/, 'Vendor registration field must have a visible associated label');
assert.match(vendorApplicationHtml, /for="va-description">About your business/, 'Vendor business description must have a visible associated label');
assert.match(vendorApplicationHtml, /id="va-description"[^>]*maxlength="1200"/, 'Vendor business description must have a bounded input length');
assert.match(vendorApplicationCss, /#app:not\(\.lm\) #vapp-body \.ml-role-field[^\n]*background:#0b1d2a!important/, 'Vendor application fields must remain readable in dark mode');
assert.match(vendorApplicationCss, /#vapp-body \.ml-role-field-label[^\n]*font-weight:850/, 'Vendor application labels must use the strengthened shared field style');

assert.match(vendorApplicationHtml, /function marketlinkUploadChoice\([\s\S]*?photoPreview[\s\S]*?ml-role-upload-preview/, 'Vendor shop image selection must show an in-form preview');
assert.match(vendorApplicationHtml, /reader\.readAsDataURL\(file\)/, 'Vendor shop image preview must use the selected local image file');
assert.match(vendorApplicationCss, /\.ml-role-upload-preview img\{display:block;width:76px;height:76px/, 'Vendor shop image preview must have a constrained responsive frame');

assert.match(vendorApplicationCss, /#rapp-body \.ml-role-upload-card/, 'Shared upload cards must retain rider application styling');

assert.match(premiumJs, /ml-upgrade-visual[\s\S]*?ml-upgrade-fallback/, 'Vendor and rider profile cards must retain an icon fallback when uploaded identity images fail');
assert.match(html, /vendorDashboardName[\s\S]*?sanitizeText\(vendorDashboardName\)/, 'Vendor dashboard must display the saved business name safely');
assert.match(html, /ml-vendor-dashboard-logo[\s\S]*?ml-vendor-dashboard-logo-fallback/, 'Vendor dashboard must show one uploaded logo with a fallback');

assert.match(html, /vendorProductPricing: function\(qs\)/, 'Admin product pricing list must use the authenticated API client');
assert.match(html, /Product Pricing Review/, 'Admin navigation must expose product pricing review');
assert.match(html, /adminProductPricingSave/, 'Admin product pricing page must support audited customer price overrides');
assert.match(html, /adminProductPricingClear/, 'Admin product pricing page must support clearing overrides');

const formContrastCss = fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8');
assert.match(formContrastCss, /#scr-auth #auth-body input:not\(\[type="tel"\]\)[\s\S]*?-webkit-text-fill-color:#172B36!important/, 'Registration text fields must use readable dark entered text on the light auth surface');
assert.match(formContrastCss, /#scr-auth #auth-body input:not\(\[type="tel"\]\)::placeholder[\s\S]*?color:#526B78!important/, 'Registration placeholders must remain readable on the light auth surface');
assert.match(formContrastCss, /body\.lm #scr-vendor-onboard input::placeholder[\s\S]*?color:#526B78!important/, 'Vendor and rider onboarding placeholders must be dark enough in daylight mode');
assert.match(formContrastCss, /body:not\(\.lm\) #scr-vendor-onboard input::placeholder[\s\S]*?color:#C5D4DE!important/, 'Vendor and rider onboarding placeholders must remain readable in dark mode');

assert.match(html, /id="agree-box" role="checkbox"[\s\S]*?aria-checked=/, 'Terms and Privacy agreement control must be accessible and expose its checked state');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8'), /#scr-auth #agree-box:focus-visible/, 'Agreement control must have a visible keyboard focus ring');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8'), /#scr-auth #agree-box\[aria-checked="true"\]/, 'Checked agreement control must have a high-contrast selected state');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8'), /#scr-auth\{top:30px!important;height:calc\(100% - 30px\)!important/, 'Authentication screen must clear the fixed announcement ticker');


assert.match(html, /class="ml-ai-min-dismiss"[\s\S]*?dismissMinimizedAI\(\)/, 'Minimized MarketLink AI must have an explicit accessible dismiss action');
assert.match(html, /e\.target\.closest\('#btn-ai, #btn-sup'\)/, 'Tapping nested AI/support button artwork must not start FAB dragging');
assert.match(html, /if\(e\.target\.closest&&e\.target\.closest\('button'\)\)/, 'Mouse interactions with floating controls must not be intercepted as drag gestures');
assert.match(fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8'), /\.sheet-cls,[\s\S]*?width:44px!important;height:44px!important/, 'All sheet close controls must have accessible 44px touch targets');


// Promotional card logo and copy must occupy separate vertical bands at every viewport.
const promoLogoCss = fs.readFileSync(path.join(root, 'premium-marketlink.css'), 'utf8');
assert.ok(promoLogoCss.includes('.ml-promo-panel>.ml-promo-official{'), 'Promo logo must have its own bounded header area');
assert.ok(promoLogoCss.includes('min-height:38px;'), 'Promo logo header must have a minimum height');
assert.ok(promoLogoCss.includes('padding-top:clamp(112px,10vw,132px)!important;'), 'Promo copy must reserve space below the logo on desktop');
assert.ok(promoLogoCss.includes('.ml-promo-panel>.ml-promo-copy{padding-top:108px!important}'), 'Promo copy must reserve enough logo clearance on mobile');
