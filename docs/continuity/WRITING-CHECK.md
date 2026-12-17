# 写作解析分项验收

接收目录为 /workspace/IELTS-HANDOFF/author。供主树接入的内容仅为 writing/ 下 17 个 JSON，覆盖 C18–21 各四套及 ORIG-T1，共 34 题。未修改主仓库、发布资料或进行应用端验收。

## 材料读回

- initial-local.bundle 的 SHA-256 为 ac68fd8fd224fdc2264bbe4c65382b29e95b242ebaf90ffb8c3df729d5cc1c56。git bundle verify 确认历史完整，main、bundle HEAD 和基线 HEAD 均为 44af2a2ba566f61aab97b45eda5ba43a462bdcc2。
- author-input.zip 的 SHA-256 为 0fff47b57cd9d08e38d81e125f3026f379fca0fb1e9cecd9a6bdd9e80af149c3。五份 PDF 的 SHA-256 均匹配 origin.json。两份委托与策略文档、17 份 writing.json 均与 ZIP 内原件逐字节一致。字段依据基线 scripts/coaching/FORMAT.md。
- 逐题阅读题干，查看 16 张内嵌图与 5 张结构化表，另对照 C20 PDF 第 28 页纽约三表。无明确数值标签的读数按近似值处理。议论文情境为论证示例，英文为原创短段，不作评分。

## 实测

在 author/ 执行 `../work/venv/bin/python -B validate.py`。最终通过 17 个文件、34 个原 ID 与顺序、七字段类型、提纲长度、证据、盲改与次日迁移检查。16 张图完整解码，5 张表列数一致。主题词检查曾检出 C18 六条错配，按原题重排后复验通过。错误 ID、短提纲、证据类型错误、空示范、缺迁移和保留 ID 的错题内容共六个反例均被拒绝。脚本的主题词检查用于发现错配，图表语义与论证质量靠逐题审读。

## 教学接入

保留独立首稿，遮住解析先盲改，再对照 evidence 与 trap，引用本人原句和改句说明差异。次日按 revise 换同目标未见题，休息日顺延，避开预留周测卷。缺新题时留待验证。提示后表现与独立输出分开，周测用未见完整任务复核。此处交付教学内容，调度、记录与界面隐藏行为待主树集成验证。
