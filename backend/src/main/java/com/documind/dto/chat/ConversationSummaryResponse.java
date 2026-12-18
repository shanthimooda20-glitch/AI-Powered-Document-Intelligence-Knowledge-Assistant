package com.documind.dto.chat;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record ConversationSummaryResponse(
        UUID id,
        String title,
        List<UUID> selectedDocumentIds,
        String mode,
        long messageCount,
        Instant createdAt,
        Instant updatedAt
) {
}
