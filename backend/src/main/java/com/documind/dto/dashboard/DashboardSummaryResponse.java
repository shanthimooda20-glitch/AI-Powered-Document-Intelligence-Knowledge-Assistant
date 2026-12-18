package com.documind.dto.dashboard;

import com.documind.dto.chat.ConversationSummaryResponse;
import com.documind.dto.document.DocumentResponse;
import java.util.List;

public record DashboardSummaryResponse(
        long totalDocuments,
        long processedDocuments,
        long processingDocuments,
        long failedDocuments,
        long totalQuestionsAsked,
        long storageUsedBytes,
        long storageQuotaBytes,
        List<DocumentResponse> recentDocuments,
        List<ConversationSummaryResponse> recentConversations
) {
}
