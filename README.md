# IELTS Trainer

[中文说明](#中文说明) · [MIT License](LICENSE)

**IELTS Trainer is an offline-first web app for IELTS Academic practice on Android tablets.** Designed for landscape mode, it lets learners switch between short daily exercises and timed mock exams across listening, reading, writing, and speaking.

- **Review a missed answer.** Check the explanation against the relevant passage or audio segment, then revisit the question the next day.
- **Compare attempts.** Keep a first draft alongside a revised essay, or record a speaking response and play it back.
- **Study offline.** Once the app and practice materials are cached, progress stays in the browser’s local database (IndexedDB). Export a backup before switching devices or clearing browser data.

Built with React, TypeScript, and Vite. The project uses Vitest for unit tests and Playwright for browser tests. The repository includes original practice materials and sample audio. The developer’s personal question bank is kept outside the repository.

## 中文说明

为 Android 横屏平板制作的个人 IELTS Academic 离线训练应用。含四科短练、机考式专项与模考、逐题解析、写作二稿、口语回听和隔日复查。当前为云端交接的开发版，阶段完成情况见 [PROGRESS.md](PROGRESS.md) 与 [交接说明](CLOUD_HANDOFF.md)。

## 启动

推荐 Node.js 24。依赖由 package-lock.json 固定。首次安装依赖需联网，应用安装并完成资源缓存后可离线训练。

~~~sh
npm ci --no-fund --no-audit
npm run validate
npm test
npm run build
node scripts/serve.mjs --port 4173 --local-only
~~~

在本机浏览器打开 [http://localhost:4173/](http://localhost:4173/)。Mac 上已有 dist 和 Node 时可以双击“启动 IELTS Trainer.command”。在另一台设备上使用 localhost 需另行配置 USB 端口转发，普通局域网 HTTP 只供体验。网页不能通过双击 index.html 正常安装。

## 应用与私人资料

- 独立 Git 仓库包含原创试卷、已制作的每日音频、程序、测试和开发资料。运行目录仅为 dist。切勿把仓库根目录作为静态站点发布。
- 四册 16 套个人题库保存在并列目录 `../题库/剑桥雅思18-21-个人题库.zip`。首次在本机服务载入或通过应用的导入功能选择文件。出版方原声待提供。学习朗读包单独保存，不能充当原声。
- 数据保存在当前设备、浏览器和网址对应的 IndexedDB。更换设备、网址、端口、用户配置或清理站点数据前先在设置中导出备份。云端代码同步不会传送用户答题记录。
- 登录云端后从 [CLOUD_HANDOFF.md](CLOUD_HANDOFF.md) 继续。完整资料和已检验的模型在私人工作区。需要独立确认首次安装、缓存、重开、听力与恢复结果。

## 工程

`src/core` 与 `src/daily` 管理计分、证据与跨日决策。题面、交互和学习管理界面在 src 的各功能目录。脚本与音频生产工具在 scripts，演练与回归在 tests。云端完整验收入口为 `bash scripts/cloud/setup.sh`，需先恢复个人题库。Linux 默认使用 /usr/bin/chromium，也可设置 TRAINER_CHROMIUM_PATH。

## License · 许可证

The [MIT License](LICENSE) covers the original software code in IELTS Trainer. Practice questions, teaching materials, audio, images, and screenshots are excluded from this grant. Third-party components retain their own licenses, including the [QR code library](scripts/QR-LICENSE.txt).

本项目的原创程序代码采用 [MIT 许可证](LICENSE)。练习题、教材、音频、图片和截图的权利归各自权利人所有，使用这些内容需另行确认授权。第三方组件沿用各自的许可证，例如[二维码库许可声明](scripts/QR-LICENSE.txt)。
