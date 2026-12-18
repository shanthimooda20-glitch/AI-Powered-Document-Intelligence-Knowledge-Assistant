package com.documind.chat;

import com.documind.dto.ai.CitationDto;
import com.documind.dto.chat.ConversationDetailResponse;
import com.documind.dto.chat.ConversationSummaryResponse;
import com.documind.dto.chat.CreateConversationRequest;
import com.documind.dto.chat.UpdateConversationRequest;
import com.documind.entity.ChatMessage;
import com.documind.entity.Conversation;
import com.documind.entity.User;
import com.documind.exception.ResourceNotFoundException;
import com.documind.repository.ChatMessageRepository;
import com.documind.repository.ConversationRepository;
import com.documind.repository.UserRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ConversationService {

    private final ConversationRepository conversationRepository;
    private final ChatMessageRepository messageRepository;
    private final UserRepository userRepository;
    private final ObjectMapper objectMapper;

    public ConversationService(
            ConversationRepository conversationRepository,
            ChatMessageRepository messageRepository,
            UserRepository userRepository,
            ObjectMapper objectMapper
    ) {
        this.conversationRepository = conversationRepository;
        this.messageRepository = messageRepository;
        this.userRepository = userRepository;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<ConversationSummaryResponse> listConversations(UUID userId, int page, int size) {
        Page<Conversation> result = conversationRepository.findByUserIdOrderByUpdatedAtDesc(
                userId,
                PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100))
        );
        return result.getContent().stream().map(this::toSummary).toList();
    }

    @Transactional
    public ConversationSummaryResponse createConversation(UUID userId, CreateConversationRequest request) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        Conversation conv = new Conversation();
        conv.setUser(user);
        String title = (request != null && request.title() != null && !request.title().isBlank())
                ? request.title().trim()
                : "New Conversation";
        conv.setTitle(title);
        if (request != null) {
            conv.setSelectedDocumentIds(serializeIds(request.selectedDocumentIds()));
        }
        return toSummary(conversationRepository.save(conv));
    }

    @Transactional(readOnly = true)
    public ConversationDetailResponse getConversation(UUID userId, UUID conversationId) {
        Conversation conv = findOwnedConversation(userId, conversationId);
        List<ChatMessage> messages = messageRepository.findByConversationIdAndUserIdOrderByCreatedAtAsc(conversationId, userId);

        List<ConversationDetailResponse.ChatMessageDto> messageDtos = messages.stream()
                .map(m -> new ConversationDetailResponse.ChatMessageDto(
                        m.getId(),
                        m.getRole(),
                        m.getContent(),
                        m.isGrounded(),
                        parseCitations(m.getCitationsJson()),
                        m.getTokensUsed(),
                        m.getCreatedAt()
                ))
                .toList();

        return new ConversationDetailResponse(
                conv.getId(),
                conv.getTitle(),
                parseIds(conv.getSelectedDocumentIds()),
                conv.getMode(),
                conv.getCreatedAt(),
                conv.getUpdatedAt(),
                messageDtos
        );
    }

    @Transactional
    public ConversationSummaryResponse updateConversation(
            UUID userId,
            UUID conversationId,
            UpdateConversationRequest request
    ) {
        Conversation conv = findOwnedConversation(userId, conversationId);
        conv.setTitle(request.title().trim());
        if (request.selectedDocumentIds() != null) {
            conv.setSelectedDocumentIds(serializeIds(request.selectedDocumentIds()));
        }
        return toSummary(conversationRepository.save(conv));
    }

    @Transactional
    public void deleteConversation(UUID userId, UUID conversationId) {
        Conversation conv = findOwnedConversation(userId, conversationId);
        messageRepository.deleteByConversationId(conversationId);
        conversationRepository.flush();
        conversationRepository.delete(conv);
    }

    public Conversation findOwnedConversation(UUID userId, UUID conversationId) {
        return conversationRepository.findByIdAndUserId(conversationId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation not found"));
    }

    public ConversationSummaryResponse toSummary(Conversation conv) {
        long count = messageRepository.countByConversationId(conv.getId());
        return new ConversationSummaryResponse(
                conv.getId(),
                conv.getTitle(),
                parseIds(conv.getSelectedDocumentIds()),
                conv.getMode(),
                count,
                conv.getCreatedAt(),
                conv.getUpdatedAt()
        );
    }

    public String serializeIds(List<UUID> ids) {
        if (ids == null || ids.isEmpty()) {
            return null;
        }
        return ids.stream().map(UUID::toString).collect(Collectors.joining(","));
    }

    public List<UUID> parseIds(String csv) {
        if (csv == null || csv.isBlank()) {
            return Collections.emptyList();
        }
        return Arrays.stream(csv.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .map(UUID::fromString)
                .toList();
    }

    public String serializeCitations(List<CitationDto> citations) {
        try {
            return objectMapper.writeValueAsString(citations);
        } catch (Exception ex) {
            return "[]";
        }
    }

    public List<CitationDto> parseCitations(String json) {
        if (json == null || json.isBlank()) {
            return Collections.emptyList();
        }
        try {
            return objectMapper.readValue(json, new TypeReference<>() {
            });
        } catch (Exception ex) {
            return Collections.emptyList();
        }
    }
}
