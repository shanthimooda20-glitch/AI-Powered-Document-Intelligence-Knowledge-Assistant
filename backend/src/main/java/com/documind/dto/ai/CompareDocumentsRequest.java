package com.documind.dto.ai;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public record CompareDocumentsRequest(
        @NotNull(message = "First document ID is required")
        UUID firstDocumentId,

        @NotNull(message = "Second document ID is required")
        UUID secondDocumentId,

        @Size(max = 1000, message = "Focus topic cannot exceed 1000 characters")
        String focusTopic
) {
}
