(() => {
  'use strict';
  const KEY = 'lchat:theme';
  const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function stored() {
    try {
      const value = localStorage.getItem(KEY);
      return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
    } catch {
      return 'system';
    }
  }

  function resolve(mode) {
    if (mode === 'dark' || mode === 'light') return mode;
    return media && media.matches ? 'dark' : 'light';
  }

  function apply(mode = stored()) {
    const resolved = resolve(mode);
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themeMode = mode;
    document.documentElement.style.colorScheme = resolved;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = resolved === 'dark' ? '#101722' : '#0c9fe6';
    window.dispatchEvent(new CustomEvent('lchat:themechange', {
      detail: { mode, resolved }
    }));
    return resolved;
  }

  function set(mode) {
    const value = mode === 'light' || mode === 'dark' ? mode : 'system';
    try { localStorage.setItem(KEY, value); } catch { /* ignore */ }
    return apply(value);
  }

  window.LCTheme = { get: stored, set, apply, resolve };

  apply();
  if (media) {
    const onChange = () => {
      if (stored() === 'system') apply('system');
    };
    if (media.addEventListener) media.addEventListener('change', onChange);
    else if (media.addListener) media.addListener(onChange);
  }
})();
