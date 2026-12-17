# 每日练习原始数据格式

topics.json 是主题顺序，文件名由 01 到 42。每一个主题各有独立的 listening/NN.json、reading/NN.json、output/lessons.txt 中的 ## NN 小节。所有听读材料必须原创，未授权材料、教材文字及人名组合都不应进入本目录。考试语言英文，复盘中文。每篇恰好 6 题。

听力结构
    { "title":"…","format":"Part 1 · Conversation","intro":"…","segments":[{"voice":"H","text":"…","spoken":"…","gap":0.3}],"items":[…] }
每个 segment 为独立朗读的一句或短话轮。voice 为 T/H/R/M/J/L/N 之一，text 不含说话人名标签。spoken 为可选的朗读发音文本，gap 可选。生成后每段附 start、end，按秒计。source 的证据索引基于 segments，0 为第一段。
阅读结构
    { "title":"…","format":"Academic Reading","intro":"…","paragraphs":["…","…"],"items":[…] }
每段不含字母标签，应用加上 A、B 等。证据索引基于 paragraphs，0 为 A。
题目结构通用
    { "kind":"gap","prompt":"… ____ …","answers":["word","variant"],"limit":1,"allowNumber":false,"proof":2,"why":"简短中文解释" }
kind 只能为 gap、choice、tfng、ynng、match。gap 用 ____ 表示唯一空位，limit 表示最大单词数，allowNumber 可选。choice 和 match 需 options 数组，每项 {"key":"A","text":"..."}。answers 数组内为字母串，可有多种等价答案。tfng 和 ynng 无需选项，answers 分别为 ["TRUE"] 等，使用完整大写英文。六题均独立作答，不共用得分点。proof 是从零起的一个整数，指向一段原文证据，未提及题指向最相关段落。why 用中文作答，说明为什么正确和关键区别。每题的选项均在本题上。标题、intro、format 都是英文。instructions 字段不使用。

录音制作以 listening 原稿为准。听前题面、作答等价形式和证据段号的校订保存在 listening-edits.json，按单元号、题号（0 表示标题）、字段、旧值、新值记录。bundle.py 仅在旧值吻合时应用，保留原始录音、文字稿、时间轴及音频审计。最终题目以 public/daily/modules.json 为准。
