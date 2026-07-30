const SCRIPT_PROPERTIES = PropertiesService.getScriptProperties();
const SPREADSHEET_ID_KEY = 'SPREADSHEET_ID';
const SESSION_TTL_SECONDS = 21600;
const POWER_UP_NAMES = ['Triple Captain', 'Double Points', 'Shield', 'Comeback Boost', 'Golden Goal'];
const SHEET_HEADERS = {
  Teams: ['id', 'team_name', 'color', 'logo', 'created_at', 'active'],
  Players: ['id', 'player_name', 'team_id', 'image', 'position', 'is_captain', 'is_vice_captain', 'active'],
  Transactions: ['id', 'created_at', 'team_id', 'player_id', 'base_points', 'multiplier', 'final_points', 'reason', 'activity', 'type', 'power_up', 'added_by', 'reversed_transaction_id', 'status'],
  PowerUps: ['id', 'team_id', 'power_name', 'used', 'used_at', 'used_by'],
  Admins: ['id', 'username', 'pin', 'display_name', 'active'],
  Settings: ['key', 'value']
};

function doGet(e) { return handleRequest_('GET', e); }
function doPost(e) { return handleRequest_('POST', e); }

function handleRequest_(method, e) {
  try {
    const request = parseRequest_(e);
    const action = sanitizeText_(request.action, 60);
    if (!action) throw new Error('Missing action.');
    if (method === 'GET') {
      const actions = {
        getLeaderboard: getLeaderboard_,
        getTeams: getTeams_,
        getPlayers: getPlayers_,
        getTeamDetails: getTeamDetails_,
        getTransactions: getTransactions_,
        getPowerUps: getPowerUps_,
        getDisplayMeta: getDisplayMeta_,
        login: login_
      };
      if (!actions[action]) throw new Error('Unsupported GET action: ' + action);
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
      if (!actions[action]) throw new Error('Unsupported POST action: ' + action);
      return json_(true, actions[action](request));
    }
    throw new Error('Unsupported HTTP method.');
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
  return 'Sheets are ready.';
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
  return 'Demo data seeded. Login with username admin and PIN 2026.';
}

function setSpreadsheetId(spreadsheetId) {
  const id = sanitizeText_(spreadsheetId, 140);
  if (!id) throw new Error('Spreadsheet ID is required.');
  SCRIPT_PROPERTIES.setProperty(SPREADSHEET_ID_KEY, id);
  return 'Spreadsheet ID saved.';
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
  if (!teamId) throw new Error('Team ID is required.');
  const data = readDatabase_();
  const team = data.teams.filter(function (item) { return item.id === teamId && isActive_(item.active); })[0];
  if (!team) throw new Error('Team not found or inactive.');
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
  if (!username || !pin) throw new Error('Username and PIN are required.');
  const admin = readRows_('Admins').filter(function (item) { return String(item.username).toLowerCase() === username && String(item.pin) === pin && isActive_(item.active); })[0];
  if (!admin) throw new Error('Invalid username, PIN, or inactive admin.');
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
    const addedBy = sanitizeText_(params.added_by || admin.display_name || admin.username, 80);
    const captainEligible = boolean_(params.captain_eligible);
    const team = data.teams.filter(function (item) { return item.id === teamId && isActive_(item.active); })[0];
    if (!team) throw new Error('Invalid or inactive team ID.');
    if (!transactionId) throw new Error('Transaction ID is required.');
    if (data.transactions.some(function (item) { return item.id === transactionId; })) throw new Error('Duplicate transaction ID rejected.');
    if (!isFinite(basePoints) || basePoints === 0) throw new Error('Points must be a non-zero number.');
    if (!reason) throw new Error('Scoring reason is required.');
    if (!activity) throw new Error('Activity is required.');
    let player = null;
    if (playerId) {
      player = data.players.filter(function (item) { return item.id === playerId && item.team_id === teamId && isActive_(item.active); })[0];
      if (!player) throw new Error('Invalid player ID for the selected team.');
    }
    let multiplier = 1;
    if (player && captainEligible) {
      if (isActive_(player.is_captain)) multiplier = 2;
      else if (isActive_(player.is_vice_captain)) multiplier = 1.5;
    }
    let finalPoints = basePoints * multiplier;
    let powerInfo = null;
    if (powerUp) {
      if (POWER_UP_NAMES.indexOf(powerUp) === -1) throw new Error('Invalid power-up.');
      powerInfo = findPowerUpRow_(teamId, powerUp);
      if (!powerInfo) throw new Error('Power-up does not exist for this team.');
      if (boolean_(powerInfo.row.used)) throw new Error('This power-up has already been used.');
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
      status: 'ACTIVE'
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
    if (!targetId) throw new Error('Transaction ID is required for undo.');
    const target = data.transactions.filter(function (item) { return item.id === targetId && isActiveTransaction_(item); })[0];
    if (!target) throw new Error('Active transaction not found.');
    if (String(target.type).toLowerCase() === 'undo') throw new Error('Undo transactions cannot be undone from this action.');
    const alreadyReversed = data.transactions.some(function (item) { return isActiveTransaction_(item) && item.reversed_transaction_id === targetId; });
    if (alreadyReversed) throw new Error('This transaction has already been reversed.');
    const transactionId = sanitizeText_(params.undo_transaction_id || generateId_('UNDO'), 80);
    if (data.transactions.some(function (item) { return item.id === transactionId; })) throw new Error('Duplicate undo transaction ID rejected.');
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
      status: 'ACTIVE'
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
    if (POWER_UP_NAMES.indexOf(powerName) === -1) throw new Error('Invalid power-up.');
    const powerInfo = findPowerUpRow_(teamId, powerName);
    if (!powerInfo) throw new Error('Power-up does not exist for this team.');
    if (boolean_(powerInfo.row.used)) throw new Error('This power-up has already been used.');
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
    if (POWER_UP_NAMES.indexOf(powerName) === -1) throw new Error('Invalid power-up.');
    const powerInfo = findPowerUpRow_(teamId, powerName);
    if (!powerInfo) throw new Error('Power-up does not exist for this team.');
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
    if (!id || !teamName) throw new Error('Team ID and name are required.');
    if (readRows_('Teams').some(function (item) { return item.id === id; })) throw new Error('Team ID already exists.');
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
    if (!id || !playerName || !teamId) throw new Error('Player ID, player name, and team ID are required.');
    validateTeamExists_(teamId);
    if (readRows_('Players').some(function (item) { return item.id === id; })) throw new Error('Player ID already exists.');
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
    if (!teamId || !captainId) throw new Error('Team ID and captain ID are required.');
    if (viceId && captainId === viceId) throw new Error('Captain and vice captain must be different players.');
    validateTeamExists_(teamId);
    const sheet = getSheet_('Players');
    const rows = readRowsWithMeta_('Players');
    const headers = headerMap_(sheet);
    const captain = rows.filter(function (item) { return item.row.id === captainId && item.row.team_id === teamId && isActive_(item.row.active); })[0];
    const vice = viceId ? rows.filter(function (item) { return item.row.id === viceId && item.row.team_id === teamId && isActive_(item.row.active); })[0] : null;
    if (!captain) throw new Error('Captain player not found in selected team.');
    if (viceId && !vice) throw new Error('Vice captain player not found in selected team.');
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
    if (!player || !captainEligible || !isActive_(player.is_captain)) throw new Error('Triple Captain requires a captain-eligible transaction for the captain.');
    nextMultiplier = 3;
    finalPoints = basePoints * nextMultiplier;
  }
  if (powerUp === 'Double Points') {
    nextMultiplier = nextMultiplier * 2;
    finalPoints = basePoints * nextMultiplier;
  }
  if (powerUp === 'Shield') finalPoints = Math.max(0, currentFinalPoints);
  if (powerUp === 'Comeback Boost') {
    if (basePoints <= 0) throw new Error('Comeback Boost can only be used with positive points.');
    nextMultiplier = nextMultiplier * 1.5;
    finalPoints = basePoints * nextMultiplier;
  }
  if (powerUp === 'Golden Goal') {
    if (basePoints <= 0) throw new Error('Golden Goal can only be used with positive points.');
    finalPoints = currentFinalPoints + 10;
  }
  return { multiplier: round_(nextMultiplier), finalPoints: round_(finalPoints) };
}

function requireAdmin_(params) {
  const token = sanitizeText_(params.session_token || params.token || '', 160);
  if (!token) throw new Error('Admin session token is required.');
  const raw = CacheService.getScriptCache().get('session_' + token);
  if (!raw) throw new Error('Admin session expired. Please login again.');
  const session = JSON.parse(raw);
  const admin = readRows_('Admins').filter(function (item) { return item.id === session.id && isActive_(item.active); })[0];
  if (!admin) throw new Error('Inactive admin rejected.');
  return admin;
}

function validateTeamExists_(teamId) {
  const team = readRows_('Teams').filter(function (item) { return item.id === teamId && isActive_(item.active); })[0];
  if (!team) throw new Error('Invalid or inactive team ID.');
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
  if (!sheet) throw new Error('Missing sheet: ' + sheetName + '. Run setupSheets() first.');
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
  throw new Error('Spreadsheet ID is not set. Add SPREADSHEET_ID in Script Properties.');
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
  if (!requiredHeaders) throw new Error('Unknown sheet contract: ' + sheetName);
  for (let index = 0; index < requiredHeaders.length; index++) {
    if (currentHeaders[index] !== requiredHeaders[index]) {
      throw new Error('Invalid headers in sheet ' + sheetName + '. Expected: ' + requiredHeaders.join(', '));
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
    { key: 'event_name', value: 'Remontada Fantasy 2026' },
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

function player_(id, name, teamId, position, captain, vice) {
  return { id: id, player_name: name, team_id: teamId, image: '', position: position, is_captain: captain, is_vice_captain: vice, active: true };
}

function tx_(id, teamId, playerId, base, multiplier, finalPoints, reason, activity, type) {
  return { id: id, created_at: new Date(Date.now() - Math.floor(Math.random() * 3600000)).toISOString(), team_id: teamId, player_id: playerId, base_points: base, multiplier: multiplier, final_points: finalPoints, reason: reason, activity: activity, type: type, power_up: '', added_by: 'النظام', reversed_transaction_id: '', status: 'ACTIVE' };
}

function parseRequest_(e) {
  const params = Object.assign({}, (e && e.parameter) || {});
  if (params.payload) {
    try {
      const payload = JSON.parse(params.payload);
      Object.keys(payload).forEach(function (key) { params[key] = payload[key]; });
    } catch (error) {
      throw new Error('Invalid payload JSON.');
    }
  } else if (e && e.postData && e.postData.contents && e.postData.type === 'application/json') {
    try {
      const payload = JSON.parse(e.postData.contents);
      Object.keys(payload).forEach(function (key) { params[key] = payload[key]; });
    } catch (error) {
      throw new Error('Invalid JSON body.');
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
