const I18N = {};
const SUPPORTED_LANGS = ['fi', 'en', 'sv'];

let currentLang = (function () {
    try {
        const saved = localStorage.getItem('inficurrent_lang');
        if (saved && SUPPORTED_LANGS.includes(saved)) return saved;
        const nav = (navigator.language || 'fi').slice(0, 2).toLowerCase();
        return SUPPORTED_LANGS.includes(nav) ? nav : 'fi';
    } catch (e) {
        return 'fi';
    }
})();

function t(key, vars) {
    let str = I18N[currentLang] ? I18N[currentLang][key] : undefined;
    if (str === undefined && I18N.fi) str = I18N.fi[key];
    if (str === undefined) return undefined;
    if (vars) {
        for (const k in vars) str = str.split('{' + k + '}').join(vars[k]);
    }
    return str;
}

function applyStaticTexts() {
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const val = t(el.getAttribute('data-i18n'));
        if (val !== undefined) el.textContent = val;
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const val = t(el.getAttribute('data-i18n-placeholder'));
        if (val !== undefined) el.setAttribute('placeholder', val);
    });
    document.querySelectorAll('[data-i18n-aria]').forEach(el => {
        const val = t(el.getAttribute('data-i18n-aria'));
        if (val !== undefined) el.setAttribute('aria-label', val);
    });
    document.documentElement.lang = currentLang;
    const title = t('meta_title');
    if (title) document.title = title;
    const desc = t('meta_desc');
    if (desc) {
        const meta = document.querySelector('meta[name="description"]');
        if (meta) meta.setAttribute('content', desc);
    }
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle && title) ogTitle.setAttribute('content', title);
    const ogDescription = document.querySelector('meta[property="og:description"]');
    if (ogDescription && desc) ogDescription.setAttribute('content', desc);
    const ogLocale = t('meta_og_locale');
    if (ogLocale) {
        const og = document.querySelector('meta[property="og:locale"]');
        if (og) og.setAttribute('content', ogLocale);
    }
}

function setLanguage(lang) {
    if (!SUPPORTED_LANGS.includes(lang)) return;
    currentLang = lang;
    try { localStorage.setItem('inficurrent_lang', lang); } catch (e) {}
    applyStaticTexts();
    const sel = document.getElementById('langSelect');
    if (sel) sel.value = lang;
    if (typeof refreshDynamicTexts === 'function') refreshDynamicTexts();
}

function initI18n() {
    applyStaticTexts();
    const sel = document.getElementById('langSelect');
    if (sel) {
        sel.value = currentLang;
        sel.addEventListener('change', e => setLanguage(e.target.value));
    }
    if (typeof refreshDynamicTexts === 'function') refreshDynamicTexts();
}
