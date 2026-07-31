(function () {
  'use strict';

  const config = window.REMONTADA_CONFIG || {};
  const demoStorageKey = 'remontada_demo_state_v1';
  const powerLabels = (config.POWER_UPS || []).reduce(function (map, item) {
    map[item.value] = item.label;
    return map;
  }, {});

  function isDemoActive() {
    return !config.API_URL && config.DEMO_MODE === true;
  }

  async function apiRequest(action, options) {
    const settings = options || {};
    const method = (settings.method || 'GET').toUpperCase();
    const data = settings.data || {};
    if (isDemoActive()) return demoRequest(action, method, data);
    if (!config.API_URL) throw new Error('لم يتم ضبط رابط الاتصال بقاعدة البيانات.');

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
        throw new Error('استجابة قاعدة البيانات غير صالحة. تأكد من نشر خدمة الاتصال.');
      }
      if (!response.ok || !json.success) throw new Error(json.error || 'تعذر تنفيذ الطلب.');
      return json;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('انتهت مهلة الاتصال. حاول مرة أخرى.');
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
    if (!value) return 'غير محدد';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return escapeHtml(value);
    return new Intl.DateTimeFormat('ar-EG', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
  }

  function getPowerLabel(value) {
    return powerLabels[value] || value || 'بدون';
  }

  function teamInitials(name) {
    return String(name || 'R').trim().split(/\s+/).slice(0, 2).map(function (part) { return part.charAt(0); }).join('');
  }

  function logoMarkup(item, className) {
    const label = escapeAttribute(item.team_name || item.name || 'فريق');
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

  function getDemoState() {
    try {
      const stored = window.localStorage.getItem(demoStorageKey);
      if (stored) return migrateDemoState(JSON.parse(stored));
    } catch (error) {}
    const state = createDemoState();
    saveDemoState(state);
    return state;
  }

  function migrateDemoState(state) {
    if (!state.scoringRules) {
      state.scoringRules = defaultScoringRules();
      saveDemoState(state);
    }
    state.transactions = (state.transactions || []).map(function (transaction) {
      if (!Object.prototype.hasOwnProperty.call(transaction, 'scoring_rule_id')) transaction.scoring_rule_id = '';
      return transaction;
    });
    saveDemoState(state);
    return state;
  }

  function saveDemoState(state) {
    try { window.localStorage.setItem(demoStorageKey, JSON.stringify(state)); } catch (error) {}
  }

  function createDemoState() {
    const now = Date.now();
    const teams = [
      { id: 'T01', team_name: 'نسور الرجوع', color: '#F97316', logo: 'assets/logos/team-falcons.svg', created_at: new Date(now).toISOString(), active: true },
      { id: 'T02', team_name: 'أسود الملعب', color: '#FDB913', logo: 'assets/logos/team-lions.svg', created_at: new Date(now).toISOString(), active: true },
      { id: 'T03', team_name: 'صقور الإيمان', color: '#2DD4BF', logo: 'assets/logos/team-hawks.svg', created_at: new Date(now).toISOString(), active: true },
      { id: 'T04', team_name: 'نجوم الرسالة', color: '#60A5FA', logo: 'assets/logos/team-stars.svg', created_at: new Date(now).toISOString(), active: true }
    ];
    const players = [
      p('P0101', 'مينا سامي', 'T01', 'قائد', true, false), p('P0102', 'كيرلس عادل', 'T01', 'وسط', false, true), p('P0103', 'يوسف وائل', 'T01', 'هجوم', false, false),
      p('P0201', 'مارك جورج', 'T02', 'قائد', true, false), p('P0202', 'أندرو فادي', 'T02', 'وسط', false, true), p('P0203', 'جون مينا', 'T02', 'هجوم', false, false),
      p('P0301', 'دانيال نبيل', 'T03', 'قائد', true, false), p('P0302', 'شنودة مايكل', 'T03', 'وسط', false, true), p('P0303', 'رامي أشرف', 'T03', 'هجوم', false, false),
      p('P0401', 'بولس أمير', 'T04', 'قائد', true, false), p('P0402', 'يوحنا سامح', 'T04', 'وسط', false, true), p('P0403', 'كريم نبيل', 'T04', 'هجوم', false, false)
    ];
    const transactions = [
      t('TX-DEMO-001', now - 500000, 'T01', 'P0101', 8, 2, 16, 'تحدي افتتاحي', 'مسابقة جماعية', 'manual'),
      t('TX-DEMO-002', now - 430000, 'T02', 'P0203', 12, 1, 12, 'إجابة مميزة', 'فقرة كتابية', 'manual'),
      t('TX-DEMO-003', now - 360000, 'T03', 'P0302', 10, 1.5, 15, 'روح فريق', 'لعبة ملعب', 'manual'),
      t('TX-DEMO-004', now - 290000, 'T04', '', 18, 1, 18, 'فوز الفريق', 'دوري سريع', 'team'),
      t('TX-DEMO-005', now - 210000, 'T01', 'P0103', 7, 1, 7, 'هدف ذهبي', 'تحدي مهاري', 'manual'),
      t('TX-DEMO-006', now - 150000, 'T02', 'P0201', 6, 2, 12, 'قائد الفريق', 'أسئلة سرعة', 'manual'),
      t('TX-DEMO-007', now - 90000, 'T03', '', -3, 1, -3, 'مخالفة وقت', 'تنظيم', 'penalty'),
      t('TX-DEMO-008', now - 30000, 'T04', 'P0402', 6, 1.5, 9, 'مساندة قوية', 'نشاط خدمة', 'manual')
    ];
    const powerUps = [];
    teams.forEach(function (team) { (config.POWER_UPS || []).forEach(function (power) { powerUps.push({ id: team.id + '-' + power.value.replace(/\s+/g, '-').toUpperCase(), team_id: team.id, power_name: power.value, used: false, used_at: '', used_by: '' }); }); });
    return { teams: teams, players: players, transactions: transactions, powerUps: powerUps, scoringRules: defaultScoringRules() };
  }

  function p(id, name, teamId, position, captain, vice) {
    return { id: id, player_name: name, team_id: teamId, image: '', position: position, is_captain: captain, is_vice_captain: vice, active: true };
  }

  function t(id, time, teamId, playerId, base, multiplier, finalPoints, reason, activity, type) {
    return { id: id, created_at: new Date(time).toISOString(), team_id: teamId, player_id: playerId, base_points: base, multiplier: multiplier, final_points: finalPoints, reason: reason, activity: activity, type: type, power_up: '', added_by: 'النظام', reversed_transaction_id: '', status: 'ACTIVE', scoring_rule_id: '' };
  }

  function defaultScoringRules() {
    return [
      sr('SR001', 'الحياة الروحية', 'حضور القداس كامل', 25, 'الفرد', false, '', 1),
      sr('SR002', 'الحياة الروحية', 'حضور التسبحة', 20, 'الفرد', false, '', 2),
      sr('SR003', 'الحياة الروحية', 'حضور صلاة باكر أو العشية', 15, 'الفرد', false, '', 3),
      sr('SR004', 'الحياة الروحية', 'الالتزام أثناء الصلاة بدون تشتيت', 10, 'الفرد', false, '', 4),
      sr('SR005', 'المحاضرات', 'إجابة صحيحة', 10, 'الفرد', true, '', 5),
      sr('SR006', 'المحاضرات', 'أول إجابة صحيحة', 15, 'الفرد', true, '', 6),
      sr('SR007', 'المحاضرات', 'مشاركة أو سؤال مميز', 10, 'الفرد', true, '', 7),
      sr('SR008', 'المحاضرات', 'حفظ آية أو اقتباس', 15, 'الفرد', true, '', 8),
      sr('SR009', 'المشاركة', 'المشاركة في ورشة أو عمل جماعي', 15, 'الفرد', true, '', 9),
      sr('SR010', 'المشاركة', 'قيادة المجموعة أو عرض الفكرة', 20, 'الفرد', true, '', 10),
      sr('SR011', 'الأنشطة', 'الفوز في نشاط', 30, 'الفريق', false, '', 11),
      sr('SR012', 'الأنشطة', 'المركز الثاني', 20, 'الفريق', false, '', 12),
      sr('SR013', 'الأنشطة', 'اللعب بروح رياضية', 10, 'الفريق', false, '', 13),
      sr('SR014', 'الالتزام', 'الحضور في المعاد', 10, 'الفرد', false, '', 14),
      sr('SR015', 'الالتزام', 'الفريق كامل حاضر قبل الموعد', 20, 'الفريق', false, '', 15),
      sr('SR016', 'النظام', 'نظافة الغرفة', 20, 'الفريق', false, '', 16),
      sr('SR017', 'النظام', 'نظافة مكان النشاط', 10, 'الفريق', false, '', 17),
      sr('SR018', 'الروح', 'مساعدة فريق آخر', 15, 'الفريق', false, '', 18),
      sr('SR019', 'الروح', 'تشجيع إيجابي', 10, 'الفريق', false, '', 19)
    ];
  }

  function sr(id, category, reason, points, appliesTo, captainEligible, description, order) {
    return { id: id, category: category, reason: reason, default_points: points, applies_to: appliesTo, captain_eligible: captainEligible, active: true, description: description || '', display_order: order };
  }

  async function demoRequest(action, method, data) {
    await delay(180);
    const state = getDemoState();
    let result;
    if (method === 'GET') {
      if (action === 'getLeaderboard') result = demoLeaderboard(state, data);
      else if (action === 'getTeams') result = state.teams.filter(active);
      else if (action === 'getPlayers') {
        const teamId = String(data.team_id || '').toUpperCase();
        result = state.players.filter(function (player) { return active(player) && (!teamId || player.team_id === teamId); });
      }
      else if (action === 'getTeamDetails') result = demoTeamDetails(state, String(data.team_id || data.id || '').toUpperCase());
      else if (action === 'getTransactions') result = enrich(state, state.transactions.filter(txActive), String(data.team_id || '').toUpperCase(), Number(data.limit || 20));
      else if (action === 'getPowerUps') {
        const teamId = String(data.team_id || '').toUpperCase();
        result = state.powerUps.filter(function (power) { return !teamId || power.team_id === teamId; });
      }
      else if (action === 'getScoringRules') result = demoScoringRules(state, data);
      else if (action === 'getDisplayMeta') result = demoDisplayMeta();
      else if (action === 'login') result = demoLogin(data);
      else throw new Error('طلب تجريبي غير مدعوم.');
    } else {
      if (action === 'addTransaction') result = demoAddTransaction(state, data);
      else if (action === 'undoTransaction') result = demoUndoTransaction(state, data);
      else if (action === 'usePowerUp') result = demoUsePowerUp(state, data, true);
      else if (action === 'resetPowerUp') result = demoUsePowerUp(state, data, false);
      else if (action === 'createTeam') result = demoCreateTeam(state, data);
      else if (action === 'createPlayer') result = demoCreatePlayer(state, data);
      else if (action === 'updateCaptain') result = demoUpdateCaptain(state, data);
      else throw new Error('طلب تجريبي غير مدعوم.');
      saveDemoState(state);
    }
    return { success: true, data: result, error: null };
  }

  function demoLogin(data) {
    if (!String(data.username || '').trim() || !String(data.pin || '').trim()) throw new Error('اكتب اسم المستخدم والرقم السري.');
    return { token: 'demo-' + makeTransactionId('SESSION'), display_name: 'مسؤول تجريبي', expires_in_seconds: 21600 };
  }

  function demoDisplayMeta() {
    return {
      current_day: 'اليوم الثاني',
      current_activity: 'المحاضرة الثانية',
      next_activity: 'النشاط التالي',
      next_activity_at: '',
      current_challenge: 'التحدي الحالي: العب بروح الفريق وارجع أقوى',
      quotes: [
        'لست هنا صدفة... أنت جزء من خطة أعظم.',
        'ارجع إلى محبتك الأولى.',
        'كل سقوط بداية جديدة.',
        'الريمونتادا تبدأ من قرار واحد.',
        'الروح الواحدة تصنع فريقا لا ينهزم.'
      ],
      ticker_messages: [
        'ريمونتادا 2026: كل سقوط بداية جديدة',
        'العودة تبدأ من هنا',
        'العب بروح الفريق'
      ],
      generated_at: new Date().toISOString()
    };
  }

  function requireDemoSession(data) {
    if (!String(data.session_token || '').startsWith('demo-')) throw new Error('جلسة الإدارة غير موجودة. افتح صفحة تسجيل الدخول.');
  }

  function demoLeaderboard(state, data) {
    const teams = state.teams.filter(active);
    const transactions = state.transactions.filter(txActive);
    const totals = teamTotals(teams, transactions);
    const latest = transactions.slice().sort(byDateDesc)[0];
    const previousTotals = JSON.parse(JSON.stringify(totals));
    if (latest && Object.prototype.hasOwnProperty.call(previousTotals, latest.team_id)) previousTotals[latest.team_id] = round(previousTotals[latest.team_id] - Number(latest.final_points || 0));
    const current = rankTeams(teams, totals);
    const previousMap = mapBy(rankTeams(teams, previousTotals), 'id');
    return {
      teams: current.map(function (team) { return Object.assign({}, team, { movement: previousMap[team.id] ? previousMap[team.id].rank - team.rank : 0 }); }),
      top_players: topPlayers(state, 5),
      recent_transactions: enrich(state, transactions, '', Number(data.limit || 10)),
      last_event_team_id: latest ? latest.team_id : '',
      generated_at: new Date().toISOString()
    };
  }

  function demoTeamDetails(state, teamId) {
    const team = state.teams.filter(function (item) { return item.id === teamId && active(item); })[0];
    if (!team) throw new Error('الفريق غير موجود.');
    const leaderboard = demoLeaderboard(state, { limit: 12 });
    const ranked = mapBy(leaderboard.teams, 'id')[teamId];
    const transactions = state.transactions.filter(txActive);
    const players = state.players.filter(function (player) { return player.team_id === teamId && active(player); });
    const totals = playerTotals(players, transactions);
    const enrichedPlayers = players.map(function (player) { return Object.assign({}, player, { total_points: round(totals[player.id] || 0) }); }).sort(function (a, b) { return Number(b.total_points) - Number(a.total_points); });
    return {
      team: Object.assign({}, team, { rank: ranked.rank, total_points: ranked.total_points }),
      captain: enrichedPlayers.filter(function (player) { return player.is_captain; })[0] || null,
      vice_captain: enrichedPlayers.filter(function (player) { return player.is_vice_captain; })[0] || null,
      players: enrichedPlayers,
      power_ups: state.powerUps.filter(function (power) { return power.team_id === teamId; }),
      recent_transactions: enrich(state, transactions, teamId, 12),
      generated_at: new Date().toISOString()
    };
  }

  function demoScoringRules(state, data) {
    const category = String(data.category || '').trim();
    return (state.scoringRules || defaultScoringRules()).filter(function (rule) {
      return active(rule) && (!category || rule.category === category);
    }).sort(function (a, b) {
      return Number(a.display_order || 0) - Number(b.display_order || 0);
    }).map(function (rule) {
      return Object.assign({}, rule, {
        default_points: Number(rule.default_points || 0),
        captain_eligible: truthy(rule.captain_eligible),
        active: active(rule),
        display_order: Number(rule.display_order || 0)
      });
    });
  }

  function demoAddTransaction(state, data) {
    requireDemoSession(data);
    const teamId = String(data.team_id || '').toUpperCase();
    const playerId = String(data.player_id || '').toUpperCase() === 'TEAM' ? '' : String(data.player_id || '').toUpperCase();
    const team = state.teams.filter(function (item) { return item.id === teamId && active(item); })[0];
    if (!team) throw new Error('اختر فريقا صحيحا.');
    const id = data.transaction_id || makeTransactionId('WEB');
    if (state.transactions.some(function (item) { return item.id === id; })) throw new Error('رقم الحركة مكرر.');
    const base = Number(data.base_points);
    if (!Number.isFinite(base) || base === 0) throw new Error('النقاط يجب أن تكون رقما غير صفري.');
    const reason = String(data.reason || '').trim();
    const activity = String(data.activity || '').trim();
    const scoringRuleId = String(data.scoring_rule_id || '').trim();
    if (!reason || !activity) throw new Error('السبب والنشاط مطلوبان.');
    if (scoringRuleId) {
      const rule = (state.scoringRules || []).filter(function (item) { return item.id === scoringRuleId && active(item); })[0];
      if (!rule) throw new Error('قاعدة النقاط غير موجودة أو غير نشطة.');
      if (rule.reason !== reason) throw new Error('سبب النقاط لا يطابق قاعدة النقاط المختارة.');
    }
    let player = null;
    if (playerId) {
      player = state.players.filter(function (item) { return item.id === playerId && item.team_id === teamId && active(item); })[0];
      if (!player) throw new Error('اللاعب لا ينتمي لهذا الفريق.');
    }
    let multiplier = 1;
    if (player && String(data.captain_eligible) === 'true') {
      if (player.is_captain) multiplier = 2;
      else if (player.is_vice_captain) multiplier = 1.5;
    }
    let finalPoints = base * multiplier;
    const powerName = String(data.power_up || '');
    if (powerName) {
      const power = state.powerUps.filter(function (item) { return item.team_id === teamId && item.power_name === powerName; })[0];
      if (!power) throw new Error('القدرة الخاصة غير موجودة.');
      if (power.used) throw new Error('تم استخدام هذه القدرة الخاصة من قبل.');
      const effect = applyDemoPower(powerName, base, multiplier, finalPoints, player, String(data.captain_eligible) === 'true');
      multiplier = effect.multiplier;
      finalPoints = effect.finalPoints;
      power.used = true;
      power.used_at = new Date().toISOString();
      power.used_by = String(data.added_by || 'مسؤول تجريبي');
    }
    const transaction = { id: id, created_at: new Date().toISOString(), team_id: teamId, player_id: playerId, base_points: base, multiplier: round(multiplier), final_points: round(finalPoints), reason: reason, activity: activity, type: data.type || (playerId ? 'manual' : 'team'), power_up: powerName, added_by: String(data.added_by || 'مسؤول تجريبي'), reversed_transaction_id: '', status: 'ACTIVE', scoring_rule_id: scoringRuleId };
    state.transactions.push(transaction);
    return { transaction: transaction };
  }

  function demoUndoTransaction(state, data) {
    requireDemoSession(data);
    const targetId = String(data.transaction_id || '');
    const target = state.transactions.filter(function (item) { return item.id === targetId && txActive(item); })[0];
    if (!target) throw new Error('الحركة غير موجودة.');
    if (target.type === 'undo') throw new Error('لا يمكن التراجع عن حركة تراجع.');
    if (state.transactions.some(function (item) { return txActive(item) && item.reversed_transaction_id === targetId; })) throw new Error('تم التراجع عن هذه الحركة بالفعل.');
    const finalPoints = round(-Number(target.final_points || 0));
    const transaction = { id: data.undo_transaction_id || makeTransactionId('UNDO'), created_at: new Date().toISOString(), team_id: target.team_id, player_id: target.player_id, base_points: finalPoints, multiplier: 1, final_points: finalPoints, reason: 'تراجع عن: ' + target.reason, activity: target.activity || 'تراجع إداري', type: 'undo', power_up: '', added_by: String(data.added_by || 'مسؤول تجريبي'), reversed_transaction_id: target.id, status: 'ACTIVE', scoring_rule_id: '' };
    state.transactions.push(transaction);
    return { transaction: transaction };
  }

  function demoUsePowerUp(state, data, used) {
    requireDemoSession(data);
    const teamId = String(data.team_id || '').toUpperCase();
    const powerName = String(data.power_name || data.power_up || '');
    const power = state.powerUps.filter(function (item) { return item.team_id === teamId && item.power_name === powerName; })[0];
    if (!power) throw new Error('القدرة الخاصة غير موجودة.');
    if (used && power.used) throw new Error('تم استخدام هذه القدرة الخاصة من قبل.');
    power.used = used;
    power.used_at = used ? new Date().toISOString() : '';
    power.used_by = used ? String(data.added_by || 'مسؤول تجريبي') : '';
    return power;
  }

  function demoCreateTeam(state, data) {
    requireDemoSession(data);
    const id = String(data.id || data.team_id || '').toUpperCase();
    if (!id || !data.team_name) throw new Error('رقم واسم الفريق مطلوبان.');
    if (state.teams.some(function (team) { return team.id === id; })) throw new Error('رقم الفريق موجود.');
    const team = { id: id, team_name: String(data.team_name), color: data.color || '#F97316', logo: data.logo || '', created_at: new Date().toISOString(), active: true };
    state.teams.push(team);
    (config.POWER_UPS || []).forEach(function (power) { state.powerUps.push({ id: id + '-' + power.value.replace(/\s+/g, '-').toUpperCase(), team_id: id, power_name: power.value, used: false, used_at: '', used_by: '' }); });
    return { team: team };
  }

  function demoCreatePlayer(state, data) {
    requireDemoSession(data);
    const id = String(data.id || data.player_id || '').toUpperCase();
    const teamId = String(data.team_id || '').toUpperCase();
    if (!id || !data.player_name || !teamId) throw new Error('رقم اللاعب واسمه والفريق مطلوبة.');
    if (!state.teams.some(function (team) { return team.id === teamId && active(team); })) throw new Error('الفريق غير موجود.');
    if (state.players.some(function (player) { return player.id === id; })) throw new Error('رقم اللاعب موجود.');
    const player = { id: id, player_name: String(data.player_name), team_id: teamId, image: data.image || '', position: data.position || 'لاعب', is_captain: false, is_vice_captain: false, active: true };
    state.players.push(player);
    return { player: player };
  }

  function demoUpdateCaptain(state, data) {
    requireDemoSession(data);
    const teamId = String(data.team_id || '').toUpperCase();
    const captainId = String(data.captain_id || '').toUpperCase();
    const viceId = String(data.vice_captain_id || '').toUpperCase();
    if (captainId && viceId && captainId === viceId) throw new Error('القائد ونائب القائد يجب أن يكونا لاعبين مختلفين.');
    state.players.forEach(function (player) {
      if (player.team_id === teamId) {
        player.is_captain = player.id === captainId;
        player.is_vice_captain = viceId ? player.id === viceId : false;
      }
    });
    return { team_id: teamId, captain_id: captainId, vice_captain_id: viceId };
  }

  function applyDemoPower(powerName, base, multiplier, currentFinalPoints, player, captainEligible) {
    let nextMultiplier = multiplier;
    let finalPoints = currentFinalPoints;
    if (powerName === 'Triple Captain') {
      if (!player || !captainEligible || !player.is_captain) throw new Error('القائد الثلاثي يحتاج حركة مؤهلة لقائد الفريق.');
      nextMultiplier = 3;
      finalPoints = base * nextMultiplier;
    }
    if (powerName === 'Double Points') {
      nextMultiplier *= 2;
      finalPoints = base * nextMultiplier;
    }
    if (powerName === 'Shield') finalPoints = Math.max(0, currentFinalPoints);
    if (powerName === 'Comeback Boost') {
      if (base <= 0) throw new Error('دفعة العودة تستخدم مع نقاط موجبة فقط.');
      nextMultiplier *= 1.5;
      finalPoints = base * nextMultiplier;
    }
    if (powerName === 'Golden Goal') {
      if (base <= 0) throw new Error('الهدف الذهبي يستخدم مع نقاط موجبة فقط.');
      finalPoints = currentFinalPoints + 10;
    }
    return { multiplier: round(nextMultiplier), finalPoints: round(finalPoints) };
  }

  function active(item) { return item.active === true || String(item.active).toLowerCase() === 'true' || String(item.active).toLowerCase() === 'active'; }
  function truthy(value) { return value === true || String(value).toLowerCase() === 'true' || String(value) === '1'; }
  function txActive(item) { return String(item.status || 'ACTIVE').toUpperCase() === 'ACTIVE'; }
  function round(value) { return Math.round(Number(value || 0) * 100) / 100; }
  function byDateDesc(a, b) { return new Date(b.created_at).getTime() - new Date(a.created_at).getTime(); }
  function mapBy(items, key) { return items.reduce(function (map, item) { map[item[key]] = item; return map; }, {}); }

  function teamTotals(teams, transactions) {
    const totals = {};
    teams.forEach(function (team) { totals[team.id] = 0; });
    transactions.forEach(function (transaction) { if (Object.prototype.hasOwnProperty.call(totals, transaction.team_id)) totals[transaction.team_id] = round(totals[transaction.team_id] + Number(transaction.final_points || 0)); });
    return totals;
  }

  function playerTotals(players, transactions) {
    const totals = {};
    players.forEach(function (player) { totals[player.id] = 0; });
    transactions.forEach(function (transaction) { if (transaction.player_id && Object.prototype.hasOwnProperty.call(totals, transaction.player_id)) totals[transaction.player_id] = round(totals[transaction.player_id] + Number(transaction.final_points || 0)); });
    return totals;
  }

  function rankTeams(teams, totals) {
    return teams.map(function (team) { return Object.assign({}, team, { total_points: round(totals[team.id] || 0) }); })
      .sort(function (a, b) { return Number(b.total_points) - Number(a.total_points) || String(a.team_name).localeCompare(String(b.team_name)); })
      .map(function (team, index) { return Object.assign({}, team, { rank: index + 1 }); });
  }

  function topPlayers(state, count) {
    const players = state.players.filter(active);
    const totals = playerTotals(players, state.transactions.filter(txActive));
    const teams = mapBy(state.teams, 'id');
    return players.map(function (player) {
      const team = teams[player.team_id] || {};
      return { id: player.id, player_name: player.player_name, team_id: player.team_id, team_name: team.team_name || '', team_color: team.color || '#F97316', image: player.image || '', position: player.position || '', total_points: round(totals[player.id] || 0), is_captain: !!player.is_captain, is_vice_captain: !!player.is_vice_captain };
    }).sort(function (a, b) { return Number(b.total_points) - Number(a.total_points); }).slice(0, count || 5);
  }

  function enrich(state, transactions, teamId, limit) {
    const teams = mapBy(state.teams, 'id');
    const players = mapBy(state.players, 'id');
    return transactions.filter(function (transaction) { return !teamId || transaction.team_id === teamId; }).sort(byDateDesc).slice(0, limit || 20).map(function (transaction) {
      const team = teams[transaction.team_id] || {};
      const player = players[transaction.player_id] || {};
      return Object.assign({}, transaction, { team_name: team.team_name || transaction.team_id, team_color: team.color || '#F97316', team_logo: team.logo || '', player_name: player.player_name || '', is_reversal: !!transaction.reversed_transaction_id });
    });
  }

  window.Remontada = {
    apiRequest: apiRequest,
    escapeHtml: escapeHtml,
    escapeAttribute: escapeAttribute,
    formatPoints: formatPoints,
    formatDateTime: formatDateTime,
    getPowerLabel: getPowerLabel,
    logoMarkup: logoMarkup,
    setStatus: setStatus,
    makeTransactionId: makeTransactionId,
    isDemoActive: isDemoActive,
    config: config
  };
})();
