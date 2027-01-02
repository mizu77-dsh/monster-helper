/**
 * 百战技能详情（距离 / 冷却 / 颜色 / 效果）。
 *
 * 技能 ID、tooltip 和颜色来自魔盒 `/monster/skills` 快照；但该接口的
 * `ParsedSkill.desc` 目前只给 10 档数值，缺少 11–13 重。完整 13 档数值取自
 * 《50级·第一赛季百战玩家技能》的 167 个技能段落，按技能 ID 存放在
 * skillDescriptions.json 中。这里只做展示前的文本整理，不改动原始数据。
 */
import skillDescriptions from "@/assets/data/skillDescriptions.json";

export interface SkillDetailInfo {
    colorKey: number;
    colorName: string;
    colorHex: string;
    distance: string;
    cooldown: string;
    castTime: string;
    description: string;
    helpDesc: string;
}

const SKILL_COLORS: Record<number, { name: string; hex: string }> = {
    0: { name: "无颜色", hex: "#cbd5e1" },
    1: { name: "无颜色招式", hex: "#b8b8b8" },
    2: { name: "黄色", hex: "#e9b83a" },
    3: { name: "蓝色", hex: "#5798ff" },
    4: { name: "绿色", hex: "#4dbd7a" },
    5: { name: "红色", hex: "#e65d5d" },
    6: { name: "紫色", hex: "#ae6cff" },
    7: { name: "黑色", hex: "#4a4a4a" },
};
const FULL_SKILL_DESCRIPTIONS = skillDescriptions as Record<string, string>;

const stripHtml = (value: string) =>
    value
        .replace(/<[^>]*>/g, "")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/\s+/g, " ")
        .trim();

const escapeHtml = (value: string) =>
    value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * 数值 >= 10 万时按魔盒帖子的写法转换成“万”，最多保留两位小数；
 * 10 万以下保留原数字。只处理技能描述里的数值数组。
 */
const formatScaledValue = (raw: string) => {
    const numeric = Number(raw);
    if (!Number.isFinite(numeric) || numeric < 100_000) return raw;
    return `${(numeric / 10_000).toFixed(2).replace(/\.?0+$/, "")}万`;
};

/**
 * 技能描述里的 `[a/b/...]` 按重数依次列出 1–13 重的数值。
 * 当前重数对应索引 level - 1；不传重数或 level=0 时不高亮。
 * 当前重数的数值加粗高亮，其余数值（包括高于当前重数的）继续显示并弱化。
 */
export const formatSkillDescriptionHtml = (
    description: string,
    level?: number | null
) => {
    const text = String(description || "").replace(/\\n/g, "\n").replace(/\r\n/g, "\n");
    const arrayPattern = /\[(\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)+)\]/g;
    let cursor = 0;
    let html = "";
    for (const match of text.matchAll(arrayPattern)) {
        const index = match.index ?? 0;
        html += escapeHtml(text.slice(cursor, index));
        const values = match[1].split("/").map((value) => value.trim());
        const currentIndex =
            typeof level === "number" && level > 0 ? Math.min(level, values.length) - 1 : -1;
        const rendered = values.map((value, valueIndex) => {
            const content = escapeHtml(formatScaledValue(value));
            return valueIndex === currentIndex
                ? `<strong class="u-skill-current-value">${content}</strong>`
                : `<span class="u-skill-other-value">${content}</span>`;
        });
        html += `<span class="u-skill-value-list">[${rendered.join(
            '<span class="u-skill-value-sep"> / </span>'
        )}]</span>`;
        cursor = index + match[0].length;
    }
    html += escapeHtml(text.slice(cursor));
    return html;
};

const EMPTY_INFO: SkillDetailInfo = {
    colorKey: 0,
    colorName: "—",
    colorHex: "#8a8a8a",
    distance: "—",
    cooldown: "—",
    castTime: "—",
    description: "",
    helpDesc: "",
};

export const getSkillDetailInfo = (skill: MonsterSkill | undefined | null): SkillDetailInfo => {
    if (!skill) return EMPTY_INFO;

    const cells = (skill.tooltip || []).flatMap((row) => row.map((cell) => stripHtml(String(cell || ""))));
    const tooltipText = cells.filter(Boolean).join(" | ");

    const distanceMatch = tooltipText.match(/距离[：:]\s*([^|]+)/);
    const distance = distanceMatch ? distanceMatch[1].trim() : "—";

    const cooldownMatch = tooltipText.match(/(\d+(?:\.\d+)?)\s*秒调息/);
    const cooldown = cooldownMatch
        ? `${cooldownMatch[1]}秒`
        : /无调息时间/.test(tooltipText)
          ? "无"
          : /被动招式/.test(tooltipText)
            ? "被动"
            : "—";

    const castMatch = tooltipText.match(/释放[：:]\s*([^|]+)/);
    const castTime = castMatch ? castMatch[1].trim() : /瞬间释放/.test(tooltipText) ? "瞬间" : "—";

    const colorKey = Number(skill.color) || 0;
    const color = SKILL_COLORS[colorKey];

    const description = FULL_SKILL_DESCRIPTIONS[String(skill.id)] ?? skill.description ?? "";

    return {
        colorKey,
        colorName: color?.name || "无颜色",
        colorHex: color?.hex || "#cbd5e1",
        distance,
        cooldown,
        castTime,
        description: String(description)
            .replace(/\\n/g, "\n")
            .replace(/\r\n/g, "\n")
            .trim(),
        helpDesc: String(skill.helpDesc || "").trim(),
    };
};
