<template>
    <n-popover
        :trigger="trigger"
        :width="popoverWidth"
        :delay="trigger === 'hover' ? 160 : undefined"
        :duration="trigger === 'hover' ? 120 : undefined"
        :keep-alive-on-hover="trigger === 'hover'"
        :disabled="!skill"
        placement="top"
        :show-arrow="false"
        :z-index="4000"
        raw
    >
        <template #trigger>
            <slot />
        </template>
        <skill-detail-card
            :name="skill?.name || ''"
            :level="level"
            :details="details"
            :books="books"
            :skill="skill"
        />
    </n-popover>
</template>

<script setup lang="ts">
import { useWindowSize } from "@vueuse/core";
import SkillDetailCard from "@/components/role/SkillDetailCard.vue";
import { useGameStore } from "@/store/game";
import { getSkillDetailInfo } from "@/utils/skillInfo";

const props = withDefaults(
    defineProps<{
        skillId: number;
        /** 角色详情传入实际重数；统计表不传，详情框不显示当前重数、不突出数值。 */
        level?: number | null;
        books?: number[];
        trigger?: "click" | "hover";
    }>(),
    {
        level: null,
        books: () => [],
        trigger: "click",
    }
);

const gameStore = useGameStore();
const skill = computed(() => gameStore.getSkillById(props.skillId));
const details = computed(() => getSkillDetailInfo(skill.value));

const { width: windowWidth } = useWindowSize();
const popoverWidth = computed(() => Math.min(360, Math.max(240, windowWidth.value - 24)));
</script>
