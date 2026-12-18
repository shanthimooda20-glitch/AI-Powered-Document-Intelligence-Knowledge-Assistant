package com.documind.dto.ai;

import java.util.List;
import java.util.UUID;

public record SemanticSearchResponse(
        String query,
        int totalMatches,
        List<SearchHit> results
) {
    public record SearchHit(
            UUID documentId,
            String documentTitle,
            String originalFilename,
            int pageNumber,
            String sectionTitle,
            String snippet,
            double similarityScore
    ) {
    }
}
