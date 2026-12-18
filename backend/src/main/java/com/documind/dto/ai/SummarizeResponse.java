package com.documind.dto.ai;

import java.util.List;
import java.util.UUID;

public record SummarizeResponse(
        UUID documentId,
        String documentTitle,
        SummaryType summaryType,
        String summary,
        List<CitationDto> citations,
        int tokensUsed
) {
}
