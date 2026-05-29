/* ===== 亿点创意 - 前端应用 ===== */
(function () {
  'use strict';

  var NICK_KEY = 'yidian_nickname';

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
    green:      { icon: '\u{1F30D}', label: '\u5176\u5B83' }
  };

  // ===== 状态 =====
  var ideas = [];
  var savedNickname = '';
  var currentSort = 'newest';
  var currentCat = 'all';
  var searchQuery = '';

  try { savedNickname = localStorage.getItem(NICK_KEY) || ''; } catch(e) {}

  // ===== 工具 =====
  function formatTime(ts) {
    var d = new Date(ts), now = new Date(), diff = now - d;
    if (diff < 60000) return '\u521A\u521A';
    if (diff < 3600000) return Math.floor(diff / 60000) + ' \u5206\u949F\u524D';
    if (diff < 86400000) return Math.floor(diff / 3600000) + ' \u5C0F\u65F6\u524D';
    if (diff < 604800000) return Math.floor(diff / 86400000) + ' \u5929\u524D';
    return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
  }

  function escapeHTML(str) { var d = document.createElement('div'); d.textContent = str; return d.innerHTML; }

  // ===== API 请求 =====
  function api(path, options) {
    return fetch(path, options).then(function(r) { return r.json(); });
  }

  function fetchIdeas() {
    var params = new URLSearchParams();
    if (currentCat !== 'all') params.set('cat', currentCat);
    if (searchQuery) params.set('q', searchQuery);
    params.set('sort', currentSort);

    return api('/api/ideas?' + params.toString()).then(function(data) {
      ideas = data;
      renderAll();
    }).catch(function() {
      showToast('\u{1F6AB} \u8FDE\u63A5\u670D\u52A1\u5668\u5931\u8D25\uFF0C\u8BF7\u786E\u4FDD\u670D\u52A1\u5DF2\u542F\u52A8');
    });
  }

  // ===== Toast =====
  var toastTimer;
  function showToast(msg) {
    var toast = document.querySelector('.toast');
    if (!toast) { toast = document.createElement('div'); toast.className = 'toast'; document.body.appendChild(toast); }
    toast.textContent = msg; toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('show'); }, 2500);
  }

  // ===== 渲染 =====
  function renderAll() { renderIdeas(); updateCatLabel(); updateSearchHint(); }

  function updateCatLabel() {
    var l = document.getElementById('currentCatLabel');
    if (currentCat === 'all') { l.textContent = ''; }
    else { var c = CATEGORIES[currentCat]; l.textContent = c ? '\u00B7 ' + c.label : ''; }
  }

  function updateSearchHint() {
    var hint = document.getElementById('searchResultHint');
    if (searchQuery) {
      hint.textContent = '\u{1F50D} \u641C\u7D22\u201C' + searchQuery + '\u201D\uFF0C\u627E\u5230 ' + ideas.length + ' \u6761\u7ED3\u679C';
      hint.style.display = 'block';
    } else { hint.style.display = 'none'; }
  }

  function renderIdeas() {
    var list = document.getElementById('ideasList');
    var empty = document.getElementById('emptyState');

    if (ideas.length === 0) {
      list.innerHTML = '';
      empty.classList.add('show');
      if (searchQuery) {
        empty.querySelector('h3').textContent = '\u6CA1\u6709\u627E\u5230\u5339\u914D\u7ED3\u679C';
        empty.querySelector('p').textContent = '\u8BD5\u8BD5\u5176\u4ED6\u5173\u952E\u8BCD\u6216\u6635\u79F0\u5427';
      } else {
        empty.querySelector('h3').textContent = '\u8FD8\u6CA1\u6709\u521B\u610F\u5462';
        empty.querySelector('p').textContent = '\u6210\u4E3A\u7B2C\u4E00\u4E2A\u5206\u4EAB\u7075\u611F\u7684\u4EBA\u5427\uFF01';
      }
      return;
    }
    empty.classList.remove('show');

    list.innerHTML = ideas.map(function (idea) {
      var mv = idea.userVote || '';
      var ci = CATEGORIES[idea.category];
      var cl = ci ? ci.icon + ' ' + ci.label : '';
      var authorHTML = idea.author ? '<p class="idea-author">\u{1F464} \u4F5C\u8005\uFF1A<span>' + escapeHTML(idea.author) + '</span></p>' : '';

      var commentsHTML = (idea.comments || []).map(function (c) {
        return '<div class="comment-item"><span>' + escapeHTML(c.text) + '</span><span class="comment-time">' + formatTime(c.time) + '</span></div>';
      }).join('');

      return '<div class="idea-card" data-id="' + idea.id + '">' +
        '<div class="idea-header">' +
          '<div class="idea-title-wrap">' +
            '<h3 class="idea-title">' + escapeHTML(idea.title) + '</h3>' +
            '<span class="idea-cat-badge">' + escapeHTML(cl) + '</span>' +
            authorHTML +
          '</div>' +
          '<span class="idea-time">' + formatTime(idea.createdAt) + '</span>' +
        '</div>' +
        '<p class="idea-desc">' + escapeHTML(idea.desc) + '</p>' +
        '<div class="idea-votes">' +
          '<button class="vote-btn support' + (mv==='support'?' voted':'') + '" data-action="vote" data-id="' + idea.id + '" data-type="support">\u{1F44D} \u652F\u6301 <span class="vote-count">' + (idea.votes.support||0) + '</span></button>' +
          '<button class="vote-btn oppose' + (mv==='oppose'?' voted':'') + '" data-action="vote" data-id="' + idea.id + '" data-type="oppose">\u{1F44E} \u4E0D\u652F\u6301 <span class="vote-count">' + (idea.votes.oppose||0) + '</span></button>' +
          '<button class="vote-btn neutral' + (mv==='neutral'?' voted':'') + '" data-action="vote" data-id="' + idea.id + '" data-type="neutral">\u{1F610} \u6CA1\u610F\u89C1 <span class="vote-count">' + (idea.votes.neutral||0) + '</span></button>' +
        '</div>' +
        '<div class="idea-comments">' +
          '<p class="comments-title">\u{1F4AC} \u7559\u8A00 (' + (idea.comments||[]).length + ')</p>' +
          commentsHTML +
          '<form class="comment-form" data-action="comment" data-id="' + idea.id + '"><input type="text" placeholder="\u8BF4\u70B9\u4EC0\u4E48\u2026" maxlength="200" required><button type="submit" class="comment-submit">\u53D1\u9001</button></form>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  // ===== 事件委托 =====
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'vote') handleVote(btn.dataset.id, btn.dataset.type);
  });

  document.addEventListener('submit', function (e) {
    var form = e.target.closest('[data-action]');
    if (!form) return;
    if (form.dataset.action === 'comment') { e.preventDefault(); handleComment(form.dataset.id, form); }
  });

  // ===== 投票 =====
  function handleVote(ideaId, type) {
    api('/api/ideas/' + ideaId + '/vote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: type })
    }).then(function(data) {
      if (data.error) { showToast(data.error); return; }
      var lb = { support:'\u652F\u6301', oppose:'\u4E0D\u652F\u6301', neutral:'\u6CA1\u610F\u89C1' };
      var msg = data.message || ('\u4F60\u6295\u4E86\u300C' + lb[type] + '\u300D');
      showToast(msg);
      fetchIdeas();
    }).catch(function() { showToast('\u6295\u7968\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5'); });
  }

  // ===== 留言 =====
  function handleComment(ideaId, form) {
    var input = form.querySelector('input');
    var text = input.value.trim();
    if (!text) return;

    api('/api/ideas/' + ideaId + '/comment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: text })
    }).then(function(data) {
      if (data.error) { showToast(data.error); return; }
      input.value = '';
      fetchIdeas();
      showToast('\u7559\u8A00\u5DF2\u53D1\u5E03 \u2728');
    }).catch(function() { showToast('\u7559\u8A00\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5'); });
  }

  // ===== 提交创意 =====
  var pendingIdea = null;
  var ideaForm = document.getElementById('ideaForm');
  var charCount = document.getElementById('charCount');
  var ideaDescEl = document.getElementById('ideaDesc');

  ideaDescEl.addEventListener('input', function () { charCount.textContent = ideaDescEl.value.length; });

  ideaForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var title = document.getElementById('ideaTitle').value.trim();
    var desc = ideaDescEl.value.trim();
    var cat = document.getElementById('ideaCategory').value;
    if (!title || !desc || !cat) return;

    pendingIdea = { title: title, desc: desc, cat: cat };

    var modal = document.getElementById('registerModal');
    var nickInput = document.getElementById('nicknameInput');
    if (savedNickname) { nickInput.value = savedNickname; }
    modal.classList.add('show');
    setTimeout(function () { nickInput.focus(); }, 150);
  });

  document.getElementById('registerConfirm').addEventListener('click', function () {
    var nickInput = document.getElementById('nicknameInput');
    var nickname = nickInput.value.trim();
    if (!nickname) { showToast('\u8BF7\u8F93\u5165\u6635\u79F0'); nickInput.focus(); return; }
    if (nickname.length > 20) { showToast('\u6635\u79F0\u4E0D\u80FD\u8D85\u8FC720\u4E2A\u5B57\u7B26'); return; }

    try { localStorage.setItem(NICK_KEY, nickname); savedNickname = nickname; } catch(e) {}

    api('/api/ideas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: pendingIdea.title, desc: pendingIdea.desc, category: pendingIdea.cat, author: nickname })
    }).then(function(data) {
      if (data.error) { showToast(data.error); return; }

      document.getElementById('ideaTitle').value = '';
      ideaDescEl.value = '';
      charCount.textContent = '0';
      pendingIdea = null;
      document.getElementById('registerModal').classList.remove('show');

      fetchIdeas();
      showToast('\u521B\u610F\u53D1\u5E03\u6210\u529F\uFF01\u{1F389}');
      document.querySelector('.filter-section').scrollIntoView({ behavior: 'smooth' });
    }).catch(function() { showToast('\u53D1\u5E03\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5'); });
  });

  document.getElementById('registerModal').addEventListener('click', function (e) {
    if (e.target === this) { this.classList.remove('show'); pendingIdea = null; }
  });

  document.getElementById('nicknameInput').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); document.getElementById('registerConfirm').click(); }
  });

  // ===== 搜索 =====
  var searchInput = document.getElementById('searchInput');
  var searchClear = document.getElementById('searchClear');
  var searchTimer;

  searchInput.addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(doSearch, 300);
  });

  searchInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); clearTimeout(searchTimer); doSearch(); }
  });

  document.getElementById('searchBtn').addEventListener('click', function () {
    clearTimeout(searchTimer); doSearch();
  });

  searchClear.addEventListener('click', function () {
    searchInput.value = '';
    searchQuery = '';
    searchClear.style.display = 'none';
    fetchIdeas();
    searchInput.focus();
  });

  function doSearch() {
    searchQuery = searchInput.value.trim();
    searchClear.style.display = searchQuery ? 'block' : 'none';
    if (searchQuery) { currentCat = 'all'; setActiveCatCard('all'); }
    fetchIdeas();
    if (searchQuery) document.querySelector('.filter-section').scrollIntoView({ behavior: 'smooth' });
  }

  // ===== 分类 =====
  function setActiveCatCard(cat) {
    document.querySelectorAll('.cat-card').forEach(function(c){ c.classList.remove('active'); });
    var a = document.querySelector('.cat-card[data-cat="' + cat + '"]');
    if (a) a.classList.add('active');
  }

  document.querySelectorAll('.cat-card').forEach(function (card) {
    card.addEventListener('click', function () {
      currentCat = card.dataset.cat;
      if (searchQuery) { searchInput.value = ''; searchQuery = ''; searchClear.style.display = 'none'; }
      setActiveCatCard(currentCat);
      fetchIdeas();
      document.querySelector('.filter-section').scrollIntoView({ behavior: 'smooth' });
    });
  });

  // ===== 排序 =====
  document.querySelectorAll('.filter-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('.filter-btn').forEach(function(b){ b.classList.remove('active'); });
      btn.classList.add('active');
      currentSort = btn.dataset.sort;
      fetchIdeas();
    });
  });

  // ===== 初始化 =====
  fetchIdeas();
})();