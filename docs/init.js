(function () {
  var metaVer = document.querySelector('meta[name="app-version"]');
  window.APP_VERSION = metaVer ? metaVer.getAttribute('content') : '';

  function warmCache() {
    var controller = navigator.serviceWorker.controller;
    if (!controller) return;
    var urls = performance.getEntriesByType('resource')
      .map(function (entry) { return entry.name; })
      .filter(function (name) { return name.indexOf(window.location.origin + '/') === 0; });
    urls.push(window.location.href.split('#')[0]);
    controller.postMessage({ type: 'warm-cache', urls: urls });
  }

  if ('serviceWorker' in navigator) {
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.getRegistrations().then(function (regs) {
      regs.forEach(function (reg) {
        var scriptURL = (reg.active && reg.active.scriptURL) || (reg.installing && reg.installing.scriptURL) || '';
        if (!scriptURL.includes('sw.js')) reg.unregister();
      });
    });

    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js');

      navigator.serviceWorker.addEventListener('controllerchange', function () {
        var ver = window.APP_VERSION;
        if (!hadController || !ver || sessionStorage.getItem('sw_reloaded') === ver) {
          warmCache();
          return;
        }
        fetch('./index.html', { cache: 'no-store' })
          .then(function (res) { return res.ok ? res.text() : ''; })
          .then(function (html) {
            var match = /<meta name="app-version" content="([\w-]+)"/.exec(html);
            if (!match || match[1] === ver) {
              warmCache();
              return;
            }
            sessionStorage.setItem('sw_reloaded', ver);
            window.location.reload();
          })
          .catch(function () {});
      });
    });
  }

  function initMobileTabs() {
    var tabs = Array.prototype.slice.call(document.querySelectorAll('.mobile-tab'));

    function setTab(targetClass) {
      tabs.forEach(function (t) {
        var on = t.dataset.target === targetClass;
        t.classList.toggle('active', on);
        t.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      document.querySelectorAll('.app-grid .left-col, .app-grid .right-col')
        .forEach(function (col) { col.classList.remove('tab-active'); });
      var target = document.querySelector('.app-grid .' + targetClass);
      if (target) target.classList.add('tab-active');
    }

    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () { setTab(tab.dataset.target); });
    });

    // Wybór kategorii albo „Ekran główny” przy otwartym koszyku przełącza na „Kalkulator”.
    // Samo hashchange nie wystarcza: ponowne kliknięcie aktywnej kategorii nie zmienia hasha.
    document.addEventListener('click', function (e) {
      var link = e.target && e.target.closest
        ? e.target.closest('.category-nav-button, .home-start-btn')
        : null;
      if (link) setTab('left-col');
    });
    window.addEventListener('hashchange', function () { setTab('left-col'); });

    setTab('left-col');

    // Zakładki są przyklejone pod nagłówkiem: jego wysokość trafia do CSS (--site-header-h).
    var header = document.querySelector('.site-header');
    if (header) {
      var syncHeaderHeight = function () {
        document.documentElement.style.setProperty('--site-header-h', header.offsetHeight + 'px');
      };
      syncHeaderHeight();
      if (window.ResizeObserver) new ResizeObserver(syncHeaderHeight).observe(header);
      else window.addEventListener('resize', syncHeaderHeight);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMobileTabs);
  } else {
    initMobileTabs();
  }
})();
