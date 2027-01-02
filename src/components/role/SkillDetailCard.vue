<template>
    <div class="m-skill-detail" :class="{ 'is-sheet': sheet }">
        <div class="u-head">
            <img class="u-skill-icon" :src="iconLink(skill?.icon)" alt="" />
            <div class="u-head-text">
                <div class="u-title">{{ name || skill?.name }}</div>
                <div class="u-sub">
                    <span v-if="level !== null && level !== undefined" class="u-current-level">
                        当前 {{ skillLevelLabel[level] }}
                    </span>
                    <span class="u-sub-color">
                        <span
                            class="u-color-dot"
                            :class="{ 'is-no-color': details.colorKey === 0 }"
                            :style="{ backgroundColor: details.colorHex }"
                        ></span>
                        颜色：{{ details.colorName }}
                    </span>
                </div>
            </div>
        </div>
        <div class="u-meta">
            <span class="u-meta-item">
                <span class="u-meta-label">距离</span>
                {{ details.distance }}
            </span>
            <span class="u-meta-item">
                <span class="u-meta-label">CD</span>
                {{ details.cooldown }}
            </span>
            <span v-if="details.castTime && details.castTime !== '—'" class="u-meta-item">
                <span class="u-meta-label">释放</span>
                {{ details.castTime }}
            </span>
        </div>
        <div v-if="details.helpDesc" class="u-help">
            <span class="u-label">效果</span>{{ details.helpDesc }}
        </div>
        <div v-if="details.description" class="u-desc" v-html="descriptionHtml"></div>
        <div v-else class="u-desc">暂无技能描述</div>
        <div v-if="books.length" class="u-books">
            包里有书：{{ books.map((bookLevel) => skillLevelLabel[bookLevel]).join("、") }}
        </div>
    </div>
</template>

<script setup lang="ts">
import { skillLevelLabel } from "@/assets/data/game";
import { iconLink } from "@/utils/game";
import { formatSkillDescriptionHtml, type SkillDetailInfo } from "@/utils/skillInfo";

const props = withDefaults(defineProps<{
    name?: string;
    /** 传 null / 不传时只展示技能详情：不显示当前重数，也不突出任何重数数值。 */
    level?: number | null;
    details: SkillDetailInfo;
    books?: number[];
    skill?: MonsterSkill;
    sheet?: boolean;
}>(), {
    books: () => [],
});

const descriptionHtml = computed(() =>
    formatSkillDescriptionHtml(props.details.description, props.level)
);
</script>

<style lang="less" scoped>
.m-skill-detail {
    width: 100%;
    max-height: min(70vh, 560px);
    overflow-y: auto;
    box-sizing: border-box;
    padding: 12px 13px 13px;
    border: 1px solid #e5e7eb;
    border-radius: 10px;
    background-color: #fff;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.14);
    color: #374151;
    font-size: 13px;
    line-height: 1.55;

    &.is-sheet {
        max-height: calc(100dvh - 24px);
        padding-top: 32px;
    }

    .u-head {
        display: flex;
        align-items: center;
        gap: 10px;
        padding-bottom: 10px;
        border-bottom: 1px solid #eef0f2;
    }

    .u-skill-icon {
        flex: 0 0 auto;
        width: 44px;
        height: 44px;
        border: 1px solid #e5e7eb;
        border-radius: 8px;
        object-fit: cover;
    }

    .u-head-text {
        min-width: 0;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
    }

    .u-title {
        color: #111827;
        font-size: 16px;
        font-weight: 700;
        line-height: 1.25;
    }

    .u-sub {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 4px 8px;
        min-height: 22px;
    }

    .u-current-level {
        display: inline-flex;
        align-items: center;
        padding: 1px 8px;
        border: 1px solid rgba(24, 160, 88, 0.28);
        border-radius: 999px;
        background: rgba(24, 160, 88, 0.1);
        color: #147d4a;
        font-size: 12px;
        font-weight: 700;
        line-height: 1.5;
        white-space: nowrap;
    }

    .u-sub-color {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        color: #6b7280;
        font-size: 12px;
        line-height: 1.5;
        white-space: nowrap;
    }

    .u-meta {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin: 10px 0 8px;
    }

    .u-meta-item {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 8px;
        border: 1px solid #e3e7ea;
        border-radius: 5px;
        background: #f5f7f8;
        color: #374151;
        font-size: 12px;
        font-weight: 600;
        line-height: 1.45;
        white-space: nowrap;
    }

    .u-meta-label {
        color: #8a949f;
        font-size: 11px;
        font-weight: 400;
    }

    .u-color-dot {
        flex: 0 0 auto;
        width: 9px;
        height: 9px;
        border-radius: 50%;
        box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.12);

        &.is-no-color {
            border: 1px solid #9ca3af;
            background-color: transparent !important;
            box-shadow: none;
        }
    }

    .u-help {
        margin-bottom: 8px;
        padding-bottom: 8px;
        border-bottom: 1px solid #eef0f2;
        color: #c05621;
        font-size: 13px;
        line-height: 1.55;
    }

    .u-label {
        display: inline-block;
        margin-right: 6px;
        color: #c05621;
        font-size: 11px;
        font-weight: 600;
    }

    .u-desc {
        overflow-wrap: anywhere;
        white-space: pre-wrap;
        color: #1f2937;
        font-size: 13px;
        line-height: 1.65;

        :deep(.u-skill-value-sep) {
            color: rgba(31, 41, 55, 0.42);
        }

        :deep(.u-skill-other-value) {
            color: rgba(31, 41, 55, 0.58);
        }

        :deep(.u-skill-current-value) {
            display: inline-block;
            padding: 0 2px;
            border-radius: 4px;
            background: rgba(24, 160, 88, 0.14);
            box-shadow: 0 0 0 1px rgba(24, 160, 88, 0.35);
            color: #243128;
            font-weight: 800;
            line-height: 1.35;
        }
    }

    .u-books {
        margin-top: 10px;
        padding-top: 8px;
        border-top: 1px dashed #e3e7ea;
        color: #4b5563;
        font-size: 12px;
    }
}
</style>
