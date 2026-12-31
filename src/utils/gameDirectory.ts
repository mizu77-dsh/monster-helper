/**
 * 解析用户选择的游戏文件夹。
 *
 * 游戏安装目录的默认文件夹名可能是 SeasunGame，也可能被安装器或用户改掉。
 * 用户可能直接选中游戏安装目录，也可能在文件选择器里进入路径中的任意一层：
 * Game、JX3、bin、zhcn_hd、interface。
 *
 * 这里不依赖文件夹名，而是识别选中目录位于下面这条路径的第几层：
 * Game\JX3\bin\zhcn_hd\interface
 *
 * 技能库、背包库和茗伊数据都在 interface 下面，因此选到这条路径的任意一层
 * 都能读取。账号归属 userdata 位于 zhcn_hd\userdata，比 interface 高一层；
 * 只有选中 interface 本身时读不到它（浏览器不允许从选中句柄访问上一级），
 * 此时角色退回按区服分组。
 *
 * 选到安装目录的上级时，会往下一层或几层查找游戏目录。
 */
export const GAME_INTERFACE_SEGMENTS = ["Game", "JX3", "bin", "zhcn_hd", "interface"];

/**
 * 记录 resolveGameRootDirectory 返回的句柄在 GAME_INTERFACE_SEGMENTS 中已经走过的层数：
 * 0 = 游戏安装目录，1 = Game，2 = JX3，3 = bin，4 = zhcn_hd，5 = interface。
 * 保存到 IndexedDB 的仍是原始文件夹句柄，重新解析时会再次写入这里。
 */
const selectedOffsets = new WeakMap<object, number>();

const DOWN_SEARCH_MAX_DEPTH = 4;
const DOWN_SEARCH_MAX_DIRECTORIES = 600;

const walkDirectory = async (root: any, segments: string[]): Promise<any> => {
    let current = root;
    for (const segment of segments) current = await current.getDirectoryHandle(segment);
    return current;
};

/** interface 目录以插件的数据目录作为标记，避免把路径上别的文件夹误判成 interface。 */
const isInterfaceDirectory = async (handle: any): Promise<boolean> => {
    if (!handle || handle.kind !== "directory") return false;
    for (const marker of ["my#data", "lm#data"]) {
        try {
            await handle.getDirectoryHandle(marker);
            return true;
        } catch {
            // 继续尝试下一个标记
        }
    }
    return false;
};

/** 返回选中目录对应的路径层级；不在游戏目录这条路径上时返回 null。 */
const identifyGameDirectoryOffset = async (handle: any): Promise<number | null> => {
    if (!handle || handle.kind !== "directory") return null;
    if (await isInterfaceDirectory(handle)) return GAME_INTERFACE_SEGMENTS.length;

    // 依次尝试：游戏安装目录（Game\...\interface）、Game、JX3、bin、zhcn_hd。
    for (let offset = 0; offset < GAME_INTERFACE_SEGMENTS.length; offset++) {
        try {
            await walkDirectory(handle, GAME_INTERFACE_SEGMENTS.slice(offset));
            return offset;
        } catch {
            // 这一层不匹配，继续试下一层
        }
    }
    return null;
};

/** 选中的是游戏目录的上级时，往下一层或几层查找游戏目录。 */
const findGameDirectoryBelow = async (selectedRoot: any): Promise<{ handle: any; offset: number } | null> => {
    const queue: { handle: any; depth: number }[] = [{ handle: selectedRoot, depth: 0 }];
    let examined = 0;
    while (queue.length && examined < DOWN_SEARCH_MAX_DIRECTORIES) {
        const { handle, depth } = queue.shift()!;
        if (depth >= DOWN_SEARCH_MAX_DEPTH) continue;
        try {
            for await (const [, child] of handle.entries()) {
                if (child?.kind !== "directory") continue;
                if (++examined > DOWN_SEARCH_MAX_DIRECTORIES) break;
                const offset = await identifyGameDirectoryOffset(child);
                if (offset !== null) return { handle: child, offset };
                if (depth + 1 < DOWN_SEARCH_MAX_DEPTH) queue.push({ handle: child, depth: depth + 1 });
            }
        } catch {
            // 某个子目录读不了时跳过它
        }
    }
    return null;
};

export const resolveGameRootDirectory = async (selectedRoot: any): Promise<any> => {
    if (!selectedRoot) throw new Error("没有选择文件夹");

    const knownOffset = selectedOffsets.get(selectedRoot);
    if (knownOffset !== undefined) return selectedRoot;

    const offset = await identifyGameDirectoryOffset(selectedRoot);
    if (offset !== null) {
        selectedOffsets.set(selectedRoot, offset);
        return selectedRoot;
    }

    const found = await findGameDirectoryBelow(selectedRoot);
    if (found) {
        selectedOffsets.set(found.handle, found.offset);
        return found.handle;
    }

    throw new Error(
        "没有找到游戏目录（Game\\JX3\\bin\\zhcn_hd\\interface）。请选择游戏安装文件夹、路径中的任意一层（Game、JX3、bin、zhcn_hd、interface），或游戏安装文件夹的上级文件夹"
    );
};

/**
 * 从选中目录读取游戏安装目录下的一条路径。
 * segments 必须从 Game 开始；选中目录在路径中较深时，会自动只走剩下的部分。
 */
export const resolveGameDirectoryPath = async (root: any, segments: string[]): Promise<any> => {
    const resolved = await resolveGameRootDirectory(root);
    const offset = selectedOffsets.get(resolved) ?? 0;
    const selectedPrefix = GAME_INTERFACE_SEGMENTS.slice(0, offset);
    const isAccessible =
        offset <= GAME_INTERFACE_SEGMENTS.length &&
        selectedPrefix.every((segment, index) => segments[index] === segment);
    if (!isAccessible) {
        throw new Error("当前选择的文件夹不包含所需的游戏数据目录");
    }
    return await walkDirectory(resolved, segments.slice(offset));
};

/**
 * 取得选中目录对应的 interface 文件夹。
 * 选中的是路径中较浅的层时按剩余路径往下找；选中的已经是 interface 时直接返回它。
 */
export const getGameInterfaceDirectory = async (root: any): Promise<any> => {
    const resolved = await resolveGameRootDirectory(root);
    const offset = selectedOffsets.get(resolved) ?? 0;
    return await walkDirectory(resolved, GAME_INTERFACE_SEGMENTS.slice(offset));
};
