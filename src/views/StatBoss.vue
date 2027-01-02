<template>
    <div class="p-stat-boss">
        <n-flex class="m-toolbar" :wrap="false" :align="'center'">
            <n-button type="primary" @click="$router.back()">
                <template #icon>
                    <i-mdi:arrow-back-circle />
                </template>
                返回
            </n-button>
            <role-select
                v-model:value="selectedRoleIds"
                class="m-role-select"
                multiple
                show-select-all
                clearable
                :max-tag-count="1"
                :max-tag-placeholder="renderRoleSelectOverflowTag"
                placeholder="选择角色"
            ></role-select>
            <n-popover trigger="click">
                <template #trigger>
                    <n-button text type="primary">
                        <i-material-symbols:settings-rounded />
                    </n-button>
                </template>
                <n-flex vertical :size="8" class="m-stat-boss-setting">
                    <n-flex justify="space-between" align="center">
                        <n-text class="flex items-center gap-1">
                            收集等级
                            <n-tooltip>
                                <template #trigger>
                                    <n-icon>
                                        <i-material-symbols:info />
                                    </n-icon>
                                </template>
                                如果某个首领的技能等级都大于该重数，则认为是已收集首领
                            </n-tooltip>
                        </n-text>
                        <n-input-number
                            v-model:value="settingStore.statBoss.collectLevel"
                            size="small"
                            :min="0"
                            :max="13"
                            :step="1"
                            :style="{ width: '100px' }"
                        ></n-input-number>
                    </n-flex>
                    <n-flex justify="space-between" align="center">
                        <n-text>隐藏不上班</n-text>
                        <n-select
                            v-model:value="dutyFloorSelectValue"
                            size="small"
                            :options="dutyFloorOptions"
                            :style="{ width: '180px' }"
                        ></n-select>
                    </n-flex>
                    <n-flex justify="space-between" align="center">
                        <n-text>显示楼层</n-text>
                        <n-select
                            v-model:value="dutyRecordFloorSelectValue"
                            size="small"
                            :options="dutyRecordFloorOptions"
                            :style="{ width: '180px' }"
                        ></n-select>
                    </n-flex>
                    <n-flex justify="space-between" align="center">
                        <n-text> 隐藏已收集技能 </n-text>
                        <n-switch
                            v-model:value="settingStore.statBoss.hiddenCollectedSkill"
                            size="small"
                            :style="{ width: '40px' }"
                        ></n-switch>
                    </n-flex>
                    <n-flex justify="space-between" align="center">
                        <n-text> 隐藏已收集首领 </n-text>
                        <n-switch
                            v-model:value="settingStore.statBoss.hiddenCollectedBoss"
                            size="small"
                            :style="{ width: '40px' }"
                        ></n-switch>
                    </n-flex>
                    <n-flex justify="space-between" align="center">
                        <n-text> 隐藏附带技能 </n-text>
                        <n-switch
                            v-model:value="settingStore.statBoss.hiddenAddon"
                            size="small"
                            :style="{ width: '40px' }"
                        ></n-switch>
                    </n-flex>
                </n-flex>
            </n-popover>
            <n-input v-model:value="searchValue" class="m-boss-search" placeholder="筛选BOSS、角色、技能"></n-input>
            <n-text class="m-boss-summary shrink-0">同重数收集提供精耐：{{ threeSkillSummary }}</n-text>
            <n-spin v-if="isLoadingWeeklyMap" size="small" />
        </n-flex>
        <div class="m-boss-list__wrapper">
            <n-empty v-if="selectedRoles.length === 0" description="请选择角色查看首领需求" />
            <n-empty v-else-if="renderData.length === 0" :description="bossEmptyDescription" />
            <div v-else class="m-boss-list">
                <n-card v-for="item in renderData" :key="item.boss" class="m-boss-card">
                    <template #header>
                        <n-flex class="m-boss-header" justify="space-between" align="center">
                            <n-flex align="center" :size="8">
                                <n-text strong>{{ item.boss }}</n-text>
                                <n-tag
                                    :type="
                                        item.dutyInfo
                                            ? item.dutyInfo.hasEliteFloor
                                                ? 'warning'
                                                : 'success'
                                            : 'default'
                                    "
                                    size="small"
                                >
                                    {{ getDutyText(item.dutyInfo) }}
                                </n-tag>
                            </n-flex>
                        </n-flex>
                    </template>
                    <div class="m-role-boss-list">
                        <div v-for="row in item.roleRows" :key="row.roleId" class="m-role-boss-row">
                            <div class="m-role-info">
                                <n-text class="u-role-name">{{ row.roleName }}</n-text>
                                <n-text depth="3" class="u-role-meta">
                                    {{ getNextCollectText(row, item.boss) }}
                                </n-text>
                                <n-text v-if="item.boss !== '恶战'" depth="3" class="u-role-meta">
                                    当前首领提供精耐：{{ row.spirit }}/{{ row.endurance }}
                                </n-text>
                                <n-text v-if="item.boss !== '恶战'" depth="3" class="u-role-meta">
                                    可传功层数：{{ skillLevelLabel[row.teachLevel] }}
                                </n-text>
                            </div>
                            <div class="m-boss-skill-list">
                                <n-popover
                                    v-for="skill in row.skillList"
                                    :key="skill.id"
                                    trigger="hover"
                                    :disabled="useTapSkillPopover"
                                    placement="top"
                                    :width="skillPopoverWidth"
                                    :delay="160"
                                    :duration="120"
                                    :keep-alive-on-hover="true"
                                    :show-arrow="false"
                                    raw
                                >
                                    <template #trigger>
                                        <div
                                            class="m-boss-skill"
                                            :class="{ 'is-addon': skill.isAddon }"
                                            @click="onSkillTileClick(skill)"
                                        >
                                            <div class="u-icon-wrap">
                                                <n-image
                                                    class="u-icon"
                                                    :preview-disabled="true"
                                                    :src="iconLink(gameStore.getSkillById(skill.id)?.icon)"
                                                ></n-image>
                                                <n-text class="u-level">{{ skillLevelLabel[skill.level] }}</n-text>
                                            </div>
                                            <n-text class="u-name">
                                                <n-icon v-if="skill.book.length > 0" class="u-book-tip">
                                                    <i-mingcute:alert-diamond-fill />
                                                </n-icon>
                                                {{ gameStore.getSkillById(skill.id)?.name }}
                                            </n-text>
                                            <market-price-tag
                                                v-if="skill.purplePriceCandidates.length > 0"
                                                class="u-purple-price"
                                                :server="row.server"
                                                :candidates="skill.purplePriceCandidates"
                                                :title="gameStore.getSkillById(skill.id)?.name || ''"
                                                compact
                                            />
                                        </div>
                                    </template>
                                    <skill-detail-card
                                        :name="gameStore.getSkillById(skill.id)?.name || ''"
                                        :level="skill.level"
                                        :details="skill.details"
                                        :books="skill.book"
                                        :skill="gameStore.getSkillById(skill.id)"
                                    />
                                </n-popover>
                            </div>
                        </div>
                    </div>
                </n-card>
            </div>
        </div>
        <div v-if="mobileSkill" class="m-skill-sheet-mask" @click.self="mobileSkill = null">
            <div class="m-skill-sheet" role="dialog" aria-modal="true" aria-label="技能详情">
                <button class="m-skill-sheet__close" type="button" aria-label="关闭" @click="mobileSkill = null">
                    ×
                </button>
                <skill-detail-card
                    :name="gameStore.getSkillById(mobileSkill.id)?.name || ''"
                    :level="mobileSkill.level"
                    :details="mobileSkill.details"
                    :books="mobileSkill.book"
                    :skill="gameStore.getSkillById(mobileSkill.id)"
                    sheet
                />
            </div>
        </div>
    </div>
</template>
<script setup lang="ts">
import {
    addonSkillMap,
    bossList,
    noSpiritEnduranceSkills,
    noThreeLevelSpiritEnduranceSkills,
    skillLevelLabel,
} from "@/assets/data/game";
import { useGameStore } from "@/store/game";
import { useRoleStore } from "@/store/role";
import { useSettingStore } from "@/store/setting";
import { getBossDropSkillEntries } from "@/utils/boss-drop";
import { iconLink } from "@/utils/game";
import { getSearchKey, matchSearch } from "@/utils/search";
import { getMarketPriceItemId } from "@/utils/marketPrice";
import { getSkillDetailInfo, type SkillDetailInfo } from "@/utils/skillInfo";
import MarketPriceTag from "@/components/common/MarketPriceTag.vue";
import SkillDetailCard from "@/components/role/SkillDetailCard.vue";
import { chain, orderBy } from "lodash";
import type { SelectOption } from "naive-ui";

const route = useRoute();
const router = useRouter();
const gameStore = useGameStore();
const roleStore = useRoleStore();
const settingStore = useSettingStore();

const viewportWidth = ref(typeof window !== "undefined" ? window.innerWidth : 1280);
const coarsePointer = ref(
    typeof window !== "undefined" && window.matchMedia("(hover: none), (pointer: coarse)").matches
);
let coarsePointerMedia: MediaQueryList | null = null;
const updateViewportWidth = () => {
    if (typeof window !== "undefined") viewportWidth.value = window.innerWidth;
};
const updateCoarsePointer = () => {
    coarsePointer.value = coarsePointerMedia?.matches ?? false;
};
// 桌面用悬停浮层，手机/触屏改成点击打开。
const useTapSkillPopover = computed(() => coarsePointer.value || viewportWidth.value <= 768);
const skillPopoverWidth = computed(() => Math.min(380, Math.max(240, viewportWidth.value - 24)));
const mobileSkill = shallowRef<SkillItem | null>(null);
const onSkillTileClick = (skill: SkillItem) => {
    if (useTapSkillPopover.value) mobileSkill.value = skill;
};

/** 全部紫色招式要诀按技能归类；首领页按“下次提升所需”的重数取价。 */
const purpleBookCandidatesBySkill = computed(() => {
    const result = new Map<number, { level: number | null; itemId: string; name: string }[]>();
    for (const book of gameStore.books || []) {
        if (book.itemQuality !== 4 || book.itemId <= 0) continue;
        const list = result.get(book.skillId) || [];
        list.push({
            level: book.level,
            itemId: getMarketPriceItemId(book.itemId),
            name: book.itemName,
        });
        result.set(book.skillId, list);
    }
    return result;
});

const searchValue = shallowRef("");
const bossEmptyDescription = computed(() => {
    if (searchValue.value.trim()) return "没有匹配的首领需求";
    const { hiddenCollectedSkill, hiddenCollectedBoss } = settingStore.statBoss;
    if (hiddenCollectedSkill || hiddenCollectedBoss) {
        return "没有符合条件的首领需求（已隐藏已收集技能或首领）";
    }
    return "没有匹配的首领需求";
});
const selectedRoleIds = shallowRef<string[]>([]);
const isLoadingWeeklyMap = shallowRef(false);

const dutyFloorOptions = [
    { label: "不隐藏不上班", value: 0 },
    { label: "只看 100 层以后上班", value: 100 },
    { label: "只看 110 层以后上班", value: 110 },
    { label: "只看 120 层以后上班", value: 120 },
];

const dutyRecordFloorOptions = [
    { label: "全部楼层", value: 0 },
    { label: "仅展示 100 层以上", value: 100 },
    { label: "仅展示 110 层以上", value: 110 },
    { label: "仅展示 120 层以上", value: 120 },
];

const dutyFloorSelectValue = computed({
    get: () => settingStore.statBoss.dutyFloorLimit || 0,
    set: (value: number) => {
        settingStore.statBoss.dutyFloorLimit = value || null;
    },
});

const dutyRecordFloorSelectValue = computed({
    get: () => settingStore.statBoss.dutyRecordFloorLimit ?? 100,
    set: (value: number) => {
        settingStore.statBoss.dutyRecordFloorLimit = value;
    },
});

const selectedRoles = computed(() => {
    return selectedRoleIds.value
        .map((roleId) => roleStore.getRoleById(roleId))
        .filter((role): role is Role => Boolean(role));
});

const calcResultMap = computed(() => {
    return new Map(selectedRoles.value.map((role) => [role.id!, roleStore.calcSpiritAndEndurance(role).value]));
});

const threeSkillSummary = computed(() => {
    if (selectedRoles.value.length === 0) return "未选择角色";
    if (selectedRoles.value.length === 1) {
        const role = selectedRoles.value[0];
        return String(calcResultMap.value.get(role.id!)?.sameLevelCollectSpiritEndurance || 0);
    }
    return `已选择 ${selectedRoles.value.length} 个角色`;
});

const weeklyDutyMap = computed(() => {
    const result = new Map<string, DutyInfo>();
    for (const floor of gameStore.monsterMap?.floors || []) {
        const boss = floor.boss;
        if (!boss) continue;
        addDutyRecord(result, normalizeDutyBossName(boss.name), {
            floor: floor.floor,
            boss: boss.name,
            isExtraDrop: false,
        });
        for (const sourceBossName of boss.extraDrop || []) {
            addDutyRecord(result, normalizeDutyBossName(sourceBossName), {
                floor: floor.floor,
                boss: boss.name,
                isExtraDrop: true,
            });
        }
    }
    for (const info of result.values()) {
        info.floors.sort((a, b) => b - a);
        info.records.sort((a, b) => b.floor - a.floor || Number(a.isExtraDrop) - Number(b.isExtraDrop));
    }
    return result;
});

const hasWeeklyDutyData = computed(() => Boolean(gameStore.monsterMap?.floors.length));

const listData = computed<ListItem[]>(() => {
    if (selectedRoles.value.length === 0) return [];

    const result: ListItem[] = [];
    const sourceBossList = [...bossList.value.filter((boss) => !boss.name.includes("恶战")), { name: "恶战" }];
    for (const { name: boss } of sourceBossList) {
        const dutyInfo = getDutyInfo(boss);
        const roleRows = selectedRoles.value
            .map((role) => createRoleRow(role, boss))
            .filter((row): row is RoleBossRow => Boolean(row));

        result.push({
            boss,
            dutyInfo,
            roleRows,
            searchKey: getSearchKey(
                boss,
                dutyInfo?.floors.join("") || "",
                dutyInfo?.records.map((record) => record.boss).join("") || ""
            ),
        });
    }

    return orderBy(
        result,
        [
            (item) => getDutySortGroup(item),
            (item) => item.dutyInfo?.minFloor || Number.MAX_SAFE_INTEGER,
            (item) => item.boss,
        ],
        ["asc", "asc", "asc"]
    );
});

const renderData = computed<ListItem[]>(() => {
    const { collectLevel, dutyFloorLimit, hiddenAddon, hiddenCollectedBoss, hiddenCollectedSkill } =
        settingStore.statBoss;
    const keyword = searchValue.value.trim();

    // 搜索时忽略隐藏/筛选条件：否则已收集技能会先被过滤掉，用户明确搜它的名字也找不到。
    if (keyword) {
        return listData.value
            .map((item) => {
                if (matchSearch(keyword, item.searchKey)) return item;

                const roleRows = item.roleRows
                    .map((row) => {
                        if (matchSearch(keyword, row.searchKey)) return row;
                        const skillList = row.skillList.filter((skill) =>
                            matchSearch(keyword, skill.searchKey)
                        );
                        return skillList.length ? { ...row, skillList } : null;
                    })
                    .filter((row): row is RoleBossRow => Boolean(row));

                return roleRows.length ? { ...item, roleRows } : null;
            })
            .filter((item): item is ListItem => Boolean(item));
    }

    let result = listData.value.map((item) => ({
        ...item,
        roleRows: item.roleRows
            .map((row) => ({
                ...row,
                skillList: row.skillList.filter((skill) => {
                    if (hiddenAddon && skill.isAddon) return false;
                    if (hiddenCollectedSkill && skill.level >= collectLevel) return false;
                    return true;
                }),
            }))
            .filter((row) => row.skillList.length > 0),
    }));

    if (dutyFloorLimit !== null && hasWeeklyDutyData.value) {
        result = result.filter((item) => hasDutyFloorAfter(item.dutyInfo, dutyFloorLimit));
    }

    if (hiddenCollectedBoss) {
        result = result.filter((item) => item.roleRows.length > 0);
    }

    return result;
});

function createRoleRow(role: Role, boss: string): RoleBossRow | null {
    const calcResult = calcResultMap.value.get(role.id!);
    if (!calcResult) return null;

    const teachLevelMap = chain(calcResult.teach)
        .map((bosses, level) => bosses.map((teachBoss) => ({ boss: teachBoss, level: Number(level) })))
        .flatten()
        .keyBy("boss")
        .mapValues("level")
        .value();

    const {
        spirit = 0,
        endurance = 0,
        collectCount = 0,
        collectLevel = 0,
        collectTotal = 0,
    } = calcResult.bossSpiritEndurance[boss] || {};

    const skillLevelMap = roleStore.getSkillLevelMap(role).value;
    const bookMap = roleStore.getBookMap(role).value;
    const skillList = orderBy(getBossSkills(boss, role), (skill) => skillLevelMap[skill.id] || 0, "desc").map(
        (skill) => {
            const level = skillLevelMap[skill.id] || 0;
            const book = Object.keys(bookMap[skill.id] || {})
                .map(Number)
                .filter((bookLevel) => bookLevel > level)
                .sort((a, b) => a - b);
            // 首领页看的是“还能怎么提升”：九重书可以直接把未满九重的招式提到九重，
            // 所以 0-8 重都看九重书；已达九重后看下一重书，十三重满级则看十三重书本身。
            const priceLevel = level < 9 ? 9 : Math.min(13, level + 1);
            const purplePriceCandidates = (purpleBookCandidatesBySkill.value.get(skill.id) || [])
                .filter((book) => book.level === priceLevel)
                .map((book) => ({ itemId: book.itemId, name: book.name }));

            return {
                id: skill.id,
                level,
                book,
                purplePriceCandidates,
                details: getSkillDetailInfo(gameStore.getSkillById(skill.id)),
                isExtra: noSpiritEnduranceSkills.has(skill.id),
                isAddon: noThreeLevelSpiritEnduranceSkills.has(skill.id),
                searchKey: getSearchKey(skill.name),
            };
        }
    );

    return {
        roleId: role.id!,
        roleName: role.name,
        server: role.server,
        skillList,
        spirit,
        endurance,
        teachLevel: teachLevelMap[boss] || 0,
        collectCount,
        collectTotal,
        collectLevel,
        searchKey: getSearchKey(role.name),
    };
}

function getBossSkills(boss: string, role: Role) {
    const skills = getBossDropSkillEntries({ name: boss }, gameStore.skills, role).map((entry) => entry.skill);
    const result: MonsterSkill[] = [];
    const queue = [...skills];
    while (queue.length > 0) {
        const skill = queue.shift()!;
        result.push(skill);
        // 变招贴着原技能展示，用户对照缺口时更不容易漏看。
        if (addonSkillMap.has(skill.id)) {
            const addonSkillId = addonSkillMap.get(skill.id)!;
            const addonSkill = queue.find((item) => item.id === addonSkillId);
            if (addonSkill) {
                result.push(addonSkill);
                queue.splice(queue.indexOf(addonSkill), 1);
            }
        }
    }
    return result;
}

function getDutyInfo(boss: string) {
    return weeklyDutyMap.value.get(normalizeDutyBossName(boss)) || null;
}

function getDutySortGroup(item: ListItem) {
    const { dutyFloorLimit } = settingStore.statBoss;
    if (!hasWeeklyDutyData.value) return 2;
    if (!hasDutyFloorAfter(item.dutyInfo, dutyFloorLimit)) return 2;
    return item.dutyInfo!.hasEliteFloor ? 1 : 0;
}

function hasDutyFloorAfter(dutyInfo: DutyInfo | null, floorLimit: number | null) {
    if (!dutyInfo) return false;
    if (floorLimit === null) return true;
    return dutyInfo.floors.some((floor) => floor >= floorLimit);
}

function getDutyText(dutyInfo: DutyInfo | null) {
    if (!hasWeeklyDutyData.value) return "本周地图未加载";
    if (!dutyInfo) return "本周不上班";
    const records = getDisplayDutyRecords(dutyInfo);
    if (records.length === 0) return "本周值班低于显示层数";
    const directFloors = records.filter((record) => !record.isExtraDrop).map((record) => record.floor);
    const extraDropText = getExtraDropDutyText(records.filter((record) => record.isExtraDrop));
    const pieces: string[] = [];
    if (directFloors.length) {
        pieces.push(`第 ${directFloors.join("、")} 层上班`);
    }
    pieces.push(...extraDropText);
    return `本周${pieces.join("；")}`;
}

function getDisplayDutyRecords(dutyInfo: DutyInfo) {
    const floorLimit = settingStore.statBoss.dutyRecordFloorLimit ?? 100;
    if (!floorLimit) return dutyInfo.records;
    return dutyInfo.records.filter((record) => record.floor >= floorLimit);
}

function getExtraDropDutyText(records: DutyRecord[]) {
    const sourceMap = new Map<string, number[]>();
    for (const record of records) {
        const floors = sourceMap.get(record.boss) || [];
        floors.push(record.floor);
        sourceMap.set(record.boss, floors);
    }
    return [...sourceMap.entries()].map(([boss, floors]) => `第 ${floors.join("、")} 层由 ${boss} 额外掉落`);
}

function normalizeDutyBossName(boss: string) {
    return boss.includes("恶战") ? "恶战" : boss;
}

function addDutyRecord(result: Map<string, DutyInfo>, boss: string, record: DutyRecord) {
    const info = result.get(boss) || {
        floors: [],
        records: [],
        hasEliteFloor: false,
        minFloor: Number.MAX_SAFE_INTEGER,
    };
    info.floors.push(record.floor);
    info.records.push(record);
    info.hasEliteFloor ||= record.floor % 10 === 0;
    info.minFloor = Math.min(info.minFloor, record.floor);
    result.set(boss, info);
}

function getNextCollectText(row: RoleBossRow, boss: string) {
    if (boss === "恶战") return "收集进度：恶战技能";
    if (row.collectLevel > 13) return "收集进度：已满";
    const missingCount = Math.max(row.collectTotal - row.collectCount, 0);
    const nextLevel = skillLevelLabel[row.collectLevel] || "下一重";
    if (missingCount === 0) return `收集进度：${nextLevel} 已达成`;
    return `距 ${nextLevel} 收集还差 ${missingCount} 个技能`;
}

function renderRoleSelectOverflowTag(omittedOptions: SelectOption[]) {
    return h(
        resolveComponent("n-popover"),
        { trigger: "hover", placement: "bottom" },
        {
            trigger: () =>
                h(
                    resolveComponent("n-tag"),
                    { size: "small", class: "u-role-overflow-tag" },
                    { default: () => `+${omittedOptions.length}` }
                ),
            default: () =>
                h(
                    "div",
                    { class: "m-role-overflow-popover" },
                    omittedOptions.map((option) =>
                        h("div", { class: "u-role-overflow-option", key: option.value as string }, String(option.label))
                    )
                ),
        }
    );
}

function updateRouteRole(roleIds: string[]) {
    const nextRoleId = roleIds[0];
    const currentRoleId = route.params.roleId as string | undefined;
    if (nextRoleId === currentRoleId) return;
    router.replace({
        name: "stat-boss",
        params: nextRoleId ? { roleId: nextRoleId } : {},
    });
}

watch(selectedRoleIds, updateRouteRole);

onMounted(async () => {
    updateViewportWidth();
    coarsePointerMedia = window.matchMedia("(hover: none), (pointer: coarse)");
    coarsePointer.value = coarsePointerMedia.matches;
    coarsePointerMedia.addEventListener?.("change", updateCoarsePointer);
    window.addEventListener("resize", updateViewportWidth);

    const routeRoleId = route.params.roleId as string | undefined;
    selectedRoleIds.value = routeRoleId ? [routeRoleId] : [];
    isLoadingWeeklyMap.value = true;
    try {
        await gameStore.fetchWeeklyMonsterMap();
    } catch (error) {
        console.error(error);
    } finally {
        isLoadingWeeklyMap.value = false;
    }
});

onBeforeUnmount(() => {
    coarsePointerMedia?.removeEventListener?.("change", updateCoarsePointer);
    window.removeEventListener("resize", updateViewportWidth);
});

interface DutyInfo {
    floors: number[];
    records: DutyRecord[];
    hasEliteFloor: boolean;
    minFloor: number;
}

interface DutyRecord {
    floor: number;
    boss: string;
    isExtraDrop: boolean;
}

interface ListItem {
    boss: string;
    dutyInfo: DutyInfo | null;
    roleRows: RoleBossRow[];
    searchKey: string;
}

interface RoleBossRow {
    roleId: string;
    roleName: string;
    server: string;
    skillList: SkillItem[];
    teachLevel: number;
    spirit: number;
    endurance: number;
    collectCount: number;
    collectLevel: number;
    collectTotal: number;
    searchKey: string;
}

interface SkillItem {
    id: number;
    level: number;
    book: number[];
    purplePriceCandidates: { itemId: string; name: string }[];
    details: SkillDetailInfo;
    isExtra: boolean;
    isAddon: boolean;
    searchKey: string;
}
</script>
<style lang="less" scoped>
.m-skill-sheet-mask {
    position: fixed;
    inset: 0;
    z-index: 3000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 12px;
    background: rgba(0, 0, 0, 0.48);
}

.m-skill-sheet {
    position: relative;
    width: min(360px, 100%);
}

.m-skill-sheet__close {
    position: absolute;
    top: 4px;
    right: 6px;
    z-index: 1;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: #8a949f;
    font-size: 22px;
    line-height: 1;
    cursor: pointer;
}

.p-stat-boss {
    display: flex;
    flex-direction: column;
    height: 100%;
    gap: 16px;

    .m-toolbar {
        min-height: 34px;
    }

    .m-role-select {
        max-width: 320px;
        min-width: 240px;
    }

    :global(.u-role-overflow-tag) {
        cursor: default;
    }

    :global(.m-role-overflow-popover) {
        display: flex;
        flex-direction: column;
        gap: 6px;
        max-width: 220px;
    }

    :global(.u-role-overflow-option) {
        max-width: 200px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 12px;
    }

    .m-stat-boss-setting {
        min-width: 280px;
    }

    .m-boss-list__wrapper {
        .scrollbar();
        flex-grow: 1;
        height: 0;
        overflow-y: auto;
    }

    .m-boss-list {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(620px, 1fr));
        gap: 16px;
    }

    .m-boss-card {
        min-width: 620px;
    }

    .m-boss-header {
        font-size: 14px;
    }

    .m-role-boss-list {
        display: flex;
        flex-direction: column;
        gap: 12px;
    }

    .m-role-boss-row {
        display: grid;
        grid-template-columns: 180px minmax(0, 1fr);
        gap: 16px;
        align-items: center;
        padding-bottom: 12px;
        border-bottom: 1px solid var(--n-border-color);

        &:last-child {
            padding-bottom: 0;
            border-bottom: 0;
        }
    }

    .m-role-info {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
    }

    .u-role-name {
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-weight: 600;
    }

    .u-role-meta {
        font-size: 12px;
        line-height: 1.4;
    }

    .m-boss-skill-list {
        display: flex;
        gap: 16px;
        align-items: flex-start;
        min-width: 0;
        overflow-x: auto;
        padding-bottom: 4px;
    }

    .m-boss-skill {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        position: relative;
        flex: 0 0 72px;

        &.is-addon {
            opacity: 0.5;
        }

        .u-icon-wrap {
            position: relative;
            width: 46px;
            height: 46px;
            overflow: hidden;
            border-radius: 8px;
            border: 1px solid var(--n-border-color);
            background: var(--n-color-modal);
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.18);
        }

        .u-icon {
            width: 100%;
            height: 100%;
            object-fit: cover;
        }

        .u-level {
            position: absolute;
            right: 2px;
            top: 2px;
            min-width: 22px;
            padding: 1px 4px;
            border-radius: 4px;
            background: rgba(0, 0, 0, 0.72);
            border: 1px solid rgba(255, 255, 255, 0.35);
            color: white;
            font-size: 11px;
            font-weight: 700;
            line-height: 14px;
            text-align: center;
            text-shadow: none;
        }

        .u-name {
            font-size: 12px;
            max-width: 72px;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            display: flex;
            align-items: center;
            gap: 2px;
        }

        .u-book-tip {
            position: absolute;
            top: 2px;
            left: 2px;
            flex-shrink: 0;
            font-size: 16px;
            color: white;
            padding: 1px;
            border-radius: 50%;
            background: rgba(0, 0, 0, 0.62);
            animation: bookTip 0.25s infinite;
            text-shadow: none;
        }

        :deep(.m-market-price) {
            --m-coin-color: var(--n-text-color);
            --m-coin-label-color: var(--n-text-color-3);
            --m-coin-icon-size: 15px;
            --m-coin-font-size: 10.5px;
            --m-coin-label-size: 8px;
            max-width: 100%;
        }

        :deep(.m-market-price .u-coins) {
            column-gap: 2px;
            row-gap: 0;
        }

        :deep(.m-market-price .u-coin) {
            gap: 0;
        }

        :deep(.m-market-price .u-amount) {
            font-size: 10.5px;
            font-weight: 500;
        }

        @keyframes bookTip {
            0% {
                transform: scale(1);
            }
            50% {
                transform: scale(1.3);
            }
            100% {
                transform: scale(1);
            }
        }
    }
}

@media (max-width: 768px) {
    .p-stat-boss {
        gap: 10px;

        .m-toolbar {
            flex-wrap: wrap !important;
            gap: 8px !important;

            .m-role-select {
                flex: 1 1 180px;
                min-width: 0;
                max-width: none;
            }

            .m-boss-search {
                flex: 1 1 100%;
                width: 100%;
            }

            .m-boss-summary {
                flex: 1 1 100%;
                white-space: normal;
                font-size: 12px;
                line-height: 1.4;
            }
        }

        .m-boss-list {
            grid-template-columns: minmax(0, 1fr);
            gap: 12px;
        }

        .m-boss-card {
            min-width: 0;

            :deep(.n-card__content) {
                padding: 12px 14px 14px;
            }

            :deep(.n-card-header) {
                padding: 12px 14px 8px;
            }
        }

        .m-boss-header {
            width: 100%;
        }

        .m-role-boss-row {
            grid-template-columns: minmax(0, 1fr);
            gap: 8px;
            align-items: start;
        }

        .m-role-info {
            .u-role-name {
                max-width: 100%;
            }
        }

        .m-boss-skill-list {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(48px, 1fr));
            width: 100%;
            align-items: start;
            gap: 10px 6px;
            padding: 2px 0 4px;
            overflow-x: visible;
            touch-action: pan-y;
        }

        .m-boss-skill {
            width: 100%;
            min-width: 0;

            .u-icon-wrap {
                width: 40px;
                height: 40px;
            }

            .u-level {
                min-width: 20px;
                padding: 1px 3px;
                font-size: 10px;
                line-height: 13px;
            }

            .u-name {
                width: 100%;
                max-width: 100%;
                justify-content: center;
                font-size: 11px;
                line-height: 1.35;
            }

            :deep(.m-market-price) {
                --m-coin-icon-size: 11px;
                --m-coin-font-size: 9px;
                --m-coin-label-size: 8px;
            }

            :deep(.m-market-price .u-coins) {
                column-gap: 1px;
            }

            :deep(.m-market-price .u-amount) {
                font-size: 9px;
            }
        }
    }
}
</style>
