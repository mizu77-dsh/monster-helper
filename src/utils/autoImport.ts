import { reactive } from "vue";
import type { Pinia } from "pinia";
import { createDiscreteApi } from "naive-ui";
import { useRoleStore } from "@/store/role";
import { useGameStore } from "@/store/game";
import { cloudSyncState, pullFromCloud } from "@/utils/cloudSync";
import { isBrowseMode } from "@/utils/browseMode";
import { resolveGameRootDirectory } from "@/utils/gameDirectory";
import { attachBagBooksToRecords, importMonsterRecords } from "@/utils/monsterImport";
import {
    attachMingyiProgressToRecords,
    fillLegacyMonsterProgressAutoRemarks,
    readMingyiProgressSignatureFromDirectory,
} from "@/utils/mingyiProgress";
import {
    parseBagStatisticsDatabase,
    parseMonsterSkillsDatabase,
    readAccountRoleMapFromSeasunDirectory,
    readBagStatisticsFileFromDirectory,
    readMonsterSkillsFileFromDirectory,
} from "@/utils/monsterSkillsDb";

/**
 * 自动读取游戏目录里的统计文件：
 * - 开关状态保存在 localStorage，刷新 / 重新打开网页仍然是打开状态；
 * - 游戏目录句柄保存在 IndexedDB，下次打开尝试直接恢复读取；
 * - 打开开关后每 30 秒和云端同步一样检查一次：先读云端（拉取别的设备的修改），
 *   再检查 monster_skills.db / bag_stat.v4.db 的大小和修改时间；本地有变化就
 *   重新解析并更新角色（修改随后会自动上传云端）。
 */
const ENABLED_KEY = "mh-auto-import-enabled";
const SIGNATURE_KEY = "mh-auto-import-signature";
const DB_NAME = "monster-helper-auto-import";
const DB_STORE = "handles";
const HANDLE_KEY = "seasun-game";
const POLL_INTERVAL = 30000;
const CHANGE_DEBOUNCE = 800;

export const autoImportState = reactive({
    enabled: false,
    initialized: false,
    busy: false,
    watching: false,
    directoryName: "",
    needsPermission: false,
    lastCheckedAt: 0,
    lastImportedAt: 0,
    lastResult: "",
    error: "",
});

let roleStore: ReturnType<typeof useRoleStore> | null = null;
let gameStore: ReturnType<typeof useGameStore> | null = null;
let directoryHandle: any = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let checking = false;
let lastSignature = "";
let lastErrorSignature = "";
let autoPermissionAttempted = false;
let dbPromise: Promise<IDBDatabase> | null = null;
let showNotice: ((text: string, isError?: boolean) => void) | null = null;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const notify = (text: string, isError = false) => {
    if (typeof document === "undefined") return;
    if (!showNotice) {
        const { message } = createDiscreteApi(["message"]);
        showNotice = (content, error) =>
            error
                ? message.error(content, { duration: 8000, closable: true })
                : message.success(content, { duration: 6000, closable: true });
    }
    showNotice(text, isError);
};

const openDb = (): Promise<IDBDatabase> => {
    if (!dbPromise) {
        dbPromise = new Promise((resolve, reject) => {
            if (typeof indexedDB === "undefined") {
                reject(new Error("当前浏览器不支持 IndexedDB"));
                return;
            }
            const request = indexedDB.open(DB_NAME, 1);
            request.onupgradeneeded = () => {
                if (!request.result.objectStoreNames.contains(DB_STORE)) {
                    request.result.createObjectStore(DB_STORE);
                }
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || new Error("IndexedDB 打开失败"));
        });
    }
    return dbPromise;
};

const saveDirectoryHandle = async (handle: any) => {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(DB_STORE, "readwrite");
        tx.objectStore(DB_STORE).put(handle, HANDLE_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error("保存文件夹句柄失败"));
        tx.onabort = () => reject(tx.error || new Error("保存文件夹句柄被中止"));
    });
};

const loadDirectoryHandle = async (): Promise<any | null> => {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, "readonly");
        const request = tx.objectStore(DB_STORE).get(HANDLE_KEY);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error || new Error("读取文件夹句柄失败"));
    });
};

/** 用文件大小和修改时间作为变化指纹（只需要两个 File 对象，不读文件内容）。 */
const readSignature = async (handle: any) => {
    const skillsFile = await readMonsterSkillsFileFromDirectory(handle);
    let bagPart = "bag-missing";
    try {
        const bagFile = await readBagStatisticsFileFromDirectory(handle);
        bagPart = `${bagFile.size}:${bagFile.lastModified}`;
    } catch {
        // bag_stat 缺失或暂时不可读时，仍然可以读技能库；之后它出现会再次触发变化。
    }
    let progressPart = "mingyi-missing";
    try {
        progressPart = await readMingyiProgressSignatureFromDirectory(handle);
    } catch {
        // 茗伊数据缺失或暂时不可读时仍可读技能/背包；之后它出现会再次触发变化。
    }
    return `${handle.name || ""}|${skillsFile.size}:${skillsFile.lastModified}|${bagPart}|${progressPart}`;
};

const stopPolling = () => {
    if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
    }
    autoImportState.watching = false;
};

const startPolling = () => {
    if (pollTimer) clearInterval(pollTimer);
    autoImportState.watching = true;
    pollTimer = setInterval(() => {
        void checkForChanges("poll");
    }, POLL_INTERVAL);
};

const waitForCloudIdle = async () => {
    const deadline = Date.now() + 20000;
    while ((cloudSyncState.loading || cloudSyncState.saving) && Date.now() < deadline) {
        await sleep(120);
    }
    await sleep(80);
};

/** 每轮自动读取的顺序：先拉云端，再读本地统计文件。 */
const pullCloudBeforeLocal = async (): Promise<boolean> => {
    if (!cloudSyncState.username) return true;
    await waitForCloudIdle();
    if (!autoImportState.enabled) return false;
    let result = await pullFromCloud();
    if (!result.ok && result.reason === "busy") {
        await waitForCloudIdle();
        result = await pullFromCloud();
    }
    // 本机有未保存的改动时，云端拉取会跳过；先让自动保存处理，本轮不覆盖本地。
    if (!result.ok && result.reason === "local-dirty") return false;
    return true;
};

const runAutoImport = async (signature: string) => {
    if (!roleStore || !gameStore || !directoryHandle) return;
    autoImportState.busy = true;
    try {
        const skillsFile = await readMonsterSkillsFileFromDirectory(directoryHandle);
        const records = (await parseMonsterSkillsDatabase(await skillsFile.arrayBuffer())).sort(
            (a, b) => b.time - a.time
        );
        if (!records.length) throw new Error("monster_skills.db 里没有角色记录");

        try {
            const accountMap = await readAccountRoleMapFromSeasunDirectory(directoryHandle);
            for (const record of records) {
                const accounts = accountMap[`${record.server}\u0000${record.name}`];
                if (accounts && accounts.length === 1) record.account = accounts[0];
            }
        } catch {
            // userdata 缺失时退回按区服分组，和手动导入一致。
        }

        if (!gameStore.books?.length) await gameStore.fetchSkills();

        let bagWarning = "";
        try {
            const bagFile = await readBagStatisticsFileFromDirectory(directoryHandle);
            const bagRows = await parseBagStatisticsDatabase(await bagFile.arrayBuffer());
            attachBagBooksToRecords(records, bagRows, gameStore.books);
        } catch (error) {
            bagWarning = messageOf(error);
        }

        let progressWarning = "";
        try {
            const progressResult = await attachMingyiProgressToRecords(records, directoryHandle);
            if (progressResult.failed > 0) {
                progressWarning = `${progressResult.failed} 个角色的茗伊百战次数读取失败`;
            }
        } catch (error) {
            progressWarning = messageOf(error);
        }

        const result = importMonsterRecords(roleStore, records);
        lastSignature = signature;
        localStorage.setItem(SIGNATURE_KEY, signature);
        autoImportState.lastImportedAt = Date.now();
        const changedCount = result.updated + result.added;
        const skippedParts = [
            result.skipped ? `屏蔽跳过 ${result.skipped} 个` : "",
            result.older ? `${result.older} 个文件数据较旧未覆盖` : "",
        ].filter(Boolean);
        const skippedText = skippedParts.length ? `，${skippedParts.join("，")}` : "";
        autoImportState.lastResult = changedCount
            ? `更新 ${result.updated} 个角色${result.added ? `，新增 ${result.added} 个` : ""}${skippedText}`
            : skippedParts.length
              ? `未更新：${skippedParts.join("，")}`
              : "没有需要更新的角色";
        const warnings = [
            bagWarning ? `背包统计读取失败：${bagWarning}` : "",
            progressWarning ? `百战次数读取失败：${progressWarning}` : "",
        ].filter(Boolean);
        autoImportState.error = warnings.join("；");
        lastErrorSignature = "";
        if (changedCount) {
            notify(
                `检测到游戏数据变化，已自动读取并更新 ${result.updated} 个角色${result.added ? `，新增 ${result.added} 个` : ""}${
                    skippedParts.length ? `，${skippedParts.join("，")}` : ""
                }`
            );
        } else if (skippedParts.length) {
            const older = result.older ? `${result.older} 个角色的插件数据较旧，未覆盖已有较新记录` : "";
            const blockedText = result.skipped ? `已屏蔽跳过 ${result.skipped} 个角色` : "";
            notify([older, blockedText].filter(Boolean).join("；"));
        }
    } catch (error) {
        const text = messageOf(error);
        autoImportState.error = `自动读取失败：${text}`;
        if (lastErrorSignature !== signature) {
            lastErrorSignature = signature;
            notify(`自动读取失败：${text}`, true);
        }
    } finally {
        autoImportState.busy = false;
    }
};

const checkForChanges = async (reason: "poll" | "focus" | "startup") => {
    if (!autoImportState.enabled || !autoImportState.watching || !directoryHandle || checking) return;
    if (reason !== "startup" && typeof document !== "undefined" && document.visibilityState === "hidden") return;
    checking = true;
    try {
        if (!(await pullCloudBeforeLocal())) return;
        const current = await readSignature(directoryHandle);
        autoImportState.lastCheckedAt = Date.now();
        if (autoImportState.error.startsWith("检查统计文件失败")) autoImportState.error = "";
        if (current === lastSignature) return;
        if (!lastSignature) {
            lastSignature = current;
            localStorage.setItem(SIGNATURE_KEY, current);
            return;
        }
        // 文件可能正在写入：等它稳定后再解析。
        await sleep(CHANGE_DEBOUNCE);
        const stable = await readSignature(directoryHandle);
        if (stable !== current) return;
        if (!autoImportState.enabled) return;
        await runAutoImport(stable);
    } catch (error) {
        autoImportState.error = `检查统计文件失败：${messageOf(error)}`;
    } finally {
        checking = false;
    }
};

const beginWatching = async (handle: any) => {
    directoryHandle = handle;
    autoImportState.directoryName = handle.name || "游戏文件夹";
    const stored = localStorage.getItem(SIGNATURE_KEY) || "";
    lastSignature = stored;
    const current = await readSignature(handle);
    autoImportState.lastCheckedAt = Date.now();
    startPolling();
    if (!stored) {
        lastSignature = current;
        localStorage.setItem(SIGNATURE_KEY, current);
        return;
    }
    if (stored !== current) void checkForChanges("startup");
};

/** 用户点击开关或权限恢复按钮后调用（需要在用户手势里才能请求权限）。 */
export const resumeAutoImport = async (interactive = false): Promise<boolean> => {
    if (!autoImportState.enabled) return false;
    autoImportState.busy = true;
    try {
        let handle = directoryHandle;
        if (!handle) {
            try {
                handle = await loadDirectoryHandle();
            } catch (error) {
                autoImportState.error = `读取已保存的文件夹授权失败：${messageOf(error)}`;
                return false;
            }
        }
        if (!handle) {
            directoryHandle = null;
            stopPolling();
            autoImportState.needsPermission = false;
            return false;
        }
        directoryHandle = handle;
        autoImportState.directoryName = handle.name || "游戏文件夹";
        let permission = "granted";
        if (typeof handle.queryPermission === "function") {
            permission = await handle.queryPermission({ mode: "read" });
        }
        if (permission === "prompt" && interactive && typeof handle.requestPermission === "function") {
            permission = await handle.requestPermission({ mode: "read" });
        }
        if (permission !== "granted") {
            stopPolling();
            autoImportState.needsPermission = permission === "prompt";
            if (permission === "denied") {
                autoImportState.error = "浏览器已拒绝访问该文件夹，请重新选择游戏文件夹授权";
            }
            return false;
        }
        try {
            handle = await resolveGameRootDirectory(handle);
            directoryHandle = handle;
            autoImportState.directoryName = handle.name || "游戏文件夹";
        } catch (error) {
            autoImportState.error = messageOf(error);
            stopPolling();
            return false;
        }
        autoImportState.needsPermission = false;
        autoImportState.error = "";
        await beginWatching(handle);
        return true;
    } catch (error) {
        autoImportState.error = `恢复自动读取失败：${messageOf(error)}`;
        stopPolling();
        return false;
    } finally {
        autoImportState.busy = false;
    }
};

export const setAutoImportEnabled = async (enabled: boolean) => {
    autoImportState.enabled = enabled;
    localStorage.setItem(ENABLED_KEY, enabled ? "1" : "0");
    autoImportState.error = "";
    if (!enabled) {
        autoImportState.needsPermission = false;
        stopPolling();
        return;
    }
    autoPermissionAttempted = true;
    await resumeAutoImport(true);
};

/** 记录用户刚选的游戏目录，并把当前文件状态设为基线。 */
export const rememberAutoImportDirectory = async (handle: any) => {
    directoryHandle = handle;
    autoImportState.directoryName = handle.name || "游戏文件夹";
    try {
        await saveDirectoryHandle(handle);
    } catch (error) {
        autoImportState.error = `保存文件夹授权失败：${messageOf(error)}`;
    }
    try {
        const signature = await readSignature(handle);
        lastSignature = signature;
        localStorage.setItem(SIGNATURE_KEY, signature);
        autoImportState.lastCheckedAt = Date.now();
    } catch {
        // 手动导入会给出具体的文件读取错误。
    }
    if (autoImportState.enabled) await resumeAutoImport(true);
};

const onFirstPointer = () => {
    if (!autoImportState.enabled || !autoImportState.needsPermission || autoPermissionAttempted) return;
    autoPermissionAttempted = true;
    void resumeAutoImport(true);
};

export const initAutoImport = (pinia: Pinia) => {
    if (isBrowseMode()) return;
    if (autoImportState.initialized) return;
    roleStore = useRoleStore(pinia);
    gameStore = useGameStore(pinia);
    fillLegacyMonsterProgressAutoRemarks(roleStore.roles);
    autoImportState.enabled = localStorage.getItem(ENABLED_KEY) === "1";
    autoImportState.initialized = true;
    if (typeof window === "undefined") return;

    window.addEventListener("focus", () => void checkForChanges("focus"));
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") void checkForChanges("focus");
    });
    // 浏览器有时需要再次确认已保存目录的访问权限；下次点击页面的任意位置时自动请求一次。
    window.addEventListener("pointerdown", onFirstPointer, true);

    if (autoImportState.enabled) void resumeAutoImport(false);
};
