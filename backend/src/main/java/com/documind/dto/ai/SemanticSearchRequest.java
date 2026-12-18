package com.documind.dto.ai;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

public record SemanticSearchRequest(
        @NotBlank(message = "Search query is required")
        @Size(max = 1000, message = "Search query cannot exceed 1000 characters")
        String query,

        List<UUID> documentIds,

        @Min(1)
        @Max(30)
        Integer limit
) {
}
