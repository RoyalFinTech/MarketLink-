/* MarketLink Admin-only entry point.
   Injected only by the separate Render Admin site's build.
   Keep all presentation and routing changes isolated from the customer app. */
(function () {
  'use strict';
  // Make every visible Royal FinTech attribution a working link to the
  // official company website, including content rendered after navigation.
  (function installRoyalFinTechWebsiteLinks() {
    var website = 'https://royalfintechwebsite.onrender.com/';
    var pattern = /Royal\s+FinTech(?:\s+Company)?/gi;
    var blocked = 'a,button,script,style,textarea,input,select,option,svg,code,pre';
    function linkTextNode(node) {
      if (!node || node.nodeType !== 3 || !node.nodeValue || !/Royal\s+FinTech/i.test(node.nodeValue)) return;
      var parent = node.parentElement;
      if (!parent || (parent.closest && parent.closest(blocked))) return;
      var value = node.nodeValue;
      var fragment = document.createDocumentFragment();
      var last = 0;
      var match;
      pattern.lastIndex = 0;
      while ((match = pattern.exec(value))) {
        if (match.index > last) fragment.appendChild(document.createTextNode(value.slice(last, match.index)));
        var link = document.createElement('a');
        link.className = 'ml-royal-fintech-link';
        link.href = website;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.title = 'Visit Royal FinTech Company website';
        link.setAttribute('aria-label', 'Visit Royal FinTech Company website');
        link.style.cssText = 'color:inherit;text-decoration:underline;text-decoration-color:rgba(245,166,35,.72);text-underline-offset:2px;font-weight:inherit;cursor:pointer;';
        link.textContent = match[0];
        fragment.appendChild(link);
        last = match.index + match[0].length;
      }
      if (!last) return;
      if (last < value.length) fragment.appendChild(document.createTextNode(value.slice(last)));
      node.parentNode.replaceChild(fragment, node);
    }
    function scan(root) {
      if (!root) return;
      if (root.nodeType === 3) {
        linkTextNode(root);
        return;
      }
      if (root.nodeType !== 1 && root.nodeType !== 9) return;
      if (root.nodeType === 1 && root.matches && root.matches(blocked)) return;
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      var nodes = [];
      var node;
      while ((node = walker.nextNode())) nodes.push(node);
      nodes.forEach(linkTextNode);
    }
    function start() {
      if (!document.body || window.__ML_ROYAL_FINTECH_LINKS_INSTALLED) return;
      window.__ML_ROYAL_FINTECH_LINKS_INSTALLED = true;
      scan(document.body);
      if (window.MutationObserver) {
        var observer = new MutationObserver(function(records) {
          records.forEach(function(record) {
            Array.prototype.forEach.call(record.addedNodes || [], scan);
          });
        });
        observer.observe(document.body, {childList:true,subtree:true});
      }
    }
    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start, {once:true});
  })();


  window.__ML_ADMIN_PORTAL_MODE = true;

  // The shared shell contains the normal MarketLink splash. On the
  // dedicated Admin host it is allowed to complete once; index.html then
  // routes directly to the Admin login instead of customer onboarding.
  // Remove stale PWA control/caches without forcing a second page reload.
  (function clearCustomerPwaCacheFromAdminOrigin() {
    if (!('serviceWorker' in navigator)) return;
    Promise.all([
      navigator.serviceWorker.getRegistrations().then(function (registrations) {
        return Promise.all(registrations.map(function (registration) { return registration.unregister(); }));
      }).catch(function () {}),
      ('caches' in window ? caches.keys().then(function (keys) {
        return Promise.all(keys.map(function (key) { return caches.delete(key); }));
      }) : Promise.resolve())
    ]).catch(function (error) {
      if (window.console && console.warn) console.warn('[MarketLink Admin] PWA cleanup skipped:', error);
    });
  })();

  // The shared Admin dashboard references AdminSession, but the production
  // bundle does not define it. Keep this lightweight identity marker local to
  // the dedicated Admin deployment; authentication remains in ML_API/backend.
  if (!window.AdminSession) {
    window.AdminSession = {
      staffId: null,
      active: false,
      startedAt: null,
      start: function (staffId) {
        this.staffId = String(staffId || 'Admin');
        this.active = true;
        this.startedAt = Date.now();
      },
      end: function () {
        this.staffId = null;
        this.active = false;
        this.startedAt = null;
      }
    };
  }

  var style = document.createElement('style');
  style.id = 'ml-admin-isolation-style';
  style.textContent = [
    '#scr-onboard,#scr-auth,#scr-returning{display:none!important;visibility:hidden!important;pointer-events:none!important}',
    '#scr-admin-login,#scr-app{visibility:visible}',
    '#scr-admin-login.active{display:block!important;visibility:visible!important;opacity:1!important;position:relative!important;min-height:100dvh!important}',
    'html:has(#scr-admin-login.active),body:has(#scr-admin-login.active){height:auto!important;min-height:100%!important;max-height:none!important;overflow-x:hidden!important;overflow-y:auto!important;overscroll-behavior-y:contain!important;touch-action:pan-y!important}',
    '#scr-admin-login.active{height:auto!important;max-height:none!important;overflow:visible!important;touch-action:pan-y!important;padding-bottom:calc(32px + env(safe-area-inset-bottom))!important}',
    /* Keep the login page scrollable even while its authentication request is pending. */
    'html:has(#scr-admin-login.active),body:has(#scr-admin-login.active),body:has(#scr-admin-login.active) #app{height:auto!important;min-height:100%!important;max-height:none!important;overflow-x:hidden!important;overflow-y:auto!important;overscroll-behavior-y:auto!important;touch-action:pan-y!important}',
    'body:has(#scr-admin-login.active) #scr-admin-login,body:has(#scr-admin-login.active) #scr-admin-login *{touch-action:pan-y!important}',
    '#scr-admin-login.active #admin-auth-err{position:relative!important;z-index:1!important;max-height:none!important;overflow:visible!important;white-space:normal!important}',
    '#scr-admin-login.active #admin-auth-err{display:block;min-height:0;max-width:100%;overflow-wrap:anywhere}',
    '#scr-admin-login.active #admin-lbtn[aria-busy=true]{opacity:1!important;filter:none!important;cursor:progress!important;min-height:54px!important}',
    '#scr-admin-login.active #admin-lbtn:disabled{opacity:1!important;-webkit-text-fill-color:#fff!important;color:#fff!important;background:#173d52!important}',

    '#scr-admin-login.active~#ml-live-promo-ticker,#ml-live-promo-ticker,#ml-install-prompt{display:none!important}',
    /* Admin portal: light by default, and follows the device appearance in dark mode. */
    '#scr-admin-login{position:relative!important;isolation:isolate!important;background:linear-gradient(118deg,rgba(255,255,255,.34),rgba(244,250,255,.16) 52%,rgba(255,248,226,.25)),url("./assets/MarketLink%20Gambia%20Admin%20Portal.png") center 42%/cover fixed!important;background-blend-mode:screen!important;color:#173247!important;overflow-y:auto!important;height:auto!important;min-height:100dvh!important;padding:20px 0 34px!important;color-scheme:light}',
    '#scr-admin-login .ml-admin-hero{position:relative;overflow:hidden;padding:34px 22px 28px;text-align:center;background:transparent!important;border-bottom:1px solid rgba(255,255,255,.16)}',
    '#scr-admin-login .ml-admin-brandmark{position:relative;width:112px;height:90px;margin:0 auto 13px;display:flex;align-items:center;justify-content:center}',
    '#scr-admin-login .ml-admin-brandmark img{display:block;width:126px;height:102px;object-fit:contain;filter:drop-shadow(0 8px 18px rgba(0,0,0,.5))}',
    '#scr-admin-login .ml-admin-shield{position:absolute;right:-3px;bottom:0;width:32px;height:32px;border-radius:11px;display:grid;place-items:center;background:#fff;border:1px solid rgba(18,111,116,.28);box-shadow:0 3px 12px rgba(16,48,68,.13);font-size:18px}',
    '#scr-admin-login .ml-admin-title{margin:0;color:#123047!important;font-size:clamp(25px,3.2vw,34px);line-height:1.2;font-weight:900;letter-spacing:-.035em;text-shadow:0 1px 8px rgba(255,255,255,.9)}',
    '#scr-admin-login .ml-admin-subtitle{margin:8px auto 0;max-width:390px;color:#29465a!important;font-size:14px;font-weight:750;line-height:1.6;text-shadow:0 1px 5px rgba(255,255,255,.9)}',
    '#scr-admin-login .ml-admin-card{position:relative;width:min(100% - 32px,520px);margin:24px auto 0;padding:clamp(22px,3vw,30px);background:rgba(250,253,255,.98)!important;color:#142b3d!important;border:1px solid rgba(255,255,255,.85);border-top:4px solid #e6ad36;border-radius:22px;box-shadow:0 26px 78px rgba(0,0,0,.38);backdrop-filter:blur(16px)}',
    '#scr-admin-login .ml-admin-kicker{margin:0 0 17px;color:#176b70;font-size:11px;font-weight:800;letter-spacing:.12em;text-transform:uppercase}',
    '#scr-admin-login .ml-admin-label{display:block;margin:0 0 7px;color:#344b5d;font-size:12px;font-weight:750}',
    '#scr-admin-login #ml-admin-phone-slot{min-height:54px;margin-bottom:17px;border:1px solid #cbd8e2;border-radius:13px;overflow:hidden;background:#fff}',
    '#scr-admin-login .ml-admin-phone{display:grid;grid-template-columns:104px minmax(126px,.9fr) minmax(0,1.1fr);align-items:stretch;min-height:60px;background:#fff}',
    '#scr-admin-login .ml-admin-country{grid-column:1;grid-row:1;display:flex;align-items:center;justify-content:center;gap:7px;padding:0 8px;background:#edf4f8;color:#18384d;font-size:13px;font-weight:850;white-space:nowrap;border-right:1px solid #d7e1e8}',
    '#scr-admin-login #admin-operator{grid-column:2;grid-row:1;width:100%;min-width:0;height:60px;padding:0 10px;border:0!important;border-right:1px solid #d7e1e8!important;background:#fff!important;color:#18384d!important;-webkit-text-fill-color:#18384d!important;font-size:12px;font-weight:800}',
    '#scr-admin-login #admin-national{grid-column:3;grid-row:1;width:100%;min-width:0;height:60px;box-sizing:border-box;border:0!important;border-radius:0 13px 13px 0;background:#fff!important;color:#142b3d!important;-webkit-text-fill-color:#142b3d!important;padding:12px 13px;font-size:15px;font-weight:750;letter-spacing:.045em}',
    '#scr-admin-login #admin-national::placeholder{color:#718596!important;-webkit-text-fill-color:#718596!important;opacity:1!important;font-size:12px;letter-spacing:0}',

    '#scr-admin-login #ml-admin-phone-slot .ml-gm-phone{display:grid!important;grid-template-columns:104px minmax(126px,.9fr) minmax(0,1.1fr)!important;grid-template-rows:60px!important;align-items:stretch!important;width:100%!important;min-height:60px!important;margin:0!important;border:0!important;border-radius:0!important;box-shadow:none!important;background:#fff!important;overflow:hidden!important}',
    '#scr-admin-login #ml-admin-phone-slot .ml-gm-phone>span{grid-column:1!important;grid-row:1!important;display:flex!important;align-items:center!important;justify-content:center!important;background:#eef4f8!important;color:#18384d!important;border-right:1px solid #d7e1e8!important;white-space:nowrap!important}',
    '#scr-admin-login #ml-admin-phone-slot .ml-gm-phone select{grid-column:2!important;grid-row:1!important;width:100%!important;min-width:0!important;height:60px!important;border:0!important;border-right:1px solid #d7e1e8!important;background:#fff!important;color:#18384d!important;-webkit-text-fill-color:#18384d!important;color-scheme:light!important}#scr-admin-login #ml-admin-phone-slot .ml-gm-phone input{grid-column:3!important;grid-row:1!important;width:100%!important;min-width:0!important;height:60px!important;border:0!important;background:#fff!important;color:#18384d!important;-webkit-text-fill-color:#18384d!important;color-scheme:light!important;padding:0 13px!important;font-size:15px!important;font-weight:750!important}',
    '#scr-admin-login #ml-admin-phone-slot .ml-phone-guidance{display:none!important}',
    '#scr-admin-login #admin-password{display:block;width:100%;box-sizing:border-box;min-height:54px;margin:0 0 18px;padding:13px 15px;border:1px solid #cbd8e2;border-radius:13px;background:#fff;color:#142b3d;-webkit-text-fill-color:#142b3d;font-size:20px;font-weight:750;letter-spacing:.32em;text-align:left;outline:none;color-scheme:light}',
    '#scr-admin-login #admin-password:focus,#scr-admin-login #ml-admin-phone-slot:focus-within{border-color:#d39b2b;box-shadow:0 0 0 3px rgba(211,155,43,.15)}',

    '#scr-admin-login .ml-admin-pin-wrap{position:relative;display:flex;align-items:center;width:100%;margin:0 0 18px}',
    '#scr-admin-login .ml-admin-pin-wrap #admin-password{flex:1;width:100%;margin:0!important;padding-right:58px!important}',
    '#scr-admin-login .ml-admin-pin-toggle{position:absolute;right:8px;top:50%;transform:translateY(-50%);width:42px;height:42px;display:grid;place-items:center;border:0;border-radius:10px;background:transparent;color:#31536a;font-size:20px;cursor:pointer}',
    '#scr-admin-login .ml-admin-pin-toggle:focus-visible{outline:3px solid #d39b2b;outline-offset:2px}',
    'body.lm #scr-admin-login .ml-admin-pin-toggle,body.dark #scr-admin-login .ml-admin-pin-toggle{color:#e3edf4}',
    'body.lm #scr-admin-login #ml-admin-phone-slot .ml-gm-phone,body.dark #scr-admin-login #ml-admin-phone-slot .ml-gm-phone{background:#0b1d2b!important}',
    'body.lm #scr-admin-login #ml-admin-phone-slot .ml-gm-phone>span,body.dark #scr-admin-login #ml-admin-phone-slot .ml-gm-phone>span{background:#153247!important;color:#f4f8fa!important}',
    'body.lm #scr-admin-login #ml-admin-phone-slot .ml-gm-phone select,body.lm #scr-admin-login #ml-admin-phone-slot .ml-gm-phone input,body.dark #scr-admin-login #ml-admin-phone-slot .ml-gm-phone select,body.dark #scr-admin-login #ml-admin-phone-slot .ml-gm-phone input{background:#0b1d2b!important;color:#f4f8fa!important;-webkit-text-fill-color:#f4f8fa!important;border-color:#466071!important;color-scheme:dark!important}',
    '@media(max-width:560px){#scr-admin-login #ml-admin-phone-slot .ml-gm-phone{grid-template-columns:82px minmax(104px,.92fr) minmax(0,1.08fr)!important}#scr-admin-login #ml-admin-phone-slot .ml-gm-phone>span{font-size:11px!important}#scr-admin-login #ml-admin-phone-slot .ml-gm-phone select{font-size:11px!important;padding:0 5px!important}#scr-admin-login #ml-admin-phone-slot .ml-gm-phone input{font-size:13px!important;padding:0 7px!important}}',
    '#scr-admin-login #admin-lbtn{width:100%;min-height:52px;border:0!important;border-radius:13px!important;background:linear-gradient(100deg,#126f74,#0b505a)!important;color:#fff!important;font-size:15px!important;font-weight:800!important;box-shadow:0 8px 18px rgba(18,111,116,.2)}',
    '#scr-admin-login #admin-lbtn:disabled{opacity:.65}',
    '#scr-admin-login .ml-admin-security{display:flex;gap:10px;align-items:flex-start;margin:17px 2px 0;padding:12px 13px;border:1px solid #e7dfc9;border-radius:12px;background:#fffaf0;color:#5b5545;font-size:11px;line-height:1.55}',
    '#scr-admin-login .ml-admin-security strong{display:block;color:#755719;font-size:11px;margin-bottom:2px}',
    '#scr-admin-login #admin-auth-err{margin:0 0 14px!important;border-radius:11px!important;font-size:12px!important}',
    '#scr-admin-login .ml-admin-footer{margin:17px auto 0;text-align:center;color:#718393;font-size:10px;line-height:1.5}',
    '@media(max-width:480px){#scr-admin-login .ml-admin-hero{padding:26px 18px 23px}#scr-admin-login .ml-admin-title{font-size:21px}#scr-admin-login .ml-admin-card{margin-top:18px;padding:19px 15px}}',

    '#scr-admin-login .ml-admin-kicker{color:#075b64!important;font-size:12px!important;letter-spacing:.15em!important}',
    '#scr-admin-login .ml-admin-label{color:#233e52!important;font-size:13px!important;font-weight:850!important}',
    '#scr-admin-login #admin-password{min-height:62px!important;border:1px solid #aebfce!important;border-radius:14px!important;background:#fff!important;color:#142b3d!important;-webkit-text-fill-color:#142b3d!important;font-size:22px!important;letter-spacing:.26em!important}',
    '#scr-admin-login #admin-password::placeholder{color:#718596!important;-webkit-text-fill-color:#718596!important;opacity:1!important;font-size:15px!important;letter-spacing:.1em!important}',
    '#scr-admin-login .ml-admin-security{background:#fff8e8!important;border-color:#e8d5a7!important;color:#55451f!important;font-weight:650!important}',
    '#scr-admin-login .ml-admin-security strong{color:#674a0c!important}',
    '#scr-admin-login .ml-admin-footer{color:#536a7b!important;font-weight:750!important}',
    'body.lm #scr-admin-login .ml-admin-card,body.dark #scr-admin-login .ml-admin-card{background:rgba(10,27,40,.98)!important;color:#f1f7fa!important;border-color:#355064!important;border-top-color:#e6ad36!important}',
    'body.lm #scr-admin-login .ml-admin-kicker,body.dark #scr-admin-login .ml-admin-kicker{color:#7ee0d7!important}',
    'body.lm #scr-admin-login .ml-admin-label,body.dark #scr-admin-login .ml-admin-label{color:#e1edf3!important}',
    'body.lm #scr-admin-login #ml-admin-phone-slot,body.dark #scr-admin-login #ml-admin-phone-slot{background:#0b1d2b!important;border-color:#466071!important}',
    'body.lm #scr-admin-login .ml-admin-phone,body.dark #scr-admin-login .ml-admin-phone{background:#0b1d2b!important}',
    'body.lm #scr-admin-login .ml-admin-country,body.dark #scr-admin-login .ml-admin-country{background:#153247!important;color:#f4f8fa!important;border-color:#466071!important}',
    'body.lm #scr-admin-login #admin-operator,body.lm #scr-admin-login #admin-national,body.lm #scr-admin-login #admin-password,body.dark #scr-admin-login #admin-operator,body.dark #scr-admin-login #admin-national,body.dark #scr-admin-login #admin-password{background:#0b1d2b!important;color:#f4f8fa!important;-webkit-text-fill-color:#f4f8fa!important;border-color:#466071!important;color-scheme:dark!important}',
    'body.lm #scr-admin-login #admin-national::placeholder,body.lm #scr-admin-login #admin-password::placeholder,body.dark #scr-admin-login #admin-national::placeholder,body.dark #scr-admin-login #admin-password::placeholder{color:#a9bbc6!important;-webkit-text-fill-color:#a9bbc6!important;opacity:1!important}',
    'body.lm #scr-admin-login .ml-admin-security,body.dark #scr-admin-login .ml-admin-security{background:#2a261b!important;border-color:#6e592c!important;color:#f0e2bd!important}',
    'body.lm #scr-admin-login .ml-admin-security strong,body.dark #scr-admin-login .ml-admin-security strong{color:#ffda83!important}',
    'body.lm #scr-admin-login .ml-admin-footer,body.dark #scr-admin-login .ml-admin-footer{color:#b8c9d3!important}',
    '@media(max-width:560px){#scr-admin-login{background-position:58% center!important;background-attachment:scroll!important}#scr-admin-login .ml-admin-hero{padding:24px 14px 20px}#scr-admin-login .ml-admin-phone{grid-template-columns:82px minmax(104px,.92fr) minmax(0,1.08fr)}#scr-admin-login .ml-admin-country{font-size:11px;gap:4px;padding:0 4px}#scr-admin-login #admin-operator{font-size:11px;padding:0 5px}#scr-admin-login #admin-national{font-size:13px;padding:0 7px}#scr-admin-login #admin-national::placeholder{font-size:10px}}',
    '@media(max-width:380px){#scr-admin-login .ml-admin-phone{grid-template-columns:74px minmax(94px,.94fr) minmax(0,1.06fr)}#scr-admin-login .ml-admin-country{font-size:10px}}',
    /* Admin-only dashboard viewport: the shared shell's inline overflow:hidden was clipping the live control center. */
    /* Keep one viewport-sized Admin workspace; only its content pane scrolls. */
    '#scr-app.active{height:100dvh!important;min-height:100dvh!important;max-height:100dvh!important;overflow:hidden!important;overscroll-behavior:none!important}',
    '#tab-admindash.active{display:block!important;height:100dvh!important;min-height:100dvh!important;max-height:100dvh!important;overflow:hidden!important;overscroll-behavior:none!important}',
    '#tab-admindash #adash-body{height:100%!important;min-height:0!important;max-height:100%!important;overflow:hidden!important}',
    '#tab-admindash .adm-shell{height:100%!important;min-height:0!important;max-height:100%!important;overflow:hidden!important}',
    '#tab-admindash .adm-body{min-height:0!important;overflow:hidden!important}',
    '#tab-admindash .adm-content{height:100%!important;min-height:0!important;overflow-x:hidden!important;overflow-y:auto!important;overscroll-behavior:contain!important}',
    '#tab-admindash .ml-premium-home{min-height:0!important;overflow:visible!important}',
    /* Country-code segment stays white with the same dark text as the phone input. */
    '#scr-admin-login #ml-admin-phone-slot .ml-gm-phone>span,#scr-admin-login .ml-admin-country{background:#fff!important;color:#142b3d!important;-webkit-text-fill-color:#142b3d!important;border-right:1px solid #d7e1e8!important}',
    'body.lm #scr-admin-login #ml-admin-phone-slot .ml-gm-phone>span,body.dark #scr-admin-login #ml-admin-phone-slot .ml-gm-phone>span,body.lm #scr-admin-login .ml-admin-country,body.dark #scr-admin-login .ml-admin-country{background:#fff!important;color:#142b3d!important;-webkit-text-fill-color:#142b3d!important}'
  ].join('');
  (document.head || document.documentElement).appendChild(style);

  // The auth controller wraps login data as { success, data: { user, roles/tokens } }.
  // Some shared API-client versions unwrap one level while others return the envelope.
  // Normalize all supported shapes only in this isolated Admin deployment.
  function normalizeAdminAuthResponse() {
    var auth = window.ML_API && window.ML_API.auth;
    if (!auth || typeof auth.login !== 'function' || auth.login.__mlAdminResponseNormalized) return;
    var originalLogin = auth.login;
    var normalizedLogin = async function () {
      var response = await originalLogin.apply(this, arguments);
      var payload = response;
      var user = null;
      for (var depth = 0; depth < 4 && payload && typeof payload === 'object'; depth++) {
        if (payload.user && typeof payload.user === 'object') {
          user = payload.user;
          break;
        }
        if (payload.data && typeof payload.data === 'object') {
          payload = payload.data;
          continue;
        }
        break;
      }
      if (!user && payload && typeof payload === 'object' && Array.isArray(payload.roles)) user = payload;
      if (!user) return response;
      var roles = Array.isArray(user.roles) ? user.roles :
        (payload && Array.isArray(payload.roles) ? payload.roles :
        (response && Array.isArray(response.roles) ? response.roles : []));
      var accessToken = (payload && payload.accessToken) || (response && response.accessToken) || null;
      var refreshToken = (payload && payload.refreshToken) || (response && response.refreshToken) || null;
      return Object.assign({}, user, { roles: roles, accessToken: accessToken, refreshToken: refreshToken });
    };
    normalizedLogin.__mlAdminResponseNormalized = true;
    auth.login = normalizedLogin;
  }

  function buildAdminLogin() {
    var screen = document.getElementById('scr-admin-login');
    if (!screen) return;
    var complete = screen.querySelector('#admin-password') && screen.querySelector('#admin-lbtn') && screen.querySelector('.ml-admin-shield') && screen.querySelector('.ml-admin-brandmark img') && screen.querySelector('#admin-national');
    if (screen.getAttribute('data-ml-admin-redesigned') === '1' && complete) return;
    screen.innerHTML =
      '<section class="ml-admin-hero">' +
        '<div class="ml-admin-brandmark"><img src="./assets/marketlink-logo.png" alt="MarketLink Gambia logo" onerror="this.onerror=null;this.src=\'https://marketlink-gambia-frontend.onrender.com/assets/marketlink-logo.png\';"><span class="ml-admin-shield" aria-hidden="true">🛡️</span></div>' +
        '<h1 class="ml-admin-title">MarketLink Admin Portal</h1>' +
        '<p class="ml-admin-subtitle">Secure access for authorised MarketLink administrators and staff.</p>' +
      '</section>' +
      '<section class="ml-admin-card" aria-label="Administrator sign in">' +
        '<p class="ml-admin-kicker">Administrator sign in</p>' +
        '<div id="admin-auth-err" role="alert" aria-live="polite" style="display:none"></div>' +
        '<label class="ml-admin-label" for="admin-national">Gambian mobile number</label>' +
        '<div id="ml-admin-phone-slot"><div class="ml-admin-phone"><span class="ml-admin-country" style="background:#ffffff!important;background-color:#ffffff!important;background-image:none!important;color:#142b3d!important;-webkit-text-fill-color:#142b3d!important;border-color:#d7e1e8!important;opacity:1!important;filter:none!important;color-scheme:light!important"><b style="color:#142b3d!important;-webkit-text-fill-color:#142b3d!important">🇬🇲</b> <strong style="color:#142b3d!important;-webkit-text-fill-color:#142b3d!important">+220</strong></span><select id="admin-operator" aria-label="Mobile network"><option value="AFRICELL">Africell (87)</option><option value="QCELL">QCell (83)</option><option value="COMIUM">Comium (86)</option><option value="GAMCEL">Gamcel (legacy)</option></select><input class="inp" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="7" id="admin-national" placeholder="7 digits" aria-label="Seven digits after prefix for migrated networks; Gamcel remains seven digits in Phase 1"></div><input type="hidden" id="admin-staffid" value=""></div>' +
        '<label class="ml-admin-label" for="admin-password">4-digit security PIN</label>' +
        '<div class="ml-admin-pin-wrap"><input class="inp" type="password" id="admin-password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="current-password" autocapitalize="off" spellcheck="false" placeholder="Enter your PIN" aria-label="Four digit administrator PIN" onkeydown="if(event.key===\'Enter\')doAdminLogin()"><button class="ml-admin-pin-toggle" type="button" aria-label="Show PIN" aria-pressed="false" title="Show PIN">👁</button></div>' +
        '<button class="btn" type="button" id="admin-lbtn" onclick="doAdminLogin()">Sign in securely</button>' +
        '<div class="ml-admin-security"><span aria-hidden="true">🔒</span><div><strong>Restricted administrator area</strong>Only approved MarketLink admin accounts can enter. Access is verified securely by the MarketLink server.</div></div>' +
        '<p class="ml-admin-footer">MarketLink Gambia · Royal FinTech Company</p>' +
      '</section>';
    var pinInput = screen.querySelector('#admin-password');
    var pinToggle = screen.querySelector('.ml-admin-pin-toggle');
    if (pinInput && pinToggle) {
      pinToggle.addEventListener('click', function () {
        var reveal = pinInput.type === 'password';
        pinInput.type = reveal ? 'text' : 'password';
        pinToggle.textContent = reveal ? '🙈' : '👁';
        pinToggle.setAttribute('aria-label', reveal ? 'Hide PIN' : 'Show PIN');
        pinToggle.setAttribute('title', reveal ? 'Hide PIN' : 'Show PIN');
        pinToggle.setAttribute('aria-pressed', reveal ? 'true' : 'false');
        pinInput.focus();
      });
    }
    screen.setAttribute('data-ml-admin-redesigned', '1');
  }

  function installAdminPhoneSubmit() {
    if (window.__ML_ADMIN_PHONE_SUBMIT || typeof window.doAdminLogin !== 'function') return;
    var original = window.doAdminLogin;
    window.doAdminLogin = function () {
      var operator = document.getElementById('admin-operator');
      var national = document.getElementById('admin-national');
      var hidden = document.getElementById('admin-staffid');
      if (operator && national && hidden) {
        var digits = String(national.value || '').replace(/\D/g, '');
        if (digits.length !== 7) {
          var err = document.getElementById('admin-auth-err');
          if (err) { err.textContent = 'Enter 7 digits after the network prefix, or the existing 7-digit Gamcel number.'; err.style.display = 'block'; }
          national.focus();
          return;
        }
        var prefixes = { AFRICELL: '87', QCELL: '83', COMIUM: '86', GAMCEL: '' };
        if (operator.value === 'GAMCEL' && digits.charAt(0) !== '9') {
          var gamcelErr = document.getElementById('admin-auth-err');
          if (gamcelErr) { gamcelErr.textContent = 'Gamcel numbers must start with 9. Please check the number.'; gamcelErr.style.display = 'block'; }
          national.focus();
          return;
        }
        hidden.value = (prefixes[operator.value] || '') + digits;
      }
      return original.apply(this, arguments);
    };
    window.__ML_ADMIN_PHONE_SUBMIT = true;
  }

  // Capture Admin login intent before the shared inline handler runs.
  // This bridge does not depend on when premium-marketlink.js publishes doAdminLogin.
  function syncAdminPhoneFromSelection() {
    var operator = document.getElementById('admin-operator');
    var national = document.getElementById('admin-national');
    var hidden = document.getElementById('admin-staffid');
    if (!operator || !national || !hidden) return false;
    var digits = String(national.value || '').replace(/\D/g, '');
    var err = document.getElementById('admin-auth-err');
    if (digits.length !== 7) {
      if (err) { err.textContent = 'Enter the 7 digits after the selected network prefix (9 digits total).'; err.style.display = 'block'; }
      return false;
    }
    var rules = {
      AFRICELL: { prefix: '87', legacy: /^(2|7|40|41)/ },
      QCELL: { prefix: '83', legacy: /^(3|5)/ },
      COMIUM: { prefix: '86', legacy: /^(6|8)/ },
      GAMCEL: { prefix: '', legacy: /^9/ }
    };
    var rule = rules[operator.value];
    if (!rule || !rule.legacy.test(digits)) {
      if (err) { err.textContent = 'The number does not match the selected network. Check the number and network, then try again.'; err.style.display = 'block'; }
      national.focus();
      return false;
    }
    hidden.value = rule.prefix + digits;
    if (err) { err.textContent = ''; err.style.display = 'none'; }
    return true;
  }

  if (!window.__ML_ADMIN_PHONE_BRIDGE) {
    window.__ML_ADMIN_PHONE_BRIDGE = true;
    document.addEventListener('click', function (event) {
      var target = event.target && event.target.closest ? event.target.closest('#admin-lbtn') : null;
      if (target) syncAdminPhoneFromSelection();
    }, true);
    document.addEventListener('keydown', function (event) {
      if (event.target && event.target.id === 'admin-password' && event.key === 'Enter') {
        syncAdminPhoneFromSelection();
      }
    }, true);
    document.addEventListener('change', function (event) {
      var national = document.getElementById('admin-national');
      if (event.target && (event.target.id === 'admin-national' || event.target.id === 'admin-operator') &&
          national && String(national.value || '').replace(/\D/g, '').length === 7) {
        syncAdminPhoneFromSelection();
      }
    }, true);
  }

  function unlockAdminLoginViewport() {
    var login = document.getElementById('scr-admin-login');
    if (!login || !login.classList.contains('active')) return;
    var app = document.getElementById('app');
    var html = document.documentElement;
    var body = document.body;
    // The shared customer shell locks #app to 100vh with overflow:hidden.
    // Do not rely on :has() support in mobile WebViews: set actual scroll
    // containers inline while the Admin login is the active screen.
    if (app) {
      app.style.setProperty('position', 'relative', 'important');
      app.style.setProperty('inset', 'auto', 'important');
      app.style.setProperty('height', 'auto', 'important');
      app.style.setProperty('min-height', '100dvh', 'important');
      app.style.setProperty('max-height', 'none', 'important');
      app.style.setProperty('overflow-x', 'hidden', 'important');
      app.style.setProperty('overflow-y', 'visible', 'important');
    }
    login.style.setProperty('position', 'relative', 'important');
    login.style.setProperty('inset', 'auto', 'important');
    login.style.setProperty('width', '100%', 'important');
    login.style.setProperty('height', 'auto', 'important');
    login.style.setProperty('min-height', '100dvh', 'important');
    login.style.setProperty('max-height', 'none', 'important');
    login.style.setProperty('overflow', 'visible', 'important');
    login.style.setProperty('touch-action', 'pan-y', 'important');
    [html, body].forEach(function (node) {
      if (!node) return;
      node.style.setProperty('height', 'auto', 'important');
      node.style.setProperty('min-height', '100%', 'important');
      node.style.setProperty('max-height', 'none', 'important');
      node.style.setProperty('overflow-x', 'hidden', 'important');
      node.style.setProperty('overflow-y', 'auto', 'important');
      node.style.setProperty('touch-action', 'pan-y', 'important');
    });
  }

  function openAdmin() {
    buildAdminLogin();
    if (typeof window.openAdminLogin === 'function') {
      try {
        window.openAdminLogin();
        var opened = document.getElementById('scr-admin-login');
        if (opened && opened.classList.contains('active')) {
          unlockAdminLoginViewport();
          return true;
        }
      } catch (error) {
        // Fall through to the isolated Admin-only screen activation below.
      }
    }
    var login = document.getElementById('scr-admin-login');
    if (login) {
      document.querySelectorAll('.screen.active').forEach(function (screen) {
        screen.classList.remove('active');
      });
      login.style.setProperty('display', 'block', 'important');
      login.style.setProperty('visibility', 'visible', 'important');
      login.style.setProperty('pointer-events', 'auto', 'important');
      login.removeAttribute('aria-hidden');
      login.classList.add('active');
      unlockAdminLoginViewport();
      return true;
    }
    return false;
  }


  // Premium responsive Admin workspace. This runs only on the dedicated Admin site.

  function adminSafe(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  async function adminAuditView(){
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><h3>Admin audit trail</h3><p>Loading recent activity…</p></div>';
    try{
      var r=await ML_API.admin.auditLogs({page:1,limit:50}),rows=Array.isArray(r.data)?r.data:(r.data&&r.data.items)||[];
      root.innerHTML='<div class="ml-premium-home"><div class="ml-section-head"><h3>Admin audit trail</h3><button onclick="window.__ML_ADMIN_AUDIT()">Refresh</button></div>'+
      (rows.length?'<div class="ml-profile-card">'+rows.map(function(x){return '<div class="ml-profile-row"><div class="ico">🛡️</div><div class="copy"><b>'+adminSafe(x.action||'Admin action')+'</b><span>'+adminSafe(x.actor_name||x.actor_id||'Administrator')+' · '+adminSafe(x.entity_type||'system')+'</span><small>'+adminSafe(x.created_at?new Date(x.created_at).toLocaleString():'')+'</small></div></div>';}).join('')+'</div>':'<div class="ml-empty"><b>No audit entries</b><span>No administrative activity was returned.</span></div>')+'</div>';
    }catch(e){root.innerHTML='<div class="ml-empty"><b>Audit trail unavailable</b><span>'+adminSafe(e.error||e.message||'Could not load audit records.')+'</span></div>';}
  }
  // Load every server-paginated review page so Admin queues never silently
  // hide pending applications after an arbitrary first-page limit.
  async function adminLoadAllPages(path,limit){
    var base=String(path||'').replace(/([?&])page=\d+/,'$1').replace(/([?&])limit=\d+/,'$1').replace(/[?&]$/,'');
    var separator=base.indexOf('?')>=0?'&':'?';
    var first=await adminRequest(base+separator+'page=1&limit='+limit,'GET')||{};
    var items=Array.isArray(first.items)?first.items.slice():[];
    var total=Number(first.total);
    var totalPages=Number(first.totalPages)||Math.max(1,Math.ceil((Number.isFinite(total)&&total>=0?total:items.length)/limit));
    for(var page=2;page<=totalPages;page++){
      var next=await adminRequest(base+separator+'page='+page+'&limit='+limit,'GET')||{};
      if(Array.isArray(next.items))items=items.concat(next.items);
    }
    first.items=items;
    return first;
  }

  async function adminApprovalControlsView(){
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><h3>Application & product approvals</h3><p>Loading approval controls…</p></div>';
    try{
      var p=await adminRequest('/admin/approval-controls','GET')||{};
      var pendingResult=await adminLoadAllPages('/admin/vendor-product-pricing?status=pending_review',50)||{};
      var pendingProducts=Array.isArray(pendingResult.items)?pendingResult.items:[];
      var categoryResult=await adminRequest('/categories?page=1&limit=100','GET')||{};
      var activeCategories=Array.isArray(categoryResult.items)?categoryResult.items:[];
      var vendorQueue=await adminLoadAllPages('/vendors/admin/applications?kycStatus=pending',50)||{};
      var riderQueue=await adminLoadAllPages('/riders/admin/applications?kycStatus=pending',50)||{};
      var pendingVendors=Array.isArray(vendorQueue.items)?vendorQueue.items:[];
      var pendingRiders=Array.isArray(riderQueue.items)?riderQueue.items:[];
      function docLink(url,label,fileId){
        url=String(url||'');
        var match=url.match(/\/uploads\/([0-9a-f-]{36})\/content(?:$|[?#])/i);
        var id=String(fileId||(match&&match[1])||'');
        if(!/^[0-9a-f-]{36}$/i.test(id))return '<span>'+label+': Not supplied or unavailable</span>';
        return '<button type="button" class="ml-btn ml-btn-secondary" data-file-id="'+id+'" data-file-label="'+adminSafe(label)+'" onclick="window.__ML_ADMIN_VIEW_AFFILIATE_DOC(this.dataset.fileId,this.dataset.fileLabel)">'+label+'</button>';
      }
      function switchCard(id,title,description){return '<label class="ml-profile-card" style="display:flex;gap:13px;align-items:flex-start;padding:16px;margin:10px 0;cursor:pointer"><input type="checkbox" id="ml-approval-'+id+'" '+(p[id]===true?'checked':'')+' style="width:20px;height:20px;flex:0 0 auto;margin-top:2px"><span style="display:block"><b>'+title+'</b><small style="display:block;color:var(--mu);margin-top:5px;line-height:1.5">'+description+'</small></span></label>';}
      root.innerHTML='<div class="ml-premium-home">'+
        '<div class="ml-eyebrow">MARKETPLACE GOVERNANCE</div><div class="ml-section-head"><div><h3>Application & product approvals</h3><p style="color:var(--mu);margin:5px 0">Each switch controls the automatic decision path. It never bypasses the screening checks.</p></div><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_APPROVAL_CONTROLS()">↻ Refresh</button></div>'+
        '<div class="ml-stat-grid"><div class="ml-stat"><div class="ml-stat-label">Vendor auto-approval</div><div class="ml-stat-value">'+(p.vendorAutoApprove?'ON':'OFF')+'</div></div><div class="ml-stat"><div class="ml-stat-label">Rider auto-approval</div><div class="ml-stat-value">'+(p.riderAutoApprove?'ON':'OFF')+'</div></div><div class="ml-stat"><div class="ml-stat-label">Product auto-approval</div><div class="ml-stat-value">'+(p.productAutoApprove?'ON':'OFF')+'</div></div></div>'+
        '<div class="ml-profile-card" style="padding:16px;margin-top:14px"><h4 style="margin:0 0 5px">Vendor & rider applications</h4><p style="color:var(--mu);margin:0">Only complete submissions that pass required-field and consistency screening can be auto-approved. Missing or uncertain documents remain pending for Admin inspection.</p>'+
        switchCard('vendorAutoApprove','Vendor auto-approval','When enabled, a vendor application is approved automatically only when all required checks pass. Possible duplicate identity records remain in the review queue.')+
        switchCard('riderAutoApprove','Rider auto-approval','When enabled, a rider application is approved automatically only when identity/licence document fields, vehicle details and contact checks pass. Possible duplicate records remain pending.')+
        '</div><div class="ml-profile-card" style="padding:16px;margin-top:14px"><div class="ml-section-head"><div><h4 style="margin:0">Vendor credential review</h4><p style="color:var(--mu);margin:5px 0">Private application details are visible to authorised Admins only.</p></div><b>'+pendingVendors.length+' pending</b></div>'+
        (pendingVendors.length?'<div style="display:grid;gap:12px;margin-top:12px">'+pendingVendors.map(function(v){var photo='';var correctionState=String(v.kyc_correction_state||'none');var approvalBlocked=correctionState==='requested';var correctionLabel=correctionState==='requested'?'Awaiting applicant correction':correctionState==='resubmitted'?'Applicant resubmitted — Admin review required':'No correction requested';return '<article style="padding:13px;border:1px solid var(--bd);border-radius:12px"><div style="display:flex;gap:12px;align-items:flex-start">'+(photo?'<img src="'+adminSafe(photo)+'" alt="Vendor shop photo" style="width:76px;height:76px;object-fit:cover;border-radius:9px">':'<div style="width:76px;height:76px;display:grid;place-items:center;background:var(--sf);border-radius:9px">🏪</div>')+'<div style="min-width:0;flex:1"><b>'+adminSafe(v.business_name||'Unnamed business')+'</b><small style="display:block;color:var(--mu)">'+adminSafe(v.owner_name||'Applicant')+' · '+adminSafe(v.business_category||'Category not provided')+'</small><small style="display:block;color:var(--mu)">'+adminSafe(v.business_address||'Address not provided')+'</small><small style="display:block;color:var(--mu)">Phone: '+adminSafe(v.business_phone||v.owner_phone||'Not provided')+' · National ID: '+adminSafe(v.national_id||'Not provided')+'</small><small style="display:block;color:var(--mu);margin-top:4px">Correction status: '+adminSafe(correctionLabel)+'</small>'+(v.kyc_notes?'<small style="display:block;color:var(--mu);margin-top:4px">Last Admin note: '+adminSafe(v.kyc_notes)+'</small>':'')+'<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:7px">'+docLink(v.id_document_url,'Open identity document',v.id_document_file_id)+' '+docLink(v.shop_photo_url,'Open shop photo',v.shop_photo_file_id)+'</div></div></div><div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:11px"><button class="ml-btn ml-btn-primary" '+(approvalBlocked?'disabled title="Wait for the applicant to resubmit the requested correction."':'')+' onclick="window.__ML_ADMIN_KYC_ACTION(\'vendor\',\''+adminSafe(v.user_id)+'\',\'approve\')">Approve</button><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_KYC_ACTION(\'vendor\',\''+adminSafe(v.user_id)+'\',\'correction\')">Request correction</button><button class="ml-btn ml-btn-danger" onclick="window.__ML_ADMIN_KYC_ACTION(\'vendor\',\''+adminSafe(v.user_id)+'\',\'reject\')">Reject</button></div></article>';}).join('')+'</div>':'<div class="ml-empty" style="margin-top:12px"><b>No vendor applications awaiting review</b></div>')+
        '</div><div class="ml-profile-card" style="padding:16px;margin-top:14px"><div class="ml-section-head"><div><h4 style="margin:0">Rider credential review</h4><p style="color:var(--mu);margin:5px 0">Check identity, licence and vehicle documents before approving.</p></div><b>'+pendingRiders.length+' pending</b></div>'+
        (pendingRiders.length?'<div style="display:grid;gap:12px;margin-top:12px">'+pendingRiders.map(function(v){var photo='';var correctionState=String(v.kyc_correction_state||'none');var approvalBlocked=correctionState==='requested';var correctionLabel=correctionState==='requested'?'Awaiting applicant correction':correctionState==='resubmitted'?'Applicant resubmitted — Admin review required':'No correction requested';return '<article style="padding:13px;border:1px solid var(--bd);border-radius:12px"><div style="display:flex;gap:12px;align-items:flex-start">'+(photo?'<img src="'+adminSafe(photo)+'" alt="Rider vehicle photo" style="width:76px;height:76px;object-fit:cover;border-radius:9px">':'<div style="width:76px;height:76px;display:grid;place-items:center;background:var(--sf);border-radius:9px">🛵</div>')+'<div style="min-width:0;flex:1"><b>'+adminSafe(v.full_name||'Rider applicant')+'</b><small style="display:block;color:var(--mu)">'+adminSafe(v.vehicle_type||'Vehicle not supplied')+' · Plate: '+adminSafe(v.plate_number||'Not supplied')+'</small><small style="display:block;color:var(--mu)">Mobile: '+adminSafe(v.mobile_number||v.phone||'Not supplied')+' · National ID: '+adminSafe(v.national_id||'Not supplied')+'</small><small style="display:block;color:var(--mu)">Licence number: '+adminSafe(v.license_number||'Not supplied')+' · Zone: '+adminSafe(v.delivery_zone||'Not supplied')+'</small><small style="display:block;color:var(--mu);margin-top:4px">Correction status: '+adminSafe(correctionLabel)+'</small>'+(v.kyc_notes?'<small style="display:block;color:var(--mu);margin-top:4px">Last Admin note: '+adminSafe(v.kyc_notes)+'</small>':'')+'<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:7px">'+docLink(v.id_document_url,'Open identity document',v.id_document_file_id)+' '+docLink(v.license_document_url,'Open driving licence',v.license_document_file_id)+' '+docLink(v.vehicle_photo_url,'Open vehicle photo',v.vehicle_photo_file_id)+'</div></div></div><div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:11px"><button class="ml-btn ml-btn-primary" '+(approvalBlocked?'disabled title="Wait for the applicant to resubmit the requested correction."':'')+' onclick="window.__ML_ADMIN_KYC_ACTION(\'rider\',\''+adminSafe(v.user_id)+'\',\'approve\')">Approve</button><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_KYC_ACTION(\'rider\',\''+adminSafe(v.user_id)+'\',\'correction\')">Request correction</button><button class="ml-btn ml-btn-danger" onclick="window.__ML_ADMIN_KYC_ACTION(\'rider\',\''+adminSafe(v.user_id)+'\',\'reject\')">Reject</button></div></article>';}).join('')+'</div>':'<div class="ml-empty" style="margin-top:12px"><b>No rider applications awaiting review</b></div>')+
        '</div><div class="ml-profile-card" style="padding:16px;margin-top:14px"><h4 style="margin:0 0 5px">Product listings</h4><p style="color:var(--mu);margin:0">Auto-approval requires an active category, product image, valid name and price, sensible old-price relationship and description. Possible duplicates remain pending.</p>'+
        switchCard('productAutoApprove','Product auto-approval','Approve only product listings that pass all automated screening checks. Admin review remains available for pending listings.')+
        '</div><div class="ml-profile-card" style="padding:16px;margin-top:14px"><div class="ml-section-head"><div><h4 style="margin:0">Pending product listings</h4><p style="color:var(--mu);margin:5px 0">Inspect the submitted photo, category and price before approving or rejecting.</p></div><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_APPROVAL_CONTROLS()">Refresh</button></div>'+
        (pendingProducts.length?'<div style="display:grid;gap:12px;margin-top:12px">'+pendingProducts.map(function(x){var img=String(x.image_url||'');if(!/^https:\/\//i.test(img))img='';return '<article style="display:flex;gap:12px;padding:12px;border:1px solid var(--bd);border-radius:14px;align-items:flex-start"><div style="width:88px;height:88px;flex:0 0 88px;border-radius:10px;overflow:hidden;background:var(--sf)">'+(img?'<img src="'+adminSafe(img)+'" alt="Product photo" style="width:100%;height:100%;object-fit:cover" loading="lazy" onerror="this.style.display=\'none\'">':'<div style="display:grid;place-items:center;height:100%;font-size:25px">📦</div>')+'</div><div style="min-width:0;flex:1"><b>'+adminSafe(x.name||'Untitled product')+'</b><small style="display:block;color:var(--mu);margin-top:3px">'+adminSafe(x.vendor_name||'Vendor')+' · '+adminSafe(x.category_name||'Category not set')+'</small><div style="margin-top:6px;font-weight:800">D'+Number(x.vendor_listed_price||0).toFixed(2)+(x.compare_at_price!=null&&Number(x.compare_at_price)>Number(x.vendor_listed_price)?' <s style="color:var(--mu);font-weight:500">D'+Number(x.compare_at_price).toFixed(2)+'</s>':'')+'</div><small style="display:block;color:var(--mu);margin-top:4px">'+adminSafe(x.description||'No description supplied')+'</small><div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:9px"><select id="ml-product-category-'+adminSafe(x.id)+'" aria-label="Correct product category" style="max-width:210px"><option value="">Keep current category</option>'+activeCategories.map(function(cat){return '<option value="'+adminSafe(cat.id)+'" '+(String(cat.id)===String(x.category_id)?'selected':'')+'>'+adminSafe(cat.name)+'</option>';}).join('')+'</select><input id="ml-product-price-'+adminSafe(x.id)+'" type="number" min="0.01" step="0.01" value="'+Number(x.vendor_listed_price||0).toFixed(2)+'" aria-label="Correct selling price" title="Selling price" style="width:120px"><input id="ml-product-old-price-'+adminSafe(x.id)+'" type="number" min="0" step="0.01" value="'+(x.compare_at_price==null?'':Number(x.compare_at_price).toFixed(2))+'" aria-label="Correct old price (optional)" placeholder="Old price" title="Old price (optional)" style="width:120px"><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_PRODUCT_EDIT(\''+adminSafe(x.id)+'\')">Save corrections</button></div><div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:9px"><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_PRODUCT_REVIEW(\''+adminSafe(x.id)+'\',\'active\')">Approve</button><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_PRODUCT_REVIEW(\''+adminSafe(x.id)+'\',\'rejected\')">Reject</button></div></div></article>';}).join('')+'</div>':'<div class="ml-empty" style="margin-top:12px"><b>No pending product listings</b><span>New product submissions awaiting review will appear here.</span></div>')+
        '</div><div class="ml-profile-card" style="padding:16px;margin-top:14px;border-color:rgba(217,154,42,.55)"><h4 style="margin:0 0 5px">Affiliate marketer applications</h4><p style="margin:0;color:var(--mu)">Manual approval only. This rule is enforced by the backend and cannot be enabled from this screen.</p><div style="margin-top:9px;font-weight:800;color:var(--tx)">Auto-approval: OFF · Locked</div></div>'+
        '<div class="ml-profile-card" style="padding:14px;margin-top:14px"><p style="margin:0 0 12px;color:var(--mu)">Important: automated checks do not prove that government IDs, driving licences, business documents or vehicle documents are genuine. Admin verification is still required where authenticity is uncertain.</p><button class="ml-btn ml-btn-primary" id="ml-approval-controls-save" onclick="window.__ML_ADMIN_APPROVAL_CONTROLS_SAVE()">Save approval controls</button></div>'+
        '<small style="display:block;color:var(--mu);margin-top:10px">Last updated: '+adminSafe(p.updatedAt?new Date(p.updatedAt).toLocaleString():'Not yet changed')+'</small></div>';
    }catch(e){root.innerHTML='<div class="ml-empty"><b>Approval controls unavailable</b><span>'+adminSafe(e.message||'Could not load approval settings.')+'</span><button class="ml-btn ml-btn-primary" style="margin-top:10px" onclick="window.__ML_ADMIN_APPROVAL_CONTROLS()">Retry</button></div>';}
  }

  async function adminCredentialVerificationView(){
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><h3>Credential verification</h3><p>Loading auto-approved vendor and rider credentials…</p></div>';
    try{
      var result=await adminLoadAllPages('/admin/credential-verifications',100)||{};
      var rows=Array.isArray(result.items)?result.items:[];
      function secureDoc(url,label,fileId){
        var match=String(url||'').match(/\/uploads\/([0-9a-f-]{36})\/content(?:$|[?#])/i);
        var id=String(fileId||(match&&match[1])||'');
        if(!/^[0-9a-f-]{36}$/i.test(id))return '<span style="color:var(--mu);font-size:11px">'+adminSafe(label)+': unavailable</span>';
        return '<button type="button" class="ml-btn ml-btn-secondary" style="margin:3px" onclick="window.__ML_ADMIN_VIEW_AFFILIATE_DOC(\''+id+'\',\''+adminSafe(label)+'\')">'+adminSafe(label)+'</button>';
      }
      root.innerHTML='<div class="ml-premium-home"><div class="ml-eyebrow">HUMAN CREDENTIAL CHECK</div><div class="ml-section-head"><div><h3>Auto-approved credentials</h3><p style="color:var(--mu);margin:5px 0">These vendors and riders passed basic screening and were auto-approved. Their identity, licence, business and vehicle documents still require an independent human check.</p></div><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_CREDENTIAL_QUEUE()">↻ Refresh</button></div>'+
        '<div class="ml-stat-grid"><div class="ml-stat"><div class="ml-stat-label">Awaiting verification</div><div class="ml-stat-value">'+rows.length+'</div></div><div class="ml-stat"><div class="ml-stat-label">Verification authority</div><div class="ml-stat-value">Admin</div></div></div>'+
        (rows.length?rows.map(function(a){
          var docs=secureDoc(a.id_document_url,'Identity document',a.id_document_file_id)+(a.kind==='vendor'?secureDoc(a.shop_photo_url,'Shop verification photo',a.shop_photo_file_id):secureDoc(a.license_document_url,'Driving licence',a.license_document_file_id)+secureDoc(a.vehicle_photo_url,'Vehicle verification photo',a.vehicle_photo_file_id));
          var action=adminIsModeratorOnly()?'<span style="color:var(--mu);font-size:11px">Read-only: Admin records final verification</span>':'<button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_CREDENTIAL_VERIFY(\''+a.kind+'\',\''+a.applicant_id+'\')">Record human verification</button>';
          return '<article class="ml-profile-card" style="padding:15px;margin:12px 0"><div class="ml-section-head"><div><b>'+adminSafe(a.business_or_vehicle||a.full_name||'Applicant')+'</b><p style="margin:4px 0;color:var(--mu);font-size:11px">'+(a.kind==='vendor'?'Vendor':'Rider')+' · '+adminSafe(a.full_name||'')+' · '+adminSafe(a.phone||'No phone')+'</p></div><span class="ml-access-assigned">Auto-approved</span></div>'+
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin:10px 0;font-size:11px;color:var(--mu)"><span>Email: '+adminSafe(a.email||'Not supplied')+'</span><span>National ID: '+adminSafe(a.national_id||'Not supplied')+'</span><span>Address: '+adminSafe(a.address||'Not supplied')+'</span><span>Auto-approved: '+adminSafe(a.auto_approved_at?new Date(a.auto_approved_at).toLocaleString():'Date unavailable')+'</span></div>'+
            '<div style="margin:10px 0">'+docs+'</div><div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap">'+action+'</div></article>';
        }).join(''):'<div class="ml-empty"><b>No credentials awaiting verification</b><span>New auto-approved vendor and rider applications that require a human check will appear here.</span></div>')+'</div>';
    }catch(e){root.innerHTML='<div class="ml-empty"><b>Credential verification queue unavailable</b><span>'+adminSafe(e.message||'Could not load credential checks.')+'</span><button class="ml-btn ml-btn-primary" style="margin-top:10px" onclick="window.__ML_ADMIN_CREDENTIAL_QUEUE()">Retry</button></div>';}
  }
  window.__ML_ADMIN_CREDENTIAL_QUEUE=adminCredentialVerificationView;
  window.__ML_ADMIN_CREDENTIAL_VERIFY=async function(kind,id){
    if(adminIsModeratorOnly())return;
    var checklist=kind==='vendor'
      ?[{key:'identityDocument',label:'Identity document matches the applicant and is valid'},{key:'businessDetails',label:'Business name, address and registration/details are consistent'},{key:'shopEvidence',label:'Shop photo/evidence is consistent with the business'}]
      :[{key:'identityDocument',label:'Identity document matches the rider and is valid'},{key:'licenceDocument',label:'Driving licence is valid and matches the rider'},{key:'vehicleEvidence',label:'Vehicle photo, type and registration details are consistent'}];
    var checks={};
    for(var i=0;i<checklist.length;i++){
      if(!window.confirm('Credential verification ('+(i+1)+'/'+checklist.length+')\\n\\n'+checklist[i].label+'?\\n\\nChoose OK only after opening and inspecting the relevant private evidence.'))return;
      checks[checklist[i].key]=true;
    }
    var notes=window.prompt('Record your findings and any reference details (20–1000 characters):');
    if(notes===null)return;
    if(String(notes).trim().length<20){if(window.toast)window.toast('Add detailed verification findings (at least 20 characters).','error');return;}
    try{
      await adminRequest('/admin/credential-verifications/'+encodeURIComponent(kind)+'/'+encodeURIComponent(id)+'/complete','POST',{notes:String(notes).trim(),checks:checks});
      if(window.toast)window.toast('Human credential verification recorded. KYC approval status was not changed.','success');
      await adminCredentialVerificationView();
    }catch(e){if(window.toast)window.toast(e.message||'Could not record credential verification.','error');}
  };
  window.__ML_ADMIN_APPROVAL_CONTROLS=adminApprovalControlsView;
  window.__ML_ADMIN_KYC_ACTION=async function(type,id,action){
    var base=type==='vendor'?'/vendors/':'/riders/';
    var message='';
    var requiredDocuments=[];
    if(action==='correction'){
      var documentChoices=type==='vendor'
        ?[{key:'id_document_url',label:'Identity document'},{key:'shop_photo_url',label:'Shop verification photo'}]
        :[{key:'id_document_url',label:'Identity document'},{key:'license_document_url',label:'Driving licence document'},{key:'vehicle_photo_url',label:'Vehicle verification photo'}];
      var selection=window.prompt('Which documents must the applicant replace? Enter the numbers separated by commas:\\n'+documentChoices.map(function(x,i){return (i+1)+'. '+x.label;}).join('\\n')+'\\nLeave blank to request all listed documents.');
      if(selection===null)return;
      requiredDocuments=selection.trim()?selection.split(',').map(function(x){var n=Number(x.trim());return Number.isInteger(n)&&documentChoices[n-1]?documentChoices[n-1].key:null;}).filter(Boolean):documentChoices.map(function(x){return x.key;});
      if(!requiredDocuments.length||new Set(requiredDocuments).size!==requiredDocuments.length){if(window.toast)window.toast('Select valid, unique document numbers.','error');return;}
      message=window.prompt('Explain exactly what the applicant must correct or upload:');
      if(!message||!message.trim())return;
    }
    if(action==='reject'){message=window.prompt('Enter the reason for rejection:');if(!message||!message.trim())return;}
    if(action==='approve'&&!window.confirm('Confirm that you inspected the submitted credentials and want to approve this application?'))return;
    try{
      if(action==='approve')await adminRequest(base+encodeURIComponent(id)+'/approve','POST',{notes:'Credentials reviewed by Admin.'});
      else if(action==='correction')await adminRequest(base+encodeURIComponent(id)+'/request-correction','POST',{message:message.trim(),requiredDocuments:requiredDocuments});
      else await adminRequest(base+encodeURIComponent(id)+'/reject','POST',{reason:message.trim()});
      if(window.toast)window.toast(action==='approve'?'Application approved.':action==='correction'?'Correction request sent.':'Application rejected.','success');
      await adminApprovalControlsView();
    }catch(e){if(window.toast)window.toast(e.message||'Could not update this application.','error');}
  };
  window.__ML_ADMIN_PRODUCT_EDIT=async function(id){
    var category=document.getElementById('ml-product-category-'+id);
    var price=document.getElementById('ml-product-price-'+id);
    var oldPrice=document.getElementById('ml-product-old-price-'+id);
    var payload={price:Number(price&&price.value),compareAtPrice:oldPrice&&oldPrice.value.trim()===''?null:Number(oldPrice&&oldPrice.value)};
    if(category&&category.value)payload.categoryId=Number(category.value);
    if(payload.compareAtPrice!==null&&(!Number.isFinite(payload.compareAtPrice)||payload.compareAtPrice<=payload.price)){if(window.toast)window.toast('Old price must be higher than the current selling price, or left blank.','error');return;}
    if(!Number.isFinite(payload.price)||payload.price<=0){if(window.toast)window.toast('Enter a valid selling price.','error');return;}
    try{
      await adminRequest('/products/'+encodeURIComponent(id),'PUT',payload);
      if(window.toast)window.toast('Product category and price corrections saved. The listing remains pending until you approve it.','success');
      await adminApprovalControlsView();
    }catch(e){if(window.toast)window.toast(e.message||'Could not save product corrections.','error');}
  };
  window.__ML_ADMIN_PRODUCT_REVIEW=async function(id,status){
    var verb=status==='active'?'approve':'reject';
    if(!window.confirm('Are you sure you want to '+verb+' this product listing?'))return;
    try{
      await adminRequest('/products/'+encodeURIComponent(id)+'/status','PATCH',{status:status});
      if(window.toast)window.toast(status==='active'?'Product listing approved.':'Product listing rejected.','success');
      await adminApprovalControlsView();
    }catch(e){if(window.toast)window.toast(e.message||'Could not update this product listing.','error');}
  };
  window.__ML_ADMIN_APPROVAL_CONTROLS_SAVE=async function(){
    var ids=['vendorAutoApprove','riderAutoApprove','productAutoApprove'];
    var payload={};ids.forEach(function(id){var el=document.getElementById('ml-approval-'+id);payload[id]=!!(el&&el.checked);});
    var button=document.getElementById('ml-approval-controls-save');if(button){button.disabled=true;button.textContent='Saving…';}
    try{
      await adminRequest('/admin/approval-controls','PUT',payload);
      if(window.toast)window.toast('Approval controls saved. Screening requirements remain enforced.','success');
      await adminApprovalControlsView();
    }catch(e){if(window.toast)window.toast(e.message||'Could not save approval controls.','error');if(button){button.disabled=false;button.textContent='Save approval controls';}}
  };

  async function adminCommissionSettingsView(){
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><h3>Commission control</h3><p>Loading protected finance settings…</p></div>';
    try{
      var data=await adminRequest('/admin/commission-settings','GET');
      var pool=Number(data.marketplaceCommissionPct||0),affiliate=Number(data.affiliateCommissionPct||0),withdrawalFee=Number(data.withdrawalServiceFeePct==null?2:data.withdrawalServiceFeePct),payoutRecovery=Number(data.payoutFeeRecoveryPct==null?2:data.payoutFeeRecoveryPct);
      var retained=Number(data.marketlinkRetainedPct||0),vendor=Number(data.vendorPayoutPct||0),delivery=Number(data.baseDeliveryFeeGmd==null?150:data.baseDeliveryFeeGmd);
      var deliveryPolicy={};try{deliveryPolicy=await adminRequest('/admin/delivery-pricing-settings','GET')||{};}catch(deliveryPolicyError){}
      var deliveryBase=Number(deliveryPolicy.baseFeeGmd==null?150:deliveryPolicy.baseFeeGmd),deliveryPerKm=Number(deliveryPolicy.perKmFeeGmd==null?10:deliveryPolicy.perKmFeeGmd),deliveryMinimum=Number(deliveryPolicy.minimumFeeGmd==null?150:deliveryPolicy.minimumFeeGmd),deliveryAllowedMinimum=Number(deliveryPolicy.minimumAllowedFeeGmd==null?150:deliveryPolicy.minimumAllowedFeeGmd),deliveryMaximum=Number(deliveryPolicy.maximumFeeGmd==null?5000:deliveryPolicy.maximumFeeGmd);
      var allowRiderOverrides=deliveryPolicy.allowRiderOverrides!==false;
      var feeReport={};try{feeReport=await adminRequest('/admin/withdrawal-fees','GET')||{};}catch(feeReportError){}
      var feeSummary=feeReport.summary||{},feeRows=Array.isArray(feeReport.items)?feeReport.items:[];
      root.innerHTML='<div class="ml-premium-home">'+
        '<div class="ml-section-head"><div><div class="ml-eyebrow">FINANCE · COMMISSION POLICY</div><h3>Commission control</h3><p style="margin:5px 0;color:var(--mu)">Controls the actual split recorded on new orders and distributed after confirmed payment and successful delivery.</p></div><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_COMMISSION()">↻ Refresh</button></div>'+
        '<div class="ml-stat-grid">'+
          '<div class="ml-stat"><div class="ml-stat-label">Total marketplace pool</div><div class="ml-stat-value" id="ml-commission-pool-stat">'+pool.toFixed(2)+'%</div></div>'+
          '<div class="ml-stat"><div class="ml-stat-label">MarketLink retained (with affiliate)</div><div class="ml-stat-value" id="ml-commission-retained-stat">'+retained.toFixed(2)+'%</div></div>'+
          '<div class="ml-stat"><div class="ml-stat-label">Affiliate reward (eligible referral)</div><div class="ml-stat-value" id="ml-commission-affiliate-stat">'+affiliate.toFixed(2)+'%</div></div>'+
          '<div class="ml-stat"><div class="ml-stat-label">Vendor net merchandise</div><div class="ml-stat-value" id="ml-commission-vendor-stat">'+vendor.toFixed(2)+'%</div></div>'+
        '</div>'+
        '<div class="ml-profile-card" style="margin-top:14px;padding:16px">'+
          '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px">'+
            '<label style="display:block">Total marketplace commission (%)<input id="ml-commission-pool" type="number" inputmode="decimal" min="0" max="20" step="0.01" value="'+pool.toFixed(2)+'" oninput="window.__ML_ADMIN_COMMISSION_PREVIEW()" style="display:block;width:100%;margin-top:7px;padding:12px;border:1px solid var(--bd);border-radius:10px;background:var(--card);color:var(--tx)"><small style="display:block;color:var(--mu);margin-top:5px">Deducted from discounted merchandise proceeds, not added to customer checkout.</small></label>'+
            '<label style="display:block">Affiliate reward (%)<input id="ml-commission-affiliate" type="number" inputmode="decimal" min="0" max="20" step="0.01" value="'+affiliate.toFixed(2)+'" oninput="window.__ML_ADMIN_COMMISSION_PREVIEW()" style="display:block;width:100%;margin-top:7px;padding:12px;border:1px solid var(--bd);border-radius:10px;background:var(--card);color:var(--tx)"><small style="display:block;color:var(--mu);margin-top:5px">Paid only for a qualifying referral after delivery and payment confirmation.</small></label>'+
            '<label style="display:block">DAHA Wallet withdrawal service fee (%)<input id="ml-commission-withdrawal-fee" type="number" inputmode="decimal" min="0" max="10" step="0.01" value="'+withdrawalFee.toFixed(2)+'" oninput="window.__ML_ADMIN_COMMISSION_PREVIEW()" style="display:block;width:100%;margin-top:7px;padding:12px;border:1px solid var(--bd);border-radius:10px;background:var(--card);color:var(--tx)"><small style="display:block;color:var(--mu);margin-top:5px">Applies to customer cash-outs only. Vendor, rider and affiliate marketplace payouts are not charged a second withdrawal percentage because their provider transfer costs are funded by the payout provision already included in customer order totals.</small></label>'+
            '<label style="display:block">Customer order payout-cost recovery (%)<input id="ml-commission-payout-recovery" type="number" inputmode="decimal" min="0" max="10" step="0.01" value="'+payoutRecovery.toFixed(2)+'" oninput="window.__ML_ADMIN_COMMISSION_PREVIEW()" style="display:block;width:100%;margin-top:7px;padding:12px;border:1px solid var(--bd);border-radius:10px;background:var(--card);color:var(--tx)"><small style="display:block;color:var(--mu);margin-top:5px">Included in the customer’s single all-in total, calculated on vendor, rider and affiliate wallet payouts. No separate fee row is shown at checkout.</small></label>'+
          '</div>'+
          '<div class="ml-wallet-note" style="margin:14px 0;padding:13px;border-radius:12px"><b>Illustrative D100 customer DAHA Wallet withdrawal</b><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-top:10px"><div><small>Recipient receives</small><div style="font-size:19px;font-weight:800">D 100.00</div></div><div><small>DAHA service fee ('+withdrawalFee.toFixed(2)+'%)</small><div id="ml-withdrawal-fee-example" style="font-size:19px;font-weight:800">D '+withdrawalFee.toFixed(2)+'</div></div><div><small>Total wallet debit</small><div id="ml-withdrawal-debit-example" style="font-size:19px;font-weight:800">D '+(100+withdrawalFee).toFixed(2)+'</div></div></div><small style="display:block;color:var(--mu);margin-top:8px">This fee applies to customer DAHA Wallet cash-outs, including funds deposited directly and withdrawn without a marketplace purchase. Vendor, rider and affiliate marketplace withdrawals are fee-free at cash-out; their transfer costs are already covered by the customer-funded order recovery.</small></div>'+
          '<input type="hidden" id="ml-commission-delivery-fee" value="'+delivery.toFixed(2)+'">'+
          '<div class="ml-wallet-note" style="margin:14px 0;padding:13px;border-radius:12px"><b>Illustrative D100 merchandise order</b><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-top:10px"><div><small>Vendor payout</small><div id="ml-commission-example-vendor" style="font-weight:800;font-size:19px">D '+(100*vendor/100).toFixed(2)+'</div></div><div><small>Affiliate payout (referral)</small><div id="ml-commission-example-affiliate" style="font-weight:800;font-size:19px">D '+(100*affiliate/100).toFixed(2)+'</div></div><div><small>MarketLink retains (with referral)</small><div id="ml-commission-example-retained" style="font-weight:800;font-size:19px">D '+(100*retained/100).toFixed(2)+'</div></div><div><small>MarketLink retains (no referral)</small><div id="ml-commission-example-no-referral" style="font-weight:800;font-size:19px">D '+(100*pool/100).toFixed(2)+'</div></div><div><small>Rider delivery amount</small><div style="font-weight:800;font-size:19px">D '+delivery.toFixed(2)+'</div></div><div><small>Included payout provision</small><div id="ml-commission-example-recovery" style="font-weight:800;font-size:19px">D '+((100*(100-pool)/100+delivery+100*affiliate/100)*payoutRecovery/100).toFixed(2)+'</div></div><div><small>Customer all-in total (single amount)</small><div id="ml-commission-example-total" style="font-weight:800;font-size:19px">D '+(100+delivery+((100*(100-pool)/100+delivery+100*affiliate/100)*payoutRecovery/100)).toFixed(2)+'</div></div></div><small style="display:block;margin-top:8px;color:var(--mu)">The affiliate share is paid only when the order has a qualifying referral. Without a referral, MarketLink retains the full commission pool. The 5% marketplace pool is unchanged. The separate payout-cost provision is included in the single customer total.</small></div>'+
          '<div class="ml-wallet-note" style="margin:14px 0;padding:13px;border-radius:12px"><b>Live percentage split preview</b><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:10px;margin-top:10px"><div><small>MarketLink keeps</small><div id="ml-commission-preview-retained" style="font-weight:800;font-size:20px">'+retained.toFixed(2)+'%</div></div><div><small>Affiliate receives</small><div id="ml-commission-preview-affiliate" style="font-weight:800;font-size:20px">'+affiliate.toFixed(2)+'%</div></div><div><small>Vendor receives</small><div id="ml-commission-preview-vendor" style="font-weight:800;font-size:20px">'+vendor.toFixed(2)+'%</div></div></div><small style="display:block;margin-top:8px;color:var(--mu)">MarketLink retained share = total pool minus affiliate reward. Affiliate reward cannot exceed the total pool.</small></div>'+
          '<div style="display:flex;gap:9px;flex-wrap:wrap;align-items:center"><button class="ml-btn ml-btn-primary" id="ml-commission-save" onclick="window.__ML_ADMIN_COMMISSION_SAVE()">Save commission settings</button><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_COMMISSION()">Discard changes</button></div>'+
          '<small style="display:block;margin-top:10px;color:var(--mu)">Changes apply to future orders only. Existing orders keep the commission percentages recorded when they were placed.</small>'+
        '</div>'+
        '<section class="ml-profile-card" style="margin-top:14px;padding:18px;border:1px solid rgba(213,172,82,.28)"><div class="ml-section-head"><div><div class="ml-eyebrow">ADMIN DELIVERY TARIFF</div><h3>Delivery price controls</h3><p style="margin:5px 0;color:var(--mu)">Sets the starter price used in rider profiles and the allowed range for all vendor-to-customer delivery quotes. Rider-specific distance and route prices remain available inside these limits.</p></div></div>'+
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px">'+
          '<label>Default base fare (GMD)<input id="ml-delivery-base" type="number" min="0" max="2000" step="0.01" value="'+deliveryBase.toFixed(2)+'" style="display:block;width:100%;margin-top:7px;padding:12px;border:1px solid var(--bd);border-radius:10px;background:var(--card);color:var(--tx)"></label>'+
          '<label>Default per kilometre (GMD)<input id="ml-delivery-per-km" type="number" min="0" max="500" step="0.01" value="'+deliveryPerKm.toFixed(2)+'" style="display:block;width:100%;margin-top:7px;padding:12px;border:1px solid var(--bd);border-radius:10px;background:var(--card);color:var(--tx)"></label>'+
          '<label>Default minimum fare (GMD)<input id="ml-delivery-minimum" type="number" min="0.01" max="5000" step="0.01" value="'+deliveryMinimum.toFixed(2)+'" style="display:block;width:100%;margin-top:7px;padding:12px;border:1px solid var(--bd);border-radius:10px;background:var(--card);color:var(--tx)"></label>'+
          '<label>Lowest permitted fare (GMD)<input id="ml-delivery-allowed-min" type="number" min="0.01" max="5000" step="0.01" value="'+deliveryAllowedMinimum.toFixed(2)+'" style="display:block;width:100%;margin-top:7px;padding:12px;border:1px solid var(--bd);border-radius:10px;background:var(--card);color:var(--tx)"></label>'+
          '<label>Highest permitted fare (GMD)<input id="ml-delivery-maximum" type="number" min="0.01" max="5000" step="0.01" value="'+deliveryMaximum.toFixed(2)+'" style="display:block;width:100%;margin-top:7px;padding:12px;border:1px solid var(--bd);border-radius:10px;background:var(--card);color:var(--tx)"></label>'+
        '</div>'+
        '<label style="display:flex;align-items:center;gap:9px;margin:12px 0;padding:12px;border:1px solid var(--bd);border-radius:12px"><input id="ml-delivery-rider-self-service" type="checkbox" '+(allowRiderOverrides?'checked':'')+'> <span><b>Allow riders to edit their own tariffs</b><small style="display:block;color:var(--mu);margin-top:3px">Turn this off to require Admin to set every rider’s base, kilometre and fixed-route prices. An active individual Admin override always takes priority.</small></span></label>'+
        '<div class="ml-wallet-note" style="margin:13px 0">Starter tariff: <b>D 150.00 + D 10.00 per estimated kilometre, with a D 150.00 minimum.</b> Riders can edit their own rate and add fixed routes; the Admin-approved minimum and maximum are enforced when customers receive quotes.</div>'+
        '<div style="display:flex;gap:9px;flex-wrap:wrap"><button class="ml-btn ml-btn-primary" id="ml-delivery-policy-save" onclick="window.__ML_ADMIN_DELIVERY_SAVE()">Save delivery price controls</button><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_COMMISSION()">Discard changes</button></div></section>'+
        '<section class="ml-profile-card" style="margin-top:14px;padding:16px"><div class="ml-section-head"><div><div class="ml-eyebrow">PAYOUT COST CONTROL</div><h3>DAHA withdrawal fee reconciliation</h3></div><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_COMMISSION()">Refresh</button></div>'+
        '<div class="ml-stat-grid"><div class="ml-stat"><div class="ml-stat-label">DAHA wallet cash-out fees</div><div class="ml-stat-value">D '+Number(feeSummary.service_fees_earned||0).toFixed(2)+'</div></div><div class="ml-stat"><div class="ml-stat-label">Order payout recovery</div><div class="ml-stat-value">D '+Number(feeSummary.payout_fee_recovery_earned||0).toFixed(2)+'</div></div><div class="ml-stat"><div class="ml-stat-label">Modem Pay payout fees</div><div class="ml-stat-value">D '+Number(feeSummary.provider_fees_paid||0).toFixed(2)+'</div></div><div class="ml-stat"><div class="ml-stat-label">Net recovery after provider fees</div><div class="ml-stat-value">D '+Number(feeSummary.platform_net_margin||0).toFixed(2)+'</div></div></div>'+
        (feeRows.length?'<div class="ml-profile-card" style="margin-top:10px">'+feeRows.slice(0,12).map(function(x){return '<div class="ml-profile-row"><div class="copy"><b>'+adminSafe(x.account_name||'Wallet user')+' · '+adminSafe(String(x.payout_method||'').toUpperCase())+'</b><span>Payout D '+Number(x.amount||0).toFixed(2)+' · DAHA fee D '+Number(x.service_fee_amount||0).toFixed(2)+'</span><small>Provider fee '+(x.provider_fee_amount==null?'not returned':('D '+Number(x.provider_fee_amount).toFixed(2)))+' · MarketLink margin '+(x.platform_fee_margin==null?'pending':('D '+Number(x.platform_fee_margin).toFixed(2)))+' · '+adminSafe(String(x.provider_fee_source||'fee quote pending').replace(/_/g,' '))+'</small></div><strong>'+adminSafe(String(x.status||'').replace(/_/g,' '))+'</strong></div>';}).join('')+'</div>':'<div class="ml-empty"><span>No DAHA withdrawal fee records yet. Completed payouts will appear here after the first real payout.</span></div>')+
        '<small style="display:block;color:var(--mu);margin-top:9px">Order recovery is reconciled against actual Modem Pay transfer costs. A negative net means provider costs exceeded recovery and are borne by MarketLink.</small></section>'+
        '<div class="ml-profile-card" style="margin-top:14px;padding:16px"><b>How MarketLink distributes funds</b><p style="color:var(--mu);margin:8px 0">The vendor sets the retail product price. The commission pool is deducted from the discounted merchandise subtotal. After delivery and confirmed payment, the backend credits the vendor and qualifying affiliate DAHA Wallets and records MarketLink’s retained share. The rider receives the delivery fee, currently D '+delivery.toFixed(2)+' per order, separately from the merchandise split. After settlement these amounts credit DAHA Wallets; external Wave/AfriMoney transfers use the separate Admin-approved withdrawal flow.</p><p style="color:var(--mu);margin:8px 0"><b>Payment gateway fee:</b> New customer orders include the configured payout-cost provision within one all-in total. Vendor, rider and affiliate wallet withdrawals do not receive a second DAHA percentage fee; actual transfer costs are reconciled against the order-funded provision.</p></div>'+
      '</div>';
      window.__ML_ADMIN_COMMISSION_PREVIEW();
    }catch(e){root.innerHTML='<div class="ml-empty"><b>Commission settings unavailable</b><span>'+adminSafe(e.message||'Could not load finance settings.')+'</span></div>';}
  }
  window.__ML_ADMIN_COMMISSION_PREVIEW=function(){
    var poolEl=document.getElementById('ml-commission-pool'),affiliateEl=document.getElementById('ml-commission-affiliate'),withdrawalFeeEl=document.getElementById('ml-commission-withdrawal-fee'),recoveryEl=document.getElementById('ml-commission-payout-recovery');if(!poolEl||!affiliateEl||!withdrawalFeeEl||!recoveryEl)return;
    var pool=Number(poolEl.value),affiliate=Number(affiliateEl.value),withdrawalFee=Number(withdrawalFeeEl.value),payoutRecovery=Number(recoveryEl.value),valid=Number.isFinite(pool)&&Number.isFinite(affiliate)&&Number.isFinite(withdrawalFee)&&Number.isFinite(payoutRecovery)&&pool>=0&&pool<=20&&affiliate>=0&&affiliate<=pool&&withdrawalFee>=0&&withdrawalFee<=10&&payoutRecovery>=0&&payoutRecovery<=10;
    var retained=valid?pool-affiliate:0,vendor=valid?100-pool:0;
    [['ml-commission-preview-retained',retained],['ml-commission-preview-affiliate',affiliate],['ml-commission-preview-vendor',vendor]].forEach(function(pair){var el=document.getElementById(pair[0]);if(el)el.textContent=valid?pair[1].toFixed(2)+'%':'—';});
    [['ml-commission-retained-stat',retained],['ml-commission-affiliate-stat',affiliate],['ml-commission-vendor-stat',vendor],['ml-commission-pool-stat',pool]].forEach(function(pair){var el=document.getElementById(pair[0]);if(el)el.textContent=valid?pair[1].toFixed(2)+'%':'—';});
    var exampleVendor=document.getElementById('ml-commission-example-vendor');if(exampleVendor)exampleVendor.textContent=valid?'D '+vendor.toFixed(2):'—';
    var exampleAffiliate=document.getElementById('ml-commission-example-affiliate');if(exampleAffiliate)exampleAffiliate.textContent=valid?'D '+affiliate.toFixed(2):'—';
    var exampleRetained=document.getElementById('ml-commission-example-retained');if(exampleRetained)exampleRetained.textContent=valid?'D '+retained.toFixed(2):'—';
    var exampleNoReferral=document.getElementById('ml-commission-example-no-referral');if(exampleNoReferral)exampleNoReferral.textContent=valid?'D '+pool.toFixed(2):'—';
    var withdrawalFeeExample=document.getElementById('ml-withdrawal-fee-example');if(withdrawalFeeExample)withdrawalFeeExample.textContent=valid?'D '+withdrawalFee.toFixed(2):'—';
    var withdrawalDebitExample=document.getElementById('ml-withdrawal-debit-example');if(withdrawalDebitExample)withdrawalDebitExample.textContent=valid?'D '+(100+withdrawalFee).toFixed(2):'—';
    var payoutRecoveryExample=document.getElementById('ml-commission-example-recovery'),exampleTotal=document.getElementById('ml-commission-example-total');var recoveryBase=100*(100-pool)/100+delivery+100*affiliate/100;var recoveryAmount=valid?recoveryBase*payoutRecovery/100:0;if(payoutRecoveryExample)payoutRecoveryExample.textContent=valid?'D '+recoveryAmount.toFixed(2):'—';if(exampleTotal)exampleTotal.textContent=valid?'D '+(100+delivery+recoveryAmount).toFixed(2):'—';
    var save=document.getElementById('ml-commission-save');if(save)save.disabled=!valid;
  };
  window.__ML_ADMIN_COMMISSION_SAVE=async function(){
    var poolEl=document.getElementById('ml-commission-pool'),affiliateEl=document.getElementById('ml-commission-affiliate'),withdrawalFeeEl=document.getElementById('ml-commission-withdrawal-fee'),recoveryEl=document.getElementById('ml-commission-payout-recovery');if(!poolEl||!affiliateEl||!withdrawalFeeEl||!recoveryEl)return;
    var marketplaceCommissionPct=Number(poolEl.value),affiliateCommissionPct=Number(affiliateEl.value),withdrawalServiceFeePct=Number(withdrawalFeeEl.value),payoutFeeRecoveryPct=Number(recoveryEl.value);
    if(!Number.isFinite(marketplaceCommissionPct)||!Number.isFinite(affiliateCommissionPct)||!Number.isFinite(withdrawalServiceFeePct)||!Number.isFinite(payoutFeeRecoveryPct)||marketplaceCommissionPct<0||marketplaceCommissionPct>20||affiliateCommissionPct<0||affiliateCommissionPct>marketplaceCommissionPct||withdrawalServiceFeePct<0||withdrawalServiceFeePct>10||payoutFeeRecoveryPct<0||payoutFeeRecoveryPct>10){
      if(window.toast)window.toast('Affiliate reward must be between zero and the total commission pool; total commission is capped at 20%.','error');return;
    }
    var button=document.getElementById('ml-commission-save');if(button){button.disabled=true;button.textContent='Saving…';}
    try{
      await adminRequest('/admin/commission-settings','PUT',{marketplaceCommissionPct,affiliateCommissionPct,withdrawalServiceFeePct,payoutFeeRecoveryPct});
      if(window.toast)window.toast('Finance settings saved. The marketplace pool and order payout recovery apply to new orders; customer DAHA cash-out fees apply to new withdrawals.','success');
      await adminCommissionSettingsView();
    }catch(e){if(window.toast)window.toast(e.message||'Could not save commission settings.','error');if(button){button.disabled=false;button.textContent='Save commission settings';}}
  };
  window.__ML_ADMIN_DELIVERY_SAVE=async function(){
    var read=function(id){var el=document.getElementById(id);return el?Number(el.value):NaN;};
    var payload={
      baseFeeGmd:read('ml-delivery-base'),
      perKmFeeGmd:read('ml-delivery-per-km'),
      minimumFeeGmd:read('ml-delivery-minimum'),
      minimumAllowedFeeGmd:read('ml-delivery-allowed-min'),
      maximumFeeGmd:read('ml-delivery-maximum'),
      allowRiderOverrides:Boolean(document.getElementById('ml-delivery-rider-self-service')&&document.getElementById('ml-delivery-rider-self-service').checked)
    };
    if(!Object.keys(payload).every(function(key){return Number.isFinite(payload[key]);})||
       payload.baseFeeGmd<0||payload.baseFeeGmd>2000||payload.perKmFeeGmd<0||payload.perKmFeeGmd>500||
       payload.minimumFeeGmd<=0||payload.minimumAllowedFeeGmd<=0||
       payload.maximumFeeGmd<payload.minimumAllowedFeeGmd||payload.maximumFeeGmd>5000||
       payload.minimumFeeGmd<payload.minimumAllowedFeeGmd||payload.minimumFeeGmd>payload.maximumFeeGmd||
       payload.baseFeeGmd>payload.maximumFeeGmd){
      if(window.toast)window.toast('Check the GMD amounts. Defaults and rider fares must stay inside the permitted minimum and maximum.','error');
      return;
    }
    var button=document.getElementById('ml-delivery-policy-save');if(button){button.disabled=true;button.textContent='Saving delivery controls…';}
    try{
      await adminRequest('/admin/delivery-pricing-settings','PUT',payload);
      if(window.toast)window.toast('Delivery pricing controls saved. New quotes will use the updated policy.','success');
      await adminCommissionSettingsView();
    }catch(e){
      if(window.toast)window.toast(e.message||'Could not save delivery pricing controls.','error');
      if(button){button.disabled=false;button.textContent='Save delivery price controls';}
    }
  };
  window.__ML_ADMIN_COMMISSION=adminCommissionSettingsView;

  async function adminSettingsView(){
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><h3>System settings</h3><p>Loading protected settings…</p></div>';
    try{
      var r=await ML_API.admin.settings(),rows=Array.isArray(r.data)?r.data:[];
      function settingLabel(key){
        return String(key||'Platform setting').replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/[_-]+/g,' ').replace(/\b\w/g,function(c){return c.toUpperCase();});
      }
      function settingValue(value){
        if(value===null||value===undefined||value==='')return 'Not configured';
        if(typeof value==='object')return JSON.stringify(value,null,2);
        if(typeof value==='string'){
          var trimmed=value.trim();
          if((trimmed.charAt(0)==='{'&&trimmed.charAt(trimmed.length-1)==='}')||(trimmed.charAt(0)==='['&&trimmed.charAt(trimmed.length-1)===']')){
            try{return JSON.stringify(JSON.parse(trimmed),null,2);}catch(_){}
          }
          return value;
        }
        return String(value);
      }
      function settingDescription(key,category){
        var k=String(key||'').toLowerCase();
        if(k==='delivery')return 'Delivery fees, rider allowances and distance-based pricing policy.';
        if(k.indexOf('finance')>=0||k.indexOf('commission')>=0)return 'Marketplace financial policy. Changes must be reviewed against the dedicated finance controls.';
        if(k.indexOf('approval')>=0)return 'Marketplace application and listing approval policy.';
        if(k.indexOf('dispatch')>=0)return 'Rider assignment and delivery dispatch policy.';
        return 'Protected '+String(category||'general')+' platform configuration.';
      }
      var style=document.getElementById('ml-admin-settings-readable-style');
      if(!style){
        style=document.createElement('style');style.id='ml-admin-settings-readable-style';
        style.textContent='#adash-body .ml-admin-settings-panel{margin-top:14px;padding:8px 18px;border-radius:18px;border:1px solid #d7e2e8;background:#fff!important;color:#142f40!important;box-shadow:0 12px 34px rgba(18,48,65,.07)}#adash-body .ml-admin-setting-item{display:grid;grid-template-columns:minmax(0,1fr);gap:7px;padding:17px 4px;border-bottom:1px solid #e1e8ec}#adash-body .ml-admin-setting-item:last-child{border-bottom:0}#adash-body .ml-admin-setting-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}#adash-body .ml-admin-setting-heading b{color:#142f40!important;-webkit-text-fill-color:#142f40!important;font-size:14px;font-weight:850;overflow-wrap:anywhere}#adash-body .ml-admin-setting-category{display:inline-flex;padding:4px 9px;border-radius:999px;background:#e8f2f3;color:#17666a!important;font-size:10px;font-weight:850;letter-spacing:.04em;text-transform:uppercase}#adash-body .ml-admin-setting-description{margin:0;color:#526a77!important;-webkit-text-fill-color:#526a77!important;font-size:12px;font-weight:600;line-height:1.55}#adash-body .ml-admin-setting-value{margin:3px 0 0;padding:11px 13px;border:1px solid #e0e8ec;border-radius:11px;background:#f5f8fa;color:#203b4a!important;-webkit-text-fill-color:#203b4a!important;font:600 12px/1.65 ui-monospace,SFMono-Regular,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;max-height:240px;overflow:auto}#adash-body .ml-admin-settings-note{margin-top:14px;padding:13px 15px;border:1px solid #dce7eb;border-radius:12px;background:#f5f9fa;color:#435e6d!important;-webkit-text-fill-color:#435e6d!important;font-size:12px;font-weight:650;line-height:1.55}#app:not(.lm) #adash-body .ml-admin-settings-panel{background:#102332!important;color:#eef5f8!important;border-color:#294454!important}#app:not(.lm) #adash-body .ml-admin-setting-item{border-color:#294454!important}#app:not(.lm) #adash-body .ml-admin-setting-heading b{color:#f3f8fa!important;-webkit-text-fill-color:#f3f8fa!important}#app:not(.lm) #adash-body .ml-admin-setting-category{background:#173d48;color:#9ce3d8!important}#app:not(.lm) #adash-body .ml-admin-setting-description{color:#c1d0d7!important;-webkit-text-fill-color:#c1d0d7!important}#app:not(.lm) #adash-body .ml-admin-setting-value{background:#091925;border-color:#35505e;color:#e4edf1!important;-webkit-text-fill-color:#e4edf1!important}#app:not(.lm) #adash-body .ml-admin-settings-note{background:#142d3c;border-color:#35505e;color:#c7d7de!important;-webkit-text-fill-color:#c7d7de!important}@media(max-width:600px){#adash-body .ml-admin-settings-panel{padding:6px 12px}#adash-body .ml-admin-setting-value{font-size:11px}}';
        document.head.appendChild(style);
      }
      root.innerHTML='<div class="ml-premium-home"><div class="ml-section-head"><div><div class="ml-eyebrow">PLATFORM CONFIGURATION</div><h3>System settings</h3><p style="margin:5px 0 0;color:var(--mu)">Review saved marketplace policies and configuration safely.</p></div><button type="button" class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_SETTINGS()">↻ Refresh</button></div>'+
      (rows.length?'<div class="ml-admin-settings-panel">'+rows.map(function(x){var k=String(x.key||''),category=String(x.category||'general'),secret=!!x.is_secret||/(secret|token|password|api.?key|private|credential)/i.test(k),value=secret?'Protected value — managed securely in the backend environment.':settingValue(x.value);return '<section class="ml-admin-setting-item"><div class="ml-admin-setting-heading"><b>'+adminSafe(settingLabel(k))+'</b><span class="ml-admin-setting-category">'+adminSafe(category)+'</span></div><p class="ml-admin-setting-description">'+adminSafe(settingDescription(k,category))+'</p><pre class="ml-admin-setting-value">'+adminSafe(value)+'</pre></section>';}).join('')+'</div>':'<div class="ml-empty"><b>No saved system policies yet</b><span>There are no records in the production system settings table. Dedicated controls such as commissions, delivery pricing, approvals and dispatch remain available in their own Admin sections.</span></div>')+
      '<div class="ml-admin-settings-note"><b>Security notice:</b> Provider API keys, passwords and private credentials are never displayed or edited here. Keep secrets in backend environment variables. Financial, approval and delivery changes should use their dedicated audited controls.</div></div>';
    }catch(e){root.innerHTML='<div class="ml-empty"><b>Settings unavailable</b><span>'+adminSafe(e.error||e.message||'Your account may require super-admin permission.')+'</span><button type="button" class="ml-btn ml-btn-primary" style="margin-top:12px" onclick="window.__ML_ADMIN_SETTINGS()">Retry</button></div>';}
  }
  window.__ML_ADMIN_AUDIT=adminAuditView;
  window.__ML_ADMIN_SETTINGS=adminSettingsView;

  async function adminPromotionsView(){
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><h3>Promotion requests</h3><p>Loading vendor requests…</p></div>';
    try{
      var r=await ML_API.promotions.adminList({page:1,limit:50}),d=r.data,rows=Array.isArray(d)?d:(d&&(d.items||d.requests))||[];
      root.innerHTML='<div class="ml-premium-home"><div class="ml-section-head"><h3>Promotion requests</h3><button onclick="window.__ML_ADMIN_PROMOTIONS()">Refresh</button></div>'+
      (rows.length?'<div class="ml-profile-card">'+rows.map(function(x){return '<div class="ml-profile-row"><div class="ico">🎫</div><div class="copy"><b>'+adminSafe(x.title||x.business_name||x.vendor_name||'Promotion request')+'</b><span>'+adminSafe(x.status||'pending')+' · '+adminSafe(x.vendor_name||x.business_name||'Vendor')+'</span><small>'+adminSafe(x.placement||'featured_banner')+' · '+adminSafe(x.payment_status||'unpaid')+' · '+adminSafe(x.created_at?new Date(x.created_at).toLocaleString():'')+'</small><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">'+(x.payment_status!=='paid'&&x.status!=='rejected'&&x.status!=='cancelled'?'<button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_PROMO_PAID(\''+adminSafe(x.id)+'\')">Record GMD payment</button>':'')+(x.status==='pending'?'<button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_PROMO_REVIEW(\''+adminSafe(x.id)+'\',\'reviewing\')">Mark reviewing</button>':'')+(x.status==='pending'||x.status==='reviewing'?'<button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_PROMO_REVIEW(\''+adminSafe(x.id)+'\',\'approved\')">Approve</button>':'')+(x.status==='approved'&&x.payment_status==='paid'&&x.banner_url?'<button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_PROMO_REVIEW(\''+adminSafe(x.id)+'\',\'published\')">Publish</button>':'')+(x.status!=='published'&&x.status!=='rejected'&&x.status!=='cancelled'?'<button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_PROMO_REVIEW(\''+adminSafe(x.id)+'\',\'rejected\')">Reject</button>':'')+'</div></div></div>';}).join('')+'</div>':'<div class="ml-empty"><b>No promotion requests</b><span>The live API returned no promotion requests for review.</span></div>')+'</div>';
    }catch(e){root.innerHTML='<div class="ml-empty"><b>Promotion requests unavailable</b><span>'+adminSafe(e.error||e.message||'Could not load promotion requests.')+'</span></div>';}
  }
  window.__ML_ADMIN_PROMOTIONS=adminPromotionsView;
  window.__ML_ADMIN_PROMO_PAID=async function(id){
    var reference=window.prompt('Enter the Modem Pay transaction reference or company-statement reference confirming this promotion payment:','');
    if(reference===null)return;
    reference=String(reference||'').trim();
    if(!reference){if(typeof window.toast==='function')window.toast('A payment reference is required before marking this request paid.','error');return;}
    try{
      await ML_API.promotions.adminReview(id,{paymentStatus:'paid',paymentReference:reference,adminNotes:'Admin checked the reference against the company account statement.'});
      if(typeof window.toast==='function')window.toast('Payment reference recorded. Promotion can now be approved and published.','success');
      await adminPromotionsView();
    }catch(e){if(typeof window.toast==='function')window.toast(e.error||e.message||'Could not record promotion payment.','error');}
  };
  window.__ML_ADMIN_PROMO_REVIEW=async function(id,status){
    var note=window.prompt('Optional admin note for this promotion:','');
    if(note===null)return;
    try{
      await ML_API.promotions.adminReview(id,{status:status,adminNotes:note});
      if(typeof window.toast==='function')window.toast('Promotion request updated.','success');
      await adminPromotionsView();
    }catch(e){if(typeof window.toast==='function')window.toast(e.error||e.message||'Could not update promotion request.','error');}
  };


  async function adminRequest(path,method,body){
    var token=window.ML_API&&typeof ML_API.getAccessToken==='function'?ML_API.getAccessToken():null;
    if(!token)throw new Error('Your Admin session has expired. Sign in again.');
    var base=String(window.ML_API_URL||'https://marketlink-gambia.onrender.com/api/v1').replace(/\/+$/,'');
    if(!/\/api\/v1$/.test(base))base+='/api/v1';
    var response=await fetch(base+path,{method:method||'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
    var data={};try{data=await response.json();}catch(_){}
    if(!response.ok||data.success===false)throw new Error(data.error||data.message||('Request failed ('+response.status+').'));
    return data.data;
  }
  var adminReviewFilter='published';
  async function adminReviewsView(status){
    var root=document.getElementById('adash-body');if(!root)return;
    adminReviewFilter=String(status||adminReviewFilter||'published');
    root.innerHTML='<div class="ml-premium-home"><div class="ml-eyebrow">CUSTOMER EXPERIENCE</div><h3>Reviews & ratings</h3><p>Loading published customer feedback and moderation queue…</p></div>';
    try{
      var allRows=await adminRequest('/reviews/admin?page=1&limit=100','GET');
      allRows=Array.isArray(allRows)?allRows:[];
      var rows=adminReviewFilter==='all'?allRows:allRows.filter(function(row){return row.status===adminReviewFilter;});
      var filters=[['published','Published'],['flagged','Flagged'],['removed','Removed'],['all','All']];
      var filterHtml=filters.map(function(item){return '<button type="button" class="ml-btn '+(adminReviewFilter===item[0]?'ml-btn-primary':'ml-btn-secondary')+'" data-status="'+item[0]+'" onclick="window.__ML_ADMIN_REVIEWS(this.dataset.status)">'+item[1]+'</button>';}).join('');
      var counts={published:0,flagged:0,removed:0};allRows.forEach(function(row){if(counts[row.status]!=null)counts[row.status]++;});
      var cards=rows.map(function(row){
        var type=row.product_id?'Product':row.vendor_id?'Vendor':'Rider';
        var targetId=row.product_id||row.vendor_id||row.rider_id;
        var id=String(row.id||'').replace(/[^a-f0-9-]/gi,'');
        var status=String(row.status||'published');
        var actions=status==='published'
          ?'<button type="button" class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_REVIEW_STATUS(\''+id+'\',\'flagged\')">Flag review</button><button type="button" class="ml-btn ml-btn-danger" onclick="window.__ML_ADMIN_REVIEW_STATUS(\''+id+'\',\'removed\')">Remove</button>'
          :status==='flagged'
          ?'<button type="button" class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_REVIEW_STATUS(\''+id+'\',\'published\')">Publish</button><button type="button" class="ml-btn ml-btn-danger" onclick="window.__ML_ADMIN_REVIEW_STATUS(\''+id+'\',\'removed\')">Remove</button>'
          :'<button type="button" class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_REVIEW_STATUS(\''+id+'\',\'published\')">Restore & publish</button>';
        return '<article class="ml-profile-card ml-admin-review-card"><div class="ml-admin-review-top"><div><b>'+adminSafe(type)+' review</b><small>'+adminSafe(row.target_name||targetId||'Target unavailable')+'</small></div><span class="ml-status-pill">'+adminSafe(status)+'</span></div>'+
          '<div class="ml-admin-review-rating">★ '+Number(row.rating||0)+'/5 <span>· '+adminSafe(row.customer_name||'MarketLink customer')+'</span></div>'+
          '<p class="ml-admin-review-comment">'+adminSafe(row.comment||'Rating submitted without a comment.')+'</p>'+
          '<div class="ml-admin-review-meta">Order '+adminSafe(row.order_id||'—')+' · '+adminSafe(adminFormatDate(row.created_at))+'</div>'+
          '<div class="ml-admin-review-actions">'+actions+'</div></article>';
      }).join('');
      root.innerHTML='<div class="ml-premium-home"><div class="ml-section-head"><div><div class="ml-eyebrow">CUSTOMER EXPERIENCE</div><h3>Reviews & ratings</h3><p style="margin:5px 0;color:var(--mu)">Moderate published feedback. Product, vendor and rider averages update from published reviews only.</p></div><button type="button" class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_REVIEWS()">↻ Refresh</button></div>'+
        '<div class="ml-stat-grid"><div class="ml-stat"><div class="ml-stat-label">Published</div><div class="ml-stat-value">'+counts.published+'</div></div><div class="ml-stat"><div class="ml-stat-label">Flagged</div><div class="ml-stat-value">'+counts.flagged+'</div></div><div class="ml-stat"><div class="ml-stat-label">Removed</div><div class="ml-stat-value">'+counts.removed+'</div></div></div>'+
        '<div class="ml-admin-review-filters">'+filterHtml+'</div>'+
        (cards||'<div class="ml-empty"><b>No reviews in this view</b><span>Customer reviews will appear here after a completed order is rated.</span></div>')+'</div>';
    }catch(error){
      root.innerHTML='<div class="ml-empty"><b>Reviews & ratings unavailable</b><span>'+adminSafe(error.error||error.message||'Could not load reviews.')+'</span><button type="button" class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_REVIEWS()">Retry</button></div>';
    }
  }
  async function adminModerateReview(id,status){
    if(status==='removed'&&!window.confirm('Remove this customer review from public display? The rating average will be recalculated.'))return;
    try{
      await adminRequest('/reviews/admin/'+encodeURIComponent(id)+'/status','PATCH',{status:status});
      if(window.toast)window.toast('Review status updated.','success');
      await adminReviewsView(adminReviewFilter);
    }catch(error){if(window.toast)window.toast(error.error||error.message||'Could not update review status.','error');}
  }
  window.__ML_ADMIN_REVIEWS=adminReviewsView;
  window.__ML_ADMIN_REVIEW_STATUS=adminModerateReview;

  function adminFormatDate(value){return value?new Date(value).toLocaleString():'—';}
  var adminChatSelectedId=null;
  async function adminChatView(){
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><h3>Customer chat inbox</h3><p>Loading customer and vendor conversations…</p></div>';
    try{
      var term=String((document.getElementById('ml-admin-chat-search')||{}).value||'').trim();
      var params=new URLSearchParams({page:'1',limit:'50'});if(term)params.set('search',term);
      var data=await adminRequest('/admin/conversations?'+params.toString(),'GET'),rows=Array.isArray(data.items)?data.items:[];
      root.innerHTML='<div class="ml-premium-home"><div class="ml-section-head"><div><h3>Customer chat inbox</h3><p style="margin:5px 0;color:var(--mu)">Protected conversations between MarketLink customers and vendors</p></div><button onclick="window.__ML_ADMIN_CHAT()">Refresh</button></div>'+
        '<div class="ml-profile-card" style="padding:14px;margin:12px 0"><label class="ml-admin-label" for="ml-admin-chat-search">Search participant, phone, vendor or order</label><div style="display:flex;gap:8px;flex-wrap:wrap"><input id="ml-admin-chat-search" class="inp" maxlength="120" value="'+adminSafe(term)+'" placeholder="Search conversations" style="flex:1;min-width:180px"><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_CHAT()">Search</button></div></div>'+
        '<div class="ml-stat-grid"><div class="ml-stat"><div class="ml-stat-label">Conversations</div><div class="ml-stat-value">'+Number(data.total||0)+'</div></div><div class="ml-stat"><div class="ml-stat-label">Unread messages</div><div class="ml-stat-value">'+rows.reduce(function(sum,x){return sum+Number(x.unread_messages||0);},0)+'</div></div></div>'+
        (rows.length?'<div class="ml-profile-card">'+rows.map(function(x){var title=[x.participant_a_name,x.participant_b_name].filter(Boolean).join(' ↔ ');return '<button type="button" class="ml-profile-row" style="width:100%;text-align:left;border:0;background:transparent;cursor:pointer" onclick="window.__ML_ADMIN_CHAT_OPEN(\''+adminSafe(x.id)+'\')"><div class="ico">💬</div><div class="copy"><b>'+adminSafe(title||'MarketLink conversation')+'</b><span>'+adminSafe(x.vendor_name||'Customer / vendor chat')+(x.order_number?' · Order '+adminSafe(x.order_number):'')+'</span><small>'+adminSafe(x.last_message||'No messages yet')+' · '+adminFormatDate(x.last_message_at||x.created_at)+'</small></div>'+(Number(x.unread_messages||0)?'<strong style="color:#D9A441">'+Number(x.unread_messages)+' new</strong>':'<span>›</span>')+'</button>';}).join('')+'</div>':'<div class="ml-empty"><b>No conversations yet</b><span>Customer and vendor chats will appear here when a conversation is started.</span></div>')+'</div>';
      var input=document.getElementById('ml-admin-chat-search');if(input)input.addEventListener('keydown',function(e){if(e.key==='Enter')window.__ML_ADMIN_CHAT();});
    }catch(e){root.innerHTML='<div class="ml-empty"><b>Chat inbox unavailable</b><span>'+adminSafe(e.message)+'</span><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_CHAT()">Retry</button></div>';}
  }
  async function adminChatOpen(id){
    adminChatSelectedId=String(id||'');var root=document.getElementById('adash-body');if(!root||!adminChatSelectedId)return;
    root.innerHTML='<div class="ml-premium-home"><p>Loading conversation…</p></div>';
    try{
      var data=await adminRequest('/admin/conversations/'+encodeURIComponent(adminChatSelectedId)+'/messages?limit=100','GET');
      var c=data.conversation||{},messages=Array.isArray(data.messages)?data.messages:[];
      var people=[c.participant_a_name,c.participant_b_name].filter(Boolean).join(' ↔ ');
      root.innerHTML='<div class="ml-premium-home"><div class="ml-section-head"><div><h3>Conversation</h3><p style="margin:5px 0;color:var(--mu)">'+adminSafe(people||'MarketLink chat')+' · '+adminSafe(c.vendor_name||'Marketplace')+(c.order_number?' · Order '+adminSafe(c.order_number):'')+'</p></div><button onclick="window.__ML_ADMIN_CHAT()">← Inbox</button></div>'+
        '<div class="ml-profile-card" style="padding:12px;max-height:55vh;overflow:auto">'+(messages.length?messages.map(function(m){var own=m.sender_type==='admin';return '<div style="display:flex;justify-content:'+(own?'flex-end':'flex-start')+';margin:8px 0"><div style="max-width:88%;padding:10px 12px;border-radius:13px;background:'+(own?'rgba(217,164,65,.18)':'rgba(148,163,184,.12)')+';border:1px solid '+(own?'rgba(217,164,65,.35)':'var(--bd,rgba(148,163,184,.2))')+'"><b style="display:block;font-size:11px;margin-bottom:4px">'+adminSafe(own?'MarketLink Admin':m.sender_name||'Participant')+'</b><div style="font-size:13px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere">'+adminSafe(m.body||'')+'</div><small style="display:block;margin-top:5px;color:var(--mu)">'+adminFormatDate(m.created_at)+(own?' · Sent':'')+'</small></div></div>';}).join(''):'<div class="ml-empty">No messages in this conversation yet.</div>')+'</div>'+
        '<div class="ml-profile-card" style="padding:14px;margin-top:12px"><label class="ml-admin-label" for="ml-admin-chat-reply">Reply to both conversation participants</label><textarea id="ml-admin-chat-reply" class="inp" rows="3" maxlength="4000" placeholder="Write a clear, helpful reply…"></textarea><button class="ml-btn ml-btn-primary" style="margin-top:8px" onclick="window.__ML_ADMIN_CHAT_SEND(\''+adminSafe(c.id)+'\')">Send Admin reply</button><p style="font-size:11px;color:var(--mu);margin:8px 0 0">Your reply is sent under your Admin account and both participants receive an in-app notification. The action is recorded in the Admin audit log.</p></div></div>';
      var box=root.querySelector('.ml-profile-card[style*="max-height"]');if(box)box.scrollTop=box.scrollHeight;
    }catch(e){root.innerHTML='<div class="ml-empty"><b>Conversation unavailable</b><span>'+adminSafe(e.message)+'</span><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_CHAT()">Back to inbox</button></div>';}
  }
  async function adminChatSend(id){
    var field=document.getElementById('ml-admin-chat-reply'),body=String(field&&field.value||'').trim();
    if(!body){if(window.toast)window.toast('Write a reply before sending.','error');return;}
    try{var result=await adminRequest('/admin/conversations/'+encodeURIComponent(id)+'/messages','POST',{body:body});var delivery=result&&result.pushDelivery;if(window.toast)window.toast(delivery&&delivery.sent?'Reply saved. Push notification accepted by Firebase.':'Reply saved in the conversation. Phone push not confirmed'+(delivery&&delivery.reasons&&delivery.reasons.length?' ('+delivery.reasons.join(', ')+')':delivery&&delivery.reason?' ('+delivery.reason+')':'. Check device registration and notification settings.'),delivery&&delivery.sent?'success':'warning');await adminChatOpen(id);}
    catch(e){if(window.toast)window.toast(e.message,'error');}
  }
  window.__ML_ADMIN_CHAT=adminChatView;
  window.__ML_ADMIN_CHAT_OPEN=adminChatOpen;
  window.__ML_ADMIN_CHAT_SEND=adminChatSend;
  async function adminStartChat(userId){
    try{
      var result=await adminRequest('/admin/conversations','POST',{participantUserId:userId});
      var conversation=result&&result.conversation;
      if(!conversation||!conversation.id)throw new Error('MarketLink did not return a conversation reference.');
      await adminNavigate('chat');
      await adminChatOpen(conversation.id);
      if(window.toast)window.toast('Direct chat opened. You can now send a message.','success');
    }catch(e){if(window.toast)window.toast(e.message||'Could not start a direct chat.','error');}
  }
  window.__ML_ADMIN_START_CHAT=adminStartChat;

  async function adminCrmView(){
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><h3>Customer, vendor, rider and Affiliate Marketer relationship management</h3><p>Loading the protected customer, vendor and rider directory…</p></div>';
    try{
      var term=String((document.getElementById('ml-admin-crm-search')||{}).value||'').trim();
      var role=String((document.getElementById('ml-admin-crm-role')||{}).value||'').trim();
      var status=String((document.getElementById('ml-admin-crm-status')||{}).value||'').trim();
      var params=new URLSearchParams({page:'1',limit:'50'});
      if(term)params.set('search',term);
      if(role)params.set('role',role);
      if(status)params.set('status',status);
      var data=await adminRequest('/admin/users?'+params.toString(),'GET');
      var rows=Array.isArray(data.items)?data.items:[];
      root.innerHTML='<div class="ml-premium-home"><div class="ml-section-head"><div><h3>CRM directory</h3><p style="margin:5px 0;color:var(--mu)">Protected customer, vendor, rider and Affiliate Marketer records</p></div><button onclick="window.__ML_ADMIN_CRM()">Refresh</button></div>'+
        '<div class="ml-profile-card" style="padding:14px;margin:12px 0"><label class="ml-admin-label" for="ml-admin-crm-search">Search name, phone or email</label><div style="display:flex;gap:8px;flex-wrap:wrap"><input id="ml-admin-crm-search" class="inp" maxlength="200" value="'+adminSafe(term)+'" placeholder="Search MarketLink users" style="flex:1;min-width:180px"><select id="ml-admin-crm-role" class="inp" style="flex:0 1 150px"><option value="">All roles</option><option value="customer"'+(role==='customer'?' selected':'')+'>Customers</option><option value="vendor"'+(role==='vendor'?' selected':'')+'>Vendors</option><option value="rider"'+(role==='rider'?' selected':'')+'>Riders</option><option value="affiliate_marketer"'+(role==='affiliate_marketer'?' selected':'')+'>Affiliate Marketers</option><option value="admin"'+(role==='admin'?' selected':'')+'>Admins</option><option value="super_admin"'+(role==='super_admin'?' selected':'')+'>Super admins</option></select><select id="ml-admin-crm-status" class="inp" style="flex:0 1 130px"><option value="">All statuses</option><option value="active"'+(status==='active'?' selected':'')+'>Active</option><option value="suspended"'+(status==='suspended'?' selected':'')+'>Suspended</option></select><button type="button" class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_CRM()">Search</button></div></div>'+
        '<div class="ml-section-head"><h3>People and accounts</h3><span>'+adminSafe(data.total||rows.length)+' records</span></div>'+
        (rows.length?'<div class="ml-profile-card">'+rows.map(function(x){var photo=x.profile_photo_url?'<img class="ml-crm-avatar" src="'+adminSafe(String(x.profile_photo_url)+(String(x.profile_photo_url).indexOf('?')>=0?'&':'?')+'mlcrmphoto='+encodeURIComponent(String(x.updated_at||x.created_at||Date.now())))+'" alt="" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'grid\'"><span class="ml-crm-avatar-fallback" style="display:none">♙</span>':'<span class="ml-crm-avatar-fallback">♙</span>';return '<button type="button" class="ml-profile-row ml-crm-user-row" style="width:100%;text-align:left;border:0;background:transparent;cursor:pointer" onclick="window.__ML_ADMIN_CRM_PROFILE(\''+adminSafe(x.id)+'\')">'+photo+'<div class="copy"><b>'+adminSafe(x.full_name||'MarketLink user')+'</b><span>'+adminSafe(x.phone||'No phone')+' · '+adminSafe(x.email||'No email')+'</span><small>'+adminSafe((x.roles||[]).join(', ')||'No role')+' · '+adminSafe(x.status||'unknown')+' · Joined '+adminFormatDate(x.created_at)+'</small></div><span aria-hidden="true">›</span></button>';}).join('')+'</div>':'<div class="ml-empty"><b>No matching accounts</b><span>Try another name, phone number, email, role or status.</span></div>')+'</div>';
      var roleSelect=document.getElementById('ml-admin-crm-role'),statusSelect=document.getElementById('ml-admin-crm-status');
      if(roleSelect)roleSelect.value=role;
      if(statusSelect)statusSelect.value=status;
      var searchInput=document.getElementById('ml-admin-crm-search');
      if(searchInput)searchInput.addEventListener('keydown',function(event){if(event.key==='Enter')window.__ML_ADMIN_CRM();});
    }catch(e){root.innerHTML='<div class="ml-empty"><b>CRM directory unavailable</b><span>'+adminSafe(e.message)+'</span><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_CRM()">Retry</button></div>';}
  }
  async function adminAccessManagement(){
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><h3>Staff & access management</h3><p>Loading MarketLink accounts…</p></div>';
    try{
      var term=String((document.getElementById('ml-admin-access-search')||{}).value||'').trim();
      var params=new URLSearchParams({page:'1',limit:'100',status:'active'});
      if(term)params.set('search',term);
      var data=await adminRequest('/admin/users?'+params.toString(),'GET');
      var rows=Array.isArray(data.items)?data.items:[];
      var canGrant=data.canManageAdminRoles===true;
      root.innerHTML='<div class="ml-premium-home"><div class="ml-section-head"><div><h3>Staff & access management</h3><p style="margin:5px 0;color:var(--mu)">Find an existing MarketLink account and grant administrator access</p></div><button type="button" onclick="window.__ML_ADMIN_ACCESS()">Refresh</button></div>'+
        '<div class="ml-profile-card" style="padding:14px;margin:12px 0"><label class="ml-admin-label" for="ml-admin-access-search">Search active users by name, phone or email</label><div style="display:flex;gap:8px;flex-wrap:wrap"><input id="ml-admin-access-search" class="inp" maxlength="120" value="'+adminSafe(term)+'" placeholder="Search MarketLink users" style="flex:1;min-width:180px"><button type="button" class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_ACCESS()">Search accounts</button></div>'+
        (canGrant?'<p style="font-size:11px;color:var(--mu);margin:10px 0 0">Administrator grants are recorded in the audit trail. This action grants the Admin role only; it never grants super administrator access.</p>':'<p style="font-size:11px;color:var(--mu);margin:10px 0 0">Read-only view. Only a super administrator can grant administrator access.</p>')+'</div>'+
        '<div class="ml-section-head"><h3>Active MarketLink accounts</h3><span>'+adminSafe(data.total||rows.length)+' accounts</span></div>'+
        (rows.length?'<div class="ml-profile-card">'+rows.map(function(x){
          var roles=Array.isArray(x.roles)?x.roles:[];
          var hasAdmin=roles.indexOf('admin')>=0||roles.indexOf('super_admin')>=0;
          var action=hasAdmin?'<span class="ml-access-assigned">Admin access already active</span>':(canGrant?'<button type="button" class="ml-btn ml-btn-primary" style="margin-top:8px" onclick="window.__ML_ADMIN_GRANT_ROLE(\''+adminSafe(x.id)+'\')">Grant Admin role</button>':'<span style="font-size:11px;color:var(--mu)">No admin access</span>');
          return '<div class="ml-profile-row" style="align-items:center;gap:12px"><div class="copy" style="min-width:0;flex:1"><b>'+adminSafe(x.full_name||'MarketLink user')+'</b><span>'+adminSafe(x.phone||'No phone')+' · '+adminSafe(x.email||'No email')+'</span><small>'+adminSafe(roles.join(', ')||'No role')+' · '+adminSafe(x.status||'active')+'</small>'+action+'</div></div>';
        }).join('')+'</div>':'<div class="ml-empty"><b>No active accounts found</b><span>Try a different name, phone number or email.</span></div>')+'</div>';
      var search=document.getElementById('ml-admin-access-search');
      if(search)search.addEventListener('keydown',function(event){if(event.key==='Enter')window.__ML_ADMIN_ACCESS();});
    }catch(e){
      root.innerHTML='<div class="ml-empty"><b>Access management unavailable</b><span>'+adminSafe(e.message)+'</span><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_ACCESS()">Retry</button></div>';
    }
  }
  async function adminGrantRole(id){
    if(!id)return;
    if(!window.confirm('Grant the Admin role to this account? The account will be able to sign in to the MarketLink Admin Portal using its existing phone number and PIN.'))return;
    try{
      var result=await adminRequest('/admin/users/'+encodeURIComponent(id)+'/roles','POST',{role:'admin'});
      if(window.toast)window.toast(result.alreadyAssigned?'This account already has administrator access.':'Administrator access granted. Ask the user to sign in again to refresh their role.','success');
      await adminAccessManagement();
    }catch(e){if(window.toast)window.toast(e.message||'Could not grant administrator access.','error');}
  }
  window.__ML_ADMIN_ACCESS=adminAccessManagement;
  window.__ML_ADMIN_GRANT_ROLE=adminGrantRole;

  async function adminSupportQueue(){
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><h3>Customer support desk</h3><p>Loading the live support queue…</p></div>';
    try{
      var status=String((document.getElementById('ml-admin-support-status')||{}).value||'').trim();
      var term=String((document.getElementById('ml-admin-support-search')||{}).value||'').trim();
      var params=new URLSearchParams({page:'1',limit:'50'});
      if(status)params.set('status',status);
      if(term)params.set('search',term);
      var data=await adminRequest('/admin/support-tickets?'+params.toString(),'GET'),rows=Array.isArray(data.items)?data.items:[];
      root.innerHTML='<div class="ml-premium-home"><div class="ml-section-head"><div><h3>Support desk</h3><p style="margin:5px 0;color:var(--mu)">Review and respond to customer, vendor and rider requests</p></div><button onclick="window.__ML_ADMIN_SUPPORT()">Refresh</button></div>'+
        '<div class="ml-profile-card" style="padding:14px;margin:12px 0"><div style="display:flex;gap:8px;flex-wrap:wrap"><select id="ml-admin-support-status" class="inp" style="flex:0 1 160px"><option value="">All statuses</option><option value="open">Open</option><option value="pending">Pending</option><option value="escalated">Escalated</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select><input id="ml-admin-support-search" class="inp" maxlength="200" value="'+adminSafe(term)+'" placeholder="Search ticket, subject, name or phone" style="flex:1;min-width:180px"><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_SUPPORT()">Filter</button></div></div>'+
        '<div class="ml-stat-grid"><div class="ml-stat"><div class="ml-stat-label">Open</div><div class="ml-stat-value">'+rows.filter(function(x){return x.status==='open';}).length+'</div></div><div class="ml-stat"><div class="ml-stat-label">Escalated</div><div class="ml-stat-value">'+rows.filter(function(x){return x.status==='escalated';}).length+'</div></div><div class="ml-stat"><div class="ml-stat-label">Total matches</div><div class="ml-stat-value">'+adminSafe(data.total||0)+'</div></div></div>'+
        (rows.length?'<div class="ml-profile-card">'+rows.map(function(x){return '<button type="button" class="ml-profile-row" style="width:100%;text-align:left;border:0;background:transparent;cursor:pointer" onclick="window.__ML_ADMIN_TICKET(\''+adminSafe(x.id)+'\')"><div class="ico">🎧</div><div class="copy"><b>'+adminSafe(x.ticket_number||'Support ticket')+' · '+adminSafe(x.subject||'No subject')+'</b><span>'+adminSafe(x.requester_name||'MarketLink user')+' · '+adminSafe(x.requester_phone||'No phone')+'</span><small>'+adminSafe(x.category||'general')+' · '+adminSafe(x.priority||'normal')+' priority · '+adminSafe(x.status||'open')+' · '+adminFormatDate(x.created_at)+'</small></div><span>›</span></button>';}).join('')+'</div>':'<div class="ml-empty"><b>No support tickets found</b><span>There are no tickets matching these filters.</span></div>')+'</div>';
      var statusSelect=document.getElementById('ml-admin-support-status');if(statusSelect)statusSelect.value=status;
      var searchInput=document.getElementById('ml-admin-support-search');if(searchInput)searchInput.addEventListener('keydown',function(event){if(event.key==='Enter')window.__ML_ADMIN_SUPPORT();});
    }catch(e){root.innerHTML='<div class="ml-empty"><b>Support queue unavailable</b><span>'+adminSafe(e.message)+'</span><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_SUPPORT()">Retry</button></div>';}
  }
  async function adminTicketDetail(id){
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><p>Loading support conversation…</p></div>';
    try{
      var data=await adminRequest('/admin/support-tickets/'+encodeURIComponent(id),'GET'),t=data.ticket||{},replies=Array.isArray(data.replies)?data.replies:[];
      root.innerHTML='<div class="ml-premium-home"><div class="ml-section-head"><h3>Support conversation</h3><button onclick="window.__ML_ADMIN_SUPPORT()">← Support queue</button></div><div class="ml-profile-card" style="padding:16px"><h3 style="margin:0 0 8px">'+adminSafe(t.ticket_number||'Support ticket')+' · '+adminSafe(t.subject||'No subject')+'</h3><p style="color:var(--mu);font-size:12px">'+adminSafe(t.requester_name||'MarketLink user')+' · '+adminSafe(t.requester_phone||'')+' · '+adminSafe(t.requester_email||'')+'</p><p style="font-size:12px;line-height:1.7;white-space:pre-wrap">'+adminSafe(t.description||'')+'</p><div style="display:flex;gap:8px;flex-wrap:wrap"><label class="ml-admin-label">Status<select id="ml-admin-ticket-status" class="inp"><option value="open">Open</option><option value="pending">Pending</option><option value="escalated">Escalated</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select></label><label class="ml-admin-label">Priority<select id="ml-admin-ticket-priority" class="inp"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label></div><button class="ml-btn ml-btn-secondary" style="margin-top:10px" onclick="window.__ML_ADMIN_TICKET_SAVE(\''+adminSafe(t.id)+'\')">Save ticket status</button></div><div class="ml-section-head"><h3>Conversation</h3></div><div class="ml-profile-card">'+(replies.length?replies.map(function(r){return '<div class="ml-profile-row"><div class="copy"><b>'+adminSafe(r.sender_name||'Participant')+'</b><span style="white-space:pre-wrap">'+adminSafe(r.body)+'</span><small>'+adminFormatDate(r.created_at)+'</small></div></div>';}).join(''):'<div class="ml-empty">No replies yet.</div>')+'</div><div class="ml-profile-card" style="padding:14px"><label class="ml-admin-label" for="ml-admin-ticket-reply">Reply to requester</label><textarea id="ml-admin-ticket-reply" class="inp" rows="4" maxlength="4000" placeholder="Write a helpful response…"></textarea><button class="ml-btn ml-btn-primary" style="margin-top:9px" onclick="window.__ML_ADMIN_TICKET_REPLY(\''+adminSafe(t.id)+'\')">Send reply</button></div></div>';
      var st=document.getElementById('ml-admin-ticket-status'),pr=document.getElementById('ml-admin-ticket-priority');if(st)st.value=t.status||'open';if(pr)pr.value=t.priority||'medium';
    }catch(e){root.innerHTML='<div class="ml-empty"><b>Support ticket unavailable</b><span>'+adminSafe(e.message)+'</span></div>';}
  }
  async function adminTicketSave(id){
    var status=document.getElementById('ml-admin-ticket-status'),priority=document.getElementById('ml-admin-ticket-priority');
    try{await adminRequest('/admin/support-tickets/'+encodeURIComponent(id),'PATCH',{status:status&&status.value,priority:priority&&priority.value});if(window.toast)window.toast('Support ticket updated.','success');await adminTicketDetail(id);}
    catch(e){if(window.toast)window.toast(e.message,'error');}
  }
  async function adminTicketReply(id){
    var field=document.getElementById('ml-admin-ticket-reply'),body=String(field&&field.value||'').trim();
    if(!body){if(window.toast)window.toast('Write a reply before sending.','error');return;}
    try{var result=await adminRequest('/admin/support-tickets/'+encodeURIComponent(id)+'/replies','POST',{body:body});var delivery=result&&result.pushDelivery;if(window.toast)window.toast(delivery&&delivery.sent?'Reply saved. Push notification accepted by Firebase.':'Reply saved in the support conversation. Phone push not confirmed'+(delivery&&delivery.reason?' ('+delivery.reason+')':'. Check device registration and notification settings.'),delivery&&delivery.sent?'success':'warning');await adminTicketDetail(id);}
    catch(e){if(window.toast)window.toast(e.message,'error');}
  }
  function adminCrmFieldLabel(key){
    return String(key||'').replace(/_/g,' ').replace(/\b\w/g,function(ch){return ch.toUpperCase();});
  }
  function adminCrmValue(value){
    if(value===null||value===undefined||value==='')return 'Not provided';
    if(typeof value==='boolean')return value?'Yes':'No';
    if(Array.isArray(value))return value.join(', ')||'Not provided';
    if(typeof value==='object')return JSON.stringify(value);
    return String(value);
  }
  function adminCrmSection(title,record,exclude){
    if(!record)return '';
    var skip=new Set(['user_id','id','created_at','updated_at','password_hash','pin_hash','national_id','id_document_url','license_document_url','vehicle_photo_url','kyc_reviewed_by']);
    (exclude||[]).forEach(function(k){skip.add(k);});
    var fields=Object.keys(record).filter(function(k){return !skip.has(k)&&record[k]!==null&&record[k]!==''&&(typeof record[k]!=='object'||Array.isArray(record[k]));});
    if(!fields.length)return '';
    return '<section class="ml-crm-detail-section"><h4>'+adminSafe(title)+'</h4><div class="ml-crm-detail-grid">'+fields.map(function(k){return '<div class="ml-crm-detail-field"><small>'+adminSafe(adminCrmFieldLabel(k))+'</small><b>'+adminSafe(adminCrmValue(record[k]))+'</b></div>';}).join('')+'</div></section>';
  }
  function adminCrmMedia(title,url,alt,fit){
    if(!url)return '';
    return '<div class="ml-crm-media-card"><div class="ml-crm-media-title">'+adminSafe(title)+'</div><img src="'+adminSafe(url)+'" alt="'+adminSafe(alt||title)+'" loading="lazy" style="object-fit:'+(fit==='contain'?'contain':'cover')+'" onerror="this.onerror=null;this.parentNode.classList.add(\'is-unavailable\');this.remove();"><small>'+adminSafe(title)+' · uploaded profile media</small></div>';
  }
  function adminCrmDetails(data){
    var sections='';
    var media=(data.vendor?adminCrmMedia('Vendor logo',data.vendor.logo_url,'Vendor store logo','contain')+adminCrmMedia('Vendor banner',data.vendor.banner_url,'Vendor storefront banner','cover'):'')+
      (data.rider?adminCrmMedia('Rider profile photo',data.rider.profile_photo_url,'Rider profile photo','cover')+adminCrmMedia('Rider vehicle photo',data.rider.vehicle_photo_url,'Rider vehicle photo','cover'):'');
    if(media)sections+='<section class="ml-crm-media-section"><h4>Role profile images</h4><div class="ml-crm-media-grid">'+media+'</div></section>';
    sections+=adminCrmSection('Account information',data.user,['profile_photo_url','roles','status','last_login_at']);
    sections+=adminCrmSection('Customer profile',data.customer,['profile_photo_url','referral_code','referred_by']);
    sections+=adminCrmSection('Vendor profile',data.vendor,['logo_url','banner_url','shop_photo_url','id_document_url']);
    sections+=adminCrmSection('Rider profile',data.rider,['profile_photo_url','id_document_url','license_document_url','vehicle_photo_url']);
    var affiliate=data.affiliateMarketer?Object.assign({},data.affiliateMarketer):null;
    if(affiliate&&affiliate.social_links&&typeof affiliate.social_links==='object')affiliate.social_links=Object.keys(affiliate.social_links).map(function(k){return k+': '+affiliate.social_links[k];}).join(' · ');
    sections+=adminCrmSection('Affiliate Marketer profile',affiliate,['status','legal_name','residential_address','marketing_channels','social_links','marketing_plan','submitted_at','reviewed_at','rejection_reason','affiliate_code','marketer_status']);
    return sections?'<div class="ml-crm-details">'+sections+'</div>':'<div class="ml-empty">No additional profile details have been provided yet.</div>';
  }

  async function adminCrmProfile(id){
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><p>Loading CRM profile…</p></div>';
    try{
      var d=await adminRequest('/admin/users/'+encodeURIComponent(id)+'/profile','GET'),u=d.user||{};
      // Prefer the canonical user-level CRM field, then the role-specific profile record.
      // This keeps the photo visible even if one joined CRM field is absent in older records.
      var crmPhotoUrl=u.profile_photo_url||(d.customer&&d.customer.profile_photo_url)||(d.rider&&d.rider.profile_photo_url)||(d.vendor&&d.vendor.logo_url)||null;
      var canStartChat=(u.roles||[]).some(function(role){return ['customer','vendor','rider','affiliate_marketer'].indexOf(role)>=0;});
      var startChatButton=canStartChat?'<button class="ml-btn ml-btn-primary" type="button" onclick="window.__ML_ADMIN_START_CHAT(\''+adminSafe(u.id)+'\')">'+((u.roles||[]).indexOf('customer')>=0?'Send direct customer message':'Start direct chat')+'</button>':'';
      var privilegedTarget=(u.roles||[]).some(function(role){return ['admin','super_admin'].indexOf(role)>=0;});
      var accountActionButton=!privilegedTarget?(String(u.status).toLowerCase()==='active'?'<button class="ml-btn ml-btn-danger" onclick="window.__ML_ADMIN_CRM_ACCOUNT_ACTION(\''+adminSafe(u.id)+'\',\'suspend\')">Suspend account</button>':'<button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_CRM_ACCOUNT_ACTION(\''+adminSafe(u.id)+'\',\'reinstate\')">Reinstate account</button>'):'';
      root.innerHTML='<div class="ml-premium-home"><div class="ml-section-head"><h3>CRM profile</h3><div style="display:flex;gap:8px;flex-wrap:wrap">'+startChatButton+accountActionButton+'<button onclick="window.__ML_ADMIN_CRM()">← Directory</button></div></div><div class="ml-profile-card"><div class="ml-profile-row ml-crm-profile-head">'+(crmPhotoUrl?'<img class="ml-crm-profile-photo" src="'+adminSafe(String(crmPhotoUrl)+(String(crmPhotoUrl).indexOf('?')>=0?'&':'?')+'mlcrmphoto='+encodeURIComponent(String(crmPhotoUrl)))+'" alt="'+adminSafe(u.full_name)+' profile photo" onerror="this.onerror=null;var p=document.createElement(\'div\');p.className=\'ml-crm-profile-placeholder\';p.textContent=\'♙\';this.replaceWith(p)">':'<div class="ml-crm-profile-placeholder">♙</div>')+'<div class="copy"><b>'+adminSafe(u.full_name)+'</b><span>'+adminSafe(u.phone)+' · '+adminSafe(u.email||'No email')+'</span><small>'+adminSafe((u.roles||[]).join(', '))+' · '+adminSafe(u.status)+'</small><small>Orders: '+adminSafe(u.orders_count)+' · Support tickets: '+adminSafe(u.support_tickets)+'</small></div></div></div>'+adminCrmDetails(d)+'<div class="ml-section-head"><h3>Internal CRM notes</h3></div><div class="ml-profile-card" style="padding:14px"><textarea id="ml-admin-crm-note" class="inp" rows="3" maxlength="4000" placeholder="Add a private note for authorised MarketLink staff…"></textarea><button class="ml-btn ml-btn-primary" style="margin-top:8px" onclick="window.__ML_ADMIN_CRM_NOTE(\''+adminSafe(u.id)+'\')">Save private note</button></div>'+
      ((d.notes||[]).length?'<div class="ml-profile-card">'+d.notes.map(function(n){return '<div class="ml-profile-row"><div class="copy"><b>'+adminSafe(n.author_name||'Admin')+'</b><span>'+adminSafe(n.note)+'</span><small>'+adminFormatDate(n.created_at)+'</small></div></div>';}).join('')+'</div>':'<div class="ml-empty">No internal notes recorded.</div>')+'</div>';
    }catch(e){root.innerHTML='<div class="ml-empty"><b>CRM profile unavailable</b><span>'+adminSafe(e.message)+'</span></div>';}
  }
  async function adminCrmAddNote(id){
    var field=document.getElementById('ml-admin-crm-note'),note=String(field&&field.value||'').trim();if(!note){if(window.toast)window.toast('Enter a note first.','error');return;}
    try{await adminRequest('/admin/users/'+encodeURIComponent(id)+'/notes','POST',{note:note});if(window.toast)window.toast('Private CRM note saved.','success');await adminCrmProfile(id);}
    catch(e){if(window.toast)window.toast(e.message,'error');}
  }
  window.__ML_ADMIN_SUPPORT=adminSupportQueue;
  window.__ML_ADMIN_TICKET=adminTicketDetail;
  window.__ML_ADMIN_TICKET_SAVE=adminTicketSave;
  window.__ML_ADMIN_TICKET_REPLY=adminTicketReply;
  window.__ML_ADMIN_CRM=adminCrmView;
  window.__ML_ADMIN_CRM_PROFILE=adminCrmProfile;
  async function adminCrmAccountAction(id,action){
    if(!id||['suspend','reinstate'].indexOf(action)<0)return;
    var reason='';
    if(action==='suspend'){
      reason=String(window.prompt('Enter the reason for suspending this MarketLink account:','')||'').trim();
      if(!reason){if(window.toast)window.toast('A reason is required before suspension.','warning');return;}
      if(!window.confirm('Suspend this account now? The user will lose access until an administrator reinstates it.'))return;
    }else if(!window.confirm('Reinstate this MarketLink account and restore normal sign-in access?'))return;
    try{
      await adminRequest('/admin/users/'+encodeURIComponent(id)+'/'+action,'POST',action==='suspend'?{reason:reason}:{});
      if(window.toast)window.toast(action==='suspend'?'Account suspended.':'Account reinstated.','success');
      await adminCrmProfile(id);
    }catch(error){if(window.toast)window.toast(error.message||'The account action could not be completed.','error');}
  }
  window.__ML_ADMIN_CRM_ACCOUNT_ACTION=adminCrmAccountAction;
  window.__ML_ADMIN_CRM_NOTE=adminCrmAddNote;


  var adminCampaignSelectedRecipients = {};
  async function adminCampaignView(){
    adminCampaignSelectedRecipients={};
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><h3>Communications centre</h3><p>Loading campaign history…</p></div>';
    try{
      var d=await adminRequest('/notifications/admin/campaigns?page=1&limit=50','GET'),rows=d.items||[];
      root.innerHTML='<div class="ml-premium-home"><div class="ml-section-head"><h3>Communications centre</h3><button onclick="window.__ML_ADMIN_CAMPAIGNS()">Refresh</button></div><div class="ml-profile-card" style="padding:14px;margin:12px 0"><h3 style="margin:0 0 12px">Create a campaign draft</h3><label class="ml-admin-label" for="ml-campaign-title">Message title</label><input id="ml-campaign-title" class="inp" maxlength="200" placeholder="e.g. MarketLink service update"><label class="ml-admin-label" for="ml-campaign-body" style="margin-top:10px">Message</label><textarea id="ml-campaign-body" class="inp" rows="3" maxlength="4000" placeholder="Write the message for recipients…"></textarea><label class="ml-admin-label" for="ml-campaign-audience" style="margin-top:10px">Audience</label><select id="ml-campaign-audience" class="inp" onchange="window.__ML_ADMIN_CAMPAIGN_AUDIENCE_CHANGE()"><option value="all">All active users</option><option value="customers">Customers</option><option value="vendors">Vendors</option><option value="riders">Riders</option><option value="admins">Administrators</option><option value="selected">Select individual people</option></select><div id="ml-campaign-recipient-picker" style="display:none;margin:12px 0;padding:12px;border:1px solid var(--bd);border-radius:12px"><label class="ml-admin-label" for="ml-campaign-recipient-search">Find a customer, vendor or rider</label><div style="display:flex;gap:8px"><input id="ml-campaign-recipient-search" class="inp" maxlength="100" placeholder="Search name, phone or email"><button type="button" class="ml-btn" onclick="window.__ML_ADMIN_CAMPAIGN_SEARCH()">Search</button></div><div id="ml-campaign-recipient-results" style="margin-top:10px"><small>Search the directory, then select recipients below.</small></div><div id="ml-campaign-recipient-count" style="margin-top:8px;font-size:12px;font-weight:700">0 selected (maximum 100)</div></div><div style="display:flex;gap:14px;flex-wrap:wrap;margin:12px 0"><label><input type="checkbox" id="ml-campaign-email"> Email</label><label><input type="checkbox" id="ml-campaign-sms"> SMS</label><label><input type="checkbox" id="ml-campaign-push"> Push</label><span style="font-size:11px;color:var(--mu)">🔔 In-app notifications are always included; email, SMS and push are optional provider channels.</span></div><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_CAMPAIGN_CREATE()">Save campaign draft</button></div><div class="ml-section-head"><h3>Campaign history</h3></div>'+
      (rows.length?'<div class="ml-profile-card">'+rows.map(function(x){return '<div class="ml-profile-row"><div class="ico">📣</div><div class="copy"><b>'+adminSafe(x.title)+'</b><span>'+adminSafe(x.audience)+' · '+adminSafe(x.status)+'</span><small>Recipients '+adminSafe(x.recipient_count)+' · Sent '+adminSafe(x.sent_count)+' · Failed/partial '+adminSafe(x.failed_count)+' · '+adminFormatDate(x.created_at)+'</small>'+(x.status==='draft'?'<button class="ml-btn ml-btn-primary" style="margin-top:8px" onclick="window.__ML_ADMIN_CAMPAIGN_SEND(&quot;'+adminSafe(x.id)+'&quot;)">Send campaign</button>':'')+'</div></div>';}).join('')+'</div>':'<div class="ml-empty"><b>No campaigns yet</b><span>Drafts and sent campaigns will appear here.</span></div>')+'</div>';
    }catch(e){root.innerHTML='<div class="ml-empty"><b>Communications centre unavailable</b><span>'+adminSafe(e.message)+'</span></div>';}
  }
  async function adminCampaignSearchRecipients(){
    var input=document.getElementById('ml-campaign-recipient-search'),target=document.getElementById('ml-campaign-recipient-results');
    if(!input||!target)return;
    var term=String(input.value||'').trim();
    if(term.length<2){target.innerHTML='<small>Enter at least two characters to search.</small>';return;}
    target.innerHTML='<small>Searching the secure directory…</small>';
    try{
      var result=await adminRequest('/admin/users?search='+encodeURIComponent(term)+'&status=active&page=1&limit=25','GET');
      var users=(result.items||[]).filter(function(person){return (person.roles||[]).some(function(role){return ['customer','vendor','rider'].includes(role);});});
      target.innerHTML=users.length?users.map(function(person){
        var id=String(person.id||''),checked=!!adminCampaignSelectedRecipients[id];
        return '<label style="display:flex;align-items:center;gap:9px;padding:9px 4px;border-bottom:1px solid var(--bd);font-size:12px"><input type="checkbox" '+(checked?'checked':'')+' onchange="window.__ML_ADMIN_CAMPAIGN_SELECT(\''+adminSafe(id)+'\',this.checked)"><span style="min-width:0"><b>'+adminSafe(person.full_name||'MarketLink user')+'</b><br><small>'+adminSafe(person.phone||'No phone')+' · '+adminSafe((person.roles||[]).join(', '))+'</small></span></label>';
      }).join(''):'<small>No matching active users found.</small>';
    }catch(error){target.innerHTML='<small>'+adminSafe(error.message||'Directory search failed.')+'</small>';}
  }
  function adminCampaignSelectRecipient(id,checked){
    if(checked){if(Object.keys(adminCampaignSelectedRecipients).length>=100){if(window.toast)window.toast('A campaign can target up to 100 individual recipients.','error');return;}adminCampaignSelectedRecipients[id]=true;}
    else delete adminCampaignSelectedRecipients[id];
    var count=document.getElementById('ml-campaign-recipient-count');
    if(count)count.textContent=Object.keys(adminCampaignSelectedRecipients).length+' selected (maximum 100)';
    var input=document.querySelector('#ml-campaign-recipient-results input[type="checkbox"][onchange*="'+id+'"]');
    if(input)input.checked=!!adminCampaignSelectedRecipients[id];
  }
  function adminCampaignAudienceChange(){
    var audience=document.getElementById('ml-campaign-audience'),picker=document.getElementById('ml-campaign-recipient-picker');
    if(picker)picker.style.display=audience&&audience.value==='selected'?'block':'none';
    if(!audience||audience.value!=='selected'){
      adminCampaignSelectedRecipients={};
      var count=document.getElementById('ml-campaign-recipient-count');if(count)count.textContent='0 selected (maximum 100)';
    }
  }
  window.__ML_ADMIN_CAMPAIGN_SEARCH=adminCampaignSearchRecipients;
  window.__ML_ADMIN_CAMPAIGN_SELECT=adminCampaignSelectRecipient;
  window.__ML_ADMIN_CAMPAIGN_AUDIENCE_CHANGE=adminCampaignAudienceChange;
  async function adminCampaignCreate(){
    var title=String(document.getElementById('ml-campaign-title').value||'').trim(),body=String(document.getElementById('ml-campaign-body').value||'').trim(),audience=document.getElementById('ml-campaign-audience').value;
    if(!title){if(window.toast)window.toast('Enter a campaign title.','error');return;}
    var channels={email:document.getElementById('ml-campaign-email').checked,sms:document.getElementById('ml-campaign-sms').checked,push:document.getElementById('ml-campaign-push').checked};
    var recipientIds=Object.keys(adminCampaignSelectedRecipients);
    if(audience==='selected'&&(!recipientIds.length||recipientIds.length>100)){if(window.toast)window.toast('Select between 1 and 100 people for this campaign.','error');return;}
    try{await adminRequest('/notifications/admin/campaigns','POST',{title:title,body:body,audience:audience,channels:channels,recipientIds:audience==='selected'?recipientIds:[]});if(window.toast)window.toast('Campaign draft saved.','success');await adminCampaignView();}
    catch(e){if(window.toast)window.toast(e.message,'error');}
  }
  async function adminCampaignSend(id){
    if(!window.confirm('Send this campaign to the selected audience now? This action will contact real users.'))return;
    try{var r=await adminRequest('/notifications/admin/campaigns/'+encodeURIComponent(id)+'/send','POST',{});var failed=Number(r.failed_count||0),sent=Number(r.sent_count||0),status=String(r.status||'').toLowerCase();if(window.toast)window.toast('Campaign '+(status==='failed'?'failed':status==='partial'?'partially delivered':'completed')+'. '+sent+' delivered; '+failed+' failed or partially delivered. Open campaign history for the recorded result.',status==='failed'?'error':failed?'warning':'success');await adminCampaignView();}
    catch(e){if(window.toast)window.toast(e.message,'error');}
  }
  window.__ML_ADMIN_CAMPAIGNS=adminCampaignView;
  window.__ML_ADMIN_CAMPAIGN_CREATE=adminCampaignCreate;
  window.__ML_ADMIN_CAMPAIGN_SEND=adminCampaignSend;

  // MarketLink AI Training & Experimentation Centre.
  // This manages the production retrieval knowledge base; it does not fine-tune model weights.
  var adminAiDraftData = null;
  async function adminAiTrainingView(){
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><h3>🧠 MarketLink AI Training Centre</h3><p>Loading approved knowledge and live assistant tools…</p></div>';
    try{
      var result=await adminRequest('/admin/knowledge?page=1&limit=50','GET');
      var rows=Array.isArray(result)?result:(Array.isArray(result.items)?result.items:[]);
      root.innerHTML='<div class="ml-premium-home">'+
        '<div class="ml-section-head"><div><div class="ml-eyebrow">ROYAL FINTECH · MARKETLINK AI</div><h3>🧠 AI Training & Experimentation</h3><p style="margin:5px 0;color:var(--mu)">Teach MarketLink local knowledge, test answers and review what is active.</p></div><button onclick="window.__ML_ADMIN_AI()">🔄 Refresh</button></div>'+
        '<div class="ml-wallet-note">Important: MarketLink Assistant currently uses a searchable knowledge base. Saving approved entries updates what the assistant can retrieve; it does not fine-tune an external model or change model weights.</div>'+
        '<div class="ml-stat-grid"><div class="ml-stat"><div class="ml-stat-label">Knowledge entries loaded</div><div class="ml-stat-value">'+rows.length+'</div></div><div class="ml-stat"><div class="ml-stat-label">Active entries</div><div class="ml-stat-value">'+rows.filter(function(x){return x.status==='active';}).length+'</div></div><div class="ml-stat"><div class="ml-stat-label">Inactive entries</div><div class="ml-stat-value">'+rows.filter(function(x){return x.status==='inactive';}).length+'</div></div></div>'+
        '<div class="ml-profile-card" style="padding:14px;margin-top:12px"><h3>🎓 Teach MarketLink a new word, phrase or rule</h3><p style="color:var(--mu);font-size:12px">Add Gambian expressions, local terminology, marketplace policies, delivery instructions and approved answers.</p><label class="ml-admin-label">Knowledge statement</label><textarea id="ml-ai-teach-statement" class="inp" rows="4" maxlength="2000" placeholder="Example: In The Gambia, customers may say “send am” when asking a vendor to arrange delivery. In MarketLink, guide them to place an order and confirm the delivery address."></textarea><button class="ml-btn ml-btn-primary" style="margin-top:10px" onclick="window.__ML_ADMIN_AI_DRAFT()">✨ Create teaching draft</button><div id="ml-ai-teach-preview" style="margin-top:10px"></div></div>'+
        '<div class="ml-profile-card" style="padding:14px;margin-top:12px"><h3>🧪 Test the live MarketLink Assistant</h3><p style="color:var(--mu);font-size:12px">Ask a question and inspect the actual production assistant response before changing knowledge.</p><label class="ml-admin-label">Test question</label><textarea id="ml-ai-test-question" class="inp" rows="2" maxlength="500" placeholder="Try a local word or customer question…"></textarea><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><select id="ml-ai-test-role" class="inp" style="flex:1;min-width:140px"><option value="customer">Customer context</option><option value="vendor">Vendor context</option><option value="rider">Rider context</option><option value="admin">Admin context</option></select><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_AI_TEST()">▶ Test assistant</button></div><div id="ml-ai-test-result" style="margin-top:12px"></div></div>'+
        '<div class="ml-section-head"><h3>📚 Knowledge currently available to MarketLink AI</h3><span>'+rows.length+' entries</span></div>'+
        (rows.length?'<div class="ml-profile-card">'+rows.map(function(x){return '<div class="ml-profile-row"><div class="ico">📘</div><div class="copy"><b>'+adminSafe(x.title||'Untitled knowledge')+'</b><span>'+adminSafe(x.category||'general')+' · '+adminSafe((x.roles||[]).join(', ')||'all roles')+'</span><small>'+adminSafe(x.status||'unknown')+' · Priority '+adminSafe(x.priority||0)+'</small><small>'+adminSafe(x.answer||'')+'</small></div></div>';}).join('')+'</div>':'<div class="ml-empty"><b>No knowledge entries returned</b><span>Create an approved teaching entry to begin.</span></div>')+
        '</div>';
    }catch(e){root.innerHTML='<div class="ml-empty"><b>AI Training Centre unavailable</b><span>'+adminSafe(e.message)+'</span><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_AI()">Retry</button></div>';}
  }
  async function adminAiDraft(){
    var field=document.getElementById('ml-ai-teach-statement'),preview=document.getElementById('ml-ai-teach-preview'),statement=String(field&&field.value||'').trim();
    if(!statement){if(window.toast)window.toast('Enter a word, phrase or rule to teach.','error');return;}
    if(preview)preview.textContent='Preparing a draft…';
    try{
      var d=await adminRequest('/admin/knowledge/teach','POST',{statement:statement,save:false});
      adminAiDraftData=d;
      if(preview)preview.innerHTML='<div class="ml-wallet-note"><b>Review this draft before adding it:</b><br>Title: '+adminSafe(d.title)+'<br>Category: '+adminSafe(d.category)+'<br>Question: '+adminSafe(d.question)+'<br>Answer: '+adminSafe(d.answer)+'<br>Keywords: '+adminSafe((d.keywords||[]).join(', '))+'<div style="margin-top:10px"><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_AI_SAVE()">✅ Add approved knowledge</button> <button class="ml-btn" onclick="window.__ML_ADMIN_AI_DRAFT()">↻ Regenerate draft</button></div></div>';
    }catch(e){if(preview)preview.textContent=e.message;}
  }
  async function adminAiSaveDraft(){
    if(!adminAiDraftData)return;
    try{
      await adminRequest('/admin/knowledge','POST',adminAiDraftData);
      adminAiDraftData=null;if(window.toast)window.toast('Knowledge entry saved. MarketLink AI can now retrieve it.','success');
      await adminAiTrainingView();
    }catch(e){if(window.toast)window.toast(e.message,'error');}
  }
  async function adminAiTest(){
    var question=String((document.getElementById('ml-ai-test-question')||{}).value||'').trim();
    var role=String((document.getElementById('ml-ai-test-role')||{}).value||'customer');
    var target=document.getElementById('ml-ai-test-result');
    if(!question){if(window.toast)window.toast('Enter a test question.','error');return;}
    if(target)target.textContent='Asking the live MarketLink Assistant…';
    try{
      var result=await adminRequest('/assistant/ask','POST',{question:question,role:role});
      if(target)target.innerHTML='<div class="ml-wallet-note"><b>🤖 Assistant response</b><p style="white-space:pre-wrap">'+adminSafe(result.answer||result.reply||result.message||JSON.stringify(result))+'</p><small>Source: '+adminSafe(result.source||'unknown')+' · Confidence: '+adminSafe(result.confidence||'not rated')+' · Matched knowledge ID: '+adminSafe(result.matchedEntryId||'none')+' · '+adminSafe(role)+' context</small>'+(result.relatedQuestions&&result.relatedQuestions.length?'<p><b>Related questions</b><br>'+result.relatedQuestions.map(adminSafe).join('<br>')+'</p>':'')+'</div>';
    }catch(e){if(target)target.innerHTML='<div class="ml-empty"><b>Test failed</b><span>'+adminSafe(e.message)+'</span></div>';}
  }
  window.__ML_ADMIN_AI=adminAiTrainingView;
  window.__ML_ADMIN_AI_DRAFT=adminAiDraft;
  window.__ML_ADMIN_AI_SAVE=adminAiSaveDraft;
  window.__ML_ADMIN_AI_TEST=adminAiTest;


  async function adminAffiliateMarketerQueue(){
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><div class="ml-eyebrow">PARTNER VERIFICATION</div><h3>Affiliate Marketer applications</h3><p>Loading private KYC applications…</p></div>';
    try{
      var data=await adminRequest('/admin/affiliate-marketer-applications?page=1&limit=100&status=all','GET');
      var rows=Array.isArray(data.items)?data.items:[];
      function docButton(id,label){
        if(!id)return '<span class="ml-affiliate-footnote">'+label+': Not supplied</span>';
        var url=String(window.ML_API_URL||'https://marketlink-gambia.onrender.com').replace(/\/+$/,'')+'/api/v1/uploads/'+encodeURIComponent(id)+'/content';
        return '<button type="button" class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_VIEW_AFFILIATE_DOC(\''+adminSafe(id)+'\',\''+adminSafe(label)+'\')">'+adminSafe(label)+'</button>';
      }
      root.innerHTML='<div class="ml-premium-home"><div class="ml-section-head"><div><div class="ml-eyebrow">PARTNER VERIFICATION · KYC</div><h3>Affiliate Marketer applications</h3><p>Review identity documents and approve only verified professional marketers.</p></div><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_AFFILIATE_QUEUE()">↻ Refresh</button></div>'+
        '<div class="ml-stat-grid"><div class="ml-stat"><div class="ml-stat-label">Applications</div><div class="ml-stat-value">'+rows.length+'</div></div><div class="ml-stat"><div class="ml-stat-label">Pending review</div><div class="ml-stat-value">'+rows.filter(function(x){return x.status==='pending';}).length+'</div></div><div class="ml-stat"><div class="ml-stat-label">Approved</div><div class="ml-stat-value">'+rows.filter(function(x){return x.status==='approved';}).length+'</div></div></div>'+
        (rows.length?rows.map(function(x){
          var channels=Array.isArray(x.marketing_channels)?x.marketing_channels.join(', '):'—';
          var socials=x.social_links&&typeof x.social_links==='object'?Object.keys(x.social_links).map(function(k){return '<a href="'+adminSafe(x.social_links[k])+'" target="_blank" rel="noopener noreferrer">'+adminSafe(k)+'</a>';}).join(' · '):'—';
          var actions=x.status==='pending'
            ?'<button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_AFFILIATE_REVIEW(\''+adminSafe(x.id)+'\',\'approved\')">Approve marketer</button><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_AFFILIATE_REVIEW(\''+adminSafe(x.id)+'\',\'rejected\')">Reject with reason</button>'
            :x.status==='approved'
              ?'<button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_AFFILIATE_REVIEW(\''+adminSafe(x.id)+'\',\'suspended\')">Suspend access</button>'
              :x.status==='suspended'
                ?'<button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_AFFILIATE_REVIEW(\''+adminSafe(x.id)+'\',\'reinstated\')">Reinstate</button>'
                :'<span class="ml-affiliate-footnote">Rejected · may reapply</span>';
          return '<article class="ml-profile-card" style="padding:15px;margin:12px 0"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><b>'+adminSafe(x.legal_name||x.full_name||'Applicant')+'</b><div class="ml-affiliate-footnote">'+adminSafe(x.phone||'')+' · '+adminSafe(x.email||'')+'</div></div><span class="ml-status-pill">'+adminSafe(x.status)+'</span></div>'+
            '<p><b>Address:</b> '+adminSafe(x.residential_address||'—')+'</p><p><b>Channels:</b> '+adminSafe(channels)+'</p><p><b>Social links:</b> '+(socials||'—')+'</p><p><b>Marketing plan:</b><br>'+adminSafe(x.marketing_plan||'—')+'</p>'+
            '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">'+docButton(x.identity_document_file_id,'Identity document')+docButton(x.selfie_file_id,'Selfie')+docButton(x.address_proof_file_id,'Proof of address')+'</div>'+
            '<div class="ml-affiliate-footnote">Submitted: '+adminFormatDate(x.submitted_at)+' · Applicant account: '+adminSafe(x.account_status||'—')+'</div>'+
            (x.rejection_reason?'<p><b>Previous review note:</b> '+adminSafe(x.rejection_reason)+'</p>':'')+
            '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">'+actions+'</div></article>';
        }).join(''):'<div class="ml-empty"><b>No Affiliate Marketer applications</b><span>New applications will appear here for Admin verification.</span></div>')+'</div>';
    }catch(error){
      root.innerHTML='<div class="ml-premium-home"><div class="ml-empty"><b>Could not load Affiliate Marketer applications</b><span>'+adminSafe(error.message||'Please try again.')+'</span><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_AFFILIATE_QUEUE()">Retry</button></div></div>';
    }
  }
  window.__ML_ADMIN_AFFILIATE_QUEUE=adminAffiliateMarketerQueue;
  window.__ML_ADMIN_VIEW_AFFILIATE_DOC=async function(id,label){
    var token=window.ML_API&&typeof ML_API.getAccessToken==='function'?ML_API.getAccessToken():null;
    if(!token){if(window.toast)window.toast('Your Admin session has expired. Sign in again.','warning');return;}
    var base=String(window.ML_API_URL||'https://marketlink-gambia.onrender.com/api/v1').replace(/\/+$/,'');
    if(!/\/api\/v1$/.test(base))base+='/api/v1';
    try{
      var response=await fetch(base+'/uploads/'+encodeURIComponent(id)+'/content',{headers:{Authorization:'Bearer '+token}});
      if(!response.ok)throw new Error(response.status===403?'You are not authorised to view this private KYC document.':'Could not retrieve the private KYC document ('+response.status+').');
      var blob=await response.blob(),objectUrl=URL.createObjectURL(blob);
      var overlay=document.createElement('div');
      overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label',label||'Affiliate KYC document');
      overlay.style.cssText='position:fixed;inset:0;z-index:100000;background:rgba(4,10,24,.92);display:flex;flex-direction:column;padding:12px;box-sizing:border-box';
      var bar=document.createElement('div');bar.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:12px;color:#fff;padding:8px 4px';
      var title=document.createElement('b');title.textContent=label||'Affiliate KYC document';
      var close=document.createElement('button');close.type='button';close.textContent='Close';close.style.cssText='border:0;border-radius:8px;padding:9px 16px;background:#d7b45a;color:#101827;font-weight:700';
      bar.append(title,close);
      var frame=document.createElement('iframe');frame.title=label||'Affiliate KYC document';frame.src=objectUrl;frame.style.cssText='width:100%;flex:1;min-height:0;border:0;border-radius:10px;background:#fff';
      function dismiss(){URL.revokeObjectURL(objectUrl);overlay.remove();document.removeEventListener('keydown',onKey);}
      function onKey(event){if(event.key==='Escape')dismiss();}
      close.addEventListener('click',dismiss);overlay.addEventListener('click',function(event){if(event.target===overlay)dismiss();});document.addEventListener('keydown',onKey);
      overlay.append(bar,frame);document.body.appendChild(overlay);
    }catch(error){if(window.toast)window.toast(error.message||'Could not view this KYC document.','error');}
  };
  window.__ML_ADMIN_AFFILIATE_REVIEW=async function(id,decision){
    var reason='';
    if(decision==='rejected'){
      reason=window.prompt('Enter the reason for rejecting this application:','');
      if(reason===null)return;
      if(!String(reason).trim()){if(window.toast)window.toast('A rejection reason is required.','warning');return;}
    }else if(decision==='suspended'){
      reason=window.prompt('Optional reason for suspending this marketer:','')||'';
    }
    try{
      await adminRequest('/admin/affiliate-marketer-applications/'+encodeURIComponent(id)+'/review','POST',{decision:decision,reason:reason});
      if(window.toast)window.toast('Affiliate Marketer application updated.','success');
      await adminAffiliateMarketerQueue();
    }catch(error){if(window.toast)window.toast(error.message||'Could not update this application.','error');}
  };

  async function adminAffiliateDirectory(){
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><div class="ml-eyebrow">PARTNER NETWORK</div><h3>Affiliate partners</h3><p>Loading affiliate accounts and settled rewards…</p></div>';
    try{
      var data=await adminRequest('/admin/affiliates?page=1&limit=100','GET');
      var rows=Array.isArray(data.items)?data.items:(Array.isArray(data)?data:[]);
      var totals=rows.reduce(function(a,x){a.clicks+=Number(x.total_clicks||0);a.orders+=Number(x.delivered_orders||0);a.earned+=Number(x.settled_commission||0);a.wallet+=Number(x.wallet_balance||0);return a;},{clicks:0,orders:0,earned:0,wallet:0});
      root.innerHTML='<div class="ml-premium-home"><div class="ml-section-head"><div><div class="ml-eyebrow">PARTNER NETWORK · FINANCE</div><h3>Affiliate partners</h3></div><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_AFFILIATES()">↻ Refresh</button></div>'+
      '<div class="ml-wallet-note" style="margin:8px 0 14px;padding:12px;border-radius:12px"><b>Programme separation:</b> Customer Referrers share links for discovery and tracking only; they do not earn commissions or cash rewards. Only Admin-approved Affiliate Marketers earn the configured commission on eligible delivered orders with confirmed payment. Eligible rewards are credited to DAHA Wallet; delivery fees are excluded.</div>'+
      '<div class="ml-stat-grid"><div class="ml-stat"><div class="ml-stat-label">Referral profiles</div><div class="ml-stat-value">'+Number(data.total||rows.length)+'</div></div><div class="ml-stat"><div class="ml-stat-label">Tracked clicks (listed)</div><div class="ml-stat-value">'+totals.clicks+'</div></div><div class="ml-stat"><div class="ml-stat-label">Delivered referred orders</div><div class="ml-stat-value">'+totals.orders+'</div></div><div class="ml-stat"><div class="ml-stat-label">Settled affiliate rewards</div><div class="ml-stat-value">D '+totals.earned.toFixed(2)+'</div></div><div class="ml-stat"><div class="ml-stat-label">Affiliate wallet balances</div><div class="ml-stat-value">D '+totals.wallet.toFixed(2)+'</div></div></div>'+
      (rows.length?'<div class="ml-profile-card" style="margin-top:14px">'+rows.map(function(x){
        var name=adminSafe(x.full_name||'Affiliate partner'),code=adminSafe(x.affiliate_code||'');
        return '<div class="ml-profile-row"><div class="ico">🔗</div><div class="copy"><b>'+name+'</b><span>Code: '+code+' · '+adminSafe(x.phone||x.email||'No contact details')+'</span><small>'+Number(x.total_clicks||0)+' clicks · '+Number(x.delivered_orders||0)+' delivered orders · Programme: '+adminSafe(x.marketer_status==='approved'?'Approved Affiliate Marketer':x.marketer_status==='suspended'?'Suspended Marketer':'Customer Referrer · no commission')+'</small><small>Settled rewards D '+Number(x.settled_commission||0).toFixed(2)+' · Wallet D '+Number(x.wallet_balance||0).toFixed(2)+' · Account '+adminSafe(x.status||'active')+'</small><button class="ml-btn ml-btn-secondary" style="margin-top:7px;font-size:10px;padding:6px 9px" onclick="window.__ML_ADMIN_AFFILIATE_COPY(&quot;'+code+'&quot;)">Copy referral link</button></div></div>';
      }).join('')+'</div>':'<div class="ml-empty"><b>No affiliate accounts yet</b><span>Customer referral profiles and approved Affiliate Marketers appear here. Submitters must be approved in the Affiliate Marketer KYC queue before earning commissions.</span></div>')+
      '<div class="ml-wallet-note" style="margin-top:12px;padding:12px;border-radius:12px">Admin control: use the DAHA ledger and Withdrawals pages to inspect actual wallet credits and payout requests. This directory is a reporting view; it does not manually create, approve or pay commissions.</div></div>';
    }catch(e){
      root.innerHTML='<div class="ml-empty"><b>Affiliate directory unavailable</b><span>'+adminSafe(e.error||e.message||'Could not load affiliate records.')+'</span><button class="ml-btn ml-btn-primary" style="margin-top:10px" onclick="window.__ML_ADMIN_AFFILIATES()">Retry</button></div>';
    }
  }
  window.__ML_ADMIN_AFFILIATES=adminAffiliateDirectory;
  window.__ML_ADMIN_AFFILIATE_COPY=function(code){
    if(!code)return;
    var link='https://marketlink-gambia-frontend.onrender.com/?ref='+encodeURIComponent(code);
    if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(link).then(function(){if(window.toast)window.toast('Affiliate link copied.','success');}).catch(function(){window.prompt('Copy affiliate link:',link);});}
    else window.prompt('Copy affiliate link:',link);
  };

  async function adminPricingManagementView(){
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><h3>Pricing management</h3><p>Loading rider, vendor and payment controls…</p></div>';
    try{
      var riderSearch=String((document.getElementById('ml-admin-rider-pricing-search')||{}).value||'').trim();
      var productSearch=String((document.getElementById('ml-admin-product-pricing-search')||{}).value||'').trim();
      var queryRiders=new URLSearchParams({page:'1',limit:'50'});if(riderSearch)queryRiders.set('search',riderSearch);
      var queryProducts=new URLSearchParams({page:'1',limit:'50'});if(productSearch)queryProducts.set('search',productSearch);
      var results=await Promise.all([
        adminRequest('/admin/rider-pricing?'+queryRiders.toString(),'GET'),
        adminRequest('/admin/vendor-product-pricing?'+queryProducts.toString(),'GET'),
        adminRequest('/admin/payment-readiness','GET'),
        adminRequest('/admin/delivery-pricing-settings','GET')
      ]);
      var riderData=results[0]||{},productData=results[1]||{},payment=results[2]||{},pricePolicy=results[3]||{},riders=Array.isArray(riderData.items)?riderData.items:[],products=Array.isArray(productData.items)?productData.items:[];
      function routeEditorRows(routes){
        routes=Array.isArray(routes)?routes:[];
        if(!routes.length)routes=[{}];
        return routes.slice(0,20).map(function(route){
          return '<div data-admin-route-row style="display:grid;grid-template-columns:1fr 1fr minmax(110px,.6fr) auto;gap:7px;align-items:end;margin:7px 0">'+
            '<label style="font-size:11px;color:var(--mu)">Pickup area<input data-route-origin class="inp" maxlength="120" value="'+adminSafe(route.originArea||route.origin_area||'')+'" placeholder="Serrekunda" style="display:block;width:100%;margin-top:4px"></label>'+
            '<label style="font-size:11px;color:var(--mu)">Destination<input data-route-destination class="inp" maxlength="120" value="'+adminSafe(route.destinationArea||route.destination_area||'')+'" placeholder="Brikama" style="display:block;width:100%;margin-top:4px"></label>'+
            '<label style="font-size:11px;color:var(--mu)">Fixed fare (GMD)<input data-route-fee class="inp" type="number" min="'+adminRouteMin.toFixed(2)+'" max="'+adminRouteMax.toFixed(2)+'" step=".01" value="'+(route.fixedFeeGmd==null?(route.fixed_fee_gmd==null?'':Number(route.fixed_fee_gmd).toFixed(2)):Number(route.fixedFeeGmd).toFixed(2))+'" placeholder="150.00" style="display:block;width:100%;margin-top:4px"></label>'+
            '<button type="button" class="ml-btn ml-btn-secondary" onclick="this.closest(\'[data-admin-route-row]\').remove()" style="padding:9px">Remove</button></div>';
        }).join('');
      }
      var adminRouteMin=Number(pricePolicy.minimumAllowedFeeGmd==null?150:pricePolicy.minimumAllowedFeeGmd),adminRouteMax=Number(pricePolicy.maximumFeeGmd==null?5000:pricePolicy.maximumFeeGmd);
      var riderHtml=riders.length?riders.map(function(r){
        var override=r.admin_delivery_pricing_override||{};
        var active=r.adminOverrideActive||r.admin_delivery_pricing_override!=null;
        var base=active?override.baseFeeGmd:r.delivery_base_fee_gmd;
        var per=active?override.perKmFeeGmd:r.delivery_per_km_fee_gmd;
        var minimum=active?override.minimumFeeGmd:r.delivery_min_fee_gmd;
        var enabled=active?override.enabled:r.delivery_pricing_enabled;
        var routes=active?(override.routeRates||[]):(r.route_rates||[]);
        return '<article class="ml-profile-card" id="ml-admin-rider-price-'+adminSafe(r.user_id)+'" data-route-min="'+adminRouteMin.toFixed(2)+'" data-route-max="'+adminRouteMax.toFixed(2)+'" style="padding:15px;margin:10px 0">'+
          '<div class="ml-section-head"><div><b style="font-size:14px">'+adminSafe(r.full_name||'MarketLink Rider')+'</b><p style="margin:4px 0;color:var(--mu);font-size:11px">'+adminSafe(r.phone||'No phone')+' · '+adminSafe(r.vehicle_type||'Vehicle not set')+' · '+adminSafe(r.kyc_status||'pending')+' · '+(r.is_online?'Online':'Offline')+'</p></div><span class="ml-access-assigned">'+(active?'Admin override active':'Rider tariff')+'</span></div>'+
          '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:9px;margin:12px 0">'+
            '<label style="font-size:11px;color:var(--mu)">Base fee (GMD)<input data-rider-base class="inp" type="number" min="0" max="5000" step=".01" value="'+(base==null?'150.00':Number(base).toFixed(2))+'" style="display:block;width:100%;margin-top:5px"></label>'+
            '<label style="font-size:11px;color:var(--mu)">Per kilometre (GMD)<input data-rider-km class="inp" type="number" min="0" max="500" step=".01" value="'+(per==null?'10.00':Number(per).toFixed(2))+'" style="display:block;width:100%;margin-top:5px"></label>'+
            '<label style="font-size:11px;color:var(--mu)">Minimum fare (GMD)<input data-rider-min class="inp" type="number" min="150" max="5000" step=".01" value="'+(minimum==null?'150.00':Number(minimum).toFixed(2))+'" style="display:block;width:100%;margin-top:5px"></label>'+
          '</div>'+
          '<label style="display:flex;align-items:center;gap:8px;margin:7px 0;font-size:12px"><input data-rider-enabled type="checkbox" '+(enabled?'checked':'')+'> Allow this rider to receive new delivery quotes</label>'+
          '<div style="margin-top:12px"><div class="ml-section-head"><b>Admin fixed routes</b><button type="button" class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_RIDER_ROUTE_ADD(\''+adminSafe(r.user_id)+'\')">＋ Add route</button></div><div data-rider-routes>'+routeEditorRows(routes)+'</div><small style="color:var(--mu)">Up to 20 routes. Admin fares must be within the current permitted range (D'+adminRouteMin.toFixed(2)+'–D'+adminRouteMax.toFixed(2)+'). These prices are used for new quotes; already accepted orders stay locked.</small></div>'+
          '<label style="display:block;font-size:11px;color:var(--mu);margin-top:10px">Reason for Admin override<input data-rider-note class="inp" maxlength="500" value="'+adminSafe(override.note||'')+'" placeholder="Why are you setting this rider tariff?" style="display:block;width:100%;margin-top:5px"></label>'+
          '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_RIDER_PRICE_SAVE(\''+adminSafe(r.user_id)+'\')">Save Admin rider prices</button>'+(active?'<button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_RIDER_PRICE_CLEAR(\''+adminSafe(r.user_id)+'\')">Restore rider’s own prices</button>':'')+'</div>'+
        '</article>';
      }).join(''):'<div class="ml-empty"><b>No rider profiles found</b><span>There are no matching riders in the protected rider directory.</span></div>';
      var productHtml=products.length?products.map(function(p){
        var active=Boolean(p.admin_price_override_enabled),effective=Number(p.effective_customer_price==null?p.vendor_listed_price:p.effective_customer_price);
        return '<article class="ml-profile-card" id="ml-admin-product-price-'+adminSafe(p.id)+'" style="padding:15px;margin:10px 0">'+
          '<div class="ml-section-head"><div><b style="font-size:14px">'+adminSafe(p.name||'Product')+'</b><p style="margin:4px 0;color:var(--mu);font-size:11px">'+adminSafe(p.vendor_name||'Vendor')+' · '+adminSafe(p.status||'')+' · Stock '+adminSafe(p.stock==null?'—':p.stock)+'</p></div><span class="ml-access-assigned">'+(active?'Admin price active':'Vendor price')+'</span></div>'+
          '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:9px;margin:10px 0"><div><small style="color:var(--mu)">Vendor-listed price</small><b style="display:block">D '+Number(p.vendor_listed_price||0).toFixed(2)+'</b></div><div><small style="color:var(--mu)">Customer price now</small><b style="display:block">D '+effective.toFixed(2)+'</b></div><div><small style="color:var(--mu)">Product code</small><b style="display:block">'+adminSafe(p.sku||'—')+'</b></div></div>'+
          '<label style="display:block;font-size:11px;color:var(--mu)">Admin customer price (GMD)<input data-product-price class="inp" type="number" min=".01" max="1000000" step=".01" value="'+(active?Number(p.admin_price_override).toFixed(2):effective.toFixed(2))+'" style="display:block;width:100%;margin-top:5px"></label>'+
          '<label style="display:block;font-size:11px;color:var(--mu);margin-top:8px">Reason for price control<input data-product-note class="inp" maxlength="500" value="'+adminSafe(p.admin_price_override_note||'')+'" placeholder="Enter reason (required)" style="display:block;width:100%;margin-top:5px"></label>'+
          '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_PRODUCT_PRICE_SAVE(\''+adminSafe(p.id)+'\')">Apply Admin price</button>'+(active?'<button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_PRODUCT_PRICE_CLEAR(\''+adminSafe(p.id)+'\')">Restore vendor price</button>':'')+'</div>'+
        '</article>';
      }).join(''):'<div class="ml-empty"><b>No products found</b><span>Try a different product or vendor search.</span></div>';
      var cfg=payment.configuration||{};
      function status(ok){return '<span style="font-weight:800;color:'+(ok?'#15803d':'#b45309')+'">'+(ok?'Ready':'Not configured')+'</span>';}
      root.innerHTML='<div class="ml-premium-home">'+
        '<div class="ml-section-head"><div><div class="ml-eyebrow">MARKETLINK · COMMERCIAL CONTROL</div><h3>Pricing & provider readiness</h3><p style="margin:5px 0;color:var(--mu)">Admin price controls for individual riders and vendor products. Changes are audited. Previously quoted or confirmed orders are not repriced.</p></div><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_PRICING()">↻ Refresh</button></div>'+
        '<section class="ml-profile-card" style="padding:15px;margin:12px 0"><div class="ml-section-head"><div><div class="ml-eyebrow">PAYMENT INTEGRATION · '+adminSafe(payment.provider||'Modem Pay')+'</div><h3>'+adminSafe(payment.mode||'Provider status')+' · '+adminSafe(payment.currency||'GMD')+'</h3></div><span class="ml-access-assigned">'+(cfg.mobileMoneyCheckoutReady?'Mobile money configured':'Payment setup incomplete')+'</span></div>'+
          '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:12px 0">'+
            '<div><small>API key</small><div>'+status(cfg.apiKeyConfigured)+'</div></div><div><small>Webhook signature</small><div>'+status(cfg.webhookSecretConfigured)+'</div></div><div><small>H2H approval</small><div>'+status(cfg.h2hApproved)+'</div></div><div><small>Callback URL</small><div>'+status(cfg.callbackUrlConfigured)+'</div></div><div><small>DAHA wallet</small><div>'+status(cfg.walletCheckoutReady)+'</div></div><div><small>Cash on delivery</small><div>'+status(cfg.cashOnDeliveryEnabled)+'</div></div>'+
          '</div><p style="font-size:12px;color:var(--mu);line-height:1.5">'+adminSafe(cfg.note||'Provider configuration status is shown without displaying credentials.')+'</p><small style="display:block;color:var(--mu);margin-top:8px">A green configuration status does not replace test-mode collection, signed webhook, duplicate-event, refund/failure and payout tests. Do not use live money until provider tests pass.</small>'+
          '<div style="margin-top:10px"><b style="font-size:12px">Recent payment records (last 30 days)</b>'+(Array.isArray(payment.recentPayments)&&payment.recentPayments.length?'<div style="overflow:auto"><table style="width:100%;border-collapse:collapse;margin-top:7px;font-size:12px"><thead><tr><th style="text-align:left;padding:7px">Method</th><th style="text-align:left;padding:7px">Status</th><th style="text-align:right;padding:7px">Count</th></tr></thead><tbody>'+payment.recentPayments.map(function(row){return '<tr><td style="padding:7px;border-top:1px solid var(--bd)">'+adminSafe(row.method)+'</td><td style="padding:7px;border-top:1px solid var(--bd)">'+adminSafe(row.status)+'</td><td style="padding:7px;border-top:1px solid var(--bd);text-align:right">'+Number(row.total||0)+'</td></tr>';}).join('')+'</tbody></table></div>':'<p style="font-size:12px;color:var(--mu);margin-top:7px">No payment records returned for the last 30 days.</p>')+'</div>'+
        '</section>'+
        '<section style="margin-top:18px"><div class="ml-section-head"><div><div class="ml-eyebrow">RIDER DELIVERY PRICES</div><h3>Individual rider overrides</h3></div></div>'+
          '<div class="ml-profile-card" style="padding:12px;margin:10px 0"><div style="display:flex;gap:8px;flex-wrap:wrap"><input id="ml-admin-rider-pricing-search" class="inp" maxlength="120" value="'+adminSafe(riderSearch)+'" placeholder="Search rider name, phone or area" style="flex:1;min-width:190px"><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_RIDER_SEARCH()">Search riders</button></div></div>'+
          riderHtml+'</section>'+
        '<section style="margin-top:22px"><div class="ml-section-head"><div><div class="ml-eyebrow">VENDOR PRODUCT PRICES</div><h3>Marketplace retail-price management</h3></div></div>'+
          '<div class="ml-profile-card" style="padding:12px;margin:10px 0"><div style="display:flex;gap:8px;flex-wrap:wrap"><input id="ml-admin-product-pricing-search" class="inp" maxlength="120" value="'+adminSafe(productSearch)+'" placeholder="Search product, SKU or vendor" style="flex:1;min-width:190px"><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_PRODUCT_SEARCH()">Search products</button></div></div>'+
          '<p style="font-size:11px;color:var(--mu);margin:5px 0 10px">Applying an Admin price does not erase the vendor-listed amount. Clearing the override immediately restores the vendor’s current price for new customer views and new checkouts.</p>'+
          productHtml+'</section></div>';
      var riderInput=document.getElementById('ml-admin-rider-pricing-search');if(riderInput)riderInput.addEventListener('keydown',function(e){if(e.key==='Enter')window.__ML_ADMIN_RIDER_SEARCH();});
      var productInput=document.getElementById('ml-admin-product-pricing-search');if(productInput)productInput.addEventListener('keydown',function(e){if(e.key==='Enter')window.__ML_ADMIN_PRODUCT_SEARCH();});
    }catch(e){root.innerHTML='<div class="ml-empty"><b>Pricing controls unavailable</b><span>'+adminSafe(e.message||'Could not load Admin pricing controls.')+'</span><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_PRICING()">Retry</button></div>';}
  }
  window.__ML_ADMIN_PRICING=adminPricingManagementView;
  window.__ML_ADMIN_RIDER_SEARCH=adminPricingManagementView;
  window.__ML_ADMIN_PRODUCT_SEARCH=adminPricingManagementView;
  window.__ML_ADMIN_RIDER_ROUTE_ADD=function(id){
    var card=document.getElementById('ml-admin-rider-price-'+id),wrap=card&&card.querySelector('[data-rider-routes]');if(!wrap)return;
    if(wrap.querySelectorAll('[data-admin-route-row]').length>=20){if(window.toast)window.toast('An Admin rider override can contain up to 20 fixed routes.','error');return;}
    var row=document.createElement('div');row.setAttribute('data-admin-route-row','');row.style.cssText='display:grid;grid-template-columns:1fr 1fr minmax(110px,.6fr) auto;gap:7px;align-items:end;margin:7px 0';
    var minFee=Number(card.getAttribute('data-route-min')||150),maxFee=Number(card.getAttribute('data-route-max')||5000);row.innerHTML='<label style="font-size:11px;color:var(--mu)">Pickup area<input data-route-origin class="inp" maxlength="120" placeholder="Serrekunda" style="display:block;width:100%;margin-top:4px"></label><label style="font-size:11px;color:var(--mu)">Destination<input data-route-destination class="inp" maxlength="120" placeholder="Brikama" style="display:block;width:100%;margin-top:4px"></label><label style="font-size:11px;color:var(--mu)">Fixed fare (GMD)<input data-route-fee class="inp" type="number" min="'+minFee.toFixed(2)+'" max="'+maxFee.toFixed(2)+'" step=".01" placeholder="150.00" style="display:block;width:100%;margin-top:4px"></label><button type="button" class="ml-btn ml-btn-secondary" onclick="this.closest(\'[data-admin-route-row]\').remove()" style="padding:9px">Remove</button>';
    wrap.appendChild(row);
  };
  window.__ML_ADMIN_RIDER_PRICE_SAVE=async function(id){
    var card=document.getElementById('ml-admin-rider-price-'+id);if(!card)return;
    var value=function(sel){var el=card.querySelector(sel);return el?el.value:'';};
    var routes=Array.from(card.querySelectorAll('[data-admin-route-row]')).map(function(row){var originArea=row.querySelector('[data-route-origin]').value.trim(),destinationArea=row.querySelector('[data-route-destination]').value.trim(),feeText=row.querySelector('[data-route-fee]').value.trim();return {originArea:originArea,destinationArea:destinationArea,fixedFeeGmd:feeText===''?NaN:Number(feeText),feeEntered:feeText!==''};}).filter(function(r){return r.originArea||r.destinationArea||r.feeEntered;});
    var payload={enabled:Boolean(card.querySelector('[data-rider-enabled]').checked),baseFeeGmd:Number(value('[data-rider-base]')),perKmFeeGmd:Number(value('[data-rider-km]')),minimumFeeGmd:Number(value('[data-rider-min]')),routeRates:routes,note:String(value('[data-rider-note]')||'').trim()};
    if(!Number.isFinite(payload.baseFeeGmd)||!Number.isFinite(payload.perKmFeeGmd)||!Number.isFinite(payload.minimumFeeGmd)||!payload.note){if(window.toast)window.toast('Enter all three GMD prices and a reason for the Admin override.','error');return;}
    if(routes.some(function(r){return !r.originArea||!r.destinationArea||!Number.isFinite(r.fixedFeeGmd);})){if(window.toast)window.toast('Complete the pickup area, destination and fixed fare on every route, or remove the empty row.','error');return;}
    try{await adminRequest('/admin/rider-pricing/'+encodeURIComponent(id)+'/override','PUT',payload);if(window.toast)window.toast('Admin rider pricing saved and audited. New quotes will use the override.','success');await adminPricingManagementView();}
    catch(e){if(window.toast)window.toast(e.message||'Could not save rider pricing override.','error');}
  };
  window.__ML_ADMIN_RIDER_PRICE_CLEAR=async function(id){
    if(!window.confirm('Restore this rider’s own saved delivery prices? New quotes will use the rider tariff again.'))return;
    try{await adminRequest('/admin/rider-pricing/'+encodeURIComponent(id)+'/override','DELETE');if(window.toast)window.toast('Admin override cleared. Rider’s original prices are restored.','success');await adminPricingManagementView();}
    catch(e){if(window.toast)window.toast(e.message||'Could not restore rider prices.','error');}
  };
  window.__ML_ADMIN_PRODUCT_PRICE_SAVE=async function(id){
    var card=document.getElementById('ml-admin-product-price-'+id);if(!card)return;
    var price=Number(card.querySelector('[data-product-price]').value),note=String(card.querySelector('[data-product-note]').value||'').trim();
    if(!Number.isFinite(price)||price<0.01||price>1000000||!note){if(window.toast)window.toast('Enter a valid customer price in GMD and a reason for the override.','error');return;}
    try{await adminRequest('/admin/vendor-product-pricing/'+encodeURIComponent(id)+'/override','PUT',{enabled:true,price:price,note:note});if(window.toast)window.toast('Admin retail price saved. New product views and checkouts use this price.','success');await adminPricingManagementView();}
    catch(e){if(window.toast)window.toast(e.message||'Could not save Admin product price.','error');}
  };
  window.__ML_ADMIN_PRODUCT_PRICE_CLEAR=async function(id){
    if(!window.confirm('Restore the vendor-listed product price for new customers and checkouts?'))return;
    try{await adminRequest('/admin/vendor-product-pricing/'+encodeURIComponent(id)+'/override','PUT',{enabled:false});if(window.toast)window.toast('Vendor product price restored.','success');await adminPricingManagementView();}
    catch(e){if(window.toast)window.toast(e.message||'Could not restore the vendor price.','error');}
  };

  var adminDispatchPolicyCache = null;
  async function adminSmartRiderDispatchView(){
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><h3>Smart Rider Dispatcher</h3><p>Loading live dispatch queue and Admin timer controls…</p></div>';
    try{
      var data=await adminRequest('/admin/smart-rider-dispatch','GET');
      var p=data.settings||{},rows=Array.isArray(data.deliveries)?data.deliveries:[];
      adminDispatchPolicyCache=p;
      function toggle(id,label,description){return '<label style="display:flex;gap:10px;align-items:flex-start;padding:11px;border:1px solid var(--bd);border-radius:12px;min-width:220px;flex:1"><input type="checkbox" id="'+id+'" '+(p[id]?'checked':'')+' style="margin-top:3px"><span><b>'+label+'</b><small style="display:block;color:var(--mu);margin-top:3px">'+description+'</small></span></label>';}
      function timer(id,label,help){var min=(id==='maxAutoDispatchAttempts'||id==='reassignDelaySeconds')?0:(id==='secondReminderSeconds'?6:(id==='responseDeadlineSeconds'||id==='pickupDeadlineSeconds'?10:5)),max=id==='maxAutoDispatchAttempts'?100:(id==='firstReminderSeconds'?600:id==='secondReminderSeconds'?900:id==='responseDeadlineSeconds'?1800:id==='pickupReminderSeconds'?1800:id==='pickupDeadlineSeconds'?3600:id==='reassignDelaySeconds'?600:1800);return '<label style="display:block"><span class="ml-admin-label">'+label+'</span><input class="inp" type="number" min="'+min+'" max="'+max+'" step="1" id="'+id+'" value="'+Number(p[id]||0)+'"><small style="display:block;color:var(--mu);margin-top:4px">'+help+'</small></label>';}
      var settingsHTML='<div class="ml-profile-card" style="padding:15px;margin:12px 0"><div class="ml-section-head"><div><h3>Automation controls</h3><p>These settings are enforced by the backend dispatcher, not just the dashboard.</p></div><span class="ml-status-pill '+(p.automationEnabled?'is-active':'')+'">'+(p.automationEnabled?'Automation on':'Automation paused')+'</span></div>'+
        '<div style="display:flex;gap:9px;flex-wrap:wrap">'+
        toggle('automationEnabled','Dispatcher enabled','Master switch for scheduled reminders, deadlines and automatic rider recovery.')+
        toggle('remindersEnabled','Rider reminders','Send the first, second and pickup reminders.')+
        toggle('autoReassignEnabled','Automatic reassignment','Release a rider when the configured response or pickup deadline expires.')+
        toggle('autoSearchEnabled','Automatic rider search','Search for available replacement riders and retry when none are available.')+
        '</div><h4 style="margin:18px 0 10px">Rider response timers (seconds)</h4><div class="ml-stat-grid">'+
        timer('firstReminderSeconds','First reminder','Sent after assignment.')+
        timer('secondReminderSeconds','Second reminder','Final reminder before the response deadline.')+
        timer('responseDeadlineSeconds','Response deadline','Pending request expires after this time.')+
        '</div><h4 style="margin:18px 0 10px">Pickup and recovery timers</h4><div class="ml-stat-grid">'+
        timer('pickupReminderSeconds','Pickup reminder (seconds)','Sent after rider acceptance.')+
        timer('pickupDeadlineSeconds','Pickup deadline (seconds)','Accepted rider is released if pickup is not confirmed.')+
        timer('reassignDelaySeconds','Reassignment delay (seconds)','0 means search immediately after a rider timeout.')+
        timer('retrySearchIntervalSeconds','Retry interval (seconds)','Wait between searches when no eligible rider is found.')+
        timer('maxAutoDispatchAttempts','Maximum automatic searches','0 means unlimited. Maximum allowed is 100.')+
        '</div><p style="color:var(--mu);font-size:11px;margin:12px 0">Validation: first reminder must be before second reminder; second reminder must be before response deadline; pickup reminder must be before pickup deadline. Saving applies the response and pickup deadline lengths to active pending/accepted assignments and future assignments. Reminders already sent are never sent twice.</p>'+
        '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="ml-btn ml-btn-primary" id="ml-dispatch-save" onclick="window.__ML_ADMIN_DISPATCH_SAVE()">Save dispatch settings</button><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_DISPATCH()">Discard / reload</button></div></div>';
      var queueHTML='<div class="ml-section-head"><div><h3>Live dispatch queue</h3><p>Assigned requests awaiting rider action and orders waiting for a rider.</p></div><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_DISPATCH()">Refresh</button></div>'+
        '<div class="ml-stat-grid"><div class="ml-stat"><div class="ml-stat-label">Assigned</div><div class="ml-stat-value">'+Number(data.counts&&data.counts.assigned||0)+'</div></div><div class="ml-stat"><div class="ml-stat-label">Awaiting rider</div><div class="ml-stat-value">'+Number(data.counts&&data.counts.awaitingRider||0)+'</div></div><div class="ml-stat"><div class="ml-stat-label">Awaiting response</div><div class="ml-stat-value">'+Number(data.counts&&data.counts.responsePending||0)+'</div></div><div class="ml-stat"><div class="ml-stat-label">Awaiting pickup</div><div class="ml-stat-value">'+Number(data.counts&&data.counts.pickupPending||0)+'</div></div></div>'+
        (rows.length?'<div class="ml-profile-card">'+rows.map(function(x){
          var rider=x.rider_name||'No rider assigned',deadline=x.assignment_status==='accepted'?x.pickup_deadline_at:x.response_deadline_at;
          var contact=x.rider_whatsapp_number||x.rider_mobile_number||x.rider_phone||'No contact on file';
          return '<div class="ml-profile-row" style="align-items:flex-start"><div class="ico">🛵</div><div class="copy"><b>Order '+adminSafe(x.order_number||x.id)+'</b><span>'+adminSafe(x.vendor_name||'Vendor')+' · '+adminSafe(x.status)+' · '+adminSafe(x.assignment_status||'no active assignment')+'</span><small>Rider: '+adminSafe(rider)+' · Contact: '+adminSafe(contact)+'</small><small>Deadline: '+adminFormatDate(deadline)+' · Next search: '+adminFormatDate(x.next_auto_dispatch_at)+' · Automatic searches: '+Number(x.auto_dispatch_attempts||0)+'</small>'+
          (x.status==='assigned'?'<button class="ml-btn ml-btn-secondary" style="margin-top:8px" onclick="window.__ML_ADMIN_DISPATCH_REASSIGN(\''+adminSafe(x.id)+'\')">Release and find another rider</button>':'<button class="ml-btn ml-btn-primary" style="margin-top:8px" onclick="window.__ML_ADMIN_DISPATCH_SEARCH(\''+adminSafe(x.id)+'\')">Search for a rider now</button>')+
          '</div></div>';
        }).join('')+'</div>':'<div class="ml-empty"><b>No active rider dispatches</b><span>There are no orders currently assigned or waiting for a rider.</span></div>');
      root.innerHTML='<div class="ml-premium-home"><div class="ml-eyebrow">DELIVERY OPERATIONS</div><h3>Smart Rider Dispatcher</h3><p>Control rider reminders, response deadlines, pickup deadlines, automatic replacement and retry behaviour.</p>'+settingsHTML+queueHTML+'</div>';
    }catch(e){root.innerHTML='<div class="ml-empty"><b>Smart Rider Dispatcher unavailable</b><span>'+adminSafe(e.message||'Could not load dispatch controls.')+'</span><button class="ml-btn ml-btn-primary" style="margin-top:10px" onclick="window.__ML_ADMIN_DISPATCH()">Retry</button></div>';}
  }
  window.__ML_ADMIN_DISPATCH=adminSmartRiderDispatchView;
  window.__ML_ADMIN_DISPATCH_SAVE=async function(){
    var ids=['firstReminderSeconds','secondReminderSeconds','responseDeadlineSeconds','pickupReminderSeconds','pickupDeadlineSeconds','reassignDelaySeconds','retrySearchIntervalSeconds','maxAutoDispatchAttempts'];
    var payload={automationEnabled:!!document.getElementById('automationEnabled').checked,remindersEnabled:!!document.getElementById('remindersEnabled').checked,autoReassignEnabled:!!document.getElementById('autoReassignEnabled').checked,autoSearchEnabled:!!document.getElementById('autoSearchEnabled').checked};
    ids.forEach(function(id){payload[id]=Number(document.getElementById(id).value);});
    var button=document.getElementById('ml-dispatch-save');if(button){button.disabled=true;button.textContent='Saving…';}
    try{
      await adminRequest('/admin/smart-rider-dispatch/settings','PUT',payload);
      if(window.toast)window.toast('Smart Rider Dispatch settings saved and applied by the backend.','success');
      await adminSmartRiderDispatchView();
    }catch(e){if(window.toast)window.toast(e.message||'Could not save dispatch settings.','error');if(button){button.disabled=false;button.textContent='Save dispatch settings';}}
  };
  window.__ML_ADMIN_DISPATCH_SEARCH=async function(id){
    if(!window.confirm('Run an immediate manual rider search for this waiting order?'))return;
    try{
      var result=await adminRequest('/admin/smart-rider-dispatch/'+encodeURIComponent(id)+'/search','POST',{});
      if(window.toast)window.toast(result&&result.assigned?'A replacement rider has been assigned for acceptance.':'No eligible rider was found; the configured retry schedule remains active.','success');
      await adminSmartRiderDispatchView();
    }catch(e){if(window.toast)window.toast(e.message||'Could not search for a rider.','error');}
  };
  window.__ML_ADMIN_DISPATCH_REASSIGN=async function(id){
    if(!window.confirm('Release the currently assigned rider and ask MarketLink to find a replacement? This is only allowed before pickup.'))return;
    try{
      await adminRequest('/admin/smart-rider-dispatch/'+encodeURIComponent(id)+'/reassign','POST',{});
      if(window.toast)window.toast('Rider released. MarketLink has started the replacement search.','success');
      await adminSmartRiderDispatchView();
    }catch(e){if(window.toast)window.toast(e.message||'Could not reassign this delivery.','error');}
  };

  async function adminTwoFactorView(){
    var root=document.getElementById('adash-body');if(!root)return;
    root.innerHTML='<div class="ml-premium-home"><div class="ml-hero-title">Two-Factor Authenticator</div><p>Loading your administrator security settings…</p></div>';
    try{
      var response=await ML_API.auth.adminTotpStatus(),status=response&&response.data||{};
      function paintSetup(setup){
        root.innerHTML='<div class="ml-premium-home"><div class="ml-section-head"><div><div class="ml-eyebrow">ADMIN ACCOUNT SECURITY</div><h3>Two-Factor Authenticator</h3></div><span class="ml-admin-live">Setup pending</span></div>'+
          '<div class="ml-profile-card" style="padding:18px;margin-top:14px"><b>Connect your authenticator app</b><p style="margin:8px 0;color:var(--mu)">Scan this QR code using Google Authenticator, Microsoft Authenticator, or another app that supports time-based one-time passwords (TOTP). The code refreshes every 30 seconds.</p>'+
          '<div id="ml-admin-totp-qr" style="width:220px;height:220px;background:#fff;padding:10px;border-radius:12px;margin:16px auto;display:flex;align-items:center;justify-content:center"></div>'+
          '<p style="font-size:12px;color:var(--mu)">If scanning is unavailable, enter this setup key manually:</p><code style="display:block;overflow-wrap:anywhere;background:#f1f5f9;color:#102a43;padding:12px;border-radius:8px;margin:8px 0;font-weight:700">'+adminSafe(setup.secret)+'</code>'+
          '<label for="ml-admin-totp-enable-code" style="display:block;margin-top:14px;font-weight:700">6-digit authenticator code</label><input id="ml-admin-totp-enable-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" style="width:100%;padding:13px;border:1px solid #cbd5e1;border-radius:10px;margin:7px 0 12px;font-size:20px;letter-spacing:6px;text-align:center" placeholder="000000">'+
          '<button type="button" class="ml-btn ml-btn-primary" id="ml-admin-totp-enable">Verify and enable</button><p style="font-size:11px;color:var(--mu);margin-top:10px">Two-factor stays OFF until the first code is verified. Keep your authenticator app available before enabling.</p></div></div>';
        var qr=document.getElementById('ml-admin-totp-qr');
        function drawQr(){try{if(window.QRCode&&qr)new window.QRCode(qr,{text:setup.otpauthUrl,width:200,height:200,colorDark:'#102a43',colorLight:'#ffffff',correctLevel:window.QRCode.CorrectLevel.M});}catch(e){if(qr)qr.textContent='QR could not be rendered. Use the setup key above.';}}
        if(window.QRCode)drawQr();else{
          var script=document.createElement('script');script.src='https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';script.onload=drawQr;script.onerror=function(){if(qr)qr.textContent='QR library unavailable. Use the setup key above.';};document.head.appendChild(script);
        }
        document.getElementById('ml-admin-totp-enable').addEventListener('click',async function(){
          var code=String(document.getElementById('ml-admin-totp-enable-code').value||'').replace(/\s/g,'');
          if(!/^\d{6}$/.test(code)){if(window.toast)window.toast('Enter the current 6-digit authenticator code.','error');return;}
          this.disabled=true;this.textContent='Verifying…';
          try{await ML_API.auth.enableAdminTotp(code);if(window.toast)window.toast('Two-factor authentication enabled.','success');await adminTwoFactorView();}
          catch(error){if(window.toast)window.toast(error.error||error.message||'Could not enable authenticator.','error');this.disabled=false;this.textContent='Verify and enable';}
        });
      }
      if(status.enabled){
        root.innerHTML='<div class="ml-premium-home"><div class="ml-eyebrow">ADMIN ACCOUNT SECURITY</div><h3>Two-Factor Authenticator</h3><div class="ml-profile-card" style="padding:18px;margin-top:14px"><div style="font-size:34px">🔐</div><b>Authenticator protection is ON</b><p style="color:var(--mu);margin:8px 0 14px">Admin login and sensitive COD remittance approvals require a current code from your authenticator app. Your Admin PIN remains the active method whenever two-factor is disabled.</p><button type="button" role="switch" aria-checked="true" class="ml-btn ml-btn-secondary" id="ml-admin-totp-disable">Two-Factor: ON · Turn off</button></div></div>';
        document.getElementById('ml-admin-totp-disable').addEventListener('click',async function(){
          if(!window.confirm('Turn off authenticator protection? Admin login and financial approvals will return to the 4-digit PIN requirement.'))return;
          var pin=window.prompt('Enter your 4-digit Admin PIN to disable two-factor authentication:');if(pin===null)return;
          var code=window.prompt('Enter the current 6-digit authenticator code:');if(code===null)return;
          try{await ML_API.auth.disableAdminTotp(String(pin).trim(),String(code).trim());if(window.toast)window.toast('Two-factor authentication disabled. PIN protection remains active.','success');await adminTwoFactorView();}
          catch(error){if(window.toast)window.toast(error.error||error.message||'Could not disable authenticator.','error');}
        });
      }else{
        root.innerHTML='<div class="ml-premium-home"><div class="ml-eyebrow">ADMIN ACCOUNT SECURITY</div><h3>Two-Factor Authenticator</h3><div class="ml-profile-card" style="padding:18px;margin-top:14px"><div style="font-size:34px">🔐</div><b>Authenticator protection is OFF</b><p style="color:var(--mu);margin:8px 0 14px">Your existing 4-digit Admin PIN remains the active sign-in and financial approval method. Enabling this feature adds authenticator verification to Admin login and sensitive money approvals.</p><button type="button" role="switch" aria-checked="false" class="ml-btn ml-btn-primary" id="ml-admin-totp-start">Two-Factor: OFF · Enable authenticator</button></div></div>';
        document.getElementById('ml-admin-totp-start').addEventListener('click',async function(){
          var pin=window.prompt('Enter your 4-digit Admin PIN to begin authenticator setup:');if(pin===null)return;
          if(!/^\d{4}$/.test(String(pin).trim())){if(window.toast)window.toast('Enter your 4-digit Admin PIN.','error');return;}
          this.disabled=true;this.textContent='Preparing secure setup…';
          try{var setupResponse=await ML_API.auth.beginAdminTotpSetup(String(pin).trim()),setup=setupResponse&&setupResponse.data||{};if(!setup.secret||!setup.otpauthUrl)throw new Error('The server did not return a valid authenticator setup.');paintSetup(setup);}
          catch(error){if(window.toast)window.toast(error.error||error.message||'Could not start authenticator setup.','error');this.disabled=false;this.textContent='Two-Factor: OFF · Enable authenticator';}
        });
      }
    }catch(error){root.innerHTML='<div class="ml-empty"><b>Authenticator settings unavailable</b><span>'+adminSafe(error.error||error.message||'Could not load two-factor status.')+'</span></div>';}
  }


  function adminCurrentRoles() {
    var state = window.S || {};
    return Array.isArray(state.roles) ? state.roles.map(function (role) { return String(role).toLowerCase(); }) : [];
  }
  function adminIsModeratorOnly() {
    var roles = adminCurrentRoles();
    return roles.indexOf('moderator') !== -1 && roles.indexOf('admin') === -1 && roles.indexOf('super_admin') === -1;
  }
  async function adminModeratorReviewView(kind) {
    var root = document.getElementById('adash-body');
    if (!root) return;
    kind = kind === 'rider' ? 'rider' : 'vendor';
    var label = kind === 'rider' ? 'Rider' : 'Vendor';
    root.innerHTML = '<div class="ml-premium-home"><div class="ml-eyebrow">READ-ONLY CREDENTIAL REVIEW</div><h3>' + label + ' applications</h3><p>Loading authorised applications…</p></div>';
    try {
      var result = await adminRequest('/' + (kind === 'rider' ? 'riders' : 'vendors') + '/admin/applications?page=1&limit=50&kycStatus=pending', 'GET') || {};
      var rows = Array.isArray(result.items) ? result.items : Array.isArray(result.data) ? result.data : [];
      function field(name, value) {
        if (value === null || value === undefined || String(value).trim() === '') return '';
        return '<div style="display:flex;gap:10px;padding:6px 0;border-bottom:1px solid var(--bd)"><b style="flex:0 0 118px;color:var(--mu);font-size:11px">' + adminSafe(name) + '</b><span style="min-width:0;overflow-wrap:anywhere;font-size:12px">' + adminSafe(value) + '</span></div>';
      }
      function documentButton(url, name) {
        if (!url) return '<span style="color:var(--mu);font-size:11px"> ' + adminSafe(name) + ': not supplied</span>';
        return '<button type="button" class="ml-btn ml-btn-secondary" style="margin:4px 6px 0 0" data-review-url="' + adminSafe(url) + '" data-review-label="' + adminSafe(name) + '" onclick="window.__ML_MODERATOR_OPEN_DOC(this)">View ' + adminSafe(name) + '</button>';
      }
      var cards = rows.map(function (item) {
        var person = kind === 'vendor' ? (item.owner_name || item.full_name || 'Applicant') : (item.full_name || item.owner_name || 'Rider applicant');
        var details = kind === 'vendor'
          ? field('Applicant', person) + field('Account phone', item.owner_phone || item.phone) + field('Business', item.business_name) + field('Category', item.business_category) + field('Shop phone', item.business_phone) + field('Address', item.business_address) + field('National ID', item.national_id)
          : field('Applicant', person) + field('Phone', item.mobile_number || item.phone) + field('Address', item.address) + field('Vehicle', item.vehicle_type) + field('Plate number', item.plate_number) + field('Licence number', item.license_number) + field('Delivery zone', item.delivery_zone) + field('National ID', item.national_id);
        details += field('Correction status', item.kyc_correction_state || 'Not requested') + field('Admin note', item.kyc_notes || '');
        var docs = kind === 'vendor'
          ? documentButton(item.id_document_url, 'Identity document') + documentButton(item.shop_photo_url, 'Shop verification photo')
          : documentButton(item.id_document_url, 'Identity document') + documentButton(item.license_document_url, 'Driving licence') + documentButton(item.vehicle_photo_url, 'Vehicle verification photo');
        var id = item.user_id || item.id;
        return '<article class="ml-profile-card" style="padding:16px"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><b>' + adminSafe(kind === 'vendor' ? (item.business_name || person) : person) + '</b><small style="display:block;color:var(--mu);margin-top:4px">' + adminSafe(item.kyc_status || 'Pending review') + '</small></div><span class="badge" style="font-size:10px">Review only</span></div><div style="margin-top:10px">' + details + '</div><div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:12px">' + docs + '</div><div style="margin-top:14px"><button type="button" class="ml-btn ml-btn-secondary" onclick="window.__ML_MODERATOR_REQUEST_CORRECTION(\'' + adminSafe(kind) + '\',\'' + adminSafe(id) + '\')">Request correction</button></div></article>';
      }).join('');
      root.innerHTML = '<div class="ml-premium-home"><div class="ml-eyebrow">MODERATOR WORKSPACE</div><div class="ml-section-head"><div><h3>' + label + ' credential review</h3><p style="color:var(--mu);margin:5px 0">Inspect submitted information and documents. Moderators cannot approve or reject applications.</p></div><button class="ml-btn ml-btn-secondary" onclick="window.__ML_MODERATOR_REFRESH(\'' + kind + '\')">Refresh</button></div><div class="ml-stat-grid"><div class="ml-stat"><div class="ml-stat-label">Applications awaiting review</div><div class="ml-stat-value">' + rows.length + '</div></div><div class="ml-stat"><div class="ml-stat-label">Decision permissions</div><div class="ml-stat-value" style="font-size:16px">Read-only</div></div></div><div style="display:grid;gap:12px;margin-top:14px">' + (cards || '<div class="ml-empty"><b>No ' + label.toLowerCase() + ' applications awaiting review</b><span>New pending applications will appear here.</span></div>') + '</div></div>';
    } catch (error) {
      root.innerHTML = '<div class="ml-empty"><b>Application queue unavailable</b><span>' + adminSafe(error.message || 'Could not load authorised applications.') + '</span><button class="ml-btn ml-btn-secondary" style="margin-top:10px" onclick="window.__ML_MODERATOR_REFRESH(\'' + kind + '\')">Retry</button></div>';
    }
  }
  window.__ML_MODERATOR_REFRESH = adminModeratorReviewView;
  window.__ML_MODERATOR_OPEN_DOC = function (button) {
    if (!button || !button.dataset.reviewUrl) return;
    var api = window.ML_Premium || {};
    if (typeof api.viewApplicationDocument !== 'function') { if (window.toast) window.toast('Secure document viewer is unavailable.', 'error'); return; }
    api.viewApplicationDocument(button.dataset.reviewUrl, button.dataset.reviewLabel || 'Application document');
  };
  window.__ML_MODERATOR_REQUEST_CORRECTION = async function (kind, id) {
    var choices = kind === 'vendor'
      ? [{key:'id_document_url',label:'Identity document'},{key:'shop_photo_url',label:'Shop verification photo'}]
      : [{key:'id_document_url',label:'Identity document'},{key:'license_document_url',label:'Driving licence'},{key:'vehicle_photo_url',label:'Vehicle verification photo'}];
    var selection = window.prompt('Enter the numbers of documents to replace, separated by commas:\n' + choices.map(function (item, index) { return (index + 1) + '. ' + item.label; }).join('\n') + '\nLeave blank to request all listed documents.');
    if (selection === null) return;
    var required = selection.trim() ? selection.split(',').map(function (value) { var index = Number(value.trim()) - 1; return Number.isInteger(index) && choices[index] ? choices[index].key : null; }).filter(Boolean) : choices.map(function (item) { return item.key; });
    if (!required.length || new Set(required).size !== required.length) { if (window.toast) window.toast('Choose valid, unique document numbers.', 'error'); return; }
    var message = window.prompt('Explain clearly what the applicant must correct or upload:');
    if (!message || !message.trim()) return;
    try {
      await adminRequest('/' + (kind === 'rider' ? 'riders' : 'vendors') + '/' + encodeURIComponent(id) + '/request-correction', 'POST', {message:message.trim(), requiredDocuments:required});
      if (window.toast) window.toast('Correction request sent. No approval decision was made.', 'success');
      await adminModeratorReviewView(kind);
    } catch (error) {
      if (window.toast) window.toast(error.message || 'Could not send the correction request.', 'error');
    }
  };
  function applyAdminRoleWorkspace(shell) {
    if (!shell || !adminIsModeratorOnly()) return;
    var nav = shell.querySelector('.ml-admin-nav');
    var drawer = shell.querySelector('.ml-admin-drawer-links');
    var mobile = shell.querySelector('.ml-admin-mobilebar');
    var links = '<button data-ml-admin-route="moderatorVendors" class="is-active"><span>🏪</span>Vendor credential review</button><button data-ml-admin-route="moderatorRiders"><span>🛵</span>Rider credential review</button>';
    if (nav) nav.innerHTML = '<div class="ml-admin-side-label">REVIEW WORKSPACE</div>' + links;
    if (drawer) drawer.innerHTML = links;
    if (mobile) mobile.innerHTML = '<button data-ml-admin-route="moderatorVendors" class="is-active"><b>🏪</b><span>Vendors</span></button><button data-ml-admin-route="moderatorRiders"><b>🛵</b><span>Riders</span></button><button id="ml-admin-more"><b>🧭</b><span>Menu</span></button>';
    var title = shell.querySelector('.ml-admin-pagehead h1');
    var subtitle = shell.querySelector('.ml-admin-pagehead p');
    var crumb = shell.querySelector('.ml-admin-crumb b');
    var refresh = shell.querySelector('#ml-admin-refresh');
    if (title) title.textContent = 'Moderator review';
    if (subtitle) subtitle.textContent = 'Review vendor and rider credentials and request corrections.';
    if (crumb) crumb.textContent = '/ Moderator workspace';
    if (refresh) refresh.style.display = 'none';
    var drawerFoot = shell.querySelector('.ml-admin-drawer-foot');
    if (drawerFoot) drawerFoot.textContent = 'Read-only credential review · Royal FinTech Company';
  }


  var adminCategoryRows = [];
  var adminCategoryFilter = 'all';
  var adminCategorySearch = '';
  function adminCategoryField(value, max, type) {
    return '<input class="inp" type="' + (type || 'text') + '" maxlength="' + max + '" value="' + adminSafe(value == null ? '' : value) + '" style="display:block;width:100%;margin-top:5px">';
  }
  async function adminCategoryManagementView() {
    var root = document.getElementById('adash-body'); if (!root) return;
    root.innerHTML = '<div class="ml-premium-home"><h3>Product categories</h3><p>Loading the live category catalogue…</p></div>';
    try {
      var params = new URLSearchParams({page:'1',limit:'200',includeInactive:'true'});
      if (adminCategorySearch) params.set('search', adminCategorySearch);
      var result = await adminRequest('/categories/admin/list?' + params.toString(), 'GET');
      adminCategoryRows = Array.isArray(result) ? result : (result && Array.isArray(result.items) ? result.items : []);
      var rows = adminCategoryFilter === 'all' ? adminCategoryRows : adminCategoryRows.filter(function(row) {
        return adminCategoryFilter === 'active' ? row.is_active === true : row.is_active !== true;
      });
      var filters = [['all','All categories'],['active','Active'],['inactive','Inactive']];
      var filterHtml = filters.map(function(item) {
        return '<button type="button" class="ml-btn ' + (adminCategoryFilter === item[0] ? 'ml-btn-primary' : 'ml-btn-secondary') + '" onclick="window.__ML_ADMIN_CATEGORY_FILTER(\'' + item[0] + '\')">' + item[1] + '</button>';
      }).join('');
      var cards = rows.map(function(row) {
        var id = String(row.id);
        return '<article class="ml-profile-card" style="padding:14px;margin:10px 0">' +
          '<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">' +
          (row.image_url ? '<img src="' + adminSafe(row.image_url) + '" alt="" loading="lazy" style="width:58px;height:58px;object-fit:cover;border-radius:12px" onerror="this.style.display=\'none\'">' : '<span style="font-size:28px">' + adminSafe(row.icon || '🗂️') + '</span>') +
          '<div style="flex:1;min-width:150px"><b>' + adminSafe(row.name) + '</b><small style="display:block;color:var(--mu)">' + adminSafe(row.slug || '') + ' · ID ' + adminSafe(id) + '</small><small style="color:var(--mu)">' + adminSafe(row.parent_name || 'Top-level category') + ' · Order ' + Number(row.sort_order || 0) + '</small></div>' +
          '<span class="ml-access-assigned">' + (row.is_active ? 'Active' : 'Inactive') + '</span>' +
          '<button type="button" class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_CATEGORY_EDIT(\'' + adminSafe(id) + '\')">Edit</button>' +
          '<button type="button" class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_CATEGORY_AUDIT(\'' + adminSafe(id) + '\')">History</button></div></article>';
      }).join('');
      root.innerHTML = '<div class="ml-premium-home"><div class="ml-eyebrow">CATALOGUE MANAGEMENT</div>' +
        '<div class="ml-section-head"><div><h3>Product categories</h3><p style="color:var(--mu)">Correct category details while preserving existing category IDs, slugs and product assignments.</p></div><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_CATEGORIES()">↻ Refresh</button></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0"><input id="ml-admin-category-search" class="inp" placeholder="Search categories…" value="' + adminSafe(adminCategorySearch) + '" style="flex:1;min-width:180px"><button class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_CATEGORY_SEARCH()">Search</button>' + filterHtml + '</div>' +
        '<div class="ml-wallet-note" style="padding:12px;margin:10px 0">Edits are recorded in the category audit log. This workspace does not delete categories, reorder the 22-category atlas, or change product assignments automatically.</div>' +
        (cards || '<div class="ml-empty"><b>No matching categories</b><span>Try another search or filter.</span></div>') +
        '<div id="ml-admin-category-editor"></div></div>';
    } catch (error) {
      root.innerHTML = '<div class="ml-empty"><b>Category catalogue unavailable</b><span>' + adminSafe(error.message || 'Could not load categories.') + '</span><button class="ml-btn ml-btn-primary" style="margin-top:10px" onclick="window.__ML_ADMIN_CATEGORIES()">Retry</button></div>';
    }
  }
  window.__ML_ADMIN_CATEGORIES = adminCategoryManagementView;
  window.__ML_ADMIN_CATEGORY_FILTER = function(value) { adminCategoryFilter = value; return adminCategoryManagementView(); };
  window.__ML_ADMIN_CATEGORY_SEARCH = function() {
    adminCategorySearch = String((document.getElementById('ml-admin-category-search') || {}).value || '').trim();
    return adminCategoryManagementView();
  };
  window.__ML_ADMIN_CATEGORY_EDIT = function(id) {
    var row = adminCategoryRows.find(function(item) { return String(item.id) === String(id); });
    var editor = document.getElementById('ml-admin-category-editor'); if (!row || !editor) return;
    var roots = adminCategoryRows.filter(function(item) { return !item.parent_id && String(item.id) !== String(row.id); });
    var parentOptions = '<option value="">Top-level category</option>' + roots.map(function(item) {
      return '<option value="' + adminSafe(item.id) + '"' + (String(row.parent_id || '') === String(item.id) ? ' selected' : '') + '>' + adminSafe(item.name) + '</option>';
    }).join('');
    editor.innerHTML = '<section class="ml-profile-card" style="padding:16px;margin:14px 0"><div class="ml-section-head"><h3>Edit ' + adminSafe(row.name) + '</h3><button class="ml-btn ml-btn-secondary" onclick="document.getElementById(\'ml-admin-category-editor\').innerHTML=\'\'">Close</button></div>' +
      '<form id="ml-admin-category-form" onsubmit="return false" data-category-id="' + adminSafe(row.id) + '">' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px">' +
      '<label>Category name' + adminCategoryField(row.name,100) + '</label>' +
      '<label>Icon / emoji' + adminCategoryField(row.icon,20) + '</label>' +
      '<label>Parent category<select class="inp" data-field="parentId" style="display:block;width:100%;margin-top:5px">' + parentOptions + '</select></label>' +
      '<label>Display order' + adminCategoryField(row.sort_order,10,'number') + '</label>' +
      '<label>Artwork image URL' + adminCategoryField(row.image_url,2000,'url') + '</label>' +
      '<label>Meta title' + adminCategoryField(row.meta_title,150) + '</label>' +
      '</div><label style="display:block;margin-top:12px">Description<textarea class="inp" maxlength="500" data-field="description" style="display:block;width:100%;margin-top:5px">' + adminSafe(row.description || '') + '</textarea></label>' +
      '<label style="display:block;margin-top:12px">Meta description<textarea class="inp" maxlength="300" data-field="metaDescription" style="display:block;width:100%;margin-top:5px">' + adminSafe(row.meta_description || '') + '</textarea></label>' +
      '<label style="display:flex;align-items:center;gap:8px;margin:12px 0"><input type="checkbox" data-field="isActive"' + (row.is_active ? ' checked' : '') + '> Category is active</label>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="ml-btn ml-btn-primary" onclick="window.__ML_ADMIN_CATEGORY_SAVE(this.closest(\'form\'))">Save category corrections</button><button type="button" class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_CATEGORY_AUDIT(\'' + adminSafe(row.id) + '\')">View audit history</button></div>' +
      '<small style="display:block;color:var(--mu);margin-top:10px">Category ID and slug are preserved unless the name changes (the API regenerates the slug). Existing product links are not reassigned.</small></form></section>';
    editor.scrollIntoView({behavior:'smooth',block:'nearest'});
  };
  window.__ML_ADMIN_CATEGORY_SAVE = async function(form) {
    if (!form) return;
    var id = form.getAttribute('data-category-id');
    var fields = form.querySelectorAll('input,textarea,select');
    var values = {};
    fields.forEach(function(field) {
      var label = field.getAttribute('data-field');
      if (label) values[label] = field.type === 'checkbox' ? field.checked : field.value;
    });
    var inputs = form.querySelectorAll('input');
    if (inputs[0]) values.name = inputs[0].value.trim();
    if (inputs[1]) values.icon = inputs[1].value.trim();
    if (inputs[2]) values.sortOrder = Number(inputs[2].value);
    if (inputs[3]) values.imageUrl = inputs[3].value.trim() || null;
    if (inputs[4]) values.metaTitle = inputs[4].value.trim() || null;
    if (!values.name) { if (window.toast) window.toast('Category name is required.','error'); return; }
    if (!Number.isInteger(values.sortOrder) || values.sortOrder < 0) { if (window.toast) window.toast('Display order must be a whole number of zero or higher.','error'); return; }
    values.parentId = values.parentId ? Number(values.parentId) : null;
    if (!window.confirm('Save these category corrections? The changes will be recorded in the Admin audit history.')) return;
    try {
      await adminRequest('/categories/' + encodeURIComponent(id), 'PUT', values);
      if (window.toast) window.toast('Category corrections saved and audit logged.','success');
      await adminCategoryManagementView();
    } catch (error) {
      if (window.toast) window.toast(error.message || 'Could not save category corrections.','error');
    }
  };
  window.__ML_ADMIN_CATEGORY_AUDIT = async function(id) {
    var editor = document.getElementById('ml-admin-category-editor');
    if (!editor) return;
    try {
      var rows = await adminRequest('/categories/' + encodeURIComponent(id) + '/audit?page=1&limit=20','GET');
      rows = Array.isArray(rows) ? rows : [];
      editor.innerHTML = '<section class="ml-profile-card" style="padding:14px;margin:12px 0"><div class="ml-section-head"><h3>Category audit history · #' + adminSafe(id) + '</h3><button class="ml-btn ml-btn-secondary" onclick="window.__ML_ADMIN_CATEGORY_EDIT(\'' + adminSafe(id) + '\')">Back to edit</button></div>' +
        (rows.length ? rows.map(function(item) { return '<div class="ml-profile-row"><div class="ico">🛡️</div><div class="copy"><b>' + adminSafe(item.action || 'Category update') + '</b><span>' + adminSafe(item.actor_name || item.actor_id || 'Administrator') + ' · ' + adminSafe(item.actor_role || '') + '</span><small>' + adminSafe(item.created_at ? new Date(item.created_at).toLocaleString() : '') + '</small></div></div>'; }).join('') : '<div class="ml-empty"><b>No history entries</b><span>No category audit entries were returned.</span></div>') + '</section>';
    } catch (error) {
      editor.innerHTML = '<div class="ml-empty"><b>Audit history unavailable</b><span>' + adminSafe(error.message || 'Could not load category history.') + '</span></div>';
    }
  };

  var mlAdminActiveRoute = 'overview';
  var mlAdminRouteTitles = {
    overview:'Overview',moderatorVendors:'Vendor credential review',moderatorRiders:'Rider credential review',
    dispatch:'Smart Rider Dispatcher',approvals:'Application & product approvals',credentialVerification:'Credential verification',
    audit:'Audit trail',support:'Support desk',chat:'Customer chat',communications:'Communications',crm:'CRM directory',
    access:'Staff & access',security:'Two-Factor Authenticator',settings:'System settings',vendors:'Vendor approvals',
    riders:'Rider approvals',promotions:'Promotions',affiliates:'Affiliate partners',affiliateApplications:'Affiliate Marketer KYC',
    reviews:'Reviews & ratings',analytics:'Analytics',revenue:'Revenue reports',payouts:'Withdrawals',
    reconciliation:'Financial reconciliation',commission:'Commission control',pricing:'Pricing & overrides',categories:'Product categories',
    ledger:'DAHA ledger',exceptions:'Payment exceptions',users:'Users',ai:'AI operations'
  };
  function adminRouteAction(key) {
    var api = window.ML_Premium || {};
    var actions = {
      overview: function () { if (adminIsModeratorOnly()) return adminModeratorReviewView('vendor'); if (typeof api.adminRefresh !== 'function') throw new Error('The Admin overview module is not ready. Reload the Admin portal and try again.'); return api.adminRefresh(); },
      moderatorVendors: function () { return adminModeratorReviewView('vendor'); },
      moderatorRiders: function () { return adminModeratorReviewView('rider'); },
      dispatch: adminSmartRiderDispatchView, approvals: adminApprovalControlsView,
      credentialVerification: adminCredentialVerificationView, audit: adminAuditView,
      support: adminSupportQueue, chat: adminChatView, communications: adminCampaignView,
      crm: adminCrmView, access: adminAccessManagement, security: adminTwoFactorView,
      settings: adminSettingsView,
      vendors: function () { if (typeof api.adminApprovals !== 'function') throw new Error('Vendor approval module is unavailable. Reload the Admin portal and try again.'); return api.adminApprovals('vendor'); },
      riders: function () { if (typeof api.adminApprovals !== 'function') throw new Error('Rider approval module is unavailable. Reload the Admin portal and try again.'); return api.adminApprovals('rider'); },
      promotions: adminPromotionsView, affiliates: adminAffiliateDirectory,
      affiliateApplications: adminAffiliateMarketerQueue, reviews: adminReviewsView,
      analytics: function () { if (typeof api.refreshAdminAnalytics !== 'function') throw new Error('Analytics module is unavailable. Reload the Admin portal and try again.'); return api.refreshAdminAnalytics(); },
      revenue: function () { if (typeof api.refreshAdminRevenue !== 'function') throw new Error('Revenue reports module is unavailable. Reload the Admin portal and try again.'); return api.refreshAdminRevenue(); },
      payouts: function () { if (typeof api.refreshAdminPayouts !== 'function') throw new Error('Withdrawals module is unavailable. Reload the Admin portal and try again.'); return api.refreshAdminPayouts(); },
      reconciliation: function () { if (typeof api.refreshFinancialReconciliation !== 'function') throw new Error('Financial reconciliation module is unavailable. Reload the Admin portal and try again.'); return api.refreshFinancialReconciliation(); },
      commission: adminCommissionSettingsView, pricing: adminPricingManagementView, categories: adminCategoryManagementView,
      ledger: function () { if (typeof api.refreshAdminTransactions !== 'function') throw new Error('DAHA ledger module is unavailable. Reload the Admin portal and try again.'); return api.refreshAdminTransactions(1); },
      exceptions: function () { if (typeof api.refreshAdminFailedPayments !== 'function') throw new Error('Payment exceptions module is unavailable. Reload the Admin portal and try again.'); return api.refreshAdminFailedPayments(1); },
      users: function () { if (typeof api.adminUsers !== 'function') throw new Error('User directory module is unavailable. Reload the Admin portal and try again.'); return api.adminUsers(); },
      ai: adminAiTrainingView
    };
    if (adminIsModeratorOnly() && key !== 'moderatorVendors' && key !== 'moderatorRiders' && key !== 'overview') {
      throw new Error('This page is restricted to authorised administrators.');
    }
    if (typeof actions[key] !== 'function') throw new Error('This Admin page is not available in the current release.');
    return actions[key]();
  }
  async function adminNavigate(key) {
    var root = document.getElementById('adash-body');
    var title = mlAdminRouteTitles[key] || 'Admin workspace';
    mlAdminActiveRoute = key;
    document.querySelectorAll('[data-ml-admin-route]').forEach(function (el) {
      var active = el.getAttribute('data-ml-admin-route') === key;
      el.classList.toggle('is-active', active);
      el.setAttribute('aria-current', active ? 'page' : 'false');
    });
    var heading = document.querySelector('#ml-admin-workspace .ml-admin-pagehead h1');
    var crumb = document.querySelector('#ml-admin-workspace .ml-admin-crumb b');
    if (heading) heading.textContent = title;
    if (crumb) crumb.textContent = '/ ' + title;
    var drawer = document.getElementById('ml-admin-drawer');
    if (drawer) drawer.classList.remove('is-open');
    if (root) root.innerHTML = '<div class="ml-premium-home"><div class="ml-eyebrow">MARKETLINK ADMINISTRATION</div><h3>' + adminSafe(title) + '</h3><p role="status" aria-live="polite">Loading this page from the MarketLink production services…</p><div class="ml-loading" aria-hidden="true"></div></div>';
    try {
      await Promise.resolve().then(function () { return adminRouteAction(key); });
    } catch (error) {
      if (root && mlAdminActiveRoute === key) {
        var message = String(error && (error.message || error.error) || 'The page could not be loaded.');
        root.innerHTML = '<div class="ml-premium-home"><div class="ml-empty" role="alert"><b>' + adminSafe(title) + ' could not load</b><span>' + adminSafe(message) + '</span><button type="button" class="ml-btn ml-btn-primary" style="margin-top:12px" onclick="window.__ML_ADMIN_RETRY_ROUTE()">Retry page</button></div></div>';
      }
      if (window.console && console.error) console.error('[MarketLink Admin] Page load failed (' + key + '):', error);
      if (typeof window.toast === 'function') window.toast((error && error.message) || (title + ' could not load.'), 'error');
      return false;
    }
    return true;
  }
  window.__ML_ADMIN_RETRY_ROUTE = function () { return adminNavigate(mlAdminActiveRoute || 'overview'); };

  function applyAdminTheme(){
    var root=document.getElementById('ml-admin-workspace');if(!root)return;
    var theme='light';try{theme=localStorage.getItem('ml_admin_theme')||'light';}catch(e){}
    root.classList.toggle('ml-admin-dark',theme==='dark');
    var toggle=document.getElementById('ml-admin-theme-toggle');
    if(toggle){toggle.setAttribute('aria-pressed',theme==='dark'?'true':'false');toggle.querySelector('.ml-admin-theme-icon').textContent=theme==='dark'?'☾':'☀';toggle.querySelector('.ml-admin-theme-label').textContent=theme==='dark'?'Dark mode':'Daylight mode';}
    document.documentElement.style.colorScheme=theme==='dark'?'dark':'light';
  }
  function toggleAdminTheme(){
    var root=document.getElementById('ml-admin-workspace');if(!root)return;
    var next=root.classList.contains('ml-admin-dark')?'light':'dark';
    try{localStorage.setItem('ml_admin_theme',next);}catch(e){}
    root.classList.toggle('ml-admin-dark',next==='dark');applyAdminTheme();
  }

  function installAdminWorkspaceEvents(shell) {
    if (!shell || shell.getAttribute('data-ml-admin-events') === '1') return;
    shell.setAttribute('data-ml-admin-events', '1');
    shell.addEventListener('click', function (event) {
      var target = event.target && event.target.nodeType === 1 ? event.target : (event.target && event.target.parentElement);
      if (!target || typeof target.closest !== 'function') return;
      if (target.closest('#ml-admin-drawer-brand') || target.closest('#ml-admin-drawer-close')) {
        var drawer = document.getElementById('ml-admin-drawer');
        if (drawer) drawer.classList.remove('is-open');
        return;
      }
      if (target.closest('#ml-admin-theme-toggle')) { toggleAdminTheme(); return; }
      if (target.id === 'ml-admin-drawer') { target.classList.remove('is-open'); return; }
      var route = target.closest('[data-ml-admin-route]');
      if (route) { adminNavigate(route.getAttribute('data-ml-admin-route')); return; }
      if (target.closest('#ml-admin-menu') || target.closest('#ml-admin-more')) {
        var drawerToOpen = document.getElementById('ml-admin-drawer');
        if (drawerToOpen) drawerToOpen.classList.add('is-open');
        return;
      }
      if (target.closest('#ml-admin-refresh')) {
        var refreshButton = document.getElementById('ml-admin-refresh');
        if (refreshButton) { refreshButton.disabled = true; refreshButton.textContent = 'Refreshing…'; }
        adminNavigate('overview');
        window.setTimeout(function () {
          var current = document.getElementById('ml-admin-refresh');
          if (current) { current.disabled = false; current.innerHTML = '↻ <span>Refresh</span>'; }
        }, 900);
        return;
      }
      if (target.closest('#ml-admin-signout') && typeof window.adminLogout === 'function') window.adminLogout();
    });
  }

  function ensureAdminWorkspace() {
    var tab = document.getElementById('tab-admindash');
    var body = document.getElementById('adash-body');
    if (!tab || !body) return;
    var mounted = document.getElementById('ml-admin-workspace');
    if (mounted) {
      installAdminWorkspaceEvents(mounted);
      var mountedContent = mounted.querySelector('#ml-admin-content');
      if (mountedContent && body.parentNode !== mountedContent) mountedContent.appendChild(body);
      applyAdminRoleWorkspace(mounted);
      applyAdminTheme();
      tab.setAttribute('data-ml-admin-workspace', '1');
      tab.style.cssText = 'display:block!important;position:relative!important;inset:auto!important;float:none!important;clear:both!important;left:0!important;right:auto!important;transform:none!important;width:100%!important;min-width:0!important;max-width:100%!important;box-sizing:border-box!important;margin:0!important;padding:0!important;height:auto!important;min-height:100vh!important;max-height:none!important;overflow:visible!important;overflow-y:visible!important;background:#f3f6fa;';
      body.style.cssText = 'display:block!important;position:relative!important;left:auto!important;right:auto!important;transform:none!important;float:none!important;width:100%!important;min-width:0!important;max-width:100%!important;margin:0!important;padding:clamp(14px,2.4vw,30px)!important;box-sizing:border-box!important;height:auto!important;min-height:55vh!important;max-height:none!important;overflow:visible!important;overflow-x:hidden!important;';
      return;
    }
    // Recover from a stale marker left by an interrupted/older mount.
    tab.removeAttribute('data-ml-admin-workspace');
    tab.setAttribute('data-ml-admin-workspace', '1');
    tab.style.cssText = 'display:block!important;position:relative!important;inset:auto!important;float:none!important;clear:both!important;left:0!important;right:auto!important;transform:none!important;width:100%!important;min-width:0!important;max-width:100%!important;box-sizing:border-box!important;margin:0!important;padding:0!important;height:auto!important;min-height:100vh!important;max-height:none!important;overflow:visible!important;overflow-y:visible!important;background:#f3f6fa;';
    var shell = document.createElement('div');
    shell.id = 'ml-admin-workspace';
    shell.innerHTML =
      '<aside class="ml-admin-sidebar"><div class="ml-admin-side-brand"><img src="./assets/marketlink-logo.png" alt="MarketLink" onerror="this.onerror=null;this.src=\'https://marketlink-gambia-frontend.onrender.com/assets/marketlink-logo.png\';"><div><b>MARKETLINK</b><span>ADMINISTRATION</span></div></div>' +
      '<div class="ml-admin-side-label">🧭 WORKSPACE</div>' +
      '<nav class="ml-admin-nav" aria-label="Admin navigation">' +
      '<button data-ml-admin-route="overview" class="is-active"><span>🏠</span>Overview</button>' +
      '<button data-ml-admin-route="vendors"><span>🏪</span>Vendor approvals</button>' +
      '<button data-ml-admin-route="riders"><span>🛵</span>Rider approvals</button>' +
      '<button data-ml-admin-route="approvals"><span>🛡️</span>Approval controls</button>' +
      '<button data-ml-admin-route="credentialVerification"><span>🪪</span>Credential verification</button>' +
      '<button data-ml-admin-route="dispatch"><span>⏱️</span>Smart Rider Dispatcher</button>' +
      '<button data-ml-admin-route="promotions"><span>🎯</span>Promotions</button>' +
      '<button data-ml-admin-route="affiliates"><span>🔗</span>Affiliate partners</button>' +
      '<button data-ml-admin-route="affiliateApplications"><span>🪪</span>Affiliate Marketer KYC</button>' +
      '<button data-ml-admin-route="reviews"><span>⭐</span>Reviews & ratings</button>' +
      '<div class="ml-admin-side-label">📈 INSIGHTS & FINANCE</div>' +
      '<button data-ml-admin-route="analytics"><span>📊</span>Analytics</button>' +
      '<button data-ml-admin-route="revenue"><span>💹</span>Revenue reports</button>' +
      '<button data-ml-admin-route="payouts"><span>💸</span>Withdrawals</button>' +
      '<button data-ml-admin-route="reconciliation"><span>🧾</span>Reconciliation</button>' +
      '<button data-ml-admin-route="commission"><span>⚖️</span>Commission control</button>' +
      '<button data-ml-admin-route="pricing"><span>🏷️</span>Pricing & overrides</button>' +
      '<button data-ml-admin-route="categories"><span>🗂️</span>Product categories</button>' +
      '<button data-ml-admin-route="ledger"><span>📒</span>DAHA ledger</button>' +
      '<button data-ml-admin-route="exceptions"><span>🚨</span>Payment exceptions</button>' +
      '<div class="ml-admin-side-label">🛠️ MANAGEMENT</div>' +
      '<button data-ml-admin-route="audit"><span>🕵️</span>Audit trail</button>' +
      '<button data-ml-admin-route="support"><span>🎧</span>Support desk</button>' +
      '<button data-ml-admin-route="chat"><span>💬</span>Customer chat</button>' +
      '<button data-ml-admin-route="communications"><span>📨</span>Communications</button>' +
      '<button data-ml-admin-route="crm"><span>👥</span>CRM directory</button>' +
      '<button data-ml-admin-route="access"><span>🛡️</span>Staff & access</button>' +
      '<button data-ml-admin-route="security"><span>🔐</span>Two-Factor Authenticator</button>' +
      '<button data-ml-admin-route="settings"><span>⚙️</span>System settings</button>' +
      '<button data-ml-admin-route="ai"><span>🤖</span>AI operations</button>' +
      '</nav><div class="ml-admin-side-foot"><span class="ml-admin-secure-dot"></span> Protected operations<br><small>Powered by Royal FinTech</small></div></aside>' +
      '<div class="ml-admin-main"><header class="ml-admin-topbar"><button id="ml-admin-menu" class="ml-admin-menu" aria-label="Open navigation">🧭</button><img class="ml-admin-top-logo" src="./assets/marketlink-logo.png" alt="MarketLink Gambia" onerror="this.onerror=null;this.src=\'https://marketlink-gambia-frontend.onrender.com/assets/marketlink-logo.png\';"><div class="ml-admin-crumb"><span>MarketLink</span><b>/ Admin workspace</b></div><div class="ml-admin-top-actions"><span class="ml-admin-live"><i></i> Production</span><button class="ml-admin-refresh" id="ml-admin-refresh">🔄 <span>Refresh</span></button><button class="ml-admin-signout" id="ml-admin-signout">🚪 Sign out</button></div></header>' +
      '<div class="ml-admin-pagehead"><div><div class="ml-admin-overline">ROYAL FINTECH · OPERATIONS</div><h1>Administration</h1><p>Monitor and manage the MarketLink marketplace.</p></div><div class="ml-admin-date" id="ml-admin-date"></div></div>' +
      '<main class="ml-admin-content" id="ml-admin-content"></main></div>' +
      '<div class="ml-admin-mobilebar"><button data-ml-admin-route="overview" class="is-active"><b>🏠</b><span>Home</span></button><button data-ml-admin-route="vendors"><b>🏪</b><span>Vendors</span></button><button data-ml-admin-route="analytics"><b>📊</b><span>Insights</span></button><button data-ml-admin-route="payouts"><b>💸</b><span>Finance</span></button><button id="ml-admin-more"><b>🧭</b><span>More</span></button></div>' +
      '<div id="ml-admin-drawer" class="ml-admin-drawer"><div class="ml-admin-drawer-panel"><div class="ml-admin-drawer-head"><button type="button" class="ml-admin-drawer-brand" id="ml-admin-drawer-brand" aria-label="Close menu"><img src="./assets/marketlink-logo.png" alt="MarketLink Gambia" onerror="this.onerror=null;this.src=\'https://marketlink-gambia-frontend.onrender.com/assets/marketlink-logo.png\';"><span><b>MARKETLINK</b><small>ADMINISTRATION</small></span></button><button id="ml-admin-drawer-close" aria-label="Close navigation">✖️</button></div><div class="ml-admin-theme-row"><span>🎨 Appearance</span><button type="button" id="ml-admin-theme-toggle" aria-pressed="false"><span class="ml-admin-theme-icon">☀</span><span class="ml-admin-theme-label">Daylight</span><i></i></button></div><div class="ml-admin-drawer-links"></div><div class="ml-admin-drawer-foot">Protected administrator access<br><b>Royal FinTech Company</b></div></div></div>';
    tab.insertBefore(shell, body);
    document.getElementById('ml-admin-content').appendChild(body);
    body.style.cssText = 'display:block!important;position:relative!important;left:auto!important;right:auto!important;transform:none!important;float:none!important;width:100%!important;min-width:0!important;max-width:100%!important;margin:0!important;padding:clamp(14px,2.4vw,30px)!important;box-sizing:border-box!important;height:auto!important;min-height:55vh!important;max-height:none!important;overflow:visible!important;overflow-x:hidden!important;';
    var nav = shell.querySelector('.ml-admin-nav');
    var drawerLinks = shell.querySelector('.ml-admin-drawer-links');
    drawerLinks.innerHTML = nav.innerHTML;
    applyAdminRoleWorkspace(shell);
    applyAdminTheme();
    installAdminWorkspaceEvents(shell);
    var date = document.getElementById('ml-admin-date');
    if (date) date.textContent = new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'2-digit',month:'short',year:'numeric'}).format(new Date());
    // The premium dashboard loader was started by switchTab('admindash').
    // Mounting the shell must not start another concurrent overview request.
    document.querySelectorAll('[data-ml-admin-route]').forEach(function (el) {
      var active = el.getAttribute('data-ml-admin-route') === 'overview';
      el.classList.toggle('is-active', active);
      el.setAttribute('aria-current', active ? 'page' : 'false');
    });
  }

  function installAdminWorkspaceStyles() {
    if (document.getElementById('ml-admin-workspace-style')) return;
    var css = document.createElement('style');
    css.id = 'ml-admin-workspace-style';
    css.textContent = [
      'html:has(#ml-admin-workspace),body:has(#ml-admin-workspace){width:100%!important;max-width:none!important;height:auto!important;min-height:100%!important;overflow-x:hidden!important;overflow-y:auto!important;overscroll-behavior-y:auto!important}',
      'body:has(#ml-admin-workspace) #app{display:block!important;position:relative!important;width:100%!important;max-width:none!important;height:auto!important;min-height:100dvh!important;max-height:none!important;margin:0!important;overflow:visible!important}',
      'body:has(#ml-admin-workspace) #app,body:has(#ml-admin-workspace) #scr-app,body:has(#ml-admin-workspace) #tab-admindash{display:block!important;position:relative!important;box-sizing:border-box!important;width:100%!important;min-width:0!important;max-width:100%!important;margin:0!important;padding:0!important;left:auto!important;right:auto!important;transform:none!important;float:none!important}',
      'body:has(#ml-admin-workspace) .ml-admin-main{display:block!important;position:relative!important;left:auto!important;right:auto!important;transform:none!important;float:none!important;width:100%!important;min-width:0!important;max-width:100%!important;margin:0!important;grid-column:auto!important;grid-row:1!important}',
      '#tab-admindash>#ml-admin-workspace{display:grid!important;grid-template-columns:252px minmax(0,1fr)!important;width:100%!important;min-width:0!important;max-width:100%!important;margin:0!important;box-sizing:border-box!important}',
      'body:has(#ml-admin-workspace) #scr-app{display:block!important;position:relative!important;inset:auto!important;width:100%!important;max-width:none!important;height:auto!important;min-height:100dvh!important;max-height:none!important;overflow:visible!important}',
      'body:has(#ml-admin-workspace) #scr-admin-login:not(.active){display:none!important;visibility:hidden!important;pointer-events:none!important}',
      '#tab-admindash{display:block!important;width:100%!important;height:auto!important;min-height:100dvh!important;max-height:none!important;overflow:visible!important;overflow-y:visible!important;overscroll-behavior-y:auto!important}',
      '#tab-admindash>#ml-admin-workspace{display:grid!important;min-height:100vh!important;height:auto!important;overflow:visible!important}',
      '#tab-admindash #ml-admin-content,#tab-admindash #adash-body{display:block!important;height:auto!important;min-height:55vh!important;max-height:none!important;overflow:visible!important;overflow-y:visible!important}',
      '#scr-app:has(#ml-admin-workspace),body:has(#ml-admin-workspace),html:has(#ml-admin-workspace){width:100%!important;max-width:none!important;height:auto!important;min-height:100vh!important;max-height:none!important;overflow-x:hidden!important;overflow-y:auto!important}',
      '#scr-app:has(#ml-admin-workspace){background:#f3f6fa!important;color:#14283a!important;min-height:100vh!important;height:auto!important;overflow:visible!important}',
      '#scr-admin-login #ml-admin-phone-slot .ml-gm-phone>span,#scr-admin-login .ml-admin-country{background:#fff!important;color:#142b3d!important;-webkit-text-fill-color:#142b3d!important;color-scheme:light!important}',
      'body.lm #scr-admin-login #ml-admin-phone-slot .ml-gm-phone>span,body.dark #scr-admin-login #ml-admin-phone-slot .ml-gm-phone>span,body.lm #scr-admin-login .ml-admin-country,body.dark #scr-admin-login .ml-admin-country{background:#fff!important;color:#142b3d!important;-webkit-text-fill-color:#142b3d!important;border-right:1px solid #d7e1e8!important;color-scheme:light!important}',
      '#ml-admin-workspace{--ink:#14283a;--muted:#718397;--line:#e2e9f0;--gold:#d6a43b;--teal:#147b78;display:grid;grid-template-columns:252px minmax(0,1fr);width:100vw!important;max-width:100vw!important;min-width:0!important;min-height:100vh;background:#f3f6fa;color:var(--ink);font-family:Inter,system-ui,-apple-system,sans-serif;box-sizing:border-box!important}',
      '.ml-admin-review-filters{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0}',
      '.ml-admin-review-card{margin:0 0 12px;padding:15px}',
      '.ml-admin-review-top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}',
      '.ml-admin-review-top>div{display:flex;flex-direction:column;gap:4px}',
      '.ml-admin-review-top b{color:var(--tx);font-size:13px}',
      '.ml-admin-review-top small,.ml-admin-review-meta{color:var(--mu);font-size:10px;overflow-wrap:anywhere}',
      '.ml-admin-review-rating{color:#D99B27;font-size:12px;font-weight:850;margin-top:10px}',
      '.ml-admin-review-rating span{color:var(--mu);font-weight:650}',
      '.ml-admin-review-comment{color:var(--tx);font-size:12px;line-height:1.55;overflow-wrap:anywhere}',
      '.ml-admin-review-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}',
      '.ml-admin-review-actions button{min-height:36px}',
      '.ml-admin-sidebar{position:sticky;top:0;height:100vh;overflow:auto;background:#102638;color:#eaf1f5;padding:24px 16px;box-sizing:border-box;display:flex;flex-direction:column;z-index:20}',
      '.ml-admin-side-brand{display:flex;align-items:center;gap:11px;padding:4px 8px 26px;border-bottom:1px solid rgba(255,255,255,.1)}.ml-admin-side-brand img{width:45px;height:45px;object-fit:contain}.ml-admin-side-brand b{display:block;font-size:14px;letter-spacing:.12em}.ml-admin-side-brand span{display:block;color:#8fa8b8;font-size:9px;letter-spacing:.16em;margin-top:4px}',
      '.ml-admin-side-label{padding:22px 10px 8px;color:#7793a5;font-size:9px;font-weight:800;letter-spacing:.16em}.ml-admin-nav{display:grid;gap:4px}.ml-admin-nav button,.ml-admin-drawer-links button{border:0;background:transparent;color:#c0cfda;border-radius:10px;padding:11px 12px;text-align:left;font-size:12px;font-weight:650;display:flex;align-items:center;gap:12px;cursor:pointer}.ml-admin-nav button span,.ml-admin-drawer-links button span{width:20px;color:#e1b75b;font-size:17px;text-align:center}.ml-admin-nav button:hover,.ml-admin-nav button.is-active,.ml-admin-drawer-links button.is-active{background:rgba(255,255,255,.1);color:#fff}.ml-admin-side-foot{margin-top:auto;padding:18px 10px 4px;border-top:1px solid rgba(255,255,255,.1);font-size:10px;color:#a9bfcd;line-height:1.8}.ml-admin-side-foot small{color:#7995a7}.ml-admin-secure-dot{display:inline-block;width:7px;height:7px;background:#2ac58c;border-radius:50%;margin-right:6px}',
      '.ml-admin-nav button,.ml-admin-drawer-links button{min-height:42px;line-height:1.35;overflow-wrap:anywhere}.ml-admin-nav button:focus-visible,.ml-admin-drawer-links button:focus-visible,.ml-admin-topbar button:focus-visible,.ml-admin-theme-row button:focus-visible{outline:3px solid #f2c66a!important;outline-offset:2px!important;box-shadow:0 0 0 3px rgba(242,198,106,.18)!important}.ml-admin-nav button.is-active,.ml-admin-drawer-links button.is-active{box-shadow:inset 3px 0 #e1b75b;background:rgba(255,255,255,.12)}.ml-admin-topbar button{min-height:40px;cursor:pointer}.ml-admin-content table{width:100%;max-width:100%;border-collapse:separate;border-spacing:0}.ml-admin-content th,.ml-admin-content td{overflow-wrap:anywhere;vertical-align:middle}.ml-admin-content .table-wrap,.ml-admin-content .table-responsive,.ml-admin-content .adm-table-wrap{max-width:100%;overflow-x:auto!important;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch}.ml-admin-content :is(input,select,textarea,button){max-width:100%}@media(max-width:720px){.ml-admin-nav button,.ml-admin-drawer-links button{min-height:46px}.ml-admin-top-actions .ml-admin-live{display:none}.ml-admin-content table{min-width:560px}.ml-admin-content .ml-stat-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}}',
      '.ml-admin-main{min-width:0}.ml-admin-topbar{height:70px;display:flex;align-items:center;gap:18px;padding:0 34px;background:#fff;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:10}.ml-admin-crumb{font-size:12px;color:#91a0af;flex:1}.ml-admin-crumb b{color:#344c60;margin-left:7px}.ml-admin-top-actions{display:flex;align-items:center;gap:14px}.ml-admin-live{font-size:10px;color:#16836e;font-weight:800}.ml-admin-live i{display:inline-block;width:7px;height:7px;border-radius:50%;background:#21b77b;margin-right:6px}.ml-admin-refresh,.ml-admin-signout{border:1px solid var(--line);background:#fff;border-radius:9px;padding:9px 13px;color:#284255;font-size:11px;font-weight:750}.ml-admin-signout{background:#fff8ec;border-color:#f1dfbd;color:#88601b}.ml-admin-menu{display:none}',
      '.ml-admin-pagehead{display:flex;align-items:flex-end;justify-content:space-between;padding:30px 36px 20px}.ml-admin-overline{font-size:9px;letter-spacing:.18em;color:#16817b;font-weight:850}.ml-admin-pagehead h1{font-size:27px;letter-spacing:-.04em;margin:7px 0;color:#14283a}.ml-admin-pagehead p{margin:0;color:#788b9b;font-size:12px}.ml-admin-date{font-size:11px;color:#718397}.ml-admin-content{padding:0 36px 42px;min-width:0}.ml-admin-content .ml-premium-home{max-width:none!important;padding:0!important}.ml-admin-content .ml-home-top{background:linear-gradient(120deg,#102d42,#145c62)!important;border-radius:18px!important;padding:26px!important;margin-bottom:18px!important}.ml-admin-content .ml-admin-hero-panel{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:18px!important;min-height:220px;position:relative;overflow:hidden;background:radial-gradient(circle at 85% 18%,rgba(74,191,181,.22),transparent 34%),linear-gradient(120deg,#102d42,#145c62)!important;border-radius:20px!important;padding:26px!important;margin-bottom:18px!important;box-sizing:border-box!important}.ml-admin-hero-copy{position:relative;z-index:1;flex:1 1 0;min-width:0}.ml-admin-hero-status{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:14px}.ml-admin-secure-label{color:#c5e8e2;font-size:10px;font-weight:700}.ml-admin-promo-button{margin-top:16px!important;min-height:42px}.ml-admin-hero-art{flex:0 0 220px;width:220px;max-width:38%;display:flex;flex-direction:column;align-items:center;justify-content:center;opacity:.98}.ml-admin-hero-art svg{display:block;width:100%;height:auto;overflow:visible;filter:drop-shadow(0 10px 18px rgba(0,0,0,.14))}.ml-admin-art-caption{margin-top:-2px;color:#b8e4df;font-size:8px;font-weight:850;letter-spacing:.2em;text-align:center}.ml-admin-content .ml-admin-hero-panel .ml-hero-title{max-width:520px!important;font-size:clamp(23px,3vw,32px)!important;line-height:1.08!important}.ml-admin-content .ml-admin-hero-panel .ml-hero-sub{max-width:470px!important;color:#c4d9e0!important;font-size:13px!important;line-height:1.65!important}@media(max-width:720px){.ml-admin-content .ml-admin-hero-panel{gap:8px!important;min-height:208px;padding:19px!important}.ml-admin-hero-art{flex-basis:180px;width:180px;max-width:34%}.ml-admin-content .ml-admin-hero-panel .ml-hero-title{font-size:clamp(20px,4vw,27px)!important}.ml-admin-content .ml-admin-hero-panel .ml-hero-sub{font-size:11px!important}.ml-admin-secure-label{font-size:9px}}@media(max-width:480px){.ml-admin-content .ml-admin-hero-panel{display:block!important;min-height:0;padding:20px!important}.ml-admin-hero-art{display:none}.ml-admin-content .ml-admin-hero-panel .ml-hero-title{max-width:none!important;font-size:23px!important}.ml-admin-content .ml-admin-hero-panel .ml-hero-sub{max-width:38ch!important}}.ml-admin-content .ml-hero-title{font-size:25px!important}.ml-admin-content .ml-hero-sub{max-width:620px}.ml-admin-content .ml-live-dot{color:#a7f0d3}.ml-admin-content .ml-stat-grid{grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:14px!important}.ml-admin-content .ml-stat,.ml-admin-content .ml-promo,.ml-admin-content .ml-profile-card{border:1px solid #e0e8ef!important;border-radius:16px!important;box-shadow:0 5px 20px rgba(28,57,78,.045)!important}.ml-admin-content .ml-stat{background:#fff!important;padding:19px!important}.ml-admin-content .ml-stat-label{color:#718397!important}.ml-admin-content .ml-stat-value{color:#14283a!important;font-size:25px!important}.ml-admin-content .ml-promo{background:#fff!important;color:#14283a!important;padding:18px!important}.ml-admin-content .ml-promo strong{color:#14283a!important}.ml-admin-content .ml-promo span{color:#718397!important}.ml-admin-content .ml-section-head{margin-top:22px!important}.ml-admin-content .ml-section-head h3{color:#193449!important}.ml-admin-content .ml-profile-row{border-bottom-color:#edf1f5!important}.ml-admin-content .ml-profile-row .copy b{color:#203b50!important}.ml-admin-content .ml-profile-row .copy span,.ml-admin-content .ml-profile-row .copy small{color:#718397!important}.ml-admin-content .ml-wallet-note{background:#fff!important;border:1px solid #e5ebf1!important;color:#607488!important}.ml-admin-content .ml-empty{background:#fff!important;border:1px dashed #dce5ec!important;color:#617487!important}.ml-admin-content .ml-empty b{color:#243e52!important}',
      '.ml-admin-mobilebar,.ml-admin-drawer{display:none}',
      '@media(max-width:1050px){#ml-admin-workspace{grid-template-columns:218px minmax(0,1fr)}.ml-admin-content{padding:0 22px 36px}.ml-admin-pagehead{padding:25px 22px 18px}.ml-admin-topbar{padding:0 22px}.ml-admin-content .ml-stat-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}}',
      '@media(max-width:720px){#ml-admin-workspace{display:block;padding-bottom:76px}.ml-admin-sidebar{display:none}.ml-admin-topbar{height:58px;padding:0 14px;gap:10px}.ml-admin-menu{display:inline-flex;border:1px solid #e2e9f0;background:#fff;border-radius:9px;width:38px;height:36px;align-items:center;justify-content:center;color:#17364b;font-size:17px}.ml-admin-crumb{font-size:10px}.ml-admin-top-actions{gap:7px}.ml-admin-live{font-size:9px}.ml-admin-refresh,.ml-admin-signout{padding:8px 9px;font-size:10px}.ml-admin-refresh span{display:none}.ml-admin-pagehead{padding:20px 16px 15px;align-items:flex-start}.ml-admin-pagehead h1{font-size:23px}.ml-admin-date{font-size:9px}.ml-admin-content{padding:0 14px 28px}.ml-admin-content .ml-home-top{padding:20px!important;display:block!important}.ml-admin-content .ml-hero-title{font-size:23px!important;max-width:260px}.ml-admin-content .ml-hero-sub{font-size:12px!important;line-height:1.55}.ml-admin-content .ml-stat-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:9px!important}.ml-admin-content .ml-stat{padding:15px!important;min-width:0}.ml-admin-content .ml-stat-value{font-size:22px!important}.ml-admin-content .ml-promo-strip{display:grid!important;grid-template-columns:1fr!important;gap:10px!important}.ml-admin-content .ml-section-head{gap:10px;align-items:center}.ml-admin-content .ml-section-head h3{font-size:14px}.ml-admin-mobilebar{position:fixed;display:grid;grid-template-columns:repeat(5,1fr);left:0;right:0;bottom:0;z-index:30;background:rgba(255,255,255,.97);border-top:1px solid #dfe7ed;padding:7px 5px calc(7px + env(safe-area-inset-bottom));box-shadow:0 -5px 20px rgba(22,46,64,.08)}.ml-admin-mobilebar button{border:0;background:transparent;color:#738597;display:flex;flex-direction:column;align-items:center;gap:3px;font-size:9px;font-weight:700}.ml-admin-mobilebar button b{font-size:18px;font-weight:500}.ml-admin-mobilebar button.is-active{color:#147b78}.ml-admin-drawer{display:block;position:fixed;inset:0;z-index:60;background:rgba(7,20,31,.45);pointer-events:none;opacity:0;transition:opacity .2s}.ml-admin-drawer.is-open{opacity:1;pointer-events:auto}.ml-admin-drawer-links{position:absolute;left:0;top:0;bottom:0;width:min(82vw,330px);overflow:auto;background:#102638;padding:18px 14px 30px;transform:translateX(-102%);transition:transform .22s}.ml-admin-drawer.is-open .ml-admin-drawer-links{transform:translateX(0)}.ml-admin-drawer-head{position:absolute;left:0;top:0;width:min(82vw,330px);height:58px;box-sizing:border-box;background:#102638;color:#fff;display:flex;justify-content:space-between;align-items:center;padding:0 17px;z-index:1}.ml-admin-drawer-head button{border:0;background:transparent;color:#fff;font-size:26px}.ml-admin-drawer-links{padding-top:68px}.ml-admin-drawer-links .ml-admin-side-label{display:none}}',
      '#ml-admin-workspace.ml-admin-dark{background:#0b1722;color:#eaf2f7}#ml-admin-workspace.ml-admin-dark .ml-admin-main{background:#0b1722}#ml-admin-workspace.ml-admin-dark .ml-admin-topbar{background:#102232;border-color:#263d4d}#ml-admin-workspace.ml-admin-dark .ml-admin-crumb,#ml-admin-workspace.ml-admin-dark .ml-admin-date{color:#9aafbd}#ml-admin-workspace.ml-admin-dark .ml-admin-crumb b,#ml-admin-workspace.ml-admin-dark .ml-admin-pagehead h1{color:#f0f5f8}#ml-admin-workspace.ml-admin-dark .ml-admin-pagehead p{color:#a1b4c1}#ml-admin-workspace.ml-admin-dark .ml-admin-refresh,#ml-admin-workspace.ml-admin-dark .ml-admin-menu{background:#172b3a;border-color:#30495b;color:#edf4f7}#ml-admin-workspace.ml-admin-dark .ml-admin-signout{background:#342d20;border-color:#65512c;color:#f3d28b}#ml-admin-workspace.ml-admin-dark .ml-admin-content .ml-stat,#ml-admin-workspace.ml-admin-dark .ml-admin-content .ml-promo,#ml-admin-workspace.ml-admin-dark .ml-admin-content .ml-profile-card,#ml-admin-workspace.ml-admin-dark .ml-admin-content .ml-wallet-note,#ml-admin-workspace.ml-admin-dark .ml-admin-content .ml-empty{background:#122433!important;border-color:#2b4354!important;color:#c4d2dc!important}#ml-admin-workspace.ml-admin-dark .ml-admin-content .ml-stat-label,#ml-admin-workspace.ml-admin-dark .ml-admin-content .ml-promo span,#ml-admin-workspace.ml-admin-dark .ml-admin-content .ml-profile-row .copy span,#ml-admin-workspace.ml-admin-dark .ml-admin-content .ml-profile-row .copy small{color:#a0b2bf!important}#ml-admin-workspace.ml-admin-dark .ml-admin-content .ml-stat-value,#ml-admin-workspace.ml-admin-dark .ml-admin-content .ml-promo strong,#ml-admin-workspace.ml-admin-dark .ml-admin-content .ml-section-head h3,#ml-admin-workspace.ml-admin-dark .ml-admin-content .ml-profile-row .copy b{color:#edf4f8!important}#ml-admin-workspace.ml-admin-dark .ml-admin-mobilebar{background:rgba(15,32,46,.98);border-color:#2b4354}#ml-admin-workspace.ml-admin-dark .ml-admin-mobilebar button{color:#9db0bd}#ml-admin-workspace.ml-admin-dark .ml-admin-mobilebar button.is-active{color:#63d0c2}',
      '@media(prefers-reduced-motion:reduce){#ml-admin-workspace *{transition:none!important;scroll-behavior:auto!important}}',
      '/* Admin responsive shell, explicit theme and reliable page scrolling */',
      'CRM profile photos and directory avatars',
      'CRM full profile detail sections',
      '.ml-crm-media-section{margin:14px 0;padding:14px;border:1px solid var(--bd);border-radius:14px;background:var(--sf)}.ml-crm-media-section h4{margin:0 0 10px;color:var(--tx);font-size:13px}.ml-crm-media-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.ml-crm-media-card{min-width:0;padding:10px;border:1px solid var(--bd);border-radius:12px;background:var(--sfl)}.ml-crm-media-title{font-size:11px;font-weight:800;color:var(--tx);margin-bottom:7px}.ml-crm-media-card img{display:block;width:100%;height:132px;border-radius:9px;background:#fff;border:1px solid var(--bd)}.ml-crm-media-card small{display:block;margin-top:7px;color:var(--mu);font-size:10px}.ml-crm-media-card.is-unavailable{opacity:.6}',
      '.ml-crm-details{display:grid;gap:14px;margin:14px 0 22px}.ml-crm-detail-section{background:#fff;border:1px solid #e2eaf0;border-radius:16px;padding:16px;box-shadow:0 5px 18px rgba(24,51,71,.035)}.ml-crm-detail-section h4{margin:0 0 13px;color:#18354a;font-size:13px;font-weight:800;letter-spacing:.02em}.ml-crm-detail-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.ml-crm-detail-field{min-width:0;border-bottom:1px solid #edf1f4;padding:0 0 9px}.ml-crm-detail-field small{display:block;color:#718392;font-size:10px;margin-bottom:5px;text-transform:uppercase;letter-spacing:.055em}.ml-crm-detail-field b{display:block;color:#21394b;font-size:12px;font-weight:650;overflow-wrap:anywhere;white-space:pre-wrap}',
      '#ml-admin-workspace.ml-admin-dark .ml-crm-detail-section{background:#122433;border-color:#2b4354}#ml-admin-workspace.ml-admin-dark .ml-crm-detail-section h4,#ml-admin-workspace.ml-admin-dark .ml-crm-detail-field b{color:#edf4f8}#ml-admin-workspace.ml-admin-dark .ml-crm-detail-field{border-color:#2b4354}#ml-admin-workspace.ml-admin-dark .ml-crm-detail-field small{color:#9aafbd}',
      '@media(max-width:520px){.ml-crm-detail-grid{grid-template-columns:minmax(0,1fr);gap:9px}.ml-crm-detail-section{padding:13px}}',
      
      '.ml-crm-user-row{display:flex!important;align-items:center;gap:13px;padding:13px!important}.ml-crm-avatar,.ml-crm-avatar-fallback{width:48px;height:48px;flex:0 0 48px;border-radius:50%;object-fit:cover;border:2px solid #dce8ed;background:#eaf2f5}.ml-crm-avatar-fallback{display:grid;place-items:center;color:#537184;font-size:20px}.ml-crm-profile-head{align-items:center;gap:16px;padding:18px!important}.ml-crm-profile-photo,.ml-crm-profile-placeholder{width:88px;height:88px;flex:0 0 88px;object-fit:cover;border-radius:22px;border:3px solid #e5edf2;background:#edf3f6}.ml-crm-profile-placeholder{display:grid;place-items:center;font-size:30px;color:#5e7788}',
      '#ml-admin-workspace.ml-admin-dark .ml-crm-avatar,#ml-admin-workspace.ml-admin-dark .ml-crm-avatar-fallback,#ml-admin-workspace.ml-admin-dark .ml-crm-profile-photo,#ml-admin-workspace.ml-admin-dark .ml-crm-profile-placeholder{border-color:#344c5d;background:#1b3040;color:#dce8ef}',
      '@media(max-width:520px){.ml-crm-profile-photo,.ml-crm-profile-placeholder{width:68px;height:68px;flex-basis:68px;border-radius:18px}.ml-crm-avatar,.ml-crm-avatar-fallback{width:42px;height:42px;flex-basis:42px}}',
      
      'html:has(#ml-admin-workspace),body:has(#ml-admin-workspace),#scr-app:has(#ml-admin-workspace),#tab-admindash:has(#ml-admin-workspace){height:auto!important;min-height:100%!important;overflow-x:hidden!important;overflow-y:auto!important;overscroll-behavior-y:contain}',
      '#scr-app:has(#ml-admin-workspace){position:relative!important;inset:auto!important;width:100%!important;max-width:none!important;height:auto!important;min-height:100dvh!important;overflow:visible!important}',
      '#ml-admin-workspace{min-height:100dvh!important;height:auto!important;overflow:visible!important}',
      '.ml-admin-main{min-height:100dvh!important;height:auto!important;overflow:visible!important}',
      '.ml-admin-content{min-height:55vh;overflow:visible!important;padding-bottom:calc(40px + env(safe-area-inset-bottom))!important}',
      '.ml-admin-menu{display:inline-flex!important;flex:0 0 auto;align-items:center;justify-content:center;width:40px;height:38px;border:1px solid #dce5ed;background:#fff;border-radius:11px;color:#17364b;font-size:19px;cursor:pointer}',
      '.ml-admin-top-logo{width:34px;height:34px;object-fit:contain;flex:0 0 auto;margin-right:2px}',
      '.ml-admin-drawer{display:block!important;position:fixed;inset:0;z-index:1000;background:rgba(7,20,31,.5);backdrop-filter:blur(4px);opacity:0;visibility:hidden;pointer-events:none;transition:opacity .2s,visibility .2s}',
      '.ml-admin-drawer.is-open{opacity:1;visibility:visible;pointer-events:auto}',
      '.ml-admin-drawer-panel{position:absolute;left:0;top:0;bottom:0;width:min(86vw,360px);max-width:100%;overflow-y:auto;overscroll-behavior:contain;background:#102638;color:#f3f7fa;box-shadow:18px 0 50px rgba(0,0,0,.2);transform:translateX(-102%);transition:transform .24s;padding:0 16px calc(24px + env(safe-area-inset-bottom));box-sizing:border-box}',
      '.ml-admin-drawer.is-open .ml-admin-drawer-panel{transform:translateX(0)}',
      '.ml-admin-drawer-head{height:88px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid rgba(255,255,255,.12);gap:12px}',
      '.ml-admin-drawer-head{position:relative!important;left:auto!important;top:auto!important;width:100%!important;height:88px!important;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid rgba(255,255,255,.12);gap:12px}',
      '.ml-admin-drawer-links{position:relative!important;left:auto!important;top:auto!important;bottom:auto!important;width:100%!important;max-height:none!important;overflow:visible!important;background:transparent!important;transform:none!important;transition:none!important;padding:16px 0!important}',
      '.ml-admin-drawer.is-open .ml-admin-drawer-links{transform:none!important}',
      '#ml-admin-workspace.ml-admin-dark .ml-admin-content .inp,#ml-admin-workspace.ml-admin-dark .ml-admin-content input,#ml-admin-workspace.ml-admin-dark .ml-admin-content textarea,#ml-admin-workspace.ml-admin-dark .ml-admin-content select{background:#0d1e2b!important;color:#edf4f8!important;border-color:#385164!important;color-scheme:dark}',
      '#ml-admin-workspace.ml-admin-dark .ml-admin-content input::placeholder,#ml-admin-workspace.ml-admin-dark .ml-admin-content textarea::placeholder{color:#91a7b6!important}',
      '#ml-admin-workspace.ml-admin-dark .ml-admin-content button:not(.ml-btn-primary){color:#dce8ef}',
      '.ml-admin-content .ml-profile-card{overflow:hidden}',
      '.ml-admin-content .ml-stat,.ml-admin-content .ml-profile-card,.ml-admin-content .ml-promo{transition:transform .18s ease,box-shadow .18s ease}',
      '@media(hover:hover){.ml-admin-content .ml-stat:hover,.ml-admin-content .ml-profile-card:hover,.ml-admin-content .ml-promo:hover{transform:translateY(-2px);box-shadow:0 12px 28px rgba(24,51,71,.09)!important}}',
      
      '.ml-admin-drawer-brand{display:flex;align-items:center;gap:13px;border:0;background:transparent;color:#fff;text-align:left;cursor:pointer;padding:8px 0;min-width:0}',
      '.ml-admin-drawer-brand img{width:70px;height:62px;object-fit:contain;filter:drop-shadow(0 4px 10px rgba(0,0,0,.2))}',
      '.ml-admin-drawer-brand b{display:block;font-size:14px;letter-spacing:.14em}.ml-admin-drawer-brand small{display:block;color:#9db5c5;font-size:9px;letter-spacing:.18em;margin-top:5px}',
      '.ml-admin-drawer-head>button:last-child{border:0;background:rgba(255,255,255,.1);color:#fff;border-radius:10px;width:36px;height:36px;font-size:24px;cursor:pointer}',
      '.ml-admin-theme-row{display:flex;align-items:center;justify-content:space-between;padding:16px 2px;border-bottom:1px solid rgba(255,255,255,.12);font-size:12px;color:#d4e0e8}',
      '.ml-admin-theme-row button{display:flex;align-items:center;gap:8px;border:1px solid rgba(255,255,255,.2);border-radius:999px;background:rgba(255,255,255,.08);color:#fff;padding:8px 11px;font-size:11px;font-weight:750;cursor:pointer}',
      '.ml-admin-theme-row button i{width:8px;height:8px;border-radius:50%;background:#f3c45e;box-shadow:0 0 0 3px rgba(243,196,94,.15)}',
      '.ml-admin-drawer-links{display:grid;gap:5px;padding:16px 0}.ml-admin-drawer-links .ml-admin-side-label{display:block!important}',
      '.ml-admin-drawer-links button{min-height:42px;font-size:13px}',
      '.ml-admin-drawer-foot{border-top:1px solid rgba(255,255,255,.12);padding:16px 5px 5px;color:#9fb2c0;font-size:10px;line-height:1.8}.ml-admin-drawer-foot b{color:#f2c66a}',
      '#ml-admin-workspace:not(.ml-admin-dark){background:#f3f6fa!important;color:#14283a!important;color-scheme:light}',
      '#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-main,#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-topbar{background:#fff!important;color:#14283a!important}',
      '#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-pagehead h1,#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-section h2{color:#14283a!important}',
      '@media(max-width:720px){#ml-admin-workspace{padding-bottom:calc(76px + env(safe-area-inset-bottom))!important}.ml-admin-topbar{gap:8px;padding:0 12px}.ml-admin-top-logo{width:30px;height:30px}.ml-admin-crumb{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ml-admin-top-actions{gap:5px}.ml-admin-signout{font-size:9px!important;padding:7px!important}.ml-admin-pagehead{padding-top:18px}.ml-admin-content{padding-bottom:calc(110px + env(safe-area-inset-bottom))!important}.ml-admin-mobilebar{padding-bottom:calc(9px + env(safe-area-inset-bottom))!important}.ml-admin-drawer-panel{width:min(88vw,360px)}}',
      '@media(min-width:721px){.ml-admin-drawer-panel{width:340px}.ml-admin-drawer-links{padding-top:18px}}'
    ].join('');
    document.head.appendChild(css);
    // Keep the dedicated Admin workspace as the only scroll container after
    // authentication; the shared customer shell was originally viewport-locked.
    if (!document.getElementById('ml-admin-viewport-fix')) {
      var viewportFix = document.createElement('style');
      viewportFix.id = 'ml-admin-viewport-fix';
      viewportFix.textContent = [
        'html:has(#ml-admin-workspace),body:has(#ml-admin-workspace){width:100%!important;min-width:0!important;height:auto!important;min-height:100%!important;max-height:none!important;overflow-x:hidden!important;overflow-y:auto!important;overscroll-behavior-y:auto!important}',
        'body{margin:0!important;width:100%!important;min-width:0!important;max-width:none!important}',
        '#app,#scr-app,#tab-admindash{width:100vw!important;min-width:100vw!important;max-width:100vw!important;box-sizing:border-box!important;margin-left:0!important;margin-right:0!important}',
        '#ml-admin-workspace,#ml-admin-workspace .ml-admin-main,#ml-admin-workspace .ml-admin-content{width:100%!important;min-width:0!important;max-width:none!important;box-sizing:border-box!important}',
        '#ml-admin-workspace{display:grid!important;grid-template-columns:252px minmax(0,1fr)!important;width:100vw!important;min-width:100vw!important;max-width:100vw!important;margin:0!important}',
        '#ml-admin-workspace .ml-admin-main{width:100%!important;min-width:0!important;max-width:none!important}',
        '@media(max-width:720px){#ml-admin-workspace{display:block!important;width:100vw!important;min-width:100vw!important;max-width:100vw!important}#ml-admin-workspace .ml-admin-main{width:100%!important;min-width:0!important}}',
        'body:has(#ml-admin-workspace) #app{display:block!important;position:relative!important;inset:auto!important;width:100%!important;max-width:none!important;height:auto!important;min-height:100dvh!important;max-height:none!important;margin:0!important;overflow:visible!important}',
        'body:has(#ml-admin-workspace) #scr-app{display:block!important;position:relative!important;inset:auto!important;width:100%!important;max-width:none!important;height:auto!important;min-height:100dvh!important;max-height:none!important;overflow:visible!important}',
        'body:has(#ml-admin-workspace) #scr-admin-login:not(.active){display:none!important;visibility:hidden!important;pointer-events:none!important}',
        'body:has(#ml-admin-workspace) #tab-admindash{display:block!important;width:100%!important;height:auto!important;min-height:100dvh!important;max-height:none!important;overflow:visible!important;overflow-y:visible!important}',
        'body:has(#ml-admin-workspace) #tab-admindash,#tab-admindash>#ml-admin-workspace,#ml-admin-workspace,.ml-admin-main,.ml-admin-content,#adash-body{box-sizing:border-box;max-height:none!important;overflow:visible!important;overflow-y:visible!important}',
        '#ml-admin-workspace{width:100%!important;min-width:0!important;min-height:100dvh!important;height:auto!important}',
        '#ml-admin-workspace .ml-admin-content{width:100%!important;min-width:0!important;padding-bottom:calc(120px + env(safe-area-inset-bottom))!important}',
        '@media(max-width:720px){#ml-admin-workspace{display:block!important;padding-bottom:calc(76px + env(safe-area-inset-bottom))!important}#ml-admin-workspace .ml-admin-main{width:100%!important;min-width:0!important}#ml-admin-workspace .ml-admin-mobilebar{position:fixed!important;left:0!important;right:0!important;bottom:0!important;width:100%!important;z-index:100!important}}',
        '#scr-admin-login .ml-admin-phone{grid-template-columns:104px minmax(0,1fr)!important;grid-template-rows:52px 56px!important;width:100%!important;min-width:0!important}',
        '#scr-admin-login .ml-admin-country{grid-column:1!important;grid-row:1!important;justify-content:center!important;padding:0 8px!important;font-size:12px!important}',
        '#scr-admin-login #admin-operator{grid-column:2!important;grid-row:1!important;width:100%!important;min-width:0!important;height:52px!important;box-sizing:border-box!important;appearance:auto!important;color-scheme:light!important;background:#fff!important;color:#18384d!important;-webkit-text-fill-color:#18384d!important}',
        '#scr-admin-login #admin-national{grid-column:1/3!important;grid-row:2!important;width:100%!important;min-width:0!important;height:56px!important;box-sizing:border-box!important;border:0!important;border-top:1px solid #e6edf2!important;border-radius:0 0 12px 12px!important;background:#f3f7fb!important;color:#18384d!important;-webkit-text-fill-color:#18384d!important;color-scheme:light!important}',
        '#scr-admin-login #ml-admin-phone-slot{width:100%!important;overflow:hidden!important;border-radius:13px!important;background:#fff!important;box-shadow:0 4px 14px rgba(18,48,68,.05)!important}',
        '@media(max-width:380px){#scr-admin-login .ml-admin-phone{grid-template-columns:90px minmax(0,1fr)!important}#scr-admin-login .ml-admin-country{font-size:11px!important}}'
      ].join('');
      document.head.appendChild(viewportFix);
      const adminCountryFix = document.createElement('style');
      adminCountryFix.id = 'ml-admin-country-code-contrast-fix';
      adminCountryFix.textContent = '#scr-admin-login .ml-admin-phone>span.ml-admin-country,#scr-admin-login .ml-admin-phone>span.ml-admin-country strong,#scr-admin-login #ml-admin-phone-slot .ml-gm-phone>span.ml-admin-country,body.lm #scr-admin-login .ml-admin-phone>span.ml-admin-country,body.dark #scr-admin-login .ml-admin-phone>span.ml-admin-country{background:#fff!important;background-color:#fff!important;background-image:none!important;color:#142b3d!important;-webkit-text-fill-color:#142b3d!important;border-color:#d7e1e8!important;opacity:1!important;filter:none!important;color-scheme:light!important}#scr-admin-login .ml-admin-phone>span.ml-admin-country b,#scr-admin-login .ml-admin-phone>span.ml-admin-country strong{color:#142b3d!important;-webkit-text-fill-color:#142b3d!important}';
      document.head.appendChild(adminCountryFix);
      const adminPremiumLayoutFix = document.createElement('style');
      adminPremiumLayoutFix.id = 'ml-admin-premium-layout-restore';
      adminPremiumLayoutFix.textContent = '#ml-admin-workspace{position:fixed!important;inset:0!important;z-index:900!important;display:grid!important;grid-template-columns:260px minmax(0,1fr)!important;grid-template-rows:minmax(0,1fr)!important;width:100vw!important;height:100vh!important;height:100dvh!important;min-height:0!important;max-height:none!important;margin:0!important;overflow:hidden!important;background:#f3f6fa!important;box-sizing:border-box!important}#ml-admin-workspace>.ml-admin-sidebar{grid-column:1!important;grid-row:1!important;display:flex!important;width:260px!important;min-width:260px!important;max-width:260px!important;height:100%!important;min-height:0!important;max-height:none!important;overflow-y:auto!important;overflow-x:hidden!important;box-sizing:border-box!important}#ml-admin-workspace>.ml-admin-main{grid-column:2!important;grid-row:1!important;display:flex!important;flex-direction:column!important;width:100%!important;min-width:0!important;max-width:none!important;height:100%!important;min-height:0!important;max-height:none!important;margin:0!important;overflow-y:auto!important;overflow-x:hidden!important;box-sizing:border-box!important}#ml-admin-workspace>.ml-admin-main>.ml-admin-topbar{flex:0 0 70px!important;position:sticky!important;top:0!important}#ml-admin-workspace>.ml-admin-main>.ml-admin-pagehead{flex:0 0 auto!important}#ml-admin-workspace>.ml-admin-main>.ml-admin-content{flex:1 0 auto!important;min-width:0!important;overflow:visible!important}@media(max-width:720px){#ml-admin-workspace{display:block!important;grid-template-columns:minmax(0,1fr)!important;grid-template-rows:minmax(0,1fr)!important}#ml-admin-workspace>.ml-admin-sidebar{display:none!important}#ml-admin-workspace>.ml-admin-main{display:flex!important;width:100%!important;height:100%!important;min-height:0!important}#ml-admin-workspace>.ml-admin-main>.ml-admin-topbar{flex-basis:58px!important}}#scr-admin-login .ml-admin-phone>span.ml-admin-country{background:#fff!important;background-color:#fff!important;background-image:none!important;color:#111827!important;-webkit-text-fill-color:#111827!important;border:1px solid #d7e1e8!important;opacity:1!important;filter:none!important;box-shadow:none!important;color-scheme:light!important}#scr-admin-login .ml-admin-phone>span.ml-admin-country b,#scr-admin-login .ml-admin-phone>span.ml-admin-country strong{background:transparent!important;color:#111827!important;-webkit-text-fill-color:#111827!important}';
      document.head.appendChild(adminPremiumLayoutFix);
      const adminHeroPhotoFix = document.createElement('style');
      adminHeroPhotoFix.id = 'ml-admin-office-hero-daylight';
      adminHeroPhotoFix.textContent = '#ml-admin-workspace .ml-admin-hero-panel{position:relative!important;isolation:isolate!important;min-height:290px!important;background-color:#f4f8fa!important;background-image:url("https://raw.githubusercontent.com/RoyalFinTech/MarketLink-/main/frontend/assets/MarketLink%20Office%20and%20Marketplace%20Hub.png")!important;background-position:center center!important;background-size:cover!important;background-repeat:no-repeat!important;border:1px solid #dce6eb!important;box-shadow:0 14px 36px rgba(20,45,60,.12)!important}#ml-admin-workspace .ml-admin-hero-panel:before{content:""!important;display:block!important;position:absolute!important;inset:0!important;z-index:0!important;background:rgba(255,255,255,.14)!important;pointer-events:none!important}#ml-admin-workspace .ml-admin-hero-copy{position:relative!important;z-index:2!important;flex:1 1 620px!important;width:min(100%,680px)!important;max-width:680px!important;padding:clamp(17px,2.4vw,26px)!important;border:1px solid rgba(255,255,255,.9)!important;border-radius:18px!important;background:rgba(255,255,255,.94)!important;box-shadow:0 12px 32px rgba(17,43,59,.13)!important;backdrop-filter:blur(8px)!important}#ml-admin-workspace .ml-admin-hero-copy .ml-eyebrow{color:#087477!important;-webkit-text-fill-color:#087477!important}#ml-admin-workspace .ml-admin-hero-copy .ml-hero-title{color:#142b3d!important;-webkit-text-fill-color:#142b3d!important;text-shadow:none!important}#ml-admin-workspace .ml-admin-hero-copy .ml-hero-sub{color:#425c69!important;-webkit-text-fill-color:#425c69!important}#ml-admin-workspace .ml-admin-hero-copy .ml-live-dot,#ml-admin-workspace .ml-admin-hero-copy .ml-admin-secure-label{color:#244b59!important;-webkit-text-fill-color:#244b59!important}#ml-admin-workspace .ml-admin-hero-art{display:none!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-stat-label{color:#526b78!important;-webkit-text-fill-color:#526b78!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-stat-value{color:#142b3d!important;-webkit-text-fill-color:#142b3d!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-section-head h3{color:#193b4d!important;-webkit-text-fill-color:#193b4d!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-promo strong{color:#142b3d!important;-webkit-text-fill-color:#142b3d!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-promo span{color:#526b78!important;-webkit-text-fill-color:#526b78!important}@media(max-width:720px){#ml-admin-workspace .ml-admin-hero-panel{min-height:250px!important;padding:14px!important}#ml-admin-workspace .ml-admin-hero-copy{width:100%!important;max-width:none!important;padding:17px!important}#ml-admin-workspace .ml-admin-hero-art{display:none!important}}';
      document.head.appendChild(adminHeroPhotoFix);
      const adminDaylightReadabilityFix = document.createElement('style');
      adminDaylightReadabilityFix.id = 'ml-admin-daylight-readable-copy';
      adminDaylightReadabilityFix.textContent = '#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-main{color:#183447!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-pagehead h1,#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-pagehead .ml-admin-overline,#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-pagehead p,#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-pagehead .ml-admin-date{color:#183447!important;-webkit-text-fill-color:#183447!important;opacity:1!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-hero-copy{background:rgba(255,255,255,.38)!important;border-color:rgba(255,255,255,.58)!important;box-shadow:0 8px 28px rgba(10,35,48,.10)!important;backdrop-filter:blur(2px)!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-hero-copy :is(.ml-eyebrow,.ml-hero-title,.ml-hero-sub,.ml-live-dot,.ml-admin-secure-label,p,small,label,span){color:#173344!important;-webkit-text-fill-color:#173344!important;opacity:1!important;text-shadow:0 1px 1px rgba(255,255,255,.28)!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-hero-copy .ml-eyebrow{color:#087477!important;-webkit-text-fill-color:#087477!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-hero-copy .ml-admin-promo-button{color:#fff!important;-webkit-text-fill-color:#fff!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content :is(.ml-stat-label,.ml-stat-value,.ml-section-head h3,.ml-promo strong,.ml-promo span,.ml-profile-row .copy b,.ml-profile-row .copy span,.ml-profile-row .copy small,.ml-empty,.ml-wallet-note){opacity:1!important;-webkit-text-fill-color:currentColor!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-stat-label,#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-promo span,#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-profile-row .copy span,#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-profile-row .copy small{color:#526b78!important;-webkit-text-fill-color:#526b78!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-stat-value,#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-promo strong,#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-section-head h3,#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-profile-row .copy b{color:#173344!important;-webkit-text-fill-color:#173344!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content :is(.ml-stat,.ml-promo,.ml-profile-card){color:#173344!important}#scr-admin-login .ml-admin-phone>span.ml-admin-country b{display:inline-flex!important;width:18px!important;height:13px!important;align-items:center!important;justify-content:center!important;font-size:0!important;line-height:0!important;background:linear-gradient(to bottom,#ce1126 0 30%,#fff 30% 36%,#0c1c8c 36% 64%,#fff 64% 70%,#3a7728 70% 100%)!important;border:1px solid rgba(20,43,61,.16)!important;border-radius:1px!important;vertical-align:middle!important}#scr-admin-login .ml-admin-phone>span.ml-admin-country b:after{content:""!important;display:block!important;width:100%!important;height:100%!important;background:transparent!important}#scr-admin-login .ml-admin-phone>span.ml-admin-country strong{color:#142b3d!important;-webkit-text-fill-color:#142b3d!important}@media(max-width:720px){#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-hero-copy{background:rgba(255,255,255,.44)!important}}';
      document.head.appendChild(adminDaylightReadabilityFix);
      const adminAllPagesDaylightFix = document.createElement('style');
      adminAllPagesDaylightFix.id = 'ml-admin-all-pages-daylight-contrast';
      adminAllPagesDaylightFix.textContent = '#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-main :is(h1,h2,h3,h4,h5,h6,.adm-page-title,.adm-breadcrumb,.ml-section-head h3){color:#172f3b!important;-webkit-text-fill-color:#172f3b!important;opacity:1!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-main :is(p,small,label,.muted,.adm-muted,.text-muted,.text-secondary,.help-text,.form-text,.field-hint,.description,.ml-description,.ml-subtitle,caption,figcaption){color:#4b6471!important;-webkit-text-fill-color:#4b6471!important;opacity:1!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-main :is(th,td,legend,output,dt,dd){color:#203b49!important;-webkit-text-fill-color:#203b49!important;opacity:1!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-main :is(input,textarea,select){background:#fff!important;color:#172f3b!important;-webkit-text-fill-color:#172f3b!important;border-color:#aebfc8!important;caret-color:#087477!important;color-scheme:light!important;opacity:1!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-main :is(input,textarea)::placeholder{color:#657d89!important;-webkit-text-fill-color:#657d89!important;opacity:1!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-main :is(.adm-card,.adm-widget,.ml-admin-content .ml-profile-card,.ml-admin-content .ml-stat,.ml-admin-content .ml-promo){color:#172f3b!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-main :is(.adm-card,.adm-widget) :is(b,strong){color:#172f3b!important;-webkit-text-fill-color:#172f3b!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-main :is(.adm-card,.adm-widget) :is(p,small,label,span,.muted,.adm-muted){color:#4b6471!important;-webkit-text-fill-color:#4b6471!important;opacity:1!important}#scr-admin-login .ml-admin-label,#scr-admin-login .ml-admin-subtitle,#scr-admin-login .ml-admin-security,#scr-admin-login .ml-admin-footer{color:#294653!important;-webkit-text-fill-color:#294653!important;opacity:1!important}#scr-admin-login .ml-admin-label{font-weight:750!important}';
      document.head.appendChild(adminAllPagesDaylightFix);
      const adminHeroCleanTypographyFix = document.createElement('style');
      adminHeroCleanTypographyFix.id = 'ml-admin-hero-clean-typography';
      adminHeroCleanTypographyFix.textContent = '#ml-admin-workspace .ml-admin-hero-panel{background-color:#eaf3f5!important;background-image:url("https://raw.githubusercontent.com/RoyalFinTech/MarketLink-/main/frontend/assets/MarketLink%20Office%20and%20Marketplace%20Hub.png")!important;background-size:cover!important;background-position:center!important}#ml-admin-workspace .ml-admin-hero-panel:before{background:rgba(255,255,255,.02)!important}#ml-admin-workspace .ml-admin-hero-copy{background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;padding:clamp(18px,2.4vw,30px)!important;width:min(100%,760px)!important;max-width:760px!important}#ml-admin-workspace .ml-admin-hero-copy :is(.ml-eyebrow,.ml-hero-title,.ml-hero-sub,.ml-live-dot,.ml-admin-secure-label,p,small,label,span){color:#102c3b!important;-webkit-text-fill-color:#102c3b!important;opacity:1!important;font-weight:750!important;text-shadow:0 1px 2px rgba(255,255,255,.82),0 0 9px rgba(255,255,255,.42)!important}#ml-admin-workspace .ml-admin-hero-copy .ml-eyebrow{color:#006d69!important;-webkit-text-fill-color:#006d69!important;font-weight:900!important;letter-spacing:.14em!important}#ml-admin-workspace .ml-admin-hero-copy .ml-hero-title{font-weight:900!important;letter-spacing:-.035em!important}#ml-admin-workspace .ml-admin-hero-copy .ml-hero-sub{font-weight:700!important;line-height:1.65!important}#ml-admin-workspace .ml-admin-hero-copy .ml-admin-promo-button{color:#fff!important;-webkit-text-fill-color:#fff!important;text-shadow:none!important;font-weight:850!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-stat-label{color:#405968!important;-webkit-text-fill-color:#405968!important;font-weight:800!important;opacity:1!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-stat-value{color:#102c3b!important;-webkit-text-fill-color:#102c3b!important;font-weight:900!important;opacity:1!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-section-head h3,#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-promo strong,#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-profile-row .copy b{color:#102c3b!important;-webkit-text-fill-color:#102c3b!important;font-weight:850!important;opacity:1!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-promo span,#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-profile-row .copy span,#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-profile-row .copy small,#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-wallet-note,#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content .ml-empty{color:#405968!important;-webkit-text-fill-color:#405968!important;font-weight:650!important;opacity:1!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content :is(.ml-stat,.ml-promo,.ml-profile-card,.ml-wallet-note,.ml-empty){color:#102c3b!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-content :is(.ml-stat,.ml-promo,.ml-profile-card) :is(p,span,small,label,b,strong,h3,h4){opacity:1!important}#ml-admin-workspace:not(.ml-admin-dark) .ml-admin-main :is(.ml-admin-pagehead p,.ml-admin-date,.ml-admin-crumb){color:#405968!important;-webkit-text-fill-color:#405968!important;font-weight:650!important;opacity:1!important}@media(max-width:720px){#ml-admin-workspace .ml-admin-hero-copy{padding:16px 12px!important;width:100%!important;max-width:100%!important}#ml-admin-workspace .ml-admin-hero-panel{min-height:250px!important}}';
      document.head.appendChild(adminHeroCleanTypographyFix);
      const adminCountry = document.querySelector('#scr-admin-login .ml-admin-phone>span.ml-admin-country');
      if (adminCountry) {
        adminCountry.style.setProperty('background-color', '#ffffff', 'important');
        adminCountry.style.setProperty('background-image', 'none', 'important');
        adminCountry.style.setProperty('color', '#111827', 'important');
        adminCountry.style.setProperty('-webkit-text-fill-color', '#111827', 'important');
        adminCountry.style.setProperty('border-color', '#d7e1e8', 'important');
        adminCountry.style.setProperty('opacity', '1', 'important');
      }
    }
  }

  function installAdminTabIsolation() {
    if (typeof window.switchTab !== 'function' || window.switchTab.__mlAdminPremiumIsolated) return;
    var originalSwitchTab = window.switchTab;
    var isolatedSwitchTab = function (tabName) {
      if (tabName === 'admindash' && adminIsModeratorOnly()) {
        var tabs = ['home','catpage','store','cart','orders','profile','vendordash','riderdash','admindash'];
        tabs.forEach(function (name) { var node = document.getElementById('tab-' + name); if (node) node.style.display = name === 'admindash' ? 'block' : 'none'; });
        var bottomNav = document.getElementById('bnav'); if (bottomNav) bottomNav.style.display = 'none';
        if (window.S) window.S.curTab = 'admindash';
        ensureAdminWorkspace();
        window.setTimeout(function () { ensureAdminWorkspace(); applyAdminRoleWorkspace(document.getElementById('ml-admin-workspace')); adminNavigate('moderatorVendors'); }, 0);
        return true;
      }
      var result = originalSwitchTab.apply(this, arguments);
      if (tabName === 'admindash') {
        // Let the shared app update its internal tab state, then force the
        // dedicated premium Admin shell to own the visible dashboard surface.
        ensureAdminWorkspace();
        window.setTimeout(function () {
          ensureAdminWorkspace();
          var adminTab = document.getElementById('tab-admindash');
          var appScreen = document.getElementById('scr-app');
          if (adminTab) {
            adminTab.style.setProperty('display', 'block', 'important');
            adminTab.style.setProperty('height', 'auto', 'important');
            adminTab.style.setProperty('min-height', '100vh', 'important');
            adminTab.style.setProperty('overflow', 'visible', 'important');
          }
          if (appScreen) appScreen.style.setProperty('overflow', 'visible', 'important');
          // switchTab('admindash') already starts the overview request. Only
          // mark the Overview navigation item active here; do not fire a
          // second or third dashboard refresh during the login transition.
          document.querySelectorAll('[data-ml-admin-route]').forEach(function (el) {
            var active = el.getAttribute('data-ml-admin-route') === 'overview';
            el.classList.toggle('is-active', active);
            el.setAttribute('aria-current', active ? 'page' : 'false');
          });
        }, 0);
      }
      return result;
    };
    isolatedSwitchTab.__mlAdminPremiumIsolated = true;
    window.switchTab = isolatedSwitchTab;
  }

  function installAdminGuards() {
    installAdminWorkspaceStyles();
    installAdminTabIsolation();
    if (document.getElementById('scr-app') && document.getElementById('scr-app').classList.contains('active')) ensureAdminWorkspace();
    buildAdminLogin();
    if (document.getElementById('scr-admin-login') &&
        document.getElementById('scr-admin-login').classList.contains('active')) {
      unlockAdminLoginViewport();
    }
    normalizeAdminAuthResponse();
    window.goOnboard = openAdmin;
    window.goAuth = openAdmin;
    window.__mlRouteAfterSplash = openAdmin;
    window.mlForgetRememberedDevice = openAdmin;

    if (typeof window.showScreen === 'function' && !window.__ML_ADMIN_SHOWSCREEN_GUARD) {
      var originalShowScreen = window.showScreen;
      window.showScreen = function (id) {
        if (id === 'scr-onboard' || id === 'scr-auth' ||
            id === 'scr-splash' || id === 'scr-returning') return openAdmin();
        var result = originalShowScreen.apply(this, arguments);
        if (id === 'scr-app') {
          window.setTimeout(function () { installAdminWorkspaceStyles(); ensureAdminWorkspace(); }, 0);
        }
        return result;
      };
      window.__ML_ADMIN_SHOWSCREEN_GUARD = true;
    }

    if (!window.__ML_ADMIN_SCREEN_OBSERVER && window.MutationObserver) {
      var observer = new MutationObserver(function () {
        // This observer is only needed to keep the dedicated host on the Admin
        // login until authentication. Once the authenticated app is active,
        // mount the workspace once and disconnect. Observing every dashboard
        // class/DOM mutation after login caused unnecessary repeated work on
        // low-memory mobile browsers.
        var appScreen = document.getElementById('scr-app');
        if (appScreen && appScreen.classList.contains('active') &&
            window.AdminSession && window.AdminSession.active) {
          installAdminWorkspaceStyles();
          ensureAdminWorkspace();
          if (window.__ML_ADMIN_SCREEN_OBSERVER) {
            window.__ML_ADMIN_SCREEN_OBSERVER.disconnect();
            window.__ML_ADMIN_SCREEN_OBSERVER = null;
          }
          return;
        }
        var activeAdminLogin = document.getElementById('scr-admin-login');
        if (activeAdminLogin && activeAdminLogin.classList.contains('active')) {
          var adminPin = activeAdminLogin.querySelector('#admin-password');
          var adminButton = activeAdminLogin.querySelector('#admin-lbtn');
          var adminShield = activeAdminLogin.querySelector('.ml-admin-shield');
          if (!adminPin || !adminButton || !adminShield) buildAdminLogin();
        }
        var customerScreen = document.querySelector(
          '#scr-onboard.active,#scr-auth.active,#scr-returning.active'
        );
        if (!customerScreen) return;
        customerScreen.classList.remove('active');
        openAdmin();
      });
      observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
      window.__ML_ADMIN_SCREEN_OBSERVER = observer;
    }

    var app = document.getElementById('scr-app');
    var login = document.getElementById('scr-admin-login');
    if (app && app.classList.contains('active')) return;
    var splash = document.getElementById('scr-splash');
    if (login && !login.classList.contains('active') && !(splash && splash.classList.contains('active'))) openAdmin();
  }

  function enablePinAutofillAndSubmit() {
    // Never submit automatically when the PIN reaches four digits.
    // Mobile keyboards/autofill may dispatch input/change before the user
    // has finished reviewing the phone/network fields. Require explicit tap
    // on Sign in or deliberate Enter from the PIN field.
    var pin = document.getElementById('admin-password');
    if (pin) {
      pin.setAttribute('autocomplete', 'off');
      pin.setAttribute('inputmode', 'numeric');
      pin.setAttribute('maxlength', '4');
    }
  }

  function installAdminExplicitSubmit() {
    if (window.__ML_ADMIN_EXPLICIT_SUBMIT_INSTALLED) return;
    var button = document.getElementById('admin-lbtn');
    var pin = document.getElementById('admin-password');
    if (!button || !pin) return;
    window.__ML_ADMIN_EXPLICIT_SUBMIT_INSTALLED = true;
    function submit(event) {
      if (event) { event.preventDefault(); event.stopPropagation(); if (event.stopImmediatePropagation) event.stopImmediatePropagation(); }
      if (window.__ML_ADMIN_SUBMIT_DISPATCHING || window.__ML_ADMIN_LOGIN_IN_FLIGHT) return;
      var login = window.doAdminLogin;
      if (typeof login !== 'function') {
        var err = document.getElementById('admin-auth-err');
        if (err) { err.textContent = 'Secure sign-in is still starting. Please wait a moment and try again.'; err.style.display = 'block'; }
        return;
      }
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      button.textContent = 'Connecting securely…';
      var errBox = document.getElementById('admin-auth-err');
      if (errBox) { errBox.textContent = 'Connecting to the MarketLink server securely…'; errBox.style.display = 'block'; errBox.setAttribute('role','status'); }
      window.__ML_ADMIN_SUBMIT_DISPATCHING = true;
      Promise.resolve().then(function () { return login(); }).catch(function (error) {
        var box = document.getElementById('admin-auth-err');
        if (box) { box.textContent = String(error && (error.message || error.error) || 'Sign-in could not be completed. Please try again.'); box.style.display = 'block'; box.setAttribute('role','alert'); }
      }).finally(function () {
        window.__ML_ADMIN_SUBMIT_DISPATCHING = false;
        var active = document.getElementById('scr-admin-login');
        if (active && active.classList.contains('active')) {
          button.disabled = false;
          button.removeAttribute('aria-busy');
          button.textContent = 'Sign in securely';
        }
      });
    }
    button.removeAttribute('onclick');
    button.addEventListener('click', submit, true);
    pin.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') submit(event);
    }, true);
  }

  function showAdminBootDiagnostic(error) {
    var active = document.querySelector('.screen.active');
    if (active) return;
    var login = document.getElementById('scr-admin-login');
    if (login) {
      login.classList.add('active');
      login.style.display = 'block';
      var note = document.getElementById('ml-admin-boot-diagnostic');
      if (!note) {
        note = document.createElement('div');
        note.id = 'ml-admin-boot-diagnostic';
        note.setAttribute('role', 'alert');
        note.style.cssText = 'max-width:460px;margin:12px auto;padding:12px 14px;border:1px solid #d97706;border-radius:12px;background:#fff7ed;color:#7c2d12;font:12px/1.5 system-ui,sans-serif;overflow-wrap:anywhere';
        login.appendChild(note);
      }
      note.textContent = 'Admin portal startup recovered. ' + String(error && error.message || 'A page component did not initialize.') + ' You can still sign in; if this persists, send this message to support.';
    }
  }

  try {
    installAdminGuards();
    normalizeAdminAuthResponse();
    installAdminPhoneSubmit();
    enablePinAutofillAndSubmit();
    installAdminExplicitSubmit();
  } catch (bootError) {
    showAdminBootDiagnostic(bootError);
    if (window.console && console.error) console.error('[MarketLink Admin] Startup recovery:', bootError);
  }
  window.addEventListener('error', function (event) {
    if (!document.querySelector('.screen.active')) showAdminBootDiagnostic(event.error || event.message);
  });
  window.addEventListener('unhandledrejection', function (event) {
    if (!document.querySelector('.screen.active')) showAdminBootDiagnostic(event.reason);
  });
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      window.setTimeout(function () { installAdminGuards(); enablePinAutofillAndSubmit(); installAdminExplicitSubmit(); }, 50);
      window.setTimeout(function () { installAdminGuards(); enablePinAutofillAndSubmit(); installAdminExplicitSubmit(); }, 250);
    }, { once: true });
  } else {
    window.setTimeout(function () { installAdminGuards(); enablePinAutofillAndSubmit(); }, 50);
    window.setTimeout(function () { installAdminGuards(); enablePinAutofillAndSubmit(); }, 250);
  }
})();