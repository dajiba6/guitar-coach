# Kama Guitar · 把每天十分钟，练得更清楚

一个轻巧的中文吉他练习室。看指板找落点，专注和弦切换，再用手记记住今天的进步。按自己的练习目标组合面板，让每次拿起吉他都有方向。

![动态指板与和弦跟练：同一面板专注换指](docs/images/practice.png)

**适合这样的十分钟**：选用示例曲 → 添加动态指板和和弦跟练 → 放慢速度练 C / Am 切换 → 写下需要改善的动作。页面支持自由添加、拖动和重复组件；手机上也能继续练。

## 让练习围绕目标展开

| 想练什么 | 可以怎么做 |
| --- | --- |
| 看清按弦位置 | 动态指板显示当前与接下来的落点，和弦卡片提供指法提示 |
| 练稳节奏与换指 | 和弦跟练、节拍器、速度调整、选段循环配合使用 |
| 跟着自己的谱练 | 登录后导入 alphaTex，校验后保存到个人曲库，组合六线谱与指板 |
| 养成日常习惯 | 用练习手记记录重点，登录后查看练习时长与热力图 |

![换指之后记录练习重点：可自由组合的练习手记](docs/images/practice-notes.png)

截图来自隔离运行的已提交版本，使用访客面板和虚构练习手记；未载入个人账号、私人曲库、外部歌词或人声音轨，未播放音频。

## 快速启动

需要 Python 3.11+、[uv](https://docs.astral.sh/uv/) 和 Node.js 22.13+。从仓库根目录执行：

```sh
uv sync
npm ci --prefix frontend
npm run build --prefix frontend
uv run python app.py
```

打开 <http://127.0.0.1:8095>，即可试用示例曲。注册后可保存自己的编曲；账号与曲库写入本地 `local_data/`。请只导入自己有权使用的内容。

开发时先启动上述 Python 服务，另开终端执行：

```sh
cd frontend
npm run dev
```

打开 <http://localhost:5176>；开发代理将 `/api` 转发到 8095。生产服务默认只监听本机，可通过 `GUITAR_HOST`、`GUITAR_PORT` 调整；数据库位置可用 `GUITAR_DB` 指定。对外提供服务时请配置 HTTPS。

以上安装、构建和静态页面启动已在 Linux 隔离目录实测，截图服务使用独立端口与空白数据库。

## 使用说明

- 每首歌有独立面板，布局、速度与手记保存在当前浏览器；登录后的曲库按账号隔离。
- 跟练支持六线谱定位、选段循环、和弦切换、混音与节拍器；首次交互后启用声音，切到后台自动暂停。
- 组件包括动态指板、六线谱、和弦跟练、六弦琴房、数字简谱、和弦卡片、节拍器和练习手记。
- 账号菜单中的 AI Agent 提供导入说明和专属验证码；不要公开验证码。服务端仅开放编曲校验与导入。详见 [alphaTex 导入约定](docs/alphatex-import.md)。
- 练习时长在登录且练习页面可见时累计，每 15 秒提交；离线或意外关闭可能丢失尚未提交的片段。

## 验证与技术

```sh
uv run python -m unittest test_auth test_practice
cd frontend
npx playwright install chromium
npm test
npm run build
```

本次实测通过 Python 账号与练习统计测试（5 项）、前端生产构建及浏览器面板操作。完整 Playwright 套件需独立测试环境，默认会复用 5176 / 8095 上的服务。

前端使用 React、TypeScript、Vite、dnd-kit、Radix Dialog 与 Web Audio；后端使用 Python 标准库和 SQLite。alphaTex 由 alphaTab 解析。吉他采样来源与使用说明见 [University of Iowa Musical Instrument Samples](https://theremin.music.uiowa.edu/MISguitar.html)。

## 许可证

项目代码采用 [MIT License](LICENSE)，版权归 2026 dajiba6 所有。第三方依赖与素材沿用各自的许可证和使用条款。
