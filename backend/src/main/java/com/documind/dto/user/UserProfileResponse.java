package com.documind.dto.user;

import java.time.Instant;
import java.util.UUID;

public record UserProfileResponse(
        UUID id,
        String fullName,
        String email,
        String role,
        String themePreference,
        long storageUsedBytes,
        long storageQuotaBytes,
        long documentCount,
        Instant createdAt
) {
}
