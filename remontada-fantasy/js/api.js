(function () {
  'use strict';

  const config = window.REMONTADA_CONFIG || {};

  async function apiRequest(action, options) {
    const settings = options || {};
    const method = (settings.method || 'GET').toUpperCase();
    const data = settings.data || {};
    if (!config.API_URL) throw new Error('?? ??? ??? ???? ??????? ?????? ????????. ?? ???? Google Apps Script Web App ?? js/config.js.');

    const maxRetries = method === 'GET' ? Number(config.RETRY_COUNT || 0) : 0;
    let lastError;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        return await fetchApi(action, method, data);
      } catch (error) {
        lastError = error;
        if (attempt < maxRetries) await delay(450 * (attempt + 1));
      }
    }
    throw lastError;
  }

  async function fetchApi(action, method, data) {
    const controller = new AbortController();
    const timeout = window.setTimeout(function () { controller.abort(); }, Number(config.REQUEST_TIMEOUT_MS || 12000));
    try {
      let url = config.API_URL;
      const request = { method: method, signal: controller.signal, redirect: 'follow' };
      if (method === 'GET') {
        const params = new URLSearchParams(Object.assign({ action: action }, data));
        url += (url.indexOf('?') === -1 ? '?' : '&') + params.toString();
      } else {
        const body = new URLSearchParams();
        body.set('action', action);
        body.set('payload', JSON.stringify(data));
        request.body = body;
      }
      const response = await fetch(url, request);
      const text = await response.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch (error) {
        throw new Error('??????? ????? ???????? ??? ?????. ???? ?? ??? ???? ??????? ????? Web App.');
      }
      if (!response.ok || !json.success) throw new Error(json.error || '???? ????? ?????.');
      return json;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('????? ???? ???????. ???? ??? ????.');
      throw error;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  function delay(ms) {
    return new Promise(function (resolve) { window.setTimeout(resolve, ms); });
  }

  function escapeHtml(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function escapeAttribute(value) {
    return escapeHtml(value).replace(/`/g, '&#096;');
  }

  function formatPoints(value) {
    const numberValue = Number(value || 0);
    return new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 1 }).format(numberValue);
  }

  function formatDateTime(value) {
    if (!value) return '??? ????';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return escapeHtml(value);
    return new Intl.DateTimeFormat('ar-EG', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
  }

  function teamInitials(name) {
    return String(name || 'R').trim().split(/s+/).slice(0, 2).map(function (part) { return part.charAt(0); }).join('');
  }

  function logoMarkup(item, className) {
    const label = escapeAttribute(item.team_name || item.name || '????');
    if (item.logo) return '<img class="' + escapeAttribute(className || 'team-logo') + '" src="' + escapeAttribute(item.logo) + '" alt="' + label + '">';
    return '<span class="' + escapeAttribute(className || 'team-logo') + ' logo-fallback">' + escapeHtml(teamInitials(item.team_name || item.name)) + '</span>';
  }

  function setStatus(element, message, type) {
    if (!element) return;
    element.textContent = message || '';
    element.className = 'status-message ' + (type || '');
    element.hidden = !message;
  }

  function makeTransactionId(prefix) {
    const random = Math.random().toString(16).slice(2, 10).toUpperCase();
    return (prefix || 'WEB') + '-' + Date.now() + '-' + random;
  }

  window.Remontada = {
    apiRequest: apiRequest,
    escapeHtml: escapeHtml,
    escapeAttribute: escapeAttribute,
    formatPoints: formatPoints,
    formatDateTime: formatDateTime,
    logoMarkup: logoMarkup,
    setStatus: setStatus,
    makeTransactionId: makeTransactionId,
    config: config
  };
})();
