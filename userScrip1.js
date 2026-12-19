/* === ẨN "ĐĂNG NHẬP" Ở SIDEBAR & ĐƯA VÀO "CÀI ĐẶT" (V5 - DÙNG ENDPOINT GỐC CỦA CÀI ĐẶT) === */
(() => {
    if (window.__ltlMoveSignInV5) return;
    window.__ltlMoveSignInV5 = true;

    const SIGNIN_RE = /^(đăng nhập|sign in)$/i;
    const PURCHASES_RE = /giao\s*dịch\s*mua|purchases|memberships/i;
    const normalize = t => (t || '').replace(/\s+/g, ' ').trim();

    let savedSignInEndpoint = null;
    let sawSignedOut = false;

    // CSS ẩn cứng nút Đăng nhập ở sidebar
    try {
        const st = document.createElement('style');
        st.textContent = '[data-ltl-hidden-signin="1"]{display:none!important;visibility:hidden!important;height:0!important;min-height:0!important;margin:0!important;padding:0!important;overflow:hidden!important;pointer-events:none!important;}';
        (document.head || document.documentElement).appendChild(st);
    } catch (_) {}

    function pressDownKey() {
        const ev = document.createEvent('Event');
        ev.initEvent('keydown', true, true);
        ev.keyCode = 40;
        ev.which = 40;
        document.dispatchEvent(ev);
    }

    function getText(obj) {
        if (!obj) return '';
        if (typeof obj.simpleText === 'string') return obj.simpleText.trim();
        if (Array.isArray(obj.runs)) return obj.runs.map(r => (r && r.text) || '').join('').trim();
        return '';
    }

    // 1. Quét response guide để gỡ nút Đăng nhập ở sidebar & ghi nhận trạng thái chưa đăng nhập
    function scanGuideForSignIn(node, depth) {
        if (!node || typeof node !== 'object' || depth > 7) return;
        if (Array.isArray(node)) {
            for (let i = node.length - 1; i >= 0; i--) {
                const it = node[i];
                if (!it || typeof it !== 'object') continue;
                const r = it.guideAccountEntryRenderer || it.guideEntryRenderer || it.guideSigninPromoRenderer;
                if (r && typeof r === 'object') {
                    const ep = r.navigationEndpoint || r.serviceEndpoint;
                    const title = getText(r.formattedTitle || r.title);
                    if ((ep && (ep.signInEndpoint || ep.requestAccountSelectorCommand)) || SIGNIN_RE.test(title)) {
                        if (ep) savedSignInEndpoint = ep;
                        sawSignedOut = true;
                        node.splice(i, 1);
                        continue;
                    }
                }
                scanGuideForSignIn(it, depth + 1);
            }
            return;
        }
        const keys = Object.keys(node);
        for (let i = 0; i < keys.length; i++) {
            const k = keys[i];
            const val = node[k];
            if (!val || typeof val !== 'object') continue;
            if ((k === 'guideAccountEntryRenderer' || k === 'guideSigninPromoRenderer' || k === 'header') && !Array.isArray(val)) {
                const ep = val.navigationEndpoint || val.serviceEndpoint;
                const title = getText(val.formattedTitle || val.title);
                if ((ep && (ep.signInEndpoint || ep.requestAccountSelectorCommand)) || SIGNIN_RE.test(title)) {
                    if (ep) savedSignInEndpoint = ep;
                    sawSignedOut = true;
                    delete node[k];
                    continue;
                }
            }
            scanGuideForSignIn(val, depth + 1);
        }
    }

    // Tìm và nhân bản nguyên gốc serviceEndpoint từ "Giao dịch mua và gói thành viên"
    function findPurchasesSignInEndpoint(items) {
        for (let i = 0; i < items.length; i++) {
            const col = items[i] && items[i].settingCategoryCollectionRenderer;
            if (!col || !Array.isArray(col.items)) continue;
            const catTitle = getText(col.title);
            const catId = String(col.categoryId || '');

            for (let j = 0; j < col.items.length; j++) {
                const action = col.items[j] && col.items[j].settingActionRenderer;
                if (!action || !action.serviceEndpoint) continue;
                const itemTitle = getText(action.title);
                const itemId = String(action.itemId || '');

                if (PURCHASES_RE.test(catTitle) || PURCHASES_RE.test(itemTitle) ||
                    /PURCHASE|MEMBERSHIP/i.test(catId) || /PURCHASE|MEMBERSHIP/i.test(itemId)) {
                    try {
                        return JSON.parse(JSON.stringify(action.serviceEndpoint));
                    } catch (_) {
                        return action.serviceEndpoint;
                    }
                }
            }
        }
        return null;
    }

    function isLoggedOut() {
        if (sawSignedOut || savedSignInEndpoint) return true;
        try {
            if (window.yt && window.yt.config_ && window.yt.config_.LOGGED_IN === false) return true;
        } catch (_) {}
        return false;
    }

    // 2. Chèn mục "Đăng nhập" vào màn hình Cài đặt dùng endpoint của "Giao dịch mua và gói thành viên"
    function injectSignInToSettings(data) {
        if (!data || typeof data !== 'object' || !data.title || !data.title.runs || !Array.isArray(data.items)) return;
        if (!data.items.some(it => it && it.settingCategoryCollectionRenderer)) return;
        if (data.items.some(it => it && it.settingCategoryCollectionRenderer &&
            it.settingCategoryCollectionRenderer.categoryId === 'ltl_signin_category')) return;
        if (!isLoggedOut()) return;

        const endpoint = findPurchasesSignInEndpoint(data.items) || savedSignInEndpoint || { signInEndpoint: {} };
        const signInCategory = {
            settingCategoryCollectionRenderer: {
                categoryId: 'ltl_signin_category',
                focused: false,
                trackingParams: 'null',
                items: [{
                    settingActionRenderer: {
                        title: { runs: [{ text: 'Đăng nhập' }] },
                        summary: { runs: [{ text: 'Đăng nhập tài khoản Google / YouTube' }] },
                        actionLabel: { runs: [{ text: 'Đăng nhập' }] },
                        itemId: 'ltl_signin_action',
                        serviceEndpoint: endpoint,
                        trackingParams: 'null'
                    }
                }]
            }
        };
        data.items.splice(Math.min(1, data.items.length), 0, signInCategory);
    }

    const prevParse = JSON.parse;
    const wrappedParse = function () {
        const res = prevParse.apply(this, arguments);
        try {
            if (res && typeof res === 'object') {
                if (Array.isArray(res.items) && res.items.some(it => it && (it.guideSectionRenderer || it.guideAccountEntryRenderer || it.guideEntryRenderer))) {
                    scanGuideForSignIn(res, 0);
                }
                injectSignInToSettings(res);
            }
        } catch (_) {}
        return res;
    };
    JSON.parse = wrappedParse;
    window.JSON.parse = wrappedParse;
    if (window._yttv && typeof window._yttv === 'object') {
        Object.keys(window._yttv).forEach(k => {
            const item = window._yttv[k];
            if (item && item.JSON && typeof item.JSON.parse === 'function') {
                item.JSON.parse = wrappedParse;
            }
        });
    }

    // 3. Ẩn trực tiếp nút "Đăng nhập" trong DOM sidebar + chống D-pad focus nhầm
    let lastBounce = 0;
    function hideSidebarSignInDom() {
        const guide = document.querySelector('ytlr-guide-response');
        if (!guide) return;

        const nodes = guide.querySelectorAll(
            'ytlr-guide-account-entry-renderer, ytlr-guide-entry-renderer, ytlr-guide-signin-promo-renderer, ytlr-button-renderer, [role="button"]'
        );
        for (let i = 0; i < nodes.length; i++) {
            const el = nodes[i];
            const txt = normalize(el.textContent);
            if (!SIGNIN_RE.test(txt)) continue;

            sawSignedOut = true;
            const row = el.closest('ytlr-guide-account-entry-renderer, ytlr-guide-entry-renderer, ytlr-guide-signin-promo-renderer') || el;
            if (row.getAttribute('data-ltl-hidden-signin') !== '1') {
                row.setAttribute('data-ltl-hidden-signin', '1');
                row.setAttribute('aria-hidden', 'true');
                row.setAttribute('tabindex', '-1');
                row.setAttribute('hybridnavfocusable', 'false');
            }

            if (row.classList.contains('zylon-focus') || row.querySelector('.zylon-focus')) {
                const now = Date.now();
                if (now - lastBounce > 120) {
                    lastBounce = now;
                    pressDownKey();
                }
            }
        }
    }

    const startObserver = () => {
        if (!document.body) return setTimeout(startObserver, 200);
        hideSidebarSignInDom();
        new MutationObserver(hideSidebarSignInDom).observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['class']
        });
    };
    startObserver();
})();
