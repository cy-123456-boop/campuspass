package com.campuspass.order;

import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Redis 票种库存：抢票前原子预扣，落库失败时回补。
 * key: campuspass:stock:tt:{ticketTypeId}，value: 剩余张数。
 */
@Component
public class StockStore {

    private static final String KEY_PREFIX = "campuspass:stock:tt:";

    /** 返回：1 扣成功 / 0 库存不足 / -1 key 不存在 */
    private static final DefaultRedisScript<Long> DEDUCT_SCRIPT = new DefaultRedisScript<>("""
            local stock = redis.call('GET', KEYS[1])
            if not stock then
                return -1
            end
            if tonumber(stock) < tonumber(ARGV[1]) then
                return 0
            end
            redis.call('DECRBY', KEYS[1], ARGV[1])
            return 1
            """, Long.class);

    /** 只在 key 存在时 INCR，避免凭空造出一个库存不对的 key */
    private static final DefaultRedisScript<Long> RESTORE_SCRIPT = new DefaultRedisScript<>("""
            if redis.call('EXISTS', KEYS[1]) == 1 then
                return redis.call('INCR', KEYS[1])
            end
            return 0
            """, Long.class);

    private final StringRedisTemplate redis;

    public StockStore(StringRedisTemplate redis) {
        this.redis = redis;
    }

    public static String key(Long ticketTypeId) {
        return KEY_PREFIX + ticketTypeId;
    }

    /** Redis 没有这个票种的 key 时，用数据库当前 remaining 初始化（SETNX，不覆盖已有值） */
    public void ensureInitialized(Long ticketTypeId, int dbRemaining) {
        redis.opsForValue().setIfAbsent(key(ticketTypeId), String.valueOf(dbRemaining));
    }

    public long tryDeduct(Long ticketTypeId) {
        Long result = redis.execute(DEDUCT_SCRIPT, List.of(key(ticketTypeId)), "1");
        return result == null ? -1 : result;
    }

    public long restore(Long ticketTypeId) {
        Long result = redis.execute(RESTORE_SCRIPT, List.of(key(ticketTypeId)));
        return result == null ? 0 : result;
    }
}
