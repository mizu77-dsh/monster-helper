import { nanoid } from "nanoid";
import type { MonsterSkillBook } from "@/services/game";
import type { BagSkillBookRecord, MonsterSkillRecord } from "@/utils/monsterSkillsDb";
import { getSchoolIdByForceId } from "@/utils/game";
import { getDefaultCanTreat } from "@/utils/role";
import { parseShuyingPageLevelFromName } from "@/utils/shuyingPages";
import {
    applyMonsterProgressToRole,
    clearMonsterProgressAutoRemark,
} from "@/utils/mingyiProgress";

type LegacyRole = Role & { fengyingGuid?: string };

export const getRecordAccount = (record: MonsterSkillRecord) =>
    record.account || record.server || record.region || "未分区服";

export const getRecordGender = (record: MonsterSkillRecord): Gender => (record.sex === 1 ? "male" : "female");

const getStoredGuid = (role: Role) => role.guid || (role as LegacyRole).fengyingGuid || "";

/** 插件里的角色数据时间（秒 → 毫秒）；缺失时视为 0（未知）。 */
export const getRecordDataTime = (record: MonsterSkillRecord) => (record.time > 0 ? record.time * 1000 : 0);

/**
 * 已有角色有目录同步时间时，只接受更晚的插件数据；时间相同也视为不更新。
 * 手工创建或旧版没有记录时间的角色允许覆盖，并在导入后写入本次插件时间。
 * 手工编辑不会修改 snapshotTime，因此仍以最近一次目录同步时间为准。
 */
export const canApplyRecordToRole = (role: Role, record: MonsterSkillRecord) => {
    const existingTime = Number(role.snapshotTime) || 0;
    if (existingTime <= 0) return true;
    return getRecordDataTime(record) > existingTime;
};

export const findExistingRole = (roles: Role[], record: MonsterSkillRecord) => {
    if (record.guid) {
        const byGuid = roles.find((role) => getStoredGuid(role) === record.guid);
        if (byGuid) return byGuid;
    }
    // 迁移旧本地数据：旧版曾移除 GUID；这类角色首次再导入时按四项信息补回 GUID。
    // 已有 GUID 的角色只按 GUID 匹配，不会因为同名同区服被误更新。
    const account = getRecordAccount(record);
    const gender = getRecordGender(record);
    return roles.find(
        (role) =>
            !getStoredGuid(role) &&
            role.account === account &&
            role.server === record.server &&
            role.name === record.name &&
            role.gender === gender
    );
};

/** 把 bag_stat.v4.db 读到的招式要诀 / 通本 / 换将之印 / 殊影残页合并进百战记录。 */
export const attachBagBooksToRecords = (
    records: MonsterSkillRecord[],
    bagRows: Record<string, BagSkillBookRecord[]>,
    books: MonsterSkillBook[]
) => {
    const bookByName = new Map(books.map((book) => [book.itemName, book]));
    for (const record of records) {
        const inventory: SkillBook[] = [];
        let exchangeSealCount = 0;
        const shuyingPages: Record<number, number> = {};
        for (const row of bagRows[record.guid] || []) {
            if (row.name === "换将之印") {
                exchangeSealCount += row.count;
                continue;
            }
            if (row.name.startsWith("殊影残页·")) {
                const level = parseShuyingPageLevelFromName(row.name);
                if (level) shuyingPages[level] = (shuyingPages[level] || 0) + row.count;
                continue;
            }
            const book = bookByName.get(row.name);
            if (!book) continue;
            inventory.push({ id: book.skillId, level: book.level, count: row.count });
        }
        record.inventory = inventory;
        record.exchangeSealCount = exchangeSealCount;
        record.shuyingPages = shuyingPages;
    }
};

/** 按 GUID（无 GUID 的旧数据首次按四项信息）匹配已有角色并覆盖统计，否则新建角色。 */
export const importMonsterRecords = (
    roleStore: { roles: Role[]; blockedGuids?: string[] },
    records: MonsterSkillRecord[]
): { added: number; updated: number; skipped: number; older: number } => {
    let added = 0;
    let updated = 0;
    let skipped = 0;
    let older = 0;
    const blocked = new Set(roleStore.blockedGuids || []);
    for (const record of records) {
        if (record.guid && blocked.has(record.guid)) {
            skipped++;
            continue;
        }
        const exist = findExistingRole(roleStore.roles, record);
        if (exist && !canApplyRecordToRole(exist, record)) {
            // 这份插件记录比本地/云端已记录的更新时间更早或相同，整条跳过，避免旧数据覆盖新数据。
            older++;
            continue;
        }
        const skills = Object.entries(record.levels)
            .map(([id, level]) => ({ id: Number(id), level }))
            .filter((item) => Number.isFinite(item.id) && item.level > 0)
            .sort((a, b) => a.id - b.id);
        if (!record.name) continue;
        const schoolId = getSchoolIdByForceId(record.force);
        const account = getRecordAccount(record);
        const gender = getRecordGender(record);
        if (exist) {
            exist.guid = record.guid;
            exist.name = record.name;
            exist.server = record.server;
            exist.skills = skills;
            if (record.inventory !== undefined) exist.inventory = record.inventory;
            if (record.exchangeSealCount !== undefined) exist.exchangeSealCount = record.exchangeSealCount;
            if (record.shuyingPages !== undefined) exist.shuyingPages = record.shuyingPages;
            if (record.monsterProgress === null) {
                delete exist.monsterProgress;
                clearMonsterProgressAutoRemark(exist);
            } else if (record.monsterProgress !== undefined) {
                applyMonsterProgressToRole(exist, record.monsterProgress);
            }
            if (schoolId) {
                const wasDefaultTreat = exist.canTreat === undefined || exist.canTreat === getDefaultCanTreat(exist.schoolId);
                exist.schoolId = schoolId;
                if (wasDefaultTreat) exist.canTreat = getDefaultCanTreat(schoolId);
            }
            exist.gender = gender;
            exist.account = account;
            exist.snapshotTime = record.time * 1000;
            exist.snapshotSource = "fengying";
            if (exist.canTreat === undefined) exist.canTreat = getDefaultCanTreat(exist.schoolId);
            updated++;
        } else {
            const progress = record.monsterProgress || undefined;
            const role: Role = {
                id: nanoid(),
                account,
                server: record.server,
                name: record.name,
                schoolId,
                gender,
                canTreat: getDefaultCanTreat(schoolId),
                skills,
                inventory: record.inventory ?? [],
                exchangeSealCount: record.exchangeSealCount ?? 0,
                shuyingPages: record.shuyingPages ?? {},
                remark: "",
                guid: record.guid,
                snapshotTime: record.time * 1000,
                snapshotSource: "fengying",
                monsterProgress: progress,
            };
            if (progress) applyMonsterProgressToRole(role, progress);
            roleStore.roles.push(role);
            added++;
        }
    }
    return { added, updated, skipped, older };
};
