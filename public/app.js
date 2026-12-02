/* ==========================================================================
   LChat 前端
   ========================================================================== */
(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const dom = {
    splash: $('#splash'),
    authView: $('#auth-view'),
    tabLogin: $('#tab-login'),
    tabRegister: $('#tab-register'),
    loginForm: $('#login-form'),
    loginId: $('#login-id'),
    loginPassword: $('#login-password'),
    authError: $('#auth-error'),
    authNotice: $('#auth-notice'),
    authNoticeTitle: $('#auth-notice-title'),
    authNoticeText: $('#auth-notice-text'),
    registerForm: $('#register-form'),
    registerNickname: $('#register-nickname'),
    registerPassword: $('#register-password'),
    registerConfirm: $('#register-confirm'),
    registerError: $('#register-error'),

    appView: $('#app-view'),
    railAvatar: $('#rail-avatar'),
    meAvatar: $('#me-avatar'),
    railUnread: $('#rail-unread'),
    railRequestDot: $('#rail-request-dot'),
    railNav: $('.rail-nav'),
    btnRailSettings: $('#btn-rail-settings'),
    btnRailLogout: $('#btn-rail-logout'),
    railAdmin: $('#rail-admin'),
    btnForgotPassword: $('#btn-forgot-password'),

    listTitle: $('#list-title'),
    listSubtitle: $('#list-subtitle'),
    btnNewGroup: $('#btn-new-group'),
    btnJoinGroup: $('#btn-join-group'),
    btnManageChats: $('#btn-manage-chats'),
    batchBar: $('#batch-bar'),
    batchCount: $('#batch-count'),
    batchSelectAll: $('#batch-select-all'),
    batchClear: $('#batch-clear'),
    batchCancel: $('#batch-cancel'),
    conversationFilter: $('#conversation-filter'),
    chatsPane: $('#chats-pane'),
    conversationList: $('#conversation-list'),
    chatsEmpty: $('#chats-empty'),
    contactsPane: $('#contacts-pane'),
    friendCount: $('#friend-count'),
    requestCount: $('#request-count'),
    addFriendForm: $('#add-friend-form'),
    friendSearch: $('#friend-search'),
    searchResults: $('#search-results'),
    groupSearchForm: $('#group-search-form'),
    groupSearch: $('#group-search'),
    groupSearchResults: $('#group-search-results'),
    friendsList: $('#friends-list'),
    requestsList: $('#requests-list'),
    contactsEmpty: $('#contacts-empty'),

    chatPanel: $('#chat-panel'),
    chatEmpty: $('#chat-empty'),
    chatMain: $('#chat-main'),
    btnBack: $('#btn-back'),
    chatAvatarBtn: $('#chat-avatar-btn'),
    chatAvatar: $('#chat-avatar'),
    chatTitle: $('#chat-title'),
    chatSubtitle: $('#chat-subtitle'),
    chatSpark: $('#chat-spark'),
    chatSparkText: $('#chat-spark-text'),
    btnChatInfo: $('#btn-chat-info'),
    btnChatMore: $('#btn-chat-more'),
    chatDissolved: $('#chat-dissolved'),
    msgSelectBar: $('#msg-select-bar'),
    msgSelectCount: $('#msg-select-count'),
    msgSelectDelete: $('#msg-select-delete'),
    msgSelectCancel: $('#msg-select-cancel'),
    messageScroll: $('#message-scroll'),
    loadMore: $('#load-more'),
    messageList: $('#message-list'),
    messageEmpty: $('#message-empty'),
    scrollBottom: $('#scroll-bottom'),
    messageInput: $('#message-input'),
    btnSend: $('#btn-send'),
    btnEmoji: $('#btn-emoji'),
    btnImage: $('#btn-image'),
    imageInput: $('#image-input'),
    btnFlash: $('#btn-flash'),
    btnVoice: $('#btn-voice'),
    recordingHint: $('#recording-hint'),
    recordingTime: $('#recording-time'),
    recordingCancel: $('#recording-cancel'),
    recordingStop: $('#recording-stop'),
    replyPreview: $('#reply-preview'),
    replyPreviewTitle: $('#reply-preview-title'),
    replyPreviewBody: $('#reply-preview-body'),
    replyPreviewCancel: $('#reply-preview-cancel'),
    reeditPreview: $('#reedit-preview'),
    reeditPreviewBody: $('#reedit-preview-body'),
    reeditPreviewCancel: $('#reedit-preview-cancel'),

    momentsPanel: $('#moments-panel'),
    momentsFeed: $('#moments-feed'),
    momentsMore: $('#moments-more'),
    momentsEmpty: $('#moments-empty'),
    momentInput: $('#moment-input'),
    momentVisibility: $('#moment-visibility'),
    momentCount: $('#moment-count'),
    momentComposerAvatar: $('#moment-composer-avatar'),
    btnPublishMoment: $('#btn-publish-moment'),
    btnMomentsRefresh: $('#btn-moments-refresh'),
    adminPanel: $('#admin-panel'),
    adminSubtitle: $('#admin-subtitle'),
    adminContent: $('#admin-content'),
    btnAdminRefresh: $('#btn-admin-refresh'),
    mePanel: $('#me-panel'),
    meContent: $('#me-content'),
    btnMeTheme: $('#btn-me-theme'),

    emojiPopover: $('#emoji-popover'),
    emojiGrid: $('#emoji-grid'),
    modalRoot: $('#modal-root'),
    modalCard: $('#modal-card'),
    toastStack: $('#toast-stack'),

    btnEmptyGroup: $('#btn-empty-group')
  };

  const AVATAR_COLORS = [
    '#12b7f5', '#5b8ff9', '#7c6cf5', '#f06a9d', '#ff8f3c',
    '#f2b01e', '#2fbf8f', '#38a3a5', '#e05a5a', '#8b6f47'
  ];

  const EMOJIS = [
    '😀', '😄', '😁', '😆', '😅', '🤣', '😂', '🙂',
    '😉', '😊', '😍', '🥰', '😘', '😜', '🤪', '🤨',
    '🧐', '🤓', '😎', '🥳', '😏', '😒', '😞', '😔',
    '😟', '😕', '🙁', '😣', '😖', '😫', '😩', '🥺',
    '😢', '😭', '😤', '😠', '😡', '🤬', '🤯', '😳',
    '🥵', '🥶', '😱', '😨', '😰', '😥', '😓', '🤗',
    '🤔', '🤭', '🤫', '🤥', '😶', '😐', '😑', '😬',
    '🙄', '😯', '😦', '😧', '😮', '😲', '🥱', '😴',
    '🤤', '😪', '😵', '🤐', '🥴', '🤢', '🤮', '🤧',
    '😷', '🤒', '🤕', '🤑', '🤠', '😈', '👿', '👻',
    '💩', '🤡', '👍', '👎', '👌', '✌️', '🤞', '🤟',
    '🤘', '🤙', '👈', '👉', '👆', '👇', '☝️', '👏',
    '🙌', '🤝', '🙏', '💪', '❤️', '🧡', '💛', '💚',
    '💙', '💜', '🖤', '🤍', '💔', '💕', '💖', '✨',
    '🎉', '🎊', '🔥', '💯', '⭐', '🌙', '☀️', '🌈',
    '🍉', '🍓', '🍰', '☕', '🍻', '🎮', '🎵', '🚀'
  ];

  const state = {
    me: null,
    conversations: [],
    friends: [],
    requests: [],
    activeId: null,
    messages: [],
    typingIds: new Set(),
    latestId: 0,
    hasMore: false,
    loadingOlder: false,
    view: 'chats',
    contactTab: 'friends',
    filter: '',
    syncing: false,
    sending: false,
    pollingTimer: null,
    requestsReady: false,
    hasNewBelow: false,
    searchResults: [],
    markReadTimer: null,
    moments: [],
    momentsBefore: null,
    momentsHasMore: true,
    momentsLoading: false,
    momentsRequest: 0,
    comments: new Map(),
    groupSearchResults: [],
    groupSearchDone: false,
    adminSummary: null,
    recoverySalt: '',
    meHome: null,
    devices: null,
    devicesLoading: false,
    forceLogoutAt: 0,
    replyTo: null,
    reeditTarget: null,
    failedSend: null,
    reeditTimer: null,
    actionMenu: null,
    updateCursor: 0,
    pushStatus: null,
    pushSyncing: false,
    pushRegisteredKey: '',
    deepLinkHandled: false,
    msgSelect: { active: false, ids: new Set() },
    batchMode: { active: false, ids: new Set() }
  };

  // 多标签页同步：任意标签收到“被顶下线”后，广播给同源所有标签页
  const authChannel = typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel('lchat-auth')
    : null;

  /* ------------------------------------------------------------------ */
  /* 小工具                                                              */
  /* ------------------------------------------------------------------ */

  function icon(name) {
    return `<svg class="icon" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  }

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));
  }

  function safeColor(value) {
    return /^#[0-9a-fA-F]{6}$/.test(String(value || '')) ? value : '#12b7f5';
  }

  function initialOf(name) {
    const chars = Array.from(String(name || '').trim());
    return chars[0] || '?';
  }

  function avatarNode(name, color, className = '', banned = false, url = '') {
    const node = document.createElement('span');
    node.className = `avatar ${className}${banned ? ' is-banned-avatar' : ''}`.trim();
    node.style.setProperty('--avatar', banned ? '#d9534f' : safeColor(color));
    if (url && !banned) {
      node.classList.add('has-image');
      node.style.backgroundImage = `url("${url}")`;
      node.textContent = '';
    } else {
      node.textContent = banned ? '禁' : initialOf(name);
    }
    return node;
  }

  function avatarHtml(name, color, className = '', banned = false, url = '') {
    const base = `<span class="avatar ${esc(className)}${banned ? ' is-banned-avatar' : ''}" style="--avatar:${banned ? '#d9534f' : safeColor(color)}`;
    if (url && !banned) {
      return `${base};background-image:url(&quot;${esc(url)}&quot;)" data-has-image="1"></span>`;
    }
    return `${base}">${banned ? '禁' : esc(initialOf(name))}</span>`;
  }

  function setAvatar(element, name, color, banned = false, url = '') {
    if (!element) return;
    element.classList.toggle('is-banned-avatar', banned);
    element.style.setProperty('--avatar', banned ? '#d9534f' : safeColor(color));
    element.classList.toggle('has-image', Boolean(url) && !banned);
    if (url && !banned) {
      element.style.backgroundImage = `url("${url}")`;
      element.textContent = '';
    } else {
      element.style.backgroundImage = '';
      element.textContent = banned ? '禁' : initialOf(name);
    }
  }

  function bannedNameClass(user) {
    return user && user.banned ? ' is-banned-name' : '';
  }

  function toMs(value) {
    const number = Number(value) || 0;
    return number > 0 && number < 100000000000 ? number * 1000 : number;
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function clockOf(value) {
    const date = new Date(toMs(value));
    if (Number.isNaN(date.getTime())) return '';
    return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }

  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear()
      && a.getMonth() === b.getMonth()
      && a.getDate() === b.getDate();
  }

  function daySeparator(value) {
    const date = new Date(toMs(value));
    const now = new Date();
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    if (sameDay(date, now)) return '今天';
    if (sameDay(date, yesterday)) return '昨天';
    if (date.getFullYear() === now.getFullYear()) {
      return `${date.getMonth() + 1}月${date.getDate()}日`;
    }
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  }

  function relativeTime(value) {
    const date = new Date(toMs(value));
    if (Number.isNaN(date.getTime())) return '';
    const now = new Date();
    if (sameDay(date, now)) return clockOf(value);
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    if (sameDay(date, yesterday)) return '昨天';
    const diff = now.getTime() - date.getTime();
    if (diff < 7 * 86400000) {
      return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][date.getDay()];
    }
    return `${date.getMonth() + 1}/${date.getDate()}`;
  }

  function fullTime(value) {
    const date = new Date(toMs(value));
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${clockOf(value)}`;
  }

  function joinDate(value) {
    const date = new Date(toMs(value));
    if (Number.isNaN(date.getTime())) return '—';
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  }

  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  // 稳定的设备标识：localStorage 为真源，同时写入非 HttpOnly Cookie，
  // 让首次登录请求也能被服务端读到（Cookie 只是标识，不承担鉴权）。
  const DEVICE_ID_KEY = 'lchat:device-id';

  function ensureDeviceId() {
    let value = '';
    try { value = localStorage.getItem(DEVICE_ID_KEY) || ''; } catch { /* ignore */ }
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(value)) {
      // localStorage 被清空时优先复用 Cookie 里的旧标识，避免“清缓存即绕过设备禁止”
      const cookieValue = document.cookie
        .split(';')
        .map((item) => item.trim())
        .find((item) => item.startsWith('lchat_device='));
      const fromCookie = cookieValue
        ? decodeURIComponent(cookieValue.slice('lchat_device='.length))
        : '';
      value = /^[A-Za-z0-9_-]{8,64}$/.test(fromCookie) ? fromCookie : uuid();
      try { localStorage.setItem(DEVICE_ID_KEY, value); } catch { /* ignore */ }
    }
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `lchat_device=${encodeURIComponent(value)}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
    return value;
  }

  function debounce(fn, wait) {
    let timer = null;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), wait);
    };
  }

  function toast(message, type = 'info') {
    const node = document.createElement('div');
    node.className = `toast is-${type}`;
    node.innerHTML = icon(type === 'error' ? 'info' : type === 'success' ? 'check' : 'chat');
    const text = document.createElement('span');
    text.textContent = message;
    node.append(text);
    dom.toastStack.append(node);
    while (dom.toastStack.children.length > 4) {
      dom.toastStack.firstElementChild.remove();
    }
    setTimeout(() => {
      node.classList.add('is-leaving');
      setTimeout(() => node.remove(), 220);
    }, type === 'success' ? 2500 : 3600);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.append(area);
      area.select();
      try { document.execCommand('copy'); } catch { /* ignore */ }
      area.remove();
    }
    toast('已复制到剪贴板', 'success');
  }

  function getConversation(id = state.activeId) {
    return state.conversations.find((item) => item.id === id) || null;
  }

  function isMobile() {
    return window.matchMedia('(max-width: 780px)').matches;
  }

  function isStaffUser(user = state.me) {
    return Boolean(user && (user.role === 'admin' || user.role === 'developer'));
  }

  function isDeveloperUser(user = state.me) {
    return Boolean(user && user.role === 'developer');
  }

  function scopeLabel(visibility) {
    return visibility === 'public'
      ? '全平台可见'
      : visibility === 'friends'
        ? '好友可见'
        : '仅自己可见';
  }

  function recoverySaltKey(qqId) {
    return `lchat:recovery-salt:${qqId}`;
  }

  function formatRecoverySalt(salt) {
    return String(salt || '').replace(/(\d{6})(?=\d)/g, '$1 ');
  }

  function ensureRecoverySalt() {
    if (!state.me) return '';
    if (state.me.recoverySalt) state.recoverySalt = state.me.recoverySalt;
    return state.recoverySalt || '';
  }

  /* ------------------------------------------------------------------ */
  /* API                                                                 */
  /* ------------------------------------------------------------------ */

  async function api(path, options = {}) {
    const { method = 'GET', body, formData, timeout = 25000 } = options;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(`/api${path}`, {
        method,
        credentials: 'same-origin',
        headers: {
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          'X-Device-Id': ensureDeviceId()
        },
        body: body ? JSON.stringify(body) : formData,
        signal: controller.signal
      });
      const raw = await response.text();
      let data = null;
      try {
        data = raw ? JSON.parse(raw) : null;
      } catch {
        data = null;
      }
      if (!response.ok || (data && data.ok === false)) {
        const message = data && data.error
          ? data.error
          : response.status === 401
            ? '请先登录'
            : `请求失败（${response.status}）`;
        const error = new Error(message);
        error.status = response.status;
        error.data = data || null;
        throw error;
      }
      return data || { ok: true };
    } catch (error) {
      if (error.name === 'AbortError') {
        const timeoutError = new Error('请求超时，请检查网络后重试');
        timeoutError.status = 0;
        throw timeoutError;
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  function handleUnauthorized(error) {
    if (!error || error.status !== 401) return false;
    const code = error.data && error.data.code;
    if ((code === 'SESSION_REPLACED' || code === 'SESSION_REVOKED') && state.me) {
      forceLogout({ code, message: error.message, broadcast: true });
      return true;
    }
    if (state.me) {
      resetToAuth();
      showAuth('登录已过期，请重新登录');
      toast('登录已过期，请重新登录', 'error');
      return true;
    }
    return false;
  }

  /* ------------------------------------------------------------------ */
  /* Android 推送桥（HMS + UnifiedPush / ntfy）                         */
  /* ------------------------------------------------------------------ */

  function nativePushPlugin() {
    return window.Capacitor && window.Capacitor.Plugins
      ? window.Capacitor.Plugins.LChatPush || null
      : null;
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function pushStatusLabel(status) {
    if (!nativePushPlugin()) return '网页版不接收后台推送';
    if (!status) return '正在检测通知状态…';
    if (!status.notificationsEnabled) return '通知权限未开启';
    if (status.registered) {
      if (status.provider === 'huawei') return '已开启 · 华为系统推送';
      return '已开启 · UnifiedPush / ntfy';
    }
    if (status.lastError) return `未开启 · ${status.lastError}`;
    if (status.hmsConfigured && status.hmsAvailable) return '华为推送待注册';
    if (Number(status.distributorCount || 0) > 0) return 'UnifiedPush 待注册';
    if (status.ntfyInstalled) return 'ntfy 已安装 · 待激活';
    return '未开启 · 需要安装通知组件';
  }

  async function readPushStatus() {
    const plugin = nativePushPlugin();
    if (!plugin || !plugin.getStatus) return null;
    try {
      return await plugin.getStatus();
    } catch (error) {
      return {
        provider: '',
        token: '',
        registered: false,
        notificationsEnabled: false,
        lastError: error.message || '读取通知状态失败'
      };
    }
  }

  async function installPushDistributor({ autoSync = true } = {}) {
    const plugin = nativePushPlugin();
    if (!plugin || !plugin.installDistributor) {
      toast('当前版本不支持一键安装，请更新 APK', 'error');
      return null;
    }
    try {
      const result = await plugin.installDistributor();
      if (result && (result.installerLaunched || result.alreadyInstalled || result.ntfyInstalled)) {
        result.lastError = '';
      }
      if (result) state.pushStatus = result;
      if (result && result.alreadyInstalled) {
        toast('通知组件已安装，正在重新检测…', 'success');
      } else if (result && result.installerLaunched) {
        toast('已打开 ntfy 安装程序，请按系统提示完成安装', 'success');
      } else if (result && result.ntfyInstalled) {
        toast('已打开 ntfy，请允许通知后返回 LChat', 'success');
      } else {
        toast('请按系统安装页面完成安装', 'info');
      }
      if (state.view === 'me' && state.meHome) renderMePage();
      if (result && result.alreadyInstalled && autoSync) {
        await wait(250);
        await syncPushRegistration({ silent: true });
      }
      return result;
    } catch (error) {
      toast(error.message || '安装通知组件失败', 'error');
      return null;
    }
  }

  async function openPushDistributor() {
    const plugin = nativePushPlugin();
    if (!plugin || !plugin.openDistributor) {
      toast('当前版本不支持打开 ntfy', 'error');
      return;
    }
    try {
      await plugin.openDistributor();
      toast('已打开 ntfy，请允许通知后返回 LChat', 'success');
    } catch (error) {
      toast(error.message || '打开 ntfy 失败', 'error');
    }
  }

  async function syncPushRegistration({ silent = false } = {}) {
    const plugin = nativePushPlugin();
    if (!plugin || !state.me || state.pushSyncing) return;
    state.pushSyncing = true;
    let status = await readPushStatus();
    try {
      if (status && !status.notificationsEnabled && plugin.requestPermission) {
        await plugin.requestPermission();
        await wait(450);
        status = await readPushStatus();
      }

      if (status && !status.registered && plugin.register) {
        try {
          await plugin.register();
        } catch (error) {
          if (error.code === 'NO_DISTRIBUTOR') {
            const installed = await installPushDistributor({ autoSync: false });
            const next = await readPushStatus();
            status = {
              ...(next || status),
              installerLaunched: Boolean(installed && installed.installerLaunched)
            };
          } else {
            status = {
              ...status,
              lastError: error.message || '推送注册失败'
            };
          }
        }
      }

      // HMS Token 可能稍后返回；UnifiedPush endpoint 也可能异步回调。
      for (let attempt = 0; status && !status.registered && attempt < 6; attempt += 1) {
        await wait(attempt === 0 ? 200 : 500);
        const next = await readPushStatus();
        if (next) status = next;
      }

      state.pushStatus = status;
      if (status && status.registered && status.token && status.provider) {
        const key = `${status.provider}:${status.token}`;
        if (key !== state.pushRegisteredKey) {
          try {
            await api('/push/devices', {
              method: 'POST',
              body: {
                deviceId: ensureDeviceId(),
                provider: status.provider,
                token: status.token
              }
            });
            state.pushRegisteredKey = key;
          } catch (error) {
            if (!silent) toast(error.message || '推送登记失败', 'error');
            status = { ...status, lastError: error.message || '推送登记失败' };
            state.pushStatus = status;
          }
        }
      } else if (!silent && status && status.lastError && !status.registered
        && !status.installerLaunched) {
        toast(pushStatusLabel(status), 'error');
      }
    } finally {
      state.pushSyncing = false;
      if (state.view === 'me' && state.meHome) renderMePage();
    }
  }

  function setNativeActiveConversation(conversationId) {
    const plugin = nativePushPlugin();
    if (!plugin || !plugin.setActiveConversation) return;
    try {
      plugin.setActiveConversation({ conversationId: Number(conversationId) || 0 });
    } catch { /* 原生桥不可用时不影响聊天 */ }
  }

  async function openNativeNotificationSettings() {
    const plugin = nativePushPlugin();
    if (!plugin || !plugin.openSettings) {
      toast('网页版请使用浏览器/系统通知设置', 'info');
      return;
    }
    try {
      await plugin.openSettings();
    } catch (error) {
      toast(error.message || '无法打开系统通知设置', 'error');
    }
  }

  async function requestPushPermission() {
    await syncPushRegistration();
    if (state.pushStatus && !state.pushStatus.notificationsEnabled) {
      await openNativeNotificationSettings();
    }
  }

  async function unregisterPushDevice() {
    const plugin = nativePushPlugin();
    if (!plugin) return;
    try {
      await api('/push/devices/unregister', {
        method: 'POST',
        body: { deviceId: ensureDeviceId() }
      });
    } catch { /* 退出登录不能因为推送注销失败被卡住 */ }
    try { await plugin.unregister(); } catch { /* ignore */ }
    state.pushRegisteredKey = '';
    state.pushStatus = null;
  }

  function consumePushDeepLink() {
    if (state.deepLinkHandled) return;
    let conversationId = 0;
    try {
      const params = new URLSearchParams(location.search);
      conversationId = Number(params.get('conversation') || 0);
    } catch { /* ignore */ }
    if (!conversationId) return;
    state.deepLinkHandled = true;
    try {
      const url = new URL(location.href);
      url.searchParams.delete('conversation');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch { /* ignore */ }
    if (getConversation(conversationId)) {
      openConversation(conversationId);
    } else {
      toast('通知对应的会话已不存在', 'info');
    }
  }

  function showAuthNotice(title, message) {
    if (!dom.authNotice) return;
    dom.authNoticeTitle.textContent = title || '';
    dom.authNoticeText.textContent = message || '';
    dom.authNotice.hidden = false;
  }

  function hideAuthNotice() {
    if (!dom.authNotice) return;
    dom.authNotice.hidden = true;
    dom.authNoticeTitle.textContent = '';
    dom.authNoticeText.textContent = '';
  }

  function broadcastForceLogout(code, message) {
    const payload = {
      type: 'FORCE_LOGOUT',
      code,
      message,
      at: Date.now(),
      nonce: uuid()
    };
    try {
      if (authChannel) authChannel.postMessage(payload);
    } catch { /* ignore */ }
    try {
      localStorage.setItem('lchat:force-logout', JSON.stringify(payload));
    } catch { /* ignore */ }
  }

  function forceLogout({ code = 'SESSION_REPLACED', message = '', broadcast = true } = {}) {
    const now = Date.now();
    if (now - state.forceLogoutAt < 1500) return;
    state.forceLogoutAt = now;

    const inApp = Boolean(state.me) && !dom.appView.hidden;
    // 保留被踢前的页面/会话，重新登录后可以回到原位置
    if (inApp) {
      try {
        sessionStorage.setItem('lchat:return-view', state.view || 'chats');
        if (state.activeId) {
          localStorage.setItem('lchat:lastConversation', String(state.activeId));
        }
      } catch { /* ignore */ }
    }

    const replaced = code === 'SESSION_REPLACED';
    const title = replaced ? '你的账号已在其他设备登录' : '你的登录会话已被下线';
    const text = replaced
      ? '你的账号已被他人登录，你已下线'
      : (message || '你的账号已被下线');

    resetToAuth();
    showAuth('');
    showAuthNotice(title, `${text}。请重新登录后即可继续上线。`);
    if (inApp) openForceLogoutModal(title, text);
    if (broadcast) broadcastForceLogout(code, text);
    // 本机不再接收已下线账号的推送；服务端还会用 active session 做二次过滤。
    void unregisterPushDevice();
  }

  function openForceLogoutModal(title, text) {
    openModal(`
      <div class="session-lost">
        <div class="session-lost-icon">${icon('lock')}</div>
        <h3 id="modal-title">${esc(title)}</h3>
        <p class="session-lost-text">${esc(text)}。请重新登录后即可继续上线。</p>
        <div class="session-lost-note">为保护账号安全，已被替换的会话不能继续收发消息。</div>
        <button type="button" class="primary-btn" id="session-lost-ok">去登录</button>
      </div>
    `, {
      onReady(card) {
        dom.modalCard.dataset.forced = '1';
        const button = $('#session-lost-ok', card);
        if (button) {
          button.addEventListener('click', () => {
            dom.modalCard.dataset.forced = '';
            closeModal();
            setTimeout(() => dom.loginId.focus({ preventScroll: true }), 60);
          });
        }
      }
    });
  }

  function bindAuthSync() {
    const handlePayload = (payload) => {
      if (!payload || payload.type !== 'FORCE_LOGOUT') return;
      if (Date.now() - Number(payload.at || 0) > 10000) return;
      forceLogout({ code: payload.code, message: payload.message, broadcast: false });
    };
    if (authChannel) {
      authChannel.addEventListener('message', (event) => handlePayload(event.data));
    }
    window.addEventListener('storage', (event) => {
      if (event.key !== 'lchat:force-logout' || !event.newValue) return;
      try {
        handlePayload(JSON.parse(event.newValue));
      } catch { /* ignore */ }
    });
  }

  /* ------------------------------------------------------------------ */
  /* 登录 / 注册                                                         */
  /* ------------------------------------------------------------------ */

  function setAuthTab(tab) {
    const isLogin = tab === 'login';
    dom.tabLogin.classList.toggle('is-active', isLogin);
    dom.tabRegister.classList.toggle('is-active', !isLogin);
    dom.tabLogin.setAttribute('aria-selected', String(isLogin));
    dom.tabRegister.setAttribute('aria-selected', String(!isLogin));
    dom.loginForm.hidden = !isLogin;
    dom.registerForm.hidden = isLogin;
    dom.authError.textContent = '';
    dom.registerError.textContent = '';
    setTimeout(() => {
      (isLogin ? dom.loginId : dom.registerNickname).focus({ preventScroll: true });
    }, 30);
  }

  function setBusy(button, busy) {
    const label = $('.btn-label', button);
    const spinner = $('.btn-spinner', button);
    button.disabled = busy;
    if (label) label.hidden = busy;
    if (spinner) spinner.hidden = !busy;
  }

  function showAuth(message = '') {
    stopPolling();
    hideAuthNotice();
    dom.splash.hidden = true;
    dom.appView.hidden = true;
    dom.authView.hidden = false;
    setAuthTab('login');
    dom.authError.textContent = message;
    document.title = 'LChat · 登录';
    setTimeout(() => dom.loginId.focus({ preventScroll: true }), 60);
  }

  async function onLogin(event) {
    event.preventDefault();
    const qqId = dom.loginId.value.trim();
    const password = dom.loginPassword.value;
    dom.authError.textContent = '';
    if (!qqId || !password) {
      dom.authError.textContent = '请输入 L 号和密码';
      return;
    }
    const button = $('button[type="submit"]', dom.loginForm);
    setBusy(button, true);
    try {
      await api('/login', {
        method: 'POST',
        body: { qqId, password, deviceId: ensureDeviceId() }
      });
      hideAuthNotice();
      dom.loginPassword.value = '';
      await loadApp();
    } catch (error) {
      if (error.status === 403 && error.data && error.data.banReason) {
        showBanNotice(error.data);
      }
      if (error.data && error.data.code === 'LOGIN_BLOCKED') {
        showAuthNotice('这台设备已被禁止登录', error.message);
      }
      dom.authError.textContent = error.message || '登录失败，请稍后再试';
    } finally {
      setBusy(button, false);
    }
  }

  function formatBanPeriod(expiresAt) {
    if (!expiresAt) return '永久封禁';
    const remaining = Math.max(0, expiresAt - Date.now());
    const days = Math.floor(remaining / 86400000);
    const hours = Math.ceil((remaining % 86400000) / 3600000);
    const until = new Date(expiresAt).toLocaleString('zh-CN', { hour12: false });
    return `封禁至 ${until}${days > 0 ? `（剩余约 ${days} 天 ${hours} 小时）` : `（剩余约 ${hours} 小时）`}`;
  }

  function showProfileResetNotice(reset) {
    openModal(`
      ${modalHead('你的资料已被管理员重置', '请查看重置原因，如有疑问可以联系平台管理员')}
      <div class="profile-reset-notice">
        <span class="ban-notice-label">重置原因</span>
        <strong>${esc(reset.reason || '违反平台资料规范')}</strong>
        <div class="profile-reset-change">
          <span>${esc(reset.oldNickname || '原昵称')}</span>
          <em>→</em>
          <span>${esc(reset.newNickname)}</span>
        </div>
        <p>个性签名已被清空。你的 L 号、好友和聊天记录不受影响。</p>
      </div>
      <div class="modal-actions">
        <button type="button" class="primary-btn" data-close-modal>我知道了</button>
      </div>
    `);
  }

  function applyProfileReset(reset) {
    if (!reset || !state.me) return;
    state.me.nickname = reset.newNickname || state.me.nickname;
    state.me.bio = '';
    if (state.meHome) {
      state.meHome.user.nickname = state.me.nickname;
      state.meHome.user.bio = '';
    }
    for (const message of state.messages) {
      if (message.sender && message.sender.id === state.me.id) {
        message.sender.nickname = state.me.nickname;
        message.sender.bio = '';
      }
    }
    renderMe();
    renderMessages();
    showProfileResetNotice(reset);
  }

  function showBanNotice(ban) {
    openModal(`
      ${modalHead('账号已被封禁', '封禁期间不能登录或参与平台任何内容')}
      <div class="ban-notice">
        <div class="ban-notice-icon">${icon('lock')}</div>
        <span class="ban-notice-label">封禁原因</span>
        <strong>${esc(ban.banReason || '违反平台规则')}</strong>
        <span class="ban-notice-label">封禁时长</span>
        <p>${esc(formatBanPeriod(ban.banExpiresAt))}</p>
      </div>
      <div class="modal-actions">
        <button type="button" class="primary-btn" data-close-modal>知道了</button>
      </div>
    `);
  }

  async function onRegister(event) {
    event.preventDefault();
    const nickname = dom.registerNickname.value.trim();
    const password = dom.registerPassword.value;
    const confirm = dom.registerConfirm.value;
    dom.registerError.textContent = '';
    if (!nickname) {
      dom.registerError.textContent = '给自己取一个昵称吧';
      return;
    }
    if (password.length < 6) {
      dom.registerError.textContent = '密码至少需要 6 位';
      return;
    }
    if (password !== confirm) {
      dom.registerError.textContent = '两次输入的密码不一致';
      return;
    }
    const button = $('button[type="submit"]', dom.registerForm);
    setBusy(button, true);
    try {
      const data = await api('/register', {
        method: 'POST',
        body: { nickname, password }
      });
      dom.registerPassword.value = '';
      dom.registerConfirm.value = '';
      hideAuthNotice();
      const boot = await loadApp();
      if (boot) showWelcome(data.user || boot.me);
    } catch (error) {
      dom.registerError.textContent = error.message || '注册失败，请稍后再试';
    } finally {
      setBusy(button, false);
    }
  }

  async function loadApp() {
    const data = await api('/bootstrap');
    if (!data || data.authenticated === false) {
      showAuth('登录状态没有保存，请检查浏览器是否允许 Cookie');
      return null;
    }
    applyBootstrap(data);
    showApp();
    return data;
  }

  function applyBootstrap(data) {
    state.me = data.me;
    if (state.meHome) {
      state.meHome.user = { ...state.meHome.user, ...data.me };
    }
    if (state.me.recoverySalt) {
      state.recoverySalt = state.me.recoverySalt;
      try {
        localStorage.setItem(recoverySaltKey(state.me.qqId), state.me.recoverySalt);
      } catch { /* ignore */ }
    }
    state.conversations = Array.isArray(data.conversations) ? data.conversations : [];
    state.friends = Array.isArray(data.friends) ? data.friends : [];
    state.requests = Array.isArray(data.requests) ? data.requests : [];
    state.requestsReady = true;
    if (state.activeId && !getConversation(state.activeId)) {
      closeChat();
    }
    renderAll();
    if (state.activeId) {
      const activeConversation = getConversation(state.activeId);
      if (activeConversation) {
        renderChatHeader(activeConversation);
        if (isDissolved(activeConversation) && state.msgSelect.active) exitMessageSelect();
      }
    }
    if (state.view === 'me' && state.meHome) renderMePage();
    if (data.profileReset) {
      setTimeout(() => applyProfileReset(data.profileReset), 320);
    }
  }

  function showApp() {
    dom.splash.hidden = true;
    dom.authView.hidden = true;
    dom.appView.hidden = false;
    ensureRecoverySalt();
    renderAll();
    if (state.me && state.me.mustChangePassword) {
      stopPolling();
      setTimeout(() => openChangePassword({ forced: true }), 260);
    } else {
      startPolling();
    }

    // 通知点击带来的 ?conversation=... 在登录/恢复会话后统一处理一次。
    setTimeout(() => {
      consumePushDeepLink();
      if (!state.me.mustChangePassword) syncPushRegistration({ silent: true });
    }, 300);

    // 被顶下线前所在的页面，登录后回到原位置（会话由 lastConversation 恢复）
    let returnView = '';
    try {
      returnView = sessionStorage.getItem('lchat:return-view') || '';
      sessionStorage.removeItem('lchat:return-view');
    } catch { /* ignore */ }
    const restoredWorkspace = ['contacts', 'moments', 'me', 'admin'].includes(returnView);
    if (restoredWorkspace && !state.me.mustChangePassword) {
      switchView(returnView);
    }

    const last = Number(localStorage.getItem('lchat:lastConversation'));
    if (
      !state.me.mustChangePassword
      && !restoredWorkspace
      && !isMobile()
      && last
      && getConversation(last)
      && !state.activeId
    ) {
      setTimeout(() => openConversation(last), 180);
    }
  }

  function resetToAuth() {
    stopPolling();
    state.me = null;
    state.conversations = [];
    state.friends = [];
    state.requests = [];
    state.messages = [];
    state.typingIds.clear();
    state.activeId = null;
    state.latestId = 0;
    state.requestsReady = false;
    state.recoverySalt = '';
    state.meHome = null;
    state.devices = null;
    state.devicesLoading = false;
    dom.appView.classList.remove('chat-open');
    dom.appView.hidden = true;
    dom.modalRoot.hidden = true;
    dom.modalCard.dataset.forced = '';
    dom.emojiPopover.hidden = true;
    dom.messageInput.value = '';
    dom.conversationFilter.value = '';
    state.filter = '';
    dom.loginPassword.value = '';
  }

  /* ------------------------------------------------------------------ */
  /* 主界面渲染                                                          */
  /* ------------------------------------------------------------------ */

  function renderAll() {
    if (!state.me) return;
    renderMe();
    renderConversations();
    renderContacts();
    renderUnread();
    if (state.activeId) {
      const conversation = getConversation();
      if (conversation) {
        renderChatHeader(conversation);
      } else {
        closeChat();
      }
    }
  }

  function renderMe() {
    if (!state.me) return;
    setAvatar(dom.meAvatar, state.me.nickname, state.me.avatarColor);
    dom.railAvatar.title = `${state.me.nickname} · ${state.me.qqId}`;
    dom.railAvatar.setAttribute('aria-label', `${state.me.nickname} 的个人主页`);
    dom.railAdmin.hidden = !isStaffUser();
    if (dom.momentComposerAvatar) {
      setAvatar(dom.momentComposerAvatar, state.me.nickname, state.me.avatarColor);
    }
    if (state.view === 'admin' && !isStaffUser()) switchView('chats');
  }

  function switchView(view) {
    if (view === 'admin' && !isStaffUser()) view = 'chats';
    state.view = view;
    const isChats = view === 'chats';
    const isContacts = view === 'contacts';
    const isMoments = view === 'moments';
    const isAdmin = view === 'admin';
    const isMe = view === 'me';
    const isWorkspace = isMoments || isAdmin || isMe;

    dom.appView.classList.toggle('workspace-open', isWorkspace);
    dom.momentsPanel.hidden = !isMoments;
    dom.adminPanel.hidden = !isAdmin;
    dom.mePanel.hidden = !isMe;
    dom.chatsPane.hidden = !isChats;
    dom.contactsPane.hidden = !isContacts;
    dom.conversationFilter.closest('.sidebar-search').hidden = !isChats;
    $$('.rail-btn[data-view]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.view === view);
    });
    if (isChats) {
      dom.listTitle.textContent = '消息';
      dom.listSubtitle.textContent = '保持联系，分享此刻';
    } else if (isContacts) {
      dom.listTitle.textContent = '联系人';
      dom.listSubtitle.textContent = '找到朋友，开始聊天';
      renderContacts();
    }
    if (isMoments) loadMoments({ reset: true });
    if (isAdmin) loadAdmin();
    if (isMe) loadMePage();
    renderUnread();
  }

  function renderConversations() {
    const list = dom.conversationList;
    const fragment = document.createDocumentFragment();
    const keyword = state.filter.trim().toLowerCase();
    const filtered = state.conversations.filter((conversation) => {
      if (!keyword) return true;
      const haystack = [
        conversation.title,
        conversation.peer && conversation.peer.qqId,
        conversation.lastMessage && conversation.lastMessage.body
      ].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(keyword);
    });

    for (const conversation of filtered) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'conv-item';
      item.setAttribute('role', 'listitem');
      if (conversation.id === state.activeId) item.classList.add('is-active');
      if (isDissolved(conversation)) item.classList.add('is-dissolved');
      if (state.batchMode.active && state.batchMode.ids.has(conversation.id)) {
        item.classList.add('is-selected');
      }
      item.setAttribute('aria-label', `打开与 ${conversation.title} 的聊天`);

      if (state.batchMode.active) {
        item.classList.add('is-batch');
        const check = document.createElement('span');
        check.className = 'conv-check';
        check.textContent = state.batchMode.ids.has(conversation.id) ? '✓' : '';
        item.append(check);
      }

      const peerBanned = conversation.type === 'direct'
        && Boolean(conversation.peer && conversation.peer.banned);
      const avatarWrap = document.createElement('span');
      avatarWrap.className = 'conv-avatar';
      avatarWrap.append(avatarNode(conversation.title, conversation.avatarColor, '', peerBanned, conversation.avatarUrl));

      const main = document.createElement('span');
      main.className = 'conv-main';

      const topLine = document.createElement('span');
      topLine.className = 'conv-topline';
      const name = document.createElement('span');
      name.className = `conv-name${peerBanned ? ' is-banned-name' : ''}`;
      name.textContent = conversation.title;
      topLine.append(name);
      if (conversation.type === 'group') {
        const badge = document.createElement('span');
        badge.className = 'conv-badge';
        badge.textContent = `${conversation.memberCount}人`;
        topLine.append(badge);
        if (isDissolved(conversation)) {
          const tag = document.createElement('span');
          tag.className = 'conv-badge is-dissolved';
          tag.textContent = '已解散';
          topLine.append(tag);
        }
      }

      const preview = document.createElement('span');
      preview.className = 'conv-preview';
      let previewText = conversation.lastMessage ? conversation.lastMessage.body : '还没有消息，打个招呼吧';
      if (isDissolved(conversation)) previewText = '该群聊已由群主解散';
      if (
        conversation.type === 'group'
        && conversation.lastMessage
        && conversation.lastMessage.senderId !== state.me.id
        && conversation.lastMessage.senderName
        && conversation.lastMessage.kind !== 'system'
      ) {
        previewText = `${conversation.lastMessage.senderName}：${previewText}`;
      }
      preview.textContent = previewText;
      main.append(topLine, preview);

      const side = document.createElement('span');
      side.className = 'conv-side';
      const time = document.createElement('span');
      time.className = 'conv-time';
      time.textContent = relativeTime(conversation.lastAt);
      side.append(time);
      const unread = conversation.id === state.activeId ? 0 : conversation.unread;
      if (unread > 0) {
        const badge = document.createElement('span');
        badge.className = 'unread-badge';
        badge.textContent = unread > 99 ? '99+' : String(unread);
        side.append(badge);
      } else {
        const spacer = document.createElement('span');
        spacer.className = 'conv-time';
        side.append(spacer);
      }

      item.append(avatarWrap, main, side);
      item.addEventListener('click', () => {
        if (state.batchMode.active) {
          toggleBatchConversation(conversation.id);
          return;
        }
        switchView('chats');
        openConversation(conversation.id);
      });
      fragment.append(item);
    }

    list.replaceChildren(fragment);
    updateBatchBar();

    if (!filtered.length) {
      const empty = document.createElement('div');
      empty.className = 'filter-empty';
      empty.textContent = state.conversations.length
        ? '没有找到相关聊天'
        : '';
      if (empty.textContent) list.append(empty);
    }

    dom.chatsEmpty.hidden = state.conversations.length > 0;
  }

  function renderUnread() {
    const total = state.conversations.reduce(
      (sum, item) => sum + (item.id === state.activeId ? 0 : (item.unread || 0)),
      0
    );
    const incoming = state.requests.filter(
      (request) => request.direction === 'incoming' && request.status === 'pending'
    ).length;

    dom.railUnread.hidden = total === 0;
    dom.railUnread.textContent = total > 99 ? '99+' : String(total);
    dom.railRequestDot.hidden = incoming === 0;
    dom.requestCount.hidden = incoming === 0;
    dom.requestCount.textContent = incoming > 99 ? '99+' : String(incoming);
    document.title = total > 0 ? `(${total > 99 ? '99+' : total}) LChat` : 'LChat';
    if (state.view === 'chats') {
      dom.listSubtitle.textContent = state.conversations.length
        ? `${state.conversations.length} 个会话 · 保持联系`
        : '保持联系，分享此刻';
    } else if (state.view === 'contacts') {
      dom.listSubtitle.textContent = '找到朋友，开始聊天';
    }
  }

  function renderContacts() {
    const incoming = state.requests.filter(
      (request) => request.direction === 'incoming' && request.status === 'pending'
    );
    dom.friendCount.textContent = String(state.friends.length);
    dom.requestCount.hidden = incoming.length === 0;
    dom.requestCount.textContent = incoming.length > 99 ? '99+' : String(incoming.length);
    dom.railRequestDot.hidden = incoming.length === 0;

    $$('.segment[data-contact-tab]').forEach((button) => {
      const active = button.dataset.contactTab === state.contactTab;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    const isFriends = state.contactTab === 'friends';
    const isRequests = state.contactTab === 'requests';
    const isGroups = state.contactTab === 'groups';
    dom.friendsList.hidden = !isFriends;
    dom.requestsList.hidden = !isRequests;
    dom.addFriendForm.hidden = !isFriends;
    dom.searchResults.hidden = !isFriends || !state.searchResults.length;
    dom.groupSearchForm.hidden = !isGroups;
    dom.groupSearchResults.hidden = !isGroups || !state.groupSearchResults.length;
    dom.contactsEmpty.hidden = !(isFriends && state.friends.length === 0);

    renderFriends();
    renderRequests();
    if (isGroups) renderGroupSearchResults();
  }

  function renderFriends() {
    const fragment = document.createDocumentFragment();
    for (const friend of state.friends) {
      const row = document.createElement('div');
      row.className = 'friend-item';
      row.append(avatarNode(friend.nickname, friend.avatarColor, '', friend.banned, friend.avatarUrl));

      const info = document.createElement('div');
      info.className = 'friend-info';
      const name = document.createElement('strong');
      name.className = `friend-name${bannedNameClass(friend)}`;
      name.textContent = friend.remark || friend.nickname;
      const small = document.createElement('small');
      small.textContent = friend.banned
        ? `L ${friend.qqId} · 已封禁`
        : friend.remark
          ? `昵称：${friend.nickname} · L ${friend.qqId}`
          : friend.bio ? `${friend.qqId} · ${friend.bio}` : `L ${friend.qqId}`;
      info.append(name, small);

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'friend-chat-btn';
      button.title = `和 ${friend.nickname} 聊天`;
      button.innerHTML = icon('chat');
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        openDirect(friend);
      });
      row.addEventListener('click', () => openUserHome(friend.id));
      row.append(info, button);
      fragment.append(row);
    }
    dom.friendsList.replaceChildren(fragment);
  }

  function renderRequests() {
    const fragment = document.createDocumentFragment();
    const incoming = state.requests.filter((request) => request.direction === 'incoming');
    const outgoing = state.requests.filter((request) => request.direction === 'outgoing');

    if (incoming.length) {
      fragment.append(sectionLabel('收到的申请'));
      for (const request of incoming) {
        fragment.append(requestRow(request, true));
      }
    }
    if (outgoing.length) {
      fragment.append(sectionLabel('我发出的申请'));
      for (const request of outgoing) {
        fragment.append(requestRow(request, false));
      }
    }
    if (!incoming.length && !outgoing.length) {
      const empty = document.createElement('div');
      empty.className = 'request-empty';
      empty.innerHTML = `${icon('users')}<strong>还没有新的朋友申请</strong><span>用上方的搜索框，按 L 号找到朋友。</span>`;
      fragment.append(empty);
    }
    dom.requestsList.replaceChildren(fragment);
  }

  function sectionLabel(text) {
    const label = document.createElement('div');
    label.className = 'section-label';
    label.textContent = text;
    return label;
  }

  function requestRow(request, incoming) {
    const row = document.createElement('div');
    row.className = 'request-item';
    row.append(avatarNode(
      request.user.nickname, request.user.avatarColor, '', request.user.banned, request.user.avatarUrl
    ));

    const info = document.createElement('div');
    info.className = 'request-info';
    const name = document.createElement('strong');
    name.className = `request-name${bannedNameClass(request.user)}`;
    name.textContent = request.user.nickname;
    const small = document.createElement('small');
    small.textContent = request.user.banned
      ? `L ${request.user.qqId} · 已封禁`
      : request.message
        ? `L ${request.user.qqId} · ${request.message}`
        : `L ${request.user.qqId}`;
    info.append(name, small);

    const actions = document.createElement('div');
    actions.className = 'request-actions';
    if (incoming) {
      const accept = document.createElement('button');
      accept.type = 'button';
      accept.className = 'mini-btn accept';
      accept.textContent = '通过';
      accept.addEventListener('click', async () => {
        accept.disabled = true;
        accept.textContent = '处理中';
        try {
          const data = await api(`/friend-requests/${request.id}/accept`, { method: 'POST' });
          toast('已添加好友，可以开始聊天了', 'success');
          await refreshData({ silent: true });
          if (data.conversationId) openConversation(data.conversationId);
        } catch (error) {
          toast(error.message, 'error');
          accept.disabled = false;
          accept.textContent = '通过';
        }
      });
      const reject = document.createElement('button');
      reject.type = 'button';
      reject.className = 'mini-btn reject';
      reject.textContent = '忽略';
      reject.addEventListener('click', async () => {
        reject.disabled = true;
        try {
          await api(`/friend-requests/${request.id}/reject`, { method: 'POST' });
          await refreshData({ silent: true });
        } catch (error) {
          toast(error.message, 'error');
          reject.disabled = false;
        }
      });
      actions.append(accept, reject);
    } else {
      const waiting = document.createElement('span');
      waiting.className = 'mini-btn reject';
      waiting.textContent = '等待验证';
      actions.append(waiting);
    }
    row.append(info, actions);
    return row;
  }

  async function refreshData({ silent = false } = {}) {
    try {
      const data = await api('/bootstrap');
      applyBootstrap(data);
      return data;
    } catch (error) {
      if (!handleUnauthorized(error) && !silent) toast(error.message, 'error');
    }
  }

  async function openDirect(friend) {
    try {
      let conversationId = friend.conversationId;
      if (!conversationId) {
        const data = await api('/conversations/direct', {
          method: 'POST',
          body: { userId: friend.id }
        });
        conversationId = data.conversationId;
        await refreshData({ silent: true });
      }
      switchView('chats');
      await openConversation(conversationId);
    } catch (error) {
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    }
  }

  /* ------------------------------------------------------------------ */
  /* 聊天窗口                                                            */
  /* ------------------------------------------------------------------ */

  function isDissolved(conversation) {
    return Boolean(conversation && conversation.type === 'group' && conversation.status === 'dissolved');
  }

  function applyChatComposerState(conversation) {
    const dissolved = isDissolved(conversation);
    if (dom.chatDissolved) dom.chatDissolved.hidden = !dissolved;
    const controls = [dom.messageInput, dom.btnSend, dom.btnEmoji, dom.btnImage, dom.btnFlash, dom.btnVoice];
    controls.forEach((control) => {
      if (control) control.disabled = dissolved;
    });
    if (dom.messageInput) {
      dom.messageInput.placeholder = dissolved ? '群聊已解散，无法发送消息' : '输入消息…';
    }
    if (dissolved && dom.emojiPopover) dom.emojiPopover.hidden = true;
  }

  function renderChatHeader(conversation) {
    const peerBanned = Boolean(conversation.peer && conversation.peer.banned);
    setAvatar(dom.chatAvatar, conversation.title, conversation.avatarColor, peerBanned);
    dom.chatTitle.textContent = conversation.title;
    dom.chatTitle.classList.toggle('is-banned-name', peerBanned);
    if (conversation.type === 'direct') {
      const peer = conversation.peer;
      dom.chatSubtitle.textContent = peer
        ? `L ${peer.qqId} · ${peerBanned ? '已封禁' : '好友'}`
        : '私聊';
    } else if (isDissolved(conversation)) {
      dom.chatSubtitle.textContent = `群号 ${conversation.groupNo || '—'} · 已解散`;
    } else {
      dom.chatSubtitle.textContent = `群号 ${conversation.groupNo || '获取中'} · ${conversation.memberCount} 人`;
    }
    applyChatComposerState(conversation);
    renderSparkChip(conversation);
  }

  function sparkChipText(spark) {
    if (!spark) return 'L火花';
    if (spark.status === 'off') return spark.enabledByMe ? '等待对方开启' : 'L火花未开启';
    if (spark.status === 'pending') return `L火花 ${spark.initialProgress || 0}/3`;
    if (spark.status === 'active') {
      return `${spark.currentStreakDays} 天${spark.levelName ? ` · ${spark.levelName}` : ''}`;
    }
    if (spark.status === 'buffer') return `${spark.currentStreakDays} 天 · 今日待互动`;
    if (spark.status === 'rekindle_wait') return `${spark.currentStreakDays} 天 · 重燃窗口`;
    if (spark.status === 'rekindling') return `重燃 ${spark.rekindleProgress || 0}/3`;
    if (spark.status === 'extinguished') return '火花已熄灭';
    return 'L火花';
  }

  function renderSparkChip(conversation) {
    if (!dom.chatSpark) return;
    const spark = conversation && conversation.type === 'direct' ? conversation.spark : null;
    if (!spark) {
      dom.chatSpark.hidden = true;
      return;
    }
    dom.chatSpark.hidden = false;
    dom.chatSpark.className = `chat-spark is-${spark.status || 'off'}`;
    dom.chatSparkText.textContent = sparkChipText(spark);
    const detail = spark.status === 'off'
      ? 'L火花未开启，点击查看双方开关'
      : `${spark.statusLabel}${spark.currentStreakDays ? ` · 连续 ${spark.currentStreakDays} 天` : ''}`;
    dom.chatSpark.title = detail;
    dom.chatSpark.setAttribute('aria-label', `L火花：${detail}`);
  }

  function sparkCelebration(previous, next) {
    if (!previous || !next || previous.status === 'off') return null;
    if (next.status === 'active' && previous.status !== 'active') {
      if (previous.status === 'rekindling') {
        return { kind: 'rekindled', title: '重燃成功', subtitle: `连续 ${next.currentStreakDays} 天，火花回来了` };
      }
      if (previous.status === 'pending') {
        return { kind: 'lit', title: 'L火花点亮', subtitle: '连续 3 天双向奔赴，火花初次点亮' };
      }
      if (previous.status === 'buffer') {
        return { kind: 'recovered', title: '火花续上了', subtitle: `连续 ${next.currentStreakDays} 天，今日双向互动已完成` };
      }
    }
    if (next.status === 'active' && previous.status === 'active'
      && next.currentLevel && previous.currentLevel !== next.currentLevel) {
      return { kind: 'levelup', title: '火花升级', subtitle: `${next.levelName} · 连续 ${next.currentStreakDays} 天` };
    }
    return null;
  }

  function showSparkCelebration(celebration) {
    if (!celebration) return;
    const layer = document.createElement('div');
    layer.className = `spark-celebration is-${celebration.kind}`;
    layer.innerHTML = `
      <div class="spark-celebration-card" role="status">
        <div class="spark-rays" aria-hidden="true"></div>
        <div class="spark-celebration-flame" aria-hidden="true">🔥</div>
        <strong>${esc(celebration.title)}</strong>
        <p>${esc(celebration.subtitle)}</p>
      </div>
    `;
    document.body.appendChild(layer);
    requestAnimationFrame(() => layer.classList.add('is-show'));
    setTimeout(() => {
      layer.classList.remove('is-show');
      setTimeout(() => layer.remove(), 360);
    }, 2200);
  }

  function applySparkUpdate(conversationId, spark) {
    if (!spark) return;
    const conversation = getConversation(conversationId);
    if (!conversation || conversation.type !== 'direct') return;
    const previous = conversation.spark;
    conversation.spark = spark;
    if (state.activeId === conversationId) {
      renderSparkChip(conversation);
      showSparkCelebration(sparkCelebration(previous, spark));
    }
    renderConversations();
  }

  async function refreshSpark(conversationId) {
    try {
      const data = await api(`/sparks/${conversationId}`);
      applySparkUpdate(conversationId, data.spark);
    } catch { /* 火花状态不应阻塞聊天打开 */ }
  }

  async function openConversation(id) {
    const conversation = getConversation(id);
    if (!conversation) return;
    setNativeActiveConversation(id);
    const changed = state.activeId !== id;
    if (!changed && state.messages.length) {
      renderChatHeader(conversation);
      if (conversation.type === 'direct') refreshSpark(id);
      scrollToBottom();
      return;
    }
    state.activeId = id;
    exitMessageSelect();
    dom.appView.classList.add('chat-open');
    dom.chatEmpty.hidden = true;
    dom.chatMain.hidden = false;
    renderChatHeader(conversation);
    renderConversations();
    if (conversation.type === 'direct') refreshSpark(id);

    if (changed) {
      state.messages = [];
      state.latestId = 0;
      state.hasMore = false;
      state.hasNewBelow = false;
      state.updateCursor = Math.floor(Date.now() / 1000);
      clearComposerContext();
      closeMessageMenu();
      dom.messageList.replaceChildren();
      dom.messageEmpty.hidden = true;
      dom.loadMore.hidden = true;
      dom.messageScroll.scrollTop = 0;
    }

    try {
      localStorage.setItem('lchat:lastConversation', String(id));
    } catch { /* ignore */ }

    try {
      const data = await api(`/conversations/${id}/messages?limit=40`);
      if (state.activeId !== id) return;
      state.messages = dedupeMessages(data.messages || []);
      state.latestId = state.messages.length ? state.messages[state.messages.length - 1].id : 0;
      state.hasMore = Boolean(data.hasMore);
      renderMessages();
      requestAnimationFrame(() => scrollToBottom(false));
      setTimeout(() => {
        if (state.activeId === id && isNearBottom(420)) scrollToBottom(false);
      }, 650);
      conversation.unread = 0;
      renderConversations();
      renderUnread();
      markRead();
    } catch (error) {
      if (state.activeId !== id) return;
      if (handleUnauthorized(error)) return;
      toast(error.message, 'error');
      if (error.status === 404) {
        await refreshData({ silent: true });
        closeChat();
      }
    }
  }

  function closeChat() {
    state.activeId = null;
    setNativeActiveConversation(0);
    state.messages = [];
    state.latestId = 0;
    state.hasMore = false;
    state.hasNewBelow = false;
    clearComposerContext();
    closeMessageMenu();
    dom.appView.classList.remove('chat-open');
    dom.chatMain.hidden = true;
    dom.chatEmpty.hidden = false;
    dom.messageList.replaceChildren();
    dom.scrollBottom.hidden = true;
    renderConversations();
    if (isMobile()) switchView('chats');
  }

  function dedupeMessages(messages) {
    const seen = new Set();
    const result = [];
    for (const message of messages) {
      if (seen.has(message.id)) continue;
      seen.add(message.id);
      result.push(message);
    }
    return result.sort((a, b) => a.id - b.id);
  }

  function truncateUi(value, max = 120) {
    const chars = Array.from(String(value || ''));
    return chars.length > max ? `${chars.slice(0, max).join('')}…` : chars.join('');
  }

  function formatRemaining(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const minutes = String(Math.floor(total / 60)).padStart(2, '0');
    const seconds = String(total % 60).padStart(2, '0');
    return `${minutes}:${seconds}`;
  }

  function clearReplyTarget() {
    state.replyTo = null;
    dom.replyPreview.hidden = true;
  }

  function clearReeditTarget() {
    state.reeditTarget = null;
    dom.reeditPreview.hidden = true;
    updateReeditCountdowns();
  }

  function clearComposerContext({ clearInput = false } = {}) {
    state.failedSend = null;
    clearReplyTarget();
    clearReeditTarget();
    if (clearInput && dom.messageInput.value) {
      dom.messageInput.value = '';
      autoGrowInput();
    }
  }

  function setReplyTarget(message) {
    if (!message || message.kind !== 'text') return;
    clearReeditTarget();
    state.replyTo = {
      messageId: message.id,
      sender: message.sender,
      body: message.recalled ? '' : (message.body || ''),
      recalled: Boolean(message.recalled),
      available: true
    };
    dom.replyPreviewTitle.textContent = message.recalled
      ? `引用 ${message.sender.nickname} 的消息（已撤回）`
      : `引用 ${message.sender.nickname}`;
    dom.replyPreviewBody.textContent = message.recalled
      ? '消息已撤回'
      : truncateUi(message.body, 100);
    dom.replyPreview.hidden = false;
    dom.messageInput.focus({ preventScroll: true });
  }

  function startReedit(message) {
    if (!message || !message.canEditRecall) return;
    if (Date.now() >= Number(message.reeditDeadline || 0)) {
      toast('重新编辑已超过 5 分钟', 'error');
      return;
    }
    clearReplyTarget();
    state.reeditTarget = message;
    dom.reeditPreview.hidden = false;
    dom.messageInput.value = message.originalBody || '';
    autoGrowInput();
    dom.messageInput.focus({ preventScroll: true });
    const length = dom.messageInput.value.length;
    try {
      dom.messageInput.setSelectionRange(length, length);
    } catch { /* ignore */ }
    updateReeditPreview();
    startReeditTicker();
  }

  function updateReeditPreview() {
    const target = state.reeditTarget;
    if (!target) return;
    const left = Number(target.reeditDeadline || 0) - Date.now();
    dom.reeditPreviewBody.textContent = left <= 0
      ? '已超过 5 分钟，无法再提交'
      : `剩余 ${formatRemaining(left)} · 提交后不可再次编辑`;
  }

  function updateReeditCountdowns() {
    $$('[data-reedit-deadline]', dom.messageList).forEach((label) => {
      const left = Number(label.dataset.reeditDeadline || 0) - Date.now();
      const edit = label.parentElement && label.parentElement.querySelector('.recalled-edit');
      if (left <= 0) {
        label.textContent = '重新编辑已过期';
        label.classList.add('is-expired');
        if (edit) edit.disabled = true;
      } else {
        label.textContent = `剩余 ${formatRemaining(left)}`;
        label.classList.remove('is-expired');
        if (edit) edit.disabled = false;
      }
    });
    updateReeditPreview();
  }

  function startReeditTicker() {
    if (state.reeditTimer) return;
    state.reeditTimer = setInterval(() => {
      updateReeditCountdowns();
      const hasFuture = $$('[data-reedit-deadline]', dom.messageList)
        .some((label) => Number(label.dataset.reeditDeadline || 0) > Date.now());
      if (!state.reeditTarget && !hasFuture) {
        stopReeditTicker();
      }
    }, 1000);
  }

  function stopReeditTicker() {
    if (state.reeditTimer) {
      clearInterval(state.reeditTimer);
      state.reeditTimer = null;
    }
  }

  function propagateQuoteState(messageId, recalled) {
    let changed = false;
    for (const item of state.messages) {
      if (!item.replyTo || item.replyTo.messageId !== messageId) continue;
      item.replyTo.recalled = recalled;
      if (recalled) item.replyTo.body = '';
      changed = true;
    }
    if (state.replyTo && state.replyTo.messageId === messageId) {
      state.replyTo.recalled = recalled;
      if (recalled) state.replyTo.body = '';
      dom.replyPreviewTitle.textContent = recalled
        ? `引用 ${state.replyTo.sender.nickname} 的消息（已撤回）`
        : `引用 ${state.replyTo.sender.nickname}`;
      dom.replyPreviewBody.textContent = recalled
        ? '消息已撤回'
        : truncateUi(state.replyTo.body, 100);
    }
    return changed;
  }

  function buildReplyQuote(message) {
    const reply = message.replyTo;
    const quote = document.createElement('button');
    quote.type = 'button';
    quote.className = 'quote-block';
    quote.title = '定位到原消息';
    const name = document.createElement('span');
    name.className = 'quote-name';
    const body = document.createElement('span');
    body.className = 'quote-body';
    if (!reply || !reply.available) {
      name.textContent = '原消息';
      body.textContent = '原消息不可用';
      quote.classList.add('is-unavailable');
    } else {
      name.textContent = reply.sender ? reply.sender.nickname : '原消息';
      if (reply.recalled) {
        body.textContent = '消息已撤回';
        quote.classList.add('is-recalled');
      } else {
        body.textContent = truncateUi(reply.body, 120) || '[空消息]';
      }
      quote.addEventListener('click', (event) => {
        event.stopPropagation();
        locateMessage(reply.messageId);
      });
    }
    quote.append(name, body);
    return quote;
  }

  async function locateMessage(messageId) {
    if (!state.activeId || !messageId) return;
    const conversationId = state.activeId;
    let target = state.messages.find((message) => message.id === messageId);
    if (!target) {
      try {
        const data = await api(
          `/conversations/${conversationId}/messages?around=${messageId}&limit=40`
        );
        if (state.activeId !== conversationId) return;
        const around = dedupeMessages(data.messages || []);
        if (!around.some((message) => message.id === messageId)) {
          toast('原消息已不存在或已被删除', 'error');
          return;
        }
        state.messages = around;
        state.latestId = around.length ? around[around.length - 1].id : 0;
        state.hasMore = Boolean(data.hasMore);
        renderMessages();
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        target = state.messages.find((message) => message.id === messageId);
      } catch (error) {
        if (!handleUnauthorized(error)) toast(error.message, 'error');
        return;
      }
    }
    if (!target) return;
    const element = dom.messageList.querySelector(`[data-id="${messageId}"]`);
    if (!element) {
      toast('原消息不在当前聊天记录中，请先加载更早的消息', 'error');
      return;
    }
    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    element.classList.remove('is-jump-highlight');
    // 强制重排，保证连续点击同一条消息时高亮动画能重新播放
    void element.offsetWidth;
    element.classList.add('is-jump-highlight');
    setTimeout(() => element.classList.remove('is-jump-highlight'), 1900);
  }

  function closeMessageMenu() {
    const current = state.actionMenu;
    if (!current) return;
    state.actionMenu = null;
    if (current.cleanup) current.cleanup();
    if (current.element && current.element.parentNode) current.element.remove();
  }

  function openMessageMenu(message, anchor) {
    closeMessageMenu();
    const menu = document.createElement('div');
    menu.className = 'msg-action-menu';
    menu.setAttribute('role', 'menu');

    const quote = document.createElement('button');
    quote.type = 'button';
    quote.className = 'msg-action-item';
    quote.textContent = '引用回复';
    quote.addEventListener('click', () => {
      closeMessageMenu();
      setReplyTarget(message);
    });
    menu.append(quote);

    if (message.canEditRecall) {
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'msg-action-item';
      edit.textContent = '重新编辑';
      edit.addEventListener('click', () => {
        closeMessageMenu();
        startReedit(message);
      });
      menu.append(edit);
    }

    if (message.canRecall) {
      const recall = document.createElement('button');
      recall.type = 'button';
      recall.className = 'msg-action-item is-danger';
      recall.textContent = '撤回';
      recall.addEventListener('click', () => {
        closeMessageMenu();
        recallMessage(message);
      });
      menu.append(recall);
    }

    if (menu.childElementCount === 0) return;
    document.body.append(menu);
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const rect = anchor.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.right - width));
    let top = rect.bottom + 6;
    if (top + height > window.innerHeight - 8) {
      top = Math.max(8, rect.top - height - 6);
    }
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;

    const onPointerDown = (event) => {
      if (!menu.contains(event.target) && !anchor.contains(event.target)) closeMessageMenu();
    };
    const onScroll = () => closeMessageMenu();
    const onResize = () => closeMessageMenu();
    const onKey = (event) => {
      if (event.key === 'Escape') closeMessageMenu();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('resize', onResize);
    dom.messageScroll.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('keydown', onKey);
    const cleanup = () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', onResize);
      dom.messageScroll.removeEventListener('scroll', onScroll);
      document.removeEventListener('keydown', onKey);
    };
    state.actionMenu = { element: menu, cleanup };
  }

  function updateMsgSelectBar() {
    const count = state.msgSelect.ids.size;
    if (dom.msgSelectBar) dom.msgSelectBar.hidden = !state.msgSelect.active;
    if (dom.msgSelectCount) dom.msgSelectCount.textContent = `已选 ${count} 条消息`;
    if (dom.msgSelectDelete) dom.msgSelectDelete.disabled = count === 0;
  }

  function enterMessageSelect() {
    state.msgSelect.active = true;
    state.msgSelect.ids.clear();
    closeMessageMenu();
    renderMessages({ preserveScroll: true });
    updateMsgSelectBar();
  }

  function exitMessageSelect() {
    if (!state.msgSelect.active) return;
    state.msgSelect.active = false;
    state.msgSelect.ids.clear();
    updateMsgSelectBar();
    if (state.messages.length) renderMessages({ preserveScroll: true });
  }

  function toggleMessageSelect(messageId) {
    if (!state.msgSelect.active) return;
    if (state.msgSelect.ids.has(messageId)) state.msgSelect.ids.delete(messageId);
    else state.msgSelect.ids.add(messageId);
    const row = dom.messageList.querySelector(`[data-id="${messageId}"]`);
    if (row) {
      const selected = state.msgSelect.ids.has(messageId);
      row.classList.toggle('is-selected', selected);
      const check = row.querySelector('.msg-check');
      if (check) check.textContent = selected ? '✓' : '';
    }
    updateMsgSelectBar();
  }

  function messageCheckNode(message) {
    const check = document.createElement('span');
    check.className = 'msg-check';
    check.textContent = state.msgSelect.ids.has(message.id) ? '✓' : '';
    return check;
  }

  async function deleteSelectedMessages() {
    const ids = [...state.msgSelect.ids];
    const conversation = getConversation();
    if (!ids.length || !conversation) return;
    confirmAction(
      '删除所选消息',
      `确定删除选中的 ${ids.length} 条消息吗？删除后，这些消息只会从你自己的聊天记录中移除，对方仍然可以正常查看，不会产生撤回提示。此操作无法通过普通聊天界面恢复。`,
      '确认删除',
      async () => {
        const data = await api('/messages/delete-for-me', {
          method: 'POST',
          body: { conversationId: conversation.id, messageIds: ids }
        });
        const removed = new Set(ids);
        state.messages = state.messages.filter((message) => !removed.has(message.id));
        state.msgSelect.active = false;
        state.msgSelect.ids.clear();
        updateMsgSelectBar();
        renderMessages({ preserveScroll: true });
        await refreshData({ silent: true });
        toast(`已从你的聊天记录中删除 ${data.deleted || 0} 条消息`, 'success');
      }
    );
  }

  function openChatMenu() {
    const conversation = getConversation();
    if (!conversation) return;
    const dissolved = isDissolved(conversation);
    openModal(`
      ${modalHead('聊天操作', conversation.title)}
      <div class="action-list">
        <button type="button" class="action-row" data-chat-action="info">
          <span>${conversation.type === 'direct' ? '聊天信息' : '群聊信息'}</span>
          <span class="action-arrow">›</span>
        </button>
        ${conversation.type === 'direct' ? `
        <button type="button" class="action-row" data-chat-action="spark">
          <span>聊天火花</span>
          <span class="action-note">${conversation.spark && conversation.spark.enabledByMe ? '已开启' : '未开启'}</span>
        </button>` : ''}
        <button type="button" class="action-row" data-chat-action="clear">
          <span>清空聊天记录</span>
          <span class="action-note">只清空你自己这一侧</span>
        </button>
        <button type="button" class="action-row" data-chat-action="select">
          <span>多选消息</span>
          <span class="action-note">选择性删除几条记录</span>
        </button>
        <button type="button" class="action-row is-danger" data-chat-action="leave">
          <span>${conversation.type === 'direct' ? '查看资料' : dissolved ? '从我的列表移除' : '退出群聊'}</span>
          <span class="action-arrow">›</span>
        </button>
      </div>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>取消</button>
      </div>
    `, {
      onReady(card) {
        card.querySelectorAll('[data-chat-action]').forEach((button) => {
          button.addEventListener('click', () => {
            const action = button.dataset.chatAction;
            closeModal();
            if (action === 'info') openChatInfo();
            else if (action === 'spark') openSparkDetail(conversation);
            else if (action === 'clear') openClearConversation(conversation);
            else if (action === 'select') enterMessageSelect();
            else if (action === 'leave') {
              if (conversation.type === 'direct') {
                if (conversation.peer) openUserHome(conversation.peer.id);
              } else {
                openGroupInfoFromServer(conversation.id);
              }
            }
          });
        });
      }
    });
  }

  async function openGroupInfoFromServer(conversationId) {
    try {
      const data = await api(`/conversations/${conversationId}`);
      openGroupInfo(data.conversation);
    } catch (error) {
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    }
  }

  async function openClearConversation(conversation) {
    let count = null;
    try {
      const data = await api(`/conversations/${conversation.id}/clear-preview`);
      count = Number(data.visibleCount) || 0;
    } catch (error) {
      if (handleUnauthorized(error)) return;
    }
    const typeText = conversation.type === 'direct' ? '私聊' : '群聊';
    openModal(`
      ${modalHead('清空聊天记录', '第 1 步 / 共 2 步')}
      <div class="confirm-summary">
        <div><span>聊天对象</span><strong>${esc(conversation.title)}</strong></div>
        <div><span>聊天类型</span><strong>${typeText}</strong></div>
        <div><span>预计清除</span><strong>${count === null ? '统计中' : `${count} 条消息`}</strong></div>
      </div>
      <p class="confirm-text">此操作只会清除你自己这一侧的聊天记录，不会影响${conversation.type === 'direct' ? '对方' : '群聊其他成员'}查看历史消息。清空后，你将无法在聊天窗口中查看这些历史记录。</p>
      <p class="confirm-warn">清空后无法通过普通聊天界面恢复。</p>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>取消</button>
        <button type="button" class="primary-btn danger-btn" id="clear-step-one">继续</button>
      </div>
    `, {
      onReady(card) {
        card.querySelector('#clear-step-one').addEventListener('click', () => {
          openClearConversationFinal(conversation, count);
        });
      }
    });
  }

  function openClearConversationFinal(conversation, count) {
    openModal(`
      ${modalHead('最终确认', '第 2 步 / 共 2 步')}
      <p class="confirm-text">确定要清空「${esc(conversation.title)}」的聊天记录吗？${count === null ? '' : `本次将清除你这一侧约 ${count} 条消息。`}</p>
      <p class="confirm-warn">只影响你自己，对方和其他成员不受影响。此操作不可撤销。</p>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>取消</button>
        <button type="button" class="primary-btn danger-btn" id="clear-confirm">确认清空</button>
      </div>
    `, {
      onReady(card) {
        const button = card.querySelector('#clear-confirm');
        button.addEventListener('click', async () => {
          button.disabled = true;
          button.textContent = '清空中…';
          try {
            const data = await api(`/conversations/${conversation.id}/clear`, { method: 'POST' });
            state.messages = [];
            state.latestId = 0;
            state.hasMore = false;
            conversation.lastMessage = null;
            conversation.unread = 0;
            renderMessages();
            renderConversations();
            closeModal();
            await refreshData({ silent: true });
            toast(`聊天记录已清空（${data.cleared || 0} 条）`, 'success');
          } catch (error) {
            button.disabled = false;
            button.textContent = '确认清空';
            if (!handleUnauthorized(error)) toast(error.message, 'error');
          }
        });
      }
    });
  }

  /* ---------------------- 聊天列表：批量管理 ---------------------- */

  function updateBatchBar() {
    if (!dom.batchBar) return;
    dom.batchBar.hidden = !state.batchMode.active;
    if (!state.batchMode.active) return;
    const count = state.batchMode.ids.size;
    dom.batchCount.textContent = `已选 ${count} 个聊天`;
    dom.batchClear.disabled = count === 0;
    dom.batchSelectAll.textContent = state.conversations.length
      && state.batchMode.ids.size >= state.conversations.length ? '取消全选' : '全选';
  }

  function enterBatchMode() {
    state.batchMode.active = true;
    state.batchMode.ids.clear();
    switchView('chats');
    renderConversations();
    updateBatchBar();
  }

  function exitBatchMode() {
    state.batchMode.active = false;
    state.batchMode.ids.clear();
    updateBatchBar();
    renderConversations();
  }

  function toggleBatchConversation(id) {
    if (state.batchMode.ids.has(id)) state.batchMode.ids.delete(id);
    else state.batchMode.ids.add(id);
    renderConversations();
  }

  function openBatchClearConfirm() {
    const selected = state.conversations.filter((item) => state.batchMode.ids.has(item.id));
    if (!selected.length) return;
    const directCount = selected.filter((item) => item.type === 'direct').length;
    const groupCount = selected.length - directCount;
    const rows = selected.map((item) => `
      <li><span class="batch-name">${esc(item.title)}</span><span class="batch-type">${item.type === 'direct' ? '私聊' : '群聊'}</span></li>
    `).join('');
    openModal(`
      ${modalHead('确认清空所选记录', '最后确认')}
      <div class="confirm-summary">
        <div><span>选中会话</span><strong>${selected.length} 个</strong></div>
        <div><span>类型统计</span><strong>私聊 ${directCount} · 群聊 ${groupCount}</strong></div>
      </div>
      <div class="batch-list-wrap"><ul class="batch-list">${rows}</ul></div>
      <p class="confirm-text">只会清空你自己这一侧的聊天记录，不会影响好友和群聊其他成员。操作完成后无法通过普通聊天界面恢复。</p>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>返回修改选择</button>
        <button type="button" class="primary-btn danger-btn" id="batch-confirm">确认清空</button>
      </div>
    `, {
      onReady(card) {
        const button = card.querySelector('#batch-confirm');
        button.addEventListener('click', async () => {
          button.disabled = true;
          button.textContent = '正在清空…';
          try {
            const data = await api('/conversations/clear-batch', {
              method: 'POST',
              body: { conversationIds: selected.map((item) => item.id) }
            });
            showBatchResult(data, selected);
          } catch (error) {
            button.disabled = false;
            button.textContent = '确认清空';
            if (!handleUnauthorized(error)) toast(error.message, 'error');
          }
        });
      }
    });
  }

  function showBatchResult(data, selected) {
    const byId = new Map(selected.map((item) => [item.id, item]));
    const failed = (data.results || []).filter((item) => !item.ok);
    const succeeded = (data.results || []).filter((item) => item.ok);
    for (const item of succeeded) {
      const conversation = byId.get(item.conversationId);
      if (conversation) {
        conversation.lastMessage = null;
        conversation.unread = 0;
      }
    }
    state.batchMode.ids = new Set(failed.map((item) => item.conversationId));
    renderConversations();
    const failedRows = failed.map((item) => {
      const conversation = byId.get(item.conversationId);
      return `<li><span class="batch-name">${esc(conversation ? conversation.title : `会话 ${item.conversationId}`)}</span><span class="batch-type">${esc(item.error || '失败')}</span></li>`;
    }).join('');
    openModal(`
      ${modalHead('清空结果', `成功 ${data.successCount || 0} 个 · 失败 ${data.failedCount || 0} 个`)}
      <p class="confirm-text">共清除 ${data.clearedTotal || 0} 条属于你自己的消息记录。</p>
      ${failed.length ? `<div class="batch-list-wrap"><ul class="batch-list">${failedRows}</ul></div><p class="confirm-warn">以上会话没有清空成功，可以重试。</p>` : ''}
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>完成</button>
        ${failed.length ? '<button type="button" class="primary-btn" id="batch-retry">重试失败项</button>' : ''}
      </div>
    `, {
      onReady(card) {
        const retry = card.querySelector('#batch-retry');
        if (retry) retry.addEventListener('click', () => openBatchClearConfirm());
      }
    });
    refreshData({ silent: true });
  }

  function openJoinGroup() {
    openModal(`
      ${modalHead('加入群聊', '输入群成员提供的 10 位群号')}
      <form id="join-group-form">
        <label class="field">
          <span>群号</span>
          <span class="field-box">${icon('users')}<input id="join-group-no" inputmode="numeric" maxlength="10" placeholder="10 位数字" autocomplete="off"></span>
        </label>
        <p class="profile-note">也可以在「联系人 → 群聊」里搜索群号或群名称，再点「加入」。群聊已解散时无法加入。</p>
        <div class="modal-actions">
          <button type="button" class="ghost-btn" data-close-modal>取消</button>
          <button type="submit" class="primary-btn" id="join-group-submit">加入群聊</button>
        </div>
      </form>
    `, {
      onReady(card) {
        const form = card.querySelector('#join-group-form');
        const button = card.querySelector('#join-group-submit');
        form.addEventListener('submit', async (event) => {
          event.preventDefault();
          const groupNo = card.querySelector('#join-group-no').value.replace(/\D/g, '');
          if (groupNo.length !== 10) {
            toast('请输入 10 位群号', 'error');
            return;
          }
          button.disabled = true;
          button.textContent = '加入中…';
          try {
            const data = await api('/groups/join', { method: 'POST', body: { groupNo } });
            closeModal();
            await refreshData({ silent: true });
            toast('已加入群聊', 'success');
            switchView('chats');
            await openConversation(data.conversationId);
          } catch (error) {
            button.disabled = false;
            button.textContent = '加入群聊';
            if (!handleUnauthorized(error)) toast(error.message, 'error');
          }
        });
      }
    });
  }

  function openDissolveGroup(conversation) {
    const isOwner = conversation.ownerId === state.me.id;
    if (!isOwner) {
      toast('只有群主可以解散群聊', 'error');
      return;
    }
    openModal(`
      ${modalHead('解散群聊', '第 1 步 / 共 2 步')}
      <div class="profile-hero">
        ${avatarHtml(conversation.name || conversation.title, conversation.avatarColor || '#5b8ff9', '', false, conversation.avatarUrl)}
        <h3>${esc(conversation.name || conversation.title)}</h3>
        <p>${conversation.memberCount} 位成员 · 群主：${esc(state.me.nickname || '我')}</p>
      </div>
      <p class="confirm-text">解散群聊后，所有成员将无法继续在该群聊中发送和接收新消息，也不能再邀请或加入新成员。此操作与退出群聊不同。</p>
      <p class="confirm-warn">群聊解散不会删除成员此前的聊天记录，但群聊本身将无法继续使用。</p>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>取消</button>
        <button type="button" class="primary-btn danger-btn" id="dissolve-step-one">继续</button>
      </div>
    `, {
      onReady(card) {
        card.querySelector('#dissolve-step-one').addEventListener('click', () => {
          openModal(`
            ${modalHead('最终确认', '第 2 步 / 共 2 步')}
            <p class="confirm-text">确定要解散「${esc(conversation.name || conversation.title)}」吗？解散后无法恢复群聊的正常使用。</p>
            <div class="modal-actions">
              <button type="button" class="ghost-btn" data-close-modal>取消</button>
              <button type="button" class="primary-btn danger-btn" id="dissolve-confirm">确认解散群聊</button>
            </div>
          `, {
            onReady(finalCard) {
              const button = finalCard.querySelector('#dissolve-confirm');
              button.addEventListener('click', async () => {
                button.disabled = true;
                button.textContent = '解散中…';
                try {
                  await api(`/groups/${conversation.id}/dissolve`, { method: 'POST' });
                  closeModal();
                  conversation.status = 'dissolved';
                  conversation.dissolvedAt = Date.now();
                  renderChatHeader(conversation);
                  renderConversations();
                  await refreshData({ silent: true });
                  toast('群聊已解散', 'success');
                } catch (error) {
                  button.disabled = false;
                  button.textContent = '确认解散群聊';
                  if (!handleUnauthorized(error)) toast(error.message, 'error');
                }
              });
            }
          });
        });
      }
    });
  }

  function renderMessages({ preserveScroll = false } = {}) {
    closeMessageMenu();
    const scroller = dom.messageScroll;
    const previousHeight = scroller.scrollHeight;
    const previousTop = scroller.scrollTop;
    const fragment = document.createDocumentFragment();
    let previous = null;

    for (const message of state.messages) {
      if (!previous || !sameDay(new Date(toMs(previous.createdAt)), new Date(toMs(message.createdAt)))) {
        const separator = document.createElement('div');
        separator.className = 'date-sep';
        const label = document.createElement('span');
        label.textContent = daySeparator(message.createdAt);
        separator.append(label);
        fragment.append(separator);
        previous = null;
      }
      if (message.kind === 'system') {
        const system = document.createElement('div');
        system.className = 'system-line';
        system.textContent = message.body;
        fragment.append(system);
        previous = message;
        continue;
      }
      if (message.recalled) {
        fragment.append(buildRecalledRow(message));
        previous = message;
        continue;
      }
      const grouped = Boolean(
        previous
        && previous.kind !== 'system'
        && previous.sender.id === message.sender.id
        && toMs(message.createdAt) - toMs(previous.createdAt) < 5 * 60 * 1000
      );
      fragment.append(buildMessageRow(message, grouped));
      previous = message;
    }

    dom.messageList.replaceChildren(fragment);
    dom.messageList.classList.toggle('is-selecting', state.msgSelect.active);
    state.typingIds.clear();
    dom.messageEmpty.hidden = state.messages.length > 0;
    dom.loadMore.hidden = !state.hasMore;
    updateMsgSelectBar();

    if (preserveScroll) {
      scroller.scrollTop = scroller.scrollHeight - previousHeight + previousTop;
    }
    updateScrollButton();
    updateReeditCountdowns();
    if (state.reeditTarget || $('[data-reedit-deadline]', dom.messageList)) startReeditTicker();
  }

  function buildRecalledRow(message) {
    const row = document.createElement('div');
    row.className = 'recalled-row';
    row.dataset.id = String(message.id);
    if (state.msgSelect.active) {
      row.classList.add('is-selectable');
      if (state.msgSelect.ids.has(message.id)) row.classList.add('is-selected');
      row.prepend(messageCheckNode(message));
      row.addEventListener('click', (event) => {
        if (!state.msgSelect.active) return;
        event.preventDefault();
        event.stopPropagation();
        toggleMessageSelect(message.id);
      }, true);
    }
    const mine = message.sender.id === state.me.id;
    const note = document.createElement('span');
    note.className = 'recalled-note';
    const conversation = getConversation();
    note.textContent = mine
      ? '你撤回了一条消息'
      : conversation && conversation.type === 'group'
        ? `${message.sender.nickname} 撤回了一条消息`
        : '对方撤回了一条消息';
    row.append(note);
    if (message.canEditRecall) {
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'recalled-edit';
      edit.textContent = '重新编辑';
      edit.addEventListener('click', () => startReedit(message));
      const countdown = document.createElement('span');
      countdown.className = 'recalled-countdown';
      countdown.dataset.reeditDeadline = String(message.reeditDeadline || 0);
      row.append(edit, countdown);
    } else if (mine && message.reeditStatus === 'expired') {
      const expired = document.createElement('span');
      expired.className = 'recalled-countdown is-expired';
      expired.textContent = '重新编辑已过期';
      row.append(expired);
    } else if (mine && message.reeditStatus === 'used') {
      const used = document.createElement('span');
      used.className = 'recalled-countdown';
      used.textContent = '已重新编辑';
      row.append(used);
    } else if (mine && message.reeditStatus === 'unavailable') {
      const unavailable = document.createElement('span');
      unavailable.className = 'recalled-countdown';
      unavailable.textContent = '该消息不可再次重新编辑';
      row.append(unavailable);
    }
    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.className = 'msg-menu-btn recalled-menu-btn';
    menuBtn.textContent = '⋯';
    menuBtn.title = '消息操作';
    menuBtn.setAttribute('aria-label', '消息操作');
    menuBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      openMessageMenu(message, menuBtn);
    });
    row.append(menuBtn);
    return row;
  }

  function buildMessageRow(message, grouped) {
    const mine = message.sender.id === state.me.id;
    const row = document.createElement('div');
    row.className = `msg-row${mine ? ' mine' : ''}${grouped ? ' is-grouped' : ''}`;
    row.dataset.id = String(message.id);
    if (state.msgSelect.active) {
      row.classList.add('is-selectable');
      if (state.msgSelect.ids.has(message.id)) row.classList.add('is-selected');
      row.prepend(messageCheckNode(message));
      row.addEventListener('click', (event) => {
        if (!state.msgSelect.active) return;
        event.preventDefault();
        event.stopPropagation();
        toggleMessageSelect(message.id);
      }, true);
    }

    const avatarWrap = document.createElement('div');
    avatarWrap.className = 'msg-avatar';
    avatarWrap.append(avatarNode(
      message.sender.nickname, message.sender.avatarColor, '', message.sender.banned, message.sender.avatarUrl
    ));

    const content = document.createElement('div');
    content.className = 'msg-content';

    const conversation = getConversation();
    if (!mine && conversation && conversation.type === 'group' && !grouped) {
      const name = document.createElement('div');
      name.className = `msg-name${message.sender.banned ? ' is-banned-name' : ''}`;
      name.textContent = message.sender.nickname;
      content.append(name);
    }

    if (message.replyTo) content.append(buildReplyQuote(message));
    content.append(buildBubble(message, state.typingIds.has(message.id)));

    const meta = document.createElement('div');
    meta.className = 'msg-meta';
    const time = document.createElement('span');
    time.textContent = clockOf(message.createdAt);
    time.title = fullTime(message.createdAt);
    meta.append(time);
    if (message.kind === 'text') {
      const menuBtn = document.createElement('button');
      menuBtn.type = 'button';
      menuBtn.className = 'msg-menu-btn';
      menuBtn.textContent = '⋯';
      menuBtn.title = '消息操作';
      menuBtn.setAttribute('aria-label', '消息操作');
      menuBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        openMessageMenu(message, menuBtn);
      });
      meta.append(menuBtn);
    }
    content.append(meta);

    row.append(avatarWrap, content);
    return row;
  }

  async function recallMessage(message) {
    if (!message || message.recalled) return;
    try {
      const data = await api(`/messages/${message.id}/recall`, { method: 'POST' });
      const index = state.messages.findIndex((item) => item.id === message.id);
      if (index >= 0 && data.message) state.messages[index] = data.message;
      propagateQuoteState(message.id, true);
      const conversation = getConversation();
      if (conversation && conversation.lastMessage && conversation.lastMessage.id === message.id) {
        conversation.lastMessage.body = '撤回了一条消息';
        conversation.lastMessage.recalled = true;
        renderConversations();
      }
      renderMessages();
      toast(
        data.message && data.message.canEditRecall
          ? '消息已撤回，5 分钟内可重新编辑一次'
          : '消息已撤回',
        'success'
      );
    } catch (error) {
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    }
  }

  function buildBubble(message, animate = false) {
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    if (message.media) {
      bubble.classList.add('has-media');
      buildMediaBlock(bubble, message.media, message);
      if (message.body && !/^\[(图片|闪照|语音|头像)\]$/.test(message.body)) {
        const caption = document.createElement('div');
        caption.className = 'bubble-caption';
        fillRichText(caption, message.body);
        bubble.append(caption);
      }
      return bubble;
    }
    if (message.kind !== 'text' && message.kind !== 'system') {
      bubble.textContent = '[旧版附件消息已隐藏]';
      return bubble;
    }
    if (animate) fillTypingText(bubble, message.body || '');
    else fillRichText(bubble, message.body || '');
    return bubble;
  }

  function buildMediaBlock(bubble, media, message) {
    const wrap = document.createElement('div');
    wrap.className = 'media-image';
    bubble.append(wrap);

    if (media.previewUrl) {
      if (media.mediaType === 'voice') {
        const audio = document.createElement('audio');
        audio.className = 'media-audio';
        audio.controls = true;
        audio.preload = 'metadata';
        audio.src = media.previewUrl;
        wrap.append(audio);
        return;
      }
      // 本地刚选中的图，先给即时预览，上传成功后再换成服务端授权流
      const img = document.createElement('img');
      img.className = 'media-img';
      img.alt = '正在发送的图片';
      img.src = media.previewUrl;
      wrap.append(img);
      wrap.classList.add('is-uploading');
      const mask = document.createElement('span');
      mask.className = 'media-uploading';
      mask.textContent = '发送中…';
      wrap.append(mask);
      return;
    }

    if (media.mediaType === 'flash') {
      wrap.classList.add('media-flash');
      const mine = message && message.sender && message.sender.id === state.me.id;
      if (mine) {
        const tip = document.createElement('div');
        tip.className = 'media-tip';
        tip.textContent = '闪照已发送 · 对方仅可查看一次';
        wrap.append(tip);
        return;
      }
      if (media.moderationStatus && !['normal', 'approved'].includes(media.moderationStatus)) {
        const tip = document.createElement('div');
        tip.className = 'media-tip';
        tip.textContent = '闪照正在安全审核，暂不可查看';
        wrap.append(tip);
        return;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'flash-card';
      const icon = document.createElement('span');
      icon.className = 'flash-icon';
      icon.textContent = '闪';
      const label = document.createElement('span');
      label.className = 'flash-label';
      label.textContent = '点击查看闪照';
      const hint = document.createElement('small');
      hint.className = 'flash-hint';
      hint.textContent = '3 秒后销毁 · 仅可查看一次';
      btn.append(icon, label, hint);
      btn.addEventListener('click', () => openFlash(media, btn));
      wrap.append(btn);
      return;
    }

    if (media.mediaType === 'voice') {
      wrap.classList.add('media-voice');
      const tip = document.createElement('div');
      tip.className = 'media-tip';
      tip.textContent = `语音 ${Math.max(1, Math.round((media.durationMs || 0) / 1000))}″ 加载中…`;
      wrap.append(tip);
      loadMediaBlob(media).then((url) => {
        tip.remove();
        const audio = document.createElement('audio');
        audio.className = 'media-audio';
        audio.controls = true;
        audio.preload = 'metadata';
        audio.src = url;
        wrap.append(audio);
      }).catch((error) => {
        tip.textContent = error.message || '语音加载失败';
        wrap.classList.add('is-failed');
      });
      return;
    }

    const placeholder = document.createElement('div');
    placeholder.className = 'media-tip';
    placeholder.textContent = '图片加载中…';
    wrap.append(placeholder);

    loadMediaBlob(media).then((url) => {
      placeholder.remove();
      const img = document.createElement('img');
      img.className = 'media-img';
      img.alt = '图片消息';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.src = url;
      img.addEventListener('click', () => openImagePreview(url));
      wrap.append(img);
    }).catch((error) => {
      placeholder.textContent = error.message || '图片加载失败';
      wrap.classList.add('is-failed');
    });
  }

  async function loadMediaBlob(media) {
    const data = await api(`/media/${media.id}/token`, { method: 'POST' });
    const response = await fetch(
      `/api/media/${media.id}/view?t=${encodeURIComponent(data.token)}`,
      { credentials: 'same-origin' }
    );
    if (!response.ok) {
      let payload = null;
      try { payload = await response.json(); } catch (_) { payload = null; }
      throw new Error(
        (payload && payload.error)
        || (response.status === 423 ? '该图片正在进行安全审核，暂不可查看' : '文件加载失败')
      );
    }
    return URL.createObjectURL(await response.blob());
  }

  async function openFlash(media, trigger) {
    if (trigger) trigger.disabled = true;
    try {
      const opened = await api(`/media/${media.id}/open`, { method: 'POST' });
      const response = await fetch(
        `/api/media/${media.id}/view?t=${encodeURIComponent(opened.token)}`,
        { credentials: 'same-origin' }
      );
      if (!response.ok) {
        let payload = null;
        try { payload = await response.json(); } catch (_) { payload = null; }
        throw new Error((payload && payload.error) || '闪照打开失败');
      }
      const url = URL.createObjectURL(await response.blob());
      showFlashStage(url, opened.durationMs || 3000, media.id);
    } catch (error) {
      if (!handleUnauthorized(error)) toast(error.message, 'error');
      if (trigger) trigger.disabled = false;
    }
  }

  function showFlashStage(url, durationMs, mediaId) {
    const overlay = document.createElement('div');
    overlay.className = 'flash-stage';

    const img = document.createElement('img');
    img.className = 'flash-stage-img';
    img.src = url;
    img.alt = '闪照';

    const tip = document.createElement('div');
    tip.className = 'flash-stage-tip';

    const bar = document.createElement('div');
    bar.className = 'flash-stage-bar';
    const progress = document.createElement('span');
    progress.className = 'flash-stage-progress';
    bar.append(progress);

    overlay.append(img, tip, bar);
    document.body.append(overlay);

    let remaining = Math.max(1, Math.round(durationMs / 1000));
    tip.textContent = `${remaining} 秒后自动销毁`;
    progress.style.transition = `transform ${durationMs}ms linear`;
    requestAnimationFrame(() => {
      progress.style.transform = 'scaleX(0)';
    });

    const timer = setInterval(() => {
      remaining -= 1;
      tip.textContent = remaining > 0 ? `${remaining} 秒后自动销毁` : '正在销毁…';
    }, 1000);

    const close = async () => {
      clearInterval(timer);
      overlay.remove();
      URL.revokeObjectURL(url);
      try {
        await api(`/media/${mediaId}/destroy`, { method: 'POST' });
      } catch (_) {
        /* 销毁失败由服务端过期清理兜底 */
      }
    };

    const timeout = setTimeout(close, durationMs);
    overlay.addEventListener('click', () => {
      clearTimeout(timeout);
      close();
    });
  }

  function openImagePreview(url) {
    const overlay = document.createElement('div');
    overlay.className = 'image-preview-overlay';
    const img = document.createElement('img');
    img.src = url;
    img.alt = '图片预览';
    overlay.append(img);
    overlay.addEventListener('click', () => overlay.remove());
    document.body.append(overlay);
  }

  function fillTypingText(container, text) {
    const pattern = /(https?:\/\/[^\s]+)/g;
    let lastIndex = 0;
    let match;
    let charIndex = 0;

    const appendChars = (parent, value) => {
      for (const char of Array.from(value)) {
        if (charIndex >= 120) {
          parent.append(document.createTextNode(char));
        } else {
          const span = document.createElement('span');
          span.className = 'typing-char';
          span.style.setProperty('--ci', String(charIndex));
          span.textContent = char;
          parent.append(span);
          charIndex += 1;
        }
      }
    };

    while ((match = pattern.exec(text)) !== null) {
      if (match.index > lastIndex) {
        appendChars(container, text.slice(lastIndex, match.index));
      }
      const link = document.createElement('a');
      link.href = match[0];
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      appendChars(link, match[0]);
      container.append(link);
      lastIndex = pattern.lastIndex;
    }
    if (lastIndex < text.length) appendChars(container, text.slice(lastIndex));
  }

  function fillRichText(container, text) {
    const pattern = /(https?:\/\/[^\s]+)/g;
    let lastIndex = 0;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      if (match.index > lastIndex) {
        container.append(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      let url = match[0];
      let trailing = '';
      const trailingMatch = /[)\]}>,.!?，。！？；：、）】》]+$/.exec(url);
      if (trailingMatch) {
        trailing = trailingMatch[0];
        url = url.slice(0, -trailing.length);
      }
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = url;
      container.append(link);
      if (trailing) container.append(document.createTextNode(trailing));
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < text.length) {
      container.append(document.createTextNode(text.slice(lastIndex)));
    }
  }

  function isNearBottom(threshold = 110) {
    const scroller = dom.messageScroll;
    return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < threshold;
  }

  function scrollToBottom(smooth = true) {
    const scroller = dom.messageScroll;
    scroller.scrollTo({
      top: scroller.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto'
    });
    state.hasNewBelow = false;
    dom.scrollBottom.hidden = true;
  }

  function updateScrollButton() {
    dom.scrollBottom.hidden = !state.hasNewBelow;
  }

  async function loadOlderMessages() {
    if (!state.activeId || state.loadingOlder || !state.hasMore || !state.messages.length) return;
    const conversationId = state.activeId;
    state.loadingOlder = true;
    const original = dom.loadMore.querySelector('span');
    if (original) original.textContent = '正在加载…';
    dom.loadMore.disabled = true;
    try {
      const first = state.messages[0];
      const data = await api(
        `/conversations/${conversationId}/messages?before=${first.id}&limit=40`
      );
      if (state.activeId !== conversationId) return;
      if (!data.messages || !data.messages.length) {
        state.hasMore = false;
        dom.loadMore.hidden = true;
      } else {
        state.messages = dedupeMessages([...data.messages, ...state.messages]);
        state.hasMore = Boolean(data.hasMore);
        renderMessages({ preserveScroll: true });
      }
    } catch (error) {
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    } finally {
      state.loadingOlder = false;
      dom.loadMore.disabled = false;
      if (original) original.textContent = '加载更早的消息';
    }
  }

  /* ------------------------------------------------------------------ */
  /* 发送消息                                                            */
  /* ------------------------------------------------------------------ */

  async function sendText() {
    if (!state.activeId || state.sending) return;
    const activeConversation = getConversation(state.activeId);
    if (isDissolved(activeConversation)) {
      toast('该群聊已由群主解散，无法继续发送消息。', 'error');
      return;
    }
    const text = dom.messageInput.value.replace(/\s+$/, '');
    if (!text) return;
    if (!text.trim()) return;

    const conversationId = state.activeId;
    const reeditTarget = state.reeditTarget
      && state.reeditTarget.conversationId === conversationId
      ? state.reeditTarget
      : null;
    const replyTarget = state.replyTo && !reeditTarget ? state.replyTo : null;
    const retryKey = [
      conversationId,
      text,
      reeditTarget ? `reedit:${reeditTarget.id}` : `reply:${replyTarget ? replyTarget.messageId : ''}`
    ].join('|');
    const clientId = state.failedSend && state.failedSend.key === retryKey
      ? state.failedSend.clientId
      : uuid();
    // 失败后保留 clientId：网络中断时如果服务端其实已经写入，下一次重试会命中幂等返回，
    // 不会生成重复消息，也不会重复消耗重新编辑资格。
    state.failedSend = { key: retryKey, clientId };

    const tempReplyTo = reeditTarget
      ? reeditTarget.replyTo
      : replyTarget
        ? {
            messageId: replyTarget.messageId,
            available: replyTarget.available,
            recalled: replyTarget.recalled,
            body: replyTarget.body,
            sender: replyTarget.sender
          }
        : null;
    const temp = {
      id: -Date.now(),
      conversationId,
      kind: 'text',
      body: text,
      clientId,
      createdAt: Date.now(),
      replyTo: tempReplyTo,
      reeditOfMessageId: reeditTarget ? reeditTarget.id : null,
      sender: {
        id: state.me.id,
        qqId: state.me.qqId,
        nickname: state.me.nickname,
        avatarColor: state.me.avatarColor
      },
      temp: true
    };

    state.sending = true;
    dom.btnSend.disabled = true;
    dom.messageInput.value = '';
    autoGrowInput();
    dom.replyPreview.hidden = true;
    dom.reeditPreview.hidden = true;
    state.messages.push(temp);
    renderMessages({ preserveScroll: true });
    scrollToBottom();

    try {
      const data = reeditTarget
        ? await api(`/messages/${reeditTarget.id}/reedit`, {
            method: 'POST',
            body: { body: text, clientId }
          })
        : await api(`/conversations/${conversationId}/messages`, {
            method: 'POST',
            body: {
              body: text,
              clientId,
              ...(replyTarget ? { replyToMessageId: replyTarget.messageId } : {})
            }
          });
      const message = data.message;
      applySparkUpdate(conversationId, data.spark);
      state.failedSend = null;
      if (state.activeId === conversationId) {
        const index = state.messages.findIndex(
          (item) => item.id === temp.id || (item.clientId && item.clientId === clientId)
        );
        if (index >= 0) state.messages[index] = message;
        else state.messages.push(message);
        state.messages = dedupeMessages(state.messages);
        if (reeditTarget) {
          const original = state.messages.find((item) => item.id === reeditTarget.id);
          if (original) {
            original.canEditRecall = false;
            original.reeditStatus = 'used';
            original.reeditMessageId = message.id;
            original.originalBody = '';
          }
        }
        state.latestId = Math.max(state.latestId, message.id);
        state.typingIds.add(message.id);
        clearComposerContext();
        renderMessages({ preserveScroll: true });
        scrollToBottom(false);
        markRead();
      }
      updateConversationLast(conversationId, message);
    } catch (error) {
      if (state.activeId === conversationId) {
        state.messages = state.messages.filter(
          (item) => item.id !== temp.id && item.clientId !== clientId
        );
        renderMessages({ preserveScroll: true });
        if (!dom.messageInput.value) {
          dom.messageInput.value = text;
          autoGrowInput();
        }
        dom.replyPreview.hidden = !state.replyTo;
        dom.reeditPreview.hidden = !state.reeditTarget;
        if (reeditTarget) updateReeditPreview();
      }
      if (error.data && ['REEDIT_EXPIRED', 'REEDIT_ALREADY_USED', 'REEDIT_NOT_AVAILABLE'].includes(error.data.code)) {
        if (state.reeditTarget) {
          state.reeditTarget.canEditRecall = false;
          state.reeditTarget.reeditStatus = error.data.code === 'REEDIT_EXPIRED' ? 'expired' : 'used';
        }
        clearReeditTarget();
        renderMessages({ preserveScroll: true });
      }
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    } finally {
      state.sending = false;
      dom.btnSend.disabled = false;
      dom.messageInput.focus({ preventScroll: true });
    }
  }

  async function sendImageFile(file, mode = 'image') {
    const conversation = getConversation();
    if (!conversation || !state.me) return;
    if (state.sending) { toast('上一条还在发送，请稍候', 'info'); return; }

    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/heic'];
    if (!allowed.includes(file.type)) {
      toast('只支持 PNG / JPEG / WebP / HEIC 图片', 'error');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast('图片不能超过 8MB', 'error');
      return;
    }

    const conversationId = conversation.id;
    const clientId = `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const previewUrl = URL.createObjectURL(file);
    const temp = {
      id: -Date.now(),
      conversationId,
      kind: 'text',
      body: '',
      clientId,
      createdAt: Date.now(),
      sender: {
        id: state.me.id,
        qqId: state.me.qqId,
        nickname: state.me.nickname,
        avatarColor: state.me.avatarColor
      },
      media: {
        id: 0,
        mediaType: mode,
        mimeType: file.type,
        fileSize: file.size,
        previewUrl
      },
      temp: true
    };

    state.sending = true;
    dom.btnSend.disabled = true;
    state.messages.push(temp);
    renderMessages({ preserveScroll: true });
    scrollToBottom();

    try {
      const formData = new FormData();
      formData.append('mediaType', mode);
      formData.append('conversationId', String(conversationId));
      formData.append('file', file, file.name || 'image.png');
      const upload = await api('/media/upload', { method: 'POST', formData, timeout: 60000 });
      const sent = await api(`/conversations/${conversationId}/messages`, {
        method: 'POST',
        body: { mediaId: upload.media.id, clientId }
      });

      const message = sent.message;
      applySparkUpdate(conversationId, sent.spark);
      if (state.activeId === conversationId) {
        const index = state.messages.findIndex(
          (item) => item.id === temp.id || (item.clientId && item.clientId === clientId)
        );
        if (index >= 0) state.messages[index] = message;
        else state.messages.push(message);
        state.messages = dedupeMessages(state.messages);
        state.latestId = Math.max(state.latestId, message.id);
        state.typingIds.add(message.id);
        renderMessages({ preserveScroll: true });
        scrollToBottom(false);
        markRead();
      }
      updateConversationLast(conversationId, message);
    } catch (error) {
      state.messages = state.messages.filter(
        (item) => item.id !== temp.id && item.clientId !== clientId
      );
      renderMessages({ preserveScroll: true });
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    } finally {
      URL.revokeObjectURL(previewUrl);
      state.sending = false;
      dom.btnSend.disabled = false;
    }
  }

  /* ---------------- 语音录制 ---------------- */

  let voiceRecorder = null;
  let voiceChunks = [];
  let voiceStartAt = 0;
  let voiceTick = null;
  let voiceCancelled = false;

  function pickAudioMime() {
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
    if (!window.MediaRecorder) return '';
    for (const type of candidates) {
      if (MediaRecorder.isTypeSupported(type)) return type;
    }
    return '';
  }

  function stopVoiceUi() {
    if (voiceTick) { clearInterval(voiceTick); voiceTick = null; }
    dom.recordingHint.hidden = true;
    dom.btnVoice.classList.remove('is-recording');
    dom.recordingTime.textContent = '00:00';
  }

  async function startVoiceRecord() {
    if (voiceRecorder) return;
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      toast('当前浏览器不支持录音', 'error');
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      toast('无法使用麦克风：' + (error.message || '权限被拒绝'), 'error');
      return;
    }
    const mimeType = pickAudioMime();
    voiceRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    voiceChunks = [];
    voiceCancelled = false;
    voiceStartAt = Date.now();
    voiceRecorder.ondataavailable = (event) => {
      if (event.data && event.data.size) voiceChunks.push(event.data);
    };
    voiceRecorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      const duration = Date.now() - voiceStartAt;
      const type = (voiceRecorder && voiceRecorder.mimeType) || 'audio/webm';
      voiceRecorder = null;
      stopVoiceUi();
      if (voiceCancelled) { voiceChunks = []; toast('已取消录音', 'info'); return; }
      if (duration < 900) { voiceChunks = []; toast('说话时间太短', 'error'); return; }
      const blob = new Blob(voiceChunks, { type });
      voiceChunks = [];
      sendVoiceBlob(blob, duration, type);
    };
    voiceRecorder.start();
    dom.recordingHint.hidden = false;
    dom.btnVoice.classList.add('is-recording');
    voiceTick = setInterval(() => {
      const seconds = Math.floor((Date.now() - voiceStartAt) / 1000);
      dom.recordingTime.textContent = `${pad2(Math.floor(seconds / 60))}:${pad2(seconds % 60)}`;
      if (seconds >= 59) stopVoiceRecord(true);
    }, 250);
  }

  function stopVoiceRecord(send) {
    if (!voiceRecorder) return;
    voiceCancelled = !send;
    try { voiceRecorder.stop(); } catch (_) { /* 忽略重复 stop */ }
  }

  async function sendVoiceBlob(blob, durationMs, mimeType) {
    const conversation = getConversation();
    if (!conversation || !state.me) return;
    if (state.sending) { toast('上一条还在发送，请稍候', 'info'); return; }
    if (blob.size > 4 * 1024 * 1024) { toast('语音不能超过 4MB', 'error'); return; }

    const conversationId = conversation.id;
    const clientId = `voice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const tempId = -Date.now();
    const previewUrl = URL.createObjectURL(blob);
    const temp = {
      id: tempId,
      conversationId,
      kind: 'text',
      body: '[语音]',
      clientId,
      createdAt: Date.now(),
      sender: {
        id: state.me.id,
        qqId: state.me.qqId,
        nickname: state.me.nickname,
        avatarColor: state.me.avatarColor
      },
      media: {
        id: 0,
        mediaType: 'voice',
        mimeType,
        fileSize: blob.size,
        durationMs: Math.round(durationMs),
        previewUrl
      },
      temp: true
    };

    state.sending = true;
    dom.btnSend.disabled = true;
    state.messages.push(temp);
    renderMessages({ preserveScroll: true });
    scrollToBottom();

    try {
      const formData = new FormData();
      formData.append('mediaType', 'voice');
      formData.append('conversationId', String(conversationId));
      formData.append('durationMs', String(Math.round(durationMs)));
      formData.append('file', blob, 'voice.webm');
      const upload = await api('/media/upload', { method: 'POST', formData, timeout: 60000 });
      const sent = await api(`/conversations/${conversationId}/messages`, {
        method: 'POST',
        body: { mediaId: upload.media.id, clientId }
      });
      const message = sent.message;
      applySparkUpdate(conversationId, sent.spark);
      if (state.activeId === conversationId) {
        const index = state.messages.findIndex(
          (item) => item.id === tempId || (item.clientId && item.clientId === clientId)
        );
        if (index >= 0) state.messages[index] = message;
        else state.messages.push(message);
        state.messages = dedupeMessages(state.messages);
        state.latestId = Math.max(state.latestId, message.id);
        state.typingIds.add(message.id);
        renderMessages({ preserveScroll: true });
        scrollToBottom(false);
        markRead();
      }
      updateConversationLast(conversationId, message);
    } catch (error) {
      state.messages = state.messages.filter(
        (item) => item.id !== tempId && item.clientId !== clientId
      );
      renderMessages({ preserveScroll: true });
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    } finally {
      URL.revokeObjectURL(previewUrl);
      state.sending = false;
      dom.btnSend.disabled = false;
    }
  }

  async function loadModerationQueue() {
    const body = dom.meContent.querySelector('#me-moderation-body');
    if (!body) return;
    body.innerHTML = '<p class="me-device-hint">加载中…</p>';
    try {
      const data = await api('/moderation/queue');
      body.innerHTML = '';
      if (!data.items.length) {
        body.innerHTML = '<p class="me-device-hint">当前没有待审核内容。</p>';
        return;
      }
      data.items.forEach((item) => body.append(buildModerationItem(item)));
    } catch (error) {
      body.innerHTML = '<p class="me-device-hint">加载失败，请稍后重试。</p>';
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    }
  }

  function buildModerationItem(item) {
    const row = document.createElement('div');
    row.className = 'moderation-item';

    const thumb = document.createElement('div');
    thumb.className = 'moderation-thumb';
    if (item.mediaType === 'voice') {
      thumb.textContent = '语音';
    } else {
      thumb.textContent = '加载中';
      loadMediaBlob({ id: item.id }).then((url) => {
        thumb.textContent = '';
        const img = document.createElement('img');
        img.src = url;
        img.alt = '待审核内容';
        thumb.append(img);
      }).catch(() => { thumb.textContent = '无法预览'; });
    }

    const info = document.createElement('div');
    info.className = 'moderation-info';
    const title = document.createElement('strong');
    title.textContent = item.senderName || '未知用户';
    const meta = document.createElement('small');
    meta.textContent = `${item.mediaType} · ${new Date(item.createdAt).toLocaleString()}`;
    info.append(title, meta);

    const actions = document.createElement('div');
    actions.className = 'moderation-actions';
    const approve = document.createElement('button');
    approve.type = 'button';
    approve.className = 'mini-btn';
    approve.textContent = '通过';
    const reject = document.createElement('button');
    reject.type = 'button';
    reject.className = 'mini-btn reject';
    reject.textContent = '拒绝';

    const decide = async (decision) => {
      approve.disabled = true;
      reject.disabled = true;
      try {
        await api(`/moderation/${item.id}/${decision}`, {
          method: 'POST',
          body: { reason: '人工审核' }
        });
        row.remove();
        toast(decision === 'approve' ? '已通过' : '已拒绝并删除文件', 'success');
      } catch (error) {
        approve.disabled = false;
        reject.disabled = false;
        if (!handleUnauthorized(error)) toast(error.message, 'error');
      }
    };
    approve.addEventListener('click', () => decide('approve'));
    reject.addEventListener('click', () => decide('reject'));
    actions.append(approve, reject);

    row.append(thumb, info, actions);
    return row;
  }

  async function uploadAvatar(file) {
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/heic'].includes(file.type)) {
      toast('只支持 PNG / JPEG / WebP / HEIC 图片', 'error');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      toast('头像不能超过 3MB', 'error');
      return;
    }
    try {
      const formData = new FormData();
      formData.append('mediaType', 'avatar');
      formData.append('file', file, file.name || 'avatar.png');
      const upload = await api('/media/upload', { method: 'POST', formData, timeout: 60000 });
      const result = await api('/me/avatar', {
        method: 'POST',
        body: { mediaId: upload.media.id }
      });
      if (result.pending) {
        toast('头像已上传，需人工审核通过后才会显示', 'info');
        return;
      }
      if (state.me) state.me.avatarUrl = result.avatarUrl;
      toast('头像已更新', 'success');
      await loadMePage();
      renderConversations();
      renderMessages({ preserveScroll: true });
    } catch (error) {
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    }
  }

  function updateConversationLast(conversationId, message) {
    const conversation = getConversation(conversationId);
    if (!conversation) return;
    const preview = message.body || '';
    conversation.lastMessage = {
      id: message.id,
      kind: message.kind,
      body: preview,
      senderId: message.sender.id,
      senderName: message.sender.nickname,
      createdAt: message.createdAt
    };
    conversation.lastAt = message.createdAt;
    if (message.sender.id === state.me.id || conversation.id === state.activeId) {
      conversation.unread = 0;
    }
    state.conversations.sort((a, b) => b.lastAt - a.lastAt);
    renderConversations();
    renderUnread();
  }

  function autoGrowInput() {
    const input = dom.messageInput;
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 118)}px`;
  }

  /* ------------------------------------------------------------------ */
  /* 轮询同步                                                            */
  /* ------------------------------------------------------------------ */

  function startPolling() {
    stopPolling();
    // 原来 2.7s 一次，和固件同一条 D1 账单；放宽到 10s，页面切到后台时 syncTick 会直接早退
    state.pollingTimer = setInterval(syncTick, 10000);
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  function stopPolling() {
    if (state.pollingTimer) {
      clearInterval(state.pollingTimer);
      state.pollingTimer = null;
    }
    document.removeEventListener('visibilitychange', onVisibilityChange);
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'visible' && state.me) {
      syncTick();
      markRead();
      syncPushRegistration({ silent: true });
    }
  }

  async function syncTick() {
    if (!state.me || state.syncing || document.visibilityState === 'hidden') return;
    state.syncing = true;
    const activeAtRequest = state.activeId;
    try {
      const params = new URLSearchParams();
      if (activeAtRequest) {
        params.set('conversationId', String(activeAtRequest));
        params.set('after', String(state.latestId || 0));
        params.set('updatesAfter', String(state.updateCursor || 0));
      }
      const data = await api(`/sync?${params.toString()}`);
      if (data.profileReset) applyProfileReset(data.profileReset);

      const previousIncoming = new Set(
        state.requests
          .filter((request) => request.direction === 'incoming' && request.status === 'pending')
          .map((request) => request.id)
      );
      const conversations = Array.isArray(data.conversations) ? data.conversations : [];
      state.requests = Array.isArray(data.requests) ? data.requests : [];
      state.conversations = conversations;
      if (state.activeId) {
        const activeConversation = getConversation(state.activeId);
        if (activeConversation) activeConversation.unread = 0;
      }

      if (state.activeId && !getConversation(state.activeId)) {
        closeChat();
        toast('这个会话已经不存在了', 'error');
        return;
      }

      if (
        activeAtRequest
        && state.activeId === activeAtRequest
        && Array.isArray(data.messageUpdates)
        && data.messageUpdates.length
      ) {
        applyMessageUpdates(data.messageUpdates, activeAtRequest);
      }

      const newRequests = state.requests.filter(
        (request) => request.direction === 'incoming'
          && request.status === 'pending'
          && !previousIncoming.has(request.id)
      );
      if (newRequests.length && state.requestsReady) {
        toast(`${newRequests[0].user.nickname} 申请加你为好友`, 'info');
      }

      renderConversations();
      renderUnread();
      if (state.view === 'contacts') renderContacts();
      if (state.activeId) {
        const conversation = getConversation();
        if (conversation) renderChatHeader(conversation);
      }

      if (
        activeAtRequest
        && state.activeId === activeAtRequest
        && data.messages
        && data.messages.length
      ) {
        mergeIncomingMessages(data.messages, activeAtRequest);
      }
      if (Number.isSafeInteger(data.updatesThrough)) {
        state.updateCursor = data.updatesThrough;
      }
    } catch (error) {
      handleUnauthorized(error);
    } finally {
      state.syncing = false;
    }
  }

  function applyMessageUpdates(updates, conversationId) {
    if (state.activeId !== conversationId) return;
    let changed = false;
    for (const update of updates) {
      const index = state.messages.findIndex((item) => item.id === update.id);
      if (index >= 0) {
        state.messages[index] = update;
        changed = true;
      }
      if (update.recalled) {
        if (propagateQuoteState(update.id, true)) changed = true;
      }
      // 另一台设备生成重新编辑消息时，当前标签页里原来的“重新编辑”入口要立刻失效
      if (update.reeditOfMessageId) {
        const original = state.messages.find((item) => item.id === update.reeditOfMessageId);
        if (original) {
          original.canEditRecall = false;
          original.reeditStatus = 'used';
          original.reeditMessageId = update.id;
          original.originalBody = '';
          changed = true;
          if (state.reeditTarget && state.reeditTarget.id === original.id) {
            clearReeditTarget();
            dom.messageInput.value = '';
            autoGrowInput();
            toast('这条撤回消息已在其他设备重新编辑', 'info');
          }
        }
      }
      if (
        state.reeditTarget
        && state.reeditTarget.id === update.id
        && !update.canEditRecall
      ) {
        clearReeditTarget();
        dom.messageInput.value = '';
        autoGrowInput();
      }
    }
    if (changed) renderMessages({ preserveScroll: true });
  }

  function mergeIncomingMessages(messages, conversationId) {
    if (state.activeId !== conversationId) return;
    let added = false;
    let ownMessage = false;
    const wasNearBottom = isNearBottom();

    for (const message of messages) {
      if (message.reeditOfMessageId) {
        const original = state.messages.find((item) => item.id === message.reeditOfMessageId);
        if (original) {
          original.canEditRecall = false;
          original.reeditStatus = 'used';
          original.reeditMessageId = message.id;
          original.originalBody = '';
          added = true;
          if (state.reeditTarget && state.reeditTarget.id === original.id) {
            clearReeditTarget();
            dom.messageInput.value = '';
            autoGrowInput();
            toast('这条撤回消息已在其他设备重新编辑', 'info');
          }
        }
      }
      if (message.clientId) {
        state.messages = state.messages.filter(
          (item) => !(item.clientId && item.clientId === message.clientId)
        );
      }
      if (!state.messages.some((item) => item.id === message.id)) {
        state.messages.push(message);
        state.typingIds.add(message.id);
        added = true;
        if (message.sender.id === state.me.id) ownMessage = true;
      }
      state.latestId = Math.max(state.latestId, message.id);
    }

    if (!added) return;
    state.messages = dedupeMessages(state.messages);
    if (state.messages.length > 600) state.messages = state.messages.slice(-500);
    renderMessages({ preserveScroll: true });
    if (wasNearBottom || ownMessage) {
      scrollToBottom();
    } else {
      state.hasNewBelow = true;
      updateScrollButton();
    }
    markRead();
  }

  function markRead() {
    if (!state.activeId || document.visibilityState === 'hidden') return;
    const last = state.messages[state.messages.length - 1];
    if (!last || last.id <= 0) return;
    const conversationId = state.activeId;
    const messageId = last.id;
    const conversation = getConversation(conversationId);
    if (conversation) {
      conversation.unread = 0;
      renderUnread();
    }
    if (conversation && messageId <= (conversation.lastReadMessageId || 0)) return;
    clearTimeout(state.markReadTimer);
    state.markReadTimer = setTimeout(async () => {
      try {
        await api(`/conversations/${conversationId}/read`, {
          method: 'POST',
          body: { messageId }
        });
        const current = getConversation(conversationId);
        if (current) current.lastReadMessageId = messageId;
      } catch { /* 下次轮询会再同步 */ }
    }, 380);
  }

  /* ------------------------------------------------------------------ */
  /* 好友搜索 / 添加                                                     */
  /* ------------------------------------------------------------------ */

  async function searchUsers(keyword) {
    const query = keyword.trim();
    if (!query) {
      dom.searchResults.hidden = true;
      dom.searchResults.replaceChildren();
      return;
    }
    dom.searchResults.hidden = false;
    dom.searchResults.innerHTML = '<div class="search-empty">正在搜索…</div>';
    try {
      const data = await api(`/users/search?q=${encodeURIComponent(query)}`);
      state.searchResults = data.users || [];
      renderSearchResults();
    } catch (error) {
      if (!handleUnauthorized(error)) {
        dom.searchResults.innerHTML = `<div class="search-empty">${esc(error.message)}</div>`;
      }
    }
  }

  function renderSearchResults() {
    if (!state.searchResults.length) {
      dom.searchResults.innerHTML = '<div class="search-empty">没有找到匹配的账号</div>';
      return;
    }
    const fragment = document.createDocumentFragment();
    for (const user of state.searchResults) {
      const card = document.createElement('div');
      card.className = 'search-card';
      card.append(avatarNode(user.nickname, user.avatarColor, '', user.banned, user.avatarUrl));
      const info = document.createElement('div');
      info.className = 'search-card-info';
      const name = document.createElement('strong');
      name.className = `search-name${bannedNameClass(user)}`;
      name.textContent = user.nickname;
      const small = document.createElement('small');
      small.textContent = user.banned
        ? `L ${user.qqId} · 已封禁`
        : user.relation === 'self'
          ? `L ${user.qqId} · 这是你`
          : `L ${user.qqId}`;
      info.append(name, small);

      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'add-result-btn';
      if (user.banned) {
        action.classList.add('is-done');
        action.textContent = '已封禁';
        action.disabled = true;
      } else if (user.relation === 'self') {
        action.classList.add('is-done');
        action.textContent = '这是你';
        action.disabled = true;
      } else if (user.relation === 'friend') {
        action.textContent = '发消息';
        action.addEventListener('click', () => {
          const friend = state.friends.find((item) => item.id === user.id);
          openDirect(friend || { id: user.id, nickname: user.nickname, avatarColor: user.avatarColor });
        });
      } else if (user.relation === 'outgoing') {
        action.classList.add('is-done');
        action.textContent = '已申请';
        action.disabled = true;
      } else if (user.relation === 'incoming') {
        action.textContent = '去通过';
        action.addEventListener('click', () => {
          setContactTab('requests');
        });
      } else {
        action.textContent = '加好友';
        action.addEventListener('click', () => addFriend(user, action));
      }
      card.append(info, action);
      fragment.append(card);
    }
    dom.searchResults.replaceChildren(fragment);
  }

  async function searchGroups(keyword) {
    const query = keyword.trim();
    if (!query) {
      state.groupSearchResults = [];
      state.groupSearchDone = false;
      dom.groupSearchResults.hidden = true;
      dom.groupSearchResults.replaceChildren();
      return;
    }
    state.groupSearchDone = true;
    dom.groupSearchResults.hidden = false;
    dom.groupSearchResults.innerHTML = '<div class="search-empty">正在搜索群聊…</div>';
    try {
      const data = await api(`/groups/search?q=${encodeURIComponent(query)}`);
      state.groupSearchResults = data.groups || [];
      renderGroupSearchResults();
    } catch (error) {
      if (!handleUnauthorized(error)) {
        dom.groupSearchResults.innerHTML = `<div class="search-empty">${esc(error.message)}</div>`;
      }
    }
  }

  function renderGroupSearchResults() {
    if (!state.groupSearchResults.length) {
      if (state.groupSearchDone) {
        dom.groupSearchResults.innerHTML = '<div class="search-empty">没有找到群聊，请确认 10 位群号是否正确</div>';
        dom.groupSearchResults.hidden = false;
      } else {
        dom.groupSearchResults.hidden = true;
      }
      return;
    }
    const fragment = document.createDocumentFragment();
    for (const group of state.groupSearchResults) {
      const card = document.createElement('div');
      card.className = 'search-card group-result';
      card.append(avatarNode(group.name, '#5b8ff9'));

      const info = document.createElement('div');
      info.className = 'search-card-info';
      const name = document.createElement('strong');
      name.textContent = group.name;
      const small = document.createElement('small');
      small.textContent = `群号 ${group.groupNo} · ${group.memberCount} 人`;
      info.append(name, small);

      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'add-result-btn';
      action.textContent = group.joined ? '进入' : '加入';
      action.addEventListener('click', async () => {
        action.disabled = true;
        try {
          if (!group.joined) {
            await api(`/conversations/${group.id}/join`, { method: 'POST' });
            await refreshData({ silent: true });
            toast('已加入群聊', 'success');
          }
          switchView('chats');
          openConversation(group.id);
        } catch (error) {
          action.disabled = false;
          if (!handleUnauthorized(error)) toast(error.message, 'error');
        }
      });
      card.append(info, action);
      fragment.append(card);
    }
    dom.groupSearchResults.replaceChildren(fragment);
    dom.groupSearchResults.hidden = false;
  }

  async function addFriend(user, button) {
    button.disabled = true;
    button.textContent = '发送中';
    try {
      const data = await api('/friend-requests', {
        method: 'POST',
        body: { qqId: user.qqId }
      });
      if (data.status === 'accepted') {
        toast(data.message || '你们已经成为好友', 'success');
        await refreshData({ silent: true });
        if (data.conversationId) openConversation(data.conversationId);
      } else {
        toast('好友申请已发送', 'success');
        button.classList.add('is-done');
        button.textContent = '已申请';
        await refreshData({ silent: true });
      }
    } catch (error) {
      button.disabled = false;
      button.textContent = '加好友';
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    }
  }

  function setContactTab(tab) {
    state.contactTab = tab;
    switchView('contacts');
    renderContacts();
    if (tab === 'requests') {
      dom.searchResults.hidden = true;
    }
  }

  /* ------------------------------------------------------------------ */
  /* 弹窗                                                                */
  /* ------------------------------------------------------------------ */

  function openModal(html, { onReady } = {}) {
    dom.modalCard.dataset.forced = '';
    dom.modalCard.innerHTML = html;
    dom.modalRoot.hidden = false;
    const close = $('[data-close-modal]', dom.modalCard);
    if (close) close.addEventListener('click', closeModal);
    requestAnimationFrame(() => {
      const focusTarget = $('[autofocus]', dom.modalCard) || $('input', dom.modalCard)
        || $('button', dom.modalCard);
      if (focusTarget) focusTarget.focus({ preventScroll: true });
    });
    if (onReady) onReady(dom.modalCard);
  }

  function closeModal() {
    if (dom.modalCard.dataset.forced === '1') return;
    dom.modalRoot.hidden = true;
    dom.modalCard.replaceChildren();
  }

  function modalHead(title, subtitle = '') {
    return `
      <div class="modal-head">
        <div class="modal-head-text">
          <h3 id="modal-title">${esc(title)}</h3>
          ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
        </div>
        <button type="button" class="modal-close" data-close-modal aria-label="关闭">${icon('close')}</button>
      </div>
    `;
  }

  function openChangePassword({ forced = false } = {}) {
    const head = forced
      ? `<div class="modal-head">
           <div class="modal-head-text">
             <h3 id="modal-title">请先修改初始密码</h3>
             <p>为了账号安全，首次登录需要设置自己的密码</p>
           </div>
         </div>`
      : modalHead('修改密码', '修改后其他设备上的登录会话会失效');

    openModal(`
      ${head}
      <form id="change-password-form" class="auth-form" novalidate>
        <label class="field">
          <span>当前密码</span>
          <span class="field-box">${icon('lock')}<input id="change-current" type="password" maxlength="72" autocomplete="current-password" placeholder="输入当前密码"></span>
        </label>
        <label class="field">
          <span>新密码</span>
          <span class="field-box">${icon('lock')}<input id="change-new" type="password" maxlength="72" autocomplete="new-password" placeholder="至少 6 位"></span>
        </label>
        <label class="field">
          <span>确认新密码</span>
          <span class="field-box">${icon('check')}<input id="change-confirm" type="password" maxlength="72" autocomplete="new-password" placeholder="再输入一次"></span>
        </label>
        <p class="auth-error" id="change-password-error" role="alert"></p>
        <div class="modal-actions">
          ${forced ? '' : '<button type="button" class="ghost-btn" data-close-modal>取消</button>'}
          <button type="submit" class="primary-btn" id="change-password-submit">保存新密码</button>
        </div>
      </form>
    `, {
      onReady(card) {
        if (forced) card.dataset.forced = '1';
        card.querySelector('#change-password-form').addEventListener('submit', async (event) => {
          event.preventDefault();
          const currentPassword = card.querySelector('#change-current').value;
          const newPassword = card.querySelector('#change-new').value;
          const confirm = card.querySelector('#change-confirm').value;
          const errorBox = card.querySelector('#change-password-error');
          errorBox.textContent = '';
          if (!currentPassword) { errorBox.textContent = '请输入当前密码'; return; }
          if (newPassword.length < 6) { errorBox.textContent = '新密码至少需要 6 位'; return; }
          if (newPassword !== confirm) { errorBox.textContent = '两次输入的新密码不一致'; return; }
          const button = card.querySelector('#change-password-submit');
          button.disabled = true;
          button.textContent = '保存中…';
          try {
            const data = await api('/me/password', {
              method: 'POST',
              body: { currentPassword, newPassword }
            });
            state.me = data.user;
            card.dataset.forced = '';
            closeModal();
            renderAll();
            startPolling();
            toast('密码已修改', 'success');
          } catch (error) {
            button.disabled = false;
            button.textContent = '保存新密码';
            errorBox.textContent = error.message;
          }
        });
      }
    });
  }

  function recoveryCharset() {
    return 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*_+-';
  }

  function hasAllRecoveryClasses(value) {
    return /[a-z]/.test(value)
      && /[A-Z]/.test(value)
      && /[0-9]/.test(value)
      && /[!@#$%^&*_+\-]/.test(value);
  }

  async function deriveRecoveryPassword(memory, salt, iterations) {
    if (!/^\d{8}$/.test(memory)) throw new Error('记忆串必须是 8 位纯数字');
    if (!salt) throw new Error('请输入恢复盐');
    if (!Number.isInteger(iterations) || iterations < 10000 || iterations > 1000000) {
      throw new Error('迭代次数需在 10000 到 1000000 之间');
    }
    if (!crypto.subtle) throw new Error('当前浏览器不支持 Web Crypto API');
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(memory),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: new TextEncoder().encode(salt),
        iterations,
        hash: 'SHA-256'
      },
      keyMaterial,
      256
    );
    const bytes = new Uint8Array(bits);
    const charset = recoveryCharset();
    for (let attempt = 0; attempt < 4096; attempt += 1) {
      const mapped = [...bytes]
        .map((byte) => charset[byte % charset.length])
        .join('');
      const candidate = mapped.slice(0, 16);
      if (hasAllRecoveryClasses(candidate)) return candidate;
      for (let i = 0; i < bytes.length; i += 1) {
        bytes[i] ^= ((attempt + 1) * 31 + i * 17 + 0xA5) & 0xff;
      }
    }
    throw new Error('生成恢复密码失败，请更换记忆串或恢复盐');
  }

  function openForgotPassword() {
    const defaultId = dom.loginId.value.trim();
    let defaultSalt = state.recoverySalt ? formatRecoverySalt(state.recoverySalt) : '';
    if (!defaultSalt && defaultId) {
      try {
        const saved = localStorage.getItem(recoverySaltKey(defaultId)) || '';
        defaultSalt = saved.length === 18 ? formatRecoverySalt(saved) : saved;
      } catch { /* ignore */ }
    }
    const mailSubject = encodeURIComponent('LChat 申请 8 位找回码');
    const mailBody = encodeURIComponent(`L 号：${defaultId || '（请填写）'}\n注册昵称：\n\n请核验身份后发给我一个 8 位找回码。`);

    openModal(`
      ${modalHead('重置密码', '输入 L 号、18 位恢复盐和 8 位找回码')}
      <div class="recovery-note">
        <strong>恢复盐在个人资料里随时可看</strong>
        <p>向 <a href="mailto:xiaoyinc@icloud.com?subject=${mailSubject}&body=${mailBody}">xiaoyinc@icloud.com</a> 申请后，开发者可以从你的 18 位恢复盐中解读出 8 位找回码。也可以先登录个人资料查看恢复盐。</p>
      </div>
      <form id="recovery-form" class="auth-form" novalidate>
        <label class="field">
          <span>你的 L 号</span>
          <span class="field-box">${icon('users')}<input id="recovery-id" maxlength="20" value="${esc(defaultId)}" placeholder="输入 8 位 L 号"></span>
        </label>
        <label class="field">
          <span>18 位恢复盐</span>
          <span class="field-box">${icon('spark')}<input id="recovery-salt" maxlength="30" value="${esc(defaultSalt)}" placeholder="例如 123456 789012 345678"></span>
        </label>
        <label class="field">
          <span>开发者解读出的 8 位找回码</span>
          <span class="field-box">${icon('lock')}<input id="recovery-developer-code" inputmode="numeric" maxlength="8" placeholder="8 位纯数字"></span>
        </label>
        <p class="auth-error" id="recovery-error" role="alert"></p>
        <button type="submit" class="primary-btn" id="recovery-generate">验证并重置密码</button>
      </form>
      <div id="recovery-result" class="recovery-result" hidden>
        <span class="label">密码已重置 · 新密码（16 位）</span>
        <code id="recovery-new-password"></code>
        <div class="recovery-result-actions">
          <button type="button" class="copy-btn" id="recovery-copy">${icon('copy')}复制</button>
          <button type="button" class="soft-btn" id="recovery-back-login">返回登录</button>
        </div>
        <p>请用这串新密码登录，然后立即在「个人资料 → 修改密码」里换成自己方便记的密码。</p>
      </div>
      <p class="profile-note">恢复盐和找回码会提交到服务器校验；18 位恢复盐可在登录后的个人资料里随时查看。8 位找回码只有 1 亿种组合，请勿转发给他人。</p>
    `, {
      onReady(card) {
        const idInput = card.querySelector('#recovery-id');
        const saltInput = card.querySelector('#recovery-salt');
        const codeInput = card.querySelector('#recovery-developer-code');
        const errorBox = card.querySelector('#recovery-error');
        const button = card.querySelector('#recovery-generate');
        idInput.addEventListener('change', (event) => {
          const qqId = event.target.value.trim();
          if (!qqId) return;
          try {
            const saved = localStorage.getItem(recoverySaltKey(qqId));
            if (saved) saltInput.value = saved.length === 18 ? formatRecoverySalt(saved) : saved;
          } catch { /* ignore */ }
        });
        card.querySelector('#recovery-form').addEventListener('submit', async (event) => {
          event.preventDefault();
          const qqId = idInput.value.trim();
          const salt = saltInput.value;
          const recoveryCode = codeInput.value.trim();
          errorBox.textContent = '';
          if (!qqId) { errorBox.textContent = '请输入 L 号'; return; }
          const saltDigits = salt.replace(/[\s-]/g, '');
          if (!/^\d{18}$/.test(saltDigits)) {
            errorBox.textContent = '恢复盐必须是 18 位数字';
            return;
          }
          if (!/^\d{8}$/.test(recoveryCode)) {
            errorBox.textContent = '找回码必须是 8 位数字';
            return;
          }
          button.disabled = true;
          button.textContent = '验证并重置中…';
          try {
            const newPassword = await deriveRecoveryPassword(recoveryCode, saltDigits, 60000);
            await api('/password-reset', {
              method: 'POST',
              body: { qqId, salt: saltDigits, recoveryCode, newPassword }
            });
            card.querySelector('#recovery-result').hidden = false;
            card.querySelector('#recovery-new-password').textContent = newPassword;
            card.querySelector('#recovery-copy').onclick = () => copyText(newPassword);
            card.querySelector('#recovery-back-login').onclick = () => {
              closeModal();
              dom.loginId.value = qqId;
              dom.loginPassword.value = '';
              dom.loginPassword.focus();
              toast('密码已重置，请用新密码登录', 'success');
            };
            try { localStorage.setItem(recoverySaltKey(qqId), saltDigits); } catch { /* ignore */ }
            codeInput.value = '';
          } catch (error) {
            errorBox.textContent = error.message || '重置失败';
          } finally {
            button.disabled = false;
            button.textContent = '验证并重置密码';
          }
        });
      }
    });
  }

  function showWelcome(user) {
    const me = user || state.me;
    if (!me) return;
    openModal(`
      <div class="profile-hero">
        <span class="welcome-badge">${icon('spark')}注册成功</span>
        ${avatarHtml(me.nickname, me.avatarColor, '', false, me.avatarUrl)}
        <h3>${esc(me.nickname)}</h3>
        <p>这是你的专属 L 号，请记好它</p>
      </div>
      <div class="id-panel">
        <div>
          <div class="id-panel-label">MY LCHAT ID</div>
          <div class="id-panel-value">${esc(me.qqId)}</div>
        </div>
        <button type="button" class="copy-btn" data-copy="${esc(me.qqId)}">${icon('copy')}复制</button>
      </div>
      <div class="recovery-salt-panel">
        <div>
          <span class="id-panel-label">18 位恢复盐（可随时查看）</span>
          <code>${esc(formatRecoverySalt(me.recoverySalt || ensureRecoverySalt()))}</code>
        </div>
        <button type="button" class="copy-btn" data-copy="${esc(me.recoverySalt || ensureRecoverySalt())}">${icon('copy')}复制</button>
      </div>
      <div class="info-block" style="margin-top:14px">
        <span class="label">怎么加好友</span>
        <span class="value">把你的 L 号发给朋友，他们在「联系人 → 输入 L 号」里搜索，就能找到你并发送好友申请。</span>
      </div>
      <p class="profile-note">没有绑定邮箱或手机号，L 号 + 密码是唯一登录凭证。18 位恢复盐保存在账号里，登录后随时可以查看；忘记密码时，开发者可以从恢复盐中解读出 8 位找回码。</p>
      <div class="modal-actions">
        <button type="button" class="primary-btn" data-close-modal>开始聊天</button>
      </div>
    `);
    const button = $('.modal-actions [data-close-modal]', dom.modalCard);
    if (button) button.addEventListener('click', closeModal);
  }

  async function loadMePage() {
    if (!state.me || !dom.meContent) return;
    if (!state.meHome) {
      dom.meContent.innerHTML = '<div class="me-loading">正在加载你的主页…</div>';
    }
    try {
      const data = await api(`/users/${state.me.id}/home`);
      state.meHome = data;
      renderMePage();
    } catch (error) {
      if (!handleUnauthorized(error)) {
        dom.meContent.innerHTML = `<div class="me-loading">${esc(error.message)}</div>`;
      }
    }
  }

  function currentThemeMode() {
    return window.LCTheme ? window.LCTheme.get() : 'system';
  }

  function setThemeMode(mode) {
    if (window.LCTheme) window.LCTheme.set(mode);
    renderMePage();
  }

  function renderMePage() {
    if (!state.me || !dom.meContent) return;
    const data = state.meHome;
    if (!data || !data.user) {
      dom.meContent.innerHTML = '<div class="me-loading">正在加载你的主页…</div>';
      return;
    }
    const me = data.user;
    const themeMode = currentThemeMode();
    const themeOptions = [
      ['light', '浅色'],
      ['dark', '深色'],
      ['system', '跟随系统']
    ].map(([value, label]) => `
      <button type="button" class="theme-choice${themeMode === value ? ' is-active' : ''}" data-theme-mode="${value}">${label}</button>
    `).join('');
    const roleLabel = me.role === 'developer' ? '开发者' : me.role === 'admin' ? '平台管理员' : '';
    dom.meContent.innerHTML = `
      <div class="me-page stagger">
        <section class="me-profile-card" style="--i:0">
          <div class="me-cover"></div>
          <div class="me-profile-body">
            ${avatarHtml(me.nickname, me.avatarColor, 'avatar-lg', me.banned, me.avatarUrl)}
            <h2>${esc(me.nickname)}</h2>
            <p class="me-id">L ${esc(me.qqId)} · 加入于 ${esc(joinDate(me.createdAt))}</p>
            ${roleLabel ? `<span class="role-badge me-role">${roleLabel}</span>` : ''}
            <p class="me-bio">${me.bio ? esc(me.bio) : '还没有写个性签名，去编辑主页介绍一下自己吧。'}</p>
            <div class="me-stats">
              <div><strong>${data.friendCount}</strong><span>好友</span></div>
              <div><strong>${data.momentCount}</strong><span>朋友圈</span></div>
            </div>
            <div class="me-profile-actions">
              <button type="button" class="primary-btn compact" id="me-edit-profile">编辑主页</button>
              <button type="button" class="ghost-btn" id="me-change-avatar">更换头像</button>
              <button type="button" class="ghost-btn" id="me-view-profile">查看完整主页</button>
            </div>
          </div>
        </section>

        <section class="me-card" style="--i:1" id="me-push-card">
          <div class="me-card-title">
            <h2>消息通知</h2>
            <button type="button" class="me-refresh-btn" id="me-push-refresh">重新检测</button>
          </div>
          <div class="me-setting-row">
            <div>
              <strong>${esc(pushStatusLabel(state.pushStatus))}</strong>
              <small>通知只显示“收到一条新消息”，点击后进入对应会话；不在通知里展示聊天正文。</small>
            </div>
          </div>
          <button type="button" class="me-row-btn" id="me-push-enable">
            ${icon('chat')}<span>开启 / 重新注册通知</span><em>→</em>
          </button>
          ${nativePushPlugin() && !(state.pushStatus && state.pushStatus.hmsConfigured && state.pushStatus.hmsAvailable)
            ? `<button type="button" class="me-row-btn" id="me-push-install">
                 ${icon('arrow-down')}<span>一键安装通知组件（ntfy）</span><em>→</em>
               </button>`
            : ''}
          ${nativePushPlugin() && state.pushStatus && state.pushStatus.ntfyInstalled && !state.pushStatus.registered
            ? `<button type="button" class="me-row-btn" id="me-push-open-distributor">
                 ${icon('spark')}<span>打开 ntfy 完成激活</span><em>→</em>
               </button>`
            : ''}
          <button type="button" class="me-row-btn" id="me-push-settings">
            ${icon('lock')}<span>系统通知设置</span><em>→</em>
          </button>
          <p class="me-device-hint">华为设备优先走 HMS 系统推送；其他品牌使用 UnifiedPush，需要 ntfy 分发器。点“一键安装通知组件”会自动下载并安装内置的 ntfy，不需要去应用商店；安装完成后返回 LChat 会自动注册。网页版不接收后台推送。</p>
        </section>

        ${['admin', 'developer'].includes(me.role) ? `
        <section class="me-card" style="--i:2" id="me-moderation-card">
          <div class="me-card-title">
            <h2>内容审核</h2>
            <button type="button" class="me-refresh-btn" id="me-moderation-refresh">加载队列</button>
          </div>
          <div id="me-moderation-body" class="moderation-body">
            <p class="me-device-hint">纯规则无法判断的图片会进入这里，人工通过后其他成员才能查看。</p>
          </div>
        </section>` : ''}

        <section class="me-card" style="--i:2">
          <h2>账号设置</h2>
          <div class="me-setting-row">
            <div><strong>18 位恢复盐</strong><small>忘记密码时使用，可复制保存</small></div>
            <button type="button" class="copy-btn" data-copy="${esc(state.me.recoverySalt || '')}">复制盐</button>
          </div>
          <div class="me-salt-value">${esc(formatRecoverySalt(state.me.recoverySalt || '')) || '未生成'}</div>
          <button type="button" class="me-row-btn" id="me-change-password">
            ${icon('lock')}<span>修改登录密码</span><em>→</em>
          </button>
          <div class="me-setting-row me-theme-row">
            <div><strong>外观模式</strong><small>深色、浅色或跟随系统</small></div>
          </div>
          <div class="theme-switch" role="group" aria-label="外观模式">${themeOptions}</div>
        </section>

        <section class="me-card" style="--i:2" id="me-devices-card">
          <div class="me-card-title">
            <h2>登录设备管理</h2>
            <button type="button" class="me-refresh-btn" id="me-devices-refresh">刷新</button>
          </div>
          <p class="me-device-hint">同一账号同一时间只保留一个有效登录会话；新设备登录后，旧设备会立即下线。</p>
          <div id="me-device-list" class="me-device-list">
            <div class="me-loading">正在加载登录设备…</div>
          </div>
          <h3 class="me-subhead">已禁止登录的设备 / IP</h3>
          <div id="me-blocklist" class="me-blocklist">
            <div class="me-loading">正在加载…</div>
          </div>
        </section>

        <section class="me-card" style="--i:3">
          <h2>登录与账号</h2>
          <button type="button" class="me-row-btn" id="me-logout">
            ${icon('logout')}<span>退出登录</span><em>→</em>
          </button>
          ${me.role === 'developer'
            ? '<p class="me-danger-note">开发者账号不能注销。</p>'
            : '<button type="button" class="me-row-btn danger" id="me-delete-account">' +
              icon('close') + '<span>注销账号</span><em>永久删除</em></button>'}
        </section>
      </div>
    `;
    dom.meContent.querySelector('#me-edit-profile')?.addEventListener('click', openProfile);
    dom.meContent.querySelector('#me-moderation-refresh')?.addEventListener('click', loadModerationQueue);
    dom.meContent.querySelector('#me-change-avatar')?.addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/png,image/jpeg,image/webp,image/heic';
      input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        if (file) uploadAvatar(file);
      });
      input.click();
    });
    dom.meContent.querySelector('#me-view-profile')?.addEventListener('click', () => openUserHome(state.me.id));
    dom.meContent.querySelector('#me-change-password')?.addEventListener('click', () => openChangePassword());
    dom.meContent.querySelector('#me-push-refresh')?.addEventListener('click', () => syncPushRegistration());
    dom.meContent.querySelector('#me-push-enable')?.addEventListener('click', requestPushPermission);
    dom.meContent.querySelector('#me-push-install')?.addEventListener('click', installPushDistributor);
    dom.meContent.querySelector('#me-push-open-distributor')?.addEventListener('click', openPushDistributor);
    dom.meContent.querySelector('#me-push-settings')?.addEventListener('click', openNativeNotificationSettings);
    dom.meContent.querySelector('#me-logout')?.addEventListener('click', confirmLogout);
    dom.meContent.querySelector('#me-delete-account')?.addEventListener('click', openDeleteAccount);
    dom.meContent.querySelector('#me-devices-refresh')?.addEventListener('click', () => loadDevices({ force: true }));
    dom.meContent.querySelectorAll('[data-theme-mode]').forEach((button) => {
      button.addEventListener('click', () => setThemeMode(button.dataset.themeMode));
    });
    if (state.devices) renderDevices();
    else loadDevices();
  }

  function deviceStatusLabel(device) {
    if (device.status === 'active') return '在线';
    if (device.status === 'logged_out') return '已退出';
    return '已下线';
  }

  function deviceRowHtml(device) {
    const current = device.isCurrent
      ? '<span class="me-device-badge">当前设备</span>'
      : '';
    const canRevoke = device.status === 'active' && !device.isCurrent;
    const canBlock = device.status === 'active' && (device.canBlockDevice || device.canBlockIp);
    const meta = device.status === 'active'
      ? `最近活跃 ${relativeTime(device.lastActiveAt)}`
      : `最近登录 ${fullTime(device.loginAt)}`;
    return `
      <div class="me-device-item${device.isCurrent ? ' is-current' : ''}">
        <span class="me-device-icon">${icon(device.isCurrent ? 'user' : 'lock')}</span>
        <div class="me-device-main">
          <strong>${esc(device.deviceName)}${current}</strong>
          <small>${esc(device.ip)} · ${esc(meta)}</small>
          <small>登录时间 ${esc(fullTime(device.loginAt))} · ${deviceStatusLabel(device)}</small>
        </div>
        <div class="me-device-actions">
          ${canRevoke ? `<button type="button" class="me-device-btn" data-device-revoke="${device.id}">下线</button>` : ''}
          ${canBlock ? `<button type="button" class="me-device-btn danger" data-device-block="${device.id}">禁止登录</button>` : ''}
        </div>
      </div>
    `;
  }

  function renderDevices() {
    const list = $('#me-device-list', dom.meContent);
    const blockList = $('#me-blocklist', dom.meContent);
    if (!list || !blockList) return;

    if (state.devicesLoading && !state.devices) {
      list.innerHTML = '<div class="me-loading">正在加载登录设备…</div>';
      return;
    }
    if (!state.devices) {
      list.innerHTML = '<div class="me-loading">正在加载登录设备…</div>';
      blockList.innerHTML = '<div class="me-loading">正在加载…</div>';
      return;
    }
    const devices = state.devices.devices || [];
    list.innerHTML = devices.length
      ? devices.map(deviceRowHtml).join('')
      : '<div class="me-empty">暂无登录设备记录</div>';

    const blocklist = state.devices.blocklist || [];
    blockList.innerHTML = blocklist.length
      ? blocklist.map((entry) => `
          <div class="me-block-item">
            <span class="me-block-type">${entry.blockType === 'ip' ? 'IP' : '设备'}</span>
            <div class="me-block-main">
              <strong>${esc(entry.value)}</strong>
              <small>${esc(entry.reason || '未填写原因')} · ${esc(fullTime(entry.createdAt))}</small>
            </div>
            <button type="button" class="me-device-btn" data-block-unblock="${entry.id}">解除</button>
          </div>
        `).join('')
      : '<div class="me-empty">暂无禁止登录记录</div>';
  }

  async function loadDevices({ force = false } = {}) {
    if (!state.me || state.devicesLoading) return;
    if (state.devices && !force) {
      renderDevices();
      return;
    }
    state.devicesLoading = true;
    renderDevices();
    try {
      state.devices = await api('/account/devices');
      renderDevices();
    } catch (error) {
      if (!handleUnauthorized(error)) {
        const list = $('#me-device-list', dom.meContent);
        if (list) list.innerHTML = `<div class="me-loading">${esc(error.message || '设备列表加载失败')}</div>`;
      }
    } finally {
      state.devicesLoading = false;
    }
  }

  function findDevice(id) {
    const devices = (state.devices && state.devices.devices) || [];
    return devices.find((device) => String(device.id) === String(id)) || null;
  }

  function openRevokeDevice(device) {
    openModal(`
      ${modalHead('下线这台设备', '该设备会立即失去登录状态')}
      <div class="block-warning">
        <strong>${esc(device.deviceName)}</strong>
        <p>${esc(device.ip)} · 登录时间 ${esc(fullTime(device.loginAt))}</p>
        <p>下线后，这台设备下次请求会被拒绝，需要重新登录。不会禁止它以后登录。</p>
      </div>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>取消</button>
        <button type="button" class="primary-btn danger-btn" id="revoke-device-confirm">确认下线</button>
      </div>
    `, {
      onReady(card) {
        const button = $('#revoke-device-confirm', card);
        button.addEventListener('click', async () => {
          setBusy(button, true);
          try {
            const data = await api(`/account/devices/${device.id}/revoke`, { method: 'POST' });
            closeModal();
            if (data.loggedOut) {
              forceLogout({ code: 'SESSION_REVOKED', message: '你已下线当前设备', broadcast: true });
            } else {
              toast('设备已下线', 'success');
              state.devices = null;
              loadDevices({ force: true });
            }
          } catch (error) {
            if (!handleUnauthorized(error)) toast(error.message || '操作失败', 'error');
          } finally {
            setBusy(button, false);
          }
        });
      }
    });
  }

  function openBlockDevice(device) {
    const ipBox = device.canBlockIp
      ? `<label class="check-line">
           <input type="checkbox" id="block-include-ip" ${device.canBlockDevice ? '' : 'checked disabled'}>
           <span>同时禁止该设备当前 IP</span>
         </label>
         <p class="block-tip">禁止 IP 可能影响同一网络（NAT / 公共 Wi-Fi）下的其他设备。</p>`
      : '';
    const currentWarning = device.isCurrent
      ? '<p class="block-danger">这是你当前正在使用的设备。禁止后本设备会立即下线，并且无法再登录；需要换一台设备解除禁止。</p>'
      : '';
    openModal(`
      ${modalHead('禁止登录', '被禁止的设备/IP 将无法再登录此账号')}
      <div class="block-warning">
        <strong>${esc(device.deviceName)}</strong>
        <p>${esc(device.ip)} · 登录时间 ${esc(fullTime(device.loginAt))}</p>
        ${currentWarning}
      </div>
      ${ipBox}
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>取消</button>
        <button type="button" class="primary-btn danger-btn" id="block-device-next">继续</button>
      </div>
    `, {
      onReady(card) {
        const button = $('#block-device-next', card);
        if (!button) return;
        button.addEventListener('click', () => {
          const checkbox = $('#block-include-ip', card);
          const includeIp = checkbox ? checkbox.checked : false;
          openBlockDeviceConfirm(device, includeIp);
        });
      }
    });
  }

  function openBlockDeviceConfirm(device, includeIp) {
    const currentWarning = device.isCurrent
      ? '<p class="block-danger">你正在禁止当前设备。确认后本设备会立刻掉线，且无法再次登录此账号；请确认你还有另一台设备可以解除。</p>'
      : '';
    const ipWarning = includeIp
      ? '<p class="block-danger">你同时禁止了该设备的 IP，同一网络下的其他设备也会被拒绝登录。</p>'
      : '';
    openModal(`
      ${modalHead('最终确认', '这是第二次确认，操作立即生效')}
      <div class="block-warning">
        <strong>${esc(device.deviceName)}</strong>
        <p>禁止后，该设备已登录的会话会被立即下线，后续登录会返回“该设备已被你禁止登录此账号”。</p>
        ${currentWarning}
        ${ipWarning}
      </div>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>取消</button>
        <button type="button" class="primary-btn danger-btn" id="block-device-confirm">确认禁止登录</button>
      </div>
    `, {
      onReady(card) {
        const button = $('#block-device-confirm', card);
        button.addEventListener('click', async () => {
          setBusy(button, true);
          try {
            const data = await api(`/account/devices/${device.id}/block`, {
              method: 'POST',
              body: {
                includeIp,
                confirmCurrent: true,
                reason: '用户在登录设备管理中禁止'
              }
            });
            closeModal();
            if (data.loggedOut) {
              forceLogout({ code: 'SESSION_REVOKED', message: '你已禁止当前设备登录，本设备已下线' });
            } else {
              toast('已禁止该设备登录', 'success');
              state.devices = null;
              loadDevices({ force: true });
            }
          } catch (error) {
            if (!handleUnauthorized(error)) toast(error.message || '操作失败', 'error');
          } finally {
            setBusy(button, false);
          }
        });
      }
    });
  }

  function openUnblock(entry) {
    openModal(`
      ${modalHead('解除禁止登录', '解除后该设备/IP 可以重新登录')}
      <div class="block-warning">
        <strong>${esc(entry.value)}</strong>
        <p>${esc(entry.reason || '未填写原因')}</p>
      </div>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>取消</button>
        <button type="button" class="primary-btn" id="unblock-confirm">确认解除</button>
      </div>
    `, {
      onReady(card) {
        const button = $('#unblock-confirm', card);
        button.addEventListener('click', async () => {
          setBusy(button, true);
          try {
            await api(`/account/blocklist/${entry.id}`, { method: 'DELETE' });
            closeModal();
            toast('已解除禁止登录', 'success');
            state.devices = null;
            loadDevices({ force: true });
          } catch (error) {
            if (!handleUnauthorized(error)) toast(error.message || '操作失败', 'error');
          } finally {
            setBusy(button, false);
          }
        });
      }
    });
  }

  function onMeDevicesClick(event) {
    const revoke = event.target.closest('[data-device-revoke]');
    if (revoke) {
      const device = findDevice(revoke.dataset.deviceRevoke);
      if (device) openRevokeDevice(device);
      return;
    }
    const block = event.target.closest('[data-device-block]');
    if (block) {
      const device = findDevice(block.dataset.deviceBlock);
      if (device) openBlockDevice(device);
      return;
    }
    const unblock = event.target.closest('[data-block-unblock]');
    if (unblock) {
      const entries = (state.devices && state.devices.blocklist) || [];
      const entry = entries.find((item) => String(item.id) === String(unblock.dataset.blockUnblock));
      if (entry) openUnblock(entry);
    }
  }

  function openDeleteAccount() {
    openModal(`
      ${modalHead('注销账号', '此操作会永久删除账号和你的数据')}
      <div class="recovery-note danger-note">
        <strong>注销后不可恢复</strong>
        <p>你的好友关系、朋友圈、聊天记录和群成员身份都会被删除。你创建的群会转给其他成员；没有其他成员的群会被解散。</p>
      </div>
      <label class="field">
        <span>输入登录密码确认</span>
        <span class="field-box">${icon('lock')}<input id="delete-account-password" type="password" maxlength="72" autocomplete="current-password" placeholder="登录密码"></span>
      </label>
      <p class="auth-error" id="delete-account-error" role="alert"></p>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>取消</button>
        <button type="button" class="primary-btn danger-btn" id="delete-account-submit">永久注销</button>
      </div>
    `, {
      onReady(card) {
        card.querySelector('#delete-account-submit').addEventListener('click', async () => {
          const password = card.querySelector('#delete-account-password').value;
          const errorBox = card.querySelector('#delete-account-error');
          if (!password) { errorBox.textContent = '请输入登录密码'; return; }
          const button = card.querySelector('#delete-account-submit');
          button.disabled = true;
          button.textContent = '注销中…';
          try {
            await api('/me', { method: 'DELETE', body: { password } });
            closeModal();
            resetToAuth();
            showAuth('账号已注销');
          } catch (error) {
            button.disabled = false;
            button.textContent = '永久注销';
            errorBox.textContent = error.message;
          }
        });
      }
    });
  }

  async function openUserHome(userId) {
    try {
      const data = await api(`/users/${userId}/home`);
      const user = data.user;
      const displayName = user.remark || user.nickname;
      const roleLabel = user.role === 'developer'
        ? '开发者'
        : user.role === 'admin' ? '平台管理员' : '';
      const roleBadge = roleLabel
        ? `<div class="role-line"><span class="role-badge">${roleLabel}</span><span>${data.isSelf ? '这是你的主页' : '平台工作人员'}</span></div>`
        : '';
      const bio = user.bio
        ? esc(user.bio)
        : '<span class="home-bio-empty">这个人很神秘，还没有写个性签名。</span>';
      const canMessage = !data.isSelf;
      const canDelete = data.canDeleteFriend;
      openModal(`
        ${modalHead('个人主页', data.isSelf ? '查看和编辑自己的主页' : '好友主页')}
        <div class="profile-hero home-hero">
          ${avatarHtml(displayName, user.avatarColor, 'avatar-lg', user.banned, user.avatarUrl)}
          <h3 class="${user.banned ? 'is-banned-name' : ''}">${esc(displayName)}</h3>
          <p>${user.remark ? `昵称：${esc(user.nickname)} · ` : ''}L ${esc(user.qqId)} · 加入于 ${esc(joinDate(user.createdAt))}</p>
        </div>
        ${roleBadge}
        <div class="home-bio">${bio}</div>
        <div class="home-stats">
          <div><strong>${data.friendCount}</strong><span>好友</span></div>
          <div><strong>${data.momentCount}</strong><span>朋友圈</span></div>
        </div>
        <div class="modal-actions">
          <button type="button" class="ghost-btn" data-close-modal>关闭</button>
          ${canMessage ? '<button type="button" class="ghost-btn" id="home-message">发消息</button>' : ''}
          ${canMessage ? '<button type="button" class="ghost-btn" id="home-remark">设置备注</button>' : ''}
          ${canDelete ? '<button type="button" class="ghost-btn danger-text" id="home-delete-friend">删除好友</button>' : ''}
          ${data.isSelf ? '<button type="button" class="primary-btn" id="home-edit">编辑主页</button>' : ''}
        </div>
        ${!data.isSelf && !canDelete && user.role === 'developer' ? '<p class="profile-note">开发者账号不能被删除好友。</p>' : ''}
      `, {
        onReady(card) {
          card.querySelector('#home-edit')?.addEventListener('click', () => {
            closeModal();
            openProfile();
          });
          card.querySelector('#home-message')?.addEventListener('click', () => {
            closeModal();
            openDirect(user);
          });
          card.querySelector('#home-remark')?.addEventListener('click', () => {
            openFriendRemark(user);
          });
          card.querySelector('#home-delete-friend')?.addEventListener('click', () => {
            confirmAction(
              '删除好友',
              `删除后你和 ${user.nickname} 将不再是好友，好友可见的朋友圈也会互相隐藏。`,
              '删除好友',
              async () => {
                await api(`/friends/${user.id}`, { method: 'DELETE' });
                const active = getConversation();
                if (active && active.type === 'direct' && active.peer && active.peer.id === user.id) {
                  closeChat();
                }
                await refreshData({ silent: true });
                toast('已删除好友', 'success');
              }
            );
          });
        }
      });
    } catch (error) {
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    }
  }

  function openFriendRemark(user) {
    openModal(`
      ${modalHead('设置好友备注', `给 ${user.nickname} 设置一个只有你能看到的备注`)}
      <label class="field">
        <span>备注名（留空则恢复昵称）</span>
        <span class="field-box">${icon('users')}<input id="friend-remark-input" maxlength="24" value="${esc(user.remark || '')}" placeholder="例如：大学同学"></span>
      </label>
      <p class="auth-error" id="friend-remark-error" role="alert"></p>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>取消</button>
        <button type="button" class="primary-btn" id="friend-remark-save">保存备注</button>
      </div>
    `, {
      onReady(card) {
        card.querySelector('#friend-remark-save').addEventListener('click', async () => {
          const remark = card.querySelector('#friend-remark-input').value.trim();
          const errorBox = card.querySelector('#friend-remark-error');
          const button = card.querySelector('#friend-remark-save');
          button.disabled = true;
          button.textContent = '保存中…';
          try {
            await api(`/friends/${user.id}/remark`, {
              method: 'PATCH', body: { remark }
            });
            closeModal();
            toast(remark ? '备注已保存' : '已恢复好友昵称', 'success');
            await refreshData({ silent: true });
            openUserHome(user.id);
          } catch (error) {
            button.disabled = false;
            button.textContent = '保存备注';
            errorBox.textContent = error.message;
          }
        });
      }
    });
  }

  function openProfile() {
    const me = state.me;
    if (!me) return;
    let selectedColor = safeColor(me.avatarColor);
    const swatches = AVATAR_COLORS.map((color) => `
      <button type="button" class="color-swatch${color === selectedColor ? ' is-active' : ''}"
        style="--swatch:${color};background:${color}" data-color="${color}"
        aria-label="选择头像颜色 ${color}"></button>
    `).join('');

    openModal(`
      ${modalHead('个人资料', '你的 L 号是好友找到你的唯一方式')}
      <div class="profile-hero">
        <span class="avatar" id="profile-avatar" style="--avatar:${selectedColor}">${esc(initialOf(me.nickname))}</span>
        <h3>${esc(me.nickname)}</h3>
        <p>加入于 ${esc(joinDate(me.createdAt))}</p>
      </div>
      <div class="id-panel">
        <div>
          <div class="id-panel-label">MY LCHAT ID</div>
          <div class="id-panel-value">${esc(me.qqId)}</div>
        </div>
        <button type="button" class="copy-btn" data-copy="${esc(me.qqId)}">${icon('copy')}复制</button>
      </div>
      ${me.role && me.role !== 'user' ? `<div class="role-line"><span class="role-badge">${me.role === 'developer' ? '开发者' : '平台管理员'}</span><span>拥有平台管理权限</span></div>` : ''}
      <div class="recovery-salt-panel">
        <div>
          <span class="id-panel-label">18 位恢复盐（随时可查看）</span>
          <code>${esc(formatRecoverySalt(me.recoverySalt || ensureRecoverySalt()))}</code>
        </div>
        <button type="button" class="copy-btn" data-copy="${esc(me.recoverySalt || ensureRecoverySalt())}">${icon('copy')}复制</button>
      </div>
      <div class="profile-section">
        <label for="profile-nickname">昵称</label>
        <input id="profile-nickname" class="profile-input" maxlength="20" value="${esc(me.nickname)}">
      </div>
      <div class="profile-section">
        <label for="profile-bio">个性签名</label>
        <input id="profile-bio" class="profile-input" maxlength="80" value="${esc(me.bio || '')}" placeholder="一句话介绍自己">
      </div>
      <div class="profile-section">
        <label>头像颜色</label>
        <div class="color-row">${swatches}</div>
      </div>
      <div class="profile-section">
        <label>账号安全</label>
        <button type="button" class="ghost-btn full-btn" id="profile-change-password">修改登录密码</button>
      </div>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" id="profile-logout">退出登录</button>
        <button type="button" class="primary-btn" id="profile-save">保存资料</button>
      </div>
      <p class="profile-note">修改昵称不会改变 L 号。18 位恢复盐保存在账号里，可随时查看；开发者也能从这串盐中解读出 8 位找回码。</p>
    `, {
      onReady(card) {
        const avatar = $('#profile-avatar', card);
        const nicknameInput = $('#profile-nickname', card);
        $$('.color-swatch', card).forEach((swatch) => {
          swatch.addEventListener('click', () => {
            selectedColor = swatch.dataset.color;
            avatar.style.setProperty('--avatar', selectedColor);
            $$('.color-swatch', card).forEach((item) => {
              item.classList.toggle('is-active', item === swatch);
            });
          });
        });
        nicknameInput.addEventListener('input', () => {
          avatar.textContent = initialOf(nicknameInput.value);
        });
        $('#profile-save', card).addEventListener('click', async () => {
          const nickname = nicknameInput.value.trim();
          const bio = $('#profile-bio', card).value.trim();
          if (!nickname) {
            toast('昵称不能为空', 'error');
            nicknameInput.focus();
            return;
          }
          const button = $('#profile-save', card);
          button.disabled = true;
          button.textContent = '保存中…';
          try {
            const data = await api('/me', {
              method: 'PATCH',
              body: { nickname, bio, avatarColor: selectedColor }
            });
            state.me = data.user;
            if (state.meHome) {
              state.meHome.user = { ...state.meHome.user, ...data.user };
            }
            renderAll();
            if (state.view === 'me') {
              await loadMePage();
            }
            closeModal();
            toast('资料已更新', 'success');
            refreshData({ silent: true });
          } catch (error) {
            button.disabled = false;
            button.textContent = '保存资料';
            if (!handleUnauthorized(error)) toast(error.message, 'error');
          }
        });
        $('#profile-logout', card).addEventListener('click', confirmLogout);
        $('#profile-change-password', card).addEventListener('click', () => {
          dom.modalCard.dataset.forced = '';
          closeModal();
          openChangePassword();
        });
      }
    });
  }

  function confirmLogout() {
    openModal(`
      ${modalHead('退出登录', '下次需要重新输入 L 号和密码')}
      <p class="confirm-text">确定要退出当前账号吗？聊天记录会保留在云端，下次登录还能看到。</p>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>取消</button>
        <button type="button" class="primary-btn danger-btn" id="confirm-logout-btn">退出登录</button>
      </div>
    `, {
      onReady(card) {
        $('#confirm-logout-btn', card).addEventListener('click', async () => {
          const button = $('#confirm-logout-btn', card);
          button.disabled = true;
          button.textContent = '正在退出…';
          await unregisterPushDevice();
          try { await api('/logout', { method: 'POST' }); } catch { /* 本地仍然退出 */ }
          closeModal();
          resetToAuth();
          showAuth();
          toast('已退出登录', 'success');
        });
      }
    });
  }

  function openCreateGroup() {
    if (!state.friends.length) {
      openModal(`
        ${modalHead('创建群聊', '先添加好友，再拉他们进群')}
        <div class="request-empty">
          ${icon('users')}
          <strong>还没有好友</strong>
          <span>去「联系人」搜索 L 号添加好友后，就可以创建群聊了。</span>
        </div>
        <div class="modal-actions">
          <button type="button" class="primary-btn" id="go-add-friends">去添加好友</button>
        </div>
      `, {
        onReady(card) {
          $('#go-add-friends', card).addEventListener('click', () => {
            closeModal();
            switchView('contacts');
            setContactTab('friends');
          });
        }
      });
      return;
    }

    const members = state.friends.filter((friend) => !friend.banned).map((friend) => `
      <label class="group-member" data-id="${friend.id}">
        <input type="checkbox" value="${friend.id}">
        ${avatarHtml(friend.nickname, friend.avatarColor, '', friend.banned, friend.avatarUrl)}
        <span class="group-member-info">
          <strong class="${friend.banned ? 'is-banned-name' : ''}">${esc(friend.nickname)}</strong>
          <small>${friend.banned ? '已封禁 · ' : ''}L ${esc(friend.qqId)}</small>
        </span>
        <span class="check">${icon('check')}</span>
      </label>
    `).join('');

    openModal(`
      ${modalHead('创建群聊', '选择一个好听的名字，邀请好友进来')}
      <form id="group-form" novalidate>
        <div class="profile-section">
          <label for="group-name">群名称</label>
          <input id="group-name" class="group-name-input" maxlength="30" placeholder="例如：周末开黑小队" autofocus>
        </div>
        <div class="profile-section">
          <label>选择好友 <span id="group-selected-count">已选 0 人</span></label>
          <div class="group-members" id="group-members">${members}</div>
        </div>
        <div class="modal-actions">
          <button type="button" class="ghost-btn" data-close-modal>取消</button>
          <button type="submit" class="primary-btn" id="group-submit" disabled>创建群聊</button>
        </div>
      </form>
    `, {
      onReady(card) {
        const selected = new Set();
        const countLabel = $('#group-selected-count', card);
        const submit = $('#group-submit', card);
        const nameInput = $('#group-name', card);
        const update = () => {
          countLabel.textContent = `已选 ${selected.size} 人`;
          submit.disabled = selected.size === 0;
          submit.textContent = selected.size ? `创建群聊（${selected.size}）` : '创建群聊';
        };
        $$('.group-member', card).forEach((label) => {
          const checkbox = $('input', label);
          checkbox.addEventListener('change', () => {
            if (checkbox.checked) selected.add(Number(checkbox.value));
            else selected.delete(Number(checkbox.value));
            label.classList.toggle('is-selected', checkbox.checked);
            update();
          });
        });
        $('#group-form', card).addEventListener('submit', async (event) => {
          event.preventDefault();
          const name = nameInput.value.trim();
          if (!name) {
            toast('给群聊起个名字吧', 'error');
            nameInput.focus();
            return;
          }
          if (!selected.size) {
            toast('至少选择一位好友', 'error');
            return;
          }
          submit.disabled = true;
          submit.textContent = '创建中…';
          try {
            const data = await api('/conversations/group', {
              method: 'POST',
              body: { name, memberIds: [...selected] }
            });
            closeModal();
            await refreshData({ silent: true });
            toast('群聊创建成功', 'success');
            openConversation(data.conversationId);
          } catch (error) {
            submit.disabled = false;
            update();
            if (!handleUnauthorized(error)) toast(error.message, 'error');
          }
        });
      }
    });
  }

  function confirmAction(title, text, confirmText, action) {
    openModal(`
      ${modalHead(title, '')}
      <p class="confirm-text">${esc(text)}</p>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>取消</button>
        <button type="button" class="primary-btn danger-btn" id="confirm-action-btn">${esc(confirmText)}</button>
      </div>
    `, {
      onReady(card) {
        card.querySelector('#confirm-action-btn').addEventListener('click', async () => {
          const button = card.querySelector('#confirm-action-btn');
          button.disabled = true;
          button.textContent = '处理中…';
          try {
            await action();
            if (card.querySelector('#confirm-action-btn')) closeModal();
          } catch (error) {
            button.disabled = false;
            button.textContent = confirmText;
            if (!handleUnauthorized(error)) toast(error.message, 'error');
          }
        });
      }
    });
  }

  async function refreshGroupInfo(conversationId) {
    try {
      const data = await api(`/conversations/${conversationId}`);
      openGroupInfo(data.conversation);
    } catch (error) {
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    }
  }

  function openGroupInfo(conversation) {
    const meId = state.me.id;
    const myRole = (conversation.members || []).find((member) => member.id === meId)?.role || 'member';
    const adminCount = (conversation.members || []).filter((member) => member.role === 'admin').length;
    const isOwner = myRole === 'owner';
    const isAdmin = myRole === 'admin';
    const dissolved = conversation.status === 'dissolved';

    const memberRows = (conversation.members || []).map((member) => {
      const actions = [];
      if (!dissolved && isOwner && member.id !== meId) {
        if (member.role === 'member' && adminCount < 3) {
          actions.push(`<button type="button" class="mini-btn chat" data-group-action="set-admin" data-user-id="${member.id}">设管理员</button>`);
        }
        if (member.role === 'admin') {
          actions.push(`<button type="button" class="mini-btn reject" data-group-action="remove-admin" data-user-id="${member.id}">取消管理员</button>`);
        }
        actions.push(`<button type="button" class="mini-btn reject" data-group-action="kick" data-user-id="${member.id}">移出群聊</button>`);
      } else if (!dissolved && isAdmin && member.id !== meId && member.role === 'member') {
        actions.push(`<button type="button" class="mini-btn reject" data-group-action="kick" data-user-id="${member.id}">移出群聊</button>`);
      }
      return `
        <div class="member-row">
          ${avatarHtml(member.nickname, member.avatarColor, '', member.banned, member.avatarUrl)}
          <span class="member-row-info">
            <strong class="${member.banned ? 'is-banned-name' : ''}">${esc(member.nickname)}</strong>
            <small>${member.banned ? '已封禁 · ' : ''}L ${esc(member.qqId)}</small>
          </span>
          ${member.role === 'owner' ? '<span class="owner-tag">群主</span>' : member.role === 'admin' ? '<span class="admin-tag">管理员</span>' : ''}
          <span class="member-actions">${actions.join('')}</span>
        </div>
      `;
    }).join('');

    openModal(`
      ${modalHead('群聊信息', `群主与管理员共同管理 · 管理员 ${adminCount}/3`)}
      <div class="profile-hero">
        ${avatarHtml(conversation.name || conversation.title, conversation.avatarColor || '#5b8ff9', '', false, conversation.avatarUrl)}
        <h3>${esc(conversation.name || conversation.title)}</h3>
        <p>${conversation.memberCount} 位成员</p>
      </div>
      ${dissolved ? '<p class="group-dissolved-note">该群聊已由群主解散，无法继续发送消息、邀请成员或修改设置。历史记录仍会保留。</p>' : ''}
      <div class="group-number-panel">
        <div>
          <span class="id-panel-label">群号（10 位数字）</span>
          <code>${esc(conversation.groupNo || '获取中')}</code>
        </div>
        <button type="button" class="copy-btn" data-copy="${esc(conversation.groupNo || '')}">${icon('copy')}复制</button>
      </div>
      <div class="group-search-setting">
        <div>
          <strong>允许通过群号搜索</strong>
          <small>${conversation.searchable ? '其他人可以搜索群号并加入' : '其他人无法搜索到这个群'}</small>
        </div>
        <label class="switch">
          <input type="checkbox" id="group-searchable" ${conversation.searchable ? 'checked' : ''} ${isOwner && !dissolved ? '' : 'disabled'}>
          <span></span>
        </label>
      </div>
      <div class="profile-section">
        <label>群成员</label>
        <div class="member-list">${memberRows}</div>
      </div>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>关闭</button>
        ${dissolved ? '' : '<button type="button" class="ghost-btn" id="group-invite">邀请好友</button>'}
        ${dissolved
          ? '<button type="button" class="ghost-btn" id="group-leave">从我的列表移除</button>'
          : '<button type="button" class="ghost-btn" id="group-leave">退出群聊</button>'}
        ${isOwner && !dissolved
          ? '<button type="button" class="primary-btn danger-btn" id="group-dissolve">解散群聊</button>'
          : ''}
      </div>
    `);

    const card = dom.modalCard;
    card.querySelectorAll('[data-group-action]').forEach((button) => {
      button.addEventListener('click', () => {
        const action = button.dataset.groupAction;
        const userId = Number(button.dataset.userId);
        const member = conversation.members.find((item) => item.id === userId);
        if (!member) return;
        const run = async () => {
          if (action === 'set-admin') {
            await api(`/conversations/${conversation.id}/admins`, {
              method: 'POST', body: { userId }
            });
            toast('已设为群管理员', 'success');
          } else if (action === 'remove-admin') {
            await api(`/conversations/${conversation.id}/admins/${userId}`, { method: 'DELETE' });
            toast('已取消管理员', 'success');
          } else {
            await api(`/conversations/${conversation.id}/kick`, {
              method: 'POST', body: { userId }
            });
            toast(`已将 ${member.nickname} 移出群聊`, 'success');
          }
          await refreshGroupInfo(conversation.id);
          refreshData({ silent: true });
        };
        if (action === 'kick') {
          confirmAction(
            '移出群成员',
            `确定把「${member.nickname}」移出群聊吗？对方将无法再查看这个群的消息。`,
            '移出群聊',
            run
          );
        } else {
          run().catch((error) => {
            if (!handleUnauthorized(error)) toast(error.message, 'error');
          });
        }
      });
    });

    const leaveButton = card.querySelector('#group-leave');
    if (leaveButton) {
      leaveButton.addEventListener('click', () => {
        const leaveText = dissolved
          ? '移除后，这个群聊会从你的聊天列表中消失，历史记录入口也会一并关闭。其他成员不受影响。'
          : isOwner
            ? '退出后将不再收到这个群的消息。你是群主，群主会自动转让给最早的管理员或成员；如果群里只有你，群聊会自动解散。'
            : '退出后将不再收到这个群的消息，也无法再查看这个群的聊天记录。其他成员不受影响。';
        confirmAction(
          dissolved ? '从列表移除群聊' : '退出群聊',
          leaveText,
          dissolved ? '从列表移除' : '退出群聊',
          async () => {
            await api(`/conversations/${conversation.id}/leave`, { method: 'POST' });
            closeModal();
            closeChat();
            await refreshData({ silent: true });
            toast(dissolved ? '已从列表移除' : '已退出群聊', 'success');
          }
        );
      });
    }

    const dissolveButton = card.querySelector('#group-dissolve');
    if (dissolveButton) {
      dissolveButton.addEventListener('click', () => openDissolveGroup(conversation));
    }

    const inviteButton = card.querySelector('#group-invite');
    if (inviteButton) {
      inviteButton.addEventListener('click', () => openInviteFriends(conversation));
    }

    const searchableToggle = card.querySelector('#group-searchable');
    if (searchableToggle && isOwner) {
      searchableToggle.addEventListener('change', async () => {
        const searchable = searchableToggle.checked;
        searchableToggle.disabled = true;
        try {
          await api(`/conversations/${conversation.id}/settings`, {
            method: 'PATCH', body: { searchable }
          });
          toast(searchable ? '已开启群号搜索' : '已关闭群号搜索', 'success');
          await refreshData({ silent: true });
          refreshGroupInfo(conversation.id);
        } catch (error) {
          searchableToggle.checked = !searchable;
          searchableToggle.disabled = false;
          if (!handleUnauthorized(error)) toast(error.message, 'error');
        }
      });
    }
  }

  function openInviteFriends(conversation) {
    const memberIds = new Set((conversation.members || []).map((member) => member.id));
    const candidates = state.friends.filter((friend) => !memberIds.has(friend.id) && !friend.banned);
    if (!candidates.length) {
      openModal(`
        ${modalHead('邀请好友', '你的好友都已经在群里了')}
        <div class="request-empty">
          ${icon('users')}
          <strong>没有可邀请的好友</strong>
          <span>可以先把群号发给朋友，让他们搜索群号加入。</span>
        </div>
        <div class="modal-actions">
          <button type="button" class="primary-btn" data-close-modal>知道了</button>
        </div>
      `);
      return;
    }

    const rows = candidates.map((friend) => `
      <label class="group-member" data-id="${friend.id}">
        <input type="checkbox" value="${friend.id}">
        ${avatarHtml(friend.nickname, friend.avatarColor, '', friend.banned, friend.avatarUrl)}
        <span class="group-member-info">
          <strong class="${friend.banned ? 'is-banned-name' : ''}">${esc(friend.nickname)}</strong>
          <small>${friend.banned ? '已封禁 · ' : ''}L ${esc(friend.qqId)}</small>
        </span>
        <span class="check">${icon('check')}</span>
      </label>
    `).join('');

    openModal(`
      ${modalHead('邀请好友进群', `群号 ${conversation.groupNo || ''} · 当前 ${conversation.memberCount} 人`)}
      <form id="invite-group-form">
        <div class="profile-section">
          <label>选择好友 <span id="invite-count">已选 0 人</span></label>
          <div class="group-members">${rows}</div>
        </div>
        <p class="profile-note">也可以把群号发给朋友，让对方在「联系人 → 群聊」里搜索并加入。</p>
        <div class="modal-actions">
          <button type="button" class="ghost-btn" data-close-modal>取消</button>
          <button type="submit" class="primary-btn" id="invite-submit" disabled>邀请进群</button>
        </div>
      </form>
    `, {
      onReady(card) {
        const selected = new Set();
        const countLabel = card.querySelector('#invite-count');
        const submit = card.querySelector('#invite-submit');
        card.querySelectorAll('.group-member').forEach((label) => {
          const checkbox = label.querySelector('input');
          checkbox.addEventListener('change', () => {
            if (checkbox.checked) selected.add(Number(checkbox.value));
            else selected.delete(Number(checkbox.value));
            label.classList.toggle('is-selected', checkbox.checked);
            countLabel.textContent = `已选 ${selected.size} 人`;
            submit.disabled = selected.size === 0;
          });
        });
        card.querySelector('#invite-group-form').addEventListener('submit', async (event) => {
          event.preventDefault();
          if (!selected.size) return;
          submit.disabled = true;
          submit.textContent = '邀请中…';
          try {
            await api(`/conversations/${conversation.id}/invite`, {
              method: 'POST', body: { userIds: [...selected] }
            });
            closeModal();
            toast('好友已加入群聊', 'success');
            await refreshData({ silent: true });
            refreshGroupInfo(conversation.id);
          } catch (error) {
            submit.disabled = false;
            submit.textContent = '邀请进群';
            if (!handleUnauthorized(error)) toast(error.message, 'error');
          }
        });
      }
    });
  }

  async function openChatInfo() {
    const conversation = getConversation();
    if (!conversation) return;
    if (conversation.type === 'direct') {
      const peer = conversation.peer;
      openModal(`
        ${modalHead('聊天信息', '私聊')}
        <div class="profile-hero">
          ${avatarHtml(conversation.title, conversation.avatarColor, '', peer && peer.banned, conversation.avatarUrl)}
          <h3 class="${peer && peer.banned ? 'is-banned-name' : ''}">${esc(conversation.title)}</h3>
          <p>${peer ? `L ${esc(peer.qqId)}${peer.banned ? ' · 已封禁' : ''}` : '私聊'}</p>
        </div>
        <div class="info-block">
          <span class="label">L 号</span>
          <span class="value">${peer ? esc(peer.qqId) : '—'}</span>
        </div>
        <div class="info-block">
          <span class="label">关于这段聊天</span>
          <span class="value">消息会保存在云端，你和对方都可以随时回来继续聊。</span>
        </div>
        <div class="modal-actions">
          <button type="button" class="primary-btn" data-close-modal>知道了</button>
        </div>
      `);
      return;
    }
    try {
      const data = await api(`/conversations/${conversation.id}`);
      openGroupInfo(data.conversation);
    } catch (error) {
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    }
  }

  async function openSparkDetail(conversation) {
    if (!conversation || conversation.type !== 'direct') return;
    try {
      const data = await api(`/sparks/${conversation.id}`);
      renderSparkDetail(conversation, data.spark);
    } catch (error) {
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    }
  }

  function sparkDetailHint(spark) {
    if (!spark.bothFriends) return '你们已不是好友，L火花已停止计算。';
    if (spark.status === 'off') {
      return spark.enabledByMe
        ? '你已经开启，等待对方也开启后才会开始记录。'
        : '双方都开启聊天火花后，才会开始记录双向互动。';
    }
    if (spark.status === 'pending') {
      const left = Math.max(0, 3 - (Number(spark.initialProgress) || 0));
      return left > 0 ? `再连续完成 ${left} 天双向互动即可点亮。` : '即将点亮。';
    }
    if (spark.status === 'active') return '今天双方都完成有效私聊，火花正常点亮。';
    if (spark.status === 'buffer') return '今天还没有完成双向互动，24:00 前恢复即可，不会清零。';
    if (spark.status === 'rekindle_wait') {
      const hours = Math.ceil((Number(spark.windowRemainingSeconds) || 0) / 3600);
      return `重燃窗口剩余约 ${hours} 小时；窗口内完成一天双向互动即可启动重燃。`;
    }
    if (spark.status === 'rekindling') {
      return `还需连续完成 ${Math.max(0, 3 - (Number(spark.rekindleProgress) || 0))} 天双向互动。`;
    }
    if (spark.status === 'extinguished') return '火花已熄灭；重新连续完成 3 天双向互动即可再次点亮。';
    return '';
  }

  function formatSparkTime(ms) {
    if (!ms) return '—';
    const date = new Date(ms);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }

  function renderSparkDetail(conversation, spark) {
    const level = spark.levelName || '尚未点亮';
    const streak = Number(spark.currentStreakDays) || 0;
    const windowText = spark.rekindleWindowDays
      ? `${spark.rekindleWindowDays} 天（截止 ${spark.rekindleDeadlineDate || '—'}）`
      : '无';
    const progressText = spark.status === 'rekindling'
      ? `${spark.rekindleProgress || 0}/3`
      : (spark.status === 'rekindle_wait' ? '等待启动' : '—');
    openModal(`
      ${modalHead('L火花', '双向奔赴的感情见证')}
      <div class="spark-detail-hero is-${spark.status}">
        <span class="spark-flame-lg" aria-hidden="true">🔥</span>
        <div>
          <strong>${esc(spark.statusLabel)}</strong>
          <p>${esc(sparkDetailHint(spark))}</p>
        </div>
      </div>
      <div class="spark-stat-grid">
        <div><span>连续互动</span><strong>${streak} 天</strong></div>
        <div><span>历史最高</span><strong>${spark.maxStreakDays || 0} 天</strong></div>
        <div><span>当前等级</span><strong>${esc(level)}</strong></div>
        <div><span>初次点亮</span><strong>${spark.firstLitAt ? esc(formatSparkTime(spark.firstLitAt).slice(0, 10)) : '—'}</strong></div>
      </div>
      <div class="spark-info-list">
        <div><span>最近有效双向互动</span><strong>${esc(spark.lastMutualActiveDate || '—')}</strong></div>
        <div><span>重燃窗口期</span><strong>${esc(windowText)}</strong></div>
        <div><span>重燃进度</span><strong>${esc(progressText)}</strong></div>
        <div><span>我的开关</span><strong>${spark.enabledByMe ? '已开启' : '未开启'}</strong></div>
        <div><span>对方开关</span><strong>${spark.enabledByPeer ? '已开启' : '未开启'}</strong></div>
      </div>
      ${spark.bothFriends ? '' : '<p class="spark-warning">你们已不是好友，无法继续累计 L火花。</p>'}
      <div class="spark-switch-row">
        <div>
          <strong>聊天火花</strong>
          <p>只记录你和对方之间的双向私聊，不影响其他好友。</p>
        </div>
        <button type="button" id="spark-toggle" class="spark-switch ${spark.enabledByMe ? 'is-on' : ''}"
          role="switch" aria-checked="${spark.enabledByMe ? 'true' : 'false'}"
          ${spark.bothFriends ? '' : 'disabled'}>
          <span></span>
        </button>
      </div>
      <p class="spark-footnote">L火花按服务器时间（北京时间）自然日计算；当天双方各发一条有效私聊才算完成。</p>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>关闭</button>
      </div>
    `, {
      onReady(card) {
        const toggle = card.querySelector('#spark-toggle');
        if (!toggle) return;
        toggle.addEventListener('click', async () => {
          toggle.disabled = true;
          try {
            const data = await api(`/sparks/${conversation.id}/toggle`, {
              method: 'POST',
              body: { enabled: !spark.enabledByMe }
            });
            applySparkUpdate(conversation.id, data.spark);
            closeModal();
            renderSparkDetail(conversation, data.spark);
            toast(data.spark.enabledByMe ? '已开启聊天火花' : '已关闭聊天火花', 'success');
          } catch (error) {
            toggle.disabled = false;
            if (!handleUnauthorized(error)) toast(error.message, 'error');
          }
        });
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* 朋友圈                                                              */
  /* ------------------------------------------------------------------ */

  async function loadMoments({ reset = false } = {}) {
    if (!state.me) return;
    if (state.momentsLoading && !reset) return;
    const requestId = ++state.momentsRequest;
    if (reset) {
      state.moments = [];
      state.momentsBefore = null;
      state.momentsHasMore = true;
    }
    state.momentsLoading = true;
    dom.momentsMore.disabled = true;
    try {
      const params = new URLSearchParams({ limit: '20' });
      if (!reset && state.momentsBefore) params.set('before', String(state.momentsBefore));
      const data = await api(`/moments?${params.toString()}`);
      if (requestId !== state.momentsRequest) return;
      const list = Array.isArray(data.moments) ? data.moments : [];
      if (reset) {
        state.moments = list;
      } else {
        const known = new Set(state.moments.map((item) => item.id));
        state.moments.push(...list.filter((item) => !known.has(item.id)));
      }
      state.momentsBefore = data.nextBefore;
      state.momentsHasMore = Boolean(data.hasMore);
      renderMoments();
    } catch (error) {
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    } finally {
      if (requestId === state.momentsRequest) {
        state.momentsLoading = false;
        dom.momentsMore.disabled = false;
      }
    }
  }

  function renderMoments() {
    const fragment = document.createDocumentFragment();
    const staff = isStaffUser();
    for (const moment of state.moments) {
      const card = document.createElement('article');
      card.className = `moment-card${moment.banned ? ' is-banned' : ''}`;
      card.dataset.momentId = String(moment.id);
      const roleTag = moment.visibility === 'self'
        ? '<span class="scope-tag scope-self">仅自己</span>'
        : moment.visibility === 'friends'
          ? '<span class="scope-tag scope-friends">好友可见</span>'
          : '<span class="scope-tag scope-public">全平台</span>';
      const bannedTag = moment.banned
        ? '<span class="scope-tag scope-banned">已封禁</span>'
        : '';

      const likeButton = moment.canInteract
        ? `<button type="button" class="moment-action${moment.liked ? ' is-liked' : ''}" data-moment-like>
             <span class="heart">${moment.liked ? '♥' : '♡'}</span>
             <span class="like-count">${moment.likeCount || 0}</span>
           </button>`
        : '';
      const commentButton = moment.canInteract
        ? `<button type="button" class="moment-action" data-moment-comments>
             ${icon('chat')} <span class="comment-count">${moment.commentCount || 0}</span>
           </button>`
        : '';
      const deleteButton = moment.canDelete
        ? '<button type="button" class="moment-action danger" data-moment-delete>删除</button>'
        : '';
      const contentBanButton = moment.canBan
        ? '<button type="button" class="moment-action danger" data-moment-ban-content>封禁帖子</button>'
        : '';
      const unbanButton = moment.canUnban
        ? '<button type="button" class="moment-action" data-moment-unban>解封帖子</button>'
        : '';
      const accountBanButton = staff && moment.author.id !== state.me.id
        ? '<button type="button" class="moment-action danger" data-moment-ban-user>申请封号</button>'
        : '';
      const scopeSelect = moment.canChangeVisibility
        ? `<select class="scope-select" data-moment-scope>
             <option value="public"${moment.visibility === 'public' ? ' selected' : ''}>全平台</option>
             <option value="friends"${moment.visibility === 'friends' ? ' selected' : ''}>好友</option>
             <option value="self"${moment.visibility === 'self' ? ' selected' : ''}>仅自己</option>
           </select>`
        : '';

      card.innerHTML = `
        <header class="moment-head">
          ${avatarHtml(moment.author.nickname, moment.author.avatarColor, '', moment.author.banned)}
          <div class="moment-author">
            <strong class="${moment.author.banned ? 'is-banned-name' : ''}">${esc(moment.author.nickname)}</strong>
            <span>${esc(relativeTime(moment.createdAt))} · ${roleTag}${bannedTag}${staff && moment.author.id !== state.me.id ? ' · <em>平台可见</em>' : ''}</span>
          </div>
          ${scopeSelect}
        </header>
        ${moment.banned ? `<div class="banned-note">该帖子已被管理员封禁${moment.bannedReason ? `：${esc(moment.bannedReason)}` : ''}</div>` : ''}
        <div class="moment-body"></div>
        <footer class="moment-actions">
          ${likeButton}${commentButton}${contentBanButton}${unbanButton}${accountBanButton}${deleteButton}
        </footer>
        <div class="moment-comments" hidden></div>
      `;
      card.querySelector('.moment-body').textContent = moment.body;
      card.querySelector('[data-moment-like]')?.addEventListener('click', () => toggleMomentLike(moment, card));
      card.querySelector('[data-moment-comments]')?.addEventListener('click', () => toggleMomentComments(moment, card));
      card.querySelector('[data-moment-delete]')?.addEventListener('click', () => deleteMoment(moment));
      card.querySelector('[data-moment-ban-content]')?.addEventListener('click', () => openBanMomentContent(moment));
      card.querySelector('[data-moment-unban]')?.addEventListener('click', () => unbanMomentContent(moment));
      card.querySelector('[data-moment-ban-user]')?.addEventListener('click', () => openBanRequestFor(moment.author));
      card.querySelector('[data-moment-scope]')?.addEventListener('change', (event) => {
        changeMomentScope(moment, event.target.value);
      });
      fragment.append(card);
    }
    dom.momentsFeed.replaceChildren(fragment);
    dom.momentsEmpty.hidden = state.moments.length > 0;
    dom.momentsMore.hidden = !state.momentsHasMore;
  }

  async function publishMoment() {
    if (!state.me) return;
    const body = dom.momentInput.value.trim();
    if (!body) {
      toast('先写一点内容吧', 'error');
      dom.momentInput.focus();
      return;
    }
    dom.btnPublishMoment.disabled = true;
    dom.btnPublishMoment.textContent = '发布中…';
    try {
      const data = await api('/moments', {
        method: 'POST',
        body: { body, visibility: dom.momentVisibility.value }
      });
      state.moments.unshift(data.moment);
      dom.momentInput.value = '';
      updateMomentCount();
      renderMoments();
      toast('已发布到朋友圈', 'success');
    } catch (error) {
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    } finally {
      dom.btnPublishMoment.disabled = false;
      dom.btnPublishMoment.textContent = '发布';
    }
  }

  function updateMomentCount() {
    dom.momentCount.textContent = `${dom.momentInput.value.length} / 1000`;
  }

  async function toggleMomentLike(moment, card) {
    if (!moment.canInteract) return;
    try {
      const data = await api(`/moments/${moment.id}/like`, { method: 'POST' });
      moment.liked = data.liked;
      moment.likeCount = data.likeCount;
      const button = card.querySelector('[data-moment-like]');
      if (button) {
        button.classList.toggle('is-liked', moment.liked);
        button.querySelector('.heart').textContent = moment.liked ? '♥' : '♡';
        button.querySelector('.like-count').textContent = String(moment.likeCount || 0);
      }
    } catch (error) {
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    }
  }

  async function toggleMomentComments(moment, card) {
    const panel = card.querySelector('.moment-comments');
    if (!panel) return;
    if (!panel.hidden) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    if (panel.dataset.loaded === '1') return;
    panel.innerHTML = '<div class="comment-loading">正在加载评论…</div>';
    try {
      const data = await api(`/moments/${moment.id}/comments`);
      const comments = data.comments || [];
      state.comments.set(moment.id, comments);
      renderMomentComments(moment, panel, comments);
      panel.dataset.loaded = '1';
    } catch (error) {
      panel.innerHTML = `<div class="comment-loading">${esc(error.message)}</div>`;
    }
  }

  function renderMomentComments(moment, panel, comments) {
    const list = comments.length
      ? comments.map((comment) => `
          <div class="comment-row">
            ${avatarHtml(comment.user.nickname, comment.user.avatarColor, 'avatar-sm', comment.user.banned)}
            <div class="comment-main">
              <strong class="${comment.user.banned ? 'is-banned-name' : ''}">${esc(comment.user.nickname)}</strong>
              <p>${esc(comment.body)}</p>
              <span>${esc(relativeTime(comment.createdAt))}</span>
            </div>
            ${comment.canDelete ? `<button type="button" class="comment-delete" data-comment-delete="${comment.id}">删除</button>` : ''}
          </div>
        `).join('')
      : '<div class="comment-loading">还没有评论，来说两句吧。</div>';
    panel.innerHTML = `
      <div class="comment-list">${list}</div>
      ${moment.canInteract ? `
        <form class="comment-form">
          <input maxlength="500" placeholder="写一条评论…" aria-label="评论内容">
          <button type="submit">发送</button>
        </form>
      ` : '<div class="comment-disabled">这条朋友圈不允许评论</div>'}
    `;
    panel.querySelectorAll('[data-comment-delete]').forEach((button) => {
      button.addEventListener('click', async () => {
        try {
          await api(`/moments/${moment.id}/comments/${button.dataset.commentDelete}`, { method: 'DELETE' });
          const next = comments.filter((item) => String(item.id) !== button.dataset.commentDelete);
          state.comments.set(moment.id, next);
          moment.commentCount = Math.max(0, (moment.commentCount || 1) - 1);
          renderMomentComments(moment, panel, next);
          updateMomentCommentCount(moment);
        } catch (error) {
          if (!handleUnauthorized(error)) toast(error.message, 'error');
        }
      });
    });
    const form = panel.querySelector('.comment-form');
    if (form) {
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const input = form.querySelector('input');
        const body = input.value.trim();
        if (!body) return;
        const button = form.querySelector('button');
        button.disabled = true;
        try {
          const data = await api(`/moments/${moment.id}/comments`, {
            method: 'POST', body: { body }
          });
          comments.push(data.comment);
          state.comments.set(moment.id, comments);
          moment.commentCount = (moment.commentCount || 0) + 1;
          renderMomentComments(moment, panel, comments);
          updateMomentCommentCount(moment);
        } catch (error) {
          button.disabled = false;
          if (!handleUnauthorized(error)) toast(error.message, 'error');
        }
      });
    }
  }

  function updateMomentCommentCount(moment) {
    const card = dom.momentsFeed.querySelector(`[data-moment-id="${moment.id}"]`);
    const count = card?.querySelector('.comment-count');
    if (count) count.textContent = String(moment.commentCount || 0);
  }

  async function changeMomentScope(moment, visibility) {
    try {
      const data = await api(`/moments/${moment.id}`, {
        method: 'PATCH', body: { visibility }
      });
      Object.assign(moment, data.moment);
      renderMoments();
      toast('可见范围已更新', 'success');
    } catch (error) {
      if (!handleUnauthorized(error)) toast(error.message, 'error');
      renderMoments();
    }
  }

  function deleteMoment(moment) {
    confirmAction(
      '删除朋友圈',
      '删除后这条内容和它的点赞、评论都会消失，无法恢复。',
      '删除',
      async () => {
        await api(`/moments/${moment.id}`, { method: 'DELETE' });
        state.moments = state.moments.filter((item) => item.id !== moment.id);
        state.comments.delete(moment.id);
        renderMoments();
        toast('朋友圈已删除', 'success');
      }
    );
  }

  function openBanMomentContent(moment) {
    openModal(`
      ${modalHead('封禁帖子', '封禁后普通用户将看不到这条朋友圈')}
      <label class="field">
        <span>违规说明</span>
        <span class="field-box">${icon('info')}<input id="moment-ban-reason" maxlength="300" placeholder="写清楚帖子违反了什么规则"></span>
      </label>
      <p class="auth-error" id="moment-ban-error" role="alert"></p>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>取消</button>
        <button type="button" class="primary-btn danger-btn" id="moment-ban-submit">确认封禁</button>
      </div>
    `, {
      onReady(card) {
        card.querySelector('#moment-ban-submit').addEventListener('click', async () => {
          const reason = card.querySelector('#moment-ban-reason').value.trim();
          const errorBox = card.querySelector('#moment-ban-error');
          if (reason.length < 5) {
            errorBox.textContent = '请至少填写 5 个字的违规说明';
            return;
          }
          const button = card.querySelector('#moment-ban-submit');
          button.disabled = true;
          button.textContent = '封禁中…';
          try {
            await api(`/moments/${moment.id}/ban`, {
              method: 'POST', body: { reason }
            });
            closeModal();
            toast('帖子已封禁', 'success');
            loadMoments({ reset: true });
          } catch (error) {
            button.disabled = false;
            button.textContent = '确认封禁';
            errorBox.textContent = error.message;
          }
        });
      }
    });
  }

  async function unbanMomentContent(moment) {
    try {
      await api(`/moments/${moment.id}/ban`, { method: 'DELETE' });
      toast('帖子已解封', 'success');
      loadMoments({ reset: true });
    } catch (error) {
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    }
  }

  function openBanRequestFor(user) {
    openModal(`
      ${modalHead('申请封号', `对 ${user.nickname} 提交封号申请，需开发者同意`)}
      <label class="field">
        <span>违规说明</span>
        <span class="field-box">${icon('info')}<input id="ban-reason" maxlength="300" placeholder="写清楚违规内容和原因"></span>
      </label>
      <p class="auth-error" id="ban-error" role="alert"></p>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>取消</button>
        <button type="button" class="primary-btn" id="ban-submit">提交申请</button>
      </div>
    `, {
      onReady(card) {
        card.querySelector('#ban-submit').addEventListener('click', async () => {
          const reason = card.querySelector('#ban-reason').value.trim();
          const errorBox = card.querySelector('#ban-error');
          errorBox.textContent = '';
          if (reason.length < 5) {
            errorBox.textContent = '请至少填写 5 个字的违规说明';
            return;
          }
          const button = card.querySelector('#ban-submit');
          button.disabled = true;
          button.textContent = '提交中…';
          try {
            await api('/admin/ban-requests', {
              method: 'POST', body: { userId: user.id, reason }
            });
            closeModal();
            toast('封号申请已提交，等待开发者审核', 'success');
          } catch (error) {
            button.disabled = false;
            button.textContent = '提交申请';
            errorBox.textContent = error.message;
          }
        });
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* 平台管理                                                            */
  /* ------------------------------------------------------------------ */

  async function loadAdmin() {
    if (!isStaffUser()) return;
    try {
      const data = await api('/admin/summary');
      state.adminSummary = data;
      renderAdmin();
    } catch (error) {
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    }
  }

  function renderAdmin() {
    const data = state.adminSummary;
    if (!data) {
      dom.adminContent.innerHTML = '<div class="admin-loading">正在加载管理面板…</div>';
      return;
    }
    const developer = isDeveloperUser();
    const staff = isStaffUser();
    dom.adminSubtitle.textContent = developer
      ? '开发者控制台 · 管理员任免与封号审核'
      : '管理员控制台 · 提交封号申请并查看处理结果';

    const adminSection = developer ? `
      <section class="admin-card">
        <h2>平台管理员 <span>${data.admins.length} / ${data.maxAdmins}</span></h2>
        <form id="admin-add-form" class="admin-inline-form">
          <input id="admin-add-id" maxlength="20" placeholder="输入要添加的 L 号">
          <button type="submit" class="primary-btn compact">添加管理员</button>
        </form>
        <div class="admin-list">
          ${data.admins.length ? data.admins.map((admin) => `
            <div class="admin-row">
              ${avatarHtml(admin.nickname, admin.avatarColor, '', admin.banned)}
              <div><strong class="${admin.banned ? 'is-banned-name' : ''}">${esc(admin.nickname)}</strong><small>L ${esc(admin.qqId)}${admin.banned ? ' · 已封禁' : ''}</small></div>
              <button type="button" class="mini-btn reject" data-remove-admin="${admin.id}">取消管理员</button>
            </div>
          `).join('') : '<div class="admin-empty">还没有管理员</div>'}
        </div>
      </section>
      <section class="admin-card">
        <h2>直接封禁 <span>按 L 号</span></h2>
        <form id="admin-ban-form" class="admin-ban-form">
          <input id="admin-ban-id" maxlength="20" placeholder="要封禁的 L 号">
          <input id="admin-ban-reason" maxlength="300" placeholder="封禁原因">
          <div class="admin-ban-duration">
            <input id="admin-ban-value" type="number" min="1" max="87600" value="7" aria-label="封禁时长">
            <select id="admin-ban-unit">
              <option value="24">天</option>
              <option value="1">小时</option>
            </select>
            <label class="admin-permanent"><input type="checkbox" id="admin-ban-permanent"> 永久封禁</label>
          </div>
          <button type="submit" class="primary-btn compact">执行封禁</button>
        </form>
      </section>
      <section class="admin-card">
        <h2>当前封禁 <span>${(data.bans || []).length} 人</span></h2>
        <div class="admin-list">
          ${(data.bans || []).length ? data.bans.map((ban) => `
            <div class="admin-row">
              ${avatarHtml(ban.nickname, ban.avatarColor, '', true)}
              <div>
                <strong class="is-banned-name">${esc(ban.nickname)}</strong>
                <small>L ${esc(ban.qqId)} · ${esc(ban.reason)}</small>
                <small>${esc(formatBanPeriod(ban.expiresAt))}</small>
              </div>
              <button type="button" class="mini-btn accept" data-admin-unban="${ban.userId}">解封</button>
            </div>
          `).join('') : '<div class="admin-empty">当前没有封禁用户</div>'}
        </div>
      </section>
    ` : '';

    const decryptLink = developer
      ? '<p class="admin-tool-link"><a href="/decrypt" target="_blank" rel="noopener">打开独立的 8 位找回码解密器 →</a></p>'
      : '';

    const requests = data.requests || [];
    const requestsSection = `
      <section class="admin-card">
        <h2>封号申请 <span>${requests.filter((item) => item.status === 'pending').length} 待处理</span></h2>
        ${requests.length ? requests.map((request) => `
          <div class="ban-row">
            <div class="ban-main">
              <strong class="${request.target.banned ? 'is-banned-name' : ''}">${esc(request.target.nickname)} <small>L ${esc(request.target.qqId)}</small></strong>
              <p>${esc(request.reason)}</p>
              <span>申请人：<em class="${request.requester.banned ? 'is-banned-name' : ''}">${esc(request.requester.nickname)}</em> · ${esc(relativeTime(request.createdAt))} · ${request.status === 'pending' ? '待审核' : request.status === 'approved' ? '已封禁' : '已驳回'}</span>
            </div>
            ${developer && request.status === 'pending' ? `
              <div class="ban-actions">
                <button type="button" class="mini-btn accept" data-ban-review="approve" data-ban-id="${request.id}">同意封号</button>
                <button type="button" class="mini-btn reject" data-ban-review="reject" data-ban-id="${request.id}">驳回</button>
              </div>
            ` : ''}
          </div>
        `).join('') : '<div class="admin-empty">暂无封号申请</div>'}
      </section>
    `;

    const searchSection = staff ? `
      <section class="admin-card">
        <h2>用户查找</h2>
        <form id="admin-user-search" class="admin-inline-form">
          <input id="admin-user-query" maxlength="40" placeholder="输入 L 号或昵称">
          <button type="submit" class="primary-btn compact">查找</button>
        </form>
        <div id="admin-user-results" class="admin-user-results"></div>
      </section>
    ` : '';

    dom.adminContent.innerHTML = `${developer ? adminSection + decryptLink : ''}${requestsSection}${searchSection}`;

    const addForm = dom.adminContent.querySelector('#admin-add-form');
    if (addForm) {
      addForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const input = addForm.querySelector('input');
        const qqId = input.value.trim();
        if (!qqId) return;
        try {
          await api('/admin/admins', { method: 'POST', body: { qqId } });
          toast('已添加平台管理员', 'success');
          input.value = '';
          loadAdmin();
        } catch (error) {
          if (!handleUnauthorized(error)) toast(error.message, 'error');
        }
      });
    }
    const banForm = dom.adminContent.querySelector('#admin-ban-form');
    if (banForm) {
      banForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const qqId = banForm.querySelector('#admin-ban-id').value.trim();
        const reason = banForm.querySelector('#admin-ban-reason').value.trim();
        const permanent = banForm.querySelector('#admin-ban-permanent').checked;
        const value = Number(banForm.querySelector('#admin-ban-value').value);
        const unit = Number(banForm.querySelector('#admin-ban-unit').value);
        if (!qqId) { toast('请输入要封禁的 L 号', 'error'); return; }
        if (reason.length < 3) { toast('请填写封禁原因', 'error'); return; }
        if (!permanent && (!Number.isFinite(value) || value <= 0)) {
          toast('请填写有效的封禁时长', 'error');
          return;
        }
        try {
          await api('/admin/users/ban', {
            method: 'POST',
            body: {
              qqId,
              reason,
              permanent,
              durationHours: permanent ? 0 : value * unit
            }
          });
          toast(permanent ? '已永久封禁该账号' : '已封禁该账号', 'success');
          loadAdmin();
        } catch (error) {
          if (!handleUnauthorized(error)) toast(error.message, 'error');
        }
      });
    }
    dom.adminContent.querySelectorAll('[data-admin-unban]').forEach((button) => {
      button.addEventListener('click', async () => {
        try {
          await api(`/admin/users/${button.dataset.adminUnban}/unban`, { method: 'POST' });
          toast('已解封', 'success');
          loadAdmin();
        } catch (error) {
          if (!handleUnauthorized(error)) toast(error.message, 'error');
        }
      });
    });
    dom.adminContent.querySelectorAll('[data-remove-admin]').forEach((button) => {
      button.addEventListener('click', async () => {
        try {
          await api(`/admin/admins/${button.dataset.removeAdmin}`, { method: 'DELETE' });
          toast('已取消管理员', 'success');
          loadAdmin();
        } catch (error) {
          if (!handleUnauthorized(error)) toast(error.message, 'error');
        }
      });
    });
    dom.adminContent.querySelectorAll('[data-ban-review]').forEach((button) => {
      button.addEventListener('click', async () => {
        try {
          await api(`/admin/ban-requests/${button.dataset.banId}/${button.dataset.banReview}`, { method: 'POST' });
          toast(button.dataset.banReview === 'approve' ? '已同意封号' : '已驳回申请', 'success');
          loadAdmin();
        } catch (error) {
          if (!handleUnauthorized(error)) toast(error.message, 'error');
        }
      });
    });
    const searchForm = dom.adminContent.querySelector('#admin-user-search');
    if (searchForm) {
      searchForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const q = searchForm.querySelector('input').value.trim();
        if (!q) return;
        const box = dom.adminContent.querySelector('#admin-user-results');
        box.innerHTML = '<div class="admin-empty">正在搜索…</div>';
        try {
          const result = await api(`/admin/users/search?q=${encodeURIComponent(q)}`);
          renderAdminUserResults(result.users || [], box);
        } catch (error) {
          box.innerHTML = `<div class="admin-empty">${esc(error.message)}</div>`;
        }
      });
    }
  }

  function renderAdminUserResults(users, box) {
    if (!users.length) {
      box.innerHTML = '<div class="admin-empty">没有找到用户</div>';
      return;
    }
    const developer = isDeveloperUser();
    box.innerHTML = users.map((user) => {
      const canResetProfile = user.id !== state.me.id
        && user.role !== 'developer'
        && (developer || user.role === 'user');
      return `
      <div class="admin-user-row">
        ${avatarHtml(user.nickname, user.avatarColor, '', user.banned)}
        <div><strong class="${user.banned ? 'is-banned-name' : ''}">${esc(user.nickname)}</strong><small>L ${esc(user.qqId)} · ${user.role === 'developer' ? '开发者' : user.role === 'admin' ? '管理员' : user.banned ? '已封禁' : '普通用户'}</small></div>
        <span class="admin-user-actions">
          ${canResetProfile ? `<button type="button" class="mini-btn reject" data-admin-reset-profile="${user.id}">重置资料</button>` : ''}
          ${developer && user.role !== 'developer' ? `<button type="button" class="mini-btn chat" data-admin-recovery="${user.id}">解读找回码</button>` : ''}
          ${developer && user.role !== 'developer' ? `<button type="button" class="mini-btn chat" data-admin-reset="${user.id}">重置密码</button>` : ''}
          ${developer && user.role === 'user' ? `<button type="button" class="mini-btn accept" data-admin-promote="${esc(user.qqId)}">设为管理员</button>` : ''}
          ${!developer && user.role === 'user' && !user.banned ? `<button type="button" class="mini-btn reject" data-admin-ban="${user.id}" data-admin-name="${esc(user.nickname)}">申请封号</button>` : ''}
          ${developer && user.role !== 'developer' && !user.banned ? `<button type="button" class="mini-btn reject" data-admin-ban="${user.id}" data-admin-name="${esc(user.nickname)}">申请封号</button>` : ''}
        </span>
      </div>
    `;
    }).join('');

    box.querySelectorAll('[data-admin-reset-profile]').forEach((button) => {
      const user = users.find((item) => item.id === Number(button.dataset.adminResetProfile));
      if (user) button.addEventListener('click', () => openResetUserProfile(user));
    });
    box.querySelectorAll('[data-admin-recovery]').forEach((button) => {
      const user = users.find((item) => item.id === Number(button.dataset.adminRecovery));
      if (user) button.addEventListener('click', () => openRecoveryCodeFor(user));
    });
    box.querySelectorAll('[data-admin-reset]').forEach((button) => {
      const user = users.find((item) => item.id === Number(button.dataset.adminReset));
      if (user) button.addEventListener('click', () => openResetUserPassword(user));
    });
    box.querySelectorAll('[data-admin-promote]').forEach((button) => {
      button.addEventListener('click', async () => {
        try {
          await api('/admin/admins', { method: 'POST', body: { qqId: button.dataset.adminPromote } });
          toast('已设为管理员', 'success');
          loadAdmin();
        } catch (error) {
          if (!handleUnauthorized(error)) toast(error.message, 'error');
        }
      });
    });
    box.querySelectorAll('[data-admin-ban]').forEach((button) => {
      const user = users.find((item) => item.id === Number(button.dataset.adminBan));
      if (user) button.addEventListener('click', () => openBanRequestFor(user));
    });
  }

  function openResetUserProfile(user) {
    openModal(`
      ${modalHead('重置违规资料', `重置 ${user.nickname} 的昵称和个性签名`)}
      <div class="recovery-note">
        <strong>重置后会发生什么</strong>
        <p>昵称会被改成「abc_xx_L号」格式的随机昵称，个性签名会被清空。用户下次登录或同步时会看到你填写的重置原因。</p>
      </div>
      <label class="field">
        <span>重置原因</span>
        <span class="field-box">${icon('info')}<input id="reset-profile-reason" maxlength="300" placeholder="例如：昵称包含违规内容"></span>
      </label>
      <p class="auth-error" id="reset-profile-error" role="alert"></p>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>取消</button>
        <button type="button" class="primary-btn danger-btn" id="reset-profile-submit">确认重置</button>
      </div>
    `, {
      onReady(card) {
        card.querySelector('#reset-profile-submit').addEventListener('click', async () => {
          const reason = card.querySelector('#reset-profile-reason').value.trim();
          const errorBox = card.querySelector('#reset-profile-error');
          if (reason.length < 3) {
            errorBox.textContent = '请至少填写 3 个字的重置原因';
            return;
          }
          const button = card.querySelector('#reset-profile-submit');
          button.disabled = true;
          button.textContent = '重置中…';
          try {
            const data = await api(`/admin/users/${user.id}/reset-profile`, {
              method: 'POST', body: { reason }
            });
            closeModal();
            toast(`已重置，新昵称：${data.nickname}`, 'success');
            loadAdmin();
          } catch (error) {
            button.disabled = false;
            button.textContent = '确认重置';
            errorBox.textContent = error.message;
          }
        });
      }
    });
  }

  async function openRecoveryCodeFor(user) {
    try {
      const data = await api(`/admin/users/${user.id}/recovery-code`);
      openModal(`
        ${modalHead('解读 8 位找回码', `第 ${data.counter} 次解读 · 每次解读都会生成新码`)}
        <div class="recovery-result">
          <span class="label">用户可查看的 18 位恢复盐</span>
          <code>${esc(data.formattedSalt)}</code>
          <span class="label">本次 8 位找回码（上一次自动失效）</span>
          <code class="recovery-code-big">${esc(data.code)}</code>
          <div class="recovery-result-actions">
            <button type="button" class="copy-btn" id="recovery-code-copy">${icon('copy')}复制找回码</button>
            <button type="button" class="copy-btn" id="recovery-salt-copy">${icon('copy')}复制恢复盐</button>
          </div>
        </div>
        <p class="profile-note">让用户打开「忘记密码」，填写自己的 L 号、这串 18 位恢复盐和本次 8 位找回码。每解读一次，之前发出的找回码就失效；用户成功重置后，本次找回码也会失效。</p>
        <div class="modal-actions">
          <button type="button" class="primary-btn" data-close-modal>知道了</button>
        </div>
      `, {
        onReady(card) {
          card.querySelector('#recovery-code-copy').addEventListener('click', () => copyText(data.code));
          card.querySelector('#recovery-salt-copy').addEventListener('click', () => copyText(data.salt));
        }
      });
    } catch (error) {
      if (!handleUnauthorized(error)) toast(error.message, 'error');
    }
  }

  function openResetUserPassword(user) {
    openModal(`
      ${modalHead('重置用户密码', `为 ${user.nickname} 设置临时密码，对方下次登录后必须修改`)}
      <label class="field">
        <span>临时密码</span>
        <span class="field-box">${icon('lock')}<input id="reset-user-password" maxlength="72" placeholder="输入临时密码或恢复密码"></span>
      </label>
      <p class="auth-error" id="reset-user-error" role="alert"></p>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-close-modal>取消</button>
        <button type="button" class="primary-btn" id="reset-user-submit">设置临时密码</button>
      </div>
    `, {
      onReady(card) {
        card.querySelector('#reset-user-submit').addEventListener('click', async () => {
          const value = card.querySelector('#reset-user-password').value;
          const errorBox = card.querySelector('#reset-user-error');
          errorBox.textContent = '';
          if (value.length < 6) {
            errorBox.textContent = '临时密码至少需要 6 位';
            return;
          }
          const button = card.querySelector('#reset-user-submit');
          button.disabled = true;
          try {
            await api(`/admin/users/${user.id}/reset-password`, {
              method: 'POST', body: { newPassword: value }
            });
            closeModal();
            toast('临时密码已设置，请通知用户登录后修改', 'success');
          } catch (error) {
            button.disabled = false;
            errorBox.textContent = error.message;
          }
        });
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* 表情                                                                */
  /* ------------------------------------------------------------------ */

  function renderEmojiGrid() {
    const fragment = document.createDocumentFragment();
    for (const emoji of EMOJIS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'emoji-item';
      button.textContent = emoji;
      button.addEventListener('click', () => {
        insertAtCursor(dom.messageInput, emoji);
        dom.messageInput.focus({ preventScroll: true });
      });
      fragment.append(button);
    }
    dom.emojiGrid.replaceChildren(fragment);
  }

  function insertAtCursor(input, text) {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    input.value = input.value.slice(0, start) + text + input.value.slice(end);
    const position = start + text.length;
    input.setSelectionRange(position, position);
    autoGrowInput();
  }

  function toggleEmoji(force) {
    const show = force ?? dom.emojiPopover.hidden;
    if (!show) {
      dom.emojiPopover.hidden = true;
      return;
    }
    dom.emojiPopover.hidden = false;
    const rect = dom.btnEmoji.getBoundingClientRect();
    const width = Math.min(318, window.innerWidth - 24);
    const left = Math.max(12, Math.min(rect.left - 8, window.innerWidth - width - 12));
    const bottom = Math.max(12, window.innerHeight - rect.top + 8);
    dom.emojiPopover.style.left = `${left}px`;
    dom.emojiPopover.style.bottom = `${bottom}px`;
    dom.emojiPopover.style.width = `${width}px`;
  }

  /* ------------------------------------------------------------------ */
  /* 事件绑定                                                            */
  /* ------------------------------------------------------------------ */

  function bindEvents() {
    dom.tabLogin.addEventListener('click', () => setAuthTab('login'));
    dom.tabRegister.addEventListener('click', () => setAuthTab('register'));
    $$('[data-switch]').forEach((button) => {
      button.addEventListener('click', () => setAuthTab(button.dataset.switch));
    });
    dom.loginForm.addEventListener('submit', onLogin);
    dom.registerForm.addEventListener('submit', onRegister);
    dom.btnForgotPassword.addEventListener('click', openForgotPassword);

    dom.railNav.addEventListener('click', (event) => {
      const button = event.target.closest('.rail-btn[data-view]');
      if (button) switchView(button.dataset.view);
    });
    dom.btnRailSettings.addEventListener('click', openProfile);
    dom.meContent.addEventListener('click', onMeDevicesClick);
    dom.railAvatar.addEventListener('click', () => openUserHome(state.me.id));
    dom.btnRailLogout.addEventListener('click', confirmLogout);
    dom.btnMeTheme?.addEventListener('click', () => {
      const current = document.documentElement.dataset.theme;
      setThemeMode(current === 'dark' ? 'light' : 'dark');
    });
    window.addEventListener('lchat:themechange', () => {
      if (state.view === 'me') renderMePage();
    });
    dom.btnNewGroup.addEventListener('click', openCreateGroup);
    dom.btnEmptyGroup.addEventListener('click', openCreateGroup);

    dom.conversationFilter.addEventListener('input', () => {
      state.filter = dom.conversationFilter.value;
      renderConversations();
    });

    $$('.segment[data-contact-tab]').forEach((button) => {
      button.addEventListener('click', () => setContactTab(button.dataset.contactTab));
    });
    dom.addFriendForm.addEventListener('submit', (event) => {
      event.preventDefault();
      searchUsers(dom.friendSearch.value);
    });
    dom.friendSearch.addEventListener('input', debounce(() => {
      if (!dom.friendSearch.value.trim()) {
        dom.searchResults.hidden = true;
        dom.searchResults.replaceChildren();
      }
    }, 320));
    dom.groupSearchForm.addEventListener('submit', (event) => {
      event.preventDefault();
      searchGroups(dom.groupSearch.value);
    });
    dom.groupSearch.addEventListener('input', debounce(() => {
      if (!dom.groupSearch.value.trim()) {
        state.groupSearchResults = [];
        state.groupSearchDone = false;
        dom.groupSearchResults.hidden = true;
        dom.groupSearchResults.replaceChildren();
      }
    }, 320));

    document.addEventListener('click', (event) => {
      const goContacts = event.target.closest('[data-go-contacts]');
      if (goContacts) {
        switchView('contacts');
        return;
      }
      const copy = event.target.closest('[data-copy]');
      if (copy) {
        copyText(copy.dataset.copy);
        return;
      }
      if (!dom.emojiPopover.hidden && !event.target.closest('#emoji-popover') && !event.target.closest('#btn-emoji')) {
        dom.emojiPopover.hidden = true;
      }
    });

    dom.btnBack.addEventListener('click', closeChat);
    dom.chatAvatarBtn.addEventListener('click', openChatInfo);
    dom.btnChatInfo.addEventListener('click', openChatInfo);
    dom.btnChatMore.addEventListener('click', openChatMenu);
    dom.chatSpark.addEventListener('click', () => {
      const conversation = getConversation();
      if (conversation && conversation.type === 'direct') openSparkDetail(conversation);
    });
    dom.btnManageChats.addEventListener('click', () => {
      if (state.batchMode.active) exitBatchMode();
      else enterBatchMode();
    });
    dom.btnJoinGroup.addEventListener('click', openJoinGroup);
    dom.batchCancel.addEventListener('click', exitBatchMode);
    dom.batchSelectAll.addEventListener('click', () => {
      if (state.batchMode.ids.size >= state.conversations.length) {
        state.batchMode.ids.clear();
      } else {
        state.conversations.forEach((conversation) => state.batchMode.ids.add(conversation.id));
      }
      renderConversations();
    });
    dom.batchClear.addEventListener('click', openBatchClearConfirm);
    dom.msgSelectDelete.addEventListener('click', deleteSelectedMessages);
    dom.msgSelectCancel.addEventListener('click', exitMessageSelect);
    dom.btnEmoji.addEventListener('click', () => toggleEmoji());
    let imageSendMode = 'image';
    if (dom.btnImage && dom.imageInput) {
      dom.btnImage.addEventListener('click', () => {
        imageSendMode = 'image';
        dom.imageInput.click();
      });
      if (dom.btnFlash) {
        dom.btnFlash.addEventListener('click', () => {
          imageSendMode = 'flash';
          dom.imageInput.click();
        });
      }
      dom.imageInput.addEventListener('change', () => {
        const file = dom.imageInput.files && dom.imageInput.files[0];
        dom.imageInput.value = '';
        if (file) sendImageFile(file, imageSendMode);
      });
    }
    if (dom.btnVoice) {
      dom.btnVoice.addEventListener('click', () => {
        if (voiceRecorder) stopVoiceRecord(true);
        else startVoiceRecord();
      });
    }
    if (dom.recordingStop) {
      dom.recordingStop.addEventListener('click', () => stopVoiceRecord(true));
    }
    if (dom.recordingCancel) {
      dom.recordingCancel.addEventListener('click', () => stopVoiceRecord(false));
    }
    dom.btnSend.addEventListener('click', sendText);
    dom.replyPreviewCancel.addEventListener('click', clearReplyTarget);
    dom.reeditPreviewCancel.addEventListener('click', () => {
      clearReeditTarget();
      dom.messageInput.value = '';
      autoGrowInput();
      dom.messageInput.focus({ preventScroll: true });
    });

    dom.messageInput.addEventListener('input', autoGrowInput);
    dom.messageInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        sendText();
      }
    });

    dom.messageScroll.addEventListener('scroll', () => {
      if (isNearBottom()) {
        if (state.hasNewBelow) {
          state.hasNewBelow = false;
          updateScrollButton();
        }
      }
    });
    dom.scrollBottom.addEventListener('click', () => scrollToBottom());
    dom.loadMore.addEventListener('click', loadOlderMessages);

    dom.momentInput.addEventListener('input', updateMomentCount);
    dom.btnPublishMoment.addEventListener('click', publishMoment);
    dom.btnMomentsRefresh.addEventListener('click', () => loadMoments({ reset: true }));
    dom.momentsMore.addEventListener('click', () => loadMoments());
    dom.btnAdminRefresh.addEventListener('click', loadAdmin);

    dom.modalRoot.addEventListener('click', (event) => {
      if (event.target.closest('[data-close-modal]')) closeModal();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (!dom.emojiPopover.hidden) {
        dom.emojiPopover.hidden = true;
        return;
      }
      if (!dom.modalRoot.hidden) {
        closeModal();
        return;
      }
      if (state.actionMenu) {
        closeMessageMenu();
        return;
      }
      if (state.reeditTarget) {
        clearReeditTarget();
        dom.messageInput.value = '';
        autoGrowInput();
        return;
      }
      if (state.replyTo) clearReplyTarget();
    });

    window.addEventListener('resize', () => {
      if (dom.emojiPopover.hidden) return;
      toggleEmoji(true);
    });
  }

  /* ------------------------------------------------------------------ */
  /* 启动                                                                */
  /* ------------------------------------------------------------------ */

  async function init() {
    ensureDeviceId();
    bindAuthSync();
    bindEvents();
    renderEmojiGrid();
    autoGrowInput();
    try {
      const data = await api('/bootstrap');
      if (!data || data.authenticated === false) {
        showAuth();
        return;
      }
      applyBootstrap(data);
      showApp();
    } catch (error) {
      if (error.status === 401) {
        const code = error.data && error.data.code;
        if (code === 'SESSION_REPLACED' || code === 'SESSION_REVOKED') {
          forceLogout({ code, message: error.message, broadcast: false });
        } else {
          showAuth();
        }
      } else {
        showAuth('暂时无法连接服务器，请确认数据库和存储绑定已配置。');
        // 配置类错误只在控制台留下线索，不打断登录表单。
        console.error('Bootstrap failed:', error);
      }
    }
  }

  init();
})();
