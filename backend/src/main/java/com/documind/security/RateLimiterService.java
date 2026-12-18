package com.documind.security;

import com.documind.config.AppProperties;
import com.documind.exception.TooManyRequestsException;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Service;

@Service
public class RateLimiterService {

    private final Map<UUID, UserBucket> buckets = new ConcurrentHashMap<>();
    private final int requestsPerMinute;

    public RateLimiterService(AppProperties appProperties) {
        int configured = appProperties.rateLimit() != null ? appProperties.rateLimit().aiRequestsPerMinute() : 30;
        this.requestsPerMinute = configured > 0 ? configured : 30;
    }

    public void checkAiLimit(UUID userId) {
        UserBucket bucket = buckets.computeIfAbsent(userId, ignored -> new UserBucket(requestsPerMinute));
        if (!bucket.tryConsume(requestsPerMinute)) {
            throw new TooManyRequestsException(
                    "AI rate limit exceeded (" + requestsPerMinute + " requests/minute). Please wait a moment and try again."
            );
        }
    }

    private static final class UserBucket {
        private double tokens;
        private long lastRefillMillis;

        UserBucket(int capacity) {
            this.tokens = capacity;
            this.lastRefillMillis = Instant.now().toEpochMilli();
        }

        synchronized boolean tryConsume(int capacity) {
            long now = Instant.now().toEpochMilli();
            double elapsedMinutes = (now - lastRefillMillis) / 60_000.0;
            if (elapsedMinutes > 0) {
                tokens = Math.min(capacity, tokens + elapsedMinutes * capacity);
                lastRefillMillis = now;
            }
            if (tokens >= 1.0) {
                tokens -= 1.0;
                return true;
            }
            return false;
        }
    }
}
