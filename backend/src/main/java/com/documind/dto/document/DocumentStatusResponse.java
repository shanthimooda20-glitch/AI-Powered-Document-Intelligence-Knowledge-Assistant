package com.documind.dto.document;

import com.documind.entity.DocumentStatus;
import java.time.Instant;
import java.util.UUID;

public record DocumentStatusResponse(
        UUID id,
        DocumentStatus status,
        String errorMessage,
        int pageCount,
        int chunkCount,
        int wordCount,
        Instant processedAt
) {
}
