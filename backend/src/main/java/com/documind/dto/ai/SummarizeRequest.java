package com.documind.dto.ai;

import jakarta.validation.constraints.NotNull;

public record SummarizeRequest(
        @NotNull(message = "Summary type is required")
        SummaryType summaryType
) {
}
