// ===== 点子王 v3.0 =====
// 公共网站 + HTTPS + 付费会员 + 管理后台
// 纯 Node.js 内置模块，零依赖。启动: node server.js

const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { URL } = require("url");

// ============================================================
// === 配置
// ============================================================
const CONFIG = {
  HTTP_PORT: parseInt(process.env.HTTP_PORT || "80", 10),
  HTTPS_PORT: parseInt(process.env.HTTPS_PORT || "443", 10),
  DEV_PORT: parseInt(process.env.PORT || "3000", 10),
  DOMAIN: process.env.DOMAIN || "yidianidea.com",
  NODE_ENV: process.env.NODE_ENV || "development",
  SSL_KEY: process.env.SSL_KEY_PATH || path.join(__dirname, "ssl", "privkey.pem"),
  SSL_CERT: process.env.SSL_CERT_PATH || path.join(__dirname, "ssl", "fullchain.pem"),
  MEMBERSHIP: {
    free: { name: "免费版", price: 0, maxIdeas: 5, maxComments: 20, features: ["浏览创意","投票","基础搜索"] },
    pro: { name: "Pro会员", price: 29.9, maxIdeas: 50, maxComments: 200, features: ["所有免费功能","高级搜索","优先展示","数据导出","自定义昵称"] },
    enterprise: { name: "企业版", price: 99.9, maxIdeas: -1, maxComments: -1, features: ["所有Pro功能","无限发布","API接入","品牌定制","专属客服","团队协作"] }
  },
  RATE_LIMIT: { windowMs: 60000, max: 60 },
  TOKEN_EXPIRY: 24 * 60 * 60 * 1000
};

CONFIG.HTTP_PORT = parseInt(process.env.PORT || process.env.HTTP_PORT || "3000", 10);
if (CONFIG.NODE_ENV === "development") {
  CONFIG.HTTPS_PORT = null;
}

const DATA_DIR = path.join(__dirname, "data");
const PUBLIC_DIR = path.join(__dirname, "public");
const ADMIN_CONFIG_FILE = path.join(DATA_DIR, "admin.json");

// ===== 创建 SSL 目录 =====
function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}
ensureDir(DATA_DIR);
const sslDir = path.join(__dirname, "ssl");
ensureDir(sslDir);

// ===== 工具函数 =====
function readJSON(filepath, defaultVal) {
  try {
    if (fs.existsSync(filepath)) return JSON.parse(fs.readFileSync(filepath, "utf8"));
  } catch (e) { /* ignore */ }
  return defaultVal;
}

function writeJSON(filepath, data) {
  const tmp = filepath + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, filepath);
}

function hashPassword(pwd) {
  return crypto.createHash("sha256").update(pwd).digest("hex");
}

function generateToken() {
  return crypto.randomBytes(32).toString("hex");
}

// ===== 初始化数据 =====
let adminConfig = readJSON(ADMIN_CONFIG_FILE, null);
if (!adminConfig) {
  adminConfig = { username: "admin", passwordHash: hashPassword("admin123"), tokens: {} };
  writeJSON(ADMIN_CONFIG_FILE, adminConfig);
  console.log("[初始化] 管理员账号: admin / admin123，请尽快修改密码！");
}

const IDEAS_FILE = path.join(DATA_DIR, "ideas.json");
const VOTES_FILE = path.join(DATA_DIR, "votes.json");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const ORDERS_FILE = path.join(DATA_DIR, "orders.json");
const SETTINGS_FILE = path.join(DATA_DIR, "settings.json");
const MODERATION_FILE = path.join(DATA_DIR, "moderation.json");

let ideas = readJSON(IDEAS_FILE, []);
let votes = readJSON(VOTES_FILE, {});
let users = readJSON(USERS_FILE, []);
let orders = readJSON(ORDERS_FILE, []);
let siteSettings = readJSON(SETTINGS_FILE, {
  siteName: "点子王",
  siteDesc: "每个灵感都值得被看见",
  announcement: "",
  maintenance: false,
  allowRegister: true,
  featuredIdeas: []
});
let moderationQueue = readJSON(MODERATION_FILE, []);

function saveIdeas() { writeJSON(IDEAS_FILE, ideas); }
function saveVotes() { writeJSON(VOTES_FILE, votes); }
function saveUsers() { writeJSON(USERS_FILE, users); }
function saveOrders() { writeJSON(ORDERS_FILE, orders); }
function saveSettings() { writeJSON(SETTINGS_FILE, siteSettings); }
function saveModeration() { writeJSON(MODERATION_FILE, moderationQueue); }

// ===== MIME 类型 =====
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2"
};

// ===== 安全头 =====
function setSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-XSS-Protection", "1; mode=block");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
}

// ===== 限流 =====
const rateMap = new Map();
function checkRateLimit(ip) {
  const now = Date.now();
  const record = rateMap.get(ip) || { count: 0, start: now };
  if (now - record.start > CONFIG.RATE_LIMIT.windowMs) {
    record.count = 0;
    record.start = now;
  }
  record.count++;
  rateMap.set(ip, record);
  return record.count <= CONFIG.RATE_LIMIT.max;
}
setInterval(() => {
  const cutoff = Date.now() - CONFIG.RATE_LIMIT.windowMs;
  for (const [ip, r] of rateMap) { if (r.start < cutoff) rateMap.delete(ip); }
}, 60000);

function getIP(req) {
  return req.headers["x-forwarded-for"]?.split(",")[0]?.trim()
    || req.headers["x-real-ip"]
    || req.socket.remoteAddress
    || "127.0.0.1";
}

// ===== 静态文件 =====
function serveStatic(res, filepath) {
  const ext = path.extname(filepath).toLowerCase();
  const contentType = MIME[ext] || "application/octet-stream";
  try {
    const content = fs.readFileSync(filepath);
    res.writeHead(200, { "Content-Type": contentType, "Cache-Control": "no-cache" });
    res.end(content);
  } catch (e) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("404 Not Found");
  }
}

// ===== JSON 响应 =====
function json(res, data, status) {
  status = status || 200;
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*"
  });
  res.end(JSON.stringify(data));
  return true;
}

// ===== 请求体解析 =====
function parseBody(req) {
  return new Promise(function(resolve) {
    var body = "";
    req.on("data", function(chunk) { body += chunk; });
    req.on("end", function() {
      try { resolve(JSON.parse(body)); }
      catch (e) { resolve({}); }
    });
  });
}

// ===== 认证 =====
function checkAdmin(req) {
  var auth = req.headers["authorization"] || "";
  var token = auth.replace("Bearer ", "");
  if (!token || !adminConfig.tokens[token]) return false;
  if (Date.now() - adminConfig.tokens[token] > CONFIG.TOKEN_EXPIRY) {
    delete adminConfig.tokens[token];
    writeJSON(ADMIN_CONFIG_FILE, adminConfig);
    return false;
  }
  return true;
}

function checkUser(req) {
  var auth = req.headers["authorization"] || "";
  var token = auth.replace("Bearer ", "");
  if (!token) return null;
  var user = users.find(function(u) { return u.tokens && u.tokens[token]; });
  if (!user) return null;
  if (Date.now() - user.tokens[token] > CONFIG.TOKEN_EXPIRY) {
    delete user.tokens[token];
    saveUsers();
    return null;
  }
  return user;
}

// ============================================================
// === API 路由
// ============================================================
async function handleAPI(req, res, pathname, method) {
  var segments = pathname.replace("/api/", "").split("/").filter(Boolean);
  var resource = segments[0];
  var id = segments[1];
  var clientIP = getIP(req);

  // CORS preflight
  if (method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    });
    res.end();
    return true;
  }

  // 限流
  if (!checkRateLimit(clientIP)) {
    return json(res, { error: "请求过于频繁，请稍后再试" }, 429);
  }

  // ============================
  // 公开 API
  // ============================

  // --- 网站配置 ---
  if (resource === "site" && method === "GET") {
    return json(res, {
      siteName: siteSettings.siteName,
      siteDesc: siteSettings.siteDesc,
      announcement: siteSettings.announcement,
      maintenance: siteSettings.maintenance,
      membership: CONFIG.MEMBERSHIP
    });
  }

  // --- 创意 API ---
  if (resource === "ideas") {
    // GET /api/ideas - 获取创意列表
    if (method === "GET" && !id) {
      var url = new URL(req.url, "http://localhost");
      var cat = url.searchParams.get("cat") || "";
      var sort = url.searchParams.get("sort") || "newest";
      var q = (url.searchParams.get("q") || "").toLowerCase();

      var filtered = ideas.slice();
      if (cat && cat !== "all") filtered = filtered.filter(function(i) { return i.category === cat; });
      if (q) {
        filtered = filtered.filter(function(i) {
          return (i.author && i.author.toLowerCase().includes(q)) ||
            i.title.toLowerCase().includes(q) ||
            i.desc.toLowerCase().includes(q);
        });
      }

      switch (sort) {
        case "hottest":
          filtered.sort(function(a, b) {
            return (b.votes.support + b.votes.oppose + b.votes.neutral + b.comments.length) -
              (a.votes.support + a.votes.oppose + a.votes.neutral + a.comments.length);
          });
          break;
        case "support":
          filtered.sort(function(a, b) { return b.votes.support - a.votes.support; });
          break;
        default:
          filtered.sort(function(a, b) { return b.createdAt - a.createdAt; });
      }

      var result = filtered.map(function(i) {
        return Object.assign({}, i, { userVote: (votes[clientIP] || {})[i.id] || null });
      });
      return json(res, result);
    }

    // POST /api/ideas - 发布创意
    if (method === "POST" && !id) {
      var body = await parseBody(req);
      var title = (body.title || "").trim();
      var desc = (body.desc || "").trim();
      var category = body.category;
      var author = (body.author || "").trim();

      if (!title || !desc || !category) return json(res, { error: "请填写完整信息" }, 400);
      if (title.length > 60) return json(res, { error: "标题不能超过60个字符" }, 400);
      if (desc.length > 500) return json(res, { error: "描述不能超过500个字符" }, 400);
      if (!author)

        return json(res, { error: "请先设置昵称" }, 400);

      // 检查免费用户发布限制
      if (author) {
        var u = users.find(function(u) { return u.nickname === author; });
        if (u && u.membership === "free") {
          var userIdeas = ideas.filter(function(i) { return i.author === author; });
          if (userIdeas.length >= CONFIG.MEMBERSHIP.free.maxIdeas) {
            return json(res, { error: "免费版最多发布" + CONFIG.MEMBERSHIP.free.maxIdeas + "条创意，请升级会员" }, 403);
          }
        }
      }

      var idea = {
        id: crypto.randomUUID(),
        title: title,
        desc: desc,
        category: category,
        author: author,
        createdAt: Date.now(),
        votes: { support: 0, oppose: 0, neutral: 0 },
        comments: []
      };
      ideas.push(idea);
      saveIdeas();
      return json(res, idea);
    }

    // POST /api/ideas/:id/vote - 投票
    if (method === "POST" && id && segments[2] === "vote") {
      var body = await parseBody(req);
      var type = body.type;
      if (["support", "oppose", "neutral"].indexOf(type) === -1) {
        return json(res, { error: "无效的投票类型" }, 400);
      }
      var idea = ideas.find(function(i) { return i.id === id; });
      if (!idea) return json(res, { error: "创意不存在" }, 404);

      votes[clientIP] = votes[clientIP] || {};
      if (votes[clientIP][id]) {
        return json(res, { error: '你已经投过票了，不能修改' }, 403);
      }
      idea.votes[type] = (idea.votes[type] || 0) + 1;
      votes[clientIP][id] = type;
      saveIdeas();
      saveVotes();
      return json(res, Object.assign({}, idea, { userVote: type }));
    }

    // POST /api/ideas/:id/comment - 留言
    if (method === "POST" && id && segments[2] === "comment") {
      var body = await parseBody(req);
      var text = (body.text || "").trim();
      if (!text) return json(res, { error: "留言不能为空" }, 400);
      if (text.length > 200) return json(res, { error: "留言不能超过200个字符" }, 400);
      var idea = ideas.find(function(i) { return i.id === id; });
      if (!idea) return json(res, { error: "创意不存在" }, 404);
      idea.comments.push({ text: text, time: Date.now() });
      saveIdeas();
      return json(res, idea);
    }

    // DELETE /api/ideas/:id - 管理员删除
    if (method === "DELETE" && id) {
      if (!checkAdmin(req)) return json(res, { error: "未授权" }, 401);
      var idx = ideas.findIndex(function(i) { return i.id === id; });
      if (idx === -1) return json(res, { error: "创意不存在" }, 404);
      ideas.splice(idx, 1);
      saveIdeas();
      return json(res, { message: "删除成功" });
    }
  }

  // --- 用户 API ---
  if (resource === "users") {
    if (method === "POST" && segments[1] === "register") {
      if (!siteSettings.allowRegister) return json(res, { error: "注册已关闭" }, 403);
      var body = await parseBody(req);
      var nickname = (body.nickname || "").trim();
      var email = (body.email || "").trim();
      var password = body.password || "";
      if (!nickname || nickname.length < 2) return json(res, { error: "昵称至少2个字符" }, 400);
      if (users.find(function(u) { return u.nickname === nickname; })) {
        return json(res, { error: "昵称已被使用" }, 409);
      }

      var user = {
        id: crypto.randomUUID(),
        nickname: nickname,
        email: email,
        passwordHash: password ? hashPassword(password) : "",
        membership: "free",
        membershipExpiry: null,
        createdAt: Date.now(),
        lastLogin: Date.now(),
        tokens: {}
      };
      users.push(user);
      var token = generateToken();
      user.tokens[token] = Date.now();
      saveUsers();
      return json(res, {
        user: { id: user.id, nickname: user.nickname, membership: user.membership },
        token: token
      });
    }

    if (method === "POST" && segments[1] === "login") {
      var body = await parseBody(req);
      var nickname = (body.nickname || "").trim();
      var password = body.password || "";
      var user = users.find(function(u) { return u.nickname === nickname; });
      if (!user || !user.passwordHash || hashPassword(password) !== user.passwordHash) {
        return json(res, { error: "昵称或密码错误" }, 401);
      }
      user.lastLogin = Date.now();
      var token = generateToken();
      user.tokens = user.tokens || {};
      user.tokens[token] = Date.now();
      saveUsers();
      return json(res, {
        user: { id: user.id, nickname: user.nickname, membership: user.membership, membershipExpiry: user.membershipExpiry },
        token: token
      });
    }

    if (method === "GET" && segments[1] === "me") {
      var u = checkUser(req);
      if (!u) return json(res, { error: "未登录" }, 401);
      return json(res, {
        id: u.id, nickname: u.nickname, email: u.email,
        membership: u.membership, membershipExpiry: u.membershipExpiry,
        createdAt: u.createdAt
      });
    }

    if (method === "PUT" && segments[1] === "membership") {
      if (!checkAdmin(req)) return json(res, { error: "未授权" }, 401);
      var body = await parseBody(req);
      var userId = body.userId;
      var tier = body.tier;
      var durationDays = body.durationDays || 30;
      var user = users.find(function(u) { return u.id === userId; });
      if (!user) return json(res, { error: "用户不存在" }, 404);
      if (!CONFIG.MEMBERSHIP[tier]) return json(res, { error: "无效的会员等级" }, 400);
      user.membership = tier;
      user.membershipExpiry = Date.now() + durationDays * 86400000;
      saveUsers();
      return json(res, {
        user: { id: user.id, nickname: user.nickname, membership: user.membership, membershipExpiry: user.membershipExpiry }
      });
    }
  }

  // --- 支付 API ---
  if (resource === "payment") {
    if (method === "POST" && !segments[1]) {
      var body = await parseBody(req);
      var tier = body.tier;
      if (!CONFIG.MEMBERSHIP[tier] || tier === "free") return json(res, { error: "无效的会员等级" }, 400);
      var order = {
        id: "ORD" + Date.now() + crypto.randomBytes(4).toString("hex"),
        tier: tier,
        amount: CONFIG.MEMBERSHIP[tier].price,
        status: "pending",
        clientIP: clientIP,
        userId: (checkUser(req) || {}).id || null,
        createdAt: Date.now(),
        paidAt: null,
        transactionId: null
      };
      orders.push(order);
      saveOrders();
      return json(res, {
        orderId: order.id,
        amount: order.amount,
        tier: tier,
        tierName: CONFIG.MEMBERSHIP[tier].name,
        paymentMethods: ["alipay", "wechat", "stripe"],
        paymentUrl: null
      });
    }

    if (method === "GET" && segments[1] === "order" && segments[2]) {
      var order = orders.find(function(o) { return o.id === segments[2]; });
      if (!order) return json(res, { error: "订单不存在" }, 404);
      return json(res, order);
    }
  }

  // ============================
  // 管理员 API
  // ============================
  if (resource === "admin") {
    // 登录
    if (method === "POST" && segments[1] === "login") {
      var body = await parseBody(req);
      var username = (body.username || "").trim();
      var password = body.password || "";
      if (username !== adminConfig.username || hashPassword(password) !== adminConfig.passwordHash) {
        return json(res, { error: "账号或密码错误" }, 401);
      }
      var token = generateToken();
      adminConfig.tokens[token] = Date.now();
      writeJSON(ADMIN_CONFIG_FILE, adminConfig);
      return json(res, { token: token, message: "登录成功" });
    }

    // 验证 token
    if (method === "GET" && segments[1] === "check") {
      if (!checkAdmin(req)) return json(res, { valid: false }, 401);
      return json(res, { valid: true, username: adminConfig.username });
    }

    // 修改密码
    if (method === "PUT" && segments[1] === "password") {
      if (!checkAdmin(req)) return json(res, { error: "未授权" }, 401);
      var body = await parseBody(req);
      var newPassword = body.newPassword || "";
      if (!newPassword || newPassword.length < 6) return json(res, { error: "密码至少6个字符" }, 400);
      adminConfig.passwordHash = hashPassword(newPassword);
      adminConfig.tokens = {};
      writeJSON(ADMIN_CONFIG_FILE, adminConfig);
      return json(res, { message: "密码修改成功，请重新登录" });
    }

    // 统计数据
    if (method === "GET" && segments[1] === "stats") {
      if (!checkAdmin(req)) return json(res, { error: "未授权" }, 401);
      return json(res, {
        totalIdeas: ideas.length,
        totalVotes: ideas.reduce(function(s, i) { return s + i.votes.support + i.votes.oppose + i.votes.neutral; }, 0),
        totalComments: ideas.reduce(function(s, i) { return s + i.comments.length; }, 0),
        categories: new Set(ideas.map(function(i) { return i.category; })).size
      });
    }

    // 网站设置
    if (method === "GET" && segments[1] === "settings") {
      if (!checkAdmin(req)) return json(res, { error: "未授权" }, 401);
      return json(res, siteSettings);
    }
    if (method === "PUT" && segments[1] === "settings") {
      if (!checkAdmin(req)) return json(res, { error: "未授权" }, 401);
      var body = await parseBody(req);
      var keys = ["siteName", "siteDesc", "announcement", "maintenance", "allowRegister", "featuredIdeas"];
      keys.forEach(function(k) { if (body[k] !== undefined) siteSettings[k] = body[k]; });
      saveSettings();
      return json(res, siteSettings);
    }

    // 用户列表
    if (method === "GET" && segments[1] === "users") {
      if (!checkAdmin(req)) return json(res, { error: "未授权" }, 401);
      return json(res, users.map(function(u) {
        return {
          id: u.id, nickname: u.nickname, email: u.email,
          membership: u.membership, membershipExpiry: u.membershipExpiry,
          createdAt: u.createdAt, lastLogin: u.lastLogin
        };
      }));
    }

    // 更新用户
    if (method === "PUT" && segments[1] === "users" && segments[2]) {
      if (!checkAdmin(req)) return json(res, { error: "未授权" }, 401);
      var body = await parseBody(req);
      var user = users.find(function(u) { return u.id === segments[2]; });
      if (!user) return json(res, { error: "用户不存在" }, 404);
      if (body.membership) user.membership = body.membership;
      if (body.membershipExpiry !== undefined) user.membershipExpiry = body.membershipExpiry;
      saveUsers();
      return json(res, { id: user.id, nickname: user.nickname, membership: user.membership, membershipExpiry: user.membershipExpiry });
    }

    // 订单列表
    if (method === "GET" && segments[1] === "orders") {
      if (!checkAdmin(req)) return json(res, { error: "未授权" }, 401);
      return json(res, orders);
    }

    // 审核队列
    if (method === "GET" && segments[1] === "moderation") {
      if (!checkAdmin(req)) return json(res, { error: "未授权" }, 401);
      return json(res, moderationQueue);
    }
    if (method === "POST" && segments[1] === "moderation") {
      if (!checkAdmin(req)) return json(res, { error: "未授权" }, 401);
      var body = await parseBody(req);
      var ideaId = body.ideaId;
      var action = body.action;
      var idx = moderationQueue.findIndex(function(m) { return m.ideaId === ideaId; });
      if (idx !== -1) {
        if (action === "reject") {
          var ideaIdx = ideas.findIndex(function(i) { return i.id === ideaId; });
          if (ideaIdx !== -1) ideas.splice(ideaIdx, 1);
          saveIdeas();
        }
        moderationQueue.splice(idx, 1);
        saveModeration();
      }
      return json(res, { message: "ok" });
    }

    // 数据分析
    if (method === "GET" && segments[1] === "analytics") {
      if (!checkAdmin(req)) return json(res, { error: "未授权" }, 401);
      var now = Date.now();
      var dayMs = 86400000;
      return json(res, {
        totalIdeas: ideas.length,
        totalUsers: users.length,
        totalOrders: orders.length,
        totalRevenue: orders.filter(function(o) { return o.status === "paid"; }).reduce(function(s, o) { return s + o.amount; }, 0),
        weekIdeas: ideas.filter(function(i) { return now - i.createdAt < 7 * dayMs; }).length,
        monthIdeas: ideas.filter(function(i) { return now - i.createdAt < 30 * dayMs; }).length,
        totalVotes: ideas.reduce(function(s, i) { return s + i.votes.support + i.votes.oppose + i.votes.neutral; }, 0),
        totalComments: ideas.reduce(function(s, i) { return s + i.comments.length; }, 0),
        categories: new Set(ideas.map(function(i) { return i.category; })).size,
        memberStats: {
          free: users.filter(function(u) { return u.membership === "free"; }).length,
          pro: users.filter(function(u) { return u.membership === "pro"; }).length,
          enterprise: users.filter(function(u) { return u.membership === "enterprise"; }).length
        }
      });
    }
  }

  return false;
}

// ============================================================
// === HTTP 服务器
// ============================================================
var handler = async function(req, res) {
  setSecurityHeaders(res);
  var parsed = new URL(req.url, "http://localhost");
  var pathname = parsed.pathname;
  var method = req.method.toUpperCase();

  if (siteSettings.maintenance && !pathname.startsWith("/api/admin") && pathname !== "/admin.html") {
    res.writeHead(503, { "Content-Type": "text/html; charset=utf-8" });
    res.end("<html><body style=\"text-align:center;padding:100px;font-family:sans-serif\"><h1>🚧 网站维护中</h1><p>我们正在进行系统升级，请稍后再来。</p></body></html>");
    return;
  }

  if (pathname.startsWith("/api/")) {
    var handled = await handleAPI(req, res, pathname, method);
    if (!handled) json(res, { error: "未知 API 端点" }, 404);
    return;
  }

  var filepath = path.join(PUBLIC_DIR, pathname === "/" ? "index.html" : pathname);
  if (!filepath.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end("Forbidden"); return; }
  serveStatic(res, filepath);
};

// ===== 启动 =====
var httpServer = http.createServer(handler);
var port = CONFIG.HTTP_PORT;

httpServer.listen(port, function() {
  console.log("========================================");
  console.log("  点子王 v3.0 - 服务器已启动");
  console.log("  域名: https://" + CONFIG.DOMAIN);
  if (CONFIG.NODE_ENV === "development") {
    console.log("  本地: http://localhost:" + port);
  }
  console.log("  管理后台: /admin.html");
  console.log("  默认管理员: admin / admin123");
  console.log("  环境: " + CONFIG.NODE_ENV);
  console.log("========================================");
});

// 尝试启动 HTTPS（需要有效证书）
if (CONFIG.HTTPS_PORT && CONFIG.NODE_ENV === "production") {
  try {
    if (fs.existsSync(CONFIG.SSL_KEY) && fs.existsSync(CONFIG.SSL_CERT)) {
      var sslOptions = {
        key: fs.readFileSync(CONFIG.SSL_KEY),
        cert: fs.readFileSync(CONFIG.SSL_CERT)
      };
      https.createServer(sslOptions, handler).listen(CONFIG.HTTPS_PORT, function() {
        console.log("[HTTPS] 安全连接已启动，端口 " + CONFIG.HTTPS_PORT);
      });
    } else {
      console.log("[SSL] 证书文件不存在，仅启动 HTTP。");
      console.log("  请将证书放入 ssl/privkey.pem 和 ssl/fullchain.pem");
    }
  } catch (e) {
    console.log("[SSL] 证书加载失败: " + e.message);
  }
}
