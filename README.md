<div align="center">
    <img width="64" alt="drawDB logo" src="./src/assets/icon-dark.png">
    <h1>drawDB</h1>
</div>

<h3 align="center">Free, simple, and intuitive database schema editor and SQL generator.</h3>

<div align="center" style="margin-bottom:12px;">
    <a href="https://drawdb.app/" style="display: flex; align-items: center;">
        <img src="https://img.shields.io/badge/Start%20building-grey" alt="drawDB"/>
    </a>
    <a href="https://discord.gg/BrjZgNrmR6" style="display: flex; align-items: center;">
        <img src="https://img.shields.io/discord/1196658537208758412.svg?label=Join%20the%20Discord&logo=discord" alt="Discord"/>
    </a>
    <a href="https://x.com/drawDB_" style="display: flex; align-items: center;">
        <img src="https://img.shields.io/badge/Follow%20us%20on%20X-blue?logo=X" alt="Follow us on X"/>
    </a>
</div>

<h3 align="center"><img width="700" style="border-radius:5px;" alt="drawDB screenshot demo" src="drawdb.png"></h3>

DrawDB is a robust and user-friendly database entity relationship diagram (ERD) editor right in your browser. Build diagrams with a few clicks, export and import SQL scripts, generate migrations, customize your editor, and more without creating an account. See the full set of features on [here](https://drawdb.app/).

## Getting Started

### Local Development

```bash
git clone https://github.com/drawdb-io/drawdb
cd drawdb
npm install
npm run dev
```

### Build

```bash
git clone https://github.com/drawdb-io/drawdb
cd drawdb
npm install
npm run build
```

### Docker Build

```bash
docker build -t drawdb .
docker run -p 3000:80 drawdb
```

If you want to enable sharing, set up the [server](https://github.com/drawdb-io/drawdb-server) and environment variables according to `.env.sample`. This is optional unless you need to share files.

With the Docker image, pass the server URL when starting the container. No rebuild is needed:

```bash
docker run -p 3000:80 -e VITE_BACKEND_URL=https://your-drawdb-server.example.com ghcr.io/drawdb-io/drawdb:latest
```

## drawDB Plus 团队版

在终端进入 **drawDB Plus 仓库根目录**（包含 `compose.team.yml` 和 `package.json` 的目录），然后按部署方式选择下面一组命令。创建账号的示例使用 macOS 默认的 zsh，输入密码时屏幕不会显示字符。请把 `admin@example.com` 替换为实际邮箱；已有账号可直接执行授权命令。

### Docker Compose 部署

在仓库根目录的 `.env` 中设置 `POSTGRES_PASSWORD`，作为 Compose 内置 PostgreSQL 的数据库密码。启动服务：

```sh
docker compose -f compose.team.yml up --build -d
docker compose -f compose.team.yml ps
```

在同一目录创建首个登录账号，提示时输入至少 12 个字符的账号密码：

```zsh
read -rs 'team_password?账号密码：'
printf '%s' "$team_password" | docker compose -f compose.team.yml exec -T team-api node server/createUser.js admin@example.com
unset team_password
```

将该账号授权为系统管理员：

```sh
docker compose -f compose.team.yml exec -T team-api node server/createUser.js admin@example.com --grant-system-admin
```

默认访问 [本地团队工作区](http://localhost:5173)。如果设置了 `DRAWDB_PORT`，使用对应端口。

### 本地开发

准备一个可连接的 PostgreSQL 数据库，在仓库根目录的 `.env` 中设置连接地址。以下是格式示例，请替换用户名、密码、主机、端口和数据库名；数据库用户需要有建表权限。

```dotenv
DRAWDB_DATABASE_URL=postgresql://drawdb:YOUR_DB_PASSWORD@localhost:5432/drawdb
```

在仓库根目录安装依赖、创建账号、授权，然后启动开发服务：

```zsh
npm install
read -rs 'team_password?账号密码（至少 12 个字符）：'
printf '%s' "$team_password" | node --env-file=.env server/createUser.js admin@example.com
unset team_password
node --env-file=.env server/createUser.js admin@example.com --grant-system-admin
npm run dev
```

### 创建项目与邀请成员

1. 使用已授权的邮箱登录，在「我的图表」打开「系统管理」，输入项目名称并点击「创建项目」。
2. 选择项目，填写受邀邮箱，点击「生成邀请链接」，将链接发送给对方。每条链接可使用一次，有效期为七天。邀请其他设备上的用户时，从对方可访问的部署地址进入管理页面生成链接。
3. 受邀人打开链接，新用户使用受邀邮箱设置密码并注册，已有账号登录后点击「接受邀请」。
4. 成员加入后，系统管理员可在该项目的「团队成员」列表点击「设为管理员」。团队管理员可从「我的项目」邀请其他成员。

仅使用本地编辑器时，在登录页点击「直接打开编辑器」即可，图表保存在当前浏览器的 IndexedDB 中。

## Contributing

Please see [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines on how to contribute to this project.

## Support

- Join discussions: [Discord](https://discord.gg/BrjZgNrmR6)
