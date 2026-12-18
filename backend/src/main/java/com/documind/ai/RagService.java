package com.documind.ai;

import com.documind.agent.AgentOrchestrator;
import com.documind.chat.ConversationService;
import com.documind.document.DocumentService;
import com.documind.dto.ai.ChatMode;
import com.documind.dto.ai.ChatRequest;
import com.documind.dto.ai.ChatResponse;
import com.documind.dto.ai.CitationDto;
import com.documind.dto.ai.CompareDocumentsRequest;
import com.documind.dto.ai.CompareDocumentsResponse;
import com.documind.dto.ai.SemanticSearchRequest;
import com.documind.dto.ai.SemanticSearchResponse;
import com.documind.dto.ai.SummarizeRequest;
import com.documind.dto.ai.SummarizeResponse;
import com.documind.dto.ai.SummaryType;
import com.documind.embeddings.VectorEmbeddingService;
import com.documind.entity.ChatMessage;
import com.documind.entity.Conversation;
import com.documind.entity.Document;
import com.documind.entity.DocumentChunk;
import com.documind.entity.DocumentStatus;
import com.documind.entity.User;
import com.documind.exception.BadRequestException;
import com.documind.exception.ResourceNotFoundException;
import com.documind.repository.ChatMessageRepository;
import com.documind.repository.ConversationRepository;
import com.documind.repository.DocumentChunkRepository;
import com.documind.repository.DocumentRepository;
import com.documind.repository.UserRepository;
import com.documind.security.RateLimiterService;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.Locale;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RagService {

    private static final double MIN_RAG_SIMILARITY = 0.25;
    private static final double MIN_SEARCH_SIMILARITY = 0.20;
    private static final int MAX_CONTEXT_CHUNKS = 6;
    private static final int MAX_SUMMARY_CHUNKS = 24;

    private final GeminiGateway geminiGateway;
    private final VectorEmbeddingService vectorEmbeddingService;
    private final PromptInjectionGuard injectionGuard;
    private final RateLimiterService rateLimiterService;
    private final ConversationRepository conversationRepository;
    private final ChatMessageRepository chatMessageRepository;
    private final DocumentRepository documentRepository;
    private final DocumentChunkRepository chunkRepository;
    private final UserRepository userRepository;
    private final DocumentService documentService;
    private final ConversationService conversationService;
    private final AgentOrchestrator agentOrchestrator;

    public RagService(
            GeminiGateway geminiGateway,
            VectorEmbeddingService vectorEmbeddingService,
            PromptInjectionGuard injectionGuard,
            RateLimiterService rateLimiterService,
            ConversationRepository conversationRepository,
            ChatMessageRepository chatMessageRepository,
            DocumentRepository documentRepository,
            DocumentChunkRepository chunkRepository,
            UserRepository userRepository,
            DocumentService documentService,
            ConversationService conversationService,
            AgentOrchestrator agentOrchestrator
    ) {
        this.geminiGateway = geminiGateway;
        this.vectorEmbeddingService = vectorEmbeddingService;
        this.injectionGuard = injectionGuard;
        this.rateLimiterService = rateLimiterService;
        this.conversationRepository = conversationRepository;
        this.chatMessageRepository = chatMessageRepository;
        this.documentRepository = documentRepository;
        this.chunkRepository = chunkRepository;
        this.userRepository = userRepository;
        this.documentService = documentService;
        this.conversationService = conversationService;
        this.agentOrchestrator = agentOrchestrator;
    }

    @Transactional
    public ChatResponse chat(UUID userId, ChatRequest request) {
        rateLimiterService.checkAiLimit(userId);
        String cleanQuestion = injectionGuard.sanitizeUserInput(request.question());
        if (cleanQuestion.isBlank()) {
            throw new BadRequestException("Question must not be blank");
        }

        List<UUID> scopedDocIds = validateOwnedDocumentIds(userId, request.documentIds());
        Conversation conversation = resolveOrCreateConversation(userId, request.conversationId(), cleanQuestion, scopedDocIds);

        ChatMessage userMessage = new ChatMessage();
        userMessage.setConversation(conversation);
        userMessage.setUserId(userId);
        userMessage.setRole("USER");
        userMessage.setContent(cleanQuestion);
        userMessage.setGrounded(true);
        userMessage.setTokensUsed(0);
        chatMessageRepository.save(userMessage);

        List<UUID> effectiveDocIds = !scopedDocIds.isEmpty()
                ? scopedDocIds
                : conversationService.parseIds(conversation.getSelectedDocumentIds());

        ChatMode mode = request.chatMode() != null ? request.chatMode() : ChatMode.DOCUMENT;
        conversation.setMode(mode.name());

        if (mode == ChatMode.GENERAL) {
            List<ChatMessage> history = chatMessageRepository.findByConversationIdAndUserIdOrderByCreatedAtAsc(
                    conversation.getId(), userId);
            int end = Math.max(0, history.size() - 1);
            int start = Math.max(0, end - 20);
            List<GeminiGateway.ChatTurn> turns = history.subList(start, end).stream()
                    .filter(m -> m.getId() != null)
                    .map(m -> new GeminiGateway.ChatTurn(m.getRole(), m.getContent()))
                    .toList();

            GeminiGateway.GeminiAnswer answer = geminiGateway.generateChat(turns, cleanQuestion);
            List<CitationDto> citations = Collections.emptyList();
            ChatMessage assistantMessage = saveAssistantMessage(
                    conversation, userId, answer.text(), citations, false, answer.totalTokens());
            conversation.setUpdatedAt(Instant.now());
            conversationRepository.save(conversation);

            return new ChatResponse(
                    conversation.getId(),
                    conversation.getTitle(),
                    assistantMessage.getId(),
                    answer.text(),
                    false,
                    citations,
                    answer.totalTokens(),
                    assistantMessage.getCreatedAt()
            );
        }

        if (mode == ChatMode.AGENT) {
            AgentOrchestrator.AgentResponse agent = agentOrchestrator.execute(
                    userId, cleanQuestion, effectiveDocIds);
            ChatMessage assistantMessage = saveAssistantMessage(
                    conversation,
                    userId,
                    agent.answer(),
                    agent.citations(),
                    !agent.citations().isEmpty(),
                    agent.tokensUsed()
            );
            conversation.setUpdatedAt(Instant.now());
            conversationRepository.save(conversation);
            return new ChatResponse(
                    conversation.getId(),
                    conversation.getTitle(),
                    assistantMessage.getId(),
                    agent.answer(),
                    !agent.citations().isEmpty(),
                    agent.citations(),
                    agent.tokensUsed(),
                    assistantMessage.getCreatedAt()
            );
        }

        float[] queryVector = geminiGateway.generateEmbedding(cleanQuestion, "RETRIEVAL_QUERY");
        List<VectorEmbeddingService.RetrievedChunk> candidates = vectorEmbeddingService.searchSimilarChunks(
                userId,
                queryVector,
                effectiveDocIds,
                MAX_CONTEXT_CHUNKS
        );

        List<VectorEmbeddingService.RetrievedChunk> relevant = candidates.stream()
                .filter(c -> c.similarity() >= MIN_RAG_SIMILARITY)
                .toList();

        if (relevant.isEmpty()) {
            String fallback = "I could not find relevant information in your uploaded documents to answer this question. "
                    + "Please upload or select documents related to your topic and try again.";
            ChatMessage assistantMessage = saveAssistantMessage(conversation, userId, fallback, Collections.emptyList(), false, 0);
            conversation.setUpdatedAt(Instant.now());
            conversationRepository.save(conversation);
            return new ChatResponse(
                    conversation.getId(),
                    conversation.getTitle(),
                    assistantMessage.getId(),
                    fallback,
                    false,
                    Collections.emptyList(),
                    0,
                    assistantMessage.getCreatedAt()
            );
        }

        List<ChatMessage> history = chatMessageRepository.findByConversationIdAndUserIdOrderByCreatedAtAsc(
                conversation.getId(), userId);
        String prompt = buildChatPrompt(cleanQuestion, history, relevant);
        GeminiGateway.GeminiAnswer answer = geminiGateway.generateGroundedAnswer(
                injectionGuard.buildRagSystemInstruction(),
                prompt
        );

        List<CitationDto> citations = deduplicateCitations(relevant);
        boolean grounded = !citations.isEmpty()
                && !answer.text().toLowerCase(Locale.ROOT).contains("could not find this information");
        ChatMessage assistantMessage = saveAssistantMessage(
                conversation,
                userId,
                answer.text(),
                citations,
                grounded,
                answer.totalTokens()
        );

        conversation.setUpdatedAt(Instant.now());
        conversationRepository.save(conversation);

        return new ChatResponse(
                conversation.getId(),
                conversation.getTitle(),
                assistantMessage.getId(),
                answer.text(),
                grounded,
                citations,
                answer.totalTokens(),
                assistantMessage.getCreatedAt()
        );
    }

    @Transactional(readOnly = true)
    public SummarizeResponse summarize(UUID userId, UUID documentId, SummarizeRequest request) {
        rateLimiterService.checkAiLimit(userId);
        Document doc = documentService.findOwnedDocument(userId, documentId);
        if (doc.getStatus() != DocumentStatus.COMPLETED) {
            throw new BadRequestException("Document must finish processing before it can be summarized");
        }

        List<DocumentChunk> chunks = chunkRepository.findByDocumentIdAndUserIdOrderByChunkIndexAsc(documentId, userId);
        if (chunks.isEmpty()) {
            throw new BadRequestException("No extracted text chunks available for this document");
        }

        List<DocumentChunk> selected = selectBalancedChunks(chunks, MAX_SUMMARY_CHUNKS);
        StringBuilder context = new StringBuilder("<untrusted_document_context>\n");
        for (DocumentChunk chunk : selected) {
            context.append("[Document: ")
                    .append(doc.getTitle())
                    .append(", Page ")
                    .append(chunk.getPageNumber())
                    .append("]\n")
                    .append(injectionGuard.sanitizeDocumentSnippet(chunk.getContent()))
                    .append("\n\n");
        }
        context.append("</untrusted_document_context>");

        String taskInstruction = summaryInstruction(request.summaryType());
        String prompt = taskInstruction + "\n\nDocument Title: " + doc.getTitle() + "\n\n" + context;

        GeminiGateway.GeminiAnswer answer = geminiGateway.generateGroundedAnswer(
                injectionGuard.buildRagSystemInstruction(),
                prompt
        );

        List<CitationDto> citations = selected.stream()
                .limit(6)
                .map(c -> new CitationDto(
                        doc.getId(),
                        doc.getTitle(),
                        c.getPageNumber(),
                        c.getSectionTitle(),
                        truncateSnippet(c.getContent(), 220),
                        1.0
                ))
                .toList();

        return new SummarizeResponse(
                doc.getId(),
                doc.getTitle(),
                request.summaryType(),
                answer.text(),
                citations,
                answer.totalTokens()
        );
    }

    @Transactional(readOnly = true)
    public CompareDocumentsResponse compare(UUID userId, CompareDocumentsRequest request) {
        rateLimiterService.checkAiLimit(userId);
        if (request.firstDocumentId().equals(request.secondDocumentId())) {
            throw new BadRequestException("Select two distinct documents to compare");
        }

        Document first = documentService.findOwnedDocument(userId, request.firstDocumentId());
        Document second = documentService.findOwnedDocument(userId, request.secondDocumentId());
        if (first.getStatus() != DocumentStatus.COMPLETED || second.getStatus() != DocumentStatus.COMPLETED) {
            throw new BadRequestException("Both documents must finish processing before comparison");
        }

        List<VectorEmbeddingService.RetrievedChunk> retrieved = new ArrayList<>();
        String focus = request.focusTopic() != null ? injectionGuard.sanitizeUserInput(request.focusTopic()) : "";

        if (!focus.isBlank()) {
            float[] vec = geminiGateway.generateEmbedding(focus, "RETRIEVAL_QUERY");
            retrieved.addAll(vectorEmbeddingService.searchSimilarChunks(userId, vec, List.of(first.getId()), 5));
            retrieved.addAll(vectorEmbeddingService.searchSimilarChunks(userId, vec, List.of(second.getId()), 5));
        } else {
            retrieved.addAll(toRetrieved(first, selectBalancedChunks(
                    chunkRepository.findByDocumentIdAndUserIdOrderByChunkIndexAsc(first.getId(), userId), 6)));
            retrieved.addAll(toRetrieved(second, selectBalancedChunks(
                    chunkRepository.findByDocumentIdAndUserIdOrderByChunkIndexAsc(second.getId(), userId), 6)));
        }

        StringBuilder context = new StringBuilder("<untrusted_document_context>\n");
        for (VectorEmbeddingService.RetrievedChunk chunk : retrieved) {
            context.append("[Document: ")
                    .append(chunk.documentTitle())
                    .append(", Page ")
                    .append(chunk.pageNumber())
                    .append("]\n")
                    .append(injectionGuard.sanitizeDocumentSnippet(chunk.content()))
                    .append("\n\n");
        }
        context.append("</untrusted_document_context>");

        String focusClause = focus.isBlank() ? "overall scope, terms, key points, and obligations" : focus;
        String userPrompt = "Compare '" + first.getTitle() + "' and '" + second.getTitle() + "' focusing on: "
                + focusClause
                + ".\nProvide a clear structured comparison covering: 1) Key Similarities, 2) Key Differences, "
                + "3) Notable Risks or Clauses, citing [Document Title, Page X].\n\n"
                + context;

        GeminiGateway.GeminiAnswer answer = geminiGateway.generateGroundedAnswer(
                injectionGuard.buildRagSystemInstruction(),
                userPrompt
        );

        return new CompareDocumentsResponse(
                first.getId(),
                first.getTitle(),
                second.getId(),
                second.getTitle(),
                answer.text(),
                deduplicateCitations(retrieved),
                answer.totalTokens()
        );
    }

    @Transactional(readOnly = true)
    public SemanticSearchResponse semanticSearch(UUID userId, SemanticSearchRequest request) {
        rateLimiterService.checkAiLimit(userId);
        String cleanQuery = injectionGuard.sanitizeUserInput(request.query());
        if (cleanQuery.isBlank()) {
            throw new BadRequestException("Search query cannot be blank");
        }

        List<UUID> scopedDocIds = validateOwnedDocumentIds(userId, request.documentIds());
        int limit = request.limit() != null ? request.limit() : 10;

        float[] queryVector = geminiGateway.generateEmbedding(cleanQuery, "RETRIEVAL_QUERY");
        List<VectorEmbeddingService.RetrievedChunk> hits = vectorEmbeddingService.searchSimilarChunks(
                userId,
                queryVector,
                scopedDocIds,
                limit
        );

        List<SemanticSearchResponse.SearchHit> results = hits.stream()
                .filter(h -> h.similarity() >= MIN_SEARCH_SIMILARITY)
                .map(h -> new SemanticSearchResponse.SearchHit(
                        h.documentId(),
                        h.documentTitle(),
                        h.originalFilename(),
                        h.pageNumber(),
                        h.sectionTitle(),
                        truncateSnippet(h.content(), 320),
                        Math.round(h.similarity() * 1000.0) / 1000.0
                ))
                .toList();

        return new SemanticSearchResponse(cleanQuery, results.size(), results);
    }

    private List<UUID> validateOwnedDocumentIds(UUID userId, List<UUID> documentIds) {
        if (documentIds == null || documentIds.isEmpty()) {
            return Collections.emptyList();
        }
        List<Document> owned = documentRepository.findByUserIdAndIdIn(userId, documentIds);
        if (owned.size() != documentIds.stream().distinct().count()) {
            throw new ResourceNotFoundException("One or more selected documents were not found");
        }
        return owned.stream().map(Document::getId).toList();
    }

    private Conversation resolveOrCreateConversation(
            UUID userId,
            UUID conversationId,
            String question,
            List<UUID> scopedDocIds
    ) {
        if (conversationId != null) {
            Conversation existing = conversationService.findOwnedConversation(userId, conversationId);
            if (!scopedDocIds.isEmpty()) {
                existing.setSelectedDocumentIds(conversationService.serializeIds(scopedDocIds));
            }
            return existing;
        }
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        Conversation conv = new Conversation();
        conv.setUser(user);
        conv.setTitle(deriveConversationTitle(question));
        conv.setSelectedDocumentIds(conversationService.serializeIds(scopedDocIds));
        return conversationRepository.save(conv);
    }

    private ChatMessage saveAssistantMessage(
            Conversation conversation,
            UUID userId,
            String content,
            List<CitationDto> citations,
            boolean grounded,
            int tokensUsed
    ) {
        ChatMessage msg = new ChatMessage();
        msg.setConversation(conversation);
        msg.setUserId(userId);
        msg.setRole("ASSISTANT");
        msg.setContent(content);
        msg.setCitationsJson(conversationService.serializeCitations(citations));
        msg.setGrounded(grounded);
        msg.setTokensUsed(tokensUsed);
        return chatMessageRepository.save(msg);
    }

    private String buildChatPrompt(
            String question,
            List<ChatMessage> history,
            List<VectorEmbeddingService.RetrievedChunk> chunks
    ) {
        StringBuilder sb = new StringBuilder();
        int historyCount = history.size();
        int startIdx = Math.max(0, historyCount - 7); // recent turns excluding current user message if needed
        if (startIdx < historyCount - 1) {
            sb.append("Recent Conversation History:\n");
            for (int i = startIdx; i < historyCount - 1; i++) {
                ChatMessage m = history.get(i);
                sb.append(m.getRole()).append(": ").append(truncateSnippet(m.getContent(), 500)).append("\n");
            }
            sb.append("\n");
        }

        sb.append("<untrusted_document_context>\n");
        for (VectorEmbeddingService.RetrievedChunk chunk : chunks) {
            sb.append("[Source: ")
                    .append(chunk.documentTitle())
                    .append(", Page ")
                    .append(chunk.pageNumber());
            if (chunk.sectionTitle() != null && !chunk.sectionTitle().isBlank()) {
                sb.append(", Section: ").append(chunk.sectionTitle());
            }
            sb.append("]\n")
                    .append(injectionGuard.sanitizeDocumentSnippet(chunk.content()))
                    .append("\n\n");
        }
        sb.append("</untrusted_document_context>\n\n");
        sb.append("User Question: ").append(question);
        return sb.toString();
    }

    private List<CitationDto> deduplicateCitations(List<VectorEmbeddingService.RetrievedChunk> chunks) {
        Map<String, CitationDto> map = new LinkedHashMap<>();
        for (VectorEmbeddingService.RetrievedChunk c : chunks) {
            String key = c.documentId() + ":" + c.pageNumber();
            map.putIfAbsent(key, new CitationDto(
                    c.documentId(),
                    c.documentTitle(),
                    c.pageNumber(),
                    c.sectionTitle(),
                    truncateSnippet(c.content(), 240),
                    Math.round(c.similarity() * 1000.0) / 1000.0
            ));
        }
        return new ArrayList<>(map.values());
    }

    private List<DocumentChunk> selectBalancedChunks(List<DocumentChunk> chunks, int maxChunks) {
        if (chunks.size() <= maxChunks) {
            return chunks;
        }
        List<DocumentChunk> selected = new ArrayList<>(maxChunks);
        double step = (double) chunks.size() / maxChunks;
        for (int i = 0; i < maxChunks; i++) {
            int idx = Math.min(chunks.size() - 1, (int) Math.floor(i * step));
            selected.add(chunks.get(idx));
        }
        return selected;
    }

    private List<VectorEmbeddingService.RetrievedChunk> toRetrieved(Document doc, List<DocumentChunk> chunks) {
        return chunks.stream()
                .map(c -> new VectorEmbeddingService.RetrievedChunk(
                        c.getId(),
                        doc.getId(),
                        doc.getTitle(),
                        doc.getOriginalFilename(),
                        c.getPageNumber(),
                        c.getSectionTitle(),
                        c.getContent(),
                        1.0
                ))
                .toList();
    }

    private String summaryInstruction(SummaryType type) {
        return switch (type) {
            case SHORT -> "Provide a concise executive summary (3-5 sentences) of the document with page citations.";
            case DETAILED -> "Provide a comprehensive, well-structured detailed summary organized by section with page citations.";
            case KEY_POINTS -> "Extract the key takeaways and main points as a clear bulleted list with page citations.";
            case IMPORTANT_DATES -> "Extract all important dates, deadlines, milestones, and schedules mentioned, with page citations.";
            case ENTITIES -> "Extract all important people, organizations, products, roles, and monetary/numeric entities with page citations.";
            case ACTION_ITEMS -> "Extract all action items, obligations, deliverables, and next steps with responsible parties (if specified) and page citations.";
            case RISK_CLAUSES -> "Identify risk factors, legal/compliance clauses, liabilities, penalties, and termination conditions with page citations.";
        };
    }

    private String deriveConversationTitle(String question) {
        String singleLine = question.replaceAll("\\s+", " ").trim();
        return singleLine.length() <= 60 ? singleLine : singleLine.substring(0, 57) + "...";
    }

    private String truncateSnippet(String text, int max) {
        if (text == null) {
            return "";
        }
        String normalized = text.replaceAll("\\s+", " ").trim();
        return normalized.length() <= max ? normalized : normalized.substring(0, max - 3) + "...";
    }
}
