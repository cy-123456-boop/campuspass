package com.campuspass.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.UUID;

/**
 * Redis 侧会话。JWT 自证身份，这里负责"能不能用"：删掉 key 即踢下线。
 */
@Component
public class SessionStore {

    private static final String KEY_PREFIX = "campuspass:auth:sess:";

    private final StringRedisTemplate redis;
    private final Duration ttl;

    public SessionStore(StringRedisTemplate redis,
                        @Value("${campuspass.auth.session-ttl}") Duration ttl) {
        this.redis = redis;
        this.ttl = ttl;
    }

    public String create(Long userId) {
        String sessionId = UUID.randomUUID().toString();
        redis.opsForValue().set(key(userId), sessionId, ttl);
        return sessionId;
    }

    public boolean isActive(Long userId, String sessionId) {
        if (sessionId == null) {
            return false;
        }
        String current = redis.opsForValue().get(key(userId));
        return sessionId.equals(current);
    }

    public void delete(Long userId) {
        redis.delete(key(userId));
    }

    public static String key(Long userId) {
        return KEY_PREFIX + userId;
    }
}
