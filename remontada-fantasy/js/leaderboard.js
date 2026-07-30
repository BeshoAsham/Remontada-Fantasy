(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', function () {
    if (document.body.dataset.page !== 'leaderboard') return;
    initLeaderboard();
  });

  function initLeaderboard() {
    const demoBadge = document.querySelector('[data-demo-badge]');
    if (demoBadge) demoBadge.hidden = !window.Remontada.isDemoActive();
    loadLeaderboard();
    window.setInterval(loadLeaderboard, window.Remontada.config.LEADERBOARD_REFRESH_MS || 10000);
  }

  async function loadLeaderboard() {
    const list = document.querySelector('[data-leaderboard-list]');
    const topPlayers = document.querySelector('[data-top-players]');
    const recentEvents = document.querySelector('[data-recent-events]');
    try {
      if (list && !list.dataset.loaded) list.innerHTML = '<div class="loading">جاري تحميل ترتيب الفرق...</div>';
      const response = await window.Remontada.apiRequest('getLeaderboard', { method: 'GET', data: { limit: 10 } });
      const data = response.data;
      renderStats(data);
      renderLeaderboardRows(list, data.teams || []);
      renderTopPlayers(topPlayers, data.top_players || []);
      renderRecentEvents(recentEvents, data.recent_transactions || []);
      updateLastUpdated(data.generated_at);
    } catch (error) {
      if (list) list.innerHTML = '<div class="error-state">' + window.Remontada.escapeHtml(error.message) + '</div>';
    }
  }

  function renderStats(data) {
    const teams = data.teams || [];
    const totalPoints = teams.reduce(function (sum, team) { return sum + Number(team.total_points || 0); }, 0);
    setText('[data-total-teams]', window.Remontada.formatPoints(teams.length));
    setText('[data-total-points]', window.Remontada.formatPoints(totalPoints));
    setText('[data-leader-team]', teams[0] ? teams[0].team_name : 'لا يوجد');
  }

  function renderLeaderboardRows(container, teams) {
    if (!container) return;
    container.dataset.loaded = 'true';
    if (!teams.length) {
      container.innerHTML = '<div class="empty-state">لا توجد فرق نشطة حتى الآن.</div>';
      return;
    }
    container.innerHTML = teams.map(function (team) {
      const movement = movementMarkup(team.movement);
      return '<a class="leaderboard-row ' + (team.rank === 1 ? 'is-first ' : '') + (team.movement > 0 ? 'moved-up' : '') + '" href="team.html?id=' + window.Remontada.escapeAttribute(team.id) + '" data-team-color="' + window.Remontada.escapeAttribute(team.color || '#F97316') + '">' +
        '<span class="rank-badge">' + window.Remontada.escapeHtml(team.rank) + '</span>' +
        '<span class="team-cell">' + window.Remontada.logoMarkup(team, 'team-logo') + '<span><span class="team-name">' + window.Remontada.escapeHtml(team.team_name) + '</span><span class="team-meta"><span class="color-dot"></span> لون الفريق</span></span></span>' +
        '<span class="points-cell"><strong>' + window.Remontada.formatPoints(team.total_points) + '</strong><span>نقطة</span>' + movement + '</span>' +
      '</a>';
    }).join('');
    applyTeamColors(container);
  }

  function renderTopPlayers(container, players) {
    if (!container) return;
    if (!players.length) {
      container.innerHTML = '<div class="empty-state">لا توجد نقاط لاعبين حتى الآن.</div>';
      return;
    }
    container.innerHTML = players.map(function (player, index) {
      const role = player.is_captain ? 'قائد' : (player.is_vice_captain ? 'نائب قائد' : 'لاعب');
      return '<div class="mini-row">' +
        '<div><strong>' + window.Remontada.escapeHtml(index + 1) + '. ' + window.Remontada.escapeHtml(player.player_name) + '</strong><small>' + window.Remontada.escapeHtml(player.team_name) + ' - ' + role + '</small></div>' +
        '<span class="value-chip">' + window.Remontada.formatPoints(player.total_points) + '</span>' +
      '</div>';
    }).join('');
  }

  function renderRecentEvents(container, transactions) {
    if (!container) return;
    if (!transactions.length) {
      container.innerHTML = '<div class="empty-state">لا توجد حركات نقاط بعد.</div>';
      return;
    }
    container.innerHTML = transactions.map(function (transaction) {
      const points = Number(transaction.final_points || 0);
      return '<div class="mini-row">' +
        '<div><strong>' + window.Remontada.escapeHtml(transaction.team_name) + '</strong><small>' + window.Remontada.escapeHtml(transaction.reason) + ' - ' + window.Remontada.escapeHtml(transaction.activity) + '</small></div>' +
        '<span class="value-chip ' + (points < 0 ? 'negative' : '') + '">' + (points > 0 ? '+' : '') + window.Remontada.formatPoints(points) + '</span>' +
      '</div>';
    }).join('');
  }

  function movementMarkup(value) {
    const movement = Number(value || 0);
    if (movement > 0) return '<span class="movement up">صعد ' + window.Remontada.escapeHtml(movement) + '</span>';
    if (movement < 0) return '<span class="movement down">هبط ' + window.Remontada.escapeHtml(Math.abs(movement)) + '</span>';
    return '<span class="movement">ثابت</span>';
  }

  function applyTeamColors(root) {
    root.querySelectorAll('[data-team-color]').forEach(function (row) {
      const color = row.getAttribute('data-team-color') || '#F97316';
      row.style.setProperty('--team-color', color);
    });
  }

  function updateLastUpdated(value) {
    setText('[data-last-updated]', window.Remontada.formatDateTime(value));
  }

  function setText(selector, value) {
    const element = document.querySelector(selector);
    if (element) element.textContent = value;
  }
})();
