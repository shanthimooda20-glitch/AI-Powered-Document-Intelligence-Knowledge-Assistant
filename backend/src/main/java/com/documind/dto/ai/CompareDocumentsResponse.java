package com.documind.dto.ai;

import java.util.List;
import java.util.UUID;

public record CompareDocumentsResponse(
        UUID firstDocumentId,
        String firstDocumentTitle,
        UUID secondDocumentId,
        String secondDocumentTitle,
        String comparison,
        List<CitationDto> citations,
        int tokensUsed
) {
}
