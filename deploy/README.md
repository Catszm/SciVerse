# SciVerse 比赛提交部署

## 本次新增

三份用户提供的资料整理为 14 组、301 道题：阅读 20、语法 260、数学 21。
进入 `/practice` 在线作答。英语首页及探索首页均有入口。
管理员在 `/admin` 的「课堂练习册」编辑题目、答案、解析及发布状态。
管理员的用户记录中可查看和删除课堂练习记录。

选择题在服务端批改；填空、解答题和有疑义的选择题只提供参考核对，不自动给分。
英语解析为独立编写的参考答案，原卷的考试年份及来源标签未作官方核验。
数学的原题与详细解析保留为图片，公式不会因文本提取丢失。

## 运行

需要 Docker。前端先执行 `npm ci` 和 `npm run build`。
后端使用 Rust stable：`cargo build --release --locked --manifest-path server/Cargo.toml --bin sciverse-server`。
Linux 可执行文件放在发布目录根部，名称 `sciverse-server`，然后运行 `sudo sh deploy/start.sh`。
发布目录按 `sciverse/releases/发布名/` 放置，持久化数据库在 `sciverse/data/`。
8088 是网站唯一需要映射的端口，API 3001 仅在 Docker 网络内部开放。

## 第一次打开

访问 `http://服务器地址:8088`，由站长本人设置管理员用户名和密码。
主数据库默认 `/data/sciverse.db`，临时数据库默认 `/data/sciverse-temporary.db`。
SMTP、短信、AI 在向导或后台按实际服务填写；未配置的外部服务不会伪装发送成功。
浏览器只缓存服务器确认过的“已安装”标记，后续刷新直接进入网站并在后台核对状态；只有服务器明确返回未安装时才显示配置向导。API 响应禁止缓存。
不要把 Linux 系统登录密码作为网站管理员密码。

## 域名与公网映射

路由器映射公网端口到 `192.168.31.164:8088`。
域名反向代理时，把域名指向此站，配置 HTTPS，代理到本机 8088。
将实际浏览器访问的完整 origin 加入 `SCIVERSE_ALLOWED_ORIGINS`，多个以逗号分隔，例如：

```
SCIVERSE_ALLOWED_ORIGINS=http://192.168.31.164:8088,https://learn.example.com
SCIVERSE_COOKIE_SECURE=1
```

HTTPS 全站生效后再启用 Secure Cookie。修改后重新运行 `deploy/start.sh`。
也可把 `deploy/runtime.env.example` 复制为发布目录上两级的 `sciverse/runtime.env`，填写实际域名；启动脚本会自动加载。
HTTPS 域名登录使用 Secure Cookie；私有局域网 HTTP 入口由 Nginx 调整 Cookie，可正常保留登录。公网使用 HTTPS 域名。
不需要开放后端 API 的端口。首次安装应由站长在内网完成后再开放公网。

## 加载优化

页面按需加载，首页背景使用 WebP；Nginx 对脚本、样式与 JSON 开启 gzip。
实验引擎的脚本使用 defer，保持执行顺序并并行下载。器材资源缓存 1 天，入口与适配脚本每次校验更新。
PNG 器材贴图可提供无损 WebP 旁路文件，支持 WebP 的浏览器自动使用，其他浏览器仍使用原 PNG。
需要重新生成时安装 Pillow 并运行 `python scripts/optimize-lab-images.py`，再执行 `npm run build`。

## 更新与备份

新发布放入独立发布目录，再运行其 `deploy/start.sh`。
脚本只替换 `sciverse-api` 和 `sciverse-web` 两个本站容器，数据卷不删除。
备份 `/home/cat20121130/sciverse/data`，尤其主数据库与安装配置；更改数据库路径时也备份实际文件。
源码压缩包不包含任何用户数据库、服务器密码或模型密钥。
