<template>
    <div class="m-skill-container">
        <div
            class="m-skill-section"
            v-for="group in displayParseResult"
            :key="group.level"
        >
            <div class="m-skill-level">{{ group.levelLabel }}</div>
            <div class="m-skill-list">
                <div
                    class="m-skill-item"
                    v-for="(skill, index) in group.skills"
                    :key="index"
                >
                    <img class="u-icon" :src="iconLink(skill.icon)" alt="" />
                    <span class="u-name" :title="skill.name">{{ skill.name }}</span>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { skillLevelLabel } from "@/assets/data/game";
import { useGameStore } from "@/store/game";
import { iconLink } from "@/utils/game";
import { chain } from "lodash";
const props = defineProps<{
    skills: RoleSkill[];
}>();

const displayParseResult = computed(() => {
    const groups = chain(props.skills)
        .map((skill) => ({
            level: skill.level,
            levelLabel: skillLevelLabel[skill.level] || "未知",
            ...useGameStore().getSkillById(skill.id),
        }))
        .groupBy("level")
        .value();
    // 按重数从高到低显示：13 重 → 12 重 → … → 1 重。
    return Object.keys(groups)
        .map(Number)
        .sort((a, b) => b - a)
        .map((level) => ({
            level,
            levelLabel: skillLevelLabel[level] || "未知",
            skills: groups[String(level)],
        }));
}); // 技能列表
</script>

<style lang="less">
.m-skill-container {
    display: flex;
    flex-direction: column;
    gap: 8px;
    background-color: #1c2022;
    padding: 10px;
    overflow-y: auto;
    .scrollbar();

    .m-skill-section {
        display: flex;
        flex-direction: column;
        gap: 4px;
    }
    .m-skill-list {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 6px 8px;
    }
    .m-skill-level {
        font-size: 14px;
        font-weight: bold;
        color: #fcfd42;
    }

    .m-skill-item {
        display: flex;
        align-items: center;
        gap: 4px;
        min-width: 0;

        .u-icon {
            flex: 0 0 20px;
            width: 20px;
            height: 20px;
            object-fit: cover;
        }

        .u-name {
            flex: 1 1 auto;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            color: #fefefe;
        }
    }
}

@media (max-width: 768px) {
    .m-skill-container {
        .m-skill-list {
            gap: 6px;
        }
        .m-skill-item {
            gap: 3px;
            .u-icon {
                flex-basis: 18px;
                width: 18px;
                height: 18px;
            }
            .u-name {
                font-size: 12px;
                line-height: 1.4;
            }
        }
    }
}
</style>
