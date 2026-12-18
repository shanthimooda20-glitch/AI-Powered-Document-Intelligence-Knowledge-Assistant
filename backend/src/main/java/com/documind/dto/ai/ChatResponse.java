package com.documind.dto.ai;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record ChatResponse(
        UUID conversationId,
        String conversationTitle,
        UUID messageId,
        String answer,
        boolean grounded,
        List<CitationDto> citations,
        int tokensUsed,
        Instant createdAt
) {
}
