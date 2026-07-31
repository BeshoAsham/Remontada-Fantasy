(function () {
  'use strict';

  const state = {
    session: null,
    teams: [],
    players: [],
    powerUps: [],
    scoringRules: [],
    recent: [],
    submitting: false,
    undoing: false
  };

  const categoryOrder = ['الحياة الروحية', 'المحاضرات', 'المشاركة', 'الأنشطة', 'الالتزام', 'النظام', 'الروح'];

  document.addEventListener('DOMContentLoaded', function () {
    if (document.body.dataset.page !== 'admin') return;
    initAdmin();
  });

  function initAdmin() {
    state.session = window.RemontadaAuth.requireAdminSession();
    if (!state.session) return;
    const adminName = document.querySelector('[name="added_by"]');
    if (adminName && !adminName.value) adminName.value = state.session.display_name || '';
    const demoBadge = document.querySelector('[data-demo-badge]');
    if (demoBadge) demoBadge.hidden = !window.Remontada.isDemoActive();
    bindScoringForm();
    bindManagementForms();
    loadAdminData();
  }

  async function loadAdminData(options) {
    const settings = options || {};
    if (!settings.quiet) setStatus('جاري تحميل بيانات الإدارة...', 'info');
    try {
      const responses = await Promise.all([
        window.Remontada.apiRequest('getTeams', { method: 'GET' }),
        window.Remontada.apiRequest('getPlayers', { method: 'GET' }),
        window.Remontada.apiRequest('getPowerUps', { method: 'GET' }),
        window.Remontada.apiRequest('getTransactions', { method: 'GET', data: { limit: 12 } }),
        window.Remontada.apiRequest('getScoringRules', { method: 'GET' })
      ]);
      state.teams = responses[0].data || [];
      state.players = responses[1].data || [];
      state.powerUps = responses[2].data || [];
      state.recent = responses[3].data || [];
      state.scoringRules = responses[4].data || [];
      populateCategorySelect();
      populateTeamSelects();
      updateDependentSelects();
      renderRecentTransactions();
      updatePreview();
      if (!settings.quiet) setStatus('', '');
    } catch (error) {
      setStatus(error.message || 'تعذر تحميل بيانات الإدارة.', 'error');
    }
  }

  function bindScoringForm() {
    const form = document.querySelector('[data-score-form]');
    if (!form) return;
    const fields = form.elements;
    if (fields.category) fields.category.addEventListener('change', function () {
      populateReasonSelect();
      applySelectedRule();
      updatePreview();
    });
    if (fields.scoring_rule_id) fields.scoring_rule_id.addEventListener('change', function () {
      applySelectedRule();
      updatePreview();
    });
    ['team_id', 'player_id', 'base_points', 'activity', 'power_up', 'target_type'].forEach(function (name) {
      const field = fields[name];
      if (!field) return;
      field.addEventListener('input', updatePreview);
      field.addEventListener('change', function () {
        if (name === 'team_id' || name === 'target_type') updateDependentSelects();
        updatePreview();
      });
    });
    form.addEventListener('submit', submitScoreForm);
    const undoButton = document.querySelector('[data-undo-latest]');
    if (undoButton) undoButton.addEventListener('click', undoLatestTransaction);
  }

  function bindManagementForms() {
    bindPostForm('[data-create-team-form]', 'createTeam', function (form) {
      const fields = form.elements;
      return { id: fields.team_id.value.trim(), team_name: fields.team_name.value.trim(), color: fields.color.value.trim(), logo: fields.logo.value.trim(), session_token: state.session.token };
    });
    bindPostForm('[data-create-player-form]', 'createPlayer', function (form) {
      const fields = form.elements;
      return { id: fields.player_id.value.trim(), player_name: fields.player_name.value.trim(), team_id: fields.team_id.value, position: fields.position.value.trim(), session_token: state.session.token };
    });
    bindPostForm('[data-captain-form]', 'updateCaptain', function (form) {
      const fields = form.elements;
      return { team_id: fields.team_id.value, captain_id: fields.captain_id.value, vice_captain_id: fields.vice_captain_id.value, session_token: state.session.token };
    });
    bindPostForm('[data-reset-power-form]', 'resetPowerUp', function (form) {
      const fields = form.elements;
      return { team_id: fields.team_id.value, power_name: fields.power_up.value, session_token: state.session.token };
    });
    const captainTeam = document.querySelector('[data-captain-form] [name="team_id"]');
    if (captainTeam) captainTeam.addEventListener('change', updateDependentSelects);
    const resetTeam = document.querySelector('[data-reset-power-form] [name="team_id"]');
    if (resetTeam) resetTeam.addEventListener('change', updateDependentSelects);
  }

  function bindPostForm(selector, action, buildPayload) {
    const form = document.querySelector(selector);
    if (!form) return;
    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (form.dataset.submitting === 'true') return;
      const submit = form.querySelector('button[type="submit"]');
      form.dataset.submitting = 'true';
      if (submit) submit.disabled = true;
      setStatus('جاري تنفيذ الطلب...', 'info');
      try {
        await window.Remontada.apiRequest(action, { method: 'POST', data: buildPayload(form) });
        form.reset();
        await loadAdminData({ quiet: true });
        setStatus('تم تنفيذ الطلب بنجاح.', 'success');
      } catch (error) {
        setStatus(error.message || 'فشل تنفيذ الطلب.', 'error');
      } finally {
        form.dataset.submitting = 'false';
        if (submit) submit.disabled = false;
      }
    });
  }

  function populateCategorySelect() {
    const select = document.querySelector('[data-score-form] [name="category"]');
    if (!select) return;
    const current = select.value;
    const categories = uniqueCategories();
    select.innerHTML = '<option value="">اختر التصنيف</option>' + categories.map(function (category) {
      return '<option value="' + window.Remontada.escapeAttribute(category) + '">' + window.Remontada.escapeHtml(category) + '</option>';
    }).join('');
    if (current && categories.indexOf(current) !== -1) select.value = current;
    populateReasonSelect();
  }

  function uniqueCategories() {
    const map = {};
    state.scoringRules.forEach(function (rule) { if (rule.category) map[rule.category] = true; });
    return Object.keys(map).sort(function (a, b) {
      const ai = categoryOrder.indexOf(a);
      const bi = categoryOrder.indexOf(b);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi) || a.localeCompare(b);
    });
  }

  function populateReasonSelect() {
    const form = document.querySelector('[data-score-form]');
    if (!form) return;
    const fields = form.elements;
    const select = fields.scoring_rule_id;
    if (!select) return;
    const category = fields.category ? fields.category.value : '';
    const current = select.value;
    const rules = state.scoringRules.filter(function (rule) { return !category || rule.category === category; });
    select.disabled = !category || !rules.length;
    let html = '<option value="">اختر سبب النقاط</option>';
    html += rules.map(function (rule) {
      return '<option value="' + window.Remontada.escapeAttribute(rule.id) + '">' + window.Remontada.escapeHtml(rule.reason) + ' - ' + signedPoints(rule.default_points) + '</option>';
    }).join('');
    select.innerHTML = html;
    if (current && rules.some(function (rule) { return rule.id === current; })) select.value = current;
  }

  function populateTeamSelects() {
    const options = '<option value="">اختر الفريق</option>' + state.teams.map(function (team) {
      return '<option value="' + window.Remontada.escapeAttribute(team.id) + '">' + window.Remontada.escapeHtml(team.team_name) + '</option>';
    }).join('');
    document.querySelectorAll('[data-team-select]').forEach(function (select) {
      const current = select.value;
      select.innerHTML = options;
      if (current && state.teams.some(function (team) { return team.id === current; })) select.value = current;
    });
  }

  function updateDependentSelects() {
    const scoringForm = document.querySelector('[data-score-form]');
    if (scoringForm) {
      const fields = scoringForm.elements;
      const targetType = getTargetType();
      const selectedTeamId = fields.team_id ? fields.team_id.value : '';
      const playerSelect = fields.player_id;
      const playerField = document.querySelector('[data-player-field]');
      if (playerField) playerField.hidden = targetType === 'team';
      populatePlayerSelect(playerSelect, selectedTeamId, targetType === 'team', targetType === 'team' ? 'الفريق بالكامل' : 'اختر اللاعب');
      if (playerSelect) {
        playerSelect.required = targetType !== 'team';
        playerSelect.disabled = targetType === 'team';
        if (targetType === 'team') playerSelect.value = 'TEAM';
      }
      populatePowerSelect(fields.power_up, selectedTeamId, true);
    }

    const captainTeam = document.querySelector('[data-captain-form] [name="team_id"]');
    if (captainTeam) {
      populatePlayerSelect(document.querySelector('[data-captain-form] [name="captain_id"]'), captainTeam.value, false);
      populatePlayerSelect(document.querySelector('[data-captain-form] [name="vice_captain_id"]'), captainTeam.value, false, 'بدون نائب');
    }
    const resetTeam = document.querySelector('[data-reset-power-form] [name="team_id"]');
    if (resetTeam) populatePowerSelect(document.querySelector('[data-reset-power-form] [name="power_up"]'), resetTeam.value, false);
  }

  function populatePlayerSelect(select, teamId, includeTeamOption, emptyLabel) {
    if (!select) return;
    const current = select.value;
    const players = state.players.filter(function (player) { return !teamId || player.team_id === teamId; });
    let html = includeTeamOption ? '<option value="TEAM">الفريق بالكامل</option>' : '<option value="">' + (emptyLabel || 'اختر اللاعب') + '</option>';
    html += players.map(function (player) {
      const role = truthy(player.is_captain) ? ' - قائد' : (truthy(player.is_vice_captain) ? ' - نائب' : '');
      return '<option value="' + window.Remontada.escapeAttribute(player.id) + '">' + window.Remontada.escapeHtml(player.player_name + role) + '</option>';
    }).join('');
    select.innerHTML = html;
    if (current && Array.from(select.options).some(function (option) { return option.value === current; })) select.value = current;
  }

  function populatePowerSelect(select, teamId, hideUsed) {
    if (!select) return;
    const current = select.value;
    let html = '<option value="">بدون قدرة خاصة</option>';
    state.powerUps.filter(function (power) { return !teamId || power.team_id === teamId; }).forEach(function (power) {
      const used = truthy(power.used);
      if (hideUsed && used) return;
      html += '<option value="' + window.Remontada.escapeAttribute(power.power_name) + '">' + window.Remontada.escapeHtml(window.Remontada.getPowerLabel(power.power_name)) + (used ? ' - مستخدمة' : '') + '</option>';
    });
    select.innerHTML = html;
    if (current && Array.from(select.options).some(function (option) { return option.value === current; })) select.value = current;
  }

  function applySelectedRule() {
    const form = document.querySelector('[data-score-form]');
    if (!form) return;
    const fields = form.elements;
    const rule = getSelectedRule();
    if (!rule) {
      fields.reason.value = '';
      if (fields.base_points) fields.base_points.value = '';
      if (fields.target_type) fields.target_type.disabled = false;
      if (fields.captain_eligible) {
        fields.captain_eligible.checked = false;
        fields.captain_eligible.disabled = false;
      }
      updateCaptainIndicator(false);
      updatePointsWarning();
      updateDependentSelects();
      return;
    }
    fields.reason.value = rule.reason || '';
    fields.base_points.value = Number(rule.default_points || 0);
    if (fields.target_type) {
      fields.target_type.value = ruleTargetType(rule);
      fields.target_type.disabled = true;
    }
    if (fields.captain_eligible) {
      fields.captain_eligible.checked = truthy(rule.captain_eligible);
      fields.captain_eligible.disabled = true;
    }
    updateCaptainIndicator(truthy(rule.captain_eligible));
    updateDependentSelects();
    updatePointsWarning();
  }

  function updatePreview() {
    const form = document.querySelector('[data-score-form]');
    const preview = document.querySelector('[data-preview]');
    if (!form || !preview) return;
    const fields = form.elements;
    const rule = getSelectedRule();
    const team = state.teams.filter(function (item) { return item.id === fields.team_id.value; })[0];
    const targetType = getTargetType();
    const playerId = targetType === 'team' ? '' : fields.player_id.value;
    const player = state.players.filter(function (item) { return item.id === playerId; })[0];
    const base = Number(fields.base_points.value || 0);
    const captainEligible = fields.captain_eligible ? fields.captain_eligible.checked : false;
    const power = fields.power_up ? fields.power_up.value : '';
    const calc = calculatePreview(base, player, captainEligible, power);
    updatePointsWarning();
    preview.innerHTML = '<strong>معاينة قبل الحفظ</strong>' +
      previewLine('التصنيف', rule ? rule.category : 'لم يتم الاختيار') +
      previewLine('سبب النقاط', rule ? rule.reason : 'لم يتم الاختيار') +
      previewLine('الفريق', team ? team.team_name : 'لم يتم الاختيار') +
      previewLine('المستهدف', targetType === 'team' ? 'الفريق بالكامل' : (player ? player.player_name : 'اختر اللاعب')) +
      previewLine('القيمة الأساسية', rule ? signedPoints(rule.default_points) : 'غير محددة') +
      previewLine('النقاط المدخلة', Number.isFinite(base) ? signedPoints(base) : 'غير صالحة') +
      previewLine('مضاعف القائد', captainEligible ? 'مؤهل' : 'غير مؤهل') +
      previewLine('المضاعف النهائي', calc.multiplier + 'x') +
      previewLine('القدرة الخاصة', power ? window.Remontada.getPowerLabel(power) : 'بدون') +
      previewLine('النقاط النهائية', signedPoints(calc.finalPoints));
  }

  function calculatePreview(base, player, captainEligible, power) {
    let multiplier = 1;
    if (player && captainEligible) {
      if (truthy(player.is_captain)) multiplier = 2;
      else if (truthy(player.is_vice_captain)) multiplier = 1.5;
    }
    let finalPoints = Number.isFinite(base) ? base * multiplier : 0;
    if (power === 'Triple Captain' && player && captainEligible && truthy(player.is_captain)) {
      multiplier = 3;
      finalPoints = base * multiplier;
    } else if (power === 'Double Points') {
      multiplier *= 2;
      finalPoints = base * multiplier;
    } else if (power === 'Shield') {
      finalPoints = Math.max(0, finalPoints);
    } else if (power === 'Comeback Boost' && base > 0) {
      multiplier *= 1.5;
      finalPoints = base * multiplier;
    } else if (power === 'Golden Goal' && base > 0) {
      finalPoints += 10;
    }
    return { multiplier: Math.round(multiplier * 100) / 100, finalPoints: Math.round(finalPoints * 100) / 100 };
  }

  async function submitScoreForm(event) {
    event.preventDefault();
    if (state.submitting) return;
    const form = event.currentTarget;
    const fields = form.elements;
    const submit = form.querySelector('button[type="submit"]');
    const rule = getSelectedRule();
    const targetType = getTargetType();
    const playerValue = targetType === 'team' ? 'TEAM' : fields.player_id.value;
    const payload = {
      session_token: state.session.token,
      transaction_id: window.Remontada.makeTransactionId('WEB'),
      scoring_rule_id: fields.scoring_rule_id.value,
      team_id: fields.team_id.value,
      player_id: playerValue,
      base_points: fields.base_points.value,
      reason: fields.reason.value,
      activity: fields.activity.value,
      type: targetType === 'team' ? 'team' : 'manual',
      power_up: fields.power_up.value,
      added_by: fields.added_by.value || state.session.display_name,
      captain_eligible: fields.captain_eligible && fields.captain_eligible.checked ? 'true' : 'false'
    };
    if (!rule) {
      setStatus('اختر قاعدة نقاط صحيحة قبل الحفظ.', 'error');
      return;
    }
    if (!payload.team_id || !payload.base_points || !payload.reason || !payload.activity || !payload.added_by) {
      setStatus('أكمل الفريق، سبب النقاط، النشاط، النقاط، واسم المسؤول.', 'error');
      return;
    }
    if (targetType !== 'team' && !payload.player_id) {
      setStatus('اختر اللاعب لهذا البند الفردي.', 'error');
      return;
    }
    state.submitting = true;
    if (submit) submit.disabled = true;
    setStatus('جاري حفظ الحركة...', 'info');
    try {
      await window.Remontada.apiRequest('addTransaction', { method: 'POST', data: payload });
      fields.activity.value = '';
      fields.power_up.value = '';
      if (targetType !== 'team') fields.player_id.value = '';
      if (rule) fields.base_points.value = Number(rule.default_points || 0);
      await loadAdminData({ quiet: true });
      updatePreview();
      setStatus('تم حفظ الحركة وتحديث النقاط.', 'success');
    } catch (error) {
      setStatus(error.message || 'تعذر حفظ الحركة.', 'error');
    } finally {
      state.submitting = false;
      if (submit) submit.disabled = false;
    }
  }

  async function undoLatestTransaction() {
    if (state.undoing) return;
    const undoButton = document.querySelector('[data-undo-latest]');
    const reversedIds = state.recent.reduce(function (ids, transaction) {
      if (transaction.reversed_transaction_id) ids[transaction.reversed_transaction_id] = true;
      return ids;
    }, {});
    const latest = state.recent.filter(function (transaction) {
      return transaction.type !== 'undo' && !reversedIds[transaction.id];
    })[0];
    if (!latest) {
      setStatus('لا توجد حركة مناسبة للتراجع عنها.', 'error');
      return;
    }
    state.undoing = true;
    if (undoButton) undoButton.disabled = true;
    setStatus('جاري إنشاء حركة عكسية...', 'info');
    try {
      await window.Remontada.apiRequest('undoTransaction', {
        method: 'POST',
        data: {
          session_token: state.session.token,
          transaction_id: latest.id,
          undo_transaction_id: window.Remontada.makeTransactionId('UNDO'),
          added_by: state.session.display_name || 'مسؤول'
        }
      });
      await loadAdminData({ quiet: true });
      setStatus('تم التراجع بحركة عكسية بدون حذف السجل.', 'success');
    } catch (error) {
      setStatus(error.message || 'تعذر تنفيذ التراجع.', 'error');
    } finally {
      state.undoing = false;
      if (undoButton) undoButton.disabled = false;
    }
  }

  function renderRecentTransactions() {
    const container = document.querySelector('[data-admin-transactions]');
    if (!container) return;
    if (!state.recent.length) {
      container.innerHTML = '<div class="empty-state">لا توجد حركات حتى الآن.</div>';
      return;
    }
    container.innerHTML = state.recent.map(function (transaction) {
      const points = Number(transaction.final_points || 0);
      const target = transaction.player_name ? transaction.player_name : 'الفريق بالكامل';
      return '<div class="transaction-card">' +
        '<div class="transaction-top"><strong>' + window.Remontada.escapeHtml(transaction.team_name) + '</strong><span class="value-chip ' + (points < 0 ? 'negative' : '') + '">' + (points > 0 ? '+' : '') + window.Remontada.formatPoints(points) + '</span></div>' +
        '<div class="transaction-meta">' + window.Remontada.escapeHtml(transaction.reason) + ' - ' + window.Remontada.escapeHtml(transaction.activity) + '<br>' + window.Remontada.escapeHtml(target) + ' - بواسطة ' + window.Remontada.escapeHtml(transaction.added_by || '') + '<br>' + window.Remontada.formatDateTime(transaction.created_at) + '</div>' +
      '</div>';
    }).join('');
  }

  function getSelectedRule() {
    const select = document.querySelector('[data-score-form] [name="scoring_rule_id"]');
    const id = select ? select.value : '';
    return state.scoringRules.filter(function (rule) { return rule.id === id; })[0] || null;
  }

  function getTargetType() {
    const form = document.querySelector('[data-score-form]');
    if (!form || !form.elements.target_type) return 'individual';
    return form.elements.target_type.value === 'team' ? 'team' : 'individual';
  }

  function ruleTargetType(rule) {
    return String(rule.applies_to || '').trim() === 'الفريق' ? 'team' : 'individual';
  }

  function updateCaptainIndicator(eligible) {
    const checkbox = document.querySelector('[data-score-form] [name="captain_eligible"]');
    const wrapper = checkbox ? checkbox.closest('.checkbox-field') : null;
    const label = document.querySelector('[data-captain-indicator]');
    if (wrapper) wrapper.classList.toggle('is-eligible', !!eligible);
    if (label) label.textContent = eligible ? 'هذه الحركة تُحتسب للكابتن ونائب القائد' : 'هذه الحركة غير مؤهلة لمضاعف القائد أو نائب القائد';
  }

  function updatePointsWarning() {
    const warning = document.querySelector('[data-points-warning]');
    const form = document.querySelector('[data-score-form]');
    if (!warning || !form) return;
    const rule = getSelectedRule();
    const value = Number(form.elements.base_points.value || 0);
    const defaultValue = rule ? Number(rule.default_points || 0) : 0;
    const changed = rule && Number.isFinite(value) && value !== defaultValue;
    warning.hidden = !changed;
    warning.textContent = changed ? 'تنبيه: القيمة مختلفة عن القاعدة الأساسية ' + signedPoints(defaultValue) + '.' : '';
  }

  function previewLine(label, value) {
    return '<div class="preview-line"><span>' + window.Remontada.escapeHtml(label) + '</span><span>' + window.Remontada.escapeHtml(value) + '</span></div>';
  }

  function signedPoints(value) {
    const points = Number(value || 0);
    return (points > 0 ? '+' : '') + window.Remontada.formatPoints(points) + ' نقطة';
  }

  function setStatus(message, type) {
    window.Remontada.setStatus(document.querySelector('[data-admin-status]'), message, type);
  }

  function truthy(value) {
    return value === true || String(value).toLowerCase() === 'true' || String(value).toLowerCase() === 'active' || String(value) === '1';
  }
})();
