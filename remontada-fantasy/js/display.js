(function () {
  'use strict';

  const state = {
    firstLoad: true,
    loading: false,
    lastEventId: '',
    previousRanks: {},
    previousPoints: {},
    latestData: null,
    displayMeta: {},
    scoringRules: [],
    players: [],
    playerIndex: 0,
    insightIndex: 0,
    overlayBusy: false,
    overlayQueue: [],
    timers: []
  };

  const achievements = ['Player Of The Day', 'Comeback Player', 'Captain Of The Day', 'Quiz Master', 'Team Spirit Leader'];

  const soundHooks = {
    goal: function () {},
    powerUp: function () {},
    remontada: function () {},
    rankingChange: function () {}
  };

  document.addEventListener('DOMContentLoaded', function () {
    if (document.body.dataset.page !== 'display') return;
    initDisplay();
  });

  function initDisplay() {
    loadDisplay();
    initClock();
    state.timers.push(window.setInterval(loadDisplay, window.Remontada.config.DISPLAY_REFRESH_MS || 5000));
    state.timers.push(window.setInterval(renderTopPlayerPanel, 10000));
    state.timers.push(window.setInterval(renderInsightStage, 6000));
    state.timers.push(window.setInterval(showIdleQuote, 30000));
    window.addEventListener('beforeunload', cleanupTimers, { once: true });
  }

  async function loadDisplay() {
    if (state.loading) return;
    state.loading = true;
    try {
      const responses = await Promise.all([
        window.Remontada.apiRequest('getLeaderboard', { method: 'GET', data: { limit: 14 } }),
        window.Remontada.apiRequest('getPlayers', { method: 'GET' }),
        window.Remontada.apiRequest('getDisplayMeta', { method: 'GET' }),
        window.Remontada.apiRequest('getScoringRules', { method: 'GET' }).catch(function () { return { data: [] }; })
      ]);
      const data = responses[0].data || {};
      state.players = responses[1].data || [];
      state.displayMeta = responses[2].data || {};
      state.scoringRules = responses[3].data || [];
      state.latestData = data;
      renderRankingCards(data.teams || [], data.recent_transactions || []);
      evaluateSpecialMoments(data);
      renderLiveFeed(data.recent_transactions || []);
      renderTicker(data);
      renderTopPlayerPanel(false);
      renderInsightStage(false);
      updateLastUpdated(data.generated_at);
      rememberState(data);
      state.firstLoad = false;
    } catch (error) {
      renderError(error.message || 'تعذر تحميل شاشة العرض.');
    } finally {
      state.loading = false;
    }
  }

  function initClock() {
    updateClock();
    state.timers.push(window.setInterval(updateClock, 1000));
  }

  function updateClock() {
    const eventConfig = state.displayMeta || {};
    setText('[data-current-day]', eventConfig.current_day || '...');
    setText('[data-current-activity]', eventConfig.current_activity || '...');
    setText('[data-next-label]', eventConfig.next_activity || 'النشاط التالي');
    const now = new Date();
    setText('[data-current-time]', new Intl.DateTimeFormat('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(now));
    setText('[data-countdown]', 'Starts in ' + formatCountdown(getNextActivityTime(eventConfig.next_activity_at, now) - now));
  }

  function getNextActivityTime(nextActivityAt, now) {
    if (nextActivityAt) {
      const configured = new Date(nextActivityAt);
      if (!Number.isNaN(configured.getTime()) && configured > now) return configured;
    }
    const next = new Date(now);
    const minutes = now.getMinutes();
    if (minutes < 30) next.setMinutes(30, 0, 0);
    else {
      next.setHours(next.getHours() + 1);
      next.setMinutes(0, 0, 0);
    }
    return next;
  }

  function formatCountdown(milliseconds) {
    const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
  }

  function renderRankingCards(teams, transactions) {
    const board = document.querySelector('[data-display-board]');
    if (!board) return;
    if (!teams.length) {
      board.innerHTML = '<div class="display-empty">لا توجد فرق نشطة للعرض الآن.</div>';
      return;
    }

    board.classList.toggle('compact', teams.length > 6);
    board.classList.toggle('dense', teams.length > 8);
    const previousRects = captureRects(board);
    const leaderPoints = Math.max.apply(null, teams.map(function (team) { return Number(team.total_points || 0); }).concat([1]));
    const transactionByTeam = latestTransactionMap(transactions);

    board.innerHTML = teams.map(function (team) {
      const lastTransaction = transactionByTeam[team.id];
      const previousPoints = Number(state.previousPoints[team.id]);
      const pointsChanged = Number.isFinite(previousPoints) && previousPoints !== Number(team.total_points || 0);
      const rankChanged = Number(team.movement || 0) !== 0;
      const captain = getCaptainName(team.id);
      const streak = getTeamStreak(team.id, transactions);
      const progress = Math.max(0, Math.min(100, Math.round((Number(team.total_points || 0) / leaderPoints) * 100)));
      return '<article class="team-card rank-' + window.Remontada.escapeAttribute(team.rank) + ' ' + (rankChanged || pointsChanged ? 'rank-changed' : '') + '" data-team-id="' + window.Remontada.escapeAttribute(team.id) + '" data-points-value="' + window.Remontada.escapeAttribute(team.total_points) + '">' +
        '<div class="rank-number">' + window.Remontada.escapeHtml(team.rank) + '</div>' +
        renderTeamLogo(team) +
        '<div class="team-card-main"><strong>' + window.Remontada.escapeHtml(team.team_name) + '</strong>' +
          '<div class="captain-line"><span class="captain-icon">C</span><span>' + window.Remontada.escapeHtml(captain || 'القائد غير محدد') + '</span></div>' +
          '<div class="badge-row">' + renderBadges(team, streak, transactions) + '</div></div>' +
        '<div class="points-module"><strong data-points>' + window.Remontada.formatPoints(team.total_points) + '</strong><span>نقطة مباشرة</span></div>' +
        '<div class="trend-module">' + renderTrend(team.movement) + '<progress class="team-progress" max="100" value="' + progress + '"></progress></div>' +
        '<div class="last-activity"><span>آخر نشاط</span><strong>' + window.Remontada.escapeHtml(lastTransaction ? lastTransaction.activity : 'لم يسجل بعد') + '</strong></div>' +
      '</article>';
    }).join('');

    animateCardMovement(board, previousRects);
    animateChangedScores(board, teams);
  }

  function renderTeamLogo(team) {
    if (team.logo) return '<img class="card-logo" src="' + window.Remontada.escapeAttribute(team.logo) + '" alt="' + window.Remontada.escapeAttribute(team.team_name) + '">';
    return '<span class="card-logo logo-fallback">' + window.Remontada.escapeHtml(initials(team.team_name)) + '</span>';
  }

  function renderTrend(movementValue) {
    const movement = Number(movementValue || 0);
    if (movement > 0) return '<div class="trend-pill up"><span class="trend-arrow"></span><span>صعود +' + window.Remontada.escapeHtml(movement) + '</span></div>';
    if (movement < 0) return '<div class="trend-pill down"><span class="trend-arrow"></span><span>هبوط ' + window.Remontada.escapeHtml(Math.abs(movement)) + '</span></div>';
    return '<div class="trend-pill stable"><span class="trend-arrow"></span><span>ثابت</span></div>';
  }

  function renderBadges(team, streak, transactions) {
    const badges = [];
    if (team.rank <= 3) badges.push({ text: 'Elite Zone', className: 'gold' });
    if (streak >= 2) badges.push({ text: 'On Fire', className: 'orange' });
    if (Number(team.movement || 0) >= 2) badges.push({ text: 'Fast Climber', className: 'green' });
    if (isFairPlay(team.id, transactions)) badges.push({ text: 'Fair Play', className: 'green' });
    if (hasTeamSpirit(team.id, transactions)) badges.push({ text: 'Team Spirit', className: 'gold' });
    if (!badges.length) badges.push({ text: 'Ready', className: '' });
    return badges.slice(0, 3).map(function (badge) {
      return '<span class="team-badge ' + window.Remontada.escapeAttribute(badge.className) + '">' + window.Remontada.escapeHtml(badge.text) + '</span>';
    }).join('');
  }

  function getCaptainName(teamId) {
    const captain = state.players.filter(function (player) {
      return player.team_id === teamId && truthy(player.is_captain) && truthy(player.active);
    })[0];
    return captain ? captain.player_name : '';
  }

  function getTeamStreak(teamId, transactions) {
    let streak = 0;
    transactions.filter(function (transaction) { return transaction.team_id === teamId; }).some(function (transaction) {
      if (Number(transaction.final_points || 0) > 0) {
        streak += 1;
        return false;
      }
      return true;
    });
    return streak;
  }

  function isFairPlay(teamId, transactions) {
    return transactions.filter(function (transaction) { return transaction.team_id === teamId; }).every(function (transaction) {
      return Number(transaction.final_points || 0) >= 0;
    });
  }

  function hasTeamSpirit(teamId, transactions) {
    return transactions.filter(function (transaction) { return transaction.team_id === teamId; }).some(function (transaction) {
      const text = String(transaction.reason || '') + ' ' + String(transaction.activity || '');
      return /روح|خدمة|Team Spirit/i.test(text);
    });
  }

  function latestTransactionMap(transactions) {
    return transactions.reduce(function (map, transaction) {
      if (!map[transaction.team_id]) map[transaction.team_id] = transaction;
      return map;
    }, {});
  }

  function captureRects(board) {
    const rects = {};
    board.querySelectorAll('[data-team-id]').forEach(function (card) {
      rects[card.dataset.teamId] = card.getBoundingClientRect();
    });
    return rects;
  }

  function animateCardMovement(board, previousRects) {
    window.requestAnimationFrame(function () {
      board.querySelectorAll('[data-team-id]').forEach(function (card) {
        const previous = previousRects[card.dataset.teamId];
        if (!previous || !card.animate) return;
        const current = card.getBoundingClientRect();
        const dx = previous.left - current.left;
        const dy = previous.top - current.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
        card.animate([
          { transform: 'translate3d(' + dx + 'px, ' + dy + 'px, 0)' },
          { transform: 'translate3d(0, 0, 0)' }
        ], { duration: 650, easing: 'cubic-bezier(.2,.8,.2,1)' });
      });
    });
  }

  function animateChangedScores(board, teams) {
    teams.forEach(function (team) {
      const previous = Number(state.previousPoints[team.id]);
      const next = Number(team.total_points || 0);
      const card = board.querySelector('[data-team-id="' + cssEscape(team.id) + '"]');
      if (!card) return;
      const pointNode = card.querySelector('[data-points]');
      if (!Number.isFinite(previous) || previous === next) {
        if (pointNode) pointNode.textContent = window.Remontada.formatPoints(next);
        return;
      }
      animateNumber(pointNode, previous, next, 780);
      showScoreFloat(card, next - previous);
      if (next > previous) soundHooks.goal();
    });
  }

  function animateNumber(node, from, to, duration) {
    if (!node) return;
    const start = performance.now();
    function step(now) {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const value = from + (to - from) * eased;
      node.textContent = window.Remontada.formatPoints(value);
      if (progress < 1) window.requestAnimationFrame(step);
      else node.textContent = window.Remontada.formatPoints(to);
    }
    window.requestAnimationFrame(step);
  }

  function showScoreFloat(card, delta) {
    const module = card.querySelector('.points-module');
    if (!module || !delta) return;
    const float = document.createElement('span');
    float.className = 'score-float ' + (delta < 0 ? 'negative' : 'positive');
    float.textContent = (delta > 0 ? '+' : '') + window.Remontada.formatPoints(delta);
    module.appendChild(float);
    window.setTimeout(function () { float.remove(); }, 1700);
  }

  function renderLiveFeed(transactions) {
    const feed = document.querySelector('[data-event-feed]');
    if (!feed) return;
    if (!transactions.length) {
      feed.innerHTML = '<div class="feed-empty">لا توجد أحداث حديثة بعد</div>';
      return;
    }
    feed.innerHTML = transactions.slice(0, 6).map(function (transaction, index) {
      const points = Number(transaction.final_points || 0);
      const power = transaction.power_up ? window.Remontada.getPowerLabel(transaction.power_up) : '';
      const isNew = index === 0 && transaction.id !== state.lastEventId && !state.firstLoad;
      const pointClass = power ? 'power' : (points < 0 ? 'negative' : 'positive');
      const label = power || ((points > 0 ? '+' : '') + window.Remontada.formatPoints(points));
      return '<article class="feed-item ' + (isNew ? 'is-new' : '') + '">' +
        '<div class="feed-points ' + pointClass + '">' + window.Remontada.escapeHtml(label) + '</div>' +
        '<div class="feed-copy"><strong>' + window.Remontada.escapeHtml(transaction.team_name || transaction.team_id) + '</strong><span>' + window.Remontada.escapeHtml(transaction.reason || transaction.activity || 'حركة نقاط') + '</span></div>' +
      '</article>';
    }).join('');
    if (transactions[0]) state.lastEventId = transactions[0].id;
  }

  function renderTopPlayerPanel(advance) {
    const panel = document.querySelector('[data-top-player-panel]');
    if (!panel || !state.latestData) return;
    const players = state.latestData.top_players || [];
    if (!players.length) {
      panel.innerHTML = '<div class="panel-label">Top Player</div><div class="top-player-empty">لا توجد نقاط لاعبين بعد</div>';
      return;
    }
    if (advance !== false) state.playerIndex = (state.playerIndex + 1) % players.length;
    const player = players[state.playerIndex % players.length];
    const rating = Math.min(99, 72 + Math.round(Number(player.total_points || 0) * 1.2));
    const achievement = getAchievement(player, state.playerIndex);
    panel.innerHTML = '<div class="panel-label">' + window.Remontada.escapeHtml(achievement) + '</div>' +
      '<div class="rating-disc">' + window.Remontada.escapeHtml(rating) + '</div>' +
      '<div class="player-showcase">' + renderPlayerPhoto(player) +
        '<div class="player-copy"><small>' + window.Remontada.escapeHtml(player.team_name || 'فريق') + '</small><h2>' + window.Remontada.escapeHtml(player.player_name) + '</h2>' +
        '<div class="player-meta"><span>' + window.Remontada.formatPoints(player.total_points) + ' نقطة</span><span>' + getPlayerRole(player) + '</span></div></div>' +
      '</div>';
  }

  function renderPlayerPhoto(player) {
    if (player.image) return '<img class="player-photo" src="' + window.Remontada.escapeAttribute(player.image) + '" alt="' + window.Remontada.escapeAttribute(player.player_name) + '">';
    return '<span class="player-photo-fallback">' + window.Remontada.escapeHtml(initials(player.player_name)) + '</span>';
  }

  function getAchievement(player, index) {
    if (truthy(player.is_captain)) return 'Captain Of The Day';
    if (Number(player.total_points || 0) >= 20) return 'Player Of The Day';
    return achievements[index % achievements.length];
  }

  function getPlayerRole(player) {
    if (truthy(player.is_captain)) return 'قائد الفريق';
    if (truthy(player.is_vice_captain)) return 'نائب القائد';
    return 'لاعب مؤثر';
  }

  function renderInsightStage(advance) {
    const stage = document.querySelector('[data-insight-stage]');
    if (!stage) return;
    const data = state.latestData || {};
    const teams = data.teams || [];
    const topPlayers = data.top_players || [];
    const recent = data.recent_transactions || [];
    const leader = teams[0];
    const teamOfDay = teams.slice().sort(function (a, b) { return Number(b.movement || 0) - Number(a.movement || 0); })[0] || leader;
    const topPlayer = topPlayers[0];
    const powerCount = recent.filter(function (transaction) { return transaction.power_up; }).length;
    const quotes = getDisplayQuotes();
    const scoringScene = getScoringRuleScene();
    const scenes = [
      { label: 'Leaderboard', text: leader ? 'المتصدر الآن: ' + leader.team_name + ' برصيد ' + window.Remontada.formatPoints(leader.total_points) + ' نقطة' : 'الترتيب قيد التحميل' },
      { label: 'Top Players', text: topPlayer ? 'أفضل لاعب الآن: ' + topPlayer.player_name + ' من ' + topPlayer.team_name : 'لم تظهر نقاط اللاعبين بعد' },
      { label: 'Team Of The Day', text: teamOfDay ? 'فريق اليوم: ' + teamOfDay.team_name + ' بحركة ' + describeMovement(teamOfDay.movement) : 'فريق اليوم لم يتحدد بعد' },
      { label: 'Conference Quote', text: quotes[state.insightIndex % quotes.length] },
      { label: 'Current Challenge', text: state.displayMeta.current_challenge || 'التحدي الحالي قيد التحديث' },
      { label: 'Power-Up Status', text: powerCount ? 'تم تفعيل ' + powerCount + ' Power-up في آخر الأحداث' : 'كل Power-up ممكن يغير مسار السباق' },
      { label: 'Countdown', text: document.querySelector('[data-countdown]') ? 'متبقي للنشاط التالي: ' + document.querySelector('[data-countdown]').textContent.replace('Starts in ', '') : 'استعد للنشاط التالي' }
    ];
    if (scoringScene) scenes.splice(3, 0, scoringScene);
    if (advance !== false) state.insightIndex = (state.insightIndex + 1) % scenes.length;
    const scene = scenes[state.insightIndex % scenes.length];
    stage.classList.toggle('scoring-slide', scene.type === 'scoring-rule');
    stage.innerHTML = '<span class="insight-label">' + window.Remontada.escapeHtml(scene.label) + '</span><strong>' + window.Remontada.escapeHtml(scene.text) + '</strong>';
  }

  function getScoringRuleScene() {
    if (!state.scoringRules.length) return null;
    const rule = state.scoringRules[Math.floor(state.insightIndex / 2) % state.scoringRules.length];
    return {
      label: 'فرصة نقاط',
      text: rule.reason + ' ' + signedDisplayPoints(rule.default_points),
      type: 'scoring-rule'
    };
  }

  function signedDisplayPoints(value) {
    const points = Number(value || 0);
    return (points > 0 ? '+' : '') + window.Remontada.formatPoints(points) + ' نقطة';
  }

  function renderTicker(data) {
    const ticker = document.querySelector('[data-event-ticker]');
    if (!ticker) return;
    const teams = data.teams || [];
    const topPlayer = (data.top_players || [])[0];
    const recent = data.recent_transactions || [];
    const leader = teams[0];
    const messages = (state.displayMeta.ticker_messages || []).slice();
    teams.forEach(function (team) {
      if (Number(team.movement || 0) > 0) messages.push('فريق ' + team.team_name + ' يصعد ' + team.movement + ' مركز');
    });
    if (topPlayer) messages.push('أفضل لاعب الآن ' + topPlayer.player_name);
    if (leader) messages.push('صدارة السباق مع ' + leader.team_name);
    recent.slice(0, 4).forEach(function (transaction) {
      if (transaction.power_up) messages.push(window.Remontada.getPowerLabel(transaction.power_up) + ' تم تفعيلها لفريق ' + transaction.team_name);
      else messages.push(transaction.team_name + ' ' + (Number(transaction.final_points || 0) > 0 ? '+' : '') + window.Remontada.formatPoints(transaction.final_points) + ' في ' + transaction.activity);
    });
    if (!messages.length) messages.push('REMONTADA 2026');
    const content = messages.map(function (message) { return '<span class="ticker-item"><span>Live</span> ' + window.Remontada.escapeHtml(message) + '</span>'; }).join('');
    ticker.innerHTML = '<div class="ticker-marquee">' + content + content + '</div>';
  }

  function evaluateSpecialMoments(data) {
    if (state.firstLoad) return;
    const teams = data.teams || [];
    const latest = (data.recent_transactions || [])[0];
    teams.forEach(function (team) {
      const previousRank = Number(state.previousRanks[team.id]);
      if (previousRank && previousRank !== 1 && Number(team.rank) === 1) {
        queueOverlay('REMONTADA!', team.team_name, 'يصعد إلى المركز الأول');
        soundHooks.remontada();
      } else if (previousRank && previousRank - Number(team.rank) >= 2) {
        queueOverlay('REMONTADA!', team.team_name, 'قفزة قوية بمقدار ' + (previousRank - Number(team.rank)) + ' مراكز');
        soundHooks.rankingChange();
      }
    });
    if (latest && latest.id !== state.lastEventId && latest.power_up) {
      queueOverlay('POWER-UP', window.Remontada.getPowerLabel(latest.power_up), 'تم تفعيلها لفريق ' + (latest.team_name || latest.team_id));
      soundHooks.powerUp();
    }
  }

  function queueOverlay(kicker, title, body) {
    state.overlayQueue.push({ kicker: kicker, title: title, body: body });
    playNextOverlay();
  }

  function playNextOverlay() {
    if (state.overlayBusy || !state.overlayQueue.length) return;
    state.overlayBusy = true;
    const item = state.overlayQueue.shift();
    const overlay = document.querySelector('[data-cinematic-overlay]');
    if (!overlay) return;
    setText('[data-cinematic-kicker]', item.kicker);
    setText('[data-cinematic-title]', item.title);
    setText('[data-cinematic-body]', item.body);
    overlay.setAttribute('aria-hidden', 'false');
    overlay.classList.add('show');
    window.setTimeout(function () {
      overlay.classList.remove('show');
      overlay.setAttribute('aria-hidden', 'true');
      window.setTimeout(function () {
        state.overlayBusy = false;
        playNextOverlay();
      }, 420);
    }, 3000);
  }

  function showIdleQuote() {
    if (!state.latestData || state.overlayBusy) return;
    const latest = (state.latestData.recent_transactions || [])[0];
    if (latest && latest.id !== state.lastEventId) return;
    const quotes = getDisplayQuotes();
    const quote = quotes[state.insightIndex % quotes.length];
    queueOverlay('Conference Quote', 'REMONTADA 2026', quote);
  }

  function rememberState(data) {
    const teams = data.teams || [];
    state.previousRanks = teams.reduce(function (map, team) {
      map[team.id] = Number(team.rank || 0);
      return map;
    }, {});
    state.previousPoints = teams.reduce(function (map, team) {
      map[team.id] = Number(team.total_points || 0);
      return map;
    }, {});
  }

  function describeMovement(value) {
    const movement = Number(value || 0);
    if (movement > 0) return 'صعود +' + movement;
    if (movement < 0) return 'هبوط ' + Math.abs(movement);
    return 'ثبات في الترتيب';
  }

  function getDisplayQuotes() {
    const quotes = state.displayMeta.quotes || [];
    return quotes.length ? quotes : ['REMONTADA 2026'];
  }

  function renderError(message) {
    const board = document.querySelector('[data-display-board]');
    if (board) board.innerHTML = '<div class="display-empty">' + window.Remontada.escapeHtml(message) + '</div>';
    const feed = document.querySelector('[data-event-feed]');
    if (feed) feed.innerHTML = '<div class="feed-empty">تعذر تحميل الأحداث الآن</div>';
  }

  function updateLastUpdated(value) {
    setText('[data-display-updated]', window.Remontada.formatDateTime(value));
  }

  function initials(name) {
    return String(name || 'R').trim().split(/\s+/).slice(0, 2).map(function (part) { return part.charAt(0); }).join('');
  }

  function truthy(value) {
    return value === true || String(value).toLowerCase() === 'true' || String(value).toLowerCase() === 'active' || String(value) === '1';
  }

  function cssEscape(value) {
    if (window.CSS && window.CSS.escape) return window.CSS.escape(String(value));
    return String(value).replace(/[^a-zA-Z0-9_-]/g, '\\$&');
  }

  function setText(selector, value) {
    const element = document.querySelector(selector);
    if (element) element.textContent = value;
  }

  function cleanupTimers() {
    state.timers.forEach(function (timer) { window.clearInterval(timer); });
    state.timers = [];
  }
})();
