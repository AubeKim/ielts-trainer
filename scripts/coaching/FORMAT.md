# 解析原稿

每套试卷每个科目一个文件，例如 reading/C20-T1.json、listening/C20-T1.json、writing/C20-T1.json。语料以根目录 work/content/试卷编号/科目.json 为准；原创卷也需要解析。每条为独立编写的学习说明，不声称由出版社提供。

听力和阅读的文件是 40 个对象构成的 JSON 数组，按题号升序。每题都按下面的结构写入。id 为题库原始完整 ID。请不要改答案。quote 保留原文的连续片段，通常 5 至 20 个词，短于约 220 个字符，必须可在对应 part 的 transcript 或 passage 的一个段落找到，空格、大小写和弯引号允许归一化。跨段依据可加 second。地图也要引用录音文字中的方向说明。判断题未提及则引用最接近的话题，点明缺少哪个事实。reason 是针对该题的中文解释，给出题干线索、证据如何支持正确项、易混点，引用英文关键词即可，尽量 35 至 85 个汉字。trap 是另一条简短、具体的自查办法或干扰项辨析，不要与 reason 同义复述。skill 从下方限定列表选。不要套通用模板。共用双选两题分别解释，与教材答案键顺序一致，应用合并展示。若文字稿截断无法举证，有对应页答案则明确说明，quote 为最接近的原文，有 missing 为 true 和 reason 点明缺口。不得补造文字。

    {"id":"C20-T1-R-P1-Q01","skill":"scope","quote":"…","second":"…","reason":"…","trap":"…","missing":false}

second 和 missing 可省略。
技能标签如下

- locate 题干定位
- paraphrase 同义转述
- scope 范围和限定词
- logic 因果、转折、观点与依据
- absence 未提及与反驳的区分
- detail 数字、专名和细节
- gist 主旨与结构
- distractor 干扰项与最终决定
- direction 地图和方位
- form 词形、拼写和语法
- pairs 多项信息配对

写作的文件为两个对象组成的数组。字段为 id、target（中文切题标准）、plan（中文 3–5 条段落安排）、evidence（可核查特征、对立论点或具体例子数组）、trap（本题特别容易偏题的地方）、model（自写英文示范，不做分数承诺）、revise（可操作的二稿要求）。
