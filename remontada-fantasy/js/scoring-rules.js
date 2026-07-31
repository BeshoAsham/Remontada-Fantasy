(function () {
  'use strict';

  const state = {
    rules: [],
    category: 'الكل',
    search: '',
    loading: false
  };

  document.addEventListener('DOMContentLoaded', function () {
    if (document.body.dataset.page !== 'scoring-rules') return;
    applyInitialCategory();
    bindRulesPage();
    loadScoringRules();
  });

  function bindRulesPage() {
    updateActiveFilter();
    document.querySelectorAll('[data-rule-filters] button').forEach(function (button) {
      button.addEventListener('click', function () {
        state.category = button.dataset.category || 'الكل';
        updateActiveFilter();
        renderRules();
      });
    });

    const search = document.querySelector('[data-rule-search]');
    if (search) {
      search.addEventListener('input', function () {
        state.search = search.value.trim();
        renderRules();
      });
    }

    const retry = document.querySelector('[data-rules-retry] button');
    if (retry) retry.addEventListener('click', loadScoringRules);
  }

  function applyInitialCategory() {
    const category = new URLSearchParams(window.location.search).get('category');
    if (category) state.category = category;
  }

  function updateActiveFilter() {
    document.querySelectorAll('[data-rule-filters] button').forEach(function (button) {
      button.classList.toggle('active', (button.dataset.category || 'الكل') === state.category);
    });
  }

  async function loadScoringRules() {
    if (state.loading) return;
    state.loading = true;
    setRetry(false);
    renderLoading();
    try {
      const response = await window.Remontada.apiRequest('getScoringRules', { method: 'GET' });
      state.rules = response.data || [];
      renderRules();
    } catch (error) {
      renderError(error.message || 'تعذر تحميل قواعد النقاط.');
      setRetry(true);
    } finally {
      state.loading = false;
    }
  }

  function renderLoading() {
    const grid = document.querySelector('[data-rules-grid]');
    if (grid) grid.innerHTML = '<div class="loading">جاري تحميل قواعد النقاط...</div>';
  }

  function renderError(message) {
    const grid = document.querySelector('[data-rules-grid]');
    if (grid) grid.innerHTML = '<div class="error-state">' + window.Remontada.escapeHtml(message) + '</div>';
  }

  function renderRules() {
    const grid = document.querySelector('[data-rules-grid]');
    if (!grid) return;
    const rules = filterRules();
    if (!rules.length) {
      grid.innerHTML = '<div class="empty-state">لا توجد قواعد مطابقة للبحث الحالي.</div>';
      return;
    }
    grid.innerHTML = rules.map(renderRuleCard).join('');
  }

  function filterRules() {
    const query = normalize(state.search);
    return state.rules.filter(function (rule) {
      const categoryMatch = state.category === 'الكل' || rule.category === state.category;
      const text = normalize([rule.category, rule.reason, rule.description, rule.applies_to].join(' '));
      return categoryMatch && (!query || text.indexOf(query) !== -1);
    });
  }

  function renderRuleCard(rule) {
    const points = Number(rule.default_points || 0);
    const teamLevel = String(rule.applies_to || '').trim() === 'الفريق';
    const captainEligible = truthy(rule.captain_eligible);
    return '<article class="rule-card ' + categoryClass(rule.category) + '">' +
      '<div class="rule-top">' +
        '<span class="rule-category"><span class="rule-icon" aria-hidden="true">' + categoryIcon(rule.category) + '</span>' + window.Remontada.escapeHtml(rule.category) + '</span>' +
        '<span class="rule-points">' + (points > 0 ? '+' : '') + window.Remontada.formatPoints(points) + '</span>' +
      '</div>' +
      '<h2>' + window.Remontada.escapeHtml(rule.reason) + '</h2>' +
      '<div class="rule-meta">' +
        '<span class="rule-chip ' + (teamLevel ? 'team' : 'player') + '">' + (teamLevel ? 'نقاط الفريق' : 'نقاط فردية') + '</span>' +
        (captainEligible ? '<span class="rule-chip captain">تُحتسب للكابتن</span>' : '') +
      '</div>' +
      (rule.description ? '<p class="rule-description">' + window.Remontada.escapeHtml(rule.description) + '</p>' : '') +
    '</article>';
  }

  function categoryIcon(category) {
    const paths = {
      'الحياة الروحية': '<path d="M12 2 4 6v6c0 5 3.4 8.4 8 10 4.6-1.6 8-5 8-10V6l-8-4Zm1 5v4h3v2h-3v4h-2v-4H8v-2h3V7h2Z"/>',
      'المحاضرات': '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H7a3 3 0 0 0-3 3V5.5ZM7 5a1 1 0 0 0 0 2h9V5H7Zm0 5h9V8H7a1 1 0 0 0 0 2Z"/>',
      'المشاركة': '<path d="M8 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm8 0a4 4 0 1 1 0-8 4 4 0 0 1 0 8ZM2 21a6 6 0 0 1 12 0H2Zm10.5-1a7.5 7.5 0 0 0-2.1-4.8A6 6 0 0 1 22 21h-9.5v-1Z"/>',
      'الأنشطة': '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 2.1a8 8 0 0 1 5.2 3l-3.3 1.2L13 6.8V4.1ZM5.8 7.1a8 8 0 0 1 5.2-3v2.7L9.1 8.3 5.8 7.1Zm-.9 8.1A8 8 0 0 1 4 12c0-1.1.2-2.1.6-3l3.4 1.2.7 2.3-2.1 2.7H4.9Zm10.8 3.9a8 8 0 0 1-7.4 0l2-2.7h3.4l2 2.7Zm-1.4-4.7h-4.6l-1.4-4.3L12 7.4l3.7 2.7-1.4 4.3Zm4.8.8h-1.7l-2.1-2.7.7-2.3 3.4-1.2c.4.9.6 1.9.6 3a8 8 0 0 1-.9 3.2Z"/>',
      'الالتزام': '<path d="M12 2a10 10 0 1 0 10 10h-2a8 8 0 1 1-2.3-5.6l-6.4 6.4-2.8-2.8L7 11.4l4.3 4.3L19 8l-1.4-1.4A9.9 9.9 0 0 0 12 2Z"/>',
      'النظام': '<path d="M4 4h16v4H4V4Zm0 6h16v4H4v-4Zm0 6h16v4H4v-4Zm2-10v0Zm0 6v0Zm0 6v0Z"/>',
      'الروح': '<path d="M12 21s-7-4.4-9.3-8.8C.9 8.8 2.8 5 6.5 5c2 0 3.5 1.1 4.3 2.4C11.7 6.1 13.2 5 15.2 5c3.7 0 5.6 3.8 3.8 7.2C17 16.6 12 21 12 21Z"/>'
    };
    return '<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">' + (paths[category] || paths['الأنشطة']) + '</svg>';
  }

  function categoryClass(category) {
    const classes = {
      'الحياة الروحية': 'category-spiritual',
      'المحاضرات': 'category-lectures',
      'المشاركة': 'category-participation',
      'الأنشطة': 'category-activities',
      'الالتزام': 'category-commitment',
      'النظام': 'category-order',
      'الروح': 'category-spirit'
    };
    return classes[category] || 'category-default';
  }

  function setRetry(show) {
    const retry = document.querySelector('[data-rules-retry]');
    if (retry) retry.hidden = !show;
  }

  function normalize(value) {
    return String(value || '').trim().toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
  }

  function truthy(value) {
    return value === true || String(value).toLowerCase() === 'true' || String(value) === '1';
  }
})();
