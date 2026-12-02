(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const loading = $('loading');
  const needLogin = $('need-login');
  const form = $('decrypt-form');
  const saltInput = $('salt');
  const button = $('decrypt-btn');
  const errorBox = $('error');
  const result = $('result');
  const codeBox = $('code');
  const counterBox = $('counter');

  function showOnly(element) {
    [loading, needLogin, form].forEach((node) => node.classList.add('hidden'));
    element.classList.remove('hidden');
  }

  async function checkDeveloper() {
    try {
      const response = await fetch('/api/me', { credentials: 'same-origin' });
      const data = await response.json();
      if (!response.ok || !data.user || data.user.role !== 'developer') {
        showOnly(needLogin);
        return;
      }
      showOnly(form);
      const querySalt = new URLSearchParams(location.search).get('salt');
      if (querySalt) saltInput.value = querySalt.replace(/(\d{6})(?=\d)/g, '$1 ');
      saltInput.focus();
    } catch {
      showOnly(needLogin);
    }
  }

  async function decrypt(event) {
    event.preventDefault();
    const salt = saltInput.value.replace(/[\s-]/g, '');
    errorBox.textContent = '';
    if (!/^\d{18}$/.test(salt)) {
      errorBox.textContent = '恢复盐必须是 18 位数字';
      saltInput.focus();
      return;
    }
    button.disabled = true;
    button.textContent = '解密中…';
    try {
      const response = await fetch('/api/admin/recovery/decrypt', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ salt })
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        if (response.status === 401 || response.status === 403) {
          errorBox.textContent = '开发者登录已失效，请重新登录';
        } else {
          errorBox.textContent = data.error || '解密失败';
        }
        return;
      }
      result.hidden = false;
      codeBox.textContent = data.code;
      counterBox.textContent = `第 ${data.counter} 次解读 · 旧码已失效`;
    } catch {
      errorBox.textContent = '网络错误，请稍后重试';
    } finally {
      button.disabled = false;
      button.textContent = '解密并生成新的 8 位码';
    }
  }

  $('copy').addEventListener('click', async () => {
    const code = codeBox.textContent.trim();
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      $('copy').textContent = '已复制';
      setTimeout(() => { $('copy').textContent = '复制找回码'; }, 1200);
    } catch {
      errorBox.textContent = '复制失败，请手动选中';
    }
  });

  form.addEventListener('submit', decrypt);
  checkDeveloper();
})();
