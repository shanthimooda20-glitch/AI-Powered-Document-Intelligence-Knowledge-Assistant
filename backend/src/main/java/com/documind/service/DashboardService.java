package com.documind.service;

import com.documind.chat.ConversationService;
import com.documind.document.DocumentService;
import com.documind.dto.chat.ConversationSummaryResponse;
import com.documind.dto.dashboard.DashboardSummaryResponse;
import com.documind.dto.document.DocumentResponse;
import com.documind.entity.DocumentStatus;
import com.documind.entity.User;
import com.documind.exception.ResourceNotFoundException;
import com.documind.repository.ChatMessageRepository;
import com.documind.repository.ConversationRepository;
import com.documind.repository.DocumentRepository;
import com.documind.repository.UserRepository;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class DashboardService {

    private final DocumentRepository documentRepository;
    private final ConversationRepository conversationRepository;
    private final ChatMessageRepository chatMessageRepository;
    private final UserRepository userRepository;
    private final DocumentService documentService;
    private final ConversationService conversationService;

    public DashboardService(
            DocumentRepository documentRepository,
            ConversationRepository conversationRepository,
            ChatMessageRepository chatMessageRepository,
            UserRepository userRepository,
            DocumentService documentService,
            ConversationService conversationService
    ) {
        this.documentRepository = documentRepository;
        this.conversationRepository = conversationRepository;
        this.chatMessageRepository = chatMessageRepository;
        this.userRepository = userRepository;
        this.documentService = documentService;
        this.conversationService = conversationService;
    }

    @Transactional(readOnly = true)
    public DashboardSummaryResponse getSummary(UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        long totalDocs = documentRepository.countByUserId(userId);
        long processedDocs = documentRepository.countByUserIdAndStatus(userId, DocumentStatus.COMPLETED);
        long processingDocs = documentRepository.countByUserIdAndStatus(userId, DocumentStatus.PROCESSING)
                + documentRepository.countByUserIdAndStatus(userId, DocumentStatus.UPLOADED);
        long failedDocs = documentRepository.countByUserIdAndStatus(userId, DocumentStatus.FAILED);
        long questionsAsked = chatMessageRepository.countByUserIdAndRole(userId, "USER");
        long storageUsed = documentRepository.sumFileSizeByUserId(userId);

        List<DocumentResponse> recentDocs = documentRepository.findTop5ByUserIdOrderByCreatedAtDesc(userId)
                .stream()
                .map(documentService::toResponse)
                .toList();

        List<ConversationSummaryResponse> recentConversations = conversationRepository
                .findTop5ByUserIdOrderByUpdatedAtDesc(userId)
                .stream()
                .map(conversationService::toSummary)
                .toList();

        return new DashboardSummaryResponse(
                totalDocs,
                processedDocs,
                processingDocs,
                failedDocs,
                questionsAsked,
                storageUsed,
                user.getStorageQuotaBytes(),
                recentDocs,
                recentConversations
        );
    }
}
