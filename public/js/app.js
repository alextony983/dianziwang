(function () {
  "use strict";
  var NICK_KEY = "yidian_nickname";
  var CATEGORIES = {hotel:{icon:"🏨",label:"酒店民宿"},food:{icon:"🍽️",label:"餐饮美食"},beauty:{icon:"💇",label:"美容美发"},fashion:{icon:"👗",label:"服饰穿搭"},travel:{icon:"✈️",label:"出行交通"},education:{icon:"📚",label:"教育培训"},health:{icon:"🏥",label:"医疗健康"},home:{icon:"🏠",label:"家居生活"},sports:{icon:"🏃",label:"运动健身"},pets:{icon:"🐾",label:"宠物萌宠"},tech:{icon:"📱",label:"科技数码"},entertainment:{icon:"🎮",label:"娱乐休闲"},wedding:{icon:"💍",label:"婚庆摄影"},finance:{icon:"💰",label:"金融理财"},green:{icon:"🌍",label:"其它"}};
  var ideas = [], savedNickname = "", currentSort = "newest", currentCat = "all", searchQuery = "";
  try { savedNickname = localStorage.getItem(NICK_KEY) || ""; } catch(e) {}

  function api(path, opts) {
    opts = opts || {};
    var h = opts.headers || {};
    if (opts.body) h["Content-Type"] = "application/json";
    return fetch(path, {method:opts.method||"GET",headers:h,body:opts.body?JSON.stringify(opts.body):undefined}).then(function(r){return r.json()});
  }

  function loadIdeas() {
    var p = new URLSearchParams();
    if (currentCat !== "all") p.set("cat", currentCat);
    if (searchQuery) p.set("q", searchQuery);
    p.set("sort", currentSort);
    api("/api/ideas?" + p.toString()).then(function(d){ ideas = d; renderAll(); }).catch(function(){ toast("连接服务器失败"); });
  }

  function formatTime(ts) {
    var d = new Date(ts), diff = Date.now() - d;
    if (diff < 6e4) return "刚刚";
    if (diff < 36e5) return Math.floor(diff/6e4) + " 分钟前";
    if (diff < 864e5) return Math.floor(diff/36e5) + " 小时前";
    if (diff < 6048e5) return Math.floor(diff/864e5) + " 天前";
    return d.getFullYear()+"-"+(d.getMonth()+1).toString().padStart(2,"0")+"-"+d.getDate().toString().padStart(2,"0");
  }

  function esc(s) { var d = document.createElement("div"); d.textContent = s||""; return d.innerHTML; }

  var tt;
  function toast(m) {
    var t = document.querySelector(".toast");
    if (!t) { t = document.createElement("div"); t.className = "toast"; document.body.appendChild(t); }
    t.textContent = m; t.classList.add("show");
    clearTimeout(tt); tt = setTimeout(function(){ t.classList.remove("show"); }, 2500);
  }

  function renderAll() { renderIdeas(); updateCat(); updateHint(); }

  function updateCat() {
    var l = document.getElementById("currentCatLabel");
    if (currentCat === "all") l.textContent = "";
    else { var c = CATEGORIES[currentCat]; l.textContent = c ? "· " + c.label : ""; }
  }

  function updateHint() {
    var h = document.getElementById("searchResultHint");
    if (searchQuery) { h.textContent = "🔍 搜索「" + searchQuery + "」，找到 " + ideas.length + " 条结果"; h.style.display = "block"; }
    else h.style.display = "none";
  }

  function renderIdeas() {
    var list = document.getElementById("ideasList"), empty = document.getElementById("emptyState");
    if (!ideas.length) {
      list.innerHTML = ""; empty.classList.add("show");
      empty.querySelector("h3").textContent = searchQuery ? "没有找到匹配结果" : "还没有创意呢";
      empty.querySelector("p").textContent = searchQuery ? "试试其他关键词吧" : "成为第一个分享灵感的人吧！";
      return;
    }
    empty.classList.remove("show");
    list.innerHTML = ideas.map(function(i){
      var mv = i.userVote||"", ci = CATEGORIES[i.category], cl = ci ? ci.icon+" "+ci.label : "";
      var author = i.author ? '<p class="idea-author">👤 作者：<span>'+esc(i.author)+'</span></p>' : "";
      var cmts = "";
      if (i.comments && i.comments.length) {
        cmts = '<div class="idea-comments"><div class="comments-title">💬 留言 ('+i.comments.length+')</div>' +
          i.comments.map(function(c){ return '<div class="comment-item">'+esc(c.text)+'<span class="comment-time">'+formatTime(c.time)+'</span></div>'; }).join("") + '</div>';
      }
      var dis = mv ? " disabled" : "";
      return '<article class="idea-card"><div class="idea-head"><span class="idea-cat">'+cl+'</span><span class="idea-time">'+formatTime(i.createdAt)+'</span></div>'+
        '<h3 class="idea-title">'+esc(i.title)+'</h3><p class="idea-desc">'+esc(i.desc)+'</p>'+author+
        '<div class="idea-votes">'+
        '<button class="vote-btn support'+(mv==="support"?" voted":"")+'" data-id="'+i.id+'" data-type="support"'+dis+'>👍 <span class="vote-count">'+(i.votes.support||0)+'</span></button>'+
        '<button class="vote-btn oppose'+(mv==="oppose"?" voted":"")+'" data-id="'+i.id+'" data-type="oppose"'+dis+'>👎 <span class="vote-count">'+(i.votes.oppose||0)+'</span></button>'+
        '<button class="vote-btn neutral'+(mv==="neutral"?" voted":"")+'" data-id="'+i.id+'" data-type="neutral"'+dis+'>😐 <span class="vote-count">'+(i.votes.neutral||0)+'</span></button>'+
        '</div>'+cmts+
        '<div class="comment-form"><input type="text" placeholder="写下你的看法…" maxlength="200"><button class="comment-submit">发布</button></div></article>';
    }).join("");

    list.querySelectorAll(".vote-btn:not([disabled])").forEach(function(b){
      b.addEventListener("click", function(){
        api("/api/ideas/"+b.dataset.id+"/vote", {method:"POST",body:{type:b.dataset.type}}).then(function(d){
          if (d.error) { toast(d.error); return; }
          loadIdeas();
        }).catch(function(){ toast("投票失败"); });
      });
    });

    list.querySelectorAll(".comment-submit").forEach(function(b,i){
      b.addEventListener("click", function(){
        var inp = b.parentElement.querySelector("input"), txt = inp.value.trim();
        if (!txt) return;
        api("/api/ideas/"+ideas[i].id+"/comment", {method:"POST",body:{text:txt}}).then(function(d){
          if (d.error) { toast(d.error); return; }
          inp.value = ""; loadIdeas();
        }).catch(function(){ toast("留言失败"); });
      });
    });

    list.querySelectorAll(".comment-form input").forEach(function(inp){
      inp.addEventListener("keydown", function(e){ if (e.key==="Enter"){ e.preventDefault(); inp.parentElement.querySelector(".comment-submit").click(); } });
    });
  }

  // 提交创意
  var pending = null;
  var descEl = document.getElementById("ideaDesc"), charEl = document.getElementById("charCount");
  descEl.addEventListener("input", function(){ charEl.textContent = descEl.value.length; });

  document.getElementById("ideaForm").addEventListener("submit", function(e){
    e.preventDefault();
    var t = document.getElementById("ideaTitle").value.trim();
    var d = descEl.value.trim();
    var c = document.getElementById("ideaCategory").value;
    if (!t || !d || !c) { toast("请填写完整信息"); return; }
    pending = {title:t,desc:d,cat:c};
    var m = document.getElementById("registerModal");
    var ni = document.getElementById("nicknameInput");
    if (savedNickname) ni.value = savedNickname;
    m.classList.add("show");
    setTimeout(function(){ ni.focus(); }, 150);
  });

  document.getElementById("registerConfirm").addEventListener("click", function(){
    var ni = document.getElementById("nicknameInput"), nick = ni.value.trim();
    if (!nick) { toast("请输入昵称"); ni.focus(); return; }
    if (nick.length > 20) { toast("昵称不能超过20个字符"); return; }
    try { localStorage.setItem(NICK_KEY, nick); savedNickname = nick; } catch(e) {}
    api("/api/ideas", {method:"POST",body:{title:pending.title,desc:pending.desc,category:pending.cat,author:nick}}).then(function(d){
      if (d.error) { toast(d.error); return; }
      document.getElementById("ideaTitle").value = "";
      descEl.value = ""; charEl.textContent = "0";
      pending = null;
      document.getElementById("registerModal").classList.remove("show");
      loadIdeas(); toast("创意发布成功！🎉");
    }).catch(function(){ toast("发布失败，请重试"); });
  });

  document.getElementById("registerModal").addEventListener("click", function(e){ if (e.target===this){ this.classList.remove("show"); pending=null; } });
  document.getElementById("nicknameInput").addEventListener("keydown", function(e){ if (e.key==="Enter"){ e.preventDefault(); document.getElementById("registerConfirm").click(); } });

  // 搜索
  var st, si = document.getElementById("searchInput"), sc = document.getElementById("searchClear");
  function doSearch(){
    searchQuery = si.value.trim(); sc.style.display = searchQuery?"block":"none";
    if (searchQuery){ currentCat="all"; setCat("all"); }
    loadIdeas();
  }
  si.addEventListener("input", function(){ clearTimeout(st); st = setTimeout(doSearch,300); });
  si.addEventListener("keydown", function(e){ if (e.key==="Enter"){ e.preventDefault(); clearTimeout(st); doSearch(); } });
  document.getElementById("searchBtn").addEventListener("click", function(){ clearTimeout(st); doSearch(); });
  sc.addEventListener("click", function(){ si.value=""; searchQuery=""; sc.style.display="none"; loadIdeas(); si.focus(); });

  // 分类
  function setCat(cat){
    document.querySelectorAll(".cat-card").forEach(function(c){ c.classList.remove("active"); });
    var a = document.querySelector('.cat-card[data-cat="'+cat+'"]'); if (a) a.classList.add("active");
  }
  document.querySelectorAll(".cat-card").forEach(function(card){
    card.addEventListener("click", function(){
      currentCat = card.dataset.cat;
      if (searchQuery){ si.value=""; searchQuery=""; sc.style.display="none"; }
      setCat(currentCat); loadIdeas();
    });
  });

  // 排序
  document.querySelectorAll(".filter-btn").forEach(function(btn){
    btn.addEventListener("click", function(){
      document.querySelectorAll(".filter-btn").forEach(function(b){ b.classList.remove("active"); });
      btn.classList.add("active"); currentSort = btn.dataset.sort; loadIdeas();
    });
  });

  loadIdeas();
})();