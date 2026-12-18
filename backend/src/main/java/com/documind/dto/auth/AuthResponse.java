package com.documind.dto.auth;

import java.util.UUID;

public record AuthResponse(
        String accessToken,
        String refreshToken,
        String tokenType,
        long expiresInSeconds,
        UserSummary user
) {
    public record UserSummary(
            UUID id,
            String fullName,
            String email,
            String role,
            String themePreference
    ) {
    }
}
