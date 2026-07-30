(function () {
  'use strict';

  const storageKey = (window.REMONTADA_CONFIG || {}).ADMIN_SESSION_KEY || 'remontada_admin_session';

  function getSession() {
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  function saveSession(session) {
    window.sessionStorage.setItem(storageKey, JSON.stringify({
      token: session.token,
      display_name: session.display_name,
      created_at: new Date().toISOString(),
      expires_in_seconds: session.expires_in_seconds || 21600
    }));
  }

  function clearSession() {
    window.sessionStorage.removeItem(storageKey);
  }

  function isSessionUsable(session) {
    if (!session || !session.token) return false;
    const createdAt = new Date(session.created_at).getTime();
    const maxAge = Number(session.expires_in_seconds || 21600) * 1000;
    return Number.isFinite(createdAt) && Date.now() - createdAt < maxAge;
  }

  function requireAdminSession() {
    const session = getSession();
    if (!isSessionUsable(session)) {
      clearSession();
      window.location.href = 'login.html?next=admin.html';
      return null;
    }
    return session;
  }

  function safeNextPath(value) {
    const fallback = 'admin.html';
    const next = String(value || fallback).trim();
    if (/^[a-z0-9-]+\.html(?:\?[a-z0-9_=&%-]+)?$/i.test(next)) return next;
    return fallback;
  }

  function initLoginPage() {
    const form = document.querySelector('[data-login-form]');
    if (!form) return;
    const status = document.querySelector('[data-login-status]');
    const submit = form.querySelector('button[type="submit"]');
    let loggingIn = false;
    const next = safeNextPath(new URLSearchParams(window.location.search).get('next'));
    if (isSessionUsable(getSession())) window.location.href = next;

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (loggingIn) return;
      const fields = form.elements;
      const username = fields.username.value.trim();
      const pin = fields.pin.value.trim();
      if (!username || !pin) {
        window.Remontada.setStatus(status, 'اكتب اسم المستخدم والرقم السري.', 'error');
        return;
      }
      loggingIn = true;
      submit.disabled = true;
      window.Remontada.setStatus(status, 'جاري تسجيل الدخول...', 'info');
      try {
        const response = await window.Remontada.apiRequest('login', { method: 'GET', data: { username: username, pin: pin } });
        saveSession(response.data);
        window.location.href = next;
      } catch (error) {
        window.Remontada.setStatus(status, error.message || 'فشل تسجيل الدخول.', 'error');
      } finally {
        loggingIn = false;
        submit.disabled = false;
      }
    });
  }

  function initLogoutButtons() {
    document.querySelectorAll('[data-logout]').forEach(function (button) {
      button.addEventListener('click', function () {
        clearSession();
        window.location.href = 'login.html';
      });
    });
  }

  window.RemontadaAuth = {
    getSession: getSession,
    saveSession: saveSession,
    clearSession: clearSession,
    requireAdminSession: requireAdminSession,
    safeNextPath: safeNextPath,
    initLoginPage: initLoginPage,
    initLogoutButtons: initLogoutButtons
  };

  document.addEventListener('DOMContentLoaded', function () {
    initLoginPage();
    initLogoutButtons();
  });
})();
