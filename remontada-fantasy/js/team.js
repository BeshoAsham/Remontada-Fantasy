(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', function () {
    if (document.body.dataset.page !== 'team') return;
    initTeamPage();
  });

  function initTeamPage() {
    const demoBadge = document.querySelector('[data-demo-badge]');
    if (demoBadge) demoBadge.hidden = !window.Remontada.isDemoActive();
    const teamId = String(new URLSearchParams(window.location.search).get('id') || '').trim().toUpperCase();
    if (!teamId) {
      renderMissingTeam('لم يتم تحديد الفريق. استخدم رابطا مثل team.html?id=T01');
      return;
    }
    loadTeam(teamId);
  }

  async function loadTeam(teamId) {
    const main = document.querySelector('[data-team-content]');
    if (main) main.innerHTML = '<div class="loading">جاري تحميل بيانات الفريق...</div>';
    try {
      const response = await window.Remontada.apiRequest('getTeamDetails', { method: 'GET', data: { team_id: teamId, limit: 12 } });
      renderTeam(response.data);
    } catch (error) {
      renderMissingTeam(error.message || 'تعذر تحميل الفريق.');
    }
  }

  function renderTeam(data) {
    const team = data.team;
    document.title = team.team_name + ' | Remontada Fantasy 2026';
    const main = document.querySelector('[data-team-content]');
    if (!main) return;
    main.innerHTML = '<section class="team-hero">' +
      '<div class="team-profile" data-team-color="' + window.Remontada.escapeAttribute(team.color || '#F97316') + '">' +
        window.Remontada.logoMarkup(team, 'team-logo') +
        '<div><span class="hero-kicker">صفحة الفريق</span><h1>' + window.Remontada.escapeHtml(team.team_name) + '</h1><p class="panel-subtitle">اللون الرسمي: ' + window.Remontada.escapeHtml(team.color || 'غير محدد') + '</p></div>' +
      '</div>' +
      '<div class="team-summary">' +
        summaryCard('الترتيب الحالي', '#' + window.Remontada.formatPoints(team.rank || 0)) +
        summaryCard('إجمالي النقاط', window.Remontada.formatPoints(team.total_points)) +
        summaryCard('القائد', data.captain ? data.captain.player_name : 'غير محدد') +
        summaryCard('نائب القائد', data.vice_captain ? data.vice_captain.player_name : 'غير محدد') +
      '</div>' +
    '</section>' +
    '<section class="grid-layout">' +
      '<div class="panel"><div class="panel-header"><div><h2 class="panel-title">لاعبو الفريق</h2><p class="panel-subtitle">النقاط محسوبة من المعاملات النشطة فقط.</p></div></div><div class="player-table">' + renderPlayers(data.players || []) + '</div></div>' +
      '<aside class="panel"><div class="panel-header"><div><h2 class="panel-title">Power-ups</h2><p class="panel-subtitle">كل قوة تستخدم مرة واحدة.</p></div></div><div class="power-grid">' + renderPowerUps(data.power_ups || []) + '</div></aside>' +
    '</section>' +
    '<section class="panel"><div class="panel-header"><div><h2 class="panel-title">آخر حركات الفريق</h2><p class="panel-subtitle">سجل كامل بدون حذف؛ التراجع يتم بحركة عكسية.</p></div><span class="refresh-pill">آخر تحديث ' + window.Remontada.formatDateTime(data.generated_at) + '</span></div><div class="list-stack">' + renderTransactions(data.recent_transactions || []) + '</div></section>';
    applyTeamColors(main);
  }

  function renderPlayers(players) {
    if (!players.length) return '<div class="empty-state">لا يوجد لاعبون نشطون في هذا الفريق.</div>';
    return players.map(function (player) {
      const badges = [];
      if (player.is_captain === true || String(player.is_captain).toLowerCase() === 'true') badges.push('قائد 2x');
      if (player.is_vice_captain === true || String(player.is_vice_captain).toLowerCase() === 'true') badges.push('نائب 1.5x');
      return '<div class="player-row">' +
        '<div class="player-info"><span class="player-avatar">' + window.Remontada.escapeHtml(initials(player.player_name)) + '</span><div><strong>' + window.Remontada.escapeHtml(player.player_name) + '</strong><small>' + window.Remontada.escapeHtml(player.position || 'لاعب') + '</small><div class="badges">' + badges.map(function (badge) { return '<span class="badge">' + badge + '</span>'; }).join('') + '</div></div></div>' +
        '<span class="value-chip">' + window.Remontada.formatPoints(player.total_points) + '</span>' +
      '</div>';
    }).join('');
  }

  function renderPowerUps(powerUps) {
    if (!powerUps.length) return '<div class="empty-state">لا توجد Power-ups مسجلة.</div>';
    return powerUps.map(function (power) {
      const used = power.used === true || String(power.used).toLowerCase() === 'true';
      return '<div class="power-card ' + (used ? 'used' : '') + '"><strong>' + window.Remontada.escapeHtml(window.Remontada.getPowerLabel(power.power_name)) + '</strong><span>' + (used ? 'مستخدمة بواسطة ' + window.Remontada.escapeHtml(power.used_by || 'مسؤول') : 'متاحة للاستخدام') + '</span></div>';
    }).join('');
  }

  function renderTransactions(transactions) {
    if (!transactions.length) return '<div class="empty-state">لا توجد حركات لهذا الفريق.</div>';
    return transactions.map(function (transaction) {
      const points = Number(transaction.final_points || 0);
      const target = transaction.player_name ? transaction.player_name : 'الفريق بالكامل';
      return '<div class="mini-row"><div><strong>' + window.Remontada.escapeHtml(transaction.reason) + '</strong><small>' + window.Remontada.escapeHtml(target) + ' - ' + window.Remontada.escapeHtml(transaction.activity) + ' - ' + window.Remontada.formatDateTime(transaction.created_at) + '</small></div><span class="value-chip ' + (points < 0 ? 'negative' : '') + '">' + (points > 0 ? '+' : '') + window.Remontada.formatPoints(points) + '</span></div>';
    }).join('');
  }

  function summaryCard(label, value) {
    return '<div class="summary-card"><span>' + window.Remontada.escapeHtml(label) + '</span><strong>' + window.Remontada.escapeHtml(value) + '</strong></div>';
  }

  function renderMissingTeam(message) {
    const main = document.querySelector('[data-team-content]');
    if (main) main.innerHTML = '<div class="error-state">' + window.Remontada.escapeHtml(message) + '</div>';
  }

  function initials(name) {
    return String(name || 'لا').trim().split(/\s+/).slice(0, 2).map(function (part) { return part.charAt(0); }).join('');
  }

  function applyTeamColors(root) {
    root.querySelectorAll('[data-team-color]').forEach(function (row) {
      row.style.setProperty('--team-color', row.getAttribute('data-team-color') || '#F97316');
    });
  }
})();
