/* ===== 亿点创意 - 应用逻辑 ===== */
(function () {
  'use strict';

  var STORAGE_KEY = 'yidian_ideas_v2';
  var VOTE_KEY = 'yidian_votes_v2';

  var CATEGORIES = {
    hotel:      { icon: '\u{1F3E8}', label: '\u9152\u5E97\u6C11\u5BBF' },
    food:       { icon: '\u{1F37D}\u{FE0F}', label: '\u9910\u996E\u7F8E\u98DF' },
    beauty:     { icon: '\u{1F487}', label: '\u7F8E\u5BB9\u7F8E\u53D1' },
    fashion:    { icon: '\u{1F457}', label: '\u670D\u9970\u7A7F\u642D' },
    travel:     { icon: '\u{2708}\u{FE0F}', label: '\u51FA\u884C\u4EA4\u901A' },
    education:  { icon: '\u{1F4DA}', label: '\u6559\u80B2\u57F9\u8BAD' },
    health:     { icon: '\u{1F3E5}', label: '\u533B\u7597\u5065\u5EB7' },
    home:       { icon: '\u{1F3E0}', label: '\u5BB6\u5C45\u751F\u6D3B' },
    sports:     { icon: '\u{1F3C3}', label: '\u8FD0\u52A8\u5065\u8EAB' },
    pets:       { icon: '\u{1F43E}', label: '\u5BA0\u7269\u840C\u5BA0' },
    tech:       { icon: '\u{1F4F1}', label: '\u79D1\u6280\u6570\u7801' },
    entertainment:{ icon: '\u{1F3AE}', label: '\u5A31\u4E50\u4F11\u95F2' },
    wedding:    { icon: '\u{1F48D}', label: '\u5A5A\u5E86\u6444\u5F71' },
    finance:    { icon: '\u{1F4B0}', label: '\u91D1\u878D\u7406\u8D22' },
    green:      { icon: '\u{1F30D}', label: '\u73AF\u4FDD\u516C\u76CA' }
  };

  // ===== 数据层 =====
  var ideas = [];
  var userVotes = {};
  var currentSort = 'newest';
  var currentCat = 'all';

  function loadData() {
    try {
      ideas = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
      userVotes = JSON.parse(localStorage.getItem(VOTE_KEY)) || {};
    } catch (e) {
      ideas = [];
      userVotes = {};
    }
  }

  function saveIdeas() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ideas));
  }

  function saveVotes() {
    localStorage.setItem(VOTE_KEY, JSON.stringify(userVotes));
  }

  // ===== 工具函数 =====
  function genId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function formatTime(ts) {
    var d = new Date(ts);
    var now = new Date();
    var diff = now - d;
    if (diff < 60000) return '\u521A\u521A';
    if (diff < 3600000) return Math.floor(diff / 60000) + ' \u5206\u949F\u524D';
    if (diff < 86400000) return Math.floor(diff / 3600000) + ' \u5C0F\u65F6\u524D';
    if (diff < 604800000) return Math.floor(diff / 86400000) + ' \u5929\u524D';
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  function escapeHTML(str) {
    var div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ===== Toast =====
  var toastTimer;
  function showToast(msg) {
    var toast = document.querySelector('.toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'toast';
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('show'); }, 2000);
  }

  // ===== 筛选 & 排序 =====
  function getFilteredIdeas() {
    if (currentCat === 'all') return ideas.slice();
    return ideas.filter(function (idea) { return idea.category === currentCat; });
  }

  function sortIdeas(list) {
    var sorted = list.slice();
    switch (currentSort) {
      case 'newest':
        sorted.sort(function (a, b) { return b.createdAt - a.createdAt; });
        break;
      case 'hottest':
        sorted.sort(function (a, b) {
          return (b.votes.support + b.votes.oppose + b.votes.neutral + b.comments.length) -
                 (a.votes.support + a.votes.oppose + a.votes.neutral + a.comments.length);
        });
        break;
      case 'support':
        sorted.sort(function (a, b) { return b.votes.support - a.votes.support; });
        break;
    }
    return sorted;
  }

  // ===== 渲染 =====
  function renderAll() {
    renderStats();
    renderIdeas();
    updateCatLabel();
  }

  function renderStats() {
    var allIdeas = getFilteredIdeas();
    var totalIdeas = allIdeas.length;
    var totalVotes = 0;
    var totalComments = 0;
    allIdeas.forEach(function (idea) {
      totalVotes += idea.votes.support + idea.votes.oppose + idea.votes.neutral;
      totalComments += idea.comments.length;
    });
    document.getElementById('totalIdeas').textContent = totalIdeas;
    document.getElementById('totalVotes').textContent = totalVotes;
    document.getElementById('totalComments').textContent = totalComments;
  }

  function updateCatLabel() {
    var label = document.getElementById('currentCatLabel');
    if (currentCat === 'all') {
      label.textContent = '';
    } else {
      var cat = CATEGORIES[currentCat];
      label.textContent = cat ? '\u00B7 ' + cat.label : '';
    }
  }

  function renderIdeas() {
    var list = document.getElementById('ideasList');
    var empty = document.getElementById('emptyState');
    var filtered = getFilteredIdeas();
    var sorted = sortIdeas(filtered);

    if (sorted.length === 0) {
      list.innerHTML = '';
      empty.classList.add('show');
      return;
    }
    empty.classList.remove('show');

    list.innerHTML = sorted.map(function (idea) {
      var myVote = userVotes[idea.id] || '';
      var catInfo = CATEGORIES[idea.category];
      var catLabel = catInfo ? catInfo.icon + ' ' + catInfo.label : '';

      var commentsHTML = idea.comments.map(function (c) {
        return '<div class="comment-item">' +
          '<span>' + escapeHTML(c.text) + '</span>' +
          '<span class="comment-time">' + formatTime(c.time) + '</span>' +
        '</div>';
      }).join('');

      return '<div class="idea-card" data-id="' + idea.id + '">' +
        '<div class="idea-header">' +
          '<div class="idea-title-wrap">' +
            '<h3 class="idea-title">' + escapeHTML(idea.title) + '</h3>' +
            '<span class="idea-cat-badge">' + escapeHTML(catLabel) + '</span>' +
          '</div>' +
          '<span class="idea-time">' + formatTime(idea.createdAt) + '</span>' +
        '</div>' +
        '<p class="idea-desc">' + escapeHTML(idea.desc) + '</p>' +
        '<div class="idea-votes">' +
          '<button class="vote-btn support' + (myVote === 'support' ? ' voted' : '') +
            '" data-action="vote" data-id="' + idea.id + '" data-type="support">' +
            '\u{1F44D} \u652F\u6301 <span class="vote-count">' + idea.votes.support + '</span>' +
          '</button>' +
          '<button class="vote-btn oppose' + (myVote === 'oppose' ? ' voted' : '') +
            '" data-action="vote" data-id="' + idea.id + '" data-type="oppose">' +
            '\u{1F44E} \u4E0D\u652F\u6301 <span class="vote-count">' + idea.votes.oppose + '</span>' +
          '</button>' +
          '<button class="vote-btn neutral' + (myVote === 'neutral' ? ' voted' : '') +
            '" data-action="vote" data-id="' + idea.id + '" data-type="neutral">' +
            '\u{1F610} \u6CA1\u610F\u89C1 <span class="vote-count">' + idea.votes.neutral + '</span>' +
          '</button>' +
        '</div>' +
        '<div class="idea-comments">' +
          '<p class="comments-title">\u{1F4AC} \u7559\u8A00 (' + idea.comments.length + ')</p>' +
          commentsHTML +
          '<form class="comment-form" data-action="comment" data-id="' + idea.id + '">' +
            '<input type="text" placeholder="\u8BF4\u70B9\u4EC0\u4E48\u2026" maxlength="200" required>' +
            '<button type="submit" class="comment-submit">\u53D1\u9001</button>' +
          '</form>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  // ===== 事件委托 =====
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var action = btn.dataset.action;
    var ideaId = btn.dataset.id;
    if (action === 'vote') {
      handleVote(ideaId, btn.dataset.type);
    }
  });

  document.addEventListener('submit', function (e) {
    var form = e.target.closest('[data-action]');
    if (!form) return;
    var action = form.dataset.action;
    var ideaId = form.dataset.id;
    if (action === 'comment') {
      e.preventDefault();
      handleComment(ideaId, form);
    }
  });

  // ===== 投票 =====
  function handleVote(ideaId, type) {
    var idea = ideas.find(function (i) { return i.id === ideaId; });
    if (!idea) return;
    var prevVote = userVotes[ideaId];
    if (prevVote === type) {
      idea.votes[type] = Math.max(0, idea.votes[type] - 1);
      delete userVotes[ideaId];
      showToast('\u5DF2\u53D6\u6D88\u6295\u7968');
    } else {
      if (prevVote) {
        idea.votes[prevVote] = Math.max(0, idea.votes[prevVote] - 1);
      }
      idea.votes[type] = (idea.votes[type] || 0) + 1;
      userVotes[ideaId] = type;
      var labels = { support: '\u652F\u6301', oppose: '\u4E0D\u652F\u6301', neutral: '\u6CA1\u610F\u89C1' };
      showToast('\u4F60\u6295\u4E86\u300C' + labels[type] + '\u300D');
    }
    saveIdeas();
    saveVotes();
    renderAll();
  }

  // ===== 留言 =====
  function handleComment(ideaId, form) {
    var input = form.querySelector('input');
    var text = input.value.trim();
    if (!text) return;
    var idea = ideas.find(function (i) { return i.id === ideaId; });
    if (!idea) return;
    idea.comments.push({ text: text, time: Date.now() });
    input.value = '';
    saveIdeas();
    renderAll();
    showToast('\u7559\u8A00\u5DF2\u53D1\u5E03 \u2728');
  }

  // ===== 提交创意 =====
  var ideaForm = document.getElementById('ideaForm');
  var charCount = document.getElementById('charCount');
  var ideaDesc = document.getElementById('ideaDesc');
  var ideaCategory = document.getElementById('ideaCategory');

  ideaDesc.addEventListener('input', function () {
    charCount.textContent = ideaDesc.value.length;
  });

  ideaForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var titleInput = document.getElementById('ideaTitle');
    var title = titleInput.value.trim();
    var desc = ideaDesc.value.trim();
    var cat = ideaCategory.value;
    if (!title || !desc || !cat) return;

    ideas.push({
      id: genId(),
      title: title,
      desc: desc,
      category: cat,
      votes: { support: 0, oppose: 0, neutral: 0 },
      comments: [],
      createdAt: Date.now()
    });

    titleInput.value = '';
    ideaDesc.value = '';
    charCount.textContent = '0';
    saveIdeas();
    renderAll();
    showToast('\u521B\u610F\u53D1\u5E03\u6210\u529F\uFF01\u{1F389}');
    document.querySelector('.filter-section').scrollIntoView({ behavior: 'smooth' });
  });

  // ===== 行业分类切换（网格卡片） =====
  function setActiveCatCard(cat) {
    var cards = document.querySelectorAll('.cat-card');
    cards.forEach(function (c) { c.classList.remove('active'); });
    var active = document.querySelector('.cat-card[data-cat="' + cat + '"]');
    if (active) active.classList.add('active');
  }

  var catCards = document.querySelectorAll('.cat-card');
  catCards.forEach(function (card) {
    card.addEventListener('click', function () {
      currentCat = card.dataset.cat;
      setActiveCatCard(currentCat);
      renderAll();
      // 滚动到创意列表
      document.querySelector('.filter-section').scrollIntoView({ behavior: 'smooth' });
    });
  });

  // ===== 排序切换 =====
  var filterBtns = document.querySelectorAll('.filter-btn');
  filterBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      filterBtns.forEach(function (b) { b.classList.remove('active'); });
      btn.classList.add('active');
      currentSort = btn.dataset.sort;
      renderIdeas();
    });
  });

  // ===== 初始化 =====
  loadData();
  renderAll();

})();