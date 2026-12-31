(function () {
  var metaVer = document.querySelector('meta[name="app-version"]');
  window.APP_VERSION = metaVer ? metaVer.getAttribute('content') : '';

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then(function (regs) {
      regs.forEach(function (reg) {
        var scriptURL = (reg.active && reg.active.scriptURL) || (reg.installing && reg.installing.scriptURL) || '';
        if (!scriptURL.includes('sw.js')) reg.unregister();
      });
    });

    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js');

      navigator.serviceWorker.addEventListener('controllerchange', function () {
        var ver = window.APP_VERSION || 'unknown';
        if (sessionStorage.getItem('sw_reloaded') !== ver) {
          sessionStorage.setItem('sw_reloaded', ver);
          window.location.reload();
        }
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
