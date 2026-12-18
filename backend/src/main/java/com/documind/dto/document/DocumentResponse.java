package com.documind.dto.document;

import com.documind.entity.DocumentStatus;
import java.time.Instant;
import java.util.UUID;

public record DocumentResponse(
        UUID id,
        String originalFilename,
        String title,
        String contentType,
        long fileSize,
        DocumentStatus status,
        String errorMessage,
        int pageCount,
        int chunkCount,
        int wordCount,
        Instant processedAt,
        Instant createdAt,
        Instant updatedAt
) {
}
