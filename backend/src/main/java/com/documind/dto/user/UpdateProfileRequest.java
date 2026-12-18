package com.documind.dto.user;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record UpdateProfileRequest(
        @Size(min = 2, max = 120, message = "Full name must be between 2 and 120 characters")
        String fullName,

        @Pattern(regexp = "^(light|dark|system)$", message = "Theme must be light, dark, or system")
        String themePreference
) {
}
