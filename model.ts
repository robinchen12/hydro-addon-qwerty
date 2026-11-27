import { db } from 'hydrooj';

export const collProgress = db.collection('qwerty.progress');

export interface QwertyProgress {
    _id?: any;
    domainId: string;
    uid: number;
    dict: string;
    /** 已掌握的单词数（顺序推进的游标，也是下一单词的下标） */
    pos: number;
    /** 累计击键数（正确+错误） */
    totalKey: number;
    /** 错误击键数 */
    totalWrong: number;
    /** 历史最佳 CPM */
    bestCpm: number;
    /** 历史最佳正确率 (%) */
    bestAcc: number;
    /** 该词库是否已全部完成 */
    finished: boolean;
    updatedAt: Date;
}

export const QwertyModel = {
    collProgress,

    async get(domainId: string, uid: number, dict: string): Promise<QwertyProgress | null> {
        return collProgress.findOne({ domainId, uid, dict });
    },

    async getAll(domainId: string, uid: number): Promise<QwertyProgress[]> {
        const scoped = await collProgress.find({ domainId, uid }).toArray();
        if (scoped.length) return scoped;
        // 兜底：早期数据可能写在别的 domainId 下（当时 handler 取不到正确的 domainId），
        // 进度本身是按用户维度的，这里再按 uid 查一次，避免「库里有记录但页面读不到」。
        return collProgress.find({ uid }).toArray();
    },

    /**
     * 保存进度。所有数值字段均「取更大值」合并，天然幂等，
     * 前端可放心重发或在页面卸载时最后保存一次，不会重复累计。
     */
    async save(domainId: string, uid: number, dict: string, patch: Partial<QwertyProgress>) {
        const cur = await collProgress.findOne({ domainId, uid, dict }) || {
            pos: 0, totalKey: 0, totalWrong: 0, bestCpm: 0, bestAcc: 0, finished: false,
        };
        const max = (a?: number, b?: number) => Math.max(a || 0, b || 0);
        await collProgress.updateOne(
            { domainId, uid, dict },
            {
                $set: {
                    domainId,
                    uid,
                    dict,
                    pos: max(cur.pos, patch.pos),
                    totalKey: max(cur.totalKey, patch.totalKey),
                    totalWrong: max(cur.totalWrong, patch.totalWrong),
                    bestCpm: max(cur.bestCpm, patch.bestCpm),
                    bestAcc: max(cur.bestAcc, patch.bestAcc),
                    finished: (cur.finished || false) || patch.finished === true,
                    updatedAt: new Date(),
                },
            },
            { upsert: true },
        );
    },

    async reset(domainId: string, uid: number, dict: string) {
        await collProgress.deleteOne({ domainId, uid, dict });
    },

    async rank(limit = 20) {
        return collProgress.aggregate([
            {
                $group: {
                    _id: '$uid',
                    totalMastered: { $sum: '$pos' },
                    totalKey: { $sum: '$totalKey' },
                    totalWrong: { $sum: '$totalWrong' },
                    bestCpm: { $max: '$bestCpm' },
                },
            },
            { $sort: { totalMastered: -1, bestCpm: -1 } },
            { $limit: limit },
        ]).toArray() as any[];
    },
};