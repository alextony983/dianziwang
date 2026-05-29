// ===== 点子王 - 后端服务器 =====
// 纯 Node.js 内置模块，零依赖。启动: node server.js

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const PUBLIC_DIR = path.join(__dirname, 'public');

// 默认管理员密码（首次启动自动生成，SHA256 哈希存储）
const ADMIN_CONFIG_FILE = path.join(DATA_DIR, 'admin.json');

// ===== 工具函数 =====
function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function readJSON(filepath, defaultVal) {
  try {
    if (fs.existsSync(filepath)) {
      return JSON.parse(fs.readFileSync(filepath, 'utf8'));
    }
  } catch (e) { /* ignore */ }
  return defaultVal;
}

function writeJSON(filepath, data) {
  // 原子写入：先写临时文件再重命名
  const tmp = filepath + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filepath);
}

function hashPassword(pwd) {
  return crypto.createHash('sha256').update(pwd).digest('hex');
}

function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

// ===== 初始化 =====
ensureDir(DATA_DIR);

// 管理员初始化
let adminConfig = readJSON(ADMIN_CONFIG_FILE, null);
if (!adminConfig) {
  adminConfig = {
    username: 'admin',
    passwordHash: hashPassword('admin123'),
    tokens: {}
  };
  writeJSON(ADMIN_CONFIG_FILE, adminConfig);
  console.log('[初始化] 管理员账号已创建: admin / admin123');
  console.log('[初始化] 请尽快修改密码！');
}

// 数据文件
const IDEAS_FILE = path.join(DATA_DIR, 'ideas.json');
const VOTES_FILE = path.join(DATA_DIR, 'votes.json');

let ideas = readJSON(IDEAS_FILE, []);
let votes = readJSON(VOTES_FILE, {});

function saveIdeas() { writeJSON(IDEAS_FILE, ideas); }
function saveVotes() { writeJSON(VOTES_FILE, votes); }

// ===== MIME 类型 =====
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

// ===== 静态文件服务 =====
function serveStatic(res, filepath) {
  const ext = path.extname(filepath).toLowerCase();
  const contentType = MIME[ext] || 'application/octet-stream';

  try {
    const content = fs.readFileSync(filepath);
    res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-cache' });
    res.end(content);
  } catch (e) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
  }
}

// ===== JSON 响应 =====
function json(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(data));
}

// ===== 请求体解析 =====
function parseBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try { resolve(JSON.parse(body)); }
      catch (e) { resolve({}); }
    });
  });
}

// ===== 路由 =====
async function handleAPI(req, res, pathname, method) {
  const segments = pathname.replace('/api/', '').split('/').filter(Boolean);
  const resource = segments[0];
  const id = segments[1];

  // CORS
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    });
    res.end();
    return true;
  }

  // === 创意 API ===
  if (resource === 'ideas') {
    // GET /api/ideas - 获取创意列表
    if (method === 'GET' && !id) {
      const url = new URL(req.url, 'http://localhost');
      const cat = url.searchParams.get('cat') || '';
      const sort = url.searchParams.get('sort') || 'newest';
      const q = (url.searchParams.get('q') || '').toLowerCase();

      let filtered = ideas.slice();

      // 分类筛选
      if (cat && cat !== 'all') {
        filtered = filtered.filter(i => i.category === cat);
      }

      // 搜索
      if (q) {
        filtered = filtered.filter(i =>
          (i.author && i.author.toLowerCase().includes(q)) ||
          i.title.toLowerCase().includes(q) ||
          i.desc.toLowerCase().includes(q)
        );
      }

      // 排序
      switch (sort) {
        case 'hottest':
          filtered.sort((a, b) =>
            (b.votes.support + b.votes.oppose + b.votes.neutral + b.comments.length) -
            (a.votes.support + a.votes.oppose + a.votes.neutral + a.comments.length)
          );
          break;
        case 'support':
          filtered.sort((a, b) => b.votes.support - a.votes.support);
          break;
        default: // newest
          filtered.sort((a, b) => b.createdAt - a.createdAt);
      }

      // 附加当前用户的投票状态（通过 IP 判断）
      const clientIP = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '';
      const enriched = filtered.map(idea => ({
        ...idea,
        userVote: (votes[clientIP] && votes[clientIP][idea.id]) || null
      }));

      return json(res, enriched);
    }

    // POST /api/ideas - 提交创意
    if (method === 'POST' && !id) {
      const body = await parseBody(req);
      const { title, desc, category, author } = body;

      if (!title || !desc || !category || !author) {
        return json(res, { error: '请填写完整信息' }, 400);
      }
      if (title.length > 60) return json(res, { error: '标题不能超过60个字符' }, 400);
      if (desc.length > 500) return json(res, { error: '描述不能超过500个字符' }, 400);
      if (author.length > 20) return json(res, { error: '昵称不能超过20个字符' }, 400);

      const idea = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
        title,
        desc,
        category,
        author,
        votes: { support: 0, oppose: 0, neutral: 0 },
        comments: [],
        createdAt: Date.now()
      };

      ideas.push(idea);
      saveIdeas();
      return json(res, idea, 201);
    }

    // POST /api/ideas/:id/vote - 投票
    if (method === 'POST' && id && segments[2] === 'vote') {
      const body = await parseBody(req);
      const { type } = body;
      if (!['support', 'oppose', 'neutral'].includes(type)) {
        return json(res, { error: '无效的投票类型' }, 400);
      }

      const idea = ideas.find(i => i.id === id);
      if (!idea) return json(res, { error: '创意不存在' }, 404);

      const clientIP = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '';
      if (!votes[clientIP]) votes[clientIP] = {};

      const prevVote = votes[clientIP][id];

      if (prevVote === type) {
        // 取消投票
        idea.votes[type] = Math.max(0, idea.votes[type] - 1);
        delete votes[clientIP][id];
        saveIdeas(); saveVotes();
        return json(res, { ...idea, userVote: null, message: '投票已取消' });
      }

      // 撤销旧票，投新票
      if (prevVote && idea.votes[prevVote] !== undefined) {
        idea.votes[prevVote] = Math.max(0, idea.votes[prevVote] - 1);
      }
      idea.votes[type] = (idea.votes[type] || 0) + 1;
      votes[clientIP][id] = type;

      saveIdeas(); saveVotes();
      return json(res, { ...idea, userVote: type });
    }

    // POST /api/ideas/:id/comment - 留言
    if (method === 'POST' && id && segments[2] === 'comment') {
      const body = await parseBody(req);
      const { text } = body;
      if (!text || !text.trim()) return json(res, { error: '留言不能为空' }, 400);
      if (text.length > 200) return json(res, { error: '留言不能超过200个字符' }, 400);

      const idea = ideas.find(i => i.id === id);
      if (!idea) return json(res, { error: '创意不存在' }, 404);

      idea.comments.push({ text: text.trim(), time: Date.now() });
      saveIdeas();
      return json(res, idea);
    }

    // DELETE /api/ideas/:id - 管理员删除创意
    if (method === 'DELETE' && id) {
      if (!checkAdmin(req)) return json(res, { error: '未授权' }, 401);

      const idx = ideas.findIndex(i => i.id === id);
      if (idx === -1) return json(res, { error: '创意不存在' }, 404);

      ideas.splice(idx, 1);
      saveIdeas();
      return json(res, { message: '删除成功' });
    }
  }

  // === 管理员 API ===
  if (resource === 'admin') {
    // POST /api/admin/login
    if (method === 'POST' && segments[1] === 'login') {
      const body = await parseBody(req);
      const { username, password } = body;

      if (username !== adminConfig.username ||
          hashPassword(password) !== adminConfig.passwordHash) {
        return json(res, { error: '账号或密码错误' }, 401);
      }

      const token = generateToken();
      adminConfig.tokens[token] = Date.now();
      writeJSON(ADMIN_CONFIG_FILE, adminConfig);

      return json(res, { token, message: '登录成功' });
    }

    // GET /api/admin/check - 验证 token
    if (method === 'GET' && segments[1] === 'check') {
      if (!checkAdmin(req)) return json(res, { valid: false }, 401);
      return json(res, { valid: true, username: adminConfig.username });
    }

    // PUT /api/admin/password - 修改密码
    if (method === 'PUT' && segments[1] === 'password') {
      if (!checkAdmin(req)) return json(res, { error: '未授权' }, 401);
      const body = await parseBody(req);
      const { newPassword } = body;
      if (!newPassword || newPassword.length < 6) {
        return json(res, { error: '密码至少6个字符' }, 400);
      }
      adminConfig.passwordHash = hashPassword(newPassword);
      adminConfig.tokens = {}; // 清除所有登录会话，强制重新登录
      writeJSON(ADMIN_CONFIG_FILE, adminConfig);
      return json(res, { message: '密码修改成功，请重新登录' });
    }

    // GET /api/admin/stats - 统计数据
    if (method === 'GET' && segments[1] === 'stats') {
      if (!checkAdmin(req)) return json(res, { error: '未授权' }, 401);
      return json(res, {
        totalIdeas: ideas.length,
        totalVotes: ideas.reduce((s, i) => s + i.votes.support + i.votes.oppose + i.votes.neutral, 0),
        totalComments: ideas.reduce((s, i) => s + i.comments.length, 0),
        categories: [...new Set(ideas.map(i => i.category))].length
      });
    }
  }

  return false;
}

function checkAdmin(req) {
  const auth = req.headers['authorization'] || '';
  const token = auth.replace('Bearer ', '');
  if (!token || !adminConfig.tokens[token]) return false;

  // Token 有效期 24 小时
  const created = adminConfig.tokens[token];
  if (Date.now() - created > 24 * 60 * 60 * 1000) {
    delete adminConfig.tokens[token];
    writeJSON(ADMIN_CONFIG_FILE, adminConfig);
    return false;
  }
  return true;
}

// ===== HTTP 服务器 =====
const server = http.createServer(async (req, res) => {
  const parsed = new URL(req.url, 'http://localhost');
  const pathname = parsed.pathname;
  const method = req.method.toUpperCase();

  // API 路由
  if (pathname.startsWith('/api/')) {
    const handled = await handleAPI(req, res, pathname, method);
    if (!handled) {
      json(res, { error: '未知 API 端点' }, 404);
    }
    return;
  }

  // 静态文件
  let filepath = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname);
  // 防止目录遍历
  if (!filepath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  serveStatic(res, filepath);
});

server.listen(PORT, () => {
  console.log('========================================');
  console.log('  点子王 - 服务器已启动');
  console.log('  访问地址: http://localhost:' + PORT);
  console.log('  管理后台: http://localhost:' + PORT + '/admin.html');
  console.log('  默认管理员: admin / admin123');
  console.log('========================================');
});