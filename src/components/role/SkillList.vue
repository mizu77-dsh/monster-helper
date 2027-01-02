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
                    v-for="(skill, index) in group.skills"
                    :key="`${skill.id}-${index}`"
                    class="m-skill-item"
                    role="button"
                    tabindex="0"
                    @click="activeSkill = skill"
                    @keydown.enter.prevent="activeSkill = skill"
                    @keydown.space.prevent="activeSkill = skill"
                >
                    <img class="u-icon" :src="iconLink(skill.icon)" alt="" />
                    <span class="u-name">{{ skill.name }}</span>
                </div>
            </div>
        </div>
        <Teleport to="body">
            <div
                v-if="activeSkill"
                class="m-role-skill-detail-mask"
                @click.self="activeSkill = null"
            >
                <div
                    class="m-role-skill-detail"
                    role="dialog"
                    aria-modal="true"
                    aria-label="技能详情"
                >
                    <button
                        class="m-role-skill-detail__close"
                        type="button"
                        aria-label="关闭"
                        @click="activeSkill = null"
                    >
                        ×
                    </button>
                    <skill-detail-card
                        :name="activeSkill.name"
                        :level="activeSkill.level"
                        :details="getSkillDetailInfo(gameStore.getSkillById(activeSkill.id))"
                        :books="activeSkill.ownedBookLevels"
                        :skill="gameStore.getSkillById(activeSkill.id)"
                        sheet
                    />
                </div>
            </div>
        </Teleport>
    </div>
</template>

<script setup lang="ts">
import { skillLevelLabel } from "@/assets/data/game";
import { useGameStore } from "@/store/game";
import { iconLink } from "@/utils/game";
import { getSkillDetailInfo } from "@/utils/skillInfo";
import { chain } from "lodash";
import SkillDetailCard from "@/components/role/SkillDetailCard.vue";

const props = defineProps<{
    skills: RoleSkill[];
    inventory?: SkillBook[];
}>();

const gameStore = useGameStore();
const displayParseResult = computed(() => {
    const groups = chain(props.skills)
        .map((skill) => {
            const gameSkill = gameStore.getSkillById(skill.id);
            const ownedBookLevels = [
                ...new Set(
                    (props.inventory || [])
                        .filter(
                            (book) =>
                                book.id === skill.id &&
                                book.level > skill.level &&
                                (book.count ?? 1) > 0
                        )
                        .map((book) => book.level)
                ),
            ].sort((a, b) => a - b);
            return {
                ...gameSkill,
                id: skill.id,
                level: skill.level,
                name: gameSkill?.name || `技能-${skill.id}`,
                ownedBookLevels,
            };
        })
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
type DisplaySkill = (typeof displayParseResult.value)[number]["skills"][number];
const activeSkill = ref<DisplaySkill | null>(null);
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
        border-radius: 4px;
        cursor: pointer;

        &:hover,
        &:focus-visible {
            background-color: rgba(255, 255, 255, 0.1);
            outline: none;
        }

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

.m-role-skill-detail-mask {
    position: fixed;
    inset: 0;
    z-index: 4000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 12px;
    background-color: rgba(0, 0, 0, 0.48);
}

.m-role-skill-detail {
    position: relative;
    width: min(360px, 100%);
}

.m-role-skill-detail__close {
    position: absolute;
    top: 0;
    right: 0;
    z-index: 1;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 0;
    background: transparent;
    color: #6b7280;
    font-size: 22px;
    line-height: 1;
    cursor: pointer;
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
