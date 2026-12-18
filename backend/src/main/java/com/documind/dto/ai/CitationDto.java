package com.documind.dto.ai;

import java.util.UUID;

public record CitationDto(
        UUID documentId,
        String documentTitle,
        int pageNumber,
        String sectionTitle,
        String snippet,
        double similarityScore
) {
}
