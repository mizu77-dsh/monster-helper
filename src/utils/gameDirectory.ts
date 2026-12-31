/**
 * 解析用户选择的游戏文件夹。
 *
 * 游戏安装目录的默认文件夹名可能是 SeasunGame，也可能被安装器或用户改掉。
 * 这里不依赖文件夹名：
 * - 选中的文件夹本身包含 Game\JX3\bin\zhcn_hd\interface，直接使用；
 * - 否则在选中的文件夹往下找一层子文件夹，返回第一个包含该结构的文件夹。
 */
const GAME_INTERFACE_SEGMENTS = ["Game", "JX3", "bin", "zhcn_hd", "interface"];

const hasGameInterface = async (root: any): Promise<boolean> => {
    let current = root;
    try {
        for (const segment of GAME_INTERFACE_SEGMENTS) {
            current = await current.getDirectoryHandle(segment);
        }
        return true;
    } catch {
        return false;
    }
};

export const resolveGameRootDirectory = async (selectedRoot: any): Promise<any> => {
    if (!selectedRoot) throw new Error("没有选择文件夹");
    if (await hasGameInterface(selectedRoot)) return selectedRoot;

    try {
        for await (const [, handle] of selectedRoot.entries()) {
            if (handle?.kind !== "directory") continue;
            if (await hasGameInterface(handle)) return handle;
        }
    } catch {
        // 无法读取子目录时走下面的统一提示
    }

    throw new Error(
        "没有找到游戏目录（Game\\JX3\\bin\\zhcn_hd\\interface）。请选择游戏安装文件夹（文件夹名不限），或选择它的上一级文件夹"
    );
};
