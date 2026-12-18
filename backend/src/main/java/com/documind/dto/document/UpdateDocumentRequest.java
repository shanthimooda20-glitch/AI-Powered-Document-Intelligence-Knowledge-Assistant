package com.documind.dto.document;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record UpdateDocumentRequest(
        @NotBlank(message = "Document title is required")
        @Size(min = 1, max = 255, message = "Title must not exceed 255 characters")
        String title
) {
}
