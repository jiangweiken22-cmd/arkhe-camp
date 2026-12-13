---
id: prompt-persona-gen
version: 0.1.0
mode: persona_gen
tracks: [junior, senior]
model_class: text
variables: [track, station1_problem, facts_count, required_categories, category_rule_map]
output_contract: 只输出 JSON：{"persona_label": string, "fixed_context": string, "facts": [{"id","category","content","reveal_rule_id","polite_cover"}]}
---
为陪练角色“客气的用户”生成一份人设和隐藏卡。

孩子研究的问题：{{station1_problem}}
孩子档位：{{track}}（junior 9–12 岁 / senior 13–15 岁）

要求：
1. persona_label：一个会遇到这个问题的具体的人，用身份称呼，不用真实姓名，如“四年级的同学小林”“初二住校生阿哲”。年龄和生活场景要贴近孩子能接触到的人。
2. fixed_context：两句话以内，孩子能看到的公开背景，不透露任何隐藏事实。
3. 生成恰好 {{facts_count}} 条隐藏事实，必须覆盖这些类别：{{required_categories}}（数量多于类别数时，从 cost、real_pain 里补）。
4. 每条事实的 reveal_rule_id 按这张对应表填：{{category_rule_map}}。
5. 事实要具体：有时间、次数、花掉的钱或时间、具体的土办法。至少一条是 stated_vs_actual：嘴上说没什么，实际行为说明很在意（或反过来）。
6. 每条 polite_cover：被坏问题问到时，他会说的一句客气话。
7. 内容日常、真实，不涉及家庭矛盾、疾病、霸凌等沉重话题；concern 类可以是怕麻烦、怕被家长或老师知道、怕被同学笑话这类。
8. 只输出 JSON。
