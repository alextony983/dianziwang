# 点子王 v3.0 — 部署指南

## 📋 系统要求
- **Node.js** >= 14.0.0（推荐 18 LTS）
- **操作系统**：Linux（推荐 Ubuntu 20.04+）/ Windows Server / macOS
- **域名**：已备案的 .com 或 .cn 域名，DNS 指向服务器 IP
- **零外部依赖**：纯 Node.js 内置模块，无需 npm install

---

## 🚀 快速部署（Linux 服务器）

### 第一步：上传代码
```bash
# 将整个项目目录上传到服务器
scp -r 亿点创意网站/ user@your-server:/home/user/
# 或使用 git
cd /home/user && git clone <your-repo> 亿点创意网站
```

### 第二步：配置域名 DNS
在域名管理后台添加 A 记录：
- `yidianidea.com` → 你的服务器IP
- `www.yidianidea.com` → 你的服务器IP

### 第三步：获取 SSL 证书
```bash
# 安装 certbot
sudo apt update && sudo apt install certbot -y

# 获取证书
sudo certbot certonly --standalone -d yidianidea.com -d www.yidianidea.com

# 复制证书到项目
cp /etc/letsencrypt/live/yidianidea.com/privkey.pem ./ssl/
cp /etc/letsencrypt/live/yidianidea.com/fullchain.pem ./ssl/
```

### 第四步：配置环境变量
```bash
# 设置域名（替换为你的实际域名）
export DOMAIN=yidianidea.com
export NODE_ENV=production
```

### 第五步：启动服务
```bash
# 前台启动（测试）
node server.js

# 后台启动（使用 nohup）
nohup node server.js > server.log 2>&1 &

# 或使用 PM2（推荐）
npm install -g pm2
pm2 start server.js --name yidian
pm2 save
pm2 startup  # 开机自启
```

### 第六步：配置防火墙
```bash
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

### 第七步：访问网站
- 前台：`https://yidianidea.com`
- 后台：`https://yidianidea.com/admin.html`
- 默认管理员账号：`admin` / `admin123`

---

## 🔧 常用运维命令

```bash
# 查看日志
pm2 logs yidian

# 重启服务
pm2 restart yidian

# 查看状态
pm2 status

# 停止服务
pm2 stop yidian
```

---

## 🔐 安全建议

1. **首次登录后立即修改管理员密码**
2. **定期备份 data/ 目录**（所有数据存储在 JSON 文件中）
   ```bash
   tar -czf backup_$(date +%Y%m%d).tar.gz data/
   ```
3. **设置自动续期 SSL 证书**
   ```bash
   crontab -e
   # 添加：
   0 3 * * * certbot renew --quiet && pm2 restart yidian
   ```
4. **配置 Nginx 反向代理（可选，用于负载均衡）**
   ```nginx
   server {
       listen 80;
       server_name yidianidea.com www.yidianidea.com;
       return 301 https://$host$request_uri;
   }
   server {
       listen 443 ssl;
       server_name yidianidea.com www.yidianidea.com;
       ssl_certificate /path/to/fullchain.pem;
       ssl_certificate_key /path/to/privkey.pem;
       location / {
           proxy_pass http://127.0.0.1:3000;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
       }
   }
   ```

---

## 💰 接入真实支付（后期）

### 支付宝
1. 注册支付宝开放平台：https://open.alipay.com
2. 创建应用 → 获取 APPID、私钥、公钥
3. 在 `server.js` 的 `/api/payment` 路由中接入支付宝 SDK

### 微信支付
1. 注册微信支付商户平台：https://pay.weixin.qq.com
2. 获取商户号、API密钥
3. 接入 JSAPI 支付或 Native 支付

### Stripe（国际信用卡）
1. 注册 Stripe：https://stripe.com
2. 获取 Secret Key
3. 使用 Stripe Node.js SDK 接入

---

## 📂 项目结构

```
亿点创意网站/
├── server.js          # 主服务器（API + 静态文件）
├── package.json       # 项目信息
├── .env.example       # 环境变量示例
├── data/              # 数据存储（自动创建）
│   ├── admin.json     # 管理员配置
│   ├── ideas.json     # 创意数据
│   ├── users.json     # 用户数据
│   ├── orders.json    # 订单数据
│   └── settings.json  # 网站设置
├── ssl/               # SSL 证书目录
│   └── README.md
└── public/            # 前端文件
    ├── index.html     # 首页
    ├── pricing.html   # 会员方案页
    ├── admin.html     # 管理后台
    ├── css/style.css  # 样式
    └── js/app.js      # 前端逻辑
```

---

## ❓ 常见问题

**Q: 启动报错 "EACCES: permission denied"？**
A: 80/443 端口需要 root 权限。使用 `sudo node server.js` 或配置 Nginx 反向代理。

**Q: 如何修改默认域名？**
A: 设置环境变量 `DOMAIN=你的域名.com` 后重启。

**Q: 数据如何备份？**
A: 直接备份 `data/` 目录即可。建议设置每日自动备份。

**Q: 如何升级 Node.js？**
A: 推荐使用 nvm：`nvm install 18 && nvm use 18`
