# Codex Cloud 接手清单

交接目标是云端可以在 Mac 关机后独立完成整项开发。最终验收仍按用户的第五阶段要求。此文记录 2026 年 12 月 17 日的交接切面。云端正在续作，实时进展请以 PROGRESS.md、运行日志和最新 Git 提交为准。

## 一、先找到工作树

- 本任务的根为 `/workspace/IELTS-HANDOFF`。下文称其为 H。主工程只用 `H/outputs/IELTS-Trainer`，主分支 main。不要另起模板，保留用户修改。preflight/baseline 是首个 Git 快照，也是已经启动的三项生成进程的脚本来源，保留到生成完成。
- 用户的 [私人仓库](https://github.com/AubeKim/ielts-trainer) 为 AubeKim/ielts-trainer。GitHub 插件已确认 private、main，可读写。GitHub 的提交通过连接器落库，使用相同的 Git 树校验内容。本地原始提交 ID、父子链和文件模式完整封装于 H/backups 的 Git bundle。云端环境限定直连 Git 的范围，写库前核对最新 main，按权限用连接器生成新提交，保持快进，切勿 force push。
- 先读 [最新指示](docs/continuity/USER_UPDATES.md)、[用户原文](docs/continuity/ORIGINAL_REQUEST.txt)、[教研方案](docs/continuity/STRATEGY.md) 和 [进度](PROGRESS.md)。用户指定的四科目标都是 7.0，起点未测。12 月 18 日第一天就需要可用。
- H/private/sources 中 5 份私人 PDF 已验哈希。H/work/content 有 17 套结构化数据、评分描述及原创录音。双 OCR 缓存位于 H/work/rebuild/dual/pdf。H/work/strategy 中有教研用例与回放代码。H/author 保存云端首轮写作解析及检验稿，已接入主源码。H/work/sound 中有两个合成模型文件与可选本地识别模型。上述材料限个人训练，禁止上传公开站点。
- H/outputs/题库/剑桥雅思18-21-个人题库.zip 已包含读听写解析。旧版数据压缩包 coursework.zip 只是第一批交接记录，勿覆盖当前资料或新生成的音频。更新后题库 SHA-256 应为 `521f07a6700938add4d82a0ba0f6a426817b223fa87b6bb0b38fd852fc674147`。原版题库和中间产物可回溯，旧版历史验收结果不能冒充最新版已通过。

## 二、恢复与复验

在登录 shell 使用 Node 24、Python 3.12、Chromium。工作区已配好 H/work/venv 及 npm 锁。下列脚本可重建依赖。不要在媒体进程活跃时重装它们的 Python 依赖。

~~~sh
cd /workspace/IELTS-HANDOFF/outputs/IELTS-Trainer
git status --short --branch
git log --oneline -3
bash scripts/cloud/setup.sh
# 仅首次恢复缺失的 Python 环境时运行
bash scripts/cloud/python.sh
PY=../../work/venv/bin/python
"$PY" -B scripts/coaching/check_reading.py --content ../../work/content
"$PY" -B scripts/coaching/check_listening.py --content ../../work/content
"$PY" -B scripts/coaching/check_writing.py ../../work/content
"$PY" -B scripts/rebuild.py --sources ../../private/sources/sources.json --cache ../../work/rebuild/dual/pdf --ocr cache --out ../../work/rescan --compare ../题库/剑桥雅思18-21-个人题库.zip
node scripts/serve.mjs --port 4173 --local-only
~~~

本机环回地址供云端 Chromium 测试。若需要独立演示，仅取不含私人资料的 dist。不要直接发布项目目录，不要把 HTTP 局域网体验误称为安卓可安装环境。配置更改、费用、设备授权和公开发布必须遵守原委托。

## 三、三项在途音频必须跟进到成品

先读 H/records/CLOUD_MEDIA.md 和 logs 下三个 pid 文件并核实进程及日志。Mac 已脱离生产链。三项任务都支持断点恢复。**活跃时不得再起同一个写入者。** 进程中断后在 H 根目录仅补跑缺少的命令。

~~~sh
cd /workspace/IELTS-HANDOFF
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 VECLIB_MAXIMUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
PY=work/venv/bin/python
S=outputs/IELTS-Trainer/scripts
"$PY" -u "$S/daily/production/build.py" --models work/sound --output work/daily/audio
"$PY" -u "$S/sound/narrate.py" --models work/sound --out work/narrate --content work/content --slice 0/2
"$PY" -u "$S/sound/narrate.py" --models work/sound --out work/narrate --content work/content --slice 1/2
~~~

冻结交接包已有 18 组每日练习与 16 段 C20 朗读。云端从第 19 组和 C21 续做。观察每一项到结束。前 18 组在 Mac 上严格验证通过，Linux 解码后 PCM 字节散列与 Mac 不同，MP3、时间轴及其他检查一致。保留原始审计。复核 H/records/check_cloud_audio.py 的跨平台对读和新增音频，查明差异，按解码器版本保留证据，不应粗暴取消校验。检查脚本若引用原始交接清单中的旧版题库，需要单独核对其新旧散列。音频制作完成后，按如下方式写出最终资源并重跑回归。

~~~sh
cd /workspace/IELTS-HANDOFF/outputs/IELTS-Trainer
PY=../../work/venv/bin/python
"$PY" -B scripts/daily/bundle.py --audio ../../work/daily/audio
"$PY" -B scripts/sound/pack_narrations.py --content ../../work/content --audio ../../work/narrate --out ../精听朗读/剑桥18-21-原文合成朗读-仅供练习.zip --audit docs/narration-results.json
npm run validate
npm test
npm run build
node scripts/cloud/check-offline.mjs
node tests/sprint-ui.mjs daily
npm run e2e
node tests/realtime.mjs
~~~

- scripts/package_bank.py 在教材或解析改变后重打两包。保留版本校验，只在独立审校后更新 scripts/rebuild.py 的完整摘要。新增已验原创音频虽然命中 .gitignore，须逐项明确加入 public/daily，勿将私人朗读包加入。
- 终端另开 4217 端口仅本机运行 scripts/serve.mjs，再执行 node tests/papers.mjs。再次实测部署脚本 tests/deploy.mjs。备份、离线恢复、缓存更新和安卓兼容性有各自独立的验收标准。
- 禁止把已有 16 套出版方文字稿的合成朗读标为真题原声。正式录音为 0/16。原创整套约 29 分 11 秒另加末段检查，独立标注。C20-T2 听力 21–23 原稿缺失，不准补造。C20-T2 阅读第 3 题 hair/hairs、C20 其余摘录及说话人差异均保留说明。

## 四、主工程拿到后直接做，按风险排序

1. 按 [25 个教学用例](docs/continuity/coach-cases.json) 复核当前代码，原始诊断为 10 通过、11 部分通过、4 待修，不能凭修改推断验收。优先看 M05 周测无完整音轨、I05 无同目标新题导致无限复习、I10 无声学习污染正式听力、O07 首答后换自评目标或录音串档。覆盖跨夜、跳过盲改、同日提前练习、部分交卷、试听失败、迟到复习、成功与失败连续计数、口语追问、备份还原、最后两天和总结边界。
2. 核对多选组。例 C20-T2 阅读 23–24 先选第二正确项再漏选时要合并两条解析。听力同理。阅读引用字母只在确有分区时标，不把冠词 A、代词 I 当段号，续段沿用正确分区。C20-T2 阅读第 27 题可复现。补齐可定位证据、盲改、个性化复盘、次日换题之间的链路。
3. 学习统计需计入短练和口语，四科目标分别报告。区分首次、盲改、延迟保持、换题迁移、正式未见整卷、朗读、无音频自习和写说自评。月末总结只用当前周期。写作和口语需经具体首答证据验证，自评禁止冒充官方分数。
4. 保留机考视觉与交互，在指定七种尺寸实测。检查新版本的阅读、听力、写作、口语、每日到专项切换、暂停恢复、长时听力、离线与错题回访。提交失败、备份覆盖、重复数据与空音轨要有可恢复路径。旧版真实时间第二轮高负载 12/14，需跟进换段延迟。
5. 完成原始委托第十三部分列明的中文文档、安装方式、二维码、备份、独立题库、纯应用包与完整私有包、测试证据、校验清单和交付说明。云端允许的检查都要执行。真机、USB 配对、蓝牙键盘、真麦克风和正式音频缺口如实列出。不要提前宣告第五阶段完成。
