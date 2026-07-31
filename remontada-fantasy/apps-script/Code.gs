const SCRIPT_PROPERTIES = PropertiesService.getScriptProperties();
const SPREADSHEET_ID_KEY = 'SPREADSHEET_ID';
const SESSION_TTL_SECONDS = 21600;
const POWER_UP_NAMES = ['Triple Captain', 'Double Points', 'Shield', 'Comeback Boost', 'Golden Goal'];
const SHEET_HEADERS = {
  Teams: ['id', 'team_name', 'color', 'logo', 'created_at', 'active'],
  Players: ['id', 'player_name', 'team_id', 'image', 'position', 'is_captain', 'is_vice_captain', 'active'],
  Transactions: ['id', 'created_at', 'team_id', 'player_id', 'base_points', 'multiplier', 'final_points', 'reason', 'activity', 'type', 'power_up', 'added_by', 'reversed_transaction_id', 'status', 'scoring_rule_id'],
  PowerUps: ['id', 'team_id', 'power_name', 'used', 'used_at', 'used_by'],
  Admins: ['id', 'username', 'pin', 'display_name', 'active'],
  ScoringRules: ['id', 'category', 'reason', 'default_points', 'applies_to', 'captain_eligible', 'active', 'description', 'display_order'],
  Settings: ['key', 'value']
};
const OPTIONAL_TRAILING_HEADERS = {
  Transactions: ['scoring_rule_id']
};

function doGet(e) { return handleRequest_('GET', e); }
function doPost(e) { return handleRequest_('POST', e); }

function handleRequest_(method, e) {
  try {
    const request = parseRequest_(e);
    const action = sanitizeText_(request.action, 60);
    if (!action) throw new Error('نوع الطلب غير محدد.');
    if (method === 'GET') {
      const actions = {
        getLeaderboard: getLeaderboard_,
        getTeams: getTeams_,
        getPlayers: getPlayers_,
        getTeamDetails: getTeamDetails_,
        getTransactions: getTransactions_,
        getPowerUps: getPowerUps_,
        getScoringRules: getScoringRules_,
        getDisplayMeta: getDisplayMeta_,
        login: login_
      };
      if (!actions[action]) throw new Error('نوع طلب القراءة غير مدعوم.');
      return json_(true, actions[action](request));
    }
    if (method === 'POST') {
      const actions = {
        addTransaction: addTransaction_,
        undoTransaction: undoTransaction_,
        usePowerUp: usePowerUp_,
        resetPowerUp: resetPowerUp_,
        createTeam: createTeam_,
        createPlayer: createPlayer_,
        updateCaptain: updateCaptain_
      };
      if (!actions[action]) throw new Error('نوع طلب الحفظ غير مدعوم.');
      return json_(true, actions[action](request));
    }
    throw new Error('طريقة الطلب غير مدعومة.');
  } catch (error) {
    return json_(false, null, error.message || String(error));
  }
}

function setupSheets() {
  const ss = getSpreadsheet_();
  Object.keys(SHEET_HEADERS).forEach(function (name) {
    const sheet = ss.getSheetByName(name) || ss.insertSheet(name);
    ensureHeaders_(sheet, SHEET_HEADERS[name]);
  });
  ensureDefaultSettings_();
  return 'تم تجهيز الجداول.';
}

function seedDemoData() {
  setupSheets();
  const now = new Date().toISOString();
  clearAndWrite_('Teams', [
    { id: 'T01', team_name: 'نسور الرجوع', color: '#F97316', logo: 'assets/logos/team-falcons.svg', created_at: now, active: true },
    { id: 'T02', team_name: 'أسود الملعب', color: '#FDB913', logo: 'assets/logos/team-lions.svg', created_at: now, active: true },
    { id: 'T03', team_name: 'صقور الإيمان', color: '#2DD4BF', logo: 'assets/logos/team-hawks.svg', created_at: now, active: true },
    { id: 'T04', team_name: 'نجوم الرسالة', color: '#60A5FA', logo: 'assets/logos/team-stars.svg', created_at: now, active: true }
  ]);
  clearAndWrite_('Players', [
    player_('P0101', 'مينا سامي', 'T01', 'قائد', true, false), player_('P0102', 'كيرلس عادل', 'T01', 'وسط', false, true), player_('P0103', 'يوسف وائل', 'T01', 'هجوم', false, false),
    player_('P0201', 'مارك جورج', 'T02', 'قائد', true, false), player_('P0202', 'أندرو فادي', 'T02', 'وسط', false, true), player_('P0203', 'جون مينا', 'T02', 'هجوم', false, false),
    player_('P0301', 'دانيال نبيل', 'T03', 'قائد', true, false), player_('P0302', 'شنودة مايكل', 'T03', 'وسط', false, true), player_('P0303', 'رامي أشرف', 'T03', 'هجوم', false, false),
    player_('P0401', 'بولس أمير', 'T04', 'قائد', true, false), player_('P0402', 'يوحنا سامح', 'T04', 'وسط', false, true), player_('P0403', 'كريم نبيل', 'T04', 'هجوم', false, false)
  ]);
  clearAndWrite_('Transactions', [
    tx_('TX-DEMO-001', 'T01', 'P0101', 8, 2, 16, 'تحدي افتتاحي', 'مسابقة جماعية', 'manual'),
    tx_('TX-DEMO-002', 'T02', 'P0203', 12, 1, 12, 'إجابة مميزة', 'فقرة كتابية', 'manual'),
    tx_('TX-DEMO-003', 'T03', 'P0302', 10, 1.5, 15, 'روح فريق', 'لعبة ملعب', 'manual'),
    tx_('TX-DEMO-004', 'T04', '', 18, 1, 18, 'فوز الفريق', 'دوري سريع', 'team'),
    tx_('TX-DEMO-005', 'T01', 'P0103', 7, 1, 7, 'هدف ذهبي', 'تحدي مهاري', 'manual'),
    tx_('TX-DEMO-006', 'T02', 'P0201', 6, 2, 12, 'قائد الفريق', 'أسئلة سرعة', 'manual'),
    tx_('TX-DEMO-007', 'T03', '', -3, 1, -3, 'مخالفة وقت', 'تنظيم', 'penalty'),
    tx_('TX-DEMO-008', 'T04', 'P0402', 6, 1.5, 9, 'مساندة قوية', 'نشاط خدمة', 'manual')
  ]);
  const powerRows = [];
  ['T01', 'T02', 'T03', 'T04'].forEach(function (teamId) {
    POWER_UP_NAMES.forEach(function (name) { powerRows.push({ id: teamId + '-' + slug_(name), team_id: teamId, power_name: name, used: false, used_at: '', used_by: '' }); });
  });
  clearAndWrite_('PowerUps', powerRows);
  clearAndWrite_('Admins', [
    { id: 'A01', username: 'admin', pin: '2026', display_name: 'مسؤول المؤتمر', active: true },
    { id: 'A02', username: 'score', pin: '1111', display_name: 'لجنة النقاط', active: true }
  ]);
  clearAndWrite_('Settings', defaultSettings_());
  seedScoringRules();
  return 'تم تجهيز بيانات تجربة. بيانات الدخول: admin / 2026.';
}

function seedScoringRules() {
  setupSheets();
  const existing = mapBy_(readRows_('ScoringRules'), 'id');
  let inserted = 0;
  scoringRulesSeed_().forEach(function (rule) {
    if (existing[rule.id]) return;
    appendObject_('ScoringRules', rule);
    inserted += 1;
  });
  return 'تم تجهيز قواعد النقاط. عدد القواعد الجديدة: ' + inserted;
}

function setSpreadsheetId(spreadsheetId) {
  const id = sanitizeText_(spreadsheetId, 140);
  if (!id) throw new Error('رقم ملف البيانات مطلوب.');
  SCRIPT_PROPERTIES.setProperty(SPREADSHEET_ID_KEY, id);
  return 'تم حفظ رقم ملف البيانات.';
}

function getLeaderboard_(params) {
  const data = readDatabase_();
  const teams = data.teams.filter(function (team) { return isActive_(team.active); });
  const transactions = data.transactions.filter(isActiveTransaction_);
  const totals = calculateTeamTotals_(teams, transactions);
  const latest = getLatestTransaction_(transactions);
  const previousTotals = copy_(totals);
  if (latest && Object.prototype.hasOwnProperty.call(previousTotals, latest.team_id)) previousTotals[latest.team_id] = round_(previousTotals[latest.team_id] - number_(latest.final_points));
  const currentRanks = rankTeams_(teams, totals);
  const previousRankMap = mapBy_(rankTeams_(teams, previousTotals), 'id');
  return {
    teams: currentRanks.map(function (team) {
      const previous = previousRankMap[team.id];
      return { id: team.id, team_name: team.team_name, color: team.color, logo: team.logo, total_points: team.total_points, rank: team.rank, movement: previous ? previous.rank - team.rank : 0, active: team.active };
    }),
    top_players: getTopPlayers_(data.players, data.teams, transactions, 5),
    recent_transactions: enrichTransactions_(transactions, data.teams, data.players, '', limit_(params.limit, 10, 50)),
    last_event_team_id: latest ? latest.team_id : '',
    generated_at: new Date().toISOString()
  };
}

function getTeams_() {
  return readRows_('Teams').filter(function (team) { return isActive_(team.active); });
}

function getPlayers_(params) {
  const teamId = sanitizeText_(params.team_id || '', 30).toUpperCase();
  return readRows_('Players').filter(function (player) { return isActive_(player.active) && (!teamId || player.team_id === teamId); });
}

function getTeamDetails_(params) {
  const teamId = sanitizeText_(params.team_id || params.id || '', 30).toUpperCase();
  if (!teamId) throw new Error('رقم الفريق مطلوب.');
  const data = readDatabase_();
  const team = data.teams.filter(function (item) { return item.id === teamId && isActive_(item.active); })[0];
  if (!team) throw new Error('الفريق غير موجود أو غير نشط.');
  const teams = data.teams.filter(function (item) { return isActive_(item.active); });
  const transactions = data.transactions.filter(isActiveTransaction_);
  const rankedTeam = mapBy_(rankTeams_(teams, calculateTeamTotals_(teams, transactions)), 'id')[teamId];
  const teamPlayers = data.players.filter(function (player) { return player.team_id === teamId && isActive_(player.active); });
  const playerTotals = calculatePlayerTotals_(teamPlayers, transactions);
  const players = teamPlayers.map(function (player) { return Object.assign({}, player, { total_points: round_(playerTotals[player.id] || 0) }); })
    .sort(function (a, b) { return number_(b.total_points) - number_(a.total_points) || String(a.player_name).localeCompare(String(b.player_name)); });
  return {
    team: Object.assign({}, team, { rank: rankedTeam ? rankedTeam.rank : null, total_points: rankedTeam ? rankedTeam.total_points : 0 }),
    captain: players.filter(function (player) { return isActive_(player.is_captain); })[0] || null,
    vice_captain: players.filter(function (player) { return isActive_(player.is_vice_captain); })[0] || null,
    players: players,
    power_ups: data.powerUps.filter(function (powerUp) { return powerUp.team_id === teamId; }),
    recent_transactions: enrichTransactions_(transactions, data.teams, data.players, teamId, limit_(params.limit, 12, 50)),
    generated_at: new Date().toISOString()
  };
}

function getTransactions_(params) {
  const teamId = sanitizeText_(params.team_id || '', 30).toUpperCase();
  const data = readDatabase_();
  return enrichTransactions_(data.transactions.filter(isActiveTransaction_), data.teams, data.players, teamId, limit_(params.limit, 20, 100));
}

function getPowerUps_(params) {
  const teamId = sanitizeText_(params.team_id || '', 30).toUpperCase();
  return readRows_('PowerUps').filter(function (powerUp) { return !teamId || powerUp.team_id === teamId; });
}

function getScoringRules_(params) {
  const category = sanitizeText_(params.category || '', 80);
  return readRows_('ScoringRules').filter(function (rule) {
    return isActive_(rule.active) && (!category || rule.category === category);
  }).map(normalizeScoringRule_).sort(function (a, b) {
    return number_(a.display_order) - number_(b.display_order) || String(a.reason).localeCompare(String(b.reason));
  });
}

function getDisplayMeta_() {
  const settings = settingsMap_(readRows_('Settings'));
  const defaults = settingsMap_(defaultSettings_());
  const merged = Object.assign({}, defaults, settings);
  return {
    current_day: merged.display_current_day || '',
    current_activity: merged.display_current_activity || '',
    next_activity: merged.display_next_activity || '',
    next_activity_at: merged.display_next_activity_at || '',
    current_challenge: merged.display_current_challenge || '',
    quotes: collectSettingsList_(merged, 'display_quote_', 8),
    ticker_messages: collectSettingsList_(merged, 'display_ticker_', 10),
    generated_at: new Date().toISOString()
  };
}

function login_(params) {
  const username = sanitizeText_(params.username || '', 60).toLowerCase();
  const pin = sanitizeText_(params.pin || '', 30);
  if (!username || !pin) throw new Error('اسم المستخدم والرقم السري مطلوبان.');
  const admin = readRows_('Admins').filter(function (item) { return String(item.username).toLowerCase() === username && String(item.pin) === pin && isActive_(item.active); })[0];
  if (!admin) throw new Error('بيانات الدخول غير صحيحة أو الحساب غير نشط.');
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  CacheService.getScriptCache().put('session_' + token, JSON.stringify({ id: admin.id, username: admin.username, display_name: admin.display_name }), SESSION_TTL_SECONDS);
  return { token: token, display_name: admin.display_name, expires_in_seconds: SESSION_TTL_SECONDS };
}

function addTransaction_(params) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const admin = requireAdmin_(params);
    const data = readDatabase_();
    const teamId = sanitizeText_(params.team_id || '', 30).toUpperCase();
    const playerInput = sanitizeText_(params.player_id || '', 30).toUpperCase();
    const playerId = playerInput === 'TEAM' ? '' : playerInput;
    const transactionId = sanitizeText_(params.transaction_id || params.id || generateId_('TX'), 80);
    const basePoints = number_(params.base_points !== undefined ? params.base_points : params.points);
    const reason = sanitizeText_(params.reason || '', 160);
    const activity = sanitizeText_(params.activity || '', 160);
    const type = sanitizeText_(params.type || (playerId ? 'manual' : 'team'), 60);
    const powerUp = sanitizeText_(params.power_up || '', 80);
    const scoringRuleId = sanitizeText_(params.scoring_rule_id || '', 30);
    const addedBy = sanitizeText_(params.added_by || admin.display_name || admin.username, 80);
    const captainEligible = boolean_(params.captain_eligible);
    const team = data.teams.filter(function (item) { return item.id === teamId && isActive_(item.active); })[0];
    if (!team) throw new Error('الفريق غير موجود أو غير نشط.');
    if (!transactionId) throw new Error('رقم الحركة مطلوب.');
    if (data.transactions.some(function (item) { return item.id === transactionId; })) throw new Error('هذه الحركة تم إرسالها من قبل.');
    if (!isFinite(basePoints) || basePoints === 0) throw new Error('النقاط يجب أن تكون رقما غير صفري.');
    if (!reason) throw new Error('سبب النقاط مطلوب.');
    if (!activity) throw new Error('النشاط مطلوب.');
    if (scoringRuleId) validateScoringRule_(scoringRuleId, reason);
    let player = null;
    if (playerId) {
      player = data.players.filter(function (item) { return item.id === playerId && item.team_id === teamId && isActive_(item.active); })[0];
      if (!player) throw new Error('اللاعب غير موجود داخل الفريق المحدد.');
    }
    let multiplier = 1;
    if (player && captainEligible) {
      if (isActive_(player.is_captain)) multiplier = 2;
      else if (isActive_(player.is_vice_captain)) multiplier = 1.5;
    }
    let finalPoints = basePoints * multiplier;
    let powerInfo = null;
    if (powerUp) {
      if (POWER_UP_NAMES.indexOf(powerUp) === -1) throw new Error('القدرة الخاصة غير صحيحة.');
      powerInfo = findPowerUpRow_(teamId, powerUp);
      if (!powerInfo) throw new Error('هذه القدرة الخاصة غير موجودة لهذا الفريق.');
      if (boolean_(powerInfo.row.used)) throw new Error('تم استخدام هذه القدرة الخاصة من قبل.');
      const effect = applyPowerUp_(powerUp, basePoints, multiplier, finalPoints, player, captainEligible);
      multiplier = effect.multiplier;
      finalPoints = effect.finalPoints;
    }
    const now = new Date().toISOString();
    const transaction = {
      id: transactionId,
      created_at: now,
      team_id: teamId,
      player_id: playerId,
      base_points: basePoints,
      multiplier: round_(multiplier),
      final_points: round_(finalPoints),
      reason: reason,
      activity: activity,
      type: type,
      power_up: powerUp,
      added_by: addedBy,
      reversed_transaction_id: '',
      status: 'ACTIVE',
      scoring_rule_id: scoringRuleId
    };
    appendObject_('Transactions', transaction);
    if (powerInfo) setPowerUpUsage_(powerInfo.sheet, powerInfo.rowNumber, true, now, addedBy);
    return { transaction: transaction };
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function undoTransaction_(params) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const admin = requireAdmin_(params);
    const data = readDatabase_();
    const targetId = sanitizeText_(params.transaction_id || params.id || '', 80);
    if (!targetId) throw new Error('رقم الحركة مطلوب للتراجع.');
    const target = data.transactions.filter(function (item) { return item.id === targetId && isActiveTransaction_(item); })[0];
    if (!target) throw new Error('الحركة النشطة غير موجودة.');
    if (String(target.type).toLowerCase() === 'undo') throw new Error('لا يمكن التراجع عن حركة تراجع من هنا.');
    const alreadyReversed = data.transactions.some(function (item) { return isActiveTransaction_(item) && item.reversed_transaction_id === targetId; });
    if (alreadyReversed) throw new Error('تم التراجع عن هذه الحركة بالفعل.');
    const transactionId = sanitizeText_(params.undo_transaction_id || generateId_('UNDO'), 80);
    if (data.transactions.some(function (item) { return item.id === transactionId; })) throw new Error('تم إرسال حركة التراجع من قبل.');
    const now = new Date().toISOString();
    const finalPoints = round_(-number_(target.final_points));
    const addedBy = sanitizeText_(params.added_by || admin.display_name || admin.username, 80);
    const transaction = {
      id: transactionId,
      created_at: now,
      team_id: target.team_id,
      player_id: target.player_id,
      base_points: finalPoints,
      multiplier: 1,
      final_points: finalPoints,
      reason: 'تراجع عن: ' + sanitizeText_(target.reason || target.id, 120),
      activity: sanitizeText_(target.activity || 'تراجع إداري', 120),
      type: 'undo',
      power_up: '',
      added_by: addedBy,
      reversed_transaction_id: target.id,
      status: 'ACTIVE',
      scoring_rule_id: ''
    };
    appendObject_('Transactions', transaction);
    return { transaction: transaction };
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function usePowerUp_(params) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const admin = requireAdmin_(params);
    const teamId = sanitizeText_(params.team_id || '', 30).toUpperCase();
    const powerName = sanitizeText_(params.power_name || params.power_up || '', 80);
    validateTeamExists_(teamId);
    if (POWER_UP_NAMES.indexOf(powerName) === -1) throw new Error('القدرة الخاصة غير صحيحة.');
    const powerInfo = findPowerUpRow_(teamId, powerName);
    if (!powerInfo) throw new Error('هذه القدرة الخاصة غير موجودة لهذا الفريق.');
    if (boolean_(powerInfo.row.used)) throw new Error('تم استخدام هذه القدرة الخاصة من قبل.');
    const now = new Date().toISOString();
    setPowerUpUsage_(powerInfo.sheet, powerInfo.rowNumber, true, now, admin.display_name || admin.username);
    return { team_id: teamId, power_name: powerName, used: true, used_at: now };
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function resetPowerUp_(params) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    requireAdmin_(params);
    const teamId = sanitizeText_(params.team_id || '', 30).toUpperCase();
    const powerName = sanitizeText_(params.power_name || params.power_up || '', 80);
    validateTeamExists_(teamId);
    if (POWER_UP_NAMES.indexOf(powerName) === -1) throw new Error('القدرة الخاصة غير صحيحة.');
    const powerInfo = findPowerUpRow_(teamId, powerName);
    if (!powerInfo) throw new Error('هذه القدرة الخاصة غير موجودة لهذا الفريق.');
    setPowerUpUsage_(powerInfo.sheet, powerInfo.rowNumber, false, '', '');
    return { team_id: teamId, power_name: powerName, used: false };
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function createTeam_(params) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    requireAdmin_(params);
    const id = sanitizeText_(params.id || params.team_id || generateShortId_('T'), 30).toUpperCase();
    const teamName = sanitizeText_(params.team_name || params.name || '', 100);
    const color = sanitizeColor_(params.color || '#F97316');
    const logo = sanitizeText_(params.logo || '', 240);
    if (!id || !teamName) throw new Error('رقم الفريق واسمه مطلوبان.');
    if (readRows_('Teams').some(function (item) { return item.id === id; })) throw new Error('رقم الفريق موجود من قبل.');
    const team = { id: id, team_name: teamName, color: color, logo: logo, created_at: new Date().toISOString(), active: true };
    appendObject_('Teams', team);
    POWER_UP_NAMES.forEach(function (name) { appendObject_('PowerUps', { id: id + '-' + slug_(name), team_id: id, power_name: name, used: false, used_at: '', used_by: '' }); });
    return { team: team };
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function createPlayer_(params) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    requireAdmin_(params);
    const id = sanitizeText_(params.id || params.player_id || generateShortId_('P'), 30).toUpperCase();
    const playerName = sanitizeText_(params.player_name || params.name || '', 100);
    const teamId = sanitizeText_(params.team_id || '', 30).toUpperCase();
    const image = sanitizeText_(params.image || '', 240);
    const position = sanitizeText_(params.position || 'لاعب', 60);
    if (!id || !playerName || !teamId) throw new Error('رقم اللاعب واسمه والفريق مطلوبة.');
    validateTeamExists_(teamId);
    if (readRows_('Players').some(function (item) { return item.id === id; })) throw new Error('رقم اللاعب موجود من قبل.');
    const player = { id: id, player_name: playerName, team_id: teamId, image: image, position: position, is_captain: false, is_vice_captain: false, active: true };
    appendObject_('Players', player);
    return { player: player };
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function updateCaptain_(params) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    requireAdmin_(params);
    const teamId = sanitizeText_(params.team_id || '', 30).toUpperCase();
    const captainId = sanitizeText_(params.captain_id || '', 30).toUpperCase();
    const viceId = sanitizeText_(params.vice_captain_id || '', 30).toUpperCase();
    if (!teamId || !captainId) throw new Error('الفريق والقائد مطلوبان.');
    if (viceId && captainId === viceId) throw new Error('القائد ونائب القائد يجب أن يكونا لاعبين مختلفين.');
    validateTeamExists_(teamId);
    const sheet = getSheet_('Players');
    const rows = readRowsWithMeta_('Players');
    const headers = headerMap_(sheet);
    const captain = rows.filter(function (item) { return item.row.id === captainId && item.row.team_id === teamId && isActive_(item.row.active); })[0];
    const vice = viceId ? rows.filter(function (item) { return item.row.id === viceId && item.row.team_id === teamId && isActive_(item.row.active); })[0] : null;
    if (!captain) throw new Error('القائد غير موجود داخل الفريق المحدد.');
    if (viceId && !vice) throw new Error('نائب القائد غير موجود داخل الفريق المحدد.');
    rows.forEach(function (item) {
      if (item.row.team_id === teamId) {
        sheet.getRange(item.rowNumber, headers.is_captain + 1).setValue(item.row.id === captainId);
        sheet.getRange(item.rowNumber, headers.is_vice_captain + 1).setValue(viceId ? item.row.id === viceId : false);
      }
    });
    return { team_id: teamId, captain_id: captainId, vice_captain_id: viceId };
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}
function applyPowerUp_(powerUp, basePoints, multiplier, currentFinalPoints, player, captainEligible) {
  let nextMultiplier = multiplier;
  let finalPoints = currentFinalPoints;
  if (powerUp === 'Triple Captain') {
    if (!player || !captainEligible || !isActive_(player.is_captain)) throw new Error('القائد الثلاثي يحتاج حركة مؤهلة لقائد الفريق.');
    nextMultiplier = 3;
    finalPoints = basePoints * nextMultiplier;
  }
  if (powerUp === 'Double Points') {
    nextMultiplier = nextMultiplier * 2;
    finalPoints = basePoints * nextMultiplier;
  }
  if (powerUp === 'Shield') finalPoints = Math.max(0, currentFinalPoints);
  if (powerUp === 'Comeback Boost') {
    if (basePoints <= 0) throw new Error('دفعة العودة تستخدم مع نقاط موجبة فقط.');
    nextMultiplier = nextMultiplier * 1.5;
    finalPoints = basePoints * nextMultiplier;
  }
  if (powerUp === 'Golden Goal') {
    if (basePoints <= 0) throw new Error('الهدف الذهبي يستخدم مع نقاط موجبة فقط.');
    finalPoints = currentFinalPoints + 10;
  }
  return { multiplier: round_(nextMultiplier), finalPoints: round_(finalPoints) };
}

function requireAdmin_(params) {
  const token = sanitizeText_(params.session_token || params.token || '', 160);
  if (!token) throw new Error('جلسة الإدارة غير موجودة. افتح صفحة تسجيل الدخول.');
  const raw = CacheService.getScriptCache().get('session_' + token);
  if (!raw) throw new Error('انتهت جلسة الإدارة. سجل الدخول مرة أخرى.');
  const session = JSON.parse(raw);
  const admin = readRows_('Admins').filter(function (item) { return item.id === session.id && isActive_(item.active); })[0];
  if (!admin) throw new Error('حساب الإدارة غير نشط.');
  return admin;
}

function validateTeamExists_(teamId) {
  const team = readRows_('Teams').filter(function (item) { return item.id === teamId && isActive_(item.active); })[0];
  if (!team) throw new Error('الفريق غير موجود أو غير نشط.');
  return team;
}

function readDatabase_() {
  return {
    teams: readRows_('Teams'),
    players: readRows_('Players'),
    transactions: readRows_('Transactions'),
    powerUps: readRows_('PowerUps'),
    admins: readRows_('Admins'),
    settings: readRows_('Settings')
  };
}

function calculateTeamTotals_(teams, transactions) {
  const totals = {};
  teams.forEach(function (team) { totals[team.id] = 0; });
  transactions.forEach(function (transaction) {
    if (Object.prototype.hasOwnProperty.call(totals, transaction.team_id)) totals[transaction.team_id] = round_(totals[transaction.team_id] + number_(transaction.final_points));
  });
  return totals;
}

function calculatePlayerTotals_(players, transactions) {
  const totals = {};
  players.forEach(function (player) { totals[player.id] = 0; });
  transactions.forEach(function (transaction) {
    if (transaction.player_id && Object.prototype.hasOwnProperty.call(totals, transaction.player_id)) totals[transaction.player_id] = round_(totals[transaction.player_id] + number_(transaction.final_points));
  });
  return totals;
}

function rankTeams_(teams, totals) {
  return teams.map(function (team) { return Object.assign({}, team, { total_points: round_(totals[team.id] || 0) }); })
    .sort(function (a, b) { return number_(b.total_points) - number_(a.total_points) || String(a.team_name).localeCompare(String(b.team_name)) || String(a.id).localeCompare(String(b.id)); })
    .map(function (team, index) { return Object.assign({}, team, { rank: index + 1 }); });
}

function getTopPlayers_(players, teams, transactions, count) {
  const activePlayers = players.filter(function (player) { return isActive_(player.active); });
  const totals = calculatePlayerTotals_(activePlayers, transactions);
  const teamMap = mapBy_(teams, 'id');
  return activePlayers.map(function (player) {
    const team = teamMap[player.team_id] || {};
    return { id: player.id, player_name: player.player_name, team_id: player.team_id, team_name: team.team_name || '', team_color: team.color || '#F97316', image: player.image || '', position: player.position || '', total_points: round_(totals[player.id] || 0), is_captain: isActive_(player.is_captain), is_vice_captain: isActive_(player.is_vice_captain) };
  }).sort(function (a, b) { return number_(b.total_points) - number_(a.total_points) || String(a.player_name).localeCompare(String(b.player_name)); }).slice(0, count || 5);
}

function enrichTransactions_(transactions, teams, players, teamId, limitCount) {
  const teamMap = mapBy_(teams, 'id');
  const playerMap = mapBy_(players, 'id');
  return transactions.filter(function (transaction) { return !teamId || transaction.team_id === teamId; })
    .sort(sortByCreatedDesc_).slice(0, limitCount).map(function (transaction) {
      const team = teamMap[transaction.team_id] || {};
      const player = playerMap[transaction.player_id] || {};
      return Object.assign({}, transaction, { team_name: team.team_name || transaction.team_id, team_color: team.color || '#F97316', team_logo: team.logo || '', player_name: player.player_name || '', is_reversal: !!transaction.reversed_transaction_id });
    });
}

function getLatestTransaction_(transactions) {
  return transactions.slice().sort(sortByCreatedDesc_)[0] || null;
}

function sortByCreatedDesc_(a, b) {
  return new Date(b.created_at).getTime() - new Date(a.created_at).getTime() || String(b.id).localeCompare(String(a.id));
}

function readRows_(sheetName) {
  return readRowsWithMeta_(sheetName).map(function (item) { return item.row; });
}

function readRowsWithMeta_(sheetName) {
  const sheet = getSheet_(sheetName);
  const values = sheet.getDataRange().getValues();
  const requiredHeaders = SHEET_HEADERS[sheetName];
  const currentHeaders = values[0] ? values[0].map(function (header) { return String(header).trim(); }) : [];
  assertHeadersMatch_(sheetName, currentHeaders, requiredHeaders);
  if (values.length < 2) return [];
  const headers = currentHeaders;
  const rows = [];
  for (let rowIndex = 1; rowIndex < values.length; rowIndex++) {
    const valuesRow = values[rowIndex];
    if (valuesRow.every(function (cell) { return cell === '' || cell === null; })) continue;
    const row = {};
    headers.forEach(function (header, columnIndex) { row[header] = normalizeCell_(valuesRow[columnIndex], header); });
    rows.push({ row: row, rowNumber: rowIndex + 1 });
  }
  return rows;
}

function appendObject_(sheetName, value) {
  const sheet = getSheet_(sheetName);
  const headers = SHEET_HEADERS[sheetName];
  ensureHeaders_(sheet, headers);
  const currentHeaders = sheet.getRange(1, 1, 1, headers.length).getValues()[0].map(function (header) { return String(header).trim(); });
  assertHeadersMatch_(sheetName, currentHeaders, headers);
  sheet.appendRow(headers.map(function (header) { return Object.prototype.hasOwnProperty.call(value, header) ? value[header] : ''; }));
}

function clearAndWrite_(sheetName, objects) {
  const sheet = getSheet_(sheetName);
  sheet.clearContents();
  ensureHeaders_(sheet, SHEET_HEADERS[sheetName]);
  if (!objects.length) return;
  const headers = SHEET_HEADERS[sheetName];
  const rows = objects.map(function (value) { return headers.map(function (header) { return Object.prototype.hasOwnProperty.call(value, header) ? value[header] : ''; }); });
  sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
}

function getSheet_(sheetName) {
  const sheet = getSpreadsheet_().getSheetByName(sheetName);
  if (!sheet) throw new Error('جدول مطلوب غير موجود. شغل تجهيز الجداول أولا.');
  return sheet;
}

function getSpreadsheet_() {
  const id = SCRIPT_PROPERTIES.getProperty(SPREADSHEET_ID_KEY);
  if (id) return SpreadsheetApp.openById(id);
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    SCRIPT_PROPERTIES.setProperty(SPREADSHEET_ID_KEY, active.getId());
    return active;
  }
  throw new Error('ملف البيانات غير مضبوط. افتح إعدادات السكربت وأضف رقم ملف البيانات.');
}

function ensureHeaders_(sheet, headers) {
  if (sheet.getMaxColumns() < headers.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.setFrozenRows(1);
}

function headerMap_(sheet) {
  const values = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const map = {};
  values.forEach(function (header, index) { map[String(header).trim()] = index; });
  return map;
}

function assertHeadersMatch_(sheetName, currentHeaders, requiredHeaders) {
  if (!requiredHeaders) throw new Error('شكل جدول غير معروف في قاعدة البيانات.');
  const optionalTrailing = OPTIONAL_TRAILING_HEADERS[sheetName] || [];
  const optionalStart = requiredHeaders.length - optionalTrailing.length;
  for (let index = 0; index < requiredHeaders.length; index++) {
    const isOptionalTrailing = index >= optionalStart && optionalTrailing.indexOf(requiredHeaders[index]) !== -1;
    if (isOptionalTrailing && !currentHeaders[index]) continue;
    if (currentHeaders[index] !== requiredHeaders[index]) {
      throw new Error('أعمدة قاعدة البيانات غير مطابقة للشكل المطلوب.');
    }
  }
}

function findPowerUpRow_(teamId, powerName) {
  const sheet = getSheet_('PowerUps');
  const rows = readRowsWithMeta_('PowerUps');
  return rows.filter(function (item) { return item.row.team_id === teamId && item.row.power_name === powerName; })
    .map(function (item) { return { sheet: sheet, row: item.row, rowNumber: item.rowNumber }; })[0] || null;
}

function setPowerUpUsage_(sheet, rowNumber, used, usedAt, usedBy) {
  const headers = headerMap_(sheet);
  sheet.getRange(rowNumber, headers.used + 1).setValue(used);
  sheet.getRange(rowNumber, headers.used_at + 1).setValue(usedAt || '');
  sheet.getRange(rowNumber, headers.used_by + 1).setValue(usedBy || '');
}

function ensureDefaultSettings_() {
  const existing = settingsMap_(readRows_('Settings'));
  defaultSettings_().forEach(function (setting) {
    if (!Object.prototype.hasOwnProperty.call(existing, setting.key)) {
      appendObject_('Settings', setting);
    }
  });
}

function defaultSettings_() {
  return [
    { key: 'event_name', value: 'ريمونتادا 2026' },
    { key: 'timezone', value: 'Africa/Cairo' },
    { key: 'display_current_day', value: 'اليوم الثاني' },
    { key: 'display_current_activity', value: 'المحاضرة الثانية' },
    { key: 'display_next_activity', value: 'النشاط التالي' },
    { key: 'display_next_activity_at', value: '' },
    { key: 'display_current_challenge', value: 'التحدي الحالي: العب بروح الفريق وارجع أقوى' },
    { key: 'display_quote_1', value: 'لست هنا صدفة... أنت جزء من خطة أعظم.' },
    { key: 'display_quote_2', value: 'ارجع إلى محبتك الأولى.' },
    { key: 'display_quote_3', value: 'كل سقوط بداية جديدة.' },
    { key: 'display_quote_4', value: 'الريمونتادا تبدأ من قرار واحد.' },
    { key: 'display_quote_5', value: 'الروح الواحدة تصنع فريقا لا ينهزم.' },
    { key: 'display_ticker_1', value: 'ريمونتادا 2026: كل سقوط بداية جديدة' },
    { key: 'display_ticker_2', value: 'العودة تبدأ من هنا' },
    { key: 'display_ticker_3', value: 'العب بروح الفريق' }
  ];
}

function settingsMap_(rows) {
  const map = {};
  rows.forEach(function (row) {
    const key = sanitizeText_(row.key || '', 80);
    if (key) map[key] = sanitizeText_(row.value || '', 500);
  });
  return map;
}

function collectSettingsList_(settings, prefix, count) {
  const values = [];
  for (let index = 1; index <= count; index++) {
    const value = sanitizeText_(settings[prefix + index] || '', 500);
    if (value) values.push(value);
  }
  return values;
}

function scoringRulesSeed_() {
  return [
    scoringRule_('SR001', 'الحياة الروحية', 'حضور القداس كامل', 25, 'الفرد', false, '', 1),
    scoringRule_('SR002', 'الحياة الروحية', 'حضور التسبحة', 20, 'الفرد', false, '', 2),
    scoringRule_('SR003', 'الحياة الروحية', 'حضور صلاة باكر أو العشية', 15, 'الفرد', false, '', 3),
    scoringRule_('SR004', 'الحياة الروحية', 'الالتزام أثناء الصلاة بدون تشتيت', 10, 'الفرد', false, '', 4),
    scoringRule_('SR005', 'المحاضرات', 'إجابة صحيحة', 10, 'الفرد', true, '', 5),
    scoringRule_('SR006', 'المحاضرات', 'أول إجابة صحيحة', 15, 'الفرد', true, '', 6),
    scoringRule_('SR007', 'المحاضرات', 'مشاركة أو سؤال مميز', 10, 'الفرد', true, '', 7),
    scoringRule_('SR008', 'المحاضرات', 'حفظ آية أو اقتباس', 15, 'الفرد', true, '', 8),
    scoringRule_('SR009', 'المشاركة', 'المشاركة في ورشة أو عمل جماعي', 15, 'الفرد', true, '', 9),
    scoringRule_('SR010', 'المشاركة', 'قيادة المجموعة أو عرض الفكرة', 20, 'الفرد', true, '', 10),
    scoringRule_('SR011', 'الأنشطة', 'الفوز في نشاط', 30, 'الفريق', false, '', 11),
    scoringRule_('SR012', 'الأنشطة', 'المركز الثاني', 20, 'الفريق', false, '', 12),
    scoringRule_('SR013', 'الأنشطة', 'اللعب بروح رياضية', 10, 'الفريق', false, '', 13),
    scoringRule_('SR014', 'الالتزام', 'الحضور في المعاد', 10, 'الفرد', false, '', 14),
    scoringRule_('SR015', 'الالتزام', 'الفريق كامل حاضر قبل الموعد', 20, 'الفريق', false, '', 15),
    scoringRule_('SR016', 'النظام', 'نظافة الغرفة', 20, 'الفريق', false, '', 16),
    scoringRule_('SR017', 'النظام', 'نظافة مكان النشاط', 10, 'الفريق', false, '', 17),
    scoringRule_('SR018', 'الروح', 'مساعدة فريق آخر', 15, 'الفريق', false, '', 18),
    scoringRule_('SR019', 'الروح', 'تشجيع إيجابي', 10, 'الفريق', false, '', 19)
  ];
}

function scoringRule_(id, category, reason, points, appliesTo, captainEligible, description, order) {
  return {
    id: id,
    category: category,
    reason: reason,
    default_points: points,
    applies_to: appliesTo,
    captain_eligible: captainEligible,
    active: true,
    description: description || '',
    display_order: order
  };
}

function normalizeScoringRule_(rule) {
  return {
    id: sanitizeText_(rule.id || '', 30),
    category: sanitizeText_(rule.category || '', 80),
    reason: sanitizeText_(rule.reason || '', 160),
    default_points: number_(rule.default_points),
    applies_to: sanitizeText_(rule.applies_to || '', 30),
    captain_eligible: boolean_(rule.captain_eligible),
    active: isActive_(rule.active),
    description: sanitizeText_(rule.description || '', 240),
    display_order: number_(rule.display_order)
  };
}

function validateScoringRule_(scoringRuleId, reason) {
  const rule = readRows_('ScoringRules').filter(function (item) {
    return item.id === scoringRuleId && isActive_(item.active);
  })[0];
  if (!rule) throw new Error('قاعدة النقاط غير موجودة أو غير نشطة.');
  if (reason && sanitizeText_(rule.reason || '', 160) !== reason) throw new Error('سبب النقاط لا يطابق قاعدة النقاط المختارة.');
  return normalizeScoringRule_(rule);
}

function player_(id, name, teamId, position, captain, vice) {
  return { id: id, player_name: name, team_id: teamId, image: '', position: position, is_captain: captain, is_vice_captain: vice, active: true };
}

function tx_(id, teamId, playerId, base, multiplier, finalPoints, reason, activity, type) {
  return { id: id, created_at: new Date(Date.now() - Math.floor(Math.random() * 3600000)).toISOString(), team_id: teamId, player_id: playerId, base_points: base, multiplier: multiplier, final_points: finalPoints, reason: reason, activity: activity, type: type, power_up: '', added_by: 'النظام', reversed_transaction_id: '', status: 'ACTIVE', scoring_rule_id: '' };
}

function parseRequest_(e) {
  const params = Object.assign({}, (e && e.parameter) || {});
  if (params.payload) {
    try {
      const payload = JSON.parse(params.payload);
      Object.keys(payload).forEach(function (key) { params[key] = payload[key]; });
    } catch (error) {
      throw new Error('بيانات الطلب غير صالحة.');
    }
  } else if (e && e.postData && e.postData.contents && e.postData.type === 'application/json') {
    try {
      const payload = JSON.parse(e.postData.contents);
      Object.keys(payload).forEach(function (key) { params[key] = payload[key]; });
    } catch (error) {
      throw new Error('محتوى الطلب غير صالح.');
    }
  }
  return params;
}

function json_(success, data, error) {
  return ContentService.createTextOutput(JSON.stringify({ success: !!success, data: data || null, error: error || null })).setMimeType(ContentService.MimeType.JSON);
}

function normalizeCell_(value, header) {
  if (value instanceof Date) return value.toISOString();
  if (isIdHeader_(header)) return String(value === undefined || value === null ? '' : value).trim();
  if (typeof value === 'string') return value.trim();
  return value;
}

function isIdHeader_(header) {
  return ['id', 'team_id', 'player_id', 'reversed_transaction_id'].indexOf(String(header || '').trim()) !== -1;
}

function isActive_(value) {
  if (value === true) return true;
  const text = String(value).trim().toLowerCase();
  return text === 'true' || text === '1' || text === 'yes' || text === 'active';
}

function isActiveTransaction_(transaction) {
  const status = String(transaction.status || 'ACTIVE').trim().toLowerCase();
  return status === 'active' || status === 'ok' || status === 'true';
}

function boolean_(value) {
  if (value === true) return true;
  const text = String(value || '').trim().toLowerCase();
  return text === 'true' || text === '1' || text === 'yes' || text === 'on';
}

function number_(value) {
  const output = Number(value);
  return isFinite(output) ? output : 0;
}

function round_(value) {
  return Math.round(number_(value) * 100) / 100;
}

function sanitizeText_(value, maxLength) {
  return String(value === undefined || value === null ? '' : value).replace(/[<>]/g, '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLength || 200);
}

function sanitizeColor_(value) {
  const color = sanitizeText_(value, 20);
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#F97316';
}

function mapBy_(items, key) {
  const map = {};
  items.forEach(function (item) { map[item[key]] = item; });
  return map;
}

function copy_(value) {
  return JSON.parse(JSON.stringify(value));
}

function limit_(value, fallback, max) {
  const output = parseInt(value, 10);
  return !isFinite(output) || output <= 0 ? fallback : Math.min(output, max);
}

function generateId_(prefix) {
  return prefix + '-' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMddHHmmss') + '-' + Utilities.getUuid().slice(0, 8).toUpperCase();
}

function generateShortId_(prefix) {
  return prefix + Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase();
}

function slug_(value) {
  return String(value).toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '');
}
