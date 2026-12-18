package com.documind.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "documind")
public record AppProperties(
        JwtProperties jwt,
        GeminiProperties gemini,
        StorageProperties storage,
        CorsProperties cors,
        RateLimitProperties rateLimit,
        FrontendProperties frontend,
        AiProperties ai
) {
    public record JwtProperties(
            String secret,
            long accessExpirationMs,
            long refreshExpirationMs
    ) {
    }

    public record GeminiProperties(
            String apiKey,
            String chatModel,
            String embeddingModel,
            int embeddingDimensions
    ) {
    }

    public record StorageProperties(
            String basePath,
            long maxFileSizeBytes,
            long defaultUserQuotaBytes
    ) {
    }

    public record CorsProperties(
            List<String> allowedOrigins
    ) {
    }

    public record RateLimitProperties(
            int aiRequestsPerMinute
    ) {
    }

    public record FrontendProperties(
            String baseUrl
    ) {
    }

    public record AiProperties(
            String provider,
            GroqProperties groq,
            int requestTimeoutSeconds
    ) {
    }

    public record GroqProperties(
            String apiKey,
            String chatModel,
            String baseUrl
    ) {
    }
}
