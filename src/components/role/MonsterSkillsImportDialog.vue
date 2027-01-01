<template>
    <n-modal
        v-model:show="visible"
        preset="dialog"
        title="从游戏目录导入百战数据"
        :closable="true"
        :show-icon="false"
        style="width: min(860px, 94vw)"
        @negative-click="visible = false"
    >
        <n-flex vertical :size="12">
            <n-alert type="info">
                <n-text>
                    选择 <b>游戏安装文件夹</b> 或路径中任意一层文件夹（如 Game、JX3、bin、zhcn_hd、interface；安装文件夹名称不限，也可以是 SeasunGame、剑网3 等；选到安装文件夹的上级也能自动往下找），网页会读取
                    <n-text code>Game\JX3\bin\zhcn_hd\interface\lm#data\!all-users@zhcn_hd\userdata\monster_skills.db</n-text>
                    以及
                    <n-text code>Game\JX3\bin\zhcn_hd\interface\my#data\!all-users@zhcn_hd\userdata\role_statistics\bag_stat.v4.db</n-text>
                    ，自动统计角色、技能等级、精耐、背包中的百战招式要诀和「百战招式要诀通本·详解」数量，并读取茗伊角色统计里每个角色的百战剩余次数，自动填写本周进度。
                </n-text>
            </n-alert>

            <n-flex align="center" :size="8">
                <n-button type="primary" :loading="loading" @click="onPickDirectory">
                    选择游戏文件夹
                </n-button>
                <n-button text type="primary" :disabled="loading" @click="fileInput?.click()">
                    直接选择 monster_skills.db 文件
                </n-button>
                <input
                    ref="fileInput"
                    class="u-hidden-file"
                    type="file"
                    accept=".db"
                    @change="onSelectDbFile"
                />
            </n-flex>
            <n-text v-if="!supportsDirectoryPicker" depth="3">
                当前浏览器不支持文件夹选择（需要桌面版 Chrome / Edge），可以点右边“直接选择 monster_skills.db 文件”。
            </n-text>

            <n-flex align="center" :size="8">
                <n-switch
                    :value="autoImportState.enabled"
                    :loading="autoImportState.busy"
                    @update:value="onToggleAutoImport"
                />
                <n-text>自动读取：开启后监控游戏目录里的统计文件，文件变化时自动读取并同步</n-text>
            </n-flex>
            <n-alert
                v-if="autoImportState.enabled"
                :type="autoImportState.error ? 'warning' : autoImportState.watching ? 'success' : 'default'"
            >
                <template v-if="autoImportState.watching">
                    已开启，正在监视 <b>{{ autoImportState.directoryName || "游戏文件夹" }}</b>；文件变化后会自动读取并更新角色（已连接云同步时会自动保存）。
                    <template v-if="autoImportState.lastImportedAt">
                        最近自动同步：{{ new Date(autoImportState.lastImportedAt).toLocaleTimeString() }}（{{ autoImportState.lastResult }}）
                    </template>
                </template>
                <template v-else-if="autoImportState.needsPermission">
                    自动读取已开启，但浏览器需要重新确认文件夹访问权限。
                    <n-button size="tiny" type="primary" @click="onResumeAutoImport">恢复读取</n-button>
                </template>
                <template v-else>
                    自动读取已开启：请点击上方「选择游戏文件夹」完成授权。
                </template>
            </n-alert>
            <n-alert v-if="autoImportState.enabled && autoImportState.error" type="warning" :title="autoImportState.error" />

            <n-alert v-if="error" type="error" :title="error" />
            <n-alert v-if="bagError" type="warning" :title="`背包统计读取失败：${bagError}`" />
            <n-alert v-if="progressError" type="warning" :title="progressError" />
            <n-text v-if="loadedFrom" depth="3">已读取：{{ loadedFrom }}</n-text>

            <template v-if="records.length">
                <n-text>读取到 {{ records.length }} 个角色，选择要导入的角色：</n-text>
                <div class="u-record-list">
                    <div
                        v-for="record in records"
                        :key="record.guid"
                        class="u-record-row"
                        :class="{ 'is-blocked': isBlocked(record) }"
                    >
                        <n-checkbox v-model:checked="selected[record.guid]" :disabled="isBlocked(record)" />
                        <div class="u-record-main">
                            <div class="u-record-name">{{ record.name || "(未命名)" }}</div>
                            <div class="u-record-meta">
                                {{ record.region }}/{{ record.server }} · 账号 {{ record.account || "未匹配" }} ·
                                门派 {{ getSchoolNameByForceId(record.force) }} ·
                                技能 {{ Object.keys(record.levels).length }} 个
                            </div>
                            <div class="u-record-meta">
                                数据时间：{{ formatMonsterSnapshotTime(record.time) }}
                                <n-tag v-if="isBlocked(record)" size="small" type="error" round>已屏蔽统计</n-tag>
                                <n-tag v-else-if="willSkipOlder(record)" size="small" type="default" round>
                                    已有较新记录：本次不覆盖
                                </n-tag>
                                <n-tag v-else-if="existingRole(record)" size="small" type="warning" round>
                                    已有角色：覆盖更新统计
                                </n-tag>
                                <n-tag v-else size="small" type="success" round>新角色</n-tag>
                            </div>
                            <div v-if="record.inventory !== undefined" class="u-record-meta">
                                背包：{{ inventoryBookCount(record.inventory) }} 本招式要诀 / 通本
                                <template v-if="record.exchangeSealCount !== undefined">
                                    · 换将之印 {{ record.exchangeSealCount }} 个
                                </template>
                            </div>
                            <div v-if="record.monsterProgress" class="u-record-meta u-progress-meta">
                                百战剩余次数：{{ formatMonsterProgressText(record.monsterProgress) }}
                                （{{ getMonsterProgressStatusText(record.monsterProgress) }} · 茗伊统计
                                {{ formatMonsterSnapshotTime(record.monsterProgress.time) }}）
                            </div>
                            <div v-else-if="record.monsterProgress === null" class="u-record-meta">
                                未读到本周的茗伊百战次数
                            </div>
                        </div>
                        <n-checkbox
                            class="u-block-check"
                            :checked="isBlocked(record)"
                            @update:checked="toggleBlocked(record, $event)"
                        >
                            屏蔽统计
                        </n-checkbox>
                    </div>
                </div>
                <n-text depth="3">
                    勾选「屏蔽统计」会记住该角色 GUID：之后的手动导入和自动读取都会跳过它；已经导入的现有角色不变。
                </n-text>
                <n-text depth="3">
                    账号名从 userdata\<账号>\<区服>\<服务器>\<角色名>\ 自动反查；匹配不到时先按区服归组，
                    可在角色页拖动角色到对应账号。
                </n-text>
                <n-text depth="3">
                    角色身份按游戏 GUID 识别：同 GUID 覆盖更新（改名、转服、转账号后仍认同一角色），不同 GUID 新建角色。
                </n-text>
                <n-text depth="3">
                    百战剩余次数来自茗伊角色统计：同时读取角色统计的 role_stat.jx3dat 和登录快照
                    userdata.db，当前周取时间较新的一份。当前周读到 0+0 会自动把进度标记为已完成，否则标为未打完；不是满次数
                    12+6（随机）或 0+0 时，会按「x定y随」自动写入进度备注，不覆盖手写备注。茗伊面板的实时值需要等切角色、退出、重载插件，或在茗伊里点「立即保存数据」写盘后，网页才能读到。
                </n-text>
                <n-text depth="3">
                    精耐不手填：导入只写技能等级，角色页会按新赛季 13 重系数自动算出精神/耐力。
                </n-text>
            </template>
        </n-flex>

        <template #action>
            <n-flex justify="end" :size="8">
                <n-button @click="visible = false">取消</n-button>
                <n-button type="primary" :disabled="!selectedRecords.length || loading" @click="onImport">
                    导入选中的 {{ selectedRecords.length }} 个角色
                </n-button>
            </n-flex>
        </template>
    </n-modal>
</template>

<script setup lang="ts">
import { useMessage } from "naive-ui";
import { useRoleStore } from "@/store/role";
import { useGameStore } from "@/store/game";
import {
    formatMonsterSnapshotTime,
    parseBagStatisticsDatabase,
    parseMonsterSkillsDatabase,
    readAccountRoleMapFromSeasunDirectory,
    readBagStatisticsFileFromDirectory,
    readMonsterSkillsFileFromDirectory,
    type MonsterSkillRecord,
} from "@/utils/monsterSkillsDb";
import { getSchoolNameByForceId } from "@/utils/game";
import { resolveGameRootDirectory } from "@/utils/gameDirectory";
import {
    attachBagBooksToRecords,
    canApplyRecordToRole,
    findExistingRole,
    importMonsterRecords,
} from "@/utils/monsterImport";
import {
    attachMingyiProgressToRecords,
    formatMonsterProgressText,
    getMonsterProgressStatusText,
} from "@/utils/mingyiProgress";
import {
    autoImportState,
    rememberAutoImportDirectory,
    resumeAutoImport,
    setAutoImportEnabled,
} from "@/utils/autoImport";

const message = useMessage();
const roleStore = useRoleStore();
const gameStore = useGameStore();

const visible = ref(false);
const loading = ref(false);
const error = ref("");
const bagError = ref("");
const progressError = ref("");
const loadedFrom = ref("");
const records = ref<MonsterSkillRecord[]>([]);
const selected = ref<Record<string, boolean>>({});
const fileInput = ref<HTMLInputElement | null>(null);

const supportsDirectoryPicker = typeof (window as any).showDirectoryPicker === "function";

const isBlocked = (record: MonsterSkillRecord) => roleStore.isGuidBlocked(record.guid);
const selectedRecords = computed(() =>
    records.value.filter((record) => selected.value[record.guid] && !isBlocked(record))
);

const toggleBlocked = (record: MonsterSkillRecord, checked: boolean) => {
    if (checked) {
        roleStore.blockGuid(record.guid);
        selected.value[record.guid] = false;
    } else {
        roleStore.unblockGuid(record.guid);
        selected.value[record.guid] = true;
    }
};

const existingRole = (record: MonsterSkillRecord) => findExistingRole(roleStore.roles, record);
const willSkipOlder = (record: MonsterSkillRecord) => {
    const existing = existingRole(record);
    return Boolean(existing && !canApplyRecordToRole(existing, record));
};

const reset = () => {
    error.value = "";
    bagError.value = "";
    progressError.value = "";
    loadedFrom.value = "";
    records.value = [];
    selected.value = {};
};

const inventoryBookCount = (inventory?: SkillBook[]) =>
    (inventory || []).reduce((total, book) => total + (book.count ?? 1), 0);

const loadFile = async (file: File, source: string) => {
    loading.value = true;
    error.value = "";
    try {
        const buffer = await file.arrayBuffer();
        const parsed = await parseMonsterSkillsDatabase(buffer);
        if (!parsed.length) {
            throw new Error("monster_skills.db 里没有角色记录");
        }
        records.value = parsed.sort((a, b) => b.time - a.time);
        selected.value = Object.fromEntries(
            parsed.map((record) => [record.guid, !roleStore.isGuidBlocked(record.guid)])
        );
        loadedFrom.value = source;
    } catch (e: any) {
        records.value = [];
        error.value = e?.message || String(e);
    } finally {
        loading.value = false;
    }
};

const onPickDirectory = async () => {
    if (!supportsDirectoryPicker) {
        error.value = "当前浏览器不支持选择文件夹，请使用桌面版 Chrome / Edge，或直接选择 monster_skills.db 文件";
        return;
    }
    reset();
    loading.value = true;
    try {
        const picked = await (window as any).showDirectoryPicker({ id: "seasun-game", mode: "read" });
        const root = await resolveGameRootDirectory(picked);
        await rememberAutoImportDirectory(root);
        const file = await readMonsterSkillsFileFromDirectory(root);
        let accountMap: Record<string, string[]> = {};
        try {
            accountMap = await readAccountRoleMapFromSeasunDirectory(root);
        } catch {
            // userdata 缺失时退回按区服分组
        }
        await loadFile(file, `所选文件夹（${root.name}） · ${file.name}`);
        for (const record of records.value) {
            const accounts = accountMap[`${record.server}\u0000${record.name}`];
            if (accounts && accounts.length === 1) record.account = accounts[0];
        }
        if (records.value.length) {
            loading.value = true;
            try {
                await gameStore.fetchSkills();
                const bagFile = await readBagStatisticsFileFromDirectory(root);
                const bagRows = await parseBagStatisticsDatabase(await bagFile.arrayBuffer());
                attachBagBooksToRecords(records.value, bagRows, gameStore.books);
            } catch (e: any) {
                bagError.value = e?.message || String(e);
            } finally {
                loading.value = false;
            }
            loading.value = true;
            try {
                const progressResult = await attachMingyiProgressToRecords(records.value, root);
                if (progressResult.failed > 0) {
                    progressError.value = `百战次数读取失败：${progressResult.failed} 个角色的茗伊数据无法解析`;
                }
            } catch (e: any) {
                progressError.value = `百战次数读取失败：${e?.message || String(e)}`;
            } finally {
                loading.value = false;
            }
        }
    } catch (e: any) {
        if (e?.name !== "AbortError") {
            error.value = e?.message || String(e);
        }
        loading.value = false;
    }
};

const onSelectDbFile = (event: Event) => {
    const file = (event.target as HTMLInputElement).files?.[0];
    reset();
    if (file) void loadFile(file, file.name);
    (event.target as HTMLInputElement).value = "";
};

const onImport = () => {
    const result = importMonsterRecords(roleStore, selectedRecords.value);
    const skippedParts = [
        result.older ? `${result.older} 个文件数据较旧` : "",
        result.skipped ? `${result.skipped} 个已屏蔽` : "",
    ].filter(Boolean);
    message.success(
        `导入完成：新增 ${result.added} 个角色，更新 ${result.updated} 个角色${
            skippedParts.length ? `，跳过 ${skippedParts.join("、")}` : ""
        }`
    );
    visible.value = false;
};

const onToggleAutoImport = async (value: boolean) => {
    await setAutoImportEnabled(value);
    if (!value) {
        message.info("自动读取已关闭");
        return;
    }
    if (autoImportState.watching) message.success("自动读取已开启");
    else if (autoImportState.needsPermission) message.warning("自动读取已开启，请确认文件夹访问权限");
    else message.info("自动读取已开启，请选择游戏文件夹完成授权");
};

const onResumeAutoImport = async () => {
    const ok = await resumeAutoImport(true);
    if (ok) message.success("已恢复自动读取");
    else if (autoImportState.needsPermission) message.warning("需要允许访问文件夹后才能自动读取");
};

const open = () => {
    reset();
    visible.value = true;
};

defineExpose({ open });
</script>

<style scoped lang="less">
.u-hidden-file {
    display: none;
}
.u-record-list {
    max-height: 360px;
    overflow-y: auto;
}
.u-record-row {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 8px 0;
    border-bottom: 1px solid var(--divider-color);
}
.u-record-main {
    flex: 1;
    min-width: 0;
}
.u-record-row.is-blocked {
    opacity: 0.55;
}
.u-block-check {
    flex: none;
    white-space: nowrap;
}
.u-record-name {
    font-weight: 600;
}
.u-record-meta {
    color: var(--text-color-3);
    font-size: 12px;
    line-height: 20px;
}

@media (max-width: 768px) {
    .u-record-list {
        max-height: 44dvh;
    }

    .u-record-row {
        flex-wrap: wrap;
        gap: 6px 10px;
        padding: 10px 0;
    }

    .u-record-main {
        flex: 1 1 calc(100% - 32px);
    }

    .u-block-check {
        flex: 1 1 100%;
        margin-left: 26px;
    }

    .n-alert {
        overflow-wrap: anywhere;
    }
}
</style>
