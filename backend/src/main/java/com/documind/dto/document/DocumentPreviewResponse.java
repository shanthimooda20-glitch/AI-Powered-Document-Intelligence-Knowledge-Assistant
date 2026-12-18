package com.documind.dto.document;

import java.util.List;
import java.util.UUID;

public record DocumentPreviewResponse(
        UUID id,
        String title,
        String originalFilename,
        String contentType,
        int pageCount,
        int wordCount,
        List<PageChunkPreview> chunks
) {
    public record PageChunkPreview(
            UUID chunkId,
            int chunkIndex,
            int pageNumber,
            String sectionTitle,
            String content
    ) {
    }
}
